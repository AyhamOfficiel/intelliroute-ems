"""Capacity-Aware Adaptive Router (PART-02).

Pure functional implementation of the adaptive world's dispatch and reroute decisions.
Grounded in docs/ARCHITECTURE.md:100-165, docs/VARIABLES_AND_MAP_SPEC.md:52-115,
and planning/parts/PART-02-adaptive-router.md.
"""

from __future__ import annotations

import heapq
import math
from typing import Any

import numpy as np
from scipy.optimize import linear_sum_assignment

from contracts.schema import DispatchAction, SeamSnapshot, validate_dispatch_actions

# ---------------------------------------------------------------------------
# Canonical Constants
# ---------------------------------------------------------------------------

# docs/ARCHITECTURE.md:106, docs/VARIABLES_AND_MAP_SPEC.md:82
BPR_ALPHA: float = 0.15

# docs/ARCHITECTURE.md:106
BPR_ALPHA_ARTERIAL: float = 0.25

# docs/ARCHITECTURE.md:106, docs/VARIABLES_AND_MAP_SPEC.md:83
BPR_BETA: float = 4.0

# docs/ARCHITECTURE.md:102, docs/VARIABLES_AND_MAP_SPEC.md:56
COLLAPSE_WEIGHT_S: float = 1e6

# docs/VARIABLES_AND_MAP_SPEC.md:56, planning/brainstorm/DECISIONS.md:57
NO_REACHABLE_FACTOR: int = 10

# docs/ARCHITECTURE.md:109
SIREN_BASE: float = 1.0

# docs/ARCHITECTURE.md:109
SIREN_GAIN: float = 0.35

# docs/ARCHITECTURE.md:109
SIREN_DECAY: float = 0.8

# docs/ARCHITECTURE.md:146, docs/VARIABLES_AND_MAP_SPEC.md:96, planning/brainstorm/DECISIONS.md:57
P_OVER: float = 10000.0

# docs/ARCHITECTURE.md:147, docs/VARIABLES_AND_MAP_SPEC.md:104
DELTA_HYST: float = 90.0

# docs/VARIABLES_AND_MAP_SPEC.md:58, planning/brainstorm/DECISIONS.md:57
SLACK_FACTOR: float = 50000.0

# docs/ARCHITECTURE.md:152, docs/VARIABLES_AND_MAP_SPEC.md:114
OMEGA_AGE: float = 15.0

# docs/VARIABLES_AND_MAP_SPEC.md:112, docs/ARCHITECTURE.md:155
SEVERITY_WEIGHTS: dict[int, int] = {1: 1, 2: 4, 3: 9}

# docs/VARIABLES_AND_MAP_SPEC.md:94
DEFAULT_MEAN_TREATMENT_S: float = 1080.0

# planning/brainstorm/DECISIONS.md:61
SEVERE_MARGIN_S: float = 90.0

# docs/VARIABLES_AND_MAP_SPEC.md:105, planning/brainstorm/DECISIONS.md:61
REROUTE_COOLDOWN_TICKS: int = 3

# planning/brainstorm/DECISIONS.md:37
TIE_DECIMALS: int = 6
UNREACHABLE_PENALTY: float = 1e9  # finite stand-in for infinite cost, far above any real cost

# Alias mappings (planning/brainstorm/DECISIONS.md:53, planning/parts/PART-00-contract.md:73-74)
STATE_ALIASES: dict[str, str] = {
    "EN_ROUTE_TO_SCENE": "DISPATCHED_TO_SCENE",
}

REASON_ALIASES: dict[str, str] = {
    "BUMPER_TURNAROUND": "REROUTED_COLLAPSE",
}

__all__ = ("route_adaptive",)


# ---------------------------------------------------------------------------
# Pure Helpers
# ---------------------------------------------------------------------------


def siren_decay(r: float) -> float:
    """Compute siren advantage decay multiplier gamma_siren(r).

    docs/ARCHITECTURE.md:109:
    gamma_siren(r) = 1.0 + 0.35 * exp(-0.8 * r**2)
    """
    return SIREN_BASE + SIREN_GAIN * math.exp(-SIREN_DECAY * (r**2))


def bpr_edge_time(edge: dict[str, Any], flow_vph: float = 0.0) -> float:
    """Calculate BPR dynamic travel time w_e(t) with siren decay.

    docs/ARCHITECTURE.md:102-106, planning/brainstorm/DECISIONS.md:57
    """
    if edge.get("collapse_state") == 2:
        return COLLAPSE_WEIGHT_S

    t0_e = float(edge.get("free_flow_time_s", 0.0))
    c_e = float(edge.get("capacity_vph", 1800.0))
    alpha_e = float(edge.get("bpr_alpha", BPR_ALPHA_ARTERIAL if edge.get("is_arterial") else BPR_ALPHA))
    beta_e = float(edge.get("bpr_beta", BPR_BETA))

    r_e = flow_vph / c_e if c_e > 0.0 else 0.0
    gamma = siren_decay(r_e)

    return (t0_e / gamma) * (1.0 + alpha_e * (r_e**beta_e))


def effective_occupancy(hospital: dict[str, Any]) -> int:
    """Compute effective occupancy N_eff = physical_occupied + shadow_reserved.

    docs/ARCHITECTURE.md:119, docs/VARIABLES_AND_MAP_SPEC.md:57
    """
    return int(hospital.get("physical_occupied", 0) + hospital.get("shadow_reserved", 0))


def clearance_wait(hospital: dict[str, Any], n_eff: int) -> float:
    """Expected offload wait W_det for the next ambulance sent to hospital.

    docs/ARCHITECTURE.md:127-129, docs/VARIABLES_AND_MAP_SPEC.md:94
    """
    c_h = int(hospital.get("total_bays", 1))
    if n_eff < c_h:
        return 0.0

    idx = n_eff - c_h
    r_h = sorted(hospital.get("remaining_treatment_seconds", []))
    if not r_h:
        r_val = 0.0
    else:
        # Clamp to the last element when list is short
        r_val = float(r_h[min(idx, len(r_h) - 1)])

    mean_treatment_s = float(hospital.get("mean_treatment_s", DEFAULT_MEAN_TREATMENT_S))
    mu_h = 1.0 / mean_treatment_s

    return float(r_val + math.floor((n_eff - c_h) / c_h) / mu_h)


def end_to_end_cost(
    pickup_s: float,
    transport_s: float,
    wait_s: float,
    n_eff: int,
    bays: int,
    prev_target: tuple[str, str] | None,
    incident_id: str,
    hospital_id: str,
    tau_stab_s: float = 0.0,
) -> float:
    """Calculate end-to-end mission cost J(a, i, h; t).

    docs/ARCHITECTURE.md:139-147, docs/VARIABLES_AND_MAP_SPEC.md:113
    """
    p_over_term = P_OVER * max(0, n_eff - bays + 1)
    hyst_term = DELTA_HYST if (prev_target is not None and prev_target == (incident_id, hospital_id)) else 0.0
    return float(pickup_s + tau_stab_s + transport_s + wait_s + p_over_term - hyst_term)


def assignment_cost(j_cost: float, severity: int, age_ticks: int) -> float:
    """Compute assignment cost matrix entry C_a,i(t).

    docs/ARCHITECTURE.md:152, docs/VARIABLES_AND_MAP_SPEC.md:112,114
    """
    weight = float(SEVERITY_WEIGHTS.get(severity, severity**2))
    return float(j_cost / weight - OMEGA_AGE * age_ticks)


def is_severe_congestion(edge: dict[str, Any]) -> bool:
    """Check whether an edge meets the severe congestion criterion.

    planning/brainstorm/DECISIONS.md:61, docs/ARCHITECTURE.md:176-178
    """
    if edge.get("collapse_state") != 1:
        return False
    w_e = float(edge.get("dynamic_weight_s", bpr_edge_time(edge, edge.get("flow_vph", 0.0))))
    t0_e = float(edge.get("free_flow_time_s", 0.0))
    return (w_e - t0_e) > SEVERE_MARGIN_S


def needs_reroute(
    ambulance: dict[str, Any],
    graph: dict[str, Any],
    tick: int,
) -> bool:
    """Check whether a moving ambulance requires a mid-trip reroute.

    planning/brainstorm/DECISIONS.md:61, docs/ARCHITECTURE.md:191,
    docs/VARIABLES_AND_MAP_SPEC.md:105
    """
    rem_path = ambulance.get("remaining_path", [])
    if len(rem_path) < 2:
        return False

    adjacency = graph.get("adjacency", {})
    collapsed_edges = set(graph.get("collapsed_edges", []))

    has_collapse = False
    has_severe = False

    for i in range(len(rem_path) - 1):
        u, v = rem_path[i], rem_path[i + 1]
        for edge in adjacency.get(u, []):
            if edge.get("to") == v:
                if edge.get("collapse_state") == 2 or edge.get("edge_id") in collapsed_edges:
                    has_collapse = True
                elif is_severe_congestion(edge):
                    has_severe = True
                break

    if has_collapse:
        return True

    if has_severe:
        last_reroute = ambulance.get("last_reroute_tick", -999)
        if tick - last_reroute >= REROUTE_COOLDOWN_TICKS:
            return True

    return False


def astar_path(
    adjacency: dict[str, list[dict[str, Any]]],
    start: str,
    goal: str,
    banned_edges: set[str] | None = None,
    nodes: dict[str, Any] | None = None,
) -> tuple[float, list[str]]:
    """A* search over dynamic weights with deterministic min-F tie-breaking.

    planning/brainstorm/DECISIONS.md:37,73, docs/ARCHITECTURE.md:145
    """
    if banned_edges is None:
        banned_edges = set()

    if start == goal:
        return 0.0, [start]

    def heuristic(u: str) -> float:
        if nodes is not None and goal in nodes and u in nodes:
            u_node = nodes[u]
            g_node = nodes[goal]
            if "x_m" in u_node and "x_m" in g_node:
                dx = g_node["x_m"] - u_node["x_m"]
                dy = g_node["y_m"] - u_node["y_m"]
                # Admissible lower bound in seconds at peak speed (35 m/s)
                return math.hypot(dx, dy) / 35.0
        return 0.0

    start_h = heuristic(start)
    # Heap stores: (round(f_score, TIE_DECIMALS), node_id, g_cost, path)
    pq: list[tuple[float, str, float, list[str]]] = [
        (round(start_h, TIE_DECIMALS), start, 0.0, [start])
    ]
    visited_g: dict[str, float] = {start: 0.0}

    while pq:
        _, curr, g, path = heapq.heappop(pq)

        if curr == goal:
            return g, path

        if g > visited_g.get(curr, float("inf")):
            continue

        edges = sorted(adjacency.get(curr, []), key=lambda e: (e.get("to", ""), e.get("edge_id", "")))
        for edge in edges:
            if edge.get("collapse_state") == 2 or edge.get("edge_id") in banned_edges:
                continue

            v = edge["to"]
            w = float(edge.get("dynamic_weight_s", edge.get("free_flow_time_s", 0.0)))
            new_g = g + w

            if new_g < visited_g.get(v, float("inf")):
                visited_g[v] = new_g
                f_score = new_g + heuristic(v)
                heapq.heappush(
                    pq,
                    (round(f_score, TIE_DECIMALS), v, new_g, path + [v]),
                )

    return float("inf"), []


def precompute_travel_times(
    graph: dict[str, Any],
    sources: list[str],
) -> dict[tuple[str, str], float]:
    """Precompute all-sources shortest travel times using Dijkstra.

    planning/brainstorm/DECISIONS.md:71-73
    """
    adjacency = graph.get("adjacency", {})
    collapsed_edges = set(graph.get("collapsed_edges", []))
    times: dict[tuple[str, str], float] = {}

    for source in sources:
        dist: dict[str, float] = {source: 0.0}
        pq: list[tuple[float, str]] = [(0.0, source)]

        while pq:
            d, u = heapq.heappop(pq)
            # heap entries hold the time rounded to TIE_DECIMALS, so compare against the rounded best
            # time; comparing with the unrounded value wrongly discards nodes when rounding goes up
            if d > round(dist.get(u, float("inf")), TIE_DECIMALS):
                continue

            edges = sorted(adjacency.get(u, []), key=lambda e: (e.get("to", ""), e.get("edge_id", "")))
            for edge in edges:
                if edge.get("collapse_state") == 2 or edge.get("edge_id") in collapsed_edges:
                    w = COLLAPSE_WEIGHT_S
                else:
                    w = float(edge.get("dynamic_weight_s", edge.get("free_flow_time_s", 0.0)))

                new_d = d + w
                if new_d < dist.get(edge["to"], float("inf")):
                    dist[edge["to"]] = new_d
                    heapq.heappush(pq, (round(new_d, TIE_DECIMALS), edge["to"]))

        for target, d in dist.items():
            times[(source, target)] = d

    return times


def solve_assignment(
    cost: list[list[float]],
    row_ids: list[str],
    col_ids: list[str],
) -> list[tuple[str, str]]:
    """Solve the linear sum assignment with scipy.optimize.linear_sum_assignment.

    planning/brainstorm/DECISIONS.md:37, docs/ARCHITECTURE.md:30,155
    """
    if not row_ids or not col_ids or not cost or not cost[0]:
        return []

    cost_matrix = np.array(cost, dtype=float)
    # Unreachable pairs (infinite cost) must not reach the solver: scipy raises
    # "cost matrix is infeasible" when a row has no finite option. Use a huge finite
    # penalty instead and leave such pairings unassigned in the result.
    unreachable = ~np.isfinite(cost_matrix)
    cost_matrix = np.where(unreachable, UNREACHABLE_PENALTY, cost_matrix)
    cost_matrix = np.round(cost_matrix, TIE_DECIMALS)

    row_ind, col_ind = linear_sum_assignment(cost_matrix)
    matches = [
        (row_ids[r], col_ids[c])
        for r, c in zip(row_ind, col_ind)
        if not unreachable[r, c]
    ]
    matches.sort(key=lambda m: m[0])
    return matches


def make_dispatch_action(
    ambulance: dict[str, Any],
    incident: dict[str, Any],
    hospital: dict[str, Any],
    path_to_scene: list[str],
    path_to_hospital: list[str],
    reason_code: str,
    action_type: str = "DISPATCH",
) -> dict[str, Any]:
    """Construct a validated DispatchAction dictionary.

    docs/ARCHITECTURE.md:207-218
    """
    canonical_reason = REASON_ALIASES.get(reason_code, reason_code)
    return {
        "ambulance_id": ambulance["id"],
        "action_type": action_type,
        "incident_id": incident["id"],
        "target_hospital_id": hospital["id"],
        "path_to_scene": list(path_to_scene),
        "path_to_hospital": list(path_to_hospital),
        "reason_code": canonical_reason,
    }


# ---------------------------------------------------------------------------
# Public Orchestration Entry Point
# ---------------------------------------------------------------------------


def route_adaptive(snapshot: SeamSnapshot) -> list[DispatchAction]:
    """Compute dispatch and reroute decisions for the adaptive world.

    Pure function: reads snapshot, never writes it, passes outputs through
    contracts.schema.validate_dispatch_actions before returning.
    """
    tick = int(snapshot.get("tick", 0))
    dt_seconds = float(snapshot.get("dt_seconds", 30.0))
    graph = snapshot.get("graph", {})
    adjacency = graph.get("adjacency", {})
    nodes = graph.get("nodes", {})
    collapsed_edges = set(graph.get("collapsed_edges", []))
    hospitals = snapshot.get("hospitals", {})

    idle_ambs = sorted(
        [
            a
            for a in snapshot.get("ambulances", [])
            if STATE_ALIASES.get(a.get("state"), a.get("state")) == "IDLE"
        ],
        key=lambda a: a["id"],
    )
    waiting_incs = sorted(
        snapshot.get("waiting_incidents", []),
        key=lambda i: i["id"],
    )
    hosp_list = sorted(hospitals.values(), key=lambda h: h["id"])

    # 1. Precompute travel times from idle ambulance and incident source nodes
    sources = sorted(
        {a["current_node"] for a in idle_ambs} | {i["node_id"] for i in waiting_incs}
    )
    travel_times = precompute_travel_times(graph, sources)

    actions: list[DispatchAction] = []

    # 2. Dispatch idle ambulances to waiting incidents
    if idle_ambs and waiting_incs and hosp_list:
        cost_matrix: list[list[float]] = []
        best_hospitals: dict[tuple[str, str], tuple[dict[str, Any], float]] = {}

        for amb in idle_ambs:
            row: list[float] = []
            for inc in waiting_incs:
                amb_node = amb["current_node"]
                inc_node = inc["node_id"]
                pickup_s = travel_times.get((amb_node, inc_node), float("inf"))

                tau_stab_s = float(inc.get("stabilization_ticks", 0)) * dt_seconds
                prev_target = (
                    amb.get("target_incident_id"),
                    amb.get("target_hospital_id"),
                )

                best_j = float("inf")
                best_h: dict[str, Any] = hosp_list[0]

                for hosp in hosp_list:
                    hosp_node = hosp["node_id"]
                    transport_s = travel_times.get((inc_node, hosp_node), float("inf"))

                    # Fallback for unreachable hospital under finite weights
                    if transport_s >= COLLAPSE_WEIGHT_S:
                        # Use NO_REACHABLE_FACTOR * baseline
                        t0_fallback = float(hosp.get("free_flow_time_s", 30.0))
                        transport_s = NO_REACHABLE_FACTOR * t0_fallback

                    n_eff = effective_occupancy(hosp)
                    bays = int(hosp.get("total_bays", 1))
                    wait_s = clearance_wait(hosp, n_eff)

                    j_val = end_to_end_cost(
                        pickup_s=pickup_s,
                        transport_s=transport_s,
                        wait_s=wait_s,
                        n_eff=n_eff,
                        bays=bays,
                        prev_target=prev_target,
                        incident_id=inc["id"],
                        hospital_id=hosp["id"],
                        tau_stab_s=tau_stab_s,
                    )

                    key = (round(j_val, TIE_DECIMALS), hosp["id"])
                    best_key = (round(best_j, TIE_DECIMALS), best_h["id"])
                    if key < best_key:
                        best_j = j_val
                        best_h = hosp

                age_ticks = tick - int(inc.get("spawn_tick", tick))
                c_ai = assignment_cost(best_j, int(inc["severity"]), age_ticks)
                row.append(c_ai)
                best_hospitals[(amb["id"], inc["id"])] = (best_h, best_j)

            cost_matrix.append(row)

        row_ids = [a["id"] for a in idle_ambs]
        col_ids = [i["id"] for i in waiting_incs]

        # Feasibility slack columns if ambulances exceed incidents
        num_slack = max(0, len(idle_ambs) - len(waiting_incs))
        if num_slack > 0:
            for s_idx in range(num_slack):
                slack_col_id = f"SLACK_{s_idx}"
                col_ids.append(slack_col_id)
                for r_idx in range(len(idle_ambs)):
                    cost_matrix[r_idx].append(SLACK_FACTOR)

        assignments = solve_assignment(cost_matrix, row_ids, col_ids)

        for amb_id, col_id in assignments:
            if col_id.startswith("SLACK_"):
                continue

            inc_id = col_id
            amb = next(a for a in idle_ambs if a["id"] == amb_id)
            inc = next(i for i in waiting_incs if i["id"] == inc_id)
            hosp, _ = best_hospitals[(amb_id, inc_id)]

            amb_node = amb["current_node"]
            inc_node = inc["node_id"]
            hosp_node = hosp["node_id"]

            _, path_to_scene = astar_path(adjacency, amb_node, inc_node, collapsed_edges, nodes)
            if not path_to_scene:
                _, path_to_scene = astar_path(adjacency, amb_node, inc_node, set(), nodes)

            _, path_to_hosp = astar_path(adjacency, inc_node, hosp_node, collapsed_edges, nodes)
            if not path_to_hosp:
                _, path_to_hosp = astar_path(adjacency, inc_node, hosp_node, set(), nodes)

            # Determine reason code: check if nearest hospital was full
            nearest_hosp = min(
                hosp_list,
                key=lambda h: (
                    travel_times.get((inc_node, h["node_id"]), float("inf")),
                    h["id"],
                ),
            )
            nearest_full = effective_occupancy(nearest_hosp) >= int(nearest_hosp.get("total_bays", 1))

            if nearest_full and hosp["id"] != nearest_hosp["id"]:
                reason_code = "DIVERTED_ER_FULL"
            else:
                reason_code = "NORMAL"

            action = make_dispatch_action(
                ambulance=amb,
                incident=inc,
                hospital=hosp,
                path_to_scene=path_to_scene,
                path_to_hospital=path_to_hosp,
                reason_code=reason_code,
                action_type="DISPATCH",
            )
            actions.append(action)

    # 3. Mid-trip reroutes for moving ambulances
    moving_ambs = sorted(
        [
            a
            for a in snapshot.get("ambulances", [])
            if STATE_ALIASES.get(a.get("state"), a.get("state")) != "IDLE"
        ],
        key=lambda a: a["id"],
    )

    for amb in moving_ambs:
        if needs_reroute(amb, graph, tick):
            curr_node = amb["current_node"]
            target_hosp_id = amb.get("target_hospital_id")
            if target_hosp_id in hospitals:
                hosp = hospitals[target_hosp_id]
            else:
                hosp = hosp_list[0]
            hosp_node = hosp["node_id"]

            target_inc_id = amb.get("target_incident_id", "")
            target_inc = next(
                (i for i in snapshot.get("waiting_incidents", []) if i.get("id") == target_inc_id),
                None,
            )

            amb_state = STATE_ALIASES.get(amb.get("state"), amb.get("state"))
            if amb_state == "EN_ROUTE_TO_HOSPITAL":
                path_to_scene = [curr_node]
                _, path_to_hosp = astar_path(adjacency, curr_node, hosp_node, collapsed_edges, nodes)
                if not path_to_hosp:
                    _, path_to_hosp = astar_path(adjacency, curr_node, hosp_node, set(), nodes)
            else:
                inc_node = target_inc["node_id"] if target_inc else curr_node
                _, path_to_scene = astar_path(adjacency, curr_node, inc_node, collapsed_edges, nodes)
                if not path_to_scene:
                    _, path_to_scene = astar_path(adjacency, curr_node, inc_node, set(), nodes)
                _, path_to_hosp = astar_path(adjacency, inc_node, hosp_node, collapsed_edges, nodes)
                if not path_to_hosp:
                    _, path_to_hosp = astar_path(adjacency, inc_node, hosp_node, set(), nodes)

            mock_inc = target_inc or {"id": target_inc_id}
            action = make_dispatch_action(
                ambulance=amb,
                incident=mock_inc,
                hospital=hosp,
                path_to_scene=path_to_scene,
                path_to_hospital=path_to_hosp,
                reason_code="REROUTED_COLLAPSE",
                action_type="REROUTE",
            )
            actions.append(action)

    # 4. Final validation before returning
    validate_dispatch_actions(snapshot, actions)
    return actions
