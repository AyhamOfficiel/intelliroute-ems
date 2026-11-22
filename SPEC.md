# IntelliRoute EMS Technical Specification (`SPEC.md`)

**Target Audience:** `backend-data-engineer` (Track 1)  
**Authors:** `architect-planner`  
**Governing Documents:** [AGENTS.md](file:///home/sabri/work/club/AGENTS.md), [ARCHITECTURE.md](file:///home/sabri/work/club/ARCHITECTURE.md), [VARIABLES_AND_MAP_SPEC.md](file:///home/sabri/work/club/VARIABLES_AND_MAP_SPEC.md), [CONSTRAINTS.md](file:///home/sabri/work/club/CONSTRAINTS.md), [GLOSSARY.md](file:///home/sabri/work/club/GLOSSARY.md)  
**Triage Label:** `ready-for-agent`

---

## 1. Problem Statement

The IntelliRoute EMS twin-world discrete event simulation framework exhibits 4 core defects spanning simulation kinematics, hospital queuing fidelity, collision telemetry accuracy, and Track 1 / Track 2 interface seam compatibility:

1. **Fractional Edge Traversal Stalling Across Discrete Ticks:**  
   In `src/sim_engine.py`, ambulance advancement under `DISPATCHED_TO_SCENE` and `EN_ROUTE_TO_HOSPITAL` calculates edge transit duration and checks if `budget_s >= edge_time`. If the remaining budget in a tick is less than the edge traversal time, the loop breaks and discards the unused budget. Consequently:
   - Any road segment with travel time $T_{\text{edge}} > \Delta t$ ($30.0\,\text{s}$) can never be traversed; ambulances freeze indefinitely.
   - Fractional seconds spent traversing links are lost every tick, resulting in massive artificial travel time distortions.

2. **Absence of Real Hospital Offload Queue Delay (ER Ramping):**  
   When an ambulance arrives at a hospital with `physical_occupied >= total_bays`, `sim_engine.py` immediately increments `physical_occupied` (overflowing physical bays on paper without physical restraint) and transitions directly to `HANDOVER_AT_ER` with `handover_remaining_ticks = 2`. The computed `er_queue_wait_s` is never experienced as a simulation delay, meaning `er_bed_tick` is always `arrival_tick + 2`. Downstream KPIs (`mean_critical_rtp_min`, `mean_survival_prob`, `total_er_ramping_wait_min`) are completely decoupled from actual hospital crowding.

3. **Conflation of Proactive Reroutes with Physical Collisions:**  
   In `sim_engine.py`, `amb["bumper_collisions"]` and `amb["blocked_link_hits"]` are incremented whenever `reason_code in ("BUMPER_TURNAROUND", "REROUTED_COLLAPSE")`. While `BUMPER_TURNAROUND` represents a genuine physical encounter with a blocked road (executed by the naive router), `REROUTED_COLLAPSE` is an online, predictive reroute executed in advance by the adaptive router. Counting `REROUTED_COLLAPSE` as a collision penalizes the intelligent router for taking evasive action.

4. **Contract Seam Incompatibility & Track Boundary Constraints:**  
   - `contracts/schema.py` defines `REASON_CODES` without `"BUMPER_TURNAROUND"`, causing potential assertion and contract test failures.
   - `contracts/schema.py` defines canonical states (`DISPATCHED_TO_SCENE`, `EN_ROUTE_TO_HOSPITAL`), whereas Ayham's Track 2 `naive_router.py` strictly checks `amb["state"] not in ("TO_SCENE", "TO_HOSP")`. Under `AGENTS.md` write locks, Track 1 engineers cannot edit Track 2 code. Passing canonical snapshots to `select_naive_dispatches` causes the naive router to skip all moving ambulances, preventing reactive turnaround logic from ever executing.

---

## 2. Architectural Solution Overview

```mermaid
flowchart TD
    subgraph Track1 ["Track 1: Simulation Engine & Contracts"]
        schema["contracts/schema.py<br/>• Add BUMPER_TURNAROUND<br/>• Export AMBULANCE_STATE_ALIASES"]
        adapt_snap["sim_engine.adapt_snapshot_for_naive()<br/>Projects DISPATCHED_TO_SCENE -> TO_SCENE<br/>Projects EN_ROUTE_TO_HOSPITAL -> TO_HOSP"]
        sim["src/sim_engine.py<br/>• Fractional Edge Traversal<br/>• ER Queue Delay Simulation<br/>• Pure Bumper Turnaround Collision Accounting"]
    end

    subgraph Track2 ["Track 2: Baseline Router (Untouched Read-Only Seam)"]
        naive["src/routers/naive_router.py<br/>select_naive_dispatches()"]
    end

    schema --> sim
    sim --> adapt_snap
    adapt_snap --> naive
    naive -->|DispatchAction with BUMPER_TURNAROUND| sim
```

---

## 3. Data Model Specifications

### 3.1 Contract Expansion (`contracts/schema.py`)

1. **Reason Codes Tuple:**
   Add `"BUMPER_TURNAROUND"` to `REASON_CODES`:
   ```python
   REASON_CODES = (
       "NORMAL",
       "DIVERTED_ER_FULL",
       "REROUTED_COLLAPSE",
       "PREEMPTED_CRITICAL",
       "BUMPER_TURNAROUND",
   )
   ```

2. **State Aliases Mapping:**
   Define and export the canonical state aliases dictionary:
   ```python
   AMBULANCE_STATE_ALIASES = {
       "TO_SCENE": "DISPATCHED_TO_SCENE",
       "TO_HOSP": "EN_ROUTE_TO_HOSPITAL",
       "EN_ROUTE_TO_SCENE": "DISPATCHED_TO_SCENE",
   }
   ```

3. **Export Table (`__all__`):**
   Include `"AMBULANCE_STATE_ALIASES"` in `__all__`:
   ```python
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
   ```

4. **Contract Freeze Test Synchronization (`tests/test_contract.py`):**
   Update `test_canonical_exports()` to verify `"BUMPER_TURNAROUND"` in `REASON_CODES` and `"AMBULANCE_STATE_ALIASES"` in `__all__`.

---

### 3.2 Ambulance Entity State Extensions (`src/sim_engine.py`)

Each ambulance dictionary in `snapshot["ambulances"]` must be initialized in `make_initial_snapshot()` with the following explicit schema:

```python
{
    "id": amb_id,
    "state": "IDLE",
    "current_node": base_node,
    "target_incident_id": None,
    "target_hospital_id": None,
    "remaining_path": [base_node],
    "planned_path_to_hospital": [],
    "last_reroute_tick": -10,
    "bumper_collisions": 0,
    "blocked_link_hits": 0,
    "arrive_scene_tick": None,
    "stabilization_remaining_ticks": 0,
    "handover_remaining_ticks": 0,
    "caused_er_overflow": False,
    "er_queue_wait_s": 0.0,
    # --- New Fields for Kinematics & Queue Fidelity ---
    "edge_traversal_remaining_s": 0.0,      # Residual seconds needed to reach next node
    "queue_wait_remaining_s": 0.0,          # Residual seconds needed before ER bed admission
}
```

---

## 4. State Machine Transition & Algorithmic Rules

### 4.1 Defect 1: Fractional Edge Traversal Model

**State Scope:** Applies when `state in ("DISPATCHED_TO_SCENE", "EN_ROUTE_TO_SCENE")` or `state in ("EN_ROUTE_TO_HOSPITAL", "TO_HOSP")`.

#### Algorithmic Procedure:
Let `budget_s = float(dt_seconds)` (typically `30.0`).
Let `path = amb["remaining_path"]`.

```text
WHILE budget_s > 0.0 AND length(path) > 1:
    u = path[0]
    v = path[1]

    IF amb["edge_traversal_remaining_s"] <= 0.0:
        edge = find_edge(adjacency[u], to=v)
        free_flow = edge.free_flow_time_s if edge else 15.0
        # Siren multiplier = 1.35
        traversal_time = free_flow / 1.35
        amb["edge_traversal_remaining_s"] = traversal_time

    IF budget_s >= amb["edge_traversal_remaining_s"]:
        budget_s = budget_s - amb["edge_traversal_remaining_s"]
        amb["edge_traversal_remaining_s"] = 0.0
        path.pop(0)
        amb["current_node"] = v
        # Successfully arrived at node v
        # Loop continues if more nodes remain and budget_s > 0
    ELSE:
        amb["edge_traversal_remaining_s"] = amb["edge_traversal_remaining_s"] - budget_s
        budget_s = 0.0
        # Remains in transit between u and v; breaks loop
```

#### Lifecycle Reset Rules:
- **On DISPATCH action:** Set `amb["edge_traversal_remaining_s"] = 0.0`.
- **On REROUTE action:** Set `amb["edge_traversal_remaining_s"] = 0.0` (route recomputed from current node).
- **On reaching scene (`len(path) <= 1`):** Set `amb["edge_traversal_remaining_s"] = 0.0`.
- **On reaching hospital (`len(path) <= 1`):** Set `amb["edge_traversal_remaining_s"] = 0.0`.
- **On resetting to `IDLE`:** Set `amb["edge_traversal_remaining_s"] = 0.0`.

---

### 4.2 Defect 2: Hospital Queue Wait & Delayed ER Bed Tick

#### State Transition Diagram:

```mermaid
stateDiagram-v2
    EN_ROUTE_TO_HOSPITAL --> CheckCapacity: Arrive at Hospital Node (len(path) <= 1)
    
    state CheckCapacity <<choice>>
    CheckCapacity --> HANDOVER_AT_ER: phys_occ < total_bays
    CheckCapacity --> WAITING_IN_QUEUE: phys_occ >= total_bays
    
    WAITING_IN_QUEUE --> WAITING_IN_QUEUE: phys_occ >= total_bays AND wait_rem > 0
    WAITING_IN_QUEUE --> HANDOVER_AT_ER: phys_occ < total_bays OR wait_rem <= 0
    
    HANDOVER_AT_ER --> IDLE: handover_remaining_ticks == 0\nEmit record with er_bed_tick = tick
```

#### Detailed Transition Logic:

1. **Arrival Check (`len(path) <= 1` in `EN_ROUTE_TO_HOSPITAL`):**
   - Lookup target hospital `hosp = hospitals[amb["target_hospital_id"]]`.
   - `c_h = int(hosp.get("total_bays", 1))`
   - `phys_occ = int(hosp.get("physical_occupied", 0))`

   **Case A: Free Acute Bay Available (`phys_occ < c_h`):**
   - Immediately admit patient into bay:
     ```python
     hosp["physical_occupied"] = phys_occ + 1
     hosp["shadow_reserved"] = max(0, hosp.get("shadow_reserved", 0) - 1)
     hosp.setdefault("remaining_treatment_seconds", []).append(1080.0)
     amb["caused_er_overflow"] = False
     amb["er_queue_wait_s"] = 0.0
     amb["queue_wait_remaining_s"] = 0.0
     amb["state"] = "HANDOVER_AT_ER"
     amb["handover_remaining_ticks"] = 2
     ```

   **Case B: Hospital Saturated (`phys_occ >= c_h`):**
   - Patient CANNOT enter an acute bay immediately; enters ER offload queue:
     ```python
     amb["caused_er_overflow"] = True
     treat_list = hosp.get("remaining_treatment_seconds", [])
     # Expected queue delay until next bay clearance:
     expected_wait_s = min(treat_list) if treat_list else 120.0
     amb["queue_wait_remaining_s"] = expected_wait_s
     amb["er_queue_wait_s"] = 0.0
     # State stays EN_ROUTE_TO_HOSPITAL (at hospital node) or WAITING
     # Do NOT increment physical_occupied yet!
     # Do NOT release shadow_reserved yet (retained so other routers see hospital is full)!
     ```

2. **Progressing Queued Ambulances (Each Tick):**
   If an ambulance is at the hospital node (`state == "EN_ROUTE_TO_HOSPITAL"` with `len(path) <= 1` and `amb["queue_wait_remaining_s"] > 0`):
   - Accumulate waiting time:
     `amb["er_queue_wait_s"] += dt_seconds`
     `amb["queue_wait_remaining_s"] = max(0.0, amb["queue_wait_remaining_s"] - dt_seconds)`
   - Check admission eligibility:
     `phys_occ = int(hosp.get("physical_occupied", 0))`
     `bay_freed = phys_occ < c_h`
     `timer_expired = amb["queue_wait_remaining_s"] <= 0.0`
   - If `bay_freed` OR `timer_expired`:
     **Admit patient into ER Bed:**
     ```python
     hosp["physical_occupied"] = phys_occ + 1
     hosp["shadow_reserved"] = max(0, hosp.get("shadow_reserved", 0) - 1)
     hosp.setdefault("remaining_treatment_seconds", []).append(1080.0)
     amb["state"] = "HANDOVER_AT_ER"
     amb["handover_remaining_ticks"] = 2
     amb["queue_wait_remaining_s"] = 0.0
     ```

3. **Handover Countdown (`HANDOVER_AT_ER`):**
   ```python
   amb["handover_remaining_ticks"] -= 1
   if amb["handover_remaining_ticks"] <= 0:
       # Handover complete at current tick:
       rec = {
           "severity": int(inc_meta.get("severity", 1)),
           "spawn_tick": spawn_t,
           "arrive_scene_tick": arrive_t,
           "er_bed_tick": tick,  # Accurately delayed!
           "er_queue_wait_s": float(amb.get("er_queue_wait_s", 0.0)),
           "caused_er_overflow": bool(amb.get("caused_er_overflow", False)),
           "blocked_link_hits": int(amb.get("blocked_link_hits", 0)),
           "bumper_collisions": int(amb.get("bumper_collisions", 0)),
           "dt_seconds": dt_seconds,
       }
       completed_incidents.append(rec)
       amb["state"] = "IDLE"
       # Reset target and queue fields
   ```

---

### 4.3 Defect 3: Disambiguation of Blocked Link Hits

In `src/sim_engine.py`, replace the multi-reason collision check with a strict check for `"BUMPER_TURNAROUND"`:

```python
# In advance_world() when processing REROUTE actions:
reason = str(action.get("reason_code", ""))
if reason == "BUMPER_TURNAROUND":
    amb["bumper_collisions"] = amb.get("bumper_collisions", 0) + 1
    amb["blocked_link_hits"] = amb.get("blocked_link_hits", 0) + 1
amb["last_reroute_tick"] = tick
```

*Rationale:*  
- `"BUMPER_TURNAROUND"`: Naive router physically encounters $\xi_e = 2$ at edge origin $\rightarrow$ collision registered.  
- `"REROUTED_COLLAPSE"`: Adaptive router anticipates $\xi_e = 2$ dynamically and routes around it $\rightarrow$ zero collisions registered.  
- `"DIVERTED_ER_FULL"`, `"PREEMPTED_CRITICAL"`, `"NORMAL"` $\rightarrow$ zero collisions registered.

---

### 4.4 Defect 4: Contract & Seam Compatibility

#### 1. In `src/sim_engine.py`, implement `adapt_snapshot_for_naive()`:
```python
def adapt_snapshot_for_naive(snapshot: SeamSnapshot) -> SeamSnapshot:
    """Project snapshot ambulance states into legacy format expected by Track 2 router.
    
    Ayham's naive_router.py checks ('TO_SCENE', 'TO_HOSP').
    Maps:
      DISPATCHED_TO_SCENE -> TO_SCENE
      EN_ROUTE_TO_HOSPITAL -> TO_HOSP
    """
    projected = copy.deepcopy(snapshot)
    for a in projected.get("ambulances", []):
        st = a.get("state")
        if st == "DISPATCHED_TO_SCENE":
            a["state"] = "TO_SCENE"
        elif st == "EN_ROUTE_TO_HOSPITAL":
            a["state"] = "TO_HOSP"
    return projected
```

#### 2. In `run_engine()`:
Invoke `select_naive_dispatches` with the projected snapshot:
```python
# 4b. Naive router decision
projected_naive_snap = adapt_snapshot_for_naive(naive_snap)
naive_actions = select_naive_dispatches(projected_naive_snap)
record_stage_timing(trace, "naive_router", naive_elapsed)

# Validate against canonical naive_snap (validation passes because node paths and IDs match)
validate_dispatch_actions(naive_snap, naive_actions)
```

#### 3. In `advance_world()`:
Accept both canonical and legacy state strings across all conditionals:
```python
# Under REROUTE handling:
amb_state = amb.get("state")
if amb_state in ("DISPATCHED_TO_SCENE", "TO_SCENE", "EN_ROUTE_TO_SCENE"):
    amb["remaining_path"] = list(action.get("path_to_scene", [amb["current_node"]]))
else:
    amb["remaining_path"] = list(action.get("path_to_hospital", [amb["current_node"]]))

# Under movement handling:
if state in ("DISPATCHED_TO_SCENE", "TO_SCENE", "EN_ROUTE_TO_SCENE"):
    ...
elif state in ("EN_ROUTE_TO_HOSPITAL", "TO_HOSP"):
    ...
```

---

## 5. Verification Plan & Test Matrix

1. **AST Stdlib Verification:**
   Run `python scripts/verify_goldfish_gate.py` to ensure Track 2 constraints remain inviolate.
2. **Pytest Invariant Suite:**
   Run `pytest` across all 52 tests:
   - `tests/test_contract.py`: Confirm `REASON_CODES` includes `"BUMPER_TURNAROUND"`.
   - `tests/test_routers.py`: Confirm all 5 D14 invariants hold under fractional movement and queue waits.
   - `tests/test_naive_router.py`: Confirm seam and baseline routing behavior.
3. **Specific Unit Tests for the 4 Fixes:**
   Add unit tests in `tests/test_routers.py` verifying:
   - Edge traversal with $T_{\text{edge}} = 45\,\text{s}$ across two ticks with `dt_seconds = 30.0` finishes at Tick 2 without freezing.
   - Hospital with `physical_occupied >= total_bays` delays `er_bed_tick` and records positive `er_queue_wait_s`.
   - `REROUTED_COLLAPSE` does not increment `blocked_link_hits`.
   - `run_engine()` completes with twin worlds advancing correctly.
