# System Constraints & Invariant Ledger (`CONSTRAINTS.md`)

This document defines the rigid operational, file ownership, and algorithmic invariants governing Track 1 and Track 2 implementation.

## 1. File Write-Lock & Track Scope Constraints

Grounded in [AGENTS.md](file:///home/sabri/work/club/AGENTS.md):

| Track | Exclusive Writable Files | Write Constraints |
| :--- | :--- | :--- |
| **Track 1 (Core OR & Simulation Engine)** | `contracts/schema.py`, `data/city_map.json`, `src/graph_core.py`, `src/sim_engine.py`, `src/routers/adaptive_router.py`, `scripts/*`, `tests/test_routers.py`, `tests/test_map_integrity.py`, `tests/test_contract.py`, `ui/*` | Maintain backward compatibility of `SeamSnapshot` and `DispatchAction`. Must NOT edit Track 2 or Track 3 files. |
| **Track 2 (Baseline Router & KPI Telemetry)** | `src/routers/naive_router.py`, `src/telemetry/kpi_aggregator.py`, `tests/test_naive_router.py` | **Stdlib imports only** (`heapq`, `math`, `copy`, `typing`, `collections`, `dataclasses`, `statistics`). Owned by Ayham. |
| **Track 3 (Scenario Modeling & QA)** | `data/scenarios.json`, `data/theme_palette.json`, `docs/*` | Validated via `scripts/validate_json_configs.py`. |

### Crucial Track Boundary Enforcement:
1. `backend-data-engineer` (Track 1) must NEVER modify `src/routers/naive_router.py` or `src/telemetry/kpi_aggregator.py`.
2. Seam compatibility with Track 2 must be solved entirely within Track 1 files (`contracts/schema.py` and `src/sim_engine.py`) using projection adapters (`adapt_snapshot_for_naive`) and alias tables.
3. `architect-planner` must never modify implementation files in `src/`.

## 2. Stateless Goldfish Gate Invariants

Every change must pass `python scripts/verify_goldfish_gate.py`:
1. **Track 2 AST Stdlib Check**: Zero non-stdlib imports in Track 2 files.
2. **JSON Contract Audit**: `city_map.json`, `scenarios.json`, `theme_palette.json` must be non-empty, valid JSON.
3. **Pytest Invariant Suite**: 100% test pass rate across all test files.

## 3. Mathematical & Algorithmic Invariants (D14 Suite)

All simulation transitions must satisfy the frozen invariant properties in `tests/test_routers.py`:
* **D14.1 (Zero Overflow When Capacity Exists)**: If $\exists h \in \mathcal{H}$ with $N_{\text{eff},h}(t) < c_h$, no dispatch action assigns to a saturated hospital ($N_{\text{eff}} \ge c_h$).
* **D14.2 (Zero Collapsed-Edge Traversal)**: Actions produced at or after edge collapse must never contain any edge where `collapse_state == 2`.
* **D14.3 (Seed-42 Bit-for-Bit Determinism)**: Repeated executions of `run_engine(seed=42)` must produce byte-identical JSON outputs verified via SHA-256.
* **D14.4 (Critical Priority Preemption)**: When an idle ambulance faces simultaneous incidents, severity 3 (`CRITICAL_RED`) must always be dispatched before severity 1 (`MINOR_GREEN`).
* **D14.5 (Saturated Earliest-Clearance Fallback)**: When all hospitals are fully saturated ($N_{\text{eff}} \ge c_h$), the router must assign to the facility minimizing travel plus deterministic clearance wait without discarding real incidents to slack.

## 4. Contract Seam Invariants

1. **Reason Codes**:
   `REASON_CODES` in `contracts/schema.py` must contain:
   `"NORMAL"`, `"DIVERTED_ER_FULL"`, `"REROUTED_COLLAPSE"`, `"PREEMPTED_CRITICAL"`, `"BUMPER_TURNAROUND"`.
2. **Ambulance States**:
   `AMBULANCE_STATES` remains the canonical tuple:
   `("IDLE", "DISPATCHED_TO_SCENE", "ON_SCENE_TRIAGE", "EN_ROUTE_TO_HOSPITAL", "HANDOVER_AT_ER", "RETURNING_REPOSITIONING")`.
   `contracts/schema.py` must expose `AMBULANCE_STATE_ALIASES` mapping `TO_SCENE`, `TO_HOSP`, and `EN_ROUTE_TO_SCENE` to their canonical counterparts.
3. **Immutability of Public Seams**:
   The signatures of `select_naive_dispatches(snapshot: dict) -> list[dict]` and `route_adaptive(snapshot: dict) -> list[dict]` must remain unchanged.
