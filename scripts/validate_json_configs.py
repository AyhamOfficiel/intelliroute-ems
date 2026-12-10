#!/usr/bin/env python3

"""Validate data/*.json (QG-3.3 / QG-3.4). Standard library only.

Usage:  python scripts/validate_json_configs.py
Exit code 0 = all checks passed, 1 = at least one check failed.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
HEX_COLOR = re.compile(r"^#[0-9A-Fa-f]{6}$")
errors = []


def fail(msg):
    errors.append(msg)
    print(f"  FAIL: {msg}")


def load(name):
    """Load a JSON file; a syntax error (e.g. trailing comma) is reported with its line."""
    path = DATA / name
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        fail(f"{name}: file not found")
    except json.JSONDecodeError as e:
        fail(f"{name}: JSON syntax error at line {e.lineno}, column {e.colno}: {e.msg}")
    return None


def scenario(scenarios, number):
    for key, cfg in scenarios.items():
        if key.startswith(f"SCENARIO_{number}_"):
            return key, cfg
    fail(f"no scenario whose id starts with SCENARIO_{number}_")
    return None, None


def check_integrity(scenarios, city):
    nodes = set(city["nodes"])
    edge_ids = {e["edge_id"] for e in city["edges"]}
    if len(scenarios) != 4:
        fail(f"expected 4 scenarios, found {len(scenarios)}")
    for key, cfg in scenarios.items():
        ids = [i["id"] for i in cfg["incidents"]]
        if len(ids) != len(set(ids)):
            fail(f"{key}: duplicate incident id")
        for i in cfg["incidents"]:
            if i["node_id"] not in nodes:
                fail(f"{key} {i['id']}: unknown node {i['node_id']}")
            if i["severity"] not in (1, 2, 3):
                fail(f"{key} {i['id']}: severity {i['severity']} not in 1..3")
            if not (isinstance(i["spawn_tick"], int) and 0 <= i["spawn_tick"] <= 199):
                fail(f"{key} {i['id']}: spawn_tick {i['spawn_tick']} not in 0..199")
        for c in cfg["collapses"]:
            for field in ("edge_id", "reverse"):
                if c[field] not in edge_ids:
                    fail(f"{key}: collapse uses unknown edge {c[field]}")
            if not (0 <= c["start_tick"] < c["end_tick"] <= cfg["max_ticks"]):
                fail(f"{key}: collapse {c['edge_id']} has bad start/end ticks")


def check_qg33(scenarios):
    """The four benchmark scenarios exactly as written in QG-3.3."""
    _, s1 = scenario(scenarios, 1)
    if s1:
        if len(s1["incidents"]) != 12:
            fail(f"scenario 1 must have 12 incidents, has {len(s1['incidents'])}")
        if s1["collapses"]:
            fail("scenario 1 must have 0 link collapses")
        if s1.get("background_v_over_c") != 0.40:
            fail("scenario 1 must have background_v_over_c = 0.40")
    _, s2 = scenario(scenarios, 2)
    if s2:
        starts = sorted(c["start_tick"] for c in s2["collapses"])
        if starts != [30, 55]:
            fail(f"scenario 2 collapses must start at ticks [30, 55], found {starts}")
    _, s3 = scenario(scenarios, 3)
    if s3:
        ticks = [i["spawn_tick"] for i in s3["incidents"]]
        if len(ticks) != 8:
            fail(f"scenario 3 must have 8 incidents, has {len(ticks)}")
        if ticks and not (20 <= min(ticks) and max(ticks) <= 65):
            fail("scenario 3 incidents must spawn between tick 20 and 65")
        if s3["collapses"]:
            fail("scenario 3 must keep all links open (0 collapses)")
    _, s4 = scenario(scenarios, 4)
    if s4:
        if len(s4["incidents"]) != 18:
            fail(f"scenario 4 must have 18 incidents, has {len(s4['incidents'])}")
        if len(s4["collapses"]) < 2:
            fail("scenario 4 needs a dual bridge collapse (2 collapses)")


def check_palette(palette):
    for name, color in palette.items():
        if not (isinstance(color, str) and HEX_COLOR.match(color)):
            fail(f"theme_palette.json: {name} = {color!r} is not #RRGGBB")


def main():
    print("[1/4] JSON syntax")
    city = load("city_map.json")
    scenarios = load("scenarios.json")
    palette = load("theme_palette.json")
    if errors:
        return finish()
    print("  PASS")
    print("[2/4] Referential integrity (nodes, edges, severity, spawn_tick)")
    check_integrity(scenarios, city)
    print("[3/4] QG-3.3 scenario definitions")
    check_qg33(scenarios)
    print("[4/4] Palette hex codes")
    check_palette(palette)
    return finish()


def finish():
    if errors:
        print(f"\n{len(errors)} problem(s) found.")
        return 1
    print("\nAll checks passed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
