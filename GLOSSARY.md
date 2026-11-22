# Domain Glossary (`GLOSSARY.md`)

This glossary establishes ubiquitous domain terminology across the IntelliRoute EMS system, governing `contracts/schema.py`, `src/sim_engine.py`, `src/routers/`, and `src/telemetry/`.

## 1. Ambulance Movement & Kinematics

* **Edge Traversal Remaining Seconds (`edge_traversal_remaining_s`)**:
  A non-negative floating point accumulator on the ambulance state representing the residual travel time (in seconds) required to finish traversing the directed edge $(u, v)$ currently being traversed. Across discrete simulation ticks ($\Delta t = 30.0\,\text{s}$), residual time carries over to prevent edge-traversal freezing on long links ($T_{\text{edge}} > \Delta t$) and eliminates discrete step time dilation.
* **Remaining Path (`remaining_path`)**:
  An ordered list of node identifier strings $[v_0, v_1, \dots, v_k]$ representing the planned transit route. $v_0$ corresponds to the current node or the tail node of the edge currently being traversed. When an edge is fully traversed, the tail node is popped, and `current_node` becomes $v_1$.
* **Siren Speed Multiplier ($\gamma_{\text{siren}}$)**:
  Velocity gain factor applied to emergency vehicles under siren conditions, modeled as $\gamma_{\text{siren}}(r_e) = 1.0 + 0.35 \exp(-0.8 r_e^2)$, where $r_e = q_e / C_e$ is the edge volume-to-capacity ratio. In free-flow, $\gamma_{\text{siren}} = 1.35$.

## 2. Emergency Department & Queue Dynamics

* **Acute Resuscitation Bay (`total_bays`, $c_h$)**:
  The physical capacity of Hospital $h$'s emergency department dedicated to critical resuscitation and stabilization. Each bay accommodates at most one patient at any instant.
* **Physical Occupancy (`physical_occupied`, $n_{\text{phys},h}(t)$)**:
  The count of patients currently receiving medical care inside physical bays at Hospital $h$. Decremented as treatment timers expire ($\le 0.0\,\text{s}$). Incremented only when a patient is admitted into an acute bay.
* **Shadow Bed Reservation (`shadow_reserved`, $n_{\text{shadow},h}(t)$)**:
  A prospective virtual reservation placed on Hospital $h$ at the moment an ambulance is dispatched or rerouted toward it. Released either upon physical bay entry or upon diversion to another facility, preventing herd behavior and arrival stampedes.
* **Effective Occupancy (`effective_occupancy`, $N_{\text{eff},h}(t)$)**:
  The composite load metric defined as $N_{\text{eff},h}(t) = n_{\text{phys},h}(t) + n_{\text{shadow},h}(t)$. Governs adaptive dispatch and diversion optimization.
* **Hospital Offload Queue Wait / Ramping Delay (`er_queue_wait_s`)**:
  The total physical time (in seconds) that an ambulance and patient spend queued outside the emergency department after reaching the hospital node when $n_{\text{phys},h}(t) \ge c_h$, awaiting an available bay.
* **Queue Wait Remaining Seconds (`queue_wait_remaining_s`)**:
  The residual countdown (in seconds) an ambulance must wait before an ER bay opens. Determined by the minimum remaining treatment duration among active bays ($\min \mathbf{r}_h(t)$).
* **Handover at ER (`HANDOVER_AT_ER`)**:
  The clinical stretcher handover phase lasting deterministically for $\tau_{\text{handover}} = 2\,\text{ticks}$ ($60.0\,\text{s}$) after an ER bay has opened.
* **Emergency Bed Tick (`er_bed_tick`)**:
  The simulation tick index at which the patient officially transitions from ambulance stretcher to hospital emergency care. Formulated as $\text{arrival\_scene\_tick} + \tau_{\text{transit}} + \tau_{\text{queue}} + \tau_{\text{handover}}$.

## 3. Dispatches, Reroutes & Reason Codes

* **Normal Dispatch (`NORMAL`)**:
  Default reason code assigned to standard initial dispatches from an ambulance's base station or idle post to an incident.
* **Diverted ER Full (`DIVERTED_ER_FULL`)**:
  Reason code applied when an ambulance is directed or rerouted to a secondary hospital because the nearest facility's effective occupancy exceeds bay capacity.
* **Rerouted Collapse (`REROUTED_COLLAPSE`)**:
  A proactive, predictive reroute executed by the adaptive router upon detecting an upcoming edge collapse along its remaining path. Does NOT constitute a collision or blocked link hit.
* **Bumper Turnaround (`BUMPER_TURNAROUND`)**:
  A reactive reroute executed by the baseline naive router upon physically reaching the immediate tail node of an edge that is already collapsed ($\xi_e = 2$). Represents a physical encounter with an obstruction and increments `blocked_link_hits` and `bumper_collisions`.
* **Preempted Critical (`PREEMPTED_CRITICAL`)**:
  Reason code applied when an ambulance en route to a minor incident is dynamically preempted and reassigned to a critical (severity 3) incident.

## 4. Seam Snapshot & State Nomenclature

* **Canonical Ambulance States (`AMBULANCE_STATES`)**:
  The standard lifecycle states defined in `contracts/schema.py`:
  - `IDLE`
  - `DISPATCHED_TO_SCENE`
  - `ON_SCENE_TRIAGE`
  - `EN_ROUTE_TO_HOSPITAL`
  - `HANDOVER_AT_ER`
  - `RETURNING_REPOSITIONING`
* **Legacy State Aliases (`AMBULANCE_STATE_ALIASES`)**:
  Compatibility mapping between legacy router tokens and canonical states:
  - `TO_SCENE` $\rightarrow$ `DISPATCHED_TO_SCENE`
  - `TO_HOSP` $\rightarrow$ `EN_ROUTE_TO_HOSPITAL`
  - `EN_ROUTE_TO_SCENE` $\rightarrow$ `DISPATCHED_TO_SCENE`
