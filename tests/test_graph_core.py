"""Tests for src/graph_core.py (QG-1.2: BPR & Disruption Link Cost)."""

from __future__ import annotations

import itertools
import math

from src.graph_core import compute_dynamic_edge_weight


def test_free_flow_siren_advantage_at_zero_flow() -> None:
    """At q_e = 0, dynamic weight equals t_0,e / 1.35."""
    edge = {"free_flow_time_s": 135.0, "capacity_vph": 1800.0, "collapse_state": 0}
    weight = compute_dynamic_edge_weight(edge, flow_vph=0.0)
    assert math.isclose(weight, 100.0, rel_tol=1e-9)


def test_monotone_increase_with_flow_ratio() -> None:
    """Dynamic weight increases monotonically with q_e / C_e."""
    edge = {"free_flow_time_s": 60.0, "capacity_vph": 1000.0, "collapse_state": 0}
    weights = [compute_dynamic_edge_weight(edge, flow_vph=f) for f in (0.0, 400.0, 800.0, 1200.0, 1600.0)]
    assert all(earlier < later for earlier, later in itertools.pairwise(weights))


def test_collapsed_link_returns_m_block() -> None:
    """When collapse_state == 2, dynamic weight equals M_block = 10^6 s."""
    edge = {"free_flow_time_s": 60.0, "capacity_vph": 1800.0, "collapse_state": 2}
    assert compute_dynamic_edge_weight(edge, flow_vph=500.0) == 1_000_000.0
