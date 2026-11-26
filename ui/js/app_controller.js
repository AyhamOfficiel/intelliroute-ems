/**
 * app_controller.js — Clean Minimal HUD, Static Route Length & Delta Readout, Plug-and-Play API
 * Round 3 Upgrades:
 * - Static planned route length (`ROUTE: 1420m`) + live reroute delta (`DELTA: +380m` / `0m`)
 * - Zero road-building overlap audit exported on window.__TELEMETRY__.overlaps
 */
(function (root) {
  "use strict";
  root.IntelliRoute = root.IntelliRoute || {};

  function findNearestEdge(map, wx, wy, maxDist) {
    let bestIdx = null;
    let bestD = maxDist;
    for (let i = 0; i < map.edges.length; i++) {
      const e = map.edges[i];
      if (e.aabb && (wx < e.aabb.minX - maxDist || wx > e.aabb.maxX + maxDist || wy < e.aabb.minY - maxDist || wy > e.aabb.maxY + maxDist)) {
        continue;
      }
      const pts = e.points;
      for (let j = 1; j < pts.length; j++) {
        const ax = pts[j - 1].x, ay = pts[j - 1].y;
        const bx = pts[j].x, by = pts[j].y;
        const dx = bx - ax, dy = by - ay;
        const l2 = dx * dx + dy * dy || 1;
        let t = ((wx - ax) * dx + (wy - ay) * dy) / l2;
        t = Math.max(0, Math.min(1, t));
        const d = Math.hypot(wx - (ax + t * dx), wy - (ay + t * dy));
        if (d < bestD) { bestD = d; bestIdx = i; }
      }
    }
    return bestIdx;
  }

  function formatTime(sec) {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
  }

  // Programmatic verification that ZERO buildings or hospitals touch any road centerline
  function auditRoadOverlaps(map, assets) {
    const distToPoly = root.IntelliRoute.MapBuilder.distToPolyline;
    let buildingOverlaps = 0;
    let hospitalOverlaps = 0;
    assets.buildings.forEach(b => {
      const cx = b.x + b.w * 0.5, cy = b.y + b.d * 0.5;
      const rad = Math.min(b.w, b.d) * 0.45;
      for (let i = 0; i < map.edges.length; i++) {
        if (distToPoly(cx, cy, map.edges[i].points) < map.edges[i].width * 0.5 + rad) {
          buildingOverlaps++; break;
        }
      }
    });
    map.hospitals.forEach(h => {
      const rad = Math.min(h.w, h.d) * 0.45;
      for (let i = 0; i < map.edges.length; i++) {
        if (distToPoly(h.x, h.y, map.edges[i].points) < map.edges[i].width * 0.5 + rad) {
          hospitalOverlaps++; break;
        }
      }
    });
    return { buildingOverlaps, hospitalOverlaps };
  }

  function bootApp() {
    const canvas = document.getElementById("city-canvas");
    if (!canvas) return;

    const elAlert = document.getElementById("hud-alert-banner");
    function showErrorToast(msg) {
      if (!elAlert) return;
      elAlert.textContent = msg;
      elAlert.style.borderColor = "#FF2E4C";
      elAlert.style.color = "#FF2E4C";
      elAlert.style.opacity = "1";
    }

    const themeScript = document.getElementById("contract-theme-palette");
    if (themeScript && themeScript.textContent.trim()) {
      try { root.IntelliRoute.Theme.apply(JSON.parse(themeScript.textContent)); }
      catch (err) { showErrorToast("THEME JSON ERROR: " + err.message); }
    }

    let map = root.IntelliRoute.MapBuilder.buildDefaultBabEzzouarMap();
    const mapScript = document.getElementById("contract-city-map");
    if (mapScript && mapScript.textContent.trim()) {
      try { map = root.IntelliRoute.MapBuilder.ingestExternalCityMap(JSON.parse(mapScript.textContent)); }
      catch (err) { showErrorToast("MAP JSON ERROR: " + err.message); }
    }

    let assets = root.IntelliRoute.AssetGenerator.generateCityAssets(map);
    let engine = root.IntelliRoute.RoutingEngine.createEngine(map);
    let renderer = root.IntelliRoute.Renderer25D.createRenderer(canvas, map, assets);
    let camCtrl = root.IntelliRoute.CameraController.createCamera(renderer.VIEW_W, renderer.VIEW_H, map.worldW, map.worldH);

    const traceScript = document.getElementById("contract-sim-trace");
    if (traceScript && traceScript.textContent.trim()) {
      try { engine.loadExternalTrace(JSON.parse(traceScript.textContent)); }
      catch (err) { showErrorToast("TRACE JSON ERROR: " + err.message); }
    }

    let staticCounts = {
      roadCount: map.edges.length,
      roundaboutCount: map.nodes.filter(n => n.isRoundabout).length,
      buildingCount: assets.buildings.length,
      propCount: assets.props.length,
      puddleCount: assets.puddles.length,
      hospitalCount: map.hospitals.length,
      overlaps: auditRoadOverlaps(map, assets)
    };

    let hoveredEdgeIdx = null;
    let lastTs = performance.now();
    let rafId = null;

    const elTime = document.getElementById("stat-time-val");
    const elUnit = document.getElementById("stat-unit-val");
    const elRoute = document.getElementById("stat-route-val");
    const elDelta = document.getElementById("stat-delta-val");
    const elStatus = document.getElementById("stat-status");
    const elKpiDelivered = document.getElementById("kpi-delivered-val");
    const elKpiOvr = document.getElementById("kpi-ovr-val");
    const elKpiReroute = document.getElementById("kpi-reroute-val");
    const elCamLabel = document.getElementById("cam-label");
    const elObsType = document.getElementById("obs-type-label");
    const elLayerLabel = document.getElementById("layer-label");
    const elMuteBtn = document.getElementById("mute-pill");
    const elAmbBtns = document.querySelectorAll("[data-amb-id]");

    function shortPhaseLabel(amb) {
      if (amb.phase === "TO_SCENE") return "TO SOS";
      if (amb.phase === "TRIAGE") return "PICKUP";
      if (amb.phase === "TO_HOSPITAL") return ">" + (amb.targetHospitalId || "ER");
      if (amb.phase === "DROPOFF") return "OFFLOAD";
      if (amb.phase === "BLOCKED") return "BLOCKED";
      return "READY";
    }

    function syncHud() {
      const st = engine.state;
      const focusAmb = st.ambulances.find(a => a.id === camCtrl.cam.followedAmbId) || st.ambulances[0];

      if (elTime) elTime.textContent = formatTime(st.simSeconds);
      if (elUnit && focusAmb) {
        const missionStr = focusAmb.phase === "TO_SCENE"
          ? "HEADING TO SOS"
          : (focusAmb.phase === "DROPOFF"
            ? "DROPPING OFF @ " + (focusAmb.targetHospitalId || "ER")
            : (focusAmb.phase === "TRIAGE" ? "LOADING PATIENT" : "TO " + (focusAmb.targetHospitalId || "ER")));
        elUnit.textContent = focusAmb.id + ": " + missionStr;
      }
      if (elRoute && focusAmb) {
        elRoute.textContent = focusAmb.plannedRouteM + "m";
      }
      if (elDelta && focusAmb) {
        const d = focusAmb.routeDeltaM || 0;
        if (d === 0) {
          elDelta.textContent = "0m";
          elDelta.style.color = "#94A3B8";
        } else if (d > 0) {
          elDelta.textContent = "+" + d + "m";
          elDelta.style.color = "#FF9F1C";
        } else {
          elDelta.textContent = d + "m";
          elDelta.style.color = "#38EF7D";
        }
      }
      if (elStatus && focusAmb) {
        elStatus.textContent = focusAmb.statusTag;
        elStatus.className = "stat-tag" + (focusAmb.reroutedCount > 0 ? " rerouted" : "");
      }
      if (elKpiDelivered) elKpiDelivered.textContent = String(st.kpis.adaptiveCompleted);
      if (elKpiOvr) {
        const saved = Math.max(0, st.kpis.naiveOverflows - st.kpis.adaptiveOverflows);
        elKpiOvr.textContent = saved + " (" + st.kpis.adaptiveOverflows + " vs " + st.kpis.naiveOverflows + ")";
      }
      if (elKpiReroute) elKpiReroute.textContent = String(st.kpis.adaptiveReroutes);
      if (elCamLabel) {
        elCamLabel.textContent = camCtrl.cam.mode === "OVERVIEW_2D"
          ? "VIEW: 2D MAP [V]"
          : "VIEW: 2.5D " + (camCtrl.cam.followedAmbId || "FREE") + " [V]";
      }
      if (elObsType) elObsType.textContent = "HAZARD: " + st.selectedObstacleType.toUpperCase() + " [O]";
      if (elLayerLabel) elLayerLabel.textContent = "MODE: " + st.viewLayerMode + " [D]";
      if (elMuteBtn && root.IntelliRoute.AudioSFX) {
        elMuteBtn.textContent = root.IntelliRoute.AudioSFX.isMuted() ? "SFX: OFF [M]" : "SFX: ON [M]";
      }
      if (elAlert) {
        if (st.alerts.length > 0) {
          elAlert.textContent = st.alerts[0].text;
          elAlert.style.borderColor = st.alerts[0].color;
          elAlert.style.color = st.alerts[0].color;
          elAlert.style.opacity = "1";
        } else {
          elAlert.style.opacity = "0";
        }
      }
      elAmbBtns.forEach(btn => {
        const amb = st.ambulances.find(a => a.id === btn.dataset.ambId);
        if (amb) {
          const idxNum = amb.index + 1;
          btn.textContent = "[" + idxNum + "] " + amb.id + " • " + shortPhaseLabel(amb);
        }
        btn.classList.toggle("active", camCtrl.cam.mode === "FOLLOW_25D" && camCtrl.cam.followedAmbId === btn.dataset.ambId);
      });
    }

    const telemetry = {};
    function updateTelemetry() {
      const focusAmb = engine.state.ambulances.find(a => a.id === camCtrl.cam.followedAmbId) || engine.state.ambulances[0];
      telemetry.booted = true;
      telemetry.corridor = map.meta.corridor;
      telemetry.worldSize = [map.worldW, map.worldH];
      telemetry.viewportSize = [renderer.VIEW_W, renderer.VIEW_H];
      telemetry.roadCount = staticCounts.roadCount;
      telemetry.roundaboutCount = staticCounts.roundaboutCount;
      telemetry.buildingCount = staticCounts.buildingCount;
      telemetry.propCount = staticCounts.propCount;
      telemetry.puddleCount = staticCounts.puddleCount;
      telemetry.hospitalCount = staticCounts.hospitalCount;
      telemetry.overlaps = staticCounts.overlaps;
      telemetry.ambulanceCount = engine.state.ambulances.length;
      telemetry.cameraMode = camCtrl.cam.mode;
      telemetry.followedAmbId = camCtrl.cam.followedAmbId;
      telemetry.zoom = Number(camCtrl.cam.zoom.toFixed(3));
      telemetry.p25d = Number(camCtrl.cam.p25d.toFixed(3));
      telemetry.activeObstacles = Object.keys(engine.state.obstaclesByEdge).length;
      telemetry.selectedObstacleType = engine.state.selectedObstacleType;
      telemetry.viewLayerMode = engine.state.viewLayerMode;
      telemetry.adaptiveReroutes = engine.state.kpis.adaptiveReroutes;
      telemetry.focusPlannedRouteM = focusAmb ? focusAmb.plannedRouteM : 0;
      telemetry.focusRouteDeltaM = focusAmb ? focusAmb.routeDeltaM : 0;
      telemetry.tick = engine.state.tick;
      root.__TELEMETRY__ = telemetry;
    }

    function rebindMap(newMap) {
      map = newMap;
      assets = root.IntelliRoute.AssetGenerator.generateCityAssets(map);
      engine = root.IntelliRoute.RoutingEngine.createEngine(map);
      renderer = root.IntelliRoute.Renderer25D.createRenderer(canvas, map, assets);
      camCtrl = root.IntelliRoute.CameraController.createCamera(renderer.VIEW_W, renderer.VIEW_H, map.worldW, map.worldH);
      hoveredEdgeIdx = null;
      staticCounts = {
        roadCount: map.edges.length,
        roundaboutCount: map.nodes.filter(n => n.isRoundabout).length,
        buildingCount: assets.buildings.length,
        propCount: assets.props.length,
        puddleCount: assets.puddles.length,
        hospitalCount: map.hospitals.length,
        overlaps: auditRoadOverlaps(map, assets)
      };
      syncHud();
      updateTelemetry();
    }

    const onMouseMove = e => {
      const coords = camCtrl.clientToCoords(canvas, e.clientX, e.clientY);
      if (camCtrl.cam.isDragging) {
        const dx = e.clientX - camCtrl.cam.dragStartX;
        const dy = e.clientY - camCtrl.cam.dragStartY;
        if (Math.hypot(dx, dy) > 4) {
          camCtrl.cam.dragMoved = true;
          if (camCtrl.cam.mode !== "OVERVIEW_2D") {
            camCtrl.cam.mode = "FREE_25D";
            camCtrl.cam.followedAmbId = null;
            camCtrl.cam.targetX -= (dx * coords.scaleX) / camCtrl.cam.zoom;
            camCtrl.cam.targetY -= (dy * coords.scaleY) / camCtrl.cam.zoom;
          }
          camCtrl.cam.dragStartX = e.clientX;
          camCtrl.cam.dragStartY = e.clientY;
        }
        return;
      }
      const hitPin = camCtrl.hitTestAmbulancePin(coords.sx, coords.sy, engine.state.ambulances);
      if (hitPin) {
        canvas.style.cursor = "pointer";
        hoveredEdgeIdx = null;
      } else {
        const eIdx = findNearestEdge(map, coords.wx, coords.wy, 16 / Math.max(0.5, camCtrl.cam.zoom));
        hoveredEdgeIdx = eIdx;
        canvas.style.cursor = eIdx !== null ? "crosshair" : "grab";
      }
    };

    const onMouseDown = e => {
      if (e.button === 2) return;
      camCtrl.cam.isDragging = true;
      camCtrl.cam.dragMoved = false;
      camCtrl.cam.dragStartX = e.clientX;
      camCtrl.cam.dragStartY = e.clientY;
    };

    const onMouseUp = e => {
      if (!camCtrl.cam.isDragging) return;
      const wasDrag = camCtrl.cam.dragMoved;
      camCtrl.cam.isDragging = false;
      if (wasDrag || e.target !== canvas || e.button === 2) return;

      const coords = camCtrl.clientToCoords(canvas, e.clientX, e.clientY);
      const hitAmb = camCtrl.hitTestAmbulancePin(coords.sx, coords.sy, engine.state.ambulances);
      if (hitAmb) {
        camCtrl.followAmbulance(hitAmb.id);
        syncHud();
        updateTelemetry();
        return;
      }
      const eIdx = findNearestEdge(map, coords.wx, coords.wy, 18 / Math.max(0.5, camCtrl.cam.zoom));
      if (eIdx !== null) {
        engine.toggleObstacleOnEdge(eIdx);
        syncHud();
        updateTelemetry();
      }
    };

    const onContextMenu = e => { e.preventDefault(); camCtrl.toggleMode("AMB-1"); syncHud(); updateTelemetry(); };
    const onWheel = e => {
      e.preventDefault();
      const coords = camCtrl.clientToCoords(canvas, e.clientX, e.clientY);
      camCtrl.adjustZoom(e.deltaY, coords.wx, coords.wy);
      syncHud();
      updateTelemetry();
    };

    const onKeyDown = e => {
      const k = e.key.toLowerCase();
      if (k === "v" || k === " " || k === "escape") {
        e.preventDefault();
        if (k === "escape") camCtrl.setOverviewMode();
        else camCtrl.toggleMode("AMB-1");
      } else if (k === "1") camCtrl.followAmbulance("AMB-1");
      else if (k === "2") camCtrl.followAmbulance("AMB-2");
      else if (k === "3") camCtrl.followAmbulance("AMB-3");
      else if (k === "4") camCtrl.followAmbulance("AMB-4");
      else if (k === "o") {
        const types = engine.OBSTACLE_TYPES;
        engine.state.selectedObstacleType = types[(types.indexOf(engine.state.selectedObstacleType) + 1) % types.length];
      } else if (k === "c") engine.clearAllObstacles();
      else if (k === "d") {
        const modes = ["DUEL", "ADAPTIVE", "NAIVE", "HEATMAP"];
        engine.state.viewLayerMode = modes[(modes.indexOf(engine.state.viewLayerMode) + 1) % modes.length];
      } else if (k === "p") engine.state.paused = !engine.state.paused;
      else if (k === "m") root.IntelliRoute.AudioSFX.toggleMute();
      syncHud();
      updateTelemetry();
    };

    const onDragOver = e => e.preventDefault();
    const onDrop = e => {
      e.preventDefault();
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (!file || !file.name.endsWith(".json")) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result);
          if (parsed.ticks && Array.isArray(parsed.ticks)) {
            engine.loadExternalTrace(parsed);
            syncHud(); updateTelemetry();
          } else if (parsed.districts || parsed.asphaltMain) {
            root.IntelliRoute.Theme.apply(parsed);
            renderer.bakeStaticLayer();
          } else if (parsed.nodes && parsed.edges) {
            rebindMap(root.IntelliRoute.MapBuilder.ingestExternalCityMap(parsed));
          } else {
            showErrorToast("UNRECOGNIZED JSON CONTRACT");
          }
        } catch (err) {
          showErrorToast("JSON PARSE ERROR: " + err.message);
        }
      };
      reader.readAsText(file);
    };

    canvas.addEventListener("mousemove", onMouseMove);
    canvas.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mouseup", onMouseUp);
    canvas.addEventListener("contextmenu", onContextMenu);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("drop", onDrop);

    const bindClick = (id, fn) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener("click", () => { fn(); syncHud(); updateTelemetry(); });
    };
    bindClick("cam-pill", () => camCtrl.toggleMode("AMB-1"));
    bindClick("obs-pill", () => {
      const types = engine.OBSTACLE_TYPES;
      engine.state.selectedObstacleType = types[(types.indexOf(engine.state.selectedObstacleType) + 1) % types.length];
    });
    bindClick("clear-pill", () => engine.clearAllObstacles());
    bindClick("layer-pill", () => {
      const modes = ["DUEL", "ADAPTIVE", "NAIVE", "HEATMAP"];
      engine.state.viewLayerMode = modes[(modes.indexOf(engine.state.viewLayerMode) + 1) % modes.length];
    });
    bindClick("mute-pill", () => root.IntelliRoute.AudioSFX.toggleMute());

    elAmbBtns.forEach(btn => {
      btn.addEventListener("click", () => { camCtrl.followAmbulance(btn.dataset.ambId); syncHud(); updateTelemetry(); });
    });

    function destroy() {
      if (rafId !== null) cancelAnimationFrame(rafId);
      canvas.removeEventListener("mousemove", onMouseMove);
      canvas.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mouseup", onMouseUp);
      canvas.removeEventListener("contextmenu", onContextMenu);
      canvas.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("drop", onDrop);
    }

    root.IntelliRouteAPI = {
      getMap: () => map,
      getEngine: () => engine,
      getCamera: () => camCtrl,
      setOverview: () => { camCtrl.setOverviewMode(); syncHud(); updateTelemetry(); },
      followUnit: (id) => { camCtrl.followAmbulance(id); syncHud(); updateTelemetry(); },
      placeObstacle: (edgeIdx, type) => { const r = engine.toggleObstacleOnEdge(edgeIdx, type); syncHud(); updateTelemetry(); return r; },
      clearObstacles: () => { engine.clearAllObstacles(); syncHud(); updateTelemetry(); },
      setLayerMode: (mode) => { engine.state.viewLayerMode = mode; syncHud(); updateTelemetry(); },
      applyTheme: (themeJson) => { root.IntelliRoute.Theme.apply(themeJson); renderer.bakeStaticLayer(); },
      loadMap: (mapJson) => { rebindMap(root.IntelliRoute.MapBuilder.ingestExternalCityMap(mapJson)); },
      loadTrace: (traceJson) => { engine.loadExternalTrace(traceJson); syncHud(); updateTelemetry(); },
      stepTicks: (n) => {
        for (let i = 0; i < n; i++) {
          engine.step(1 / 60);
          camCtrl.update(1 / 60, engine.state.ambulances);
        }
        renderer.render(camCtrl, engine, hoveredEdgeIdx);
        syncHud();
        updateTelemetry();
      },
      destroy
    };

    function loop(ts) {
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      engine.step(dt);
      camCtrl.update(dt, engine.state.ambulances);
      renderer.render(camCtrl, engine, hoveredEdgeIdx);
      if (engine.state.tick % 6 === 0) syncHud();
      updateTelemetry();
      rafId = requestAnimationFrame(loop);
    }

    syncHud();
    updateTelemetry();
    rafId = requestAnimationFrame(loop);
  }

  window.addEventListener("load", bootApp);
})(window);
