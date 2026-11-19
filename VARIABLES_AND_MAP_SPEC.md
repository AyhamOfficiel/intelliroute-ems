# OpenStreetMap Extraction & Simulation Variable Specification (`VARIABLES_AND_MAP_SPEC.md`)

**Project:** IntelliRoute EMS — [ORSC USTHB](https://www.usthb.dz/) ("Network and Routing Problems" — Coding Track)  
**Geographic Domain:** Eastern Algiers Corridor (El Harrach – Bab Ezzouar – USTHB)

## 1. OpenStreetMap Corridor & Hospital Parameters

### 1.1 Bounding Box & Extraction (`scripts/map_builder.py`)
* **Bounding Box `[north, south, east, west]`:** `[36.7350° N, 36.7000° N, 3.2050° E, 3.1250° E]` ($7.14\text{ km E–W} \times 3.89\text{ km N–S} = 27.77\text{ km}^2$).
* **Extraction Method:** Ahead-of-time compilation via [OSMnx (`osmnx.graph_from_bbox`)](https://osmnx.readthedocs.io/en/stable/user-reference.html) with `network_type="drive"` and `simplify=True` ([Boeing 2016 OSMnx Paper](https://geoffboeing.com/2016/11/osmnx-python-street-networks/)), exporting topological nodes, directed edges, and polyline coordinates (`geometry_lonlat`) to `data/city_map.json`.
* **Network Properties:**
  1. **ED Capacity vs. Proximity Trade-Off:** Incidents near [USTHB](https://mapcarta.com/N5433021262) (`36.7131° N, 3.1793° E`) are $0.9\text{–}1.5\text{ km}$ ($2\text{–}3\text{ min}$) from small clinics ([Polyclinique Cité 08 Mai 1945 SORECAL](https://mapcarta.com/fr/W343466470) and [Polyclinique 5 Juillet](https://geoalgeria.com/fr/commune/16-bab-ezzouar), $2\text{–}3$ bays) and $3.5\text{–}5.5\text{ km}$ ($6\text{–}9\text{ min}$ via [RN5 or Rocade Sud](https://www.google.com/maps/dir/University+Of+Science+And+Technology+Houari+Boumediene,+BP+32,+Bab+Ezzouar+16111,+Algeria/Salim+Zemirli+Hospital,+P43F%2B99P,+El+Harrach+16200,+Algeria/)) from regional trauma centers ([EHS Salim Zemirli](https://mapcarta.com/W30350387) and [EHS Hassen Badi Belfort](https://fr.wikipedia.org/wiki/Hacen_Badi_(m%C3%A9tro_d%27Alger)), $5\text{–}8$ bays).
  2. **Parallel Route Redundancy:** East-west transfers cross [Station Bab Ezzouar - Le Pont](https://mapcarta.com/W1253569931) (`36.7152° N, 3.1848° E`) and Oued El Harrach via three parallel corridors (`RN5 Nord`, `Boulevard de l'Université / El Alia`, and `Rocade Sud A1`).

### 1.2 Five Emergency Facilities ($\mathcal{H} = \{H_1, H_2, H_3, H_4, H_5\}$)

| Hospital ID | Facility Name & Source | WGS84 Coordinates $(\phi, \lambda)$ | Trauma Bays ($c_h$) | Mean Bay Turnover ($\tau_{\text{treat},h}$) | Initial Occupancy ($n_{\text{phys},h}(0)$) | Role in Network |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`H1`** | **[EHS Salim Zemirli](https://mapcarta.com/W30350387)** | `36.7035° N, 3.1265° E` | `8` (`5` compact) | `1080 s` (`18 min`) | `2` | Regional surgical trauma center on southern Rocade Sud axis. |
| **`H2`** | **[EHS Hassen Badi (Belfort)](https://fr.wikipedia.org/wiki/Hacen_Badi_(m%C3%A9tro_d%27Alger))** | `36.7218° N, 3.1472° E` | `5` (`4` compact) | `1200 s` (`20 min`) | `1` | Public hospital on northern RN5 El Harrach axis. |
| **`H3`** | **[Polyclinique 5 Juillet Bab Ezzouar](https://geoalgeria.com/fr/commune/16-bab-ezzouar)** | `36.7213° N, 3.1945° E` | `3` (`2` compact) | `1440 s` (`24 min`) | `2` | Neighborhood clinic north-east of USTHB. |
| **`H4`** | **[Polyclinique Cité 08 Mai 1945 (SORECAL)](https://mapcarta.com/fr/W343466470)** | `36.7165° N, 3.1892° E` | `2` (`2` compact) | `1500 s` (`25 min`) | `2` (**Full at $t=0$**) | Closest clinic to USTHB ($0.95\text{ km}$). |
| **`H5`** | **[Clinique du Sahel Bab Ezzouar](http://www.clinique-sahel.dz/)** | `36.7108° N, 3.1735° E` | `2` (`2` compact) | `1320 s` (`22 min`) | `1` | Acute stabilization clinic west of USTHB. |

## 2. Simulation Variable Catalog

### 2.1 Simulation Horizon & Seed

| Variable Key | Symbol | Units | Default | Valid Range | Edge-Case Behavior |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`max_ticks`** | $T_{\max}$ | `ticks` | `200` | `[20, 1000]` | Terminates simulation at `tick == max_ticks`; returns `0.0` KPI averages if `completed_incidents == 0`. |
| **`dt_seconds`** | $\Delta t$ | `seconds` | `30.0` | `[5.0, 120.0]` | Discrete tick duration ($200 \times 30\text{ s} = 100\text{ min}$). |
| **`random_seed`** | $\text{seed}$ | `int` | `42` | `[0, 2^{31}-1]` | Seeds scenario generator before `tick = 0` so `NaiveWorld` and `AdaptiveWorld` receive identical event streams. |

### 2.2 Directed Network & BPR Congestion Variables ($e = (u, v) \in E$)

| Variable Key | Symbol | Units | Default | Valid Range | Edge-Case Behavior |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`length_m`** | $L_e$ | `meters` | OSM arc length | `[5.0, 5000.0]` | Floor-clamped at `5.0 m` to prevent zero-division. |
| **`free_flow_kph`** | $v_{0,e}$ | `km/h` | `80` (`motorway`), `60` (`primary`), `50` (`secondary`), `35` (`residential`) | `[10.0, 120.0]` | Imputed from OSM `maxspeed` or `highway` tag ([OSMnx Speeds](https://osmnx.readthedocs.io/en/stable/user-reference.html)). |
| **`free_flow_time_s`** | $t_{0,e}$ | `seconds` | $\frac{3.6 L_e}{v_{0,e}}$ | `[0.5, 600.0]` | Static link traversal time used by `naive_router.py`. |
| **`capacity_vph`** | $C_e$ | `veh/hr` | `1800` $\times$ lanes (`primary`), `900` (`secondary`) | `[200.0, 7200.0]` | Denominator in the [BPR Volume-Delay Function](https://www.aequilibrae.com/latest/python/traffic_assignment/volume_delay_functions.html). |
| **`flow_vph`** | $q_e(t)$ | `veh/hr` | Scenario volume | `[0.0, 3.0 C_e]` | Clamped $\le 3.0 C_e$ so $(q_e/C_e)^4 \le 81$. |
| **`bpr_alpha` / `bpr_beta`** | $\alpha_e, \beta_e$ | `unitless` | `0.15, 4.0` (`0.25` signalized arterial) | $\alpha \in [0.05, 1.0]$, $\beta \in [2.0, 6.0]$ | BPR congestion sensitivity and exponent ([TUM Modified BPR](https://mediatum.ub.tum.de/doc/1714671/document.pdf)). |
| **`collapse_state`** | $\xi_e(t)$ | `enum int` | `0` (`OPEN`) | `{0, 1, 2}` | `0`=Open; `1`=Congested ($q_e/C_e = 1.6$); `2`=Collapsed ($w_e(t) = 10^6\text{ s}$). Degrades to $10 \cdot t_{0,e}$ emergency contraflow crawl if all paths to all hospitals are severed ($\min_h d_G = \infty$). |

### 2.3 Hospital ED Queueing & Shadow Reservation Variables ($h \in \mathcal{H}$)

| Variable Key | Symbol | Units | Default | Valid Range | Edge-Case Behavior |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`total_bays`** | $c_h$ | `bays` | See Table 1.2 | `[1, 25]` | Validated $\ge 1$ by `scripts/validate_json_configs.py`. |
| **`physical_occupied`** | $n_{\text{phys},h}(t)$ | `patients` | See Table 1.2 | `[0, 100]` | Incremented on arrival at ED (`HANDOVER_AT_ER`); decremented when treatment timers reach `0.0`. |
| **`shadow_reserved`** | $n_{\text{shadow},h}(t)$ | `ambulances` | `0` at $t=0$ | `[0, |\mathcal{A}|]` | Incremented on dispatch/reroute to Hospital $h$; converted to `physical_occupied` on arrival or released on diversion. |
| **`effective_occupancy`** | $N_{\text{eff},h}(t)$ | `patients` | $n_{\text{phys},h} + n_{\text{shadow},h}$ | `[0, 120]` | Governing hospital load metric for `adaptive_router.py`. |
| **`mean_treatment_s`** | $\tau_{\text{treat},h}$ | `seconds` | `1080.0`–`1500.0` | `[300.0, 3600.0]` | Mean bay treatment duration ($\mu_h = 1/\tau_{\text{treat},h}$). |
| **`handover_ticks`** | $\tau_{\text{handover}}$ | `ticks` | `2` (`60 s`) | `[1, 10]` | Stretcher handover duration after a bay opens before ambulance enters `RETURNING`. |
| **`overflow_penalty_s`** | $P_{\text{over}}$ | `cost s` | `10000.0` | `[1000.0, 50000.0]` | Finite barrier penalty when $N_{\text{eff},h}(t) \ge c_h$ so `linear_sum_assignment` remains feasible when all hospitals are full. |

### 2.4 Fleet & Triage Priority Variables ($a \in \mathcal{A}, i \in \mathcal{I}$)

| Variable Key | Symbol | Units | Default | Valid Range | Edge-Case Behavior |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`num_ambulances`** | $|\mathcal{A}|$ | `units` | `4` (`5` surge) | `[1, 20]` | Stationed at `S1` (USTHB), `S2` (Dar El Beïda), `S3` (Belfort/El Harrach), `S4` (Rocade Sud). |
| **`siren_speed_mult`** | $\gamma_{\text{siren}}$ | `ratio` | `1.35` free-flow | `[1.00, 1.60]` | Decays via $1.0 + 0.35\exp(-0.8 r_e^2)$. |
| **`hysteresis_bonus_s`** | $\delta_{\text{hyst}}$ | `cost s` | `90.0` (`3 ticks`) | `[0.0, 300.0]` | Subtracted from $J(a, i, h; t)$ when retaining current assignment. |
| **`reroute_cooldown_ticks`** | $\tau_{\text{cool}}$ | `ticks` | `3` | `[0, 10]` | Minimum ticks between congestion reroutes; bypassed (`0`) when an edge on `remaining_path` collapses ($\xi_e = 2$). |
| **`pickup_lock_edges`** | $L_{\text{lock}}$ | `edges` | `2` | `[1, 5]` | Locks ambulance to current incident when $\le 2$ edges from pickup unless preempted by `severity=3` over `severity=1`. |
| **`severity`** | $s_i$ | `int` | `1`, `2`, `3` | `{1, 2, 3}` | Quadratic weight $s_i^2 \in \{1, 4, 9\}$ (`3 = CRITICAL_RED`, `2 = URGENT_YELLOW`, `1 = MINOR_GREEN`). |
| **`stabilization_ticks`** | $\tau_{\text{stab}}(s_i)$ | `ticks` | `4` ($s=3$), `3` ($s=2$), `2` ($s=1$) | `[1, 10]` | On-scene stabilization ticks prior to transport. |
| **`aging_weight_s`** | $\omega_{\text{age}}$ | `cost s/tick` | `15.0` | `[1.0, 60.0]` | Linear cost reduction per tick waited in `waiting_incidents`. |
| **`survival_k` / `t50`** | $\kappa_{s_i}, T_{50,s_i}$ | `min^-1, min` | `(0.12, 25.0)` for $s=3$; `(0.05, 60.0)` for $s=2$; `(0.02, 120.0)` for $s=1$ | $\kappa \in [0.01, 0.3]$, $T_{50} \in [10, 180]$ | Logistic survival curve parameters $S_i(\text{RTP}_i) = [1 + \exp(\kappa_{s_i}(\text{RTP}_i/60 - T_{50,s_i}))]^{-1}$ ([PMC Survival Model](https://pmc.ncbi.nlm.nih.gov/articles/PMC12022337/)). |
