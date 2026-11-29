"""Regression tests: the adaptive assignment must survive unreachable pairings."""
import math

from src.routers.adaptive_router import solve_assignment


def test_solve_assignment_survives_unreachable_row():
    # Two ambulances, two incidents: AMB-2 cannot reach either incident (all infinite).
    cost = [[10.0, 20.0], [math.inf, math.inf]]
    matches = solve_assignment(cost, ["AMB-1", "AMB-2"], ["INC-1", "INC-2"])
    assert matches == [("AMB-1", "INC-1")]  # the reachable pairing is kept, AMB-2 stays unassigned


def test_solve_assignment_all_unreachable_returns_no_matches():
    cost = [[math.inf, math.inf], [math.inf, math.inf]]
    assert solve_assignment(cost, ["AMB-1", "AMB-2"], ["INC-1", "INC-2"]) == []


def test_solve_assignment_unchanged_when_all_finite():
    cost = [[4.0, 1.0], [2.0, 8.0]]
    matches = solve_assignment(cost, ["AMB-1", "AMB-2"], ["INC-1", "INC-2"])
    assert matches == [("AMB-1", "INC-2"), ("AMB-2", "INC-1")]
