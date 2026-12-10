# QA Acceptance Matrix & Defense Timing Rehearsal (QG-3.6)

Status key: ✅ verified by running it · ⚠️ partly done · ⬜ needs a human action.
Previous fresh-copy review: 61 tests passed; `tests/test_routers.py` was not run because Hypothesis was unavailable. This is not a complete gate result. The full gate remains unverified until `python scripts/verify_goldfish_gate.py` passes with requirements installed.

## 1. Acceptance Matrix by Workstream

| Gate | Owner | What is checked | Status | Evidence / note |
| :--- | :--- | :--- | :---: | :--- |
| QG-1.1 to QG-1.6 | Sabri | Graph, BPR, shadow beds, reroute, triage, determinism, 2.5D UI | ⚠️ | Engine ran with 5/5 internal invariant flags true in all 4 scenarios; trace hash identical across 2 runs. The 60 FPS UI claim was not measured. |
| QG-2.1 to QG-2.4 | Ayham | Immutability, nearest-ED baseline, bumper turnaround, KPI math | ✅ | `tests/test_naive_router.py` passes. |
| QG-2.5 | Ayham | `verify_goldfish_gate.py` + 500 Hypothesis tests | ⬜ | Must be run on a machine with `pip install -r requirements.txt`. |
| QG-3.1 | Meriem | 5-facility table | ✅ | `docs/bab_ezzouar_empirical_parameters.md` §1. |
| QG-3.2 | Meriem | Worked RTP example | ✅ | Recomputed: S3(27.5)=42.6 %, S3(7.5)=89.1 %, delta 46.5 points. |
| QG-3.3 | Meriem | 4 scenarios, validator script | ⚠️ | 4 scenarios are present. Validate incident counts and ticks against `data/scenarios.json` before claiming completion. `scripts/validate_json_configs.py` is present on current `main`. Scenario IDs and bridge labels differ from checklist wording; run the validator and align this checklist to the actual scenario data before marking complete. |
| QG-3.4 | Meriem | Referential integrity and palette hex | ✅ | `tests/test_scenarios_schema.py` passes. |
| QG-3.5 | Meriem | Scorecard table | ✅ | `docs/live_demo_runbook.md` §1 contains comparative scorecard figures; regenerate absolute KPIs and trace hashes on current `main` before final defense. |
| QG-3.6 | Meriem | 3 timed rehearsals | ⬜ | Three timed rehearsals remain; fill Section 3 after each. |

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
| 1 | | | | | | |
| 2 | | | | | | |
| 3 | | | | | | |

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
