"""KPI telemetry (Track 2): turns one simulated world's completed incidents into the PRD metrics.

Public seam: compute_run_kpis(world_result) and compare_naive_vs_adaptive(naive_kpis, adaptive_kpis).
"""
import math
import statistics

# (kappa, T50 in minutes) per severity: logistic survival curve from VARIABLES_AND_MAP_SPEC.md 2.4
_SURVIVAL_PARAMS = {3: (0.12, 25.0), 2: (0.05, 60.0), 1: (0.02, 120.0)}
_HIGHER_IS_BETTER = {"mean_survival_prob"}


def _mean(values: list[float]) -> float:
    return statistics.fmean(values) if values else 0.0


def _survival(severity: int, rtp_min: float) -> float:
    """1 / (1 + exp(k * (rtp - t50))), evaluated in an overflow-safe form (identical value)."""
    k, t50 = _SURVIVAL_PARAMS[severity]
    x = k * (rtp_min - t50)
    if x >= 0:
        e = math.exp(-x)
        return e / (1.0 + e)
    return 1.0 / (1.0 + math.exp(x))


def compute_run_kpis(world_result: dict) -> dict:
    incidents = world_result["completed_incidents"]
    # shortcut: falls back to world-level dt_seconds, then 30.0 (PRD default) if an incident omits it
    default_dt = world_result.get("dt_seconds", 30.0)
    rtp_min, rta_min, critical_rtp, survival = [], [], [], []
    for inc in incidents:
        dt = inc.get("dt_seconds", default_dt)
        rtp = (inc["er_bed_tick"] - inc["spawn_tick"]) * dt / 60.0
        rtp_min.append(rtp)
        rta_min.append((inc["arrive_scene_tick"] - inc["spawn_tick"]) * dt / 60.0)
        if inc["severity"] == 3:
            critical_rtp.append(rtp)
        survival.append(_survival(inc["severity"], rtp))
    return {
        "mean_critical_rtp_min": _mean(critical_rtp),
        "mean_overall_rtp_min": _mean(rtp_min),
        "mean_rta_min": _mean(rta_min),
        "total_er_overflow_events": sum(1 for inc in incidents if inc["caused_er_overflow"] is True),
        "total_er_ramping_wait_min": sum(inc["er_queue_wait_s"] / 60.0 for inc in incidents),
        "total_blocked_link_hits": sum(inc["blocked_link_hits"] for inc in incidents),
        "mean_survival_prob": _mean(survival),
    }


def compare_naive_vs_adaptive(naive_kpis: dict, adaptive_kpis: dict) -> dict:
    """Per metric: naive, adaptive, abs_delta (adaptive - naive) and pct_improvement.

    pct_improvement is the % reduction for lower-is-better metrics and the % increase for
    mean_survival_prob; it is 0.0 when the naive value is 0 (abs_delta still shows any change).
    """
    comparison = {}
    for key, naive in naive_kpis.items():
        adaptive = adaptive_kpis[key]
        gain = (adaptive - naive) if key in _HIGHER_IS_BETTER else (naive - adaptive)
        comparison[key] = {
            "naive": naive,
            "adaptive": adaptive,
            "abs_delta": adaptive - naive,
            "pct_improvement": 100.0 * gain / naive if naive != 0 else 0.0,
        }
    return comparison
