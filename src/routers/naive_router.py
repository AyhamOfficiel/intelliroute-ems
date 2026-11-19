"""Baseline router (Track 2): FIFO RTA-only dispatch, nearest ED, static free-flow paths.

Public seam: select_naive_dispatches(snapshot) -> list[DispatchAction]. Reads the snapshot only.
"""
import heapq
import math


def shortest_path_free_flow(adjacency: dict, start_node: str, goal_node: str,
                            banned_edges: set[str]) -> tuple[float, list[str]]:
    """Binary-heap Dijkstra on free_flow_time_s; returns (inf, []) when the goal is unreachable."""
    dist = {start_node: 0.0}
    prev = {}
    done = set()
    heap = [(0.0, start_node)]
    while heap:
        cost, u = heapq.heappop(heap)
        if u in done:
            continue
        done.add(u)
        if u == goal_node:
            break
        for edge in adjacency.get(u, ()):
            if edge["edge_id"] in banned_edges:
                continue
            v = edge["to"]
            new_cost = cost + edge["free_flow_time_s"]
            if new_cost < dist.get(v, math.inf):
                dist[v] = new_cost
                prev[v] = u
                heapq.heappush(heap, (new_cost, v))
    if goal_node not in done:
        return math.inf, []
    path = [goal_node]
    while path[-1] != start_node:
        path.append(prev[path[-1]])
    path.reverse()
    return dist[goal_node], path


def _cheapest(adjacency: dict, candidates: list[tuple[str, str, str]]):
    """candidates: (candidate_id, start_node, goal_node). Returns (candidate_id, path) with the
    minimum (round(cost, 6), candidate_id), or None when no candidate can reach its goal."""
    best = None
    for cid, start, goal in candidates:
        cost, path = shortest_path_free_flow(adjacency, start, goal, set())
        if cost == math.inf:
            continue
        key = (round(cost, 6), cid)
        if best is None or key < best[0]:
            best = (key, cid, path)
    return None if best is None else (best[1], best[2])


def select_naive_dispatches(snapshot: dict) -> list[dict]:
    adjacency = snapshot["graph"]["adjacency"]
    collapsed = set(snapshot["graph"]["collapsed_edges"])
    hospitals = sorted(snapshot["hospitals"].values(), key=lambda h: h["id"])
    # shortcut: only IDLE ambulances are recruited (RETURNING units wait), as the baseline spec says
    idle = sorted((a for a in snapshot["ambulances"] if a["state"] == "IDLE"), key=lambda a: a["id"])
    waiting = sorted(snapshot["waiting_incidents"], key=lambda i: (i["spawn_tick"], i["id"]))
    actions = []

    for inc in waiting:
        if not idle:
            break
        scene = _cheapest(adjacency, [(a["id"], a["current_node"], inc["node_id"]) for a in idle])
        # hospital choice deliberately ignores physical_occupied, shadow_reserved and total_bays
        hosp = _cheapest(adjacency, [(h["id"], inc["node_id"], h["node_id"]) for h in hospitals])
        if scene is None or hosp is None:
            continue
        amb_id, path_to_scene = scene
        hospital_id, path_to_hospital = hosp
        idle = [a for a in idle if a["id"] != amb_id]
        actions.append({
            "ambulance_id": amb_id,
            "action_type": "DISPATCH",
            "incident_id": inc["id"],
            "target_hospital_id": hospital_id,
            "path_to_scene": path_to_scene,
            "path_to_hospital": path_to_hospital,
            "reason_code": "NORMAL",
        })

    for amb in sorted(snapshot["ambulances"], key=lambda a: a["id"]):
        if amb["state"] not in ("TO_SCENE", "TO_HOSP"):
            continue
        u, path = amb["current_node"], amb["remaining_path"]
        next_index = 1 if path and path[0] == u else 0
        if next_index >= len(path):
            continue
        v = path[next_index]
        if f"{u}->{v}" not in collapsed:  # baseline only reacts once it stands at the tail node u
            continue
        banned = {f"{u}->{v}", f"{v}->{u}"}
        destination = path[-1]
        _, detour = shortest_path_free_flow(adjacency, u, destination, banned)
        if not detour:
            # shortcut: no detour exists -> no action, the ambulance stays blocked;
            # upgrade when the sim defines a contraflow-crawl policy for the baseline
            continue
        if amb["state"] == "TO_SCENE":
            path_to_scene = detour
            hospital = snapshot["hospitals"].get(amb["target_hospital_id"])
            path_to_hospital = (shortest_path_free_flow(adjacency, destination, hospital["node_id"], banned)[1]
                                if hospital else [])
        else:
            path_to_scene, path_to_hospital = [], detour
        actions.append({
            "ambulance_id": amb["id"],
            "action_type": "REROUTE",
            "incident_id": amb["target_incident_id"],
            "target_hospital_id": amb["target_hospital_id"],
            "path_to_scene": path_to_scene,
            "path_to_hospital": path_to_hospital,
            "reason_code": "BUMPER_TURNAROUND",
        })
    return actions
