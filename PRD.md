# PRD: IntelliRoute EMS — Network & Routing Optimization Under ED Crowding and Link Disruptions

**Organization:** [ORSC USTHB](https://www.usthb.dz/) ("Network and Routing Problems" — Coding Track)  
**Target Defense:** December 2026  
**Methodologies:** [`google/elephant-goldfish-model`](https://github.com/google/elephant-goldfish-model) · [`DietrichGebert/ponytail`](https://github.com/dietrichgebert/ponytail) · [`mattpocock/skills`](https://github.com/mattpocock/skills)

## 1. Operations Research Problem: RTA vs. RTP

Standard Emergency Medical Services (EMS) dispatchers minimize **Response Time to Arrival at Scene ($\text{RTA}$)** and route patients to the nearest Emergency Department (ED) over static free-flow shortest paths. Empirical EMS datasets ([ResearchGate ED Overcrowding & Ambulance Dispatch Study](https://www.researchgate.net/publication/366025537_Ambulance_dispatching_and_relocation_problem_considering_overcrowding_of_emergency_departments); [Victorian EMS Multi-Year Ramping Analysis](https://arxiv.org/html/2610.00818v1)) demonstrate two failure modes under this baseline:

1. **ED Over-Triage & Offload Queueing ("Ambulance Ramping"):** Clinical outcomes depend on **Response Time to Patient Treatment in an ED Bed ($\text{RTP}$)**:
   $$\text{RTP}_i = T_{\text{wait\_dispatch},i} + T_{\text{drive\_scene},i} + \tau_{\text{stab}}(s_i) + T_{\text{drive\_hospital},i} + W_{q,h(i)}(t)$$
   Routing every incident to the closest clinic ($c_h \in [2, 3]$ bays) creates offload queues ($W_{q,h} > 25\text{ min}$), whereas routing $4\text{ min}$ further to a trauma center with open capacity reduces $\text{RTP}$ by **31%–91%** ([Acuna et al. ED Allocation Model](https://www.researchgate.net/publication/336205947_Ambulance_allocation_optimization_model_for_the_overcrowding_problem_in_US_emergency_departments_A_case_study_in_Florida); [Utrecht RTP Optimization Study](https://www.researchgate.net/publication/366025537_Ambulance_dispatching_and_relocation_problem_considering_overcrowding_of_emergency_departments)).
2. **Mid-Trip Link Failures:** Static shortest-path trees computed at $t = t_{\text{dispatch}}$ fail when a link $(u,v) \in E$ collapses or congests mid-trip ([MDPI Receding-Horizon Route Adaptation](https://www.mdpi.com/2032-6653/17/9/457); [Road Network Vulnerability Study](https://www.researchgate.net/publication/251378445_The_vulnerability_of_road_networks_under_area-covering_disruptions)). Static routing hits the blocked link before reversing; online receding-horizon routing re-optimizes the path and destination hospital at the disruption tick.

**Objective:** Benchmark the **Baseline Policy ($\text{RTA}$-only + Nearest ED + Static Path)** against the **Adaptive OR Policy (Joint $\text{RTP}$ Bipartite Assignment + Shadow Bed Reservation + Online Dynamic $A^*$ Re-Optimization)** over a directed [OpenStreetMap](https://www.openstreetmap.org/) graph $G = (V, E)$.

## 2. Locked Technical Stack

| Subsystem | Rejected Options & Failure Evidence | Selected Option & Benchmark |
| :--- | :--- | :--- |
| **OR Dispatch Solver** | `scipy.optimize.milp` (`HiGHS`: `49.81 ms` at `20×20`, `1,568.3 ms` at `50×50`); `PuLP`/`CBC` subprocess overhead; `ortools` (`45 MB` C++ protobuf conflicts, [COOPA OR Study](https://arxiv.org/pdf/2606.27611)). Bipartite assignment is **Totally Unimodular (TU)** ([DCM-Agent OR Study](https://arxiv.org/html/2604.20183v1)). | **Jonker-Volgenant (`LAPJV`)** via [`scipy.optimize.linear_sum_assignment`](https://docs.scipy.org/doc/scipy/reference/generated/scipy.optimize.linear_sum_assignment.html) (`0.0015 ms` at `10×10`, `0.0353 ms` at `50×50`) over the joint $(a, i, h^*)$ $\text{RTP}$ cost matrix. |
| **Shortest-Path Engine** | `NetworkX` (`2.232 ms` nested-dict overhead in [JOIV 2025 Benchmark](https://joiv.org/index.php/joiv/article/viewFile/2493/1737)); `OSRM` (`100–500+ ms` `osrm-contract` rebuild on link failure, [OSRM Issue #5835](https://github.com/Project-OSRM/osrm-backend/issues/5835)). | **Adjacency-List Binary-Heap Dijkstra/$A^*$ (`heapq`)** (`0.126 ms` on `300` nodes, `1.050 ms` on `2,500` nodes, $\mathcal{O}(1)$ edge updates). |
| **Graph Ingestion Seam** | Runtime `osmnx` / `GDAL` / `fiona` imports ([Windows GDAL build errors](https://stackoverflow.com/questions/59054318/error-when-installing-osmnx-a-gdal-api-version-must-be-specified-problem)); live [Overpass API](https://wiki.openstreetmap.org/wiki/Overpass_API) calls (`HTTP 429/504`). | **Static `data/city_map.json` Seam**: Pre-compiled via [OSMnx (`osmnx.graph_from_bbox`)](https://osmnx.readthedocs.io/en/stable/user-reference.html) ([Boeing 2016](https://geoffboeing.com/2016/11/osmnx-python-street-networks/)) for 100% offline execution. |
| **Verification** | Example-only unit tests. | **`pytest` + [`Hypothesis`](https://hypothesis.readthedocs.io/) Property-Based Testing** ([Property-Based Testing Skill](https://github.com/nyxandro/property-testing-skill)) + `scripts/verify_goldfish_gate.py`. |

## 3. Ubiquitous Language (`GLOSSARY.md` — [`mattpocock/skills`](https://github.com/mattpocock/skills))

| Term | Exact Definition | Disallowed Synonyms |
| :--- | :--- | :--- |
| **`Tick` ($t \in \{0..T_{\max}-1\}$)** | Discrete simulation step $\Delta t = 30.0\text{ s}$ (`200` ticks $= 100\text{ min}$). | `step`, `frame`, `turn`, `epoch` |
| **`Incident` ($i \in \mathcal{I}$)** | Emergency demand at `node_id` $v_i \in V$, `spawn_tick`, and `severity` $s_i \in \{1, 2, 3\}$. | `call`, `request`, `job`, `task` |
| **`Ambulance` ($a \in \mathcal{A}$)** | Response unit in state `IDLE`, `TO_SCENE`, `ON_SCENE_TRIAGE`, `TO_HOSP`, `HANDOVER_AT_ER`, or `RETURNING`. | `vehicle`, `car`, `agent`, `unit` |
| **`Hospital` ($h \in \mathcal{H}$)** | ED node $v_h \in V$ with finite trauma bays `total_bays` ($c_h$) and turnover rate $\mu_h$. | `clinic`, `sink`, `target`, `center` |
| **`RTA` ($\text{RTA}_i$)** | Response Time to Arrival at Scene: $t_{\text{arrive\_scene},i} - t_{\text{spawn},i}$. | `pickup_delay`, `first_leg` |
| **`RTP` ($\text{RTP}_i$)** | Response Time to Patient Treatment in an ED Bed: $t_{\text{ER\_bed},i} - t_{\text{spawn},i}$. | `total_delay`, `end_to_end_time` |
| **`PhysicalOccupied` ($n_{\text{phys},h}$)** | Patients occupying a bay or queued in the offload corridor at Hospital $h$. | `used_beds`, `headcount` |
| **`ShadowReserved` ($n_{\text{shadow},h}$)** | Ambulances en route (`TO_SCENE`, `ON_SCENE_TRIAGE`, or `TO_HOSP`) assigned to Hospital $h$. | `incoming`, `pending_beds` |
| **`EffectiveOccupancy` ($N_{\text{eff},h}$)** | $N_{\text{eff},h}(t) = n_{\text{phys},h}(t) + n_{\text{shadow},h}(t)$. | `virtual_load`, `total_occupancy` |
| **`EdgeDisruption` ($\xi_e \in \{0,1,2\}$)** | Link state on $e=(u,v) \in E$: `0 = OPEN`, `1 = CONGESTED`, `2 = COLLAPSED`. | `cut`, `obstacle`, `roadblock` |
| **`SeamSnapshot`** | Deep-copied read-only state dictionary passed to `select_naive_dispatches` and `select_adaptive_dispatches`. | `world_state`, `context`, `env` |

## 4. Functional Requirements

| Req ID | Requirement | Verification Test |
| :--- | :--- | :--- |
| **FR-1** | **Graph Loader (`src/graph_core.py`)**: Load `data/city_map.json` ($G=(V,E)$, hospitals $\mathcal{H}$, stations $\mathcal{S}$) offline in `<10 ms` and verify strong connectivity. | `pytest tests/test_map_integrity.py` |
| **FR-2** | **Twin-World Simulator (`src/sim_engine.py`)**: Step `NaiveWorld` and `AdaptiveWorld` across $T_{\max} = 200$ ticks on identical `Incident` and `EdgeDisruption` schedules from `data/scenarios.json`, outputting `data/sim_trace.json`. | `pytest tests/test_routers.py::test_seed_determinism` |
| **FR-3** | **Baseline Router (`src/routers/naive_router.py` — Track 2)**: FIFO dispatcher minimizing free-flow $\text{RTA}$ + nearest hospital by $t_{0,e}$, ignoring `EffectiveOccupancy` and ignoring `EdgeDisruption` until reaching the tail node $u$ of a collapsed link $(u,v)$. | `pytest tests/test_naive_router.py` |
| **FR-4** | **Adaptive OR Router (`src/routers/adaptive_router.py` — Track 1)**: Minimize severity-weighted $\text{RTP}$ via [`scipy.optimize.linear_sum_assignment`](https://docs.scipy.org/doc/scipy/reference/generated/scipy.optimize.linear_sum_assignment.html), using [BPR link delay](https://www.aequilibrae.com/latest/python/traffic_assignment/volume_delay_functions.html), `EffectiveOccupancy`, bay clearance wait $W_{q,h}^{\text{det}}(t)$, and hysteresis ($\delta_{\text{hyst}} = 90\text{ s}$). | `pytest tests/test_routers.py` |
| **FR-5** | **Online Mid-Trip Re-Optimization**: Recompute shortest paths and destination hospitals $h^*$ at Tick $t$ for all en-route ambulances whenever a downstream link transitions to $\xi_e(t) \in \{1, 2\}$ or hospital wait time spikes above hysteresis. | `pytest tests/test_routers.py::test_zero_collapsed_edge_traversal` |
| **FR-6** | **Trace Export (`data/sim_trace.json`)**: Export validated tick states and KPI summaries via a renderer-agnostic JSON schema. | `contracts/schema.py::validate_sim_trace` |

## 5. Quantitative Evaluation Metrics (`src/telemetry/kpi_aggregator.py`)

| Metric Key | Mathematical Definition | Target Adaptive vs. Baseline Delta |
| :--- | :--- | :--- |
| **`mean_critical_rtp_min`** | $\frac{1}{|\mathcal{I}_3|}\sum_{i \in \mathcal{I}_3} \text{RTP}_i / 60$ for `severity == 3` | **$\ge 35\%$ reduction** |
| **`mean_rta_min`** | $\frac{1}{|\mathcal{I}|}\sum_{i \in \mathcal{I}} \text{RTA}_i / 60$ | **$\ge 15\%$ reduction** under link disruptions |
| **`total_er_overflow_events`** | $\sum_{i \in \mathcal{I}} \mathbb{I}\left(n_{\text{phys},h(i)}(t_{\text{arrive\_ER},i}) \ge c_{h(i)}\right)$ | **$0$ overflows** when $\exists h' : N_{\text{eff},h'} < c_{h'}$ |
| **`total_er_ramping_wait_min`** | $\sum_{i \in \mathcal{I}} W_{q,h(i)}(i) / 60$ ([Ambulance Hours Lost](https://arxiv.org/html/2610.00818v1)) | **$\ge 75\%$ reduction** |
| **`total_blocked_link_hits`** | Count of arrivals at the tail node $u$ of a collapsed link $\xi_e = 2$ forcing a U-turn | **$0$ hits** on pre-disrupted links |
| **`mean_survival_prob`** | $\frac{1}{|\mathcal{I}|}\sum_{i \in \mathcal{I}} \left[1 + \exp\left(\kappa_{s_i}(\text{RTP}_i/60 - T_{50,s_i})\right)\right]^{-1}$ ([PMC Survival Model](https://www.google.com/search?q=https%3A%2F%2Fpmc.ncbi.nlm.nih.gov%2Farticles%2FPMC12022337%2F)) | **$+12\%$ to $+24\%$ increase** |

## 6. Four-Week Execution Schedule

* **Week 1 (Nov 16 – Nov 22):** Lock `GLOSSARY.md`, `contracts/schema.py`, and `data/city_map.json` (Track 1); initialize test suite for `naive_router.py` (Track 2); compile hospital capacity and corridor parameters in `docs/bab_ezzouar_empirical_parameters.md` (Track 3).
* **Week 2 (Nov 23 – Nov 29):** Implement `src/graph_core.py`, `src/routers/adaptive_router.py`, and `src/sim_engine.py` (Track 1); implement `src/routers/naive_router.py` and `src/telemetry/kpi_aggregator.py` (Track 2); author 4 scenarios in `data/scenarios.json` (Track 3).
* **Week 3 (Nov 30 – Dec 06):** Build map visualizer consuming `data/city_map.json` and `data/sim_trace.json` (Track 1); verify KPI scorecard outputs across all 4 scenarios (Track 2); run `docs/qa_acceptance_matrix.md` and configure `data/theme_palette.json` (Track 3).
* **Week 4 (Dec 07 – Dec 13):** Execute `python scripts/verify_goldfish_gate.py`, package offline bundle, and complete 3 defense rehearsals.
