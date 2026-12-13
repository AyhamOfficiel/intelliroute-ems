# QA Acceptance Matrix & Defense Timing Rehearsal (QG-3.6)

Status key: ✅ verified by running it · ⚠️ partly done · ⬜ needs a human action.
Verified by GitHub Actions on 12 Dec 2026 (run 48615067098): JSON validation, full `verify_goldfish_gate.py` including Hypothesis tests, scorecard generation, and LaTeX report compilation all passed.

## 1. Acceptance Matrix by Workstream

| Gate | Owner | What is checked | Status | Evidence / note |
| :--- | :--- | :--- | :---: | :--- |
| QG-1.1 to QG-1.6 | Sabri | Graph, BPR, shadow beds, reroute, triage, determinism, 2.5D UI | ⚠️ | Engine ran with 5/5 internal invariant flags true in all 4 scenarios; trace hash identical across 2 runs. The interface works; the 60 FPS performance target still needs a recorded browser measurement. |
| QG-2.1 to QG-2.4 | Ayham | Immutability, nearest-ED baseline, bumper turnaround, KPI math | ✅ | `tests/test_naive_router.py` passes. |
| QG-2.5 | Ayham | `verify_goldfish_gate.py` + 500 Hypothesis tests | ✅ | GitHub Actions run 48615067098 passed the full gate on 12 Dec 2026. |
| QG-3.1 | Meriem | 5-facility table | ✅ | `docs/bab_ezzouar_empirical_parameters.md` §1. |
| QG-3.2 | Meriem | Worked RTP example | ✅ | Recomputed: S3(27.5)=42.6 %, S3(7.5)=89.1 %, delta 46.5 points. |
| QG-3.3 | Meriem | 4 scenarios, validator script | ✅ | `scripts/validate_json_configs.py` and the scenario checks passed in GitHub Actions run 48615067098. Scenario IDs and labels are documented in `data/scenarios.json`. |
| QG-3.4 | Meriem | Referential integrity and palette hex | ✅ | `tests/test_scenarios_schema.py` passes. |
| QG-3.5 | Meriem | Scorecard table | ✅ | `docs/live_demo_runbook.md` §1 contains absolute and comparative scorecard values from current simulator output; KPI generation passed in GitHub Actions run 48615067098. |
| QG-3.6 | Meriem | 3 timed rehearsals | ⬜ | Still pending: run and log three timed rehearsals with all three members. |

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
