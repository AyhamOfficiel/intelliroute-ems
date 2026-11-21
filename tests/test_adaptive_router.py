"""Tests for Capacity-Aware Adaptive Router (PART-02)."""

from __future__ import annotations

import copy
import itertools
import json
import math
from typing import Any

from contracts.schema import (
    ACTION_TYPES,
    REASON_CODES,
    validate_dispatch_actions,
)
from src.routers.adaptive_router import (
    BPR_ALPHA,
    BPR_ALPHA_ARTERIAL,
    BPR_BETA,
    COLLAPSE_WEIGHT_S,
    DEFAULT_MEAN_TREATMENT_S,
    DELTA_HYST,
    NO_REACHABLE_FACTOR,
    OMEGA_AGE,
    P_OVER,
    REASON_ALIASES,
    REROUTE_COOLDOWN_TICKS,
    SEVERE_MARGIN_S,
    SEVERITY_WEIGHTS,
    SIREN_BASE,
    SIREN_DECAY,
    SIREN_GAIN,
    SLACK_FACTOR,
    STATE_ALIASES,
    TIE_DECIMALS,
    assignment_cost,
    astar_path,
    bpr_edge_time,
    clearance_wait,
    effective_occupancy,
    end_to_end_cost,
    is_severe_congestion,
    make_dispatch_action,
    needs_reroute,
    precompute_travel_times,
    route_adaptive,
    siren_decay,
    solve_assignment,
)

# ---------------------------------------------------------------------------
# Fixture Builders
# ---------------------------------------------------------------------------


def make_simple_corridor_graph() -> dict[str, Any]:
    """Simple linear corridor: 0 -> 1 -> 2 -> 3 -> 4, with coords in meters."""
    nodes = {
        str(i): {
            "id": str(i),
            "lat": 36.71 + 0.001 * i,
            "lon": 3.18 + 0.001 * i,
            "x_m": float(i * 100),
            "y_m": 0.0,
            "label": f"Node {i}",
        }
        for i in range(5)
    }
    adjacency: dict[str, list[dict[str, Any]]] = {str(i): [] for i in range(5)}
    for i in range(4):
        u, v = str(i), str(i + 1)
        edge = {
            "to": v,
            "edge_id": f"{u}->{v}",
            "length_m": 100.0,
            "free_flow_time_s": 10.0,
            "dynamic_weight_s": 10.0,
            "capacity_vph": 1800.0,
            "collapse_state": 0,
        }
        adjacency[u].append(edge)
        # bidirectional
        rev_edge = {
            "to": u,
            "edge_id": f"{v}->{u}",
            "length_m": 100.0,
            "free_flow_time_s": 10.0,
            "dynamic_weight_s": 10.0,
            "capacity_vph": 1800.0,
            "collapse_state": 0,
        }
        adjacency[v].append(rev_edge)

    return {
        "nodes": nodes,
        "adjacency": adjacency,
        "collapsed_edges": [],
    }


def make_test_snapshot() -> dict[str, Any]:
    """Minimal self-contained snapshot with 1 idle ambulance, 1 waiting incident, 2 hospitals."""
    graph = {
        "nodes": {
            "0": {"id": "0", "lat": 36.710, "lon": 3.180, "x_m": 0.0, "y_m": 0.0, "label": "Station S1"},
            "1": {"id": "1", "lat": 36.711, "lon": 3.181, "x_m": 100.0, "y_m": 0.0, "label": "Node 1"},
            "2": {"id": "2", "lat": 36.712, "lon": 3.182, "x_m": 200.0, "y_m": 0.0, "label": "Scene"},
            "3": {"id": "3", "lat": 36.713, "lon": 3.183, "x_m": 300.0, "y_m": 0.0, "label": "Node 3"},
            "4": {"id": "4", "lat": 36.714, "lon": 3.184, "x_m": 400.0, "y_m": 0.0, "label": "Hospital H1"},
            "5": {"id": "5", "lat": 36.715, "lon": 3.185, "x_m": 500.0, "y_m": 100.0, "label": "Hospital H2"},
        },
        "adjacency": {
            "0": [
                {"to": "1", "edge_id": "0->1", "length_m": 100.0, "free_flow_time_s": 10.0, "dynamic_weight_s": 10.0, "collapse_state": 0}
            ],
            "1": [
                {"to": "0", "edge_id": "1->0", "length_m": 100.0, "free_flow_time_s": 10.0, "dynamic_weight_s": 10.0, "collapse_state": 0},
                {"to": "2", "edge_id": "1->2", "length_m": 100.0, "free_flow_time_s": 10.0, "dynamic_weight_s": 10.0, "collapse_state": 0},
            ],
            "2": [
                {"to": "1", "edge_id": "2->1", "length_m": 100.0, "free_flow_time_s": 10.0, "dynamic_weight_s": 10.0, "collapse_state": 0},
                {"to": "3", "edge_id": "2->3", "length_m": 100.0, "free_flow_time_s": 10.0, "dynamic_weight_s": 10.0, "collapse_state": 0},
            ],
            "3": [
                {"to": "2", "edge_id": "3->2", "length_m": 100.0, "free_flow_time_s": 10.0, "dynamic_weight_s": 10.0, "collapse_state": 0},
                {"to": "4", "edge_id": "3->4", "length_m": 100.0, "free_flow_time_s": 10.0, "dynamic_weight_s": 10.0, "collapse_state": 0},
                {"to": "5", "edge_id": "3->5", "length_m": 200.0, "free_flow_time_s": 25.0, "dynamic_weight_s": 25.0, "collapse_state": 0},
            ],
            "4": [
                {"to": "3", "edge_id": "4->3", "length_m": 100.0, "free_flow_time_s": 10.0, "dynamic_weight_s": 10.0, "collapse_state": 0}
            ],
            "5": [
                {"to": "3", "edge_id": "5->3", "length_m": 200.0, "free_flow_time_s": 25.0, "dynamic_weight_s": 25.0, "collapse_state": 0}
            ],
        },
        "collapsed_edges": [],
    }

    hospitals = {
        "H1": {
            "id": "H1",
            "name": "Hospital H1",
            "node_id": "4",
            "total_bays": 4,
            "physical_occupied": 2,
            "shadow_reserved": 0,
            "remaining_treatment_seconds": [300.0, 600.0],
        },
        "H2": {
            "id": "H2",
            "name": "Hospital H2",
            "node_id": "5",
            "total_bays": 2,
            "physical_occupied": 0,
            "shadow_reserved": 0,
            "remaining_treatment_seconds": [],
        },
    }

    ambulances = [
        {
            "id": "AMB-1",
            "state": "IDLE",
            "current_node": "0",
            "target_incident_id": None,
            "target_hospital_id": None,
            "remaining_path": ["0"],
            "last_reroute_tick": -10,
        }
    ]

    waiting_incidents = [
        {
            "id": "INC-1",
            "node_id": "2",
            "severity": 2,
            "spawn_tick": 10,
            "stabilization_ticks": 3,
        }
    ]

    return {
        "tick": 15,
        "dt_seconds": 30.0,
        "graph": graph,
        "hospitals": hospitals,
        "ambulances": ambulances,
        "waiting_incidents": waiting_incidents,
    }


# ---------------------------------------------------------------------------
# Unit Tests: Canonical Constants
# ---------------------------------------------------------------------------


def test_canonical_constants() -> None:
    """Verify all canonical constants against the specifications."""
    assert BPR_ALPHA == 0.15
    assert BPR_ALPHA_ARTERIAL == 0.25
    assert BPR_BETA == 4.0
    assert COLLAPSE_WEIGHT_S == 1e6
    assert NO_REACHABLE_FACTOR == 10
    assert SIREN_BASE == 1.0
    assert SIREN_GAIN == 0.35
    assert SIREN_DECAY == 0.8
    assert P_OVER == 10000.0
    assert DELTA_HYST == 90.0
    assert SLACK_FACTOR == 50000.0
    assert OMEGA_AGE == 15.0
    assert SEVERITY_WEIGHTS == {1: 1, 2: 4, 3: 9}
    assert DEFAULT_MEAN_TREATMENT_S == 1080.0
    assert SEVERE_MARGIN_S == 90.0
    assert REROUTE_COOLDOWN_TICKS == 3
    assert TIE_DECIMALS == 6


# ---------------------------------------------------------------------------
# Unit Tests: Pure Helpers
# ---------------------------------------------------------------------------


def test_siren_decay_formula_and_limits() -> None:
    """siren_decay(r) = 1.0 + 0.35 * exp(-0.8 * r**2)."""
    # Free flow r=0: max speed bonus 1.35
    assert math.isclose(siren_decay(0.0), 1.35, rel_tol=1e-9)
    # Intermediate r=1.0: 1.0 + 0.35 * exp(-0.8) ~ 1.157265
    expected_1 = 1.0 + 0.35 * math.exp(-0.8)
    assert math.isclose(siren_decay(1.0), expected_1, rel_tol=1e-7)
    # High congestion r=10.0: decays toward 1.0
    assert math.isclose(siren_decay(10.0), 1.0, rel_tol=1e-9)


def test_bpr_edge_time_normal_and_collapsed() -> None:
    """bpr_edge_time with normal flow and collapsed barrier (1e6)."""
    edge = {
        "free_flow_time_s": 27.0,
        "capacity_vph": 1800.0,
        "collapse_state": 0,
    }
    # r=0: t0 / siren_decay(0) = 27.0 / 1.35 = 20.0
    assert math.isclose(bpr_edge_time(edge, 0.0), 20.0, rel_tol=1e-7)

    # Moderate flow r=1.0 (flow=1800):
    # gamma = siren_decay(1.0)
    # time = (27.0 / gamma) * (1 + 0.15 * 1.0**4)
    expected = (27.0 / siren_decay(1.0)) * (1.0 + 0.15)
    assert math.isclose(bpr_edge_time(edge, 1800.0), expected, rel_tol=1e-7)

    # Signalized arterial check
    arterial_edge = {
        "free_flow_time_s": 27.0,
        "capacity_vph": 1800.0,
        "is_arterial": True,
        "collapse_state": 0,
    }
    expected_art = (27.0 / siren_decay(1.0)) * (1.0 + 0.25)
    assert math.isclose(bpr_edge_time(arterial_edge, 1800.0), expected_art, rel_tol=1e-7)

    # Collapsed state 2 returns COLLAPSE_WEIGHT_S = 1e6
    collapsed_edge = {
        "free_flow_time_s": 27.0,
        "capacity_vph": 1800.0,
        "collapse_state": 2,
    }
    assert bpr_edge_time(collapsed_edge, 0.0) == 1e6


def test_effective_occupancy() -> None:
    """effective_occupancy(hospital) = physical_occupied + shadow_reserved."""
    h = {"physical_occupied": 4, "shadow_reserved": 2}
    assert effective_occupancy(h) == 6

    h_empty = {"physical_occupied": 0, "shadow_reserved": 0}
    assert effective_occupancy(h_empty) == 0


def test_clearance_wait_exact() -> None:
    """clearance_wait(hospital, n_eff): 0 below capacity, exact formula above capacity."""
    hospital = {
        "total_bays": 4,
        "remaining_treatment_seconds": [60.0, 120.0, 240.0, 480.0],
        "mean_treatment_s": 1080.0,
    }
    # Below capacity: N_eff < 4
    assert clearance_wait(hospital, 0) == 0.0
    assert clearance_wait(hospital, 2) == 0.0
    assert clearance_wait(hospital, 3) == 0.0

    # At capacity N_eff = 4: idx = 4 - 4 = 0 -> r_h[0] + floor(0/4)/mu = 60.0 + 0 = 60.0
    assert math.isclose(clearance_wait(hospital, 4), 60.0, rel_tol=1e-7)

    # N_eff = 5: idx = 5 - 4 = 1 -> r_h[1] + floor(1/4)/mu = 120.0 + 0 = 120.0
    assert math.isclose(clearance_wait(hospital, 5), 120.0, rel_tol=1e-7)

    # N_eff = 8: idx = 8 - 4 = 4 (clamped to r_h[-1] = 480.0) + floor(4/4) * 1080.0 = 480.0 + 1080.0 = 1560.0
    assert math.isclose(clearance_wait(hospital, 8), 1560.0, rel_tol=1e-7)


def test_end_to_end_cost_components() -> None:
    """end_to_end_cost combines pickup, transport, wait, overflow, and hysteresis."""
    # Base case: below capacity, no prev_target match
    # J = pickup + tau_stab + transport + wait + P_OVER * max(0, N_eff - c_h + 1) - DELTA_HYST * I
    # N_eff = 2, c_h = 4 -> N_eff - c_h + 1 = 2 - 4 + 1 = -1 <= 0 -> overflow = 0
    c1 = end_to_end_cost(
        pickup_s=50.0,
        transport_s=100.0,
        wait_s=0.0,
        n_eff=2,
        bays=4,
        prev_target=None,
        incident_id="INC-1",
        hospital_id="H1",
        tau_stab_s=90.0,
    )
    assert math.isclose(c1, 50.0 + 90.0 + 100.0 + 0.0, rel_tol=1e-7)

    # Overflow case: N_eff = 4, c_h = 4 -> max(0, 4 - 4 + 1) = 1 -> + 10000.0
    c2 = end_to_end_cost(
        pickup_s=50.0,
        transport_s=100.0,
        wait_s=60.0,
        n_eff=4,
        bays=4,
        prev_target=None,
        incident_id="INC-1",
        hospital_id="H1",
        tau_stab_s=90.0,
    )
    expected_c2 = 50.0 + 90.0 + 100.0 + 60.0 + 10000.0
    assert math.isclose(c2, expected_c2, rel_tol=1e-7)

    # Hysteresis bonus: prev_target == (INC-1, H1) -> - 90.0
    c3 = end_to_end_cost(
        pickup_s=50.0,
        transport_s=100.0,
        wait_s=0.0,
        n_eff=2,
        bays=4,
        prev_target=("INC-1", "H1"),
        incident_id="INC-1",
        hospital_id="H1",
        tau_stab_s=90.0,
    )
    assert math.isclose(c3, (50.0 + 90.0 + 100.0 + 0.0) - 90.0, rel_tol=1e-7)


def test_assignment_cost_severity_weighting() -> None:
    """assignment_cost divides J by s_i^2 and subtracts aging."""
    # s = 1 -> weight 1
    c_s1 = assignment_cost(j_cost=900.0, severity=1, age_ticks=2)
    assert math.isclose(c_s1, 900.0 / 1.0 - 15.0 * 2, rel_tol=1e-7)

    # s = 2 -> weight 4
    c_s2 = assignment_cost(j_cost=900.0, severity=2, age_ticks=2)
    assert math.isclose(c_s2, 900.0 / 4.0 - 15.0 * 2, rel_tol=1e-7)

    # s = 3 -> weight 9
    c_s3 = assignment_cost(j_cost=900.0, severity=3, age_ticks=2)
    assert math.isclose(c_s3, 900.0 / 9.0 - 15.0 * 2, rel_tol=1e-7)


def test_astar_path_and_collapsed_edge_avoidance() -> None:
    """astar_path finds shortest path, avoids collapsed edges and banned edges."""
    g = make_simple_corridor_graph()
    adjacency = g["adjacency"]
    nodes = g["nodes"]

    # Simple 0 -> 4 path
    cost, path = astar_path(adjacency, "0", "4", set(), nodes)
    assert path == ["0", "1", "2", "3", "4"]
    assert math.isclose(cost, 40.0, rel_tol=1e-7)

    # Banning 1->2 forces collapse avoidance
    banned = {"1->2"}
    cost_banned, path_banned = astar_path(adjacency, "0", "4", banned, nodes)
    # In a linear graph with 1->2 banned, 4 is unreachable without that edge
    assert path_banned == []
    assert math.isinf(cost_banned)

    # In a triangle graph with alternative: 0->1->2 vs 0->3->2
    triangle_nodes = {
        "0": {"x_m": 0.0, "y_m": 0.0},
        "1": {"x_m": 10.0, "y_m": 0.0},
        "2": {"x_m": 20.0, "y_m": 0.0},
        "3": {"x_m": 10.0, "y_m": 20.0},
    }
    triangle_adj = {
        "0": [
            {"to": "1", "edge_id": "0->1", "dynamic_weight_s": 5.0, "collapse_state": 0},
            {"to": "3", "edge_id": "0->3", "dynamic_weight_s": 10.0, "collapse_state": 0},
        ],
        "1": [
            {"to": "2", "edge_id": "1->2", "dynamic_weight_s": 5.0, "collapse_state": 2},  # COLLAPSED
        ],
        "3": [
            {"to": "2", "edge_id": "3->2", "dynamic_weight_s": 10.0, "collapse_state": 0},
        ],
        "2": [],
    }
    cost_tri, path_tri = astar_path(triangle_adj, "0", "2", set(), triangle_nodes)
    assert path_tri == ["0", "3", "2"]
    assert math.isclose(cost_tri, 20.0, rel_tol=1e-7)


def test_needs_reroute_collapse_and_severe_congestion() -> None:
    """needs_reroute triggers on collapse (bypassing cooldown) and on severe congestion."""
    graph = {
        "adjacency": {
            "0": [{"to": "1", "edge_id": "0->1", "dynamic_weight_s": 10.0, "free_flow_time_s": 10.0, "collapse_state": 0}],
            "1": [{"to": "2", "edge_id": "1->2", "dynamic_weight_s": 10.0, "free_flow_time_s": 10.0, "collapse_state": 0}],
        },
        "collapsed_edges": [],
    }
    amb = {
        "id": "AMB-1",
        "current_node": "0",
        "remaining_path": ["0", "1", "2"],
        "last_reroute_tick": 40,
    }
    # No congestion: returns False
    assert not needs_reroute(amb, graph, tick=41)

    # Collapse state 2 on downstream edge: bypasses cooldown (tick=41, last_reroute=40)
    graph["adjacency"]["1"][0]["collapse_state"] = 2
    assert needs_reroute(amb, graph, tick=41)

    # Severe congestion: collapse_state == 1 and w_e - t0_e > 90.0
    graph["adjacency"]["1"][0]["collapse_state"] = 1
    graph["adjacency"]["1"][0]["free_flow_time_s"] = 10.0
    graph["adjacency"]["1"][0]["dynamic_weight_s"] = 110.0  # 110 - 10 = 100 > 90

    # Cooldown active: tick=41 - 40 = 1 < 3 -> False
    assert not needs_reroute(amb, graph, tick=41)

    # Cooldown expired: tick=43 - 40 = 3 >= 3 -> True
    assert needs_reroute(amb, graph, tick=43)


def test_is_severe_congestion() -> None:
    """is_severe_congestion returns True only when collapse_state==1 and w_e - t0_e > 90s."""
    normal_edge = {"collapse_state": 0, "free_flow_time_s": 10.0, "dynamic_weight_s": 120.0}
    assert not is_severe_congestion(normal_edge)

    mild_edge = {"collapse_state": 1, "free_flow_time_s": 10.0, "dynamic_weight_s": 50.0}
    assert not is_severe_congestion(mild_edge)

    severe_edge = {"collapse_state": 1, "free_flow_time_s": 10.0, "dynamic_weight_s": 110.0}
    assert is_severe_congestion(severe_edge)


def test_precompute_travel_times() -> None:
    """precompute_travel_times returns shortest times from sources."""
    g = make_simple_corridor_graph()
    times = precompute_travel_times(g, ["0", "2"])
    assert math.isclose(times[("0", "0")], 0.0, rel_tol=1e-7)
    assert math.isclose(times[("0", "4")], 40.0, rel_tol=1e-7)
    assert math.isclose(times[("2", "4")], 20.0, rel_tol=1e-7)


def test_make_dispatch_action() -> None:
    """make_dispatch_action creates fresh dict with exact seven canonical keys."""
    amb = {"id": "AMB-1"}
    inc = {"id": "INC-10"}
    hosp = {"id": "H1"}
    action = make_dispatch_action(amb, inc, hosp, ["0", "1"], ["1", "4"], "NORMAL")
    assert action["action_type"] in ACTION_TYPES
    assert action["reason_code"] in REASON_CODES
    assert action["ambulance_id"] == "AMB-1"
    assert action["incident_id"] == "INC-10"
    assert action["target_hospital_id"] == "H1"
    assert action["path_to_scene"] == ["0", "1"]
    assert action["path_to_hospital"] == ["1", "4"]


def test_solve_assignment() -> None:
    """solve_assignment matches rows and columns using linear_sum_assignment."""
    cost = [
        [10.0, 50.0],
        [40.0, 20.0],
    ]
    row_ids = ["AMB-1", "AMB-2"]
    col_ids = ["INC-1", "INC-2"]
    matches = solve_assignment(cost, row_ids, col_ids)
    assert matches == [("AMB-1", "INC-1"), ("AMB-2", "INC-2")]


# ---------------------------------------------------------------------------
# Integration Tests: route_adaptive(snapshot)
# ---------------------------------------------------------------------------


def test_route_adaptive_valid_fixture_and_validator() -> None:
    """Valid fixture produces valid actions passing validate_dispatch_actions."""
    snapshot = make_test_snapshot()
    actions = route_adaptive(snapshot)

    assert len(actions) == 1
    action = actions[0]
    assert action["action_type"] == "DISPATCH"
    assert action["ambulance_id"] == "AMB-1"
    assert action["incident_id"] == "INC-1"
    assert action["target_hospital_id"] == "H1"
    assert action["path_to_scene"] == ["0", "1", "2"]
    assert action["path_to_hospital"] == ["2", "3", "4"]
    assert action["reason_code"] in REASON_CODES

    # Must pass canonical contract validator without exception
    validate_dispatch_actions(snapshot, actions)


def test_route_adaptive_immutability() -> None:
    """Router must not mutate the input snapshot in any way."""
    snapshot = make_test_snapshot()
    snapshot_copy = copy.deepcopy(snapshot)

    _ = route_adaptive(snapshot)

    assert snapshot == snapshot_copy


def test_critical_preempts_minor() -> None:
    """1 idle ambulance with simultaneous s=3 and s=1 incidents dispatches s=3 first."""
    snapshot = make_test_snapshot()
    # Replace waiting incidents with two simultaneous incidents at same node
    snapshot["waiting_incidents"] = [
        {"id": "INC-MINOR", "node_id": "2", "severity": 1, "spawn_tick": 10, "stabilization_ticks": 2},
        {"id": "INC-CRITICAL", "node_id": "2", "severity": 3, "spawn_tick": 10, "stabilization_ticks": 4},
    ]

    actions = route_adaptive(snapshot)
    validate_dispatch_actions(snapshot, actions)

    assert len(actions) == 1
    assert actions[0]["action_type"] == "DISPATCH"
    assert actions[0]["incident_id"] == "INC-CRITICAL"


def test_zero_collapsed_edge_traversal() -> None:
    """No emitted path traverses an edge with collapse_state == 2."""
    snapshot = make_test_snapshot()
    # Collapse edge 1->2
    for edge in snapshot["graph"]["adjacency"]["1"]:
        if edge["to"] == "2":
            edge["collapse_state"] = 2
    snapshot["graph"]["collapsed_edges"].append("1->2")

    # Add bypass edge 0 -> 3 directly
    snapshot["graph"]["adjacency"]["0"].append(
        {"to": "3", "edge_id": "0->3", "length_m": 250.0, "free_flow_time_s": 25.0, "dynamic_weight_s": 25.0, "collapse_state": 0}
    )
    snapshot["graph"]["adjacency"]["3"].append(
        {"to": "0", "edge_id": "3->0", "length_m": 250.0, "free_flow_time_s": 25.0, "dynamic_weight_s": 25.0, "collapse_state": 0}
    )

    actions = route_adaptive(snapshot)
    validate_dispatch_actions(snapshot, actions)

    # Check that no action path contains step 1 -> 2
    for action in actions:
        for p in (action["path_to_scene"], action["path_to_hospital"]):
            for u, v in itertools.pairwise(p):
                assert not (u == "1" and v == "2")


def test_mid_trip_reroute_on_collapsed_edge() -> None:
    """Moving ambulance whose remaining path contains a collapsed edge emits REROUTE."""
    snapshot = make_test_snapshot()
    # Ambulance is moving towards scene 2, on edge 1->2 which is collapsed
    snapshot["ambulances"] = [
        {
            "id": "AMB-1",
            "state": "DISPATCHED_TO_SCENE",
            "current_node": "1",
            "target_incident_id": "INC-1",
            "target_hospital_id": "H1",
            "remaining_path": ["1", "2"],
            "last_reroute_tick": -10,
        }
    ]
    # Collapse edge 1->2
    for edge in snapshot["graph"]["adjacency"]["1"]:
        if edge["to"] == "2":
            edge["collapse_state"] = 2
    snapshot["graph"]["collapsed_edges"].append("1->2")

    # Add alternative detour 1 -> 3 -> 2
    snapshot["graph"]["adjacency"]["1"].append(
        {"to": "3", "edge_id": "1->3", "length_m": 150.0, "free_flow_time_s": 15.0, "dynamic_weight_s": 15.0, "collapse_state": 0}
    )
    snapshot["graph"]["adjacency"]["3"].append(
        {"to": "1", "edge_id": "3->1", "length_m": 150.0, "free_flow_time_s": 15.0, "dynamic_weight_s": 15.0, "collapse_state": 0}
    )

    actions = route_adaptive(snapshot)
    validate_dispatch_actions(snapshot, actions)

    assert len(actions) == 1
    action = actions[0]
    assert action["action_type"] == "REROUTE"
    assert action["reason_code"] == "REROUTED_COLLAPSE"
    assert action["ambulance_id"] == "AMB-1"
    # New path must not use 1->2
    for u, v in itertools.pairwise(action["path_to_scene"]):
        assert not (u == "1" and v == "2")


def test_overflow_penalty_when_capacity_exists() -> None:
    """No dispatch targets a full hospital if an open hospital exists."""
    snapshot = make_test_snapshot()
    # H1 is full (total 4, occupied 4)
    snapshot["hospitals"]["H1"]["physical_occupied"] = 4
    snapshot["hospitals"]["H1"]["shadow_reserved"] = 0
    # H2 is open (total 2, occupied 0)
    snapshot["hospitals"]["H2"]["physical_occupied"] = 0
    snapshot["hospitals"]["H2"]["shadow_reserved"] = 0

    actions = route_adaptive(snapshot)
    validate_dispatch_actions(snapshot, actions)

    assert len(actions) == 1
    # Must target H2, avoiding full hospital H1
    assert actions[0]["target_hospital_id"] == "H2"
    assert actions[0]["reason_code"] in ("DIVERTED_ER_FULL", "NORMAL")


def test_saturated_fallback() -> None:
    """When all hospitals are full, chooses earliest clearance hospital and does not drop real incidents."""
    snapshot = make_test_snapshot()
    # Both H1 and H2 are full
    # H1: bays 2, occupied 2, remaining clearance 500s
    snapshot["hospitals"]["H1"]["total_bays"] = 2
    snapshot["hospitals"]["H1"]["physical_occupied"] = 2
    snapshot["hospitals"]["H1"]["remaining_treatment_seconds"] = [500.0, 600.0]

    # H2: bays 2, occupied 2, remaining clearance 50s (earlier clearance!)
    snapshot["hospitals"]["H2"]["total_bays"] = 2
    snapshot["hospitals"]["H2"]["physical_occupied"] = 2
    snapshot["hospitals"]["H2"]["remaining_treatment_seconds"] = [50.0, 80.0]

    actions = route_adaptive(snapshot)
    validate_dispatch_actions(snapshot, actions)

    assert len(actions) == 1
    # Should choose H2 because of much earlier clearance
    assert actions[0]["target_hospital_id"] == "H2"
    assert actions[0]["incident_id"] == "INC-1"


def test_byte_for_byte_determinism_seed_42() -> None:
    """Two calls on the same snapshot produce byte-identical action lists."""
    snapshot = make_test_snapshot()

    actions_1 = route_adaptive(snapshot)
    actions_2 = route_adaptive(snapshot)

    dump_1 = json.dumps(actions_1, sort_keys=True)
    dump_2 = json.dumps(actions_2, sort_keys=True)

    assert dump_1 == dump_2


def test_canonical_enums_and_aliases() -> None:
    """Verify alias mappings (D11) and that only canonical states and reason codes are emitted."""
    # 1. Verify alias dictionaries
    assert STATE_ALIASES.get("EN_ROUTE_TO_SCENE") == "DISPATCHED_TO_SCENE"
    assert REASON_ALIASES.get("BUMPER_TURNAROUND") == "REROUTED_COLLAPSE"

    # 2. make_dispatch_action maps BUMPER_TURNAROUND to canonical REROUTED_COLLAPSE
    amb = {"id": "AMB-1"}
    inc = {"id": "INC-1"}
    hosp = {"id": "H1"}
    action = make_dispatch_action(
        amb, inc, hosp, ["0", "1"], ["1", "4"], "BUMPER_TURNAROUND", "REROUTE"
    )
    assert action["reason_code"] == "REROUTED_COLLAPSE"
    assert action["reason_code"] in REASON_CODES
    assert action["action_type"] in ACTION_TYPES

    # 3. Snapshot with ambulance state "EN_ROUTE_TO_SCENE" is recognized as active/moving
    snapshot = make_test_snapshot()
    snapshot["ambulances"] = [
        {
            "id": "AMB-1",
            "state": "EN_ROUTE_TO_SCENE",  # non-canonical alias in incoming payload
            "current_node": "1",
            "target_incident_id": "INC-1",
            "target_hospital_id": "H1",
            "remaining_path": ["1", "2"],
            "last_reroute_tick": -10,
        }
    ]
    # Collapse edge 1->2 and add detour 1->3->2
    for edge in snapshot["graph"]["adjacency"]["1"]:
        if edge["to"] == "2":
            edge["collapse_state"] = 2
    snapshot["graph"]["collapsed_edges"].append("1->2")
    snapshot["graph"]["adjacency"]["1"].append(
        {"to": "3", "edge_id": "1->3", "length_m": 150.0, "free_flow_time_s": 15.0, "dynamic_weight_s": 15.0, "collapse_state": 0}
    )
    snapshot["graph"]["adjacency"]["3"].append(
        {"to": "1", "edge_id": "3->1", "length_m": 150.0, "free_flow_time_s": 15.0, "dynamic_weight_s": 15.0, "collapse_state": 0}
    )

    actions = route_adaptive(snapshot)
    validate_dispatch_actions(snapshot, actions)

    assert len(actions) == 1
    assert actions[0]["action_type"] == "REROUTE"
    assert actions[0]["reason_code"] == "REROUTED_COLLAPSE"
    assert actions[0]["reason_code"] in REASON_CODES

