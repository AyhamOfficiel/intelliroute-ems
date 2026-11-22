"""Contract freeze tests for contracts/schema.py."""

import copy

import pytest

from contracts.schema import (
    ACTION_TYPES,
    AMBULANCE_STATES,
    COLLAPSE_STATES,
    REASON_CODES,
    DispatchAction,
    SeamSnapshot,
    validate_dispatch_actions,
)


def make_valid_snapshot() -> dict:
    return {
        "tick": 45,
        "dt_seconds": 30.0,
        "graph": {
            "nodes": {
                "0": {
                    "id": "0",
                    "lat": 36.7122,
                    "lon": 3.1810,
                    "x_m": 0.0,
                    "y_m": 0.0,
                    "label": "USTHB Main Gate",
                },
                "1": {
                    "id": "1",
                    "lat": 36.7130,
                    "lon": 3.1820,
                    "x_m": 100.0,
                    "y_m": 100.0,
                    "label": "Node 1",
                },
                "4": {
                    "id": "4",
                    "lat": 36.7150,
                    "lon": 3.1850,
                    "x_m": 300.0,
                    "y_m": 300.0,
                    "label": "Hospital Node 4",
                },
                "7": {
                    "id": "7",
                    "lat": 36.7140,
                    "lon": 3.1830,
                    "x_m": 200.0,
                    "y_m": 200.0,
                    "label": "Node 7",
                },
                "9": {
                    "id": "9",
                    "lat": 36.7145,
                    "lon": 3.1840,
                    "x_m": 250.0,
                    "y_m": 250.0,
                    "label": "Node 9",
                },
                "18": {
                    "id": "18",
                    "lat": 36.7160,
                    "lon": 3.1860,
                    "x_m": 400.0,
                    "y_m": 400.0,
                    "label": "Scene Node 18",
                },
            },
            "adjacency": {
                "0": [
                    {
                        "to": "7",
                        "edge_id": "0->7",
                        "length_m": 100.0,
                        "free_flow_time_s": 10.0,
                        "dynamic_weight_s": 12.0,
                        "collapse_state": 0,
                    }
                ],
                "7": [
                    {
                        "to": "18",
                        "edge_id": "7->18",
                        "length_m": 100.0,
                        "free_flow_time_s": 10.0,
                        "dynamic_weight_s": 12.0,
                        "collapse_state": 0,
                    }
                ],
                "18": [
                    {
                        "to": "9",
                        "edge_id": "18->9",
                        "length_m": 100.0,
                        "free_flow_time_s": 10.0,
                        "dynamic_weight_s": 12.0,
                        "collapse_state": 0,
                    }
                ],
                "9": [
                    {
                        "to": "4",
                        "edge_id": "9->4",
                        "length_m": 100.0,
                        "free_flow_time_s": 10.0,
                        "dynamic_weight_s": 12.0,
                        "collapse_state": 0,
                    }
                ],
            },
            "collapsed_edges": [],
        },
        "hospitals": {
            "H1": {
                "id": "H1",
                "name": "EHS Salim Zemirli",
                "node_id": "4",
                "total_bays": 6,
                "physical_occupied": 4,
                "shadow_reserved": 1,
                "remaining_treatment_seconds": [60.0, 120.0, 240.0],
            }
        },
        "ambulances": [
            {
                "id": "AMB-1",
                "state": "IDLE",
                "current_node": "0",
                "target_incident_id": None,
                "target_hospital_id": None,
                "remaining_path": ["0"],
                "last_reroute_tick": -10,
            }
        ],
        "waiting_incidents": [
            {
                "id": "INC-104",
                "node_id": "18",
                "severity": 3,
                "spawn_tick": 42,
                "stabilization_ticks": 4,
            }
        ],
    }


def make_valid_actions() -> list:
    return [
        {
            "ambulance_id": "AMB-1",
            "action_type": "DISPATCH",
            "incident_id": "INC-104",
            "target_hospital_id": "H1",
            "path_to_scene": ["0", "7", "18"],
            "path_to_hospital": ["18", "9", "4"],
            "reason_code": "NORMAL",
        }
    ]


def test_valid_fixture_passes():
    snapshot = make_valid_snapshot()
    actions = make_valid_actions()
    result = validate_dispatch_actions(snapshot, actions)
    assert result is None


def test_validator_rejects_unknown_node():
    # Check 1: Unknown node in path_to_scene
    snapshot = make_valid_snapshot()
    actions = make_valid_actions()
    actions[0]["path_to_scene"] = ["0", "999", "18"]
    with pytest.raises(AssertionError, match=r"path_to_scene.*999"):
        validate_dispatch_actions(snapshot, actions)


def test_validator_rejects_unknown_node_in_path_to_hospital():
    # Check 1: Unknown node in path_to_hospital
    snapshot = make_valid_snapshot()
    actions = make_valid_actions()
    actions[0]["path_to_hospital"] = ["18", "888", "4"]
    with pytest.raises(AssertionError, match=r"path_to_hospital.*888"):
        validate_dispatch_actions(snapshot, actions)


def test_validator_rejects_unknown_node_in_incident():
    # Check 1: Unknown node in incident node_id
    snapshot = make_valid_snapshot()
    actions = make_valid_actions()
    snapshot["waiting_incidents"][0]["node_id"] = "777"
    with pytest.raises(AssertionError, match=r"node_id.*777"):
        validate_dispatch_actions(snapshot, actions)


def test_validator_rejects_unknown_node_in_ambulance():
    # Check 1: Unknown node in ambulance current_node
    snapshot = make_valid_snapshot()
    actions = make_valid_actions()
    snapshot["ambulances"][0]["current_node"] = "666"
    with pytest.raises(AssertionError, match=r"current_node.*666"):
        validate_dispatch_actions(snapshot, actions)


def test_validator_rejects_unknown_node_in_hospital():
    # Check 1: Unknown node in hospital node_id
    snapshot = make_valid_snapshot()
    actions = make_valid_actions()
    snapshot["hospitals"]["H1"]["node_id"] = "555"
    with pytest.raises(AssertionError, match=r"node_id.*555"):
        validate_dispatch_actions(snapshot, actions)


def test_validator_rejects_unknown_hospital():
    # Check 2: Unknown hospital in target_hospital_id
    snapshot = make_valid_snapshot()
    actions = make_valid_actions()
    actions[0]["target_hospital_id"] = "H9"
    with pytest.raises(AssertionError, match=r"target_hospital_id.*H9"):
        validate_dispatch_actions(snapshot, actions)


def test_validator_rejects_target_hospital_with_node_missing_from_graph():
    # Check 2: Target hospital node_id missing from graph
    snapshot = make_valid_snapshot()
    # Add a hospital whose node_id is not in graph
    snapshot["hospitals"]["H2"] = {
        "id": "H2",
        "name": "Invalid Hospital",
        "node_id": "999",
        "total_bays": 4,
        "physical_occupied": 0,
        "shadow_reserved": 0,
        "remaining_treatment_seconds": [],
    }
    actions = make_valid_actions()
    actions[0]["target_hospital_id"] = "H2"
    with pytest.raises(AssertionError, match=r"(target_hospital_id|node_id).*999"):
        validate_dispatch_actions(snapshot, actions)


def test_validator_rejects_empty_path_to_scene():
    # Check 3: Non-empty path check (empty path_to_scene)
    snapshot = make_valid_snapshot()
    actions = make_valid_actions()
    actions[0]["path_to_scene"] = []
    with pytest.raises(AssertionError, match=r"path_to_scene.*empty"):
        validate_dispatch_actions(snapshot, actions)


def test_validator_rejects_empty_path_to_hospital():
    # Check 3: Non-empty path check (empty path_to_hospital)
    snapshot = make_valid_snapshot()
    actions = make_valid_actions()
    actions[0]["path_to_hospital"] = []
    with pytest.raises(AssertionError, match=r"path_to_hospital.*empty"):
        validate_dispatch_actions(snapshot, actions)


def test_validator_rejects_non_contiguous_path_to_scene():
    # Check 3: Non-adjacent pair in path_to_scene
    snapshot = make_valid_snapshot()
    actions = make_valid_actions()
    actions[0]["path_to_scene"] = ["0", "18"]  # No edge from 0 to 18
    with pytest.raises(AssertionError, match=r"path_to_scene.*non-contiguous"):
        validate_dispatch_actions(snapshot, actions)


def test_validator_rejects_non_contiguous_path_to_hospital():
    # Check 3: Non-adjacent pair in path_to_hospital
    snapshot = make_valid_snapshot()
    actions = make_valid_actions()
    actions[0]["path_to_hospital"] = ["18", "4"]  # No direct edge from 18 to 4
    with pytest.raises(AssertionError, match=r"path_to_hospital.*non-contiguous"):
        validate_dispatch_actions(snapshot, actions)


def test_validator_rejects_duplicate_ambulance_in_dispatch():
    # Check 4: Duplicate ambulance_id across DISPATCH actions
    snapshot = make_valid_snapshot()
    actions = [
        {
            "ambulance_id": "AMB-1",
            "action_type": "DISPATCH",
            "incident_id": "INC-104",
            "target_hospital_id": "H1",
            "path_to_scene": ["0", "7", "18"],
            "path_to_hospital": ["18", "9", "4"],
            "reason_code": "NORMAL",
        },
        {
            "ambulance_id": "AMB-1",
            "action_type": "DISPATCH",
            "incident_id": "INC-105",
            "target_hospital_id": "H1",
            "path_to_scene": ["0", "7", "18"],
            "path_to_hospital": ["18", "9", "4"],
            "reason_code": "NORMAL",
        },
    ]
    with pytest.raises(AssertionError, match=r"ambulance_id.*AMB-1"):
        validate_dispatch_actions(snapshot, actions)


def test_validator_rejects_duplicate_incident_in_dispatch():
    # Check 5: Duplicate incident_id across DISPATCH actions
    snapshot = make_valid_snapshot()
    actions = [
        {
            "ambulance_id": "AMB-1",
            "action_type": "DISPATCH",
            "incident_id": "INC-104",
            "target_hospital_id": "H1",
            "path_to_scene": ["0", "7", "18"],
            "path_to_hospital": ["18", "9", "4"],
            "reason_code": "NORMAL",
        },
        {
            "ambulance_id": "AMB-2",
            "action_type": "DISPATCH",
            "incident_id": "INC-104",
            "target_hospital_id": "H1",
            "path_to_scene": ["0", "7", "18"],
            "path_to_hospital": ["18", "9", "4"],
            "reason_code": "NORMAL",
        },
    ]
    with pytest.raises(AssertionError, match=r"incident_id.*INC-104"):
        validate_dispatch_actions(snapshot, actions)


def test_reroute_actions_pass_checks_1_to_3_and_exempt_from_duplicates():
    # REROUTE actions must pass checks 1-3
    snapshot = make_valid_snapshot()
    reroute_actions = [
        {
            "ambulance_id": "AMB-1",
            "action_type": "REROUTE",
            "incident_id": "INC-104",
            "target_hospital_id": "H1",
            "path_to_scene": ["0", "7", "18"],
            "path_to_hospital": ["18", "9", "4"],
            "reason_code": "REROUTED_COLLAPSE",
        },
        {
            "ambulance_id": "AMB-1",
            "action_type": "REROUTE",
            "incident_id": "INC-104",
            "target_hospital_id": "H1",
            "path_to_scene": ["0", "7", "18"],
            "path_to_hospital": ["18", "9", "4"],
            "reason_code": "DIVERTED_ER_FULL",
        },
    ]
    # Same ambulance_id and incident_id on REROUTE is allowed
    assert validate_dispatch_actions(snapshot, reroute_actions) is None

    # Mixed DISPATCH and REROUTE with same ambulance_id is allowed
    mixed_actions = [
        {
            "ambulance_id": "AMB-1",
            "action_type": "DISPATCH",
            "incident_id": "INC-104",
            "target_hospital_id": "H1",
            "path_to_scene": ["0", "7", "18"],
            "path_to_hospital": ["18", "9", "4"],
            "reason_code": "NORMAL",
        },
        {
            "ambulance_id": "AMB-1",
            "action_type": "REROUTE",
            "incident_id": "INC-104",
            "target_hospital_id": "H1",
            "path_to_scene": ["0", "7", "18"],
            "path_to_hospital": ["18", "9", "4"],
            "reason_code": "REROUTED_COLLAPSE",
        },
    ]
    assert validate_dispatch_actions(snapshot, mixed_actions) is None

    # REROUTE must still fail checks 1-3 if invalid
    bad_reroute = copy.deepcopy(reroute_actions)
    bad_reroute[0]["path_to_scene"] = ["0", "999"]
    with pytest.raises(AssertionError):
        validate_dispatch_actions(snapshot, bad_reroute)


def test_immutability():
    snapshot = make_valid_snapshot()
    actions = make_valid_actions()

    snapshot_copy = copy.deepcopy(snapshot)
    actions_copy = copy.deepcopy(actions)

    validate_dispatch_actions(snapshot, actions)

    assert snapshot == snapshot_copy
    assert actions == actions_copy


def test_empty_actions_list_passes():
    snapshot = make_valid_snapshot()
    assert validate_dispatch_actions(snapshot, []) is None


def test_multiple_valid_dispatches_pass():
    snapshot = make_valid_snapshot()
    snapshot["ambulances"].append(
        {
            "id": "AMB-2",
            "state": "IDLE",
            "current_node": "1",
            "target_incident_id": None,
            "target_hospital_id": None,
            "remaining_path": ["1"],
            "last_reroute_tick": -10,
        }
    )
    snapshot["waiting_incidents"].append(
        {
            "id": "INC-105",
            "node_id": "9",
            "severity": 2,
            "spawn_tick": 43,
            "stabilization_ticks": 3,
        }
    )
    snapshot["graph"]["adjacency"]["1"] = [
        {
            "to": "9",
            "edge_id": "1->9",
            "length_m": 150.0,
            "free_flow_time_s": 15.0,
            "dynamic_weight_s": 15.0,
            "collapse_state": 0,
        }
    ]
    actions = [
        {
            "ambulance_id": "AMB-1",
            "action_type": "DISPATCH",
            "incident_id": "INC-104",
            "target_hospital_id": "H1",
            "path_to_scene": ["0", "7", "18"],
            "path_to_hospital": ["18", "9", "4"],
            "reason_code": "NORMAL",
        },
        {
            "ambulance_id": "AMB-2",
            "action_type": "DISPATCH",
            "incident_id": "INC-105",
            "target_hospital_id": "H1",
            "path_to_scene": ["1", "9"],
            "path_to_hospital": ["9", "4"],
            "reason_code": "NORMAL",
        },
    ]
    assert validate_dispatch_actions(snapshot, actions) is None


def test_canonical_exports():
    from contracts import schema

    assert AMBULANCE_STATES == (
        "IDLE",
        "DISPATCHED_TO_SCENE",
        "ON_SCENE_TRIAGE",
        "EN_ROUTE_TO_HOSPITAL",
        "HANDOVER_AT_ER",
        "RETURNING_REPOSITIONING",
    )
    assert COLLAPSE_STATES == (0, 1, 2)
    assert ACTION_TYPES == ("DISPATCH", "REROUTE")
    assert REASON_CODES == (
        "NORMAL",
        "DIVERTED_ER_FULL",
        "REROUTED_COLLAPSE",
        "PREEMPTED_CRITICAL",
        "BUMPER_TURNAROUND",
    )
    assert SeamSnapshot is dict
    assert DispatchAction is dict
    assert callable(validate_dispatch_actions)
    assert set(schema.__all__) == {
        "ACTION_TYPES",
        "AMBULANCE_STATES",
        "AMBULANCE_STATE_ALIASES",
        "COLLAPSE_STATES",
        "REASON_CODES",
        "DispatchAction",
        "SeamSnapshot",
        "validate_dispatch_actions",
    }
