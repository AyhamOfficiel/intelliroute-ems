# IntelliRoute EMS — Modular Cyberpunk 2.5D/2D Tactical Map (Plug-and-Play)

## Quick Plug-and-Play Integration
1. **Standalone Demo**: Open `intelliroute_cyberpunk_tactical_map.html` via `file://` (zero server, 100% offline).
2. **Modular Repo Drop-in**: Copy `js/` and `index_modular.html` into your `ui/` directory.
3. **Connect Python Backend (`sim_engine.py` / `contracts/schema.py`)**:
   - Embed JSON directly into `<script id="contract-city-map">`, `<script id="contract-sim-trace">`, or `<script id="contract-theme-palette">`.
   - Or call `window.IntelliRouteAPI.loadMap(cityMapJson)`, `loadTrace(simTraceJson)`, `applyTheme(themeJson)` at runtime.
   - Or drag-and-drop any `.json` contract file directly onto the canvas.

## Public API (`window.IntelliRouteAPI`)
- `setOverview()` — Holistic 2D map with clickable `AMB-1..4` pins, destination pins, and numeric hospital capacity badges.
- `followUnit("AMB-1")` — Crisp `960x540` 2.5D follow-cam with true multi-slice stacked vehicles and static `ROUTE` + `DELTA` readout.
- `placeObstacle(edgeIndex, "crash" | "flood" | "barricade" | "collapse")` — Toggle road hazard and compute exact `+XXXm`/`-XXXm` route delta.
- `setLayerMode("DUEL" | "ADAPTIVE" | "NAIVE" | "HEATMAP")` — Switch telemetry overlay.
- `destroy()` — Clean teardown of animation loop and window listeners.
