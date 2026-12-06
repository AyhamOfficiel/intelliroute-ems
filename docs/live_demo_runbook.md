# Live Demo Runbook (QG-3.5)

Scorecard values come from `python scripts/generate_scorecard.py`, which runs `src/sim_engine.py::run_engine` for each scenario in `data/scenarios.json` with `seed=42`, `dt=30 s`, 200 ticks. Each scenario is run twice; the trace SHA-256 must match. **Regenerate this table every time the engine changes.**

## 1. Four-Scenario Scorecard

| Scenario | Policy | mean_rta_min | mean_critical_rtp_min | total_er_overflow_events | total_er_ramping_wait_min | total_blocked_link_hits | mean_survival_prob |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| S1 Uncongested | Naive | 1.33 | 7.00 | 3 | 21.5 | 0 | 91.0 % |
| S1 Uncongested | Adaptive | 1.05 | 5.67 | 0 | 0.0 | 0 | 92.1 % |
| S2 Bridge collapse | Naive | 2.22 | 7.10 | 0 | 0.0 | 3 | 90.8 % |
| S2 Bridge collapse | Adaptive | 2.25 | 7.75 | 0 | 0.0 | 0 | 90.6 % |
| S3 ER surge | Naive | 1.81 | 19.25 | 6 | 132.0 | 0 | 74.0 % |
| S3 ER surge | Adaptive | 1.33 | 6.50 | 0 | 0.0 | 0 | 91.3 % |
| S4 Compound | Naive | 7.89 | 14.33 | 4 | 74.0 | 2 | 81.2 % |
| S4 Compound | Adaptive | 9.73 | 16.25 | 0 | 0.0 | 0 | 78.3 % |

### 1.1 Reading the table

- **S1 (uncongested):** adaptive is already slightly better: the naive policy sends ambulances to the nearest clinic and causes 3 ER overflows (21.5 min of ramping), adaptive causes 0. Critical RTP 7.00 to 5.67 min, survival 91.0 % to 92.1 %.
- **S2 (bridge collapse):** the collapses now cross trips: naive records 3 blocked-link hits, adaptive 0 (it reroutes on the same tick). The price is small: adaptive critical RTP is 7.75 vs 7.10 min and survival 90.6 % vs 90.8 %. Say it plainly: rerouting removes the collisions, it does not make the trips faster here.
- **S3 (ER surge) is the headline:** 6 overflows and 132.0 min of ramping for naive, 0 and 0.0 for adaptive. Critical RTP 19.25 to 6.50 min, survival 74.0 % to 91.3 % (+17.3 points).
- **S4 (compound stress) is the honest limit:** adaptive removes all 4 overflows, 74.0 min of ramping and 2 blocked-link hits, **but** its mean RTA (9.73 vs 7.89 min), critical RTP (16.25 vs 14.33 min) and survival (78.3 % vs 81.2 %) are worse than naive. Do not claim a survival gain for S4. Present it as a limit: with all hospitals near saturation the adaptive policy trades arrival speed for queue avoidance and, in this run, does not recover it. The cause has not been investigated yet (open question for Sabri).
- **Caveat on counts:** not every spawned incident finishes within 200 ticks (the engine reports 11/12, 8/9, 6/8 and 15/18 completed incidents for S1 to S4), so the KPIs cover completed incidents only.

## 2. Reproducibility Evidence

| Scenario | Trace SHA-256 (first 16 hex) | Same hash on 2 runs |
| :--- | :--- | :---: |
| S1 Uncongested | `3079747467acf71c…` | yes |
| S2 Bridge collapse | `e029b468ff339cb3…` | yes |
| S3 ER surge | `7d81fce81ffa78b7…` | yes |
| S4 Compound | `306d999fe5fe69aa…` | yes |


Reproduce one scenario from the project root:

```bash
python -c "from src.sim_engine import run_engine; run_engine(scenario_id='SCENARIO_3_LOCAL_ED_OVERCROWDING_SURGE', seed=42)"
```

Reproduce the whole scorecard: `python scripts/generate_scorecard.py`. Valid scenario ids are `SCENARIO_1_UNCONGESTED_BASELINE`, `SCENARIO_2_CHOKEPOINT_LINK_COLLAPSE`, `SCENARIO_3_LOCAL_ED_OVERCROWDING_SURGE` and `SCENARIO_4_COMPOUND_REGIONAL_SATURATION`.

## 3. Live Demo Script (about 2.5 to 4 min of the 10 min talk)

| Step | Time | Action | What to say |
| :--- | :--- | :--- | :--- |
| 1 | 0:00 | Open `ui/index.html`, load S1 | "Even on a quiet day the nearest clinic fills up: naive causes 3 overflows, adaptive 0." |
| 2 | 0:40 | Load S3 and start duel mode | "Ambulances go to the nearest clinic, it is full, so they wait. The adaptive twin sends them to H1." |
| 3 | 1:40 | Point to the ramping and overflow counters | "132 min of ramping versus 0. Critical survival 74 % versus 91 %." |
| 4 | 2:20 | Load S2 or S4 and click a bridge to collapse it | "Naive hits the closed link, adaptive reroutes on the same tick." |
| 5 | 3:20 | Show the scorecard (Section 1), stay on the S4 row | "In the hardest case adaptive removes the queues but is not faster overall. That is our main limit and our next step." |

## 4. Fallback If the Live UI Fails

1. Show Section 1 of this file.
2. Show the worked example in `docs/bab_ezzouar_empirical_parameters.md` §2 (RTP 27.5 min to 7.5 min, survival 42.6 % to 89.1 %). It is a worked example at t = 0, not simulation output.
3. Run `python scripts/generate_scorecard.py` in a terminal (about a few seconds).
