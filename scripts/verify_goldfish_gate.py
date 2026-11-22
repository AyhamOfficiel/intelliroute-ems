#!/usr/bin/env python3
"""Stateless Goldfish Gate: AST stdlib check, JSON validation, and pytest invariant suite."""
import ast
import json
import pathlib
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
ALLOWED_TRACK2_STDLIB = {"heapq", "math", "copy", "typing", "collections", "dataclasses", "statistics"}


def audit_track2_ast(rel_path: str) -> None:
    fpath = ROOT / rel_path
    if not fpath.exists():
        raise AssertionError(f"[GOLDFISH FAIL] Missing required file: {rel_path}")
    tree = ast.parse(fpath.read_text(encoding="utf-8"), filename=rel_path)
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                pkg = alias.name.split(".")[0]
                assert pkg in ALLOWED_TRACK2_STDLIB, f"[GOLDFISH FAIL] Disallowed import '{alias.name}' in {rel_path}"
        elif isinstance(node, ast.ImportFrom) and node.module:
            pkg = node.module.split(".")[0]
            assert pkg in ALLOWED_TRACK2_STDLIB, f"[GOLDFISH FAIL] Disallowed import '{node.module}' in {rel_path}"


def audit_json_contracts() -> None:
    for rel in ("data/city_map.json", "data/scenarios.json", "data/theme_palette.json"):
        p = ROOT / rel
        if p.exists():
            data = json.loads(p.read_text(encoding="utf-8"))
            assert isinstance(data, dict) and len(data) > 0, f"[GOLDFISH FAIL] Invalid JSON in {rel}"


def main() -> int:
    print("[1/3] Auditing Track 2 AST Stdlib Constraint...")
    for f in ("src/routers/naive_router.py", "src/telemetry/kpi_aggregator.py"):
        if (ROOT / f).exists():
            audit_track2_ast(f)
            print(f"  PASS: {f}")

    print("[2/3] Auditing JSON Contracts...")
    audit_json_contracts()
    print("  PASS: JSON contracts valid")

    print("[3/3] Running Pytest & Hypothesis OR Invariant Suite...")
    res = subprocess.run([sys.executable, "-m", "pytest", "-q"], check=False, cwd=ROOT)
    if res.returncode != 0:
        print("[GOLDFISH FAIL] OR invariant or unit test failed.")
        return res.returncode

    print("[GOLDFISH GATE: 100% PASS]")
    return 0


if __name__ == "__main__":
    sys.exit(main())
