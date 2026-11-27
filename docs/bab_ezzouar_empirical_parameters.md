# Bab Ezzouar Empirical Parameters

## 1. Five-Facility Dossier (QG-3.1)

| ID | Facility | Commune | Access Road | Coordinates (lat, lon) | c_h (acute bays) | Compact Bays | τ_treat,h (min) | n_phys,h(0) | Role in Network |
| :--- | :--- | :--- | :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| H1 | EHS Salim Zemirli | El Harrach | Route de Baraki (Rocade Sud axis) | 36.7035, 3.1265 | 8 | 5 | 18 | 2 | Regional surgical trauma center on southern Rocade Sud axis. |
| H2 | EHS Hassen Badi (Belfort) | El Harrach | Rue Slimane Hanafi (RN5 axis) | 36.7218, 3.1472 | 5 | 4 | 20 | 1 | Public hospital on northern RN5 El Harrach axis. |
| H3 | Polyclinique 5 Juillet | Bab Ezzouar | Local urban roads of Cité 5 Juillet (south of the commune) | 36.7213, 3.1945 | 3 | 2 | 24 | 2 | Neighborhood clinic north-east of USTHB. |
| H4 | Polyclinique Cité 08 Mai 1945 (SORECAL) | Bab Ezzouar | N11 (the cité lies north of this bypass) | 36.7165, 3.1892 | 2 | 2 | 25 | 2 (Fully occupied at t=0) | Closest clinic to USTHB (0.95 km). |
| H5 | Clinique du Sahel | Bab Ezzouar | Local urban roads of Cité EPLF, 1080 Logts (street name not published) | 36.7108, 3.1735 | 2 | 2 | 22 | 1 | Acute stabilization clinic west of USTHB. |

Data provenance: all values in Section 1 (coordinates, c_h, compact bays, τ_treat,h, n_phys,h(0), roles and the Rocade Sud / RN5 axes) are the team's model parameters, defined in VARIABLES_AND_MAP_SPEC.md (Table 1.2). They are not taken from the external references in Section 2, which confirm each facility's existence and commune but do not publish bay counts or treatment times. Coordinates read from those references differ from the model coordinates for H2, H4 and H5 (by about 1.0, 2.0 and 1.4 km); the model coordinates are kept as defined by the team.

## 2. Worked Numerical RTP Trade-Off (QG-3.2)

Scenario: one CRITICAL_RED incident (s_i = 3) at USTHB (36.7131, 3.1793) at t = 0, all links open, no shadow reservations (n_shadow = 0 at every facility).

Definition: RTP = t_drive + t_ED-queue (all values in minutes).

| Strategy | Destination | t_drive (min) | t_ED-queue (min) | RTP (min) | S3(RTP) |
|---|---|---|---|---|---|
| Baseline (NaiveWorld, nearest facility, ignores ED load) | H4 Polyclinique Cité 08 Mai 1945 (SORECAL) | 2.5 | 25.0 | 27.5 | 42.6 % |
| Adaptive (AdaptiveWorld) | H1 EHS Salim Zemirli, via Rocade Sud | 7.5 | 0.0 | 7.5 | 89.1 % |

### 2.1 Where each value comes from

- H4 queue = 25.0 min: c_h = 2 and n_phys,h(0) = 2, so H4 is full at t = 0. The model assumes the wait for a free bay is one full mean turnover, τ_treat,H4 = 25 min. Also, N_eff,H4(0) = 2 ≥ c_h, so the overflow penalty (P_over = 10000 s) applies and the adaptive router avoids H4.
- H1 queue = 0.0 min: c_h = 8 and n_phys,h(0) = 2, so 6 bays are free and the patient is handed over immediately.
- t_drive: model estimates, taken as the midpoints of the ranges in VARIABLES_AND_MAP_SPEC.md §1.1 (2–3 min to the nearby clinics, 6–9 min to the regional trauma centers).

### 2.2 Survival model (logistic, s_i = 3)

S3(RTP) = 1 / (1 + e^(κ · (RTP − T50))), with κ = 0.12 min^-1 and T50 = 25.0 min.

- Baseline: S3(27.5) = 1 / (1 + e^(0.12 × 2.5)) = 1 / (1 + e^0.3) = 0.4256 → 42.6 %
- Adaptive: S3(7.5) = 1 / (1 + e^(0.12 × (−17.5))) = 1 / (1 + e^−2.1) = 0.8909 → 89.1 %

### 2.3 Result

| Quantity | Baseline → Adaptive | Change |
|---|---|---|
| t_drive | 2.5 → 7.5 min | +5.0 min |
| t_ED-queue | 25.0 → 0.0 min | −25.0 min |
| RTP | 27.5 → 7.5 min | −20.0 min |
| Survival S3 | 42.6 % → 89.1 % | +46.5 percentage points (about ×2.09) |

Trade-off: the adaptive strategy drives 5.0 min longer but avoids a 25.0 min queue, so the net RTP is 20.0 min shorter.

Data provenance: all inputs (n_phys,h(0), c_h, τ_treat,h, P_over, κ, T50) are the team's model parameters defined in VARIABLES_AND_MAP_SPEC.md (Table 1.2, §2.3, §2.4). The drive times are model estimates, not measured trips. The results are a worked example for one incident at t = 0, not simulation output.

## 3. Sources

- Primary reference: Project team's Five Emergency Facilities table and VARIABLES_AND_MAP_SPEC.md, Table 1.2.
- H1 reference: © OpenStreetMap contributors, via https://mapcarta.com/W30350387
- H2 reference: Wikipedia, "List of hospitals in Algeria"
- H3 reference: Waze, "Polyclinique de 5 Juillet", Bab Ezzouar (Plus Code P5CV+GQG)
- H3 location context: Wikipedia (fr), "Bab Ezzouar" (Cité du 5 Juillet 1962, south of the commune)
- H4 reference: © OpenStreetMap contributors, via https://mapcarta.com/fr/W343466470
- H4 location context: Wikipedia, "Bab Ezzouar"
- H5 reference (address): https://clinique-sahel.dz/contact/ (Cité EPLF, 1080 Logts, Bab Ezzouar)
- H5 reference (position): Google Maps, Plus Code P59M+XC; Cité EPLF via © OpenStreetMap contributors, https://mapcarta.com/fr/W442062697
-Survival model: logistic form and parameters (κ, T50) from VARIABLES_AND_MAP_SPEC.md §2.4, which cites https://pmc.ncbi.nlm.nih.gov/articles/PMC12022337/
Drive-time ranges and ED-queue parameters: VARIABLES_AND_MAP_SPEC.md §1.1, §2.3
