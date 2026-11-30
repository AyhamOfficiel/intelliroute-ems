"""QG-3.4: scenarios.json and theme_palette.json only use things that exist and are in range."""
import json
import re
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
HEX_COLOR = re.compile(r"^#[0-9A-Fa-f]{6}$")


def load(name):
    return json.loads((DATA_DIR / name).read_text(encoding="utf-8"))


def all_incidents():
    for scenario, config in load("scenarios.json").items():
        for incident in config["incidents"]:
            yield scenario, incident


def test_four_scenarios_are_defined():
    assert len(load("scenarios.json")) == 4


def test_incident_ids_are_unique_within_each_scenario():
    for scenario, config in load("scenarios.json").items():
        ids = [incident["id"] for incident in config["incidents"]]
        assert len(ids) == len(set(ids)), f"{scenario} repeats an incident id"


def test_every_incident_node_exists_in_city_map():
    nodes = set(load("city_map.json")["nodes"])
    for scenario, incident in all_incidents():
        assert incident["node_id"] in nodes, f"{scenario} {incident['id']} uses unknown node {incident['node_id']}"


def test_every_collapse_edge_exists_in_city_map():
    edge_ids = {edge["edge_id"] for edge in load("city_map.json")["edges"]}
    for scenario, config in load("scenarios.json").items():
        for collapse in config["collapses"]:
            for key in ("edge_id", "reverse"):
                assert collapse[key] in edge_ids, f"{scenario} collapses unknown edge {collapse[key]}"


def test_severity_is_1_2_or_3():
    for scenario, incident in all_incidents():
        assert incident["severity"] in (1, 2, 3), f"{scenario} {incident['id']} has severity {incident['severity']}"


def test_spawn_tick_is_between_0_and_199():
    for scenario, incident in all_incidents():
        tick = incident["spawn_tick"]
        assert isinstance(tick, int) and 0 <= tick <= 199, f"{scenario} {incident['id']} has spawn_tick {tick}"


def test_every_palette_color_is_a_six_digit_hex_code():
    for name, color in load("theme_palette.json").items():
        assert isinstance(color, str) and HEX_COLOR.match(color), f"palette color {name} = {color!r} is not #RRGGBB"
