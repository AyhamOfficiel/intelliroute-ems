# AI Agent Operating Rules (`AGENTS.md`)

**Repository:** `intelliroute-ems`  
**Methodologies:** [`google/elephant-goldfish-model`](https://github.com/google/elephant-goldfish-model) · [`DietrichGebert/ponytail`](https://github.com/dietrichgebert/ponytail) · [`mattpocock/skills`](https://github.com/mattpocock/skills)

## 1. Core Engineering Rules

1. **Elephant Builder vs. Stateless Goldfish Verifier ([`google/elephant-goldfish-model`](https://github.com/google/elephant-goldfish-model/blob/main/docs/designs/architecture.md)):**
   * **Elephant Mode (Implementation):** Operates strictly within the active track's **Allowed Write Scope**. Never modifies `contracts/schema.py` or weakens a test assertion to pass a build.
   * **Goldfish Mode (Stateless Verification):** Runs in a fresh context window (or via `python scripts/verify_goldfish_gate.py`) inspecting **only** `git diff`, `contracts/schema.py`, and `VARIABLES_AND_MAP_SPEC.md` with zero memory of the implementation chat.
2. **Minimalist Implementation ([`DietrichGebert/ponytail`](https://github.com/DietrichGebert/ponytail/blob/main/skills/ponytail/SKILL.md)):**
   * Solve the whole problem with the least new code.
   * **Dependency Hierarchy:** (1) Repo modules (`src/graph_core.py`, `contracts/schema.py`) $\rightarrow$ (2) Python stdlib (`heapq`, `math`, `copy`, `json`, `statistics`, `typing`) $\rightarrow$ (3) Pre-approved `requirements.txt` (`scipy.optimize.linear_sum_assignment`, `numpy`, `pytest`, `hypothesis`).
   * **No Unrequested Abstractions:** Never create wrapper classes, factory patterns, or extra config layers. Mark intentional simplifications with `# shortcut: <limit>, <when to upgrade>`.
   * **No Placeholders:** Never output `TODO`, `pass`, `...`, or truncated functions.
3. **Deep Modules at Clean Seams & TDD ([`mattpocock/skills`](https://github.com/mattpocock/skills/blob/main/docs/engineering/codebase-design.md)):**
   * Encapsulate BPR link delay, shadow-bed reservation, Jonker-Volgenant bipartite assignment, and dynamic $A^*$ rerouting behind pure functions crossing `contracts/schema.py`.
   * Execute **Red $\rightarrow$ Green $\rightarrow$ Verify** loops across the public seam (`select_naive_dispatches`, `select_adaptive_dispatches`, `compute_run_kpis`).
   * Clear context (`/clear`) after each completed ticket.

## 2. File Write-Lock Matrix

| Track | Exclusive Writable Files | Constraints |
| :--- | :--- | :--- |
| **Track 1 (Core OR & Simulation Engine)** | `contracts/schema.py`, `data/city_map.json`, `src/graph_core.py`, `src/sim_engine.py`, `src/routers/adaptive_router.py`, `scripts/*`, `tests/test_routers.py`, `tests/test_map_integrity.py`, `ui/*` | Maintain backward compatibility of `SeamSnapshot` and `DispatchAction` in `contracts/schema.py`. |
| **Track 2 (Baseline Router & KPI Telemetry)** | `src/routers/naive_router.py`, `src/telemetry/kpi_aggregator.py`, `tests/test_naive_router.py` | **Stdlib imports only** (`heapq`, `math`, `copy`, `typing`, `statistics`; no `scipy`, `numpy`, `networkx`, `osmnx`, or `pandas`). Do not mutate `snapshot` in place. Do not edit files outside these 3 paths. |
| **Track 3 (Scenario Modeling, Empirical Data & QA)** | `data/scenarios.json`, `data/theme_palette.json`, `docs/bab_ezzouar_empirical_parameters.md`, `docs/qa_acceptance_matrix.md`, `docs/live_demo_runbook.md` | Validate all JSON edits via `python scripts/validate_json_configs.py`. |

## 3. Stateless Goldfish Gate (`scripts/verify_goldfish_gate.py`)

Run `python scripts/verify_goldfish_gate.py` before every commit or merge:

```python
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
    res = subprocess.run([sys.executable, "-m", "pytest", "-q"], cwd=ROOT)
    if res.returncode != 0:
        print("[GOLDFISH FAIL] OR invariant or unit test failed.")
        return res.returncode

    print("[GOLDFISH GATE: 100% PASS]")
    return 0


if __name__ == "__main__":
    sys.exit(main())
```
