"""precompute_travel_times must reach every node even when road times have many decimals."""
from src.routers.adaptive_router import precompute_travel_times


def _graph(edges):
    adjacency = {}
    for u, v, seconds in edges:
        adjacency.setdefault(u, []).append(
            {"to": v, "edge_id": f"{u}->{v}", "free_flow_time_s": seconds, "dynamic_weight_s": seconds, "collapse_state": 0})
    return {"adjacency": adjacency, "collapsed_edges": []}


def test_chain_is_fully_reachable_when_rounding_goes_up():
    # 1.0000006 s rounds UP to 1.000001 s at 6 decimals; B used to be discarded and C became unreachable
    times = precompute_travel_times(_graph([("A", "B", 1.0000006), ("B", "C", 1.0), ("C", "D", 1.0)]), ["A"])
    assert abs(times[("A", "C")] - 2.0000006) < 1e-6
    assert abs(times[("A", "D")] - 3.0000006) < 1e-6


def test_every_source_reaches_every_node_on_the_real_map_with_traffic():
    import json
    from pathlib import Path
    from src.sim_engine import apply_scenario_traffic, make_initial_snapshot, build_immutable_schedule, isolated_rng

    root = Path(__file__).resolve().parent.parent
    city = json.loads((root / "data" / "city_map.json").read_text(encoding="utf-8"))
    scenarios = json.loads((root / "data" / "scenarios.json").read_text(encoding="utf-8"))
    scenario = next(iter(scenarios.values()))
    snapshot = make_initial_snapshot(city, build_immutable_schedule(scenario, isolated_rng(42)))
    apply_scenario_traffic(snapshot, scenario)  # adds irrational-looking congested road times
    graph = snapshot["graph"]
    nodes = sorted(graph["adjacency"])
    times = precompute_travel_times(graph, nodes)
    missing = [(a, b) for a in nodes for b in nodes if (a, b) not in times]
    assert not missing, f"{len(missing)} node pairs are unreachable, e.g. {missing[:3]}"
