# Live Demo Runbook (QG-3.5)

The scorecard below was generated from the simulator on the latest `main` (10 Dec 2026): seed 42, 30 s ticks, 200 ticks, corrected hospital map. Every number comes from the simulator output, none was typed by hand. **Positive improvement = adaptive is better than naive.** All incidents complete in every scenario (12/12, 9/9, 8/8, 18/18).

## 1. Four-Scenario Scorecard

| Scenario | Policy | RTA (min) | Critical RTP (min) | ER overflows | Ramping (min) | Blocked hits | Survival |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| S1 Uncongested baseline | Naive | 1.33 | 7.00 | 3 | 21.5 | 0 | 91.0 % |
| S1 Uncongested baseline | Adaptive | 1.21 | 6.12 | 0 | 0.0 | 0 | 91.8 % |
| S2 Chokepoint link collapse | Naive | 2.22 | 7.10 | 0 | 0.0 | 3 | 90.8 % |
| S2 Chokepoint link collapse | Adaptive | 1.94 | 6.70 | 0 | 0.0 | 0 | 91.2 % |
| S3 Local ED overcrowding surge | Naive | 1.81 | 19.25 | 6 | 132.0 | 0 | 74.0 % |
| S3 Local ED overcrowding surge | Adaptive | 1.12 | 6.25 | 0 | 0.0 | 0 | 91.6 % |
| S4 Compound regional saturation | Naive | 7.89 | 14.33 | 4 | 74.0 | 2 | 81.2 % |
| S4 Compound regional saturation | Adaptive | 5.72 | 14.39 | 0 | 0.0 | 0 | 83.5 % |

### 1.1 Improvement of adaptive over naive

| Scenario | Critical RTP | RTA | Blocked hits | Survival (relative) |
| :--- | ---: | ---: | :---: | ---: |
| S1 | +12.5 % | +9.4 % | 0 → 0 | +0.9 % |
| S2 | +5.6 % | +12.5 % | 3 → 0 | +0.4 % |
| S3 | **+67.5 %** | +37.9 % | 0 → 0 | **+23.9 %** |
| S4 | −0.4 % (no gain) | +27.5 % | 2 → 0 | +2.8 % |

### 1.2 Reading the table

- **S1 (calm day, control):** the baseline already overflows 3 times because H4 starts full. Adaptive removes the overflows and all 21.5 min of ramping; critical RTP −12.5 %.
- **S2 (two bridges collapse):** the naive policy drives into the closed bridges 3 times, adaptive never does (3 → 0). Adaptive arrives 12.5 % sooner (RTA) and critical RTP is 5.6 % lower. Survival barely moves (+0.4 %).
- **S3 (surge next to the full hospitals, headline):** critical RTP 19.25 → 6.25 min (−67.5 %), 132 min of ramping → 0, 6 overflows → 0, survival 74.0 % → 91.6 % (+17.6 points, +23.9 % relative). The gain comes from not sending patients to the saturated nearby ED.
- **S4 (everything at once):** RTA 7.89 → 5.72 min (−27.5 %), overflows 4 → 0, ramping 74 → 0, blocked hits 2 → 0, survival +2.8 %. **Critical RTP is unchanged (14.33 vs 14.39 min):** heavy congestion dominates, so rerouting and diversion cannot shorten the critical trips here. Say this openly.

### 1.3 Project targets versus results

| Target (PRD) | Result | Verdict |
| :--- | :--- | :--- |
| Critical RTP at least 35 % lower | S3 −67.5 %; S1 −12.5 %, S2 −5.6 %, S4 −0.4 % (slightly worse) | Met in the surge scenario only |
| RTA at least 15 % lower under disruption | S4 −27.5 %; S2 −12.5 % | Met in S4, just short in S2 |
| ED ramping at least 75 % lower | 100 % lower in S1, S3 and S4 | Met |
| Zero ER overflow events for adaptive | 0 in all four | Met |
| Zero blocked-link hits for adaptive | 0 in all four (naive: 0, 3, 0, 2) | Met |
| Survival gain of 12 to 24 % | S3 +23.9 %; others +0.4 to +2.8 % | Met in S3 only |

## 2. Reproducibility

Reproduce one scenario from the project root:

```bash
python -c "from src.sim_engine import run_engine; run_engine(scenario_id='SCENARIO_3_LOCAL_ED_OVERCROWDING_SURGE', seed=42)"
```

Valid scenario ids: `SCENARIO_1_UNCONGESTED_BASELINE`, `SCENARIO_2_CHOKEPOINT_LINK_COLLAPSE`, `SCENARIO_3_LOCAL_ED_OVERCROWDING_SURGE`, `SCENARIO_4_COMPOUND_REGIONAL_SATURATION`. An unknown id raises an error instead of silently running another scenario.

Each scenario was run twice and gave an identical trace hash. The trace records the installed library versions, so these hashes repeat only on the same versions (Python 3.12.3, scipy 1.18.1, hypothesis 6.170.28, pytest 9.2.0). On another machine compare the KPI numbers, not the hash.

| Scenario | Trace SHA-256 (first 16 hex) | Same hash on 2 runs |
| :--- | :--- | :---: |
| S1 | `2da26273e5e93da2` | yes |
| S2 | `d3d1f8f062941165` | yes |
| S3 | `ee28e71dfa4f3686` | yes |
| S4 | `bead600cf73f8739` | yes |

To regenerate the whole scorecard: `python scripts/generate_scorecard.py`.

## 3. Live Demo Script (about 4 min of the 10 min talk)

| Step | Time | Action | What to say |
| :--- | :--- | :--- | :--- |
| 1 | 0:00 | Open `ui/index.html`, load S1 | "Calm day: the baseline already overflows the clinic three times; adaptive removes that." |
| 2 | 0:40 | Load S3 and start duel mode | "Ambulances go to the nearest clinic, it is full, so they wait. The adaptive twin sends them to a hospital with free bays." |
| 3 | 1:40 | Point to the RTP and survival counters | "Critical RTP 19 to 6 minutes, survival 74 to 92 percent." |
| 4 | 2:20 | Load S2 or S4 and collapse a bridge | "Naive hits the closed link, adaptive reroutes on the same tick: blocked hits go to zero." |
| 5 | 3:20 | Show the scorecard (Section 1) | "Adaptive removes ramping and overflows everywhere and never hits a closed link. In the most congested case critical RTP does not improve, and we report that as it is." |

## 4. Fallback If the Live UI Fails

1. Show Section 1 of this file.
2. Show the worked example in `docs/bab_ezzouar_empirical_parameters.md` §2 (RTP 27.5 min to 7.5 min, survival 42.6 % to 89.1 %). It is a worked example at t = 0, not simulation output.
3. Run the one-line command in Section 2 in a terminal.

## 5. Honest Limits (for the Q&A)

- The map is a synthetic 40-node sector with the project's five hospitals, not an OpenStreetMap extract of the real corridor.
- Survival uses an assumed logistic curve per severity: it compares policies, it does not predict real lives saved.
- The simulator is deterministic and uses one fixed seed; scenario incidents are hand-designed.
- Background traffic is modelled by one volume-to-capacity ratio per scenario, not by real traffic data.
