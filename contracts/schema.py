"""Canonical contracts and validator for the IntelliRoute EMS seam."""

AMBULANCE_STATES = (
    "IDLE",
    "DISPATCHED_TO_SCENE",
    "ON_SCENE_TRIAGE",
    "EN_ROUTE_TO_HOSPITAL",
    "HANDOVER_AT_ER",
    "RETURNING_REPOSITIONING",
)

COLLAPSE_STATES = (0, 1, 2)

ACTION_TYPES = ("DISPATCH", "REROUTE")

REASON_CODES = (
    "NORMAL",
    "DIVERTED_ER_FULL",
    "REROUTED_COLLAPSE",
    "PREEMPTED_CRITICAL",
    "BUMPER_TURNAROUND",
)

AMBULANCE_STATE_ALIASES = {
    "TO_SCENE": "DISPATCHED_TO_SCENE",
    "TO_HOSP": "EN_ROUTE_TO_HOSPITAL",
    "EN_ROUTE_TO_SCENE": "DISPATCHED_TO_SCENE",
}

SeamSnapshot = dict
DispatchAction = dict

__all__ = (
    "ACTION_TYPES",
    "AMBULANCE_STATES",
    "AMBULANCE_STATE_ALIASES",
    "COLLAPSE_STATES",
    "REASON_CODES",
    "DispatchAction",
    "SeamSnapshot",
    "validate_dispatch_actions",
)


def validate_dispatch_actions(snapshot: dict, actions: list) -> None:
    """Validate a batch of router actions against a SeamSnapshot.

    Raises AssertionError on the first violation.
    Check 1: Node existence
    Check 2: Hospital existence
    Check 3: Non-empty contiguous paths
    Check 4: Unique ambulance_id across DISPATCH actions
    Check 5: Unique incident_id across DISPATCH actions
    """
    graph_nodes = snapshot.get("graph", {}).get("nodes", {})
    hospitals = snapshot.get("hospitals", {})

    # Check 1: Node existence in snapshot entities
    for incident in snapshot.get("waiting_incidents", []):
        inc_node = incident.get("node_id")
        if inc_node not in graph_nodes:
            raise AssertionError(
                f"Incident {incident.get('id')} field 'node_id': unknown node {inc_node!r}"
            )

    for ambulance in snapshot.get("ambulances", []):
        amb_node = ambulance.get("current_node")
        if amb_node not in graph_nodes:
            raise AssertionError(
                f"Ambulance {ambulance.get('id')} field 'current_node': unknown node {amb_node!r}"
            )

    for hosp_id in sorted(hospitals.keys()):
        hosp_node = hospitals[hosp_id].get("node_id")
        if hosp_node not in graph_nodes:
            raise AssertionError(
                f"Hospital {hosp_id} field 'node_id': unknown node {hosp_node!r}"
            )

    # Check 1 & Check 2 & Check 3 on actions
    for idx, action in enumerate(actions):
        # Check 1: Nodes in action paths
        for node in action.get("path_to_scene", []):
            if node not in graph_nodes:
                raise AssertionError(
                    f"Action {idx} field 'path_to_scene': unknown node {node!r}"
                )

        for node in action.get("path_to_hospital", []):
            if node not in graph_nodes:
                raise AssertionError(
                    f"Action {idx} field 'path_to_hospital': unknown node {node!r}"
                )

        # Check 2: Hospital existence
        target_hosp_id = action.get("target_hospital_id")
        if target_hosp_id not in hospitals:
            raise AssertionError(
                f"Action {idx} field 'target_hospital_id': unknown hospital {target_hosp_id!r}"
            )
        hosp_node = hospitals[target_hosp_id].get("node_id")
        if hosp_node not in graph_nodes:
            raise AssertionError(
                f"Action {idx} field 'target_hospital_id': hospital {target_hosp_id!r} has unknown node_id {hosp_node!r}"
            )

        # Check 3: Non-empty contiguous paths
        adjacency = snapshot.get("graph", {}).get("adjacency", {})
        act_type = action.get("action_type")

        path_scene = action.get("path_to_scene")
        path_hosp = action.get("path_to_hospital")

        if act_type == "DISPATCH":
            if not path_scene:
                raise AssertionError(
                    f"Action {idx} field 'path_to_scene': path cannot be empty"
                )
            if not path_hosp:
                raise AssertionError(
                    f"Action {idx} field 'path_to_hospital': path cannot be empty"
                )
        else:
            if not path_scene and not path_hosp:
                raise AssertionError(
                    f"Action {idx}: REROUTE requires at least one non-empty path"
                )

        if path_scene:
            for i in range(len(path_scene) - 1):
                u, v = path_scene[i], path_scene[i + 1]
                edges = adjacency.get(u, [])
                if not any(edge.get("to") == v for edge in edges):
                    raise AssertionError(
                        f"Action {idx} field 'path_to_scene': non-contiguous step ({u!r}, {v!r})"
                    )

        if path_hosp:
            for i in range(len(path_hosp) - 1):
                u, v = path_hosp[i], path_hosp[i + 1]
                edges = adjacency.get(u, [])
                if not any(edge.get("to") == v for edge in edges):
                    raise AssertionError(
                        f"Action {idx} field 'path_to_hospital': non-contiguous step ({u!r}, {v!r})"
                    )

        first_node = (path_scene[0] if path_scene else (path_hosp[0] if path_hosp else None))
        amb_dict = {a.get("id"): a for a in snapshot.get("ambulances", [])}
        amb_curr = amb_dict.get(action.get("ambulance_id"), {}).get("current_node")
        if first_node and amb_curr and first_node != amb_curr:
            raise AssertionError(
                f"Action {idx}: path origin {first_node!r} must match ambulance current node {amb_curr!r}"
            )

    # Check 4: Unique ambulance_id across DISPATCH actions
    seen_dispatch_ambulances = set()
    for idx, action in enumerate(actions):
        if action.get("action_type") == "DISPATCH":
            amb_id = action.get("ambulance_id")
            if amb_id in seen_dispatch_ambulances:
                raise AssertionError(
                    f"Action {idx} field 'ambulance_id': duplicate DISPATCH ambulance {amb_id!r}"
                )
            seen_dispatch_ambulances.add(amb_id)

    # Check 5: Unique incident_id across DISPATCH actions
    seen_dispatch_incidents = set()
    for idx, action in enumerate(actions):
        if action.get("action_type") == "DISPATCH":
            inc_id = action.get("incident_id")
            if inc_id in seen_dispatch_incidents:
                raise AssertionError(
                    f"Action {idx} field 'incident_id': duplicate DISPATCH incident {inc_id!r}"
                )
            seen_dispatch_incidents.add(inc_id)
