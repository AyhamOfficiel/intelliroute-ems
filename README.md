# IntelliRoute EMS

Network & Routing project (ORSC USTHB, Coding Track): ambulance dispatch in Eastern Algiers,
benchmarking a **baseline** policy (nearest ambulance, nearest hospital, static path) against an
**adaptive OR** policy (joint RTP assignment, shadow beds, online rerouting).

Start with [`PRD.md`](PRD.md) (the problem), [`ARCHITECTURE.md`](ARCHITECTURE.md) (the math and
contracts) and [`PROJECT_GUIDE_NON_TECHNICAL.md`](PROJECT_GUIDE_NON_TECHNICAL.md) (plain language).
Who owns what: [`TEAM_DELEGATION_AND_CHECKLISTS.md`](TEAM_DELEGATION_AND_CHECKLISTS.md).
Agent and write-scope rules: [`AGENTS.md`](AGENTS.md).

```bash
pip install -r requirements.txt
python scripts/verify_goldfish_gate.py   # run before every commit or merge
```
