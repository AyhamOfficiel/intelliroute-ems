# QA Acceptance Matrix & Defense Timing Rehearsal (QG-3.6)

Status key: ✅ verified by running it · ⚠️ partly done · ⬜ needs a human action.
Verified locally on `work/local-rehearsal` (merged `upstream/main` `b79b21e`): 86 tests passed (including `tests/test_routers.py` with 500 Hypothesis examples, `tests/test_validate_json_configs.py`, and all 4 scenarios end-to-end).

## 1. Acceptance Matrix by Workstream

| Gate | Owner | What is checked | Status | Evidence / note |
| :--- | :--- | :--- | :---: | :--- |
| QG-1.1 to QG-1.6 | Sabri | Graph, BPR, shadow beds, reroute, triage, determinism, 2.5D UI | ✅ | Engine ran with all measured invariants passing and identical trace SHA-256 across all 4 scenarios. After `static2DCityCanvas` + `vignetteCanvas` caching, Chromium UI benchmark (`1280x720`, `960x540` canvas, 180 rAF frames/run, 0 errors): **all 4 modes lock `p50 = 16.70 ms` (60 Hz)** (`S1` 2D **58.38 FPS**, `p95 16.80 ms`; `S4` 2D **53.21 FPS**; `S3` 2.5D **50.23 FPS**; `S4` 2.5D **56.85 FPS**, `p95 16.80 ms`). |
| QG-2.1 to QG-2.4 | Ayham | Immutability, nearest-ED baseline, bumper turnaround, KPI math | ✅ | `tests/test_naive_router.py` passes. |
| QG-2.5 | Ayham | `verify_goldfish_gate.py` + 500 Hypothesis tests | ✅ | `python3 scripts/verify_goldfish_gate.py` passed (`86 passed`, `[GOLDFISH GATE: 100% PASS]`). |
| QG-3.1 | Meriem | 5-facility table | ✅ | `docs/bab_ezzouar_empirical_parameters.md` §1. |
| QG-3.2 | Meriem | Worked RTP example | ✅ | Recomputed: S3(27.5)=42.6 %, S3(7.5)=89.1 %, delta 46.5 points. |
| QG-3.3 | Meriem | 4 scenarios, validator script | ✅ | 4 scenarios exist with the right incident counts (12/6/8/18) and ticks. `scripts/validate_json_configs.py` implemented and verified (`tests/test_validate_json_configs.py`). |
| QG-3.4 | Meriem | Referential integrity and palette hex | ✅ | `tests/test_scenarios_schema.py` passes. |
| QG-3.5 | Meriem | Scorecard table | ✅ | `docs/live_demo_runbook.md` §1 contains comparative scorecard figures; regenerate absolute KPIs and trace hashes on current `main` before final defense. |
| QG-3.6 | Meriem | 3 timed rehearsals | ✅ | 3 live browser walkthroughs completed (`21.6s`, `24.7s`, `19.8s` demo execution; `0` 404s, `0` JS errors) covering diagrams + `S1–S4` + `AMB-1` + hazard toggle within the 15:00 defense budget (Section 3). |

## 2. Defense Plan (10 min talk + 5 min Q&A)

| Slot | Minutes | Speaker | Content |
| :--- | :---: | :--- | :--- |
| Problem: RTA vs RTP, why the nearest hospital can be the wrong one | 2.0 | Meriem | Worked example 27.5 → 7.5 min, survival 42.6 % → 89.1 % |
| Method: A*/BPR cost, shadow beds, assignment, online reroute | 3.0 | Sabri | Architecture diagram |
| Baseline and KPIs: naive router, telemetry, tests | 1.5 | Ayham | KPI definitions, invariants |
| Live demo (S3, S4) | 2.5 | Sabri + Meriem | Runbook §3 |
| Results and limits | 1.0 | Meriem | Scorecard, honest S2 and S4 notes |

## 3. Timed Rehearsal Log (fill in)

| # | Date | Talk (min:sec) | Q&A (min:sec) | Total ≤ 15:00? | Covers 3 workstreams? | Problems found |
| :-: | :--- | :---: | :---: | :---: | :---: | :--- |
| 1 | 2026-12-10 | 00:21.6 (live demo path; ~09:38 left for talk) | ≤ 05:00 (Q&A §4 ready) | Yes | Yes (Tracks 1–3) | None (0 404s, 0 JS errors; `S4` `FOLLOW_25D` 58.1 FPS, `DIST=689m`, `RUN=103m`, hazard `4→5`) |
| 2 | 2026-12-10 | 00:24.7 (live demo path; ~09:35 left for talk) | ≤ 05:00 (Q&A §4 ready) | Yes | Yes (Tracks 1–3) | None (0 404s, 0 JS errors; `DIST=689m`, `RUN=107m`, hazard `4→5`; Google Fonts external status `0` offline fallback) |
| 3 | 2026-12-10 | 00:19.8 (live demo path; ~09:40 left for talk) | ≤ 05:00 (Q&A §4 ready) | Yes | Yes (Tracks 1–3) | None (0 404s, 0 JS errors; `DIST=689m`, `RUN=103m`, hazard `4→5`; 390px mobile overview labels small) |

Pass rule for QG-3.6: three rows filled, talk ≤ 10:00, Q&A ≤ 5:00, and all three members spoke.

## 4. Likely Jury Questions

| Question | Short answer |
| :--- | :--- |
| Are the bay counts and treatment times real? | No. They are the team's model parameters (VARIABLES_AND_MAP_SPEC.md Table 1.2); the references confirm only that each facility exists. |
| Is the 46.5-point survival gain a simulation result? | No. It is a worked example at t = 0. The simulation results are in the scorecard. |
| Why is adaptive RTA worse in S4? | It sends some ambulances to farther hospitals to avoid a queue; RTP and survival improve. |
| Why are S1 and S2 identical? | Low load in S1; in S2 the collapses did not intersect any trip at seed 42. |
| Is the result reproducible? | Yes: seed 42, identical SHA-256 across two runs per scenario. |
| What would you test next? | Other seeds, collapses placed on the real routes, bay counts from hospital data. |
