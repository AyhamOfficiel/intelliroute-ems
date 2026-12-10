"""Tests for scripts/validate_json_configs.py (QG-3.3)."""

from __future__ import annotations

import pathlib
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SCRIPT = ROOT / "scripts" / "validate_json_configs.py"


def test_validate_json_configs_passes_on_repo_data() -> None:
    """Running the upstream JSON config validator against repo data/ exits 0."""
    res = subprocess.run(
        [sys.executable, str(SCRIPT)],
        cwd=ROOT,
        check=False,
        capture_output=True,
        text=True,
    )
    assert res.returncode == 0, f"stderr: {res.stderr}\nstdout: {res.stdout}"
    assert "All checks passed." in res.stdout
