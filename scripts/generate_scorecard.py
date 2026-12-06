#!/usr/bin/env python3
"""QG-3.5 helper: re-run the 4 scenarios (seed 42, twice) and print the scorecard as Markdown.

Usage (from the project root):  python scripts/generate_scorecard.py [--latex absolute_kpis.tex]
--latex also writes a LaTeX table of absolute KPIs for the report (Section 8).
Paste the output into docs/live_demo_runbook.md whenever the engine changes.
Writes to a temp file, never to data/sim_data.json.
"""
import argparse
import json
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from src.sim_engine import run_engine  # noqa: E402

SHORT = {"SCENARIO_1": "S1 Uncongested", "SCENARIO_2": "S2 Bridge collapse",
         "SCENARIO_3": "S3 ER surge", "SCENARIO_4": "S4 Compound"}


def latex_table(data):
    rows = []
    for name, pol, k in data:
        rows.append(f"{name} & {pol} & {k['mean_rta_min']:.2f} & {k['mean_critical_rtp_min']:.2f} & {k['total_er_overflow_events']} & "
                    f"{k['total_er_ramping_wait_min']:.1f} & {k['total_blocked_link_hits']} & {k['mean_survival_prob']*100:.1f} \\\\")
    head = ("\\begin{table}[H]\\centering\\small\n\\begin{tabular}{@{}llcccccc@{}}\n"
            "\\rowcolor{IRteal}\\hc{Scenario} & \\hc{Policy} & \\hc{RTA (min)} & \\hc{Crit. RTP (min)} & \\hc{ED overflows} & "
            "\\hc{Ramping (min)} & \\hc{Blocked hits} & \\hc{Survival (\\%)}\\\\\n")
    tail = ("\\end{tabular}\n\\caption{Absolute KPIs per policy (seed 42, completed incidents only; survival is the model estimate).}\n"
            "\\end{table}\n")
    return head + "\n".join(rows) + "\n" + tail


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--latex', help='write a LaTeX table of absolute KPIs to this path')
    args = ap.parse_args()
    data = []
    scenarios = json.loads((ROOT / "data" / "scenarios.json").read_text(encoding="utf-8"))
    tmp = str(Path(tempfile.gettempdir()) / "scorecard_run.json")
    rows, hashes = [], []
    for sid in scenarios:
        a = run_engine(scenario_id=sid, seed=42, output_path=tmp)["trace"]
        b = run_engine(scenario_id=sid, seed=42, output_path=tmp)["trace"]
        name = SHORT.get(sid[:10], sid)
        for pol in ("naive", "adaptive"):
            k = a[f"{pol}_kpis"]
            data.append((name, pol.capitalize(), k))
            rows.append(f"| {name} | {pol.capitalize()} | {k['mean_rta_min']:.2f} | {k['mean_critical_rtp_min']:.2f} | "
                        f"{k['total_er_overflow_events']} | {k['total_er_ramping_wait_min']:.1f} | "
                        f"{k['total_blocked_link_hits']} | {k['mean_survival_prob']*100:.1f} % |")
        hashes.append(f"| {name} | `{a['trace_sha256'][:16]}…` | {'yes' if a['trace_sha256'] == b['trace_sha256'] else 'NO'} |")
    print("| Scenario | Policy | mean_rta_min | mean_critical_rtp_min | total_er_overflow_events | "
          "total_er_ramping_wait_min | total_blocked_link_hits | mean_survival_prob |")
    print("| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: |")
    print("\n".join(rows))
    print("\n| Scenario | Trace SHA-256 (first 16 hex) | Same hash on 2 runs |\n| :--- | :--- | :---: |")
    print("\n".join(hashes))
    if args.latex:
        Path(args.latex).write_text(latex_table(data), encoding="utf-8")
        print(f"\nWrote {args.latex}")


if __name__ == "__main__":
    main()
