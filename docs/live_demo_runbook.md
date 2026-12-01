# Live Demo Runbook  (QG-3.5)

Scorecard values come from running `src/sim_engine.py::run_engine` for each scenario in `data/scenarios.json` with `seed=42`, `dt=30 s`, 200 ticks. Each scenario was run twice and gave an identical trace SHA-256.

## 1. Four-Scenario Scorecard

| Scenario | Policy | mean_rta_min | mean_critical_rtp_min | total_er_overflow_events | total_er_ramping_wait_min | total_blocked_link_hits | mean_survival_prob |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| S1 Normal baseline | Naive | 1.08 | 5.50 | 0 | 0.0 | 0 | 92.0 % |
| S1 Normal baseline | Adaptive | 1.08 | 5.50 | 0 | 0.0 | 0 | 92.0 % |
| S2 Bridge collapse | Naive | 0.83 | 5.67 | 0 | 0.0 | 0 | 92.0 % |
| S2 Bridge collapse | Adaptive | 0.83 | 5.67 | 0 | 0.0 | 0 | 92.0 % |
| S3 ER surge | Naive | 1.44 | 8.88 | 4 | 78.0 | 0 | 85.7 % |
| S3 ER surge | Adaptive | 1.00 | 5.38 | 0 | 0.0 | 0 | 92.2 % |
| S4 Compound stress | Naive | 2.03 | 8.17 | 4 | 80.5 | 3 | 88.4 % |
| S4 Compound stress | Adaptive | 2.39 | 7.17 | 0 | 0.0 | 0 | 91.0 % |

### 1.1 Reading the table

- **S1 and S2:** both policies give identical numbers. In S1 the load is low, so the nearest hospital is also the best one. In S2 the two collapses (ticks 30 and 55) did not cross any trip: both policies record 0 blocked-link hits. S2 therefore does not yet show the benefit of rerouting (see the advice in the QA matrix).
- **S3 (ER surge):** the adaptive policy removes all 4 ER overflows and 78.0 min of ramping wait. Critical RTP falls from 8.88 to 5.38 min and survival rises from 85.7 % to 92.2 %.
- **S4 (compound stress):** adaptive removes 4 overflows, 80.5 min of ramping and 3 blocked-link hits. Critical RTP falls from 8.17 to 7.17 min and survival rises from 88.4 % to 91.0 %.
- **Honest trade-off in S4:** adaptive mean RTA is higher (2.39 vs 2.03 min). It accepts a slightly later arrival at the scene to avoid the ER queue, which is the RTA-vs-RTP idea of the project.

## 2. Reproducibility Evidence

| Scenario | Trace SHA-256 (first 16 hex) | Same hash on 2 runs |
| :--- | :--- | :---: |
| S1 Normal baseline | `8aa5673ce549f0b1…` | yes |
| S2 Bridge collapse | `5914e4656fcc312f…` | yes |
| S3 ER surge | `2ffeea5b265d4b9e…` | yes |
| S4 Compound stress | `0c47b89a15f23ee3…` | yes |

Reproduce: `python -c "from src.sim_engine import run_engine; run_engine(scenario_id='SCENARIO_3_TECH_QUAD_SURGE_ER_SATURATION', seed=42)"` from the project root.

## 3. Live Demo Script (about 4 min of the 10 min talk)

| Step | Time | Action | What to say |
| :--- | :--- | :--- | :--- |
| 1 | 0:00 | Open `ui/index.html`, load S1 | "Normal day: both policies behave the same." |
| 2 | 0:40 | Load S3 and start duel mode | "Four ambulances go to the nearest clinic, it is full, so they wait. The adaptive twin sends them to H1." |
| 3 | 1:40 | Point to the ramping and overflow counters | "78 min of ramping versus 0." |
| 4 | 2:20 | Load S4 and click a bridge to collapse it | "Naive hits the closed link, adaptive reroutes on the same tick." |
| 5 | 3:20 | Show the scorecard (Section 1) | "Critical survival goes from 88.4 % to 91.0 % in the hardest case." |

## 4. Fallback If the Live UI Fails

1. Show Section 1 of this file.
2. Show the worked example in `docs/bab_ezzouar_empirical_parameters.md` §2 (RTP 27.5 min to 7.5 min, survival 42.6 % to 89.1 %).
3. Run the one-line command in Section 2 in a terminal.
