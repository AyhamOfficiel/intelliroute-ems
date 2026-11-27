"""QG-1.1: the road map is one strongly connected directed graph covering every node."""
import json
from pathlib import Path

MAP_PATH = Path(__file__).resolve().parent.parent / "data" / "city_map.json"


def load_map():
    return json.loads(MAP_PATH.read_text(encoding="utf-8"))


def reachable(start, neighbours):
    seen, stack = {start}, [start]
    while stack:
        for nxt in neighbours.get(stack.pop(), ()):
            if nxt not in seen:
                seen.add(nxt)
                stack.append(nxt)
    return seen


def test_every_edge_connects_known_nodes():
    city = load_map()
    nodes = set(city["nodes"])
    for edge in city["edges"]:
        assert edge["from"] in nodes and edge["to"] in nodes, f"edge {edge['edge_id']} uses an unknown node"


def test_hospitals_and_stations_are_graph_nodes():
    city = load_map()
    nodes = set(city["nodes"])
    assert set(city["hospitals"]) == {"H1", "H2", "H3", "H4", "H5"}
    for kind in ("hospitals", "stations"):
        for key, item in city[kind].items():
            assert item["node_id"] in nodes, f"{kind[:-1]} {key} sits on unknown node {item['node_id']}"


def test_graph_is_strongly_connected():
    city = load_map()
    nodes = sorted(city["nodes"])
    forward, backward = {}, {}
    for edge in city["edges"]:
        forward.setdefault(edge["from"], []).append(edge["to"])
        backward.setdefault(edge["to"], []).append(edge["from"])
    # strongly connected <=> one node reaches everything AND everything reaches that node
    assert reachable(nodes[0], forward) == set(nodes), "some node cannot be reached from the others"
    assert reachable(nodes[0], backward) == set(nodes), "some node cannot reach the others"


def test_edge_times_are_positive():
    for edge in load_map()["edges"]:
        assert edge["free_flow_time_s"] > 0, f"edge {edge['edge_id']} has a non-positive travel time"
