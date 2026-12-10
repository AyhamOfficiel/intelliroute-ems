# Live Demo Runbook (QG-3.5)

The scorecard below is the team's official table (supplied by the project lead, 6 Dec 2026). It shows the change from the Naive policy to the Adaptive policy in each scenario. Absolute values per policy (RTA, overflow events, ramping minutes) are not in this table; regenerate them with `python scripts/generate_scorecard.py` on the latest `main` when a computer is available.

## 1. Four-Scenario Scorecard (Adaptive vs Naive)

| Scenario | Critical RTP | Blocked hits | Survival |
| :--- | ---: | :---: | ---: |
| S1 | −12.5 % | 0 → 0 | +0.9 % |
| S2 | −1.7 % | 2 → 0 | 0 % |
| S3 | −69.5 % | 0 → 0 | +23.8 % |
| S4 | −14.1 % | 4 → 0 | +2.8 % |

### 1.1 Reading the table

- **S1:** adaptive already shortens critical RTP by 12.5 % with a small survival gain (+0.9 %). No blocked hits for either policy.
- **S2:** rerouting removes the blocked-link hits (2 → 0). Critical RTP is almost unchanged (−1.7 %) and survival is unchanged (0 %): rerouting here avoids collisions, it does not speed trips up.
- **S3 (headline):** the largest gain: critical RTP −69.5 % and survival +23.8 %. There are no blocked hits in this scenario (all links open), so the gain comes from avoiding the saturated nearby ED.
- **S4 (hardest case):** blocked hits 4 → 0, critical RTP −14.1 %, survival +2.8 %.
- Adaptive improves critical RTP in all four scenarios and never records a blocked hit.

## 2. Reproducibility

Reproduce one scenario from the project root:

```bash
python -c "from src.sim_engine import run_engine; run_engine(scenario_id='SCENARIO_3_LOCAL_ED_OVERCROWDING_SURGE', seed=42)"
```

Valid scenario ids: `SCENARIO_1_UNCONGESTED_BASELINE`, `SCENARIO_2_CHOKEPOINT_LINK_COLLAPSE`, `SCENARIO_3_LOCAL_ED_OVERCROWDING_SURGE`, `SCENARIO_4_COMPOUND_REGIONAL_SATURATION`. Trace SHA-256 values are to be re-recorded on the latest `main` (`python scripts/generate_scorecard.py` prints them).

## 3. Live Demo Script (about 4 min of the 10 min talk)

| Step | Time | Action | What to say |
| :--- | :--- | :--- | :--- |
| 1 | 0:00 | Open `ui/index.html`, load S1 | "Normal day: adaptive is already a little better, critical RTP −12.5 %." |
| 2 | 0:40 | Load S3 and start duel mode | "Ambulances go to the nearest clinic, it is full, so they wait. The adaptive twin sends them to H1." |
| 3 | 1:40 | Point to the RTP and survival counters | "Critical RTP −69.5 %, survival +23.8 %." |
| 4 | 2:20 | Load S4 and click a bridge to collapse it | "Naive hits the closed link, adaptive reroutes on the same tick: 4 blocked hits to 0." |
| 5 | 3:20 | Show the scorecard (Section 1) | "Adaptive shortens critical RTP in all four scenarios and never hits a closed link." |

## 4. Fallback If the Live UI Fails

1. Show Section 1 of this file.
2. Show the worked example in `docs/bab_ezzouar_empirical_parameters.md` §2 (RTP 27.5 min to 7.5 min, survival 42.6 % to 89.1 %). It is a worked example at t = 0, not simulation output.
3. Run the one-line command in Section 2 in a terminal.
