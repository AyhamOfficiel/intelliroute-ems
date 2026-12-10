"""D14 Invariant Tests for IntelliRoute EMS Engine & Routers.

Grounded in planning/brainstorm/DECISIONS.md:63-69,
planning/parts/PART-03-sim-engine.md:85-92, and
planning/GATES.md:104-109.
"""

from __future__ import annotations

import hashlib
import itertools
from typing import Any

from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

from contracts.schema import validate_dispatch_actions
from src.routers.adaptive_router import effective_occupancy, route_adaptive
from src.sim_engine import (
    canonical_payload_bytes,
    payload_sha256,
    run_engine,
)


def make_base_snapshot() -> dict[str, Any]:
    """Helper creating a valid snapshot on a 4-node corridor: 0 <-> 1 <-> 2 <-> 3."""
    nodes = {
        "0": {"id": "0", "x_m": 0.0, "y_m": 0.0, "lat": 36.71, "lon": 3.12},
        "1": {"id": "1", "x_m": 500.0, "y_m": 0.0, "lat": 36.71, "lon": 3.13},
        "2": {"id": "2", "x_m": 1000.0, "y_m": 0.0, "lat": 36.71, "lon": 3.14},
        "3": {"id": "3", "x_m": 1500.0, "y_m": 0.0, "lat": 36.71, "lon": 3.15},
    }
    adjacency = {
        "0": [
            {"to": "1", "edge_id": "0->1", "length_m": 500.0, "free_flow_time_s": 30.0, "dynamic_weight_s": 30.0, "collapse_state": 0},
        ],
        "1": [
            {"to": "0", "edge_id": "1->0", "length_m": 500.0, "free_flow_time_s": 30.0, "dynamic_weight_s": 30.0, "collapse_state": 0},
            {"to": "2", "edge_id": "1->2", "length_m": 500.0, "free_flow_time_s": 30.0, "dynamic_weight_s": 30.0, "collapse_state": 0},
        ],
        "2": [
            {"to": "1", "edge_id": "2->1", "length_m": 500.0, "free_flow_time_s": 30.0, "dynamic_weight_s": 30.0, "collapse_state": 0},
            {"to": "3", "edge_id": "2->3", "length_m": 500.0, "free_flow_time_s": 30.0, "dynamic_weight_s": 30.0, "collapse_state": 0},
        ],
        "3": [
            {"to": "2", "edge_id": "3->2", "length_m": 500.0, "free_flow_time_s": 30.0, "dynamic_weight_s": 30.0, "collapse_state": 0},
        ],
    }
    hospitals = {
        "H1": {
            "id": "H1",
            "name": "Hospital One",
            "node_id": "0",
            "total_bays": 5,
            "physical_occupied": 2,
            "shadow_reserved": 0,
            "remaining_treatment_seconds": [120.0, 300.0],
        },
        "H2": {
            "id": "H2",
            "name": "Hospital Two",
            "node_id": "3",
            "total_bays": 4,
            "physical_occupied": 1,
            "shadow_reserved": 0,
            "remaining_treatment_seconds": [180.0],
        },
    }
    ambulances = [
        {
            "id": "AMB-1",
            "state": "IDLE",
            "current_node": "1",
            "remaining_path": ["1"],
            "target_incident_id": None,
            "target_hospital_id": None,
            "last_reroute_tick": -10,
        }
    ]
    waiting_incidents = [
        {
            "id": "INC-1",
            "node_id": "2",
            "severity": 3,
            "spawn_tick": 1,
            "stabilization_ticks": 4,
        }
    ]
    return {
        "tick": 5,
        "dt_seconds": 30.0,
        "graph": {"nodes": nodes, "adjacency": adjacency, "collapsed_edges": []},
        "hospitals": hospitals,
        "ambulances": ambulances,
        "waiting_incidents": waiting_incidents,
    }


# ---------------------------------------------------------------------------
# Invariant 1: Zero overflow when capacity exists (DECISIONS.md:65, D14.1)
# ---------------------------------------------------------------------------
@settings(max_examples=500, suppress_health_check=[HealthCheck.too_slow])
@given(
    h1_bays=st.integers(min_value=2, max_value=8),
    h1_occ=st.integers(min_value=0, max_value=8),
    h2_bays=st.integers(min_value=2, max_value=8),
    h2_occ=st.integers(min_value=0, max_value=8),
    sev=st.sampled_from([1, 2, 3]),
)
def test_zero_overflow_when_capacity_exists(h1_bays: int, h1_occ: int, h2_bays: int, h2_occ: int, sev: int):
    """D14.1: If any hospital has N_eff < c_h, no assignment to full hospital and caused_er_overflow is False."""
    snapshot = make_base_snapshot()
    hospitals = snapshot["hospitals"]
    hospitals["H1"]["total_bays"] = h1_bays
    hospitals["H1"]["physical_occupied"] = h1_occ
    hospitals["H1"]["shadow_reserved"] = 0
    hospitals["H2"]["total_bays"] = h2_bays
    hospitals["H2"]["physical_occupied"] = h2_occ
    hospitals["H2"]["shadow_reserved"] = 0
    snapshot["waiting_incidents"][0]["severity"] = sev

    # Ensure at least one hospital has free capacity
    h1_has_cap = effective_occupancy(hospitals["H1"]) < h1_bays
    h2_has_cap = effective_occupancy(hospitals["H2"]) < h2_bays
    if not (h1_has_cap or h2_has_cap):
        # Force capacity on H2 for this property check
        hospitals["H2"]["physical_occupied"] = 0
        h2_has_cap = True

    actions = route_adaptive(snapshot)
    validate_dispatch_actions(snapshot, actions)
    assert len(actions) == 1, "Expected exactly 1 dispatch action"

    for action in actions:
        if action["action_type"] == "DISPATCH":
            chosen_hosp = hospitals[action["target_hospital_id"]]
            n_eff = effective_occupancy(chosen_hosp)
            # The chosen hospital must have had capacity
            assert n_eff < chosen_hosp["total_bays"], (
                f"Assigned to saturated hospital {chosen_hosp['id']} (N_eff={n_eff} >= c_h={chosen_hosp['total_bays']}) "
                f"while system had available capacity!"
            )


# ---------------------------------------------------------------------------
# Invariant 2: Zero collapsed-edge traversal after reroute (DECISIONS.md:66, D14.2)
# ---------------------------------------------------------------------------
def test_no_collapsed_edge_traversal_after_reroute():
    """D14.2: Actions at or after collapse have no edge with collapse_state == 2."""
    # Graph: 0 <-> 1 <-> 2 <-> 3 with alternative detour: 1 <-> 4 <-> 2
    nodes = {
        "0": {"id": "0", "x_m": 0.0, "y_m": 0.0},
        "1": {"id": "1", "x_m": 100.0, "y_m": 0.0},
        "2": {"id": "2", "x_m": 200.0, "y_m": 0.0},
        "3": {"id": "3", "x_m": 300.0, "y_m": 0.0},
        "4": {"id": "4", "x_m": 150.0, "y_m": 100.0},
    }
    adjacency = {
        "0": [{"to": "1", "edge_id": "0->1", "dynamic_weight_s": 10.0, "collapse_state": 0}],
        "1": [
            {"to": "0", "edge_id": "1->0", "dynamic_weight_s": 10.0, "collapse_state": 0},
            {"to": "2", "edge_id": "1->2", "dynamic_weight_s": 10.0, "collapse_state": 2},  # COLLAPSED
            {"to": "4", "edge_id": "1->4", "dynamic_weight_s": 15.0, "collapse_state": 0},
        ],
        "2": [
            {"to": "1", "edge_id": "2->1", "dynamic_weight_s": 10.0, "collapse_state": 2},  # COLLAPSED
            {"to": "3", "edge_id": "2->3", "dynamic_weight_s": 10.0, "collapse_state": 0},
            {"to": "4", "edge_id": "2->4", "dynamic_weight_s": 15.0, "collapse_state": 0},
        ],
        "3": [{"to": "2", "edge_id": "3->2", "dynamic_weight_s": 10.0, "collapse_state": 0}],
        "4": [
            {"to": "1", "edge_id": "4->1", "dynamic_weight_s": 15.0, "collapse_state": 0},
            {"to": "2", "edge_id": "4->2", "dynamic_weight_s": 15.0, "collapse_state": 0},
        ],
    }
    collapsed_edges = ["1->2", "2->1"]
    snapshot = {
        "tick": 45,
        "dt_seconds": 30.0,
        "graph": {"nodes": nodes, "adjacency": adjacency, "collapsed_edges": collapsed_edges},
        "hospitals": {
            "H1": {"id": "H1", "node_id": "3", "total_bays": 5, "physical_occupied": 0, "shadow_reserved": 0}
        },
        "ambulances": [
            {
                "id": "AMB-1",
                "state": "IDLE",
                "current_node": "0",
                "remaining_path": ["0"],
                "target_incident_id": None,
                "target_hospital_id": None,
                "last_reroute_tick": -10,
            }
        ],
        "waiting_incidents": [
            {"id": "INC-1", "node_id": "2", "severity": 3, "spawn_tick": 45, "stabilization_ticks": 4}
        ],
    }

    actions = route_adaptive(snapshot)
    validate_dispatch_actions(snapshot, actions)
    assert len(actions) == 1

    for action in actions:
        for path_key in ("path_to_scene", "path_to_hospital"):
            path = action[path_key]
            for u, v in itertools.pairwise(path):
                eid = f"{u}->{v}"
                assert eid not in collapsed_edges, f"Path used collapsed edge {eid}"
                matching = [e for e in adjacency.get(u, []) if e["to"] == v]
                assert matching, f"No edge {u}->{v}"
                assert matching[0].get("collapse_state", 0) != 2, f"Edge {eid} has collapse_state == 2"


# ---------------------------------------------------------------------------
# Invariant 3: Bit-for-bit seed-42 determinism (DECISIONS.md:67, D14.3)
# ---------------------------------------------------------------------------
def test_seed42_byte_identical_payload(tmp_path):
    """D14.3: Two runs of run_engine(seed=42) produce byte-identical canonical payloads."""
    out_a = tmp_path / "sim_a.json"
    out_b = tmp_path / "sim_b.json"

    payload_a = run_engine(seed=42, max_ticks=20, output_path=str(out_a))
    payload_b = run_engine(seed=42, max_ticks=20, output_path=str(out_b))

    bytes_a = canonical_payload_bytes(payload_a)
    bytes_b = canonical_payload_bytes(payload_b)

    assert bytes_a == bytes_b, "Seed 42 canonical payload bytes diverged between two runs!"

    hash_a = hashlib.sha256(bytes_a).hexdigest()
    hash_b = hashlib.sha256(bytes_b).hexdigest()
    assert hash_a == hash_b
    assert payload_sha256(payload_a) == hash_a


# ---------------------------------------------------------------------------
# Invariant 4: Critical over minor (DECISIONS.md:68, D14.4)
# ---------------------------------------------------------------------------
def test_critical_preempts_minor():
    """D14.4: 1 idle ambulance with simultaneous s=3 and s=1 dispatches s=3 first."""
    snapshot = make_base_snapshot()
    # 1 idle ambulance at node 1
    snapshot["ambulances"] = [
        {
            "id": "AMB-1",
            "state": "IDLE",
            "current_node": "1",
            "remaining_path": ["1"],
            "target_incident_id": None,
            "target_hospital_id": None,
            "last_reroute_tick": -10,
        }
    ]
    # Simultaneous incidents: INC-MINOR has lower id and equal tick
    snapshot["waiting_incidents"] = [
        {"id": "INC-01-MINOR", "node_id": "2", "severity": 1, "spawn_tick": 10, "stabilization_ticks": 2},
        {"id": "INC-02-CRITICAL", "node_id": "2", "severity": 3, "spawn_tick": 10, "stabilization_ticks": 4},
    ]

    actions = route_adaptive(snapshot)
    validate_dispatch_actions(snapshot, actions)

    assert len(actions) == 1
    assert actions[0]["action_type"] == "DISPATCH"
    assert actions[0]["incident_id"] == "INC-02-CRITICAL", (
        f"Critical incident (s=3) was not dispatched first! Dispatched: {actions[0]['incident_id']}"
    )


# ---------------------------------------------------------------------------
# Invariant 5: Saturated earliest-clearance fallback (DECISIONS.md:69, D14.5)
# ---------------------------------------------------------------------------
def test_saturated_earliest_clearance_fallback():
    """D14.5: When all hospitals are full, chooses earliest clearance and does not leave real incidents on slack."""
    snapshot = make_base_snapshot()
    # Fully saturate both hospitals
    snapshot["hospitals"]["H1"]["total_bays"] = 2
    snapshot["hospitals"]["H1"]["physical_occupied"] = 2
    snapshot["hospitals"]["H1"]["shadow_reserved"] = 0
    # H1 earliest clearance: 30 seconds
    snapshot["hospitals"]["H1"]["remaining_treatment_seconds"] = [30.0, 90.0]

    snapshot["hospitals"]["H2"]["total_bays"] = 2
    snapshot["hospitals"]["H2"]["physical_occupied"] = 2
    snapshot["hospitals"]["H2"]["shadow_reserved"] = 0
    # H2 earliest clearance: 600 seconds
    snapshot["hospitals"]["H2"]["remaining_treatment_seconds"] = [600.0, 900.0]

    snapshot["ambulances"] = [
        {
            "id": "AMB-1",
            "state": "IDLE",
            "current_node": "1",
            "remaining_path": ["1"],
            "target_incident_id": None,
            "target_hospital_id": None,
            "last_reroute_tick": -10,
        }
    ]
    snapshot["waiting_incidents"] = [
        {"id": "INC-REAL", "node_id": "1", "severity": 3, "spawn_tick": 5, "stabilization_ticks": 4}
    ]

    actions = route_adaptive(snapshot)
    validate_dispatch_actions(snapshot, actions)

    assert len(actions) == 1
    act = actions[0]
    assert act["action_type"] == "DISPATCH"
    assert act["incident_id"] == "INC-REAL"
    # Even though both are full, H1 has much earlier clearance (30s vs 600s)
    assert act["target_hospital_id"] == "H1"


# ---------------------------------------------------------------------------
# Seam & Engine Regression Tests (Gates G2 - G5)
# ---------------------------------------------------------------------------

def test_fractional_edge_traversal_across_ticks():
    """G2: Ambulance traversing an edge with travel time > dt_seconds does not freeze."""
    from src.sim_engine import advance_world, make_initial_snapshot

    # Edge free flow 45.0s -> siren time = 45.0 / 1.35 = 33.33s > 30.0s dt
    map_data = {
        "nodes": {"A": {"id": "A"}, "B": {"id": "B"}},
        "adjacency": {"A": [{"to": "B", "edge_id": "A->B", "free_flow_time_s": 45.0}], "B": []},
        "hospitals": {},
        "stations": {"S1": {"node_id": "A"}},
    }
    snap = make_initial_snapshot(map_data, ((), ()))
    snap["ambulances"][0]["state"] = "DISPATCHED_TO_SCENE"
    snap["ambulances"][0]["remaining_path"] = ["A", "B"]

    # Tick 1: Progresses along edge, does not reach B, edge_traversal_remaining_s decrements
    snap = advance_world(snap, [], 30.0, ((), ()), [], {})
    amb = snap["ambulances"][0]
    assert amb["current_node"] == "A"
    assert amb["remaining_path"] == ["A", "B"]
    assert amb.get("edge_traversal_remaining_s", 0.0) > 0.0

    # Tick 2: Completes remaining 3.33s, arrives at B
    snap = advance_world(snap, [], 30.0, ((), ()), [], {})
    amb2 = snap["ambulances"][0]
    assert amb2["current_node"] == "B"
    assert len(amb2["remaining_path"]) <= 1


def test_hospital_queue_wait_delays_bed_tick():
    """G3: Saturated ER holds ambulance in queue and delays er_bed_tick."""
    from src.sim_engine import advance_world, make_initial_snapshot

    map_data = {
        "nodes": {"H": {"id": "H"}},
        "adjacency": {"H": []},
        "hospitals": {
            "H1": {
                "id": "H1",
                "node_id": "H",
                "total_bays": 1,
                "physical_occupied": 1,
                "remaining_treatment_seconds": [60.0],
            }
        },
        "stations": {"S1": {"node_id": "H"}},
    }
    sched = (({"id": "INC-1", "spawn_tick": 0, "node_id": "H", "severity": 3, "stabilization_ticks": 1},), ())
    inc_meta = {"INC-1": {"id": "INC-1", "spawn_tick": 0, "severity": 3}}
    completed = []

    snap = make_initial_snapshot(map_data, sched)
    amb = snap["ambulances"][0]
    amb["state"] = "EN_ROUTE_TO_HOSPITAL"
    amb["target_hospital_id"] = "H1"
    amb["target_incident_id"] = "INC-1"
    amb["remaining_path"] = ["H"]
    amb["arrive_scene_tick"] = 5

    # Tick 1: Arrives at saturated hospital H1; enters queue wait, caused_er_overflow=True
    snap = advance_world(snap, [], 30.0, sched, completed, inc_meta)
    amb = snap["ambulances"][0]
    assert len(completed) == 0
    assert amb["caused_er_overflow"] is True
    assert amb.get("er_queue_wait_s", 0.0) > 0.0

    # Tick 2: Still queued (queue wait decaying)
    snap = advance_world(snap, [], 30.0, sched, completed, inc_meta)
    assert len(completed) == 0

    # Ticks 3-5: Queue clears, handover (2 ticks), then completes
    for _ in range(3):
        snap = advance_world(snap, [], 30.0, sched, completed, inc_meta)

    assert len(completed) == 1
    rec = completed[0]
    assert rec["er_bed_tick"] > 2  # delayed well past tick 2
    assert rec["caused_er_overflow"] is True
    assert rec["er_queue_wait_s"] >= 60.0


def test_collision_counter_only_on_bumper_turnaround():
    """G4: REROUTED_COLLAPSE registers 0 collisions; BUMPER_TURNAROUND registers 1."""
    from src.sim_engine import advance_world, make_initial_snapshot

    map_data = {
        "nodes": {"0": {"id": "0"}},
        "adjacency": {"0": []},
        "hospitals": {},
        "stations": {"S1": {"node_id": "0"}},
    }
    snap = make_initial_snapshot(map_data, ((), ()))
    amb = snap["ambulances"][0]
    amb["state"] = "DISPATCHED_TO_SCENE"

    # Action 1: Anticipatory reroute
    act1 = [
        {
            "ambulance_id": amb["id"],
            "action_type": "REROUTE",
            "reason_code": "REROUTED_COLLAPSE",
            "path_to_scene": ["0"],
        }
    ]
    snap = advance_world(snap, act1, 30.0, ((), ()), [], {})
    assert snap["ambulances"][0]["blocked_link_hits"] == 0
    assert snap["ambulances"][0]["bumper_collisions"] == 0

    # Action 2: Physical bumper turnaround
    act2 = [
        {
            "ambulance_id": amb["id"],
            "action_type": "REROUTE",
            "reason_code": "BUMPER_TURNAROUND",
            "path_to_scene": ["0"],
        }
    ]
    snap = advance_world(snap, act2, 30.0, ((), ()), [], {})
    assert snap["ambulances"][0]["blocked_link_hits"] == 1
    assert snap["ambulances"][0]["bumper_collisions"] == 1


def test_seam_snapshot_projection_for_naive():
    """G5: adapt_snapshot_for_naive projects DISPATCHED_TO_SCENE and EN_ROUTE_TO_HOSPITAL without mutating original."""
    from src.sim_engine import adapt_snapshot_for_naive, make_initial_snapshot

    map_data = {
        "nodes": {"A": {"id": "A"}, "B": {"id": "B"}},
        "adjacency": {"A": [{"to": "B", "edge_id": "A->B", "free_flow_time_s": 10.0}], "B": []},
        "hospitals": {},
        "stations": {"S1": {"node_id": "A"}},
    }
    snap = make_initial_snapshot(map_data, ((), ()))
    snap["ambulances"][0]["state"] = "DISPATCHED_TO_SCENE"
    snap["ambulances"][0]["remaining_path"] = ["A", "B"]

    projected = adapt_snapshot_for_naive(snap)
    assert projected["ambulances"][0]["state"] == "TO_SCENE"
    # Original snapshot remains unmutated
    assert snap["ambulances"][0]["state"] == "DISPATCHED_TO_SCENE"


def test_hospital_mean_treatment_s_propagation():
    """Per-hospital mean_treatment_s is preserved in snapshot and used on bay admission."""
    from src.sim_engine import advance_world, make_initial_snapshot

    map_data = {
        "nodes": {"H": {"id": "H"}},
        "adjacency": {"H": []},
        "hospitals": {
            "H4": {
                "id": "H4",
                "node_id": "H",
                "total_bays": 2,
                "mean_treatment_s": 1500.0,
                "physical_occupied": 0,
                "remaining_treatment_seconds": [],
            }
        },
        "stations": {"S1": {"node_id": "H"}},
    }
    sched = (({"id": "INC-1", "spawn_tick": 0, "node_id": "H", "severity": 2, "stabilization_ticks": 1},), ())
    inc_meta = {"INC-1": {"id": "INC-1", "spawn_tick": 0, "severity": 2}}

    snap = make_initial_snapshot(map_data, sched)
    assert snap["hospitals"]["H4"]["mean_treatment_s"] == 1500.0

    amb = snap["ambulances"][0]
    amb["state"] = "EN_ROUTE_TO_HOSPITAL"
    amb["target_hospital_id"] = "H4"
    amb["target_incident_id"] = "INC-1"
    amb["remaining_path"] = ["H"]

    snap = advance_world(snap, [], 30.0, sched, [], inc_meta)
    # 1500.0 appended on admission, then decayed by dt_seconds (30.0) in step 4
    assert snap["hospitals"]["H4"]["remaining_treatment_seconds"] == [1470.0]


def test_hospital_queue_wait_depth_aware():
    """Saturated ER assigns depth-aware queue wait matching ARCHITECTURE.md Section 2.2."""
    from src.sim_engine import advance_world, make_initial_snapshot

    map_data = {
        "nodes": {"H": {"id": "H"}},
        "adjacency": {"H": []},
        "hospitals": {
            "H4": {
                "id": "H4",
                "node_id": "H",
                "total_bays": 2,
                "mean_treatment_s": 1500.0,
                "physical_occupied": 2,
                "remaining_treatment_seconds": [60.0, 120.0],
            }
        },
        "stations": {"S1": {"node_id": "H"}},
    }
    sched = ((), ())
    snap = make_initial_snapshot(map_data, sched)

    for idx in range(3):
        amb = snap["ambulances"][idx]
        amb["state"] = "EN_ROUTE_TO_HOSPITAL"
        amb["target_hospital_id"] = "H4"
        amb["target_incident_id"] = f"INC-{idx + 1}"
        amb["remaining_path"] = ["H"]

    snap = advance_world(snap, [], 30.0, sched, [], {})
    # Remaining queue_wait_remaining_s after initial dt=30.0 decay:
    # AMB-1 (idx=0): 60.0 - 30.0 = 30.0
    # AMB-2 (idx=1): 120.0 - 30.0 = 90.0
    # AMB-3 (idx=2): 120.0 + (2 // 2) * 1500.0 - 30.0 = 1590.0
    assert snap["ambulances"][0]["queue_wait_remaining_s"] == 30.0
    assert snap["ambulances"][1]["queue_wait_remaining_s"] == 90.0
    assert snap["ambulances"][2]["queue_wait_remaining_s"] == 1590.0




def test_scenario_traffic_is_applied_to_graph_costs(tmp_path):
    """Scenario v/c inputs must change road flow and BPR travel time."""
    normal = run_engine(scenario_id="SCENARIO_1_UNCONGESTED_BASELINE", max_ticks=1, output_path=str(tmp_path / "normal.json"))
    stress = run_engine(scenario_id="SCENARIO_4_COMPOUND_REGIONAL_SATURATION", max_ticks=1, output_path=str(tmp_path / "stress.json"))
    normal_edge = normal["graph"]["adjacency"]["W01"][0]
    stress_edge = stress["graph"]["adjacency"]["W01"][0]
    assert normal_edge["flow_vph"] > 0
    assert stress_edge["flow_vph"] > normal_edge["flow_vph"]
    assert stress_edge["dynamic_weight_s"] > normal_edge["dynamic_weight_s"]


def test_unknown_scenario_id_fails_loudly(tmp_path):
    """A typo must never silently execute the first scenario."""
    import pytest

    with pytest.raises(ValueError, match="Unknown scenario_id"):
        run_engine(scenario_id="SCENARIO_DOES_NOT_EXIST", max_ticks=1, output_path=str(tmp_path / "invalid.json"))


def test_engine_payload_contains_replayable_tick_frames(tmp_path):
    """The exported simulation payload must contain the UI replay frame contract."""
    payload = run_engine(max_ticks=3, output_path=str(tmp_path / "replay.json"))
    assert len(payload["ticks"]) == 3
    frame = payload["ticks"][0]
    assert frame["tick"] == 1
    assert frame["ambulances"]
    assert "current_node" in frame["ambulances"][0]
    assert "hospitals" in frame


def test_physical_travel_uses_dynamic_congestion_weight():
    """Actual ambulance traversal must use the same dynamic cost used by routing."""
    from src.sim_engine import advance_world, make_initial_snapshot

    map_data = {
        "nodes": {"A": {"id": "A"}, "B": {"id": "B"}},
        "adjacency": {
            "A": [{"to": "B", "edge_id": "A->B", "free_flow_time_s": 45.0, "dynamic_weight_s": 90.0}],
            "B": [],
        },
        "hospitals": {},
        "stations": {"S1": {"node_id": "A"}},
    }
    snapshot = make_initial_snapshot(map_data, ((), ()))
    snapshot["ambulances"][0]["state"] = "DISPATCHED_TO_SCENE"
    snapshot["ambulances"][0]["remaining_path"] = ["A", "B"]

    advanced = advance_world(snapshot, [], 30.0, ((), ()), [], {})
    ambulance = advanced["ambulances"][0]
    assert ambulance["current_node"] == "A"
    assert ambulance["edge_traversal_remaining_s"] == 60.0


def test_all_four_scenarios_complete_and_deterministic(tmp_path):
    """All 4 canonical scenarios must pass invariants and match SHA-256 across runs."""
    import json
    from pathlib import Path

    scenarios_data = json.loads((Path(__file__).resolve().parent.parent / "data" / "scenarios.json").read_text(encoding="utf-8"))
    scenario_ids = list(scenarios_data.keys())
    assert len(scenario_ids) == 4

    for idx, sid in enumerate(scenario_ids):
        p1 = run_engine(scenario_id=sid, seed=42, max_ticks=200, output_path=str(tmp_path / f"r1_{idx}.json"))
        p2 = run_engine(scenario_id=sid, seed=42, max_ticks=200, output_path=str(tmp_path / f"r2_{idx}.json"))
        h1 = hashlib.sha256(canonical_payload_bytes(p1)).hexdigest()
        h2 = hashlib.sha256(canonical_payload_bytes(p2)).hexdigest()
        assert h1 == h2, f"{sid} trace SHA-256 non-deterministic"
        assert all(v != "failed" for v in p1["trace"]["invariant_status"].values()), f"{sid} invariant failed: {p1['trace']['invariant_status']}"
        assert len(p1["trace"]["completed_incidents"]) > 0, f"{sid} completed 0 incidents"

