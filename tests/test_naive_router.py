"""Seam tests for the baseline router and KPI aggregator (Track 2).

Run: pytest tests/test_naive_router.py
"""
import copy
import math

from src.routers.naive_router import select_naive_dispatches, shortest_path_free_flow
from src.telemetry.kpi_aggregator import compare_naive_vs_adaptive, compute_run_kpis

KPI_KEYS = {"mean_critical_rtp_min", "mean_overall_rtp_min", "mean_rta_min", "total_er_overflow_events",
            "total_er_ramping_wait_min", "total_blocked_link_hits", "mean_survival_prob"}

try:
    from contracts.schema import validate_dispatch_actions
except ImportError:
    # shortcut: local stand-in mirroring ARCHITECTURE.md section 3.2 until Track 1 freezes
    # contracts/schema.py; delete this block once the real validator exists.
    def validate_dispatch_actions(snapshot, actions):
        keys = {"ambulance_id", "action_type", "incident_id", "target_hospital_id",
                "path_to_scene", "path_to_hospital", "reason_code"}
        reasons = {"NORMAL", "DIVERTED_ER_FULL", "REROUTED_COLLAPSE", "BUMPER_TURNAROUND"}
        nodes = set(snapshot["graph"]["nodes"])
        ambulances = {a["id"]: a for a in snapshot["ambulances"]}
        seen = set()
        for act in actions:
            assert set(act) == keys, f"bad keys: {set(act) ^ keys}"
            assert act["action_type"] in {"DISPATCH", "REROUTE"}
            assert act["reason_code"] in reasons
            assert act["ambulance_id"] in ambulances and act["ambulance_id"] not in seen
            seen.add(act["ambulance_id"])
            assert act["target_hospital_id"] in snapshot["hospitals"]
            for key in ("path_to_scene", "path_to_hospital"):
                assert all(n in nodes for n in act[key]), f"unknown node in {key}"
            first = act["path_to_scene"] or act["path_to_hospital"]
            assert first and first[0] == ambulances[act["ambulance_id"]]["current_node"]
        return True


def check_contract(snapshot, actions):
    assert validate_dispatch_actions(snapshot, actions) in (None, True)


def make_snapshot(edges, hospitals, ambulances, incidents=(), collapsed=()):
    """edges: (u, v, free_flow_s); hospitals: id -> (node, bays, physical, shadow)."""
    adjacency, nodes = {}, set()
    for u, v, t in edges:
        eid = f"{u}->{v}"
        adjacency.setdefault(u, []).append({
            "to": v, "edge_id": eid, "free_flow_time_s": float(t),
            "dynamic_weight_s": t * 1.3, "collapse_state": 2 if eid in collapsed else 0})
        nodes.update((u, v))
    amb_list = []
    for amb_id, state, node, path, inc_id, hosp_id in ambulances:
        nodes.add(node)
        amb_list.append({"id": amb_id, "state": state, "current_node": node,
                         "target_incident_id": inc_id, "target_hospital_id": hosp_id,
                         "remaining_path": list(path), "last_reroute_tick": -10})
    hosp = {}
    for hid, (node, bays, phys, shadow) in hospitals.items():
        nodes.add(node)
        hosp[hid] = {"id": hid, "node_id": node, "total_bays": bays, "physical_occupied": phys,
                     "shadow_reserved": shadow, "remaining_treatment_seconds": [90.0, 210.0]}
    inc_list = [{"id": i, "node_id": n, "severity": s, "spawn_tick": t, "stabilization_ticks": 4}
                for i, n, s, t in incidents]
    return {
        "tick": 30, "dt_seconds": 30.0,
        "graph": {"nodes": {n: {"id": n, "x_m": 0.0, "y_m": 0.0} for n in nodes},
                  "adjacency": adjacency, "collapsed_edges": list(collapsed)},
        "hospitals": hosp, "ambulances": amb_list, "waiting_incidents": inc_list,
    }


def test_dijkstra_free_flow_and_banned_edges():
    edges = [("A", "B", 5), ("B", "D", 5), ("A", "C", 3), ("C", "D", 4)]
    adjacency = make_snapshot(edges, {}, [])["graph"]["adjacency"]
    adjacency["A"][1]["dynamic_weight_s"] = 999.0  # congestion must not influence the baseline

    assert shortest_path_free_flow(adjacency, "A", "D", set()) == (7.0, ["A", "C", "D"])
    assert shortest_path_free_flow(adjacency, "A", "D", {"C->D"}) == (10.0, ["A", "B", "D"])
    assert shortest_path_free_flow(adjacency, "A", "A", set()) == (0.0, ["A"])
    cost, path = shortest_path_free_flow(adjacency, "A", "D", {"C->D", "B->D"})
    assert cost == float("inf") and path == []


def test_ignores_ed_crowding():
    edges = [("N0", "N17", 30), ("N17", "N24", 25), ("N17", "N21", 90)]
    hospitals = {"H4": ("N24", 2, 6, 0), "H1": ("N21", 8, 0, 0)}  # H4 saturated 6/2, H1 open 0/8
    snapshot = make_snapshot(edges, hospitals, [("AMB-1", "IDLE", "N0", ["N0"], None, None)],
                             incidents=[("INC-01", "N17", 3, 28)])
    actions = select_naive_dispatches(snapshot)
    check_contract(snapshot, actions)
    assert len(actions) == 1
    act = actions[0]
    assert act["action_type"] == "DISPATCH" and act["reason_code"] == "NORMAL"
    assert act["target_hospital_id"] == "H4"
    assert act["path_to_scene"] == ["N0", "N17"] and act["path_to_hospital"] == ["N17", "N24"]


def test_fifo_order_and_ambulance_tiebreak():
    edges = [("S", "P", 10), ("S", "Q", 10), ("S", "R", 10),
             ("P", "Hn", 5), ("Q", "Hn", 5), ("R", "Hn", 5)]
    hospitals = {"H1": ("Hn", 4, 0, 0)}
    both_at_s = [("AMB-2", "IDLE", "S", ["S"], None, None), ("AMB-1", "IDLE", "S", ["S"], None, None)]
    incidents = [("INC-A", "P", 1, 7), ("INC-C", "R", 1, 5), ("INC-B", "Q", 1, 5)]
    snapshot = make_snapshot(edges, hospitals, both_at_s, incidents)
    actions = select_naive_dispatches(snapshot)
    check_contract(snapshot, actions)
    # FIFO by (spawn_tick, id): INC-B, INC-C served first; INC-A waits (no third ambulance).
    # Equal free-flow cost -> lowest ambulance id wins the tie.
    assert [(a["incident_id"], a["ambulance_id"]) for a in actions] == [("INC-B", "AMB-1"), ("INC-C", "AMB-2")]

    # A nearer ambulance beats a lower id.
    edges2 = edges + [("Far", "S", 40), ("S", "Far", 40)]
    mixed = [("AMB-1", "IDLE", "Far", ["Far"], None, None), ("AMB-2", "IDLE", "S", ["S"], None, None)]
    snapshot2 = make_snapshot(edges2, hospitals, mixed, [("INC-B", "Q", 1, 5)])
    actions2 = select_naive_dispatches(snapshot2)
    check_contract(snapshot2, actions2)
    assert [a["ambulance_id"] for a in actions2] == ["AMB-2"]


def test_reactive_bumper_turnaround():
    # A also has its own detour (A->E->D), so a router that looked ahead would react at A already.
    edges = [("A", "B", 10), ("B", "C", 10), ("C", "D", 10), ("B", "E", 15), ("E", "D", 15), ("D", "F", 5),
             ("A", "E", 20)]
    collapsed = ["B->C", "C->B"]
    hospitals = {"H1": ("F", 4, 0, 0)}

    # At A the collapsed link B->C is not the immediate next edge: no reaction yet.
    at_a = [("AMB-1", "TO_HOSP", "A", ["A", "B", "C", "D"], "INC-1", "H1")]
    snap_a = make_snapshot(edges, hospitals, at_a, collapsed=collapsed)
    assert select_naive_dispatches(snap_a) == []

    # At tail node B the next edge B->C is collapsed: REROUTE / BUMPER_TURNAROUND.
    at_b = [("AMB-1", "TO_HOSP", "B", ["B", "C", "D"], "INC-1", "H1"),
            ("AMB-2", "TO_SCENE", "B", ["B", "C", "D"], "INC-2", "H1"),
            ("AMB-3", "IDLE", "B", ["B"], None, None)]
    snap_b = make_snapshot(edges, hospitals, at_b, collapsed=collapsed)
    actions = select_naive_dispatches(snap_b)
    check_contract(snap_b, actions)
    by_amb = {a["ambulance_id"]: a for a in actions}
    assert set(by_amb) == {"AMB-1", "AMB-2"}  # the IDLE ambulance is never rerouted
    for act in actions:
        assert act["action_type"] == "REROUTE" and act["reason_code"] == "BUMPER_TURNAROUND"
    assert by_amb["AMB-1"]["path_to_hospital"] == ["B", "E", "D"] and by_amb["AMB-1"]["path_to_scene"] == []
    assert by_amb["AMB-2"]["path_to_scene"] == ["B", "E", "D"]
    assert by_amb["AMB-2"]["path_to_hospital"] == ["D", "F"]

    # Dispatch itself is blind to the collapse: free-flow path still crosses B->C.
    idle = [("AMB-1", "IDLE", "A", ["A"], None, None)]
    snap_d = make_snapshot(edges, hospitals, idle, [("INC-9", "D", 2, 3)], collapsed)
    dispatch = select_naive_dispatches(snap_d)
    assert dispatch[0]["path_to_scene"] == ["A", "B", "C", "D"]


def test_snapshot_immutability():
    edges = [("A", "B", 10), ("B", "C", 10), ("C", "D", 10), ("B", "E", 15), ("E", "D", 15), ("D", "F", 5)]
    ambulances = [("AMB-1", "IDLE", "A", ["A"], None, None),
                  ("AMB-2", "TO_HOSP", "B", ["B", "C", "D"], "INC-1", "H1")]
    snapshot = make_snapshot(edges, {"H1": ("F", 4, 0, 0)}, ambulances,
                             [("INC-9", "D", 3, 3)], collapsed=["B->C", "C->B"])
    snapshot_before = copy.deepcopy(snapshot)
    actions = select_naive_dispatches(snapshot)
    assert len(actions) == 2
    assert snapshot == copy.deepcopy(snapshot_before)

    # Returned paths must be fresh lists, not aliases into the snapshot.
    for act in actions:
        act["path_to_scene"].append("MUTATED")
        act["path_to_hospital"].append("MUTATED")
    assert snapshot == snapshot_before


def _incident(severity, spawn, arrive, bed, wait_s=0.0, overflow=False, hits=0, dt=30.0):
    return {"severity": severity, "spawn_tick": spawn, "arrive_scene_tick": arrive, "er_bed_tick": bed,
            "er_queue_wait_s": wait_s, "caused_er_overflow": overflow, "blocked_link_hits": hits,
            "dt_seconds": dt}


def test_kpi_aggregator_math():
    # Empty run: every KPI is 0.0 and nothing raises.
    empty = compute_run_kpis({"completed_incidents": []})
    assert set(empty) == KPI_KEYS and all(v == 0.0 for v in empty.values())

    # Meriem's worked example (QG-3.2): severity 3, 2.5 min drive + 25 min queue = 27.5 min RTP.
    # spawn 0 -> bed tick 55 at dt = 30 s gives exactly 27.5 min.
    baseline = compute_run_kpis({"completed_incidents": [_incident(3, 0, 5, 55, wait_s=1500.0)]})
    assert baseline["mean_critical_rtp_min"] == 27.5
    assert abs(baseline["mean_survival_prob"] - 1 / (1 + math.exp(0.12 * (27.5 - 25.0)))) < 1e-6
    assert round(baseline["mean_survival_prob"], 3) == 0.426
    adaptive = compute_run_kpis({"completed_incidents": [_incident(3, 0, 5, 15)]})  # 7.5 min RTP
    assert adaptive["mean_critical_rtp_min"] == 7.5
    assert round(adaptive["mean_survival_prob"], 3) == 0.891

    # Mixed severities: hand-computed values.
    incidents = [
        _incident(3, 0, 4, 20, wait_s=60.0, overflow=True, hits=1),            # RTP 10 min, RTA 2 min
        _incident(2, 10, 12, 70, wait_s=120.0, overflow=True, hits=2),         # RTP 30 min, RTA 1 min
        _incident(1, 20, 26, 140, wait_s=0.0, hits=0),                         # RTP 60 min, RTA 3 min
    ]
    kpis = compute_run_kpis({"completed_incidents": incidents})
    assert kpis["mean_critical_rtp_min"] == 10.0
    assert abs(kpis["mean_overall_rtp_min"] - (10.0 + 30.0 + 60.0) / 3) < 1e-9
    assert abs(kpis["mean_rta_min"] - (2.0 + 1.0 + 3.0) / 3) < 1e-9
    assert kpis["mean_rta_min"] <= kpis["mean_overall_rtp_min"]
    assert kpis["total_er_overflow_events"] == 2
    assert abs(kpis["total_er_ramping_wait_min"] - 3.0) < 1e-9
    assert kpis["total_blocked_link_hits"] == 3
    expected = (1 / (1 + math.exp(0.12 * (10 - 25.0))) + 1 / (1 + math.exp(0.05 * (30 - 60.0)))
                + 1 / (1 + math.exp(0.02 * (60 - 120.0)))) / 3
    assert abs(kpis["mean_survival_prob"] - expected) < 1e-6

    # Extreme delays must not overflow math.exp.
    late = compute_run_kpis({"completed_incidents": [_incident(3, 0, 5, 200000)]})
    assert 0.0 <= late["mean_survival_prob"] < 1e-6

    # Naive vs adaptive comparison: lower-is-better metrics report reduction, survival reports gain.
    comparison = compare_naive_vs_adaptive(baseline, adaptive)
    assert set(comparison) == KPI_KEYS
    crit = comparison["mean_critical_rtp_min"]
    assert crit["naive"] == 27.5 and crit["adaptive"] == 7.5 and crit["abs_delta"] == -20.0
    assert abs(crit["pct_improvement"] - 100 * 20.0 / 27.5) < 1e-9
    surv = comparison["mean_survival_prob"]
    assert abs(surv["abs_delta"] - 0.465) < 1e-3 and surv["pct_improvement"] > 0
    assert comparison["total_blocked_link_hits"]["pct_improvement"] == 0.0  # 0 -> 0: no division by zero
