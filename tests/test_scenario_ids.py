"""run_engine must never silently run a different scenario than the one requested."""
import json
from pathlib import Path

import pytest

from src.sim_engine import run_engine

SCENARIOS = json.loads((Path(__file__).resolve().parent.parent / "data" / "scenarios.json").read_text(encoding="utf-8"))


def test_unknown_scenario_id_is_rejected(tmp_path):
    with pytest.raises(ValueError, match="Unknown scenario_id"):
        run_engine(scenario_id="SCENARIO_3_TECH_QUAD_SURGE_ER_SATURATION", output_path=str(tmp_path / "x.json"))


def test_each_scenario_runs_its_own_incidents(tmp_path):
    for sid, scenario in SCENARIOS.items():
        trace = run_engine(scenario_id=sid, output_path=str(tmp_path / "x.json"))["trace"]
        assert trace["scenario_id"] == sid
        assert len(trace["completed_incidents"]) == len(scenario["incidents"]), sid


def test_default_scenario_is_a_real_scenario(tmp_path):
    trace = run_engine(output_path=str(tmp_path / "x.json"))["trace"]
    assert trace["scenario_id"] in SCENARIOS
