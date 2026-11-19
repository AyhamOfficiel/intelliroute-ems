# System Architecture & Operations Research Formulation (`ARCHITECTURE.md`)

**Project:** IntelliRoute EMS — [ORSC USTHB](https://www.usthb.dz/) ("Network and Routing Problems" — Coding Track)  
**Architecture:** Decoupled **Operations Research & Graph Engine** (`src/` + `contracts/`) and **Visualization Layer** (`ui/`), connected through JSON contracts (`data/city_map.json`, `data/scenarios.json`, `data/sim_trace.json`).

## 1. Repository Structure & Track Ownership

Enforced per [`mattpocock/skills` (`codebase-design`)](https://github.com/mattpocock/skills/blob/main/docs/engineering/codebase-design.md), [`google/elephant-goldfish-model`](https://github.com/google/elephant-goldfish-model/blob/main/docs/designs/architecture.md), and [`DietrichGebert/ponytail`](https://github.com/DietrichGebert/ponytail/blob/main/skills/ponytail/SKILL.md):

```
intelliroute-ems/
├── AGENTS.md                              # Agent rules (EGM + Ponytail + Matt Pocock)
├── PRD.md                                 # Problem statement, KPIs & schedule
├── ARCHITECTURE.md                        # System architecture, OR math & JSON contracts
├── VARIABLES_AND_MAP_SPEC.md              # OpenStreetMap spec & simulation variables
├── TEAM_DELEGATION_AND_CHECKLISTS.md      # 3-track work split & verification checkmarks
├── PROJECT_GUIDE_NON_TECHNICAL.md         # Plain-language system & algorithm guide
├── requirements.txt                       # Runtime: scipy>=1.14, numpy>=2.0, pytest>=8.0, hypothesis>=6.100
├── contracts/
│   └── schema.py                          # [Track 1 — FROZEN] SeamSnapshot, DispatchAction & SimTrace validators
├── data/
│   ├── city_map.json                      # [Track 1] Directed graph G=(V,E), hospitals H, stations S
│   ├── scenarios.json                     # [Track 3] 4 incident & link-disruption scenarios
│   ├── theme_palette.json                 # [Track 3] Color & visual token config
│   └── sim_trace.json                     # [Generated] 200-tick twin-world output trace
├── src/
│   ├── graph_core.py                      # [Track 1] Binary-heap Dijkstra/A* + BPR link delay engine
│   ├── sim_engine.py                      # [Track 1] Twin-world discrete-event simulator
│   ├── routers/
│   │   ├── adaptive_router.py             # [Track 1] Joint RTP Jonker-Volgenant + shadow beds + rerouter
│   │   └── naive_router.py                # [Track 2] Pure-stdlib FIFO RTA-only baseline router
│   └── telemetry/
│       └── kpi_aggregator.py              # [Track 2] Pure-stdlib RTA/RTP/Ramping/Survival KPI calculator
├── scripts/
│   ├── map_builder.py                     # [Track 1] Ahead-of-time OSMnx -> data/city_map.json compiler
│   ├── validate_json_configs.py           # [Track 3 / Track 1] CLI validator for data/*.json
│   └── verify_goldfish_gate.py            # [Track 1] Stateless AST purity, file boundary & invariant gate
└── tests/
    ├── test_map_integrity.py              # [Track 1] Graph strong connectivity & hospital reachability
    ├── test_naive_router.py               # [Track 2] 6 seam unit tests for naive_router & kpi_aggregator
    ├── test_routers.py                    # [Track 1] 5 OR invariants + 500 Hypothesis property-based runs
    └── test_scenarios_schema.py           # [Track 3 / Track 1] Validates scenarios.json & theme_palette.json
```

## 2. Operations Research Mathematical Formulation

### 2.1 Directed Road Network & Dynamic Link Traversal Cost ($G = (V, E)$)
Let $G = (V, E)$ be a strongly connected directed graph where $V$ is the set of intersections and $E \subseteq V \times V$ is the set of directed road links ([Boeing 2016 OSMnx Street Networks](https://geoffboeing.com/2016/11/osmnx-python-street-networks/)). Each link $e = (u, v) \in E$ has length $L_e$ (m), free-flow speed $v_{0,e}$ (km/h), free-flow time $t_{0,e} = \frac{3.6 L_e}{v_{0,e}}$ (s), capacity $C_e$ (veh/hr), traffic flow $q_e(t)$ (veh/hr), and disruption state $\xi_e(t) \in \{0=\text{OPEN}, 1=\text{CONGESTED}, 2=\text{COLLAPSED}\}$.

Using the **Bureau of Public Roads (BPR) Volume-Delay Function** ([AequilibraE BPR VDF](https://www.aequilibrae.com/latest/python/traffic_assignment/volume_delay_functions.html); [TUM Modified BPR Study](https://mediatum.ub.tum.de/doc/1714671/document.pdf)), dynamic link traversal time $w_e(t)$ at Tick $t$ is:

$$w_e(t) = \begin{cases} M_{\text{block}} = 10^6\text{ s} & \text{if } \xi_e(t) = 2 \text{ (Link Collapse)} \\[6pt] \frac{t_{0,e}}{\gamma_{\text{siren}}(r_e(t))} \cdot \left[1 + \alpha_e \left(\frac{q_e(t)}{C_e}\right)^{\beta_e}\right] & \text{if } \xi_e(t) \in \{0, 1\} \end{cases}$$

where $r_e(t) = q_e(t)/C_e$, $\alpha_e = 0.15$ ($\alpha_e = 0.25$ on signalized arterials), $\beta_e = 4.0$, and $\gamma_{\text{siren}}(r_e) = 1.0 + 0.35\exp(-0.8 r_e^2)$.

### 2.2 Multi-Hospital ED Queueing & Shadow Bed Reservation ($\mathcal{H}$)
Each hospital $h \in \mathcal{H}$ at node $v_h \in V$ has $c_h \in \mathbb{Z}^+$ acute resuscitation bays and mean bay treatment time $\tau_{\text{treat},h} = \mu_h^{-1}$ ([Victorian EMS Ramping Analysis](https://arxiv.org/html/2610.00818v1); [Technion Erlang-R/C Queueing Paper](https://gality.net.technion.ac.il/files/2019/12/1.Erlang-R_msom.2013.0474.pdf)).

To prevent concurrent arrival race conditions at the same hospital, the Adaptive router tracks **Effective Occupancy**:

$$N_{\text{eff},h}(t) = n_{\text{phys},h}(t) + n_{\text{shadow},h}(t)$$

Given the sorted vector of remaining bay clearance times $\mathbf{r}_h(t) = [r_{h,1}(t) \le r_{h,2}(t) \le \dots \le r_{h, N_{\text{eff},h}(t)}(t)]$ (in seconds), the deterministic expected offload wait $W_{q,h}^{\text{det}}(t)$ for the next patient assigned to Hospital $h$ is:

$$W_{q,h}^{\text{det}}(t) = \begin{cases} 0 & \text{if } N_{\text{eff},h}(t) < c_h \\[6pt] r_{h,\, N_{\text{eff},h}(t) - c_h + 1}(t) + \left\lfloor \frac{N_{\text{eff},h}(t) - c_h}{c_h} \right\rfloor \tau_{\text{treat},h} & \text{if } N_{\text{eff},h}(t) \ge c_h \end{cases}$$

### 2.3 Joint Ambulance-to-Incident-to-Hospital Bipartite Assignment (`LAPJV`)
At Tick $t$, let $\mathcal{A}_{\text{avail}}(t)$ be the recruitable ambulances (`IDLE`, `RETURNING`, and `TO_SCENE` units outside the $\le 2$-edge pickup lock) and $\mathcal{I}_{\text{pending}}(t)$ be the waiting incidents.

For every triple $(a, i, h) \in \mathcal{A}_{\text{avail}}(t) \times \mathcal{I}_{\text{pending}}(t) \times \mathcal{H}$, the projected **$\text{RTP}$ Generalized Cost** $J(a, i, h; t)$ ([ResearchGate Joint Dispatch & ED Crowding Model](https://www.researchgate.net/publication/366025537_Ambulance_dispatching_and_relocation_problem_considering_overcrowding_of_emergency_departments)) is:

$$J(a, i, h; t) = d_G(v_a(t), v_i; t) + \tau_{\text{stab}}(s_i) + d_G(v_i, v_h; t) + W_{q,h}^{\text{det}}(t) + P_{\text{over}} \cdot \max\left(0,\, N_{\text{eff},h}(t) - c_h + 1\right) - \delta_{\text{hyst}} \cdot \mathbb{I}(\text{prev}_a = (i, h))$$

where:
* $d_G(u, v; t)$ is the dynamic $A^*$ shortest-path travel time under edge weights $w_e(t)$.
* $P_{\text{over}} = 10{,}000\text{ s}$ prevents ED over-triage whenever any hospital $h' \in \mathcal{H}$ has $N_{\text{eff},h'}(t) < c_{h'}$, and cancels across all candidates when $\forall h \in \mathcal{H}, N_{\text{eff},h}(t) \ge c_h$ so the solver selects the hospital minimizing $d_G(v_i, v_h; t) + W_{q,h}^{\text{det}}(t)$.
* $\delta_{\text{hyst}} = 90\text{ s}$ ($3\text{ ticks}$) prevents consecutive-tick oscillation.

With $h^*(a, i, t) = \arg\min_{h \in \mathcal{H}} J(a, i, h; t)$, quadratic triage weight $s_i^2 \in \{1, 4, 9\}$, and aging weight $\omega_{\text{age}} = 15\text{ s/tick}$, the bipartite cost matrix entry is:

$$C_{a,i}(t) = \frac{J\left(a, i, h^*(a, i, t); t\right)}{s_i^2} - \omega_{\text{age}} \cdot \left(t - t_{\text{spawn},i}\right)$$

Padding $\mathbf{C}(t)$ with dummy slack columns of finite penalty $M_{\text{slack}} = 50{,}000 \cdot s_i^2$ solves to global optimality in $\mathcal{O}(\min(|\mathcal{A}|,|\mathcal{I}|)^2\max(|\mathcal{A}|,|\mathcal{I}|))$ time via [`scipy.optimize.linear_sum_assignment`](https://docs.scipy.org/doc/scipy/reference/generated/scipy.optimize.linear_sum_assignment.html).

### 2.4 Online Mid-Trip Re-Optimization Rule
For each ambulance $a$ in state `TO_SCENE` or `TO_HOSP` with remaining path $\pi_a(t)$, re-optimization triggers at Tick $t$ if and only if ([MDPI Receding-Horizon Route Adaptation](https://www.mdpi.com/2032-6653/17/9/457)):
1. $\exists e \in \pi_a(t)$ with $\xi_e(t) = 2$ (link collapse ahead; zero cooldown), OR
2. $(t - t_{\text{last\_reroute},a} \ge \tau_{\text{cool}}) \land \left(J_{\text{curr}}(a; t) - \min_{h \in \mathcal{H}} J_{\text{new}}(a, h; t) > \delta_{\text{hyst}}\right)$.

### 2.5 Baseline Router Rule (`src/routers/naive_router.py`)
1. Orders `waiting_incidents` by FIFO `(spawn_tick, incident_id)`.
2. Computes static shortest paths using free-flow times $t_{0,e}$, ignoring $\xi_e(t) = 2$ until reaching the tail node $u$ of a blocked link $(u,v)$, then adding $(u,v)$ to `banned_edges` and recomputing from $u$.
3. Selects $h^{\text{naive}} = \arg\min_{h \in \mathcal{H}} d_{G,\text{free}}(v_i, v_h)$, ignoring $n_{\text{phys},h}$, $n_{\text{shadow},h}$, and $W_{q,h}^{\text{det}}(t)$.

## 3. Data Contracts (`contracts/schema.py`)

### 3.1 Graph Schema (`data/city_map.json`)

```json
{
  "metadata": {
    "slice_name": "Eastern Algiers Corridor (El Harrach - Bab Ezzouar - USTHB)",
    "bbox_nesw": [36.7350, 36.7000, 3.2050, 3.1250]
  },
  "nodes": {
    "N0": {"id": "N0", "lat": 36.7122, "lon": 3.1810, "x_m": 0.0, "y_m": 0.0, "label": "USTHB Main Gate"}
  },
  "edges": [
    {
      "edge_id": "N0->N1",
      "u": "N0",
      "v": "N1",
      "length_m": 420.0,
      "highway": "primary",
      "free_flow_kph": 60.0,
      "free_flow_time_s": 25.2,
      "capacity_vph": 1200.0,
      "bpr_alpha": 0.15,
      "bpr_beta": 4.0,
      "geometry_lonlat": [[3.1810, 36.7122], [3.1848, 36.7152]]
    }
  ],
  "hospitals": {
    "H1": {"id": "H1", "name": "EHS Salim Zemirli", "node_id": "N21", "total_bays": 5, "mean_treatment_s": 1080.0}
  },
  "stations": [
    {"id": "S1", "node_id": "N0", "ambulance_ids": ["AMB-1", "AMB-2"]}
  ]
}
```

### 3.2 Router Seam Schema (`SeamSnapshot` $\to$ `list[DispatchAction]`)

```python
SeamSnapshot = {
    "tick": 30,
    "dt_seconds": 30.0,
    "graph": {
        "nodes": {"N0": {"id": "N0", "x_m": 0.0, "y_m": 0.0}},
        "adjacency": {
            "N0": [{
                "to": "N1",
                "edge_id": "N0->N1",
                "free_flow_time_s": 25.2,
                "dynamic_weight_s": 31.8,
                "collapse_state": 0
            }]
        },
        "collapsed_edges": ["N10->N11", "N11->N10"]
    },
    "hospitals": {
        "H1": {
            "id": "H1",
            "node_id": "N21",
            "total_bays": 5,
            "physical_occupied": 3,
            "shadow_reserved": 1,
            "remaining_treatment_seconds": [90.0, 210.0, 480.0, 720.0]
        }
    },
    "ambulances": [{
        "id": "AMB-1",
        "state": "IDLE",
        "current_node": "N0",
        "target_incident_id": None,
        "target_hospital_id": None,
        "remaining_path": ["N0"],
        "last_reroute_tick": -10
    }],
    "waiting_incidents": [{
        "id": "INC-01",
        "node_id": "N17",
        "severity": 3,
        "spawn_tick": 28,
        "stabilization_ticks": 4
    }]
}

DispatchAction = {
    "ambulance_id": "AMB-1",
    "action_type": "DISPATCH",           # "DISPATCH" | "REROUTE"
    "incident_id": "INC-01",
    "target_hospital_id": "H1",
    "path_to_scene": ["N0", "N10", "N17"],
    "path_to_hospital": ["N17", "N24", "N21"],
    "reason_code": "DIVERTED_ER_FULL"    # "NORMAL" | "DIVERTED_ER_FULL" | "REROUTED_COLLAPSE" | "BUMPER_TURNAROUND"
}
```
