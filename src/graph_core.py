"""Graph edge-weight helpers (QG-1.2: BPR & Disruption Link Cost)."""

from __future__ import annotations

from typing import Any

from src.routers.adaptive_router import COLLAPSE_WEIGHT_S, bpr_edge_time, siren_decay

__all__ = ("COLLAPSE_WEIGHT_S", "compute_dynamic_edge_weight", "siren_decay")


def compute_dynamic_edge_weight(edge: dict[str, Any], flow_vph: float = 0.0) -> float:
    """Return dynamic BPR edge travel time (s), or COLLAPSE_WEIGHT_S when collapsed."""
    return bpr_edge_time(edge, flow_vph=flow_vph)
