/**
 * camera_controller.js — Holistic 2D Tactical Overview <-> 2.5D Oblique Follow-Cam Controller
 * Upgraded for crisp 960x540 viewport (overviewZoom = 0.75, followZoom = 1.95).
 */
(function (root) {
  "use strict";
  root.IntelliRoute = root.IntelliRoute || {};

  function createCamera(viewW, viewH, worldW, worldH) {
    const overviewZoom = Math.min(viewW / worldW, viewH / worldH); // 960/1280 = 0.75
    const followZoom = overviewZoom * 2.65; // ~1.99x crisp 2.5D street-level follow-cam

    const cam = {
      viewW, viewH, worldW, worldH, overviewZoom, followZoom,
      mode: "OVERVIEW_2D",
      followedAmbId: null,
      x: worldW * 0.5,
      y: worldH * 0.5,
      zoom: overviewZoom,
      p25d: 0.0,
      targetX: worldW * 0.5,
      targetY: worldH * 0.5,
      targetZoom: overviewZoom,
      targetP25d: 0.0,
      lookX: 0,
      lookY: 0,
      isDragging: false,
      dragStartX: 0,
      dragStartY: 0,
      dragMoved: false
    };

    function setOverviewMode() {
      cam.mode = "OVERVIEW_2D";
      cam.followedAmbId = null;
      cam.targetX = cam.worldW * 0.5;
      cam.targetY = cam.worldH * 0.5;
      cam.targetZoom = cam.overviewZoom;
      cam.targetP25d = 0.0;
      if (root.IntelliRoute.AudioSFX) root.IntelliRoute.AudioSFX.playZoomOut();
    }

    function followAmbulance(ambId) {
      cam.mode = "FOLLOW_25D";
      cam.followedAmbId = ambId;
      cam.targetZoom = cam.followZoom;
      cam.targetP25d = 1.0;
      if (root.IntelliRoute.AudioSFX) root.IntelliRoute.AudioSFX.playSelectUnit();
    }

    function toggleMode(defaultAmbId) {
      if (cam.mode === "OVERVIEW_2D") followAmbulance(defaultAmbId || "AMB-1");
      else setOverviewMode();
    }

    function adjustZoom(deltaY, pivotWorldX, pivotWorldY) {
      const factor = deltaY < 0 ? 1.14 : 0.88;
      const nextZoom = Math.max(cam.overviewZoom, Math.min(cam.overviewZoom * 3.4, cam.targetZoom * factor));
      cam.targetZoom = nextZoom;
      if (nextZoom <= cam.overviewZoom + 0.08) {
        cam.mode = "OVERVIEW_2D";
        cam.followedAmbId = null;
        cam.targetX = cam.worldW * 0.5;
        cam.targetY = cam.worldH * 0.5;
        cam.targetP25d = 0.0;
      } else {
        cam.targetP25d = Math.min(1.0, (nextZoom - cam.overviewZoom) / (cam.followZoom - cam.overviewZoom));
        if (cam.mode === "OVERVIEW_2D") {
          cam.mode = "FREE_25D";
          cam.targetX = pivotWorldX;
          cam.targetY = pivotWorldY;
        }
      }
    }

    function update(dtSec, ambulances) {
      const dt = Math.min(0.05, dtSec);
      const smooth = 1 - Math.exp(-6.5 * dt);
      const lookSmooth = 1 - Math.exp(-3.2 * dt);

      if (cam.mode === "FOLLOW_25D" && cam.followedAmbId) {
        const unit = ambulances.find(a => a.id === cam.followedAmbId) || ambulances[0];
        if (unit) {
          const speedMag = Math.hypot(unit.vx, unit.vy);
          const dirX = speedMag > 2 ? unit.vx / speedMag : Math.cos(unit.angle);
          const dirY = speedMag > 2 ? unit.vy / speedMag : Math.sin(unit.angle);
          cam.lookX += (dirX * 26 - cam.lookX) * lookSmooth;
          cam.lookY += (dirY * 18 - cam.lookY) * lookSmooth;
          cam.targetX = unit.x + cam.lookX;
          cam.targetY = unit.y + cam.lookY;
        }
      } else {
        const decay = Math.exp(-8.0 * dt);
        cam.lookX *= decay;
        cam.lookY *= decay;
      }

      const halfVisW = (cam.viewW * 0.5) / cam.targetZoom;
      const halfVisH = (cam.viewH * 0.5) / cam.targetZoom;
      if (halfVisW >= cam.worldW * 0.5) cam.targetX = cam.worldW * 0.5;
      else cam.targetX = Math.max(halfVisW, Math.min(cam.worldW - halfVisW, cam.targetX));

      if (halfVisH >= cam.worldH * 0.5) cam.targetY = cam.worldH * 0.5;
      else cam.targetY = Math.max(halfVisH, Math.min(cam.worldH - halfVisH, cam.targetY));

      cam.x += (cam.targetX - cam.x) * smooth;
      cam.y += (cam.targetY - cam.y) * smooth;
      cam.zoom += (cam.targetZoom - cam.zoom) * smooth;
      cam.p25d += (cam.targetP25d - cam.p25d) * smooth;

      if (Math.abs(cam.p25d - cam.targetP25d) < 0.004) cam.p25d = cam.targetP25d;
      if (Math.abs(cam.zoom - cam.targetZoom) < 0.002) cam.zoom = cam.targetZoom;
    }

    function worldToScreen(wx, wy) {
      return {
        x: (wx - cam.x) * cam.zoom + cam.viewW * 0.5,
        y: (wy - cam.y) * cam.zoom + cam.viewH * 0.5
      };
    }

    function getLetterboxMetrics(canvas) {
      const rect = canvas.getBoundingClientRect();
      const aspectCanvas = cam.viewW / cam.viewH;
      const aspectRect = rect.width / rect.height;
      let drawW = rect.width, drawH = rect.height, offX = 0, offY = 0;
      if (aspectRect > aspectCanvas) {
        drawW = rect.height * aspectCanvas;
        offX = (rect.width - drawW) * 0.5;
      } else {
        drawH = rect.width / aspectCanvas;
        offY = (rect.height - drawH) * 0.5;
      }
      return { rect, drawW, drawH, offX, offY };
    }

    function clientToCoords(canvas, clientX, clientY) {
      const m = getLetterboxMetrics(canvas);
      const sx = ((clientX - m.rect.left - m.offX) / m.drawW) * cam.viewW;
      const sy = ((clientY - m.rect.top - m.offY) / m.drawH) * cam.viewH;
      const wx = (sx - cam.viewW * 0.5) / cam.zoom + cam.x;
      const wy = (sy - cam.viewH * 0.5) / cam.zoom + cam.y;
      return { sx, sy, wx, wy, scaleX: cam.viewW / m.drawW, scaleY: cam.viewH / m.drawH };
    }

    // Generous dual-point hit-test in 960x540 screen coords
    function hitTestAmbulancePin(sx, sy, ambulances) {
      let best = null;
      let bestD = 36;
      for (let i = 0; i < ambulances.length; i++) {
        const amb = ambulances[i];
        const sp = worldToScreen(amb.x, amb.y);
        const pinY = sp.y - (1 - cam.p25d) * 24;
        const d = Math.min(Math.hypot(sx - sp.x, sy - sp.y), Math.hypot(sx - sp.x, sy - pinY));
        if (d < bestD) { bestD = d; best = amb; }
      }
      return best;
    }

    return {
      cam, setOverviewMode, followAmbulance, toggleMode, adjustZoom,
      update, worldToScreen, getLetterboxMetrics, clientToCoords, hitTestAmbulancePin
    };
  }

  root.IntelliRoute.CameraController = { createCamera };
})(window);
