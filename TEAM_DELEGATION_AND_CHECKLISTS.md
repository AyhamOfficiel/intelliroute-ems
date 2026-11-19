# Team Delegation & Quality-Guided Checklists (`TEAM_DELEGATION_AND_CHECKLISTS.md`)

**Project:** IntelliRoute EMS — [ORSC USTHB](https://www.usthb.dz/) ("Network and Routing Problems" — Coding Track)  
**Team:** Sabri · Ayham · Meriem

## 1. Parallel Workstreams & Module Ownership

| Member | Workstream | Owned Files | Core Deliverable |
| :--- | :--- | :--- | :--- |
| **Sabri** | **Adaptive Optimization & 2.5D Visualization** | `contracts/schema.py`, `scripts/map_builder.py`, `data/city_map.json`, `src/graph_core.py`, `src/routers/adaptive_router.py`, `src/sim_engine.py`, `ui/*` | Dynamic $A^*$ + BPR + `linear_sum_assignment` ($\text{RTP}$) engine, twin-world simulator, and 2.5D map interface. |
| **Ayham** | **Baseline Routing Engine, Telemetry & Verification** | `src/routers/naive_router.py`, `src/telemetry/kpi_aggregator.py`, `scripts/verify_goldfish_gate.py`, `tests/*` | Baseline FIFO $\text{RTA}$/nearest-ED Dijkstra router, $\text{RTA}$/$\text{RTP}$/Ramping/Survival KPI suite, and automated invariant test gates. |
| **Meriem** | **Scenario Modeling, Empirical Parameters & QA** | `data/scenarios.json`, `data/theme_palette.json`, `docs/bab_ezzouar_empirical_parameters.md`, `docs/qa_acceptance_matrix.md`, `docs/live_demo_runbook.md` | Eastern Algiers hospital & corridor parameters, 4 benchmark disruption scenarios (JSON), visual palette tokens, Markdown QA dossiers, and defense runbook. |

## 2. Sabri — Adaptive Optimization & 2.5D Visualization

- [ ] **QG-1.1 (Graph Strong Connectivity):** Verify `data/city_map.json` forms a single strongly connected directed graph across all intersections and all 5 hospital nodes (`H1`–`H5`).
- [ ] **QG-1.2 (BPR & Disruption Link Cost):** Verify `graph_core.py::compute_dynamic_edge_weight` equals $t_{0,e} / 1.35$ at $q_e = 0$, scales monotonically with $q_e / C_e$, and assigns $M_{\text{block}} = 10^6\text{ s}$ when `collapse_state == 2`.
- [ ] **QG-1.3 (Shadow-Bed Reservation & Zero Over-Triage):** Verify `adaptive_router.py` tracks $N_{\text{eff},h}(t) = n_{\text{phys},h}(t) + n_{\text{shadow},h}(t)$ and triggers `0` avoidable ED overflows whenever any hospital has open capacity.
- [ ] **QG-1.4 (Online Mid-Trip Re-Optimization):** Verify en-route ambulances immediately emit `action_type == "REROUTE"` on the exact tick a downstream link collapses (`collapse_state == 2`) with `0` blocked-link hits.
- [ ] **QG-1.5 (Quadratic Triage & All-EDs-Saturated Fallback):** Verify `scipy.optimize.linear_sum_assignment` prioritizes `severity=3` ($s^2=9$) over `severity=1` ($s^2=1$), prevents chatter via $\delta_{\text{hyst}} = 90\text{ s}$, and routes to earliest bay clearance when all 5 EDs are saturated.
- [ ] **QG-1.6 (Twin-World Determinism & 2.5D Interface):** Verify `sim_engine.py` produces identical SHA-256 hashes for `data/sim_trace.json` at `seed=42`, and render the unified 2.5D angled map (`ui/*`) with interactive click-to-collapse link binding at 60 FPS offline.

## 3. Ayham — Baseline Routing Engine, Telemetry & Verification

### 3.1 Baseline & Telemetry Implementation Guide

```text
MODULE INTERFACE & REQUIREMENTS
1. TARGET FILES:
   - src/routers/naive_router.py
   - src/telemetry/kpi_aggregator.py
   - tests/test_naive_router.py
2. DEPENDENCIES:
   Use Python standard library modules (`heapq`, `math`, `copy`, `typing`, `statistics`) for zero-dependency portability.
3. SEAM CONTRACT:
   Consume `SeamSnapshot` from `contracts/schema.py` and return `list[DispatchAction]` passing `validate_dispatch_actions(snapshot, actions)`.

PART A: `src/routers/naive_router.py`
Implement `shortest_path_free_flow(adjacency: dict, start_node: str, goal_node: str, banned_edges: set[str]) -> tuple[float, list[str]]` and `select_naive_dispatches(snapshot: dict) -> list[dict]`:
- Binary-heap `heapq` Dijkstra over `snapshot["graph"]["adjacency"]` using `edge["free_flow_time_s"]`, excluding edges in `banned_edges`.
- Order `IDLE` ambulances by `amb["id"]` and `waiting_incidents` in FIFO order `(inc["spawn_tick"], inc["id"])`.
- For each waiting incident while `IDLE` ambulances remain:
  1. Assign the `IDLE` ambulance with minimum free-flow time to `inc["node_id"]` (tie-break: `(round(cost, 6), amb["id"])`).
  2. Assign the hospital `h` with minimum free-flow time from `inc["node_id"]` to `h["node_id"]` (tie-break: `(round(cost, 6), h["id"])`), without factoring `physical_occupied`, `shadow_reserved`, or `total_bays`.
  3. Emit `DispatchAction` with `action_type="DISPATCH"` and `reason_code="NORMAL"`.
- Reactive Turnaround: For each ambulance in `"TO_SCENE"` or `"TO_HOSP"` whose immediate next edge `u->v` on `remaining_path` is in `snapshot["graph"]["collapsed_edges"]`, add `u->v` and `v->u` to `banned_edges`, recompute `shortest_path_free_flow` from `u`, and emit `action_type="REROUTE"` with `reason_code="BUMPER_TURNAROUND"`.

PART B: `src/telemetry/kpi_aggregator.py`
Implement `compute_run_kpis(world_result: dict) -> dict` and `compare_naive_vs_adaptive(naive_kpis: dict, adaptive_kpis: dict) -> dict`:
- From `world_result["completed_incidents"]` (`severity`, `spawn_tick`, `arrive_scene_tick`, `er_bed_tick`, `er_queue_wait_s`, `caused_er_overflow`, `blocked_link_hits`, `dt_seconds`), compute:
  1. `mean_critical_rtp_min`: mean of `((er_bed_tick - spawn_tick) * dt_seconds) / 60.0` for `severity == 3` (`0.0` if empty).
  2. `mean_overall_rtp_min`: mean of `((er_bed_tick - spawn_tick) * dt_seconds) / 60.0` across all completed incidents (`0.0` if empty).
  3. `mean_rta_min`: mean of `((arrive_scene_tick - spawn_tick) * dt_seconds) / 60.0` across all completed incidents (`0.0` if empty).
  4. `total_er_overflow_events`: count where `caused_er_overflow is True`.
  5. `total_er_ramping_wait_min`: sum of `er_queue_wait_s / 60.0`.
  6. `total_blocked_link_hits`: sum of `blocked_link_hits`.
  7. `mean_survival_prob`: mean of `1.0 / (1.0 + math.exp(k * (rtp_min - t50)))` using `(k, t50) = (0.12, 25.0)` for `severity==3`, `(0.05, 60.0)` for `severity==2`, and `(0.02, 120.0)` for `severity==1`.
```

### 3.2 Ayham's Quality-Guided Checkmarks
- [ ] **QG-2.1 (Snapshot Immutability):** Verify `test_naive_router.py::test_snapshot_immutability` asserts `snapshot == copy.deepcopy(snapshot_before)` after calling `select_naive_dispatches(snapshot)`.
- [ ] **QG-2.2 (Baseline Nearest-ED Behavior):** Verify `test_naive_router.py::test_ignores_ed_crowding` confirms `select_naive_dispatches` assigns nearest `H4` (`25 s`) even when `H4` is saturated (`6/2`) and `H1` (`90 s`) is open (`0/8`).
- [ ] **QG-2.3 (Reactive Turnaround Verification):** Verify `test_naive_router.py::test_reactive_bumper_turnaround` confirms `action_type == "REROUTE"` (`reason_code == "BUMPER_TURNAROUND"`) triggers only upon reaching the tail node `B` of collapsed link `B->C`.
- [ ] **QG-2.4 (KPI & Survival Math Precision):** Verify `test_naive_router.py::test_kpi_aggregator_math` confirms `mean_rta_min <= mean_overall_rtp_min`, handles empty lists without `ZeroDivisionError`, and matches logistic survival values within `1e-6`.
- [ ] **QG-2.5 (Full Invariant & Gate Execution):** Run `python scripts/verify_goldfish_gate.py` and `pytest tests/` to confirm all baseline, adaptive, map-integrity, and 500 Hypothesis property-based tests pass.

## 4. Meriem — Scenario Modeling, Empirical Parameters & QA (JSON & Markdown)

### 4.1 Quick-Start Guide: JSON & Markdown

#### A. JSON (`.json`) in 60 Seconds
JSON stores key-value pairs inside `{ ... }` and lists inside `[ ... ]`:
* **Keys** stay in double quotes on the left (`"severity": 3`)—never rename keys.
* **Values** sit on the right: numbers (`30`), text in quotes (`"N17"`), booleans (`true`/`false`), or lists (`[ ... ]`).
* **Comma Rule:** Put a comma `,` after every item **except the last item** before `}` or `]`.

**Starter Template for `data/scenarios.json`:**
```json
{
  "scenarios": [
    {
      "scenario_id": "SCENARIO_2_CHOKEPOINT_LINK_COLLAPSE",
      "max_ticks": 200,
      "background_v_over_c": 0.80,
      "edge_collapses": [
        {"edge_id": "N10->N11", "start_tick": 30, "end_tick": 180}
      ],
      "incidents": [
        {"id": "INC-01", "spawn_tick": 20, "node_id": "N17", "severity": 3, "stabilization_ticks": 4}
      ]
    }
  ]
}
```

#### B. Markdown (`.md`) in 60 Seconds
Markdown formats plain text with simple symbols:
* `# Title` / `## Section` / `### Subsection` create headings.
* `- [ ] Task` creates a checklist item (`- [x] Task` marks it done).
* `**bold**` emphasizes terms; `` `code` `` highlights file paths or variables.
* Tables use pipe characters `|`:
  ```markdown
  | Hospital | Bays | Turnaround |
  | :--- | :--- | :--- |
  | EHS Salim Zemirli | 8 | 18 min |
  ```

### 4.2 Meriem's Quality-Guided Checkmarks
- [ ] **QG-3.1 (5-Facility Empirical Dossier — `docs/bab_ezzouar_empirical_parameters.md`):** Author a Markdown table documenting coordinates, commune, access road, acute bay count ($c_h$), and mean bay turnover time ($\tau_{\text{treat},h}$) for `H1` ([EHS Salim Zemirli](https://mapcarta.com/W30350387)), `H2` ([EHS Hassen Badi Belfort](https://fr.wikipedia.org/wiki/Hacen_Badi_(m%C3%A9tro_d%27Alger))), `H3` ([Polyclinique 5 Juillet](https://geoalgeria.com/fr/commune/16-bab-ezzouar)), `H4` ([Polyclinique Cité 08 Mai 1945 SORECAL](https://mapcarta.com/fr/W343466470)), and `H5` ([Clinique du Sahel](http://www.clinique-sahel.dz/)).
- [ ] **QG-3.2 (Worked Numerical RTP Trade-Off):** Include the $\text{RTP}$ calculation in `docs/bab_ezzouar_empirical_parameters.md` for a `CRITICAL_RED` ($s_i = 3$) incident at [USTHB](https://mapcarta.com/N5433021262):
  * **Baseline (`H4` SORECAL):** $2.5\text{ min}$ drive + $25.0\text{ min}$ ED queue wait $= 27.5\text{ min}$ $\text{RTP}$ ($S_3(27.5) = 42.6\%$ survival).
  * **Adaptive (`H1` Salim Zemirli via Rocade Sud):** $7.5\text{ min}$ drive + $0.0\text{ min}$ ED queue wait $= 7.5\text{ min}$ $\text{RTP}$ ($S_3(7.5) = 89.1\%$ survival — **$+46.5\%$ survival delta**).
- [ ] **QG-3.3 (4 Benchmark Scenarios in `data/scenarios.json`):** Author and validate 4 scenarios via `python scripts/validate_json_configs.py` (`0` syntax or trailing-comma errors):
  1. `SCENARIO_1_UNCONGESTED_BASELINE` (`12` incidents, `0` link collapses, `v_over_c = 0.40`).
  2. `SCENARIO_2_CHOKEPOINT_LINK_COLLAPSE` (`Pont de Bab Ezzouar` collapses at `tick = 30`, `Pont RN5 Oued El Harrach` collapses at `tick = 55`).
  3. `SCENARIO_3_LOCAL_ED_OVERCROWDING_SURGE` (`8` incidents around `USTHB` and `Cité 5 Juillet` between `tick = 20..65` with all links open).
  4. `SCENARIO_4_COMPOUND_REGIONAL_SATURATION` (`18` incidents + dual bridge collapse saturating all bays across `H1`–`H5`).
- [ ] **QG-3.4 (Referential Integrity & Palette JSON Gate):** Run `pytest tests/test_scenarios_schema.py` to confirm every `node_id` and `edge_id` in `data/scenarios.json` exists in `data/city_map.json`, `severity` $\in \{1, 2, 3\}$, `spawn_tick` $\in [0, 199]$, and every color in `data/theme_palette.json` is a valid 6-digit hex code (`#RRGGBB`).
- [ ] **QG-3.5 (4-Scenario Scorecard Table — `docs/live_demo_runbook.md`):** Format a Markdown table recording `mean_rta_min`, `mean_critical_rtp_min`, `total_er_overflow_events`, `total_er_ramping_wait_min`, `total_blocked_link_hits`, and `mean_survival_prob` across all 4 scenarios from `sim_engine.py` output.
- [ ] **QG-3.6 (QA Matrix & Defense Timing Rehearsal — `docs/qa_acceptance_matrix.md`):** Complete 3 timed rehearsals (`10 min` presentation + `5 min` jury Q&A) covering all 3 workstreams.
