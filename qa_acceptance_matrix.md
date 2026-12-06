# QA Acceptance Matrix & Defense Timing Rehearsal (QG-3.6)

Status key: ✅ verified by running it · ⚠️ partly done · ⬜ needs a human action.
Last review: 2026-12-06. The 7 tests of `tests/test_scenarios_schema.py` were run by calling the test functions directly (7/7 pass). The full suite (`pytest`, Hypothesis) still has to be run on a machine with `pip install -r requirements.txt`.

## 1. Acceptance Matrix by Workstream

| Gate | Owner | What is checked | Status | Evidence / note |
| :--- | :--- | :--- | :---: | :--- |
| QG-1.1 to QG-1.6 | Sabri | Graph, BPR, shadow beds, reroute, triage, determinism, 2.5D UI | ⚠️ | Not re-verified on the latest `main`. The 60 FPS UI claim was not measured. Check that `run_engine()` default `scenario_id` exists in `scenarios.json` (it did not in the earlier copy reviewed). |
| QG-2.1 to QG-2.4 | Ayham | Immutability, nearest-ED baseline, bumper turnaround, KPI math | ⬜ | Not re-run in this review (needs pytest). |
| QG-2.5 | Ayham | `verify_goldfish_gate.py` + 500 Hypothesis tests | ⬜ | Run on a machine with `pip install -r requirements.txt`. |
| QG-3.1 | Meriem | 5-facility table | ✅ | `docs/bab_ezzouar_empirical_parameters.md` §1. |
| QG-3.2 | Meriem | Worked RTP example | ✅ | Recomputed: S3(27.5)=42.6 %, S3(7.5)=89.1 %, delta 46.5 points. |
| QG-3.3 | Meriem | 4 scenarios, validator script | ✅ | 4 scenarios with 12/9/8/18 incidents. `python scripts/validate_json_configs.py` prints `[VALIDATION PASSED]`. Scenario ids and bridge labels in the JSON (`SCENARIO_2_CHOKEPOINT_LINK_COLLAPSE`, "Central Rail Overpass", "Central Canal Bridge") replace the wording in the checklist; the JSON is the reference. |
| QG-3.4 | Meriem | Referential integrity and palette hex | ✅ | 7/7 tests of `tests/test_scenarios_schema.py` pass. |
| QG-3.5 | Meriem | Scorecard table | ✅ | `docs/live_demo_runbook.md` §1, from the team's official table (lead, 6 Dec 2026). Absolute per-policy values to be regenerated with `scripts/generate_scorecard.py` when a computer is available. |
| QG-3.6 | Meriem | 3 timed rehearsals | ⬜ | Fill Section 3 below after each rehearsal. |

## 2. Defense Plan (10 min talk + 5 min Q&A)

| Slot | Minutes | Speaker | Content |
| :--- | :---: | :--- | :--- |
| Problem: RTA vs RTP, why the nearest hospital can be the wrong one | 2.0 | Meriem | Worked example 27.5 to 7.5 min, survival 42.6 % to 89.1 % |
| Method: A*/BPR cost, shadow beds, assignment, online reroute | 3.0 | Sabri | Architecture diagram |
| Baseline and KPIs: naive router, telemetry, tests | 1.5 | Ayham | KPI definitions, invariants |
| Live demo (S3, then S4) | 2.5 | Sabri + Meriem | Runbook §3 |
| Results and limits | 1.0 | Meriem | Scorecard: change Naive to Adaptive |

Total talk: 10.0 min.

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
| Where is adaptive better? | Critical RTP falls in all four scenarios (−12.5 %, −1.7 %, −69.5 %, −14.1 %), with the biggest gain in S3 (survival +23.8 %). |
| Does adaptive avoid closed links? | Yes: blocked hits go 2 → 0 in S2 and 4 → 0 in S4. |
| Why is S2 almost unchanged? | Rerouting avoids the collisions but the trips are not faster (critical RTP −1.7 %, survival 0 %). |
| Is the result reproducible? | Yes: seed 42, identical SHA-256 across two runs per scenario. |
| What would you test next? | Other seeds, collapses placed on the real routes, bay counts from hospital data. |
