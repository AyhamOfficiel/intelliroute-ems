/**
 * renderer_25d.js — Crisp 960x540 True-2.5D Cyberpunk Pixel-Art Renderer (Round 3 Surgical Overhaul)
 * - ZERO flawed parallax background skyline (completely removed!)
 * - Crisp 960x540 resolution so text, buildings, cars, and icons are sharp and easy to read
 * - TRUE 2.5D multi-slice sprite-stacked vehicles rotating smoothly along curved roads
 * - 8 creative artistic cyberpunk building archetypes (Arcology, Neon Arcade, Sawtooth Factory,
 *   Cyber-Dome, Terraced Slab, Twin Skyway, Corner Diner, Comm Relay)
 * - Unmistakable multi-wing Hospital Complexes with clean NUMERIC capacity badges (NO filling bars!)
 * - Explicit Destination Pins showing which ambulance is going where (AMB-1 -> SCENE / H2)
 */
(function (root) {
  "use strict";
  root.IntelliRoute = root.IntelliRoute || {};

  const VIEW_W = 960;
  const VIEW_H = 540;

  function createRenderer(canvas, map, assets) {
    canvas.width = VIEW_W;
    canvas.height = VIEW_H;
    const ctx = canvas.getContext("2d", { alpha: false });
    ctx.imageSmoothingEnabled = false;

    const hash2D = root.IntelliRoute.MapBuilder.hash2D;

    const staticCanvas = document.createElement("canvas");
    staticCanvas.width = map.worldW;
    staticCanvas.height = map.worldH;
    const sCtx = staticCanvas.getContext("2d", { alpha: false });
    sCtx.imageSmoothingEnabled = false;

    const static2DCityCanvas = document.createElement("canvas");
    static2DCityCanvas.width = map.worldW;
    static2DCityCanvas.height = map.worldH;
    const s2dCtx = static2DCityCanvas.getContext("2d", { alpha: false });
    s2dCtx.imageSmoothingEnabled = false;

    const vignetteCanvas = document.createElement("canvas");
    vignetteCanvas.width = VIEW_W;
    vignetteCanvas.height = VIEW_H;
    const vCtx = vignetteCanvas.getContext("2d");
    const vigGrad = vCtx.createRadialGradient(VIEW_W * 0.5, VIEW_H * 0.5, VIEW_H * 0.40, VIEW_W * 0.5, VIEW_H * 0.5, VIEW_W * 0.66);
    vigGrad.addColorStop(0, "rgba(0,0,0,0)");
    vigGrad.addColorStop(1, "rgba(5, 7, 18, 0.42)");
    vCtx.fillStyle = vigGrad;
    vCtx.fillRect(0, 0, VIEW_W, VIEW_H);

    const rainDrops = [];
    for (let i = 0; i < 180; i++) {
      const fg = i % 3 === 0;
      rainDrops.push({
        x: Math.floor(hash2D(i, 901) * VIEW_W),
        y: Math.floor(hash2D(i, 907) * VIEW_H),
        len: fg ? 12 + Math.floor(hash2D(i, 911) * 10) : 6 + Math.floor(hash2D(i, 911) * 6),
        spd: fg ? 7.5 + hash2D(i, 919) * 4.0 : 4.2 + hash2D(i, 919) * 2.5,
        fg: fg,
        layer: fg ? 1.4 : 0.85
      });
    }

    function drawPolyline(g, pts, width, color, dash) {
      if (!pts || pts.length < 2) return;
      g.save();
      g.beginPath();
      g.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
      g.strokeStyle = color;
      g.lineWidth = width;
      g.lineCap = "round";
      g.lineJoin = "round";
      if (dash) g.setLineDash(dash);
      g.stroke();
      g.restore();
    }

    function bakeStaticLayer() {
      const T = root.IntelliRoute.Theme.current;
      sCtx.fillStyle = "#141827";
      sCtx.fillRect(0, 0, map.worldW, map.worldH);

      for (let y = 0; y < map.worldH; y += 16) {
        for (let x = 0; x < map.worldW; x += 16) {
          const r = hash2D(x, y);
          sCtx.fillStyle = r > 0.62 ? "#1A2034" : (r < 0.28 ? "#101422" : "#161C2E");
          sCtx.fillRect(x, y, 15, 15);
        }
      }

      map.landmarks.forEach(lm => {
        const x0 = Math.round(lm.x - lm.w * 0.5), y0 = Math.round(lm.y - lm.d * 0.5);
        if (lm.type === "park") {
          sCtx.fillStyle = T.parkGrass;
          sCtx.fillRect(x0, y0, lm.w, lm.d);
          sCtx.strokeStyle = T.parkGrassLit;
          sCtx.lineWidth = 2;
          sCtx.strokeRect(x0 + 1, y0 + 1, lm.w - 2, lm.d - 2);
          sCtx.strokeStyle = T.parkPath;
          sCtx.lineWidth = 3;
          sCtx.beginPath();
          sCtx.moveTo(x0 + 4, y0 + lm.d * 0.5);
          sCtx.lineTo(x0 + lm.w - 4, y0 + lm.d * 0.5);
          sCtx.moveTo(x0 + lm.w * 0.5, y0 + 4);
          sCtx.lineTo(x0 + lm.w * 0.5, y0 + lm.d - 4);
          sCtx.stroke();
        } else if (lm.type === "campus") {
          sCtx.fillStyle = T.campusPlaza;
          sCtx.fillRect(x0, y0, lm.w, lm.d);
          sCtx.fillStyle = T.campusTile;
          for (let gx = x0 + 4; gx < x0 + lm.w - 4; gx += 10) sCtx.fillRect(gx, y0 + 4, 6, lm.d - 8);
          sCtx.strokeStyle = "#1E6070";
          sCtx.lineWidth = 2;
          sCtx.strokeRect(x0, y0, lm.w, lm.d);
        }
      });

      // Canal / River
      if (map.riverPoints && map.riverPoints.length > 1) {
        drawPolyline(sCtx, map.riverPoints, 48, "#222A40");
        drawPolyline(sCtx, map.riverPoints, 38, T.riverDeep);
        drawPolyline(sCtx, map.riverPoints, 24, T.riverMid);
      }

      // Rail & Tramway
      if (map.railPoints && map.railPoints.length > 1) {
        drawPolyline(sCtx, map.railPoints, 12, T.railBed);
        drawPolyline(sCtx, map.railPoints, 6, T.railSteel, [2, 4]);
        drawPolyline(sCtx, map.railPoints, 2, "#4F5D7A");
      }
      if (map.tramPoints && map.tramPoints.length > 1) {
        drawPolyline(sCtx, map.tramPoints, 8, T.tramTrack);
        drawPolyline(sCtx, map.tramPoints, 2, T.tramGlow, [6, 4]);
      }

      // 3-Pass Roads with Sidewalks & Bridge Decks
      map.edges.forEach(e => {
        if (e.isBridge) {
          const shadowPts = e.points.map(p => ({ x: p.x + 3, y: p.y + 5 }));
          drawPolyline(sCtx, shadowPts, e.width + 6, "rgba(3, 5, 12, 0.78)");
          drawPolyline(sCtx, e.points, e.width + 6, "#4A5C7D");
          drawPolyline(sCtx, e.points, e.width + 2, "#0B0E18");
        } else {
          drawPolyline(sCtx, e.points, e.width + 12, "#242B40");
          drawPolyline(sCtx, e.points, e.width + 4, "#0B0E18");
          drawPolyline(sCtx, e.points, e.width + 2, "#394463");
        }
      });

      map.nodes.forEach(n => {
        if (!n.isRoundabout) return;
        sCtx.fillStyle = "#242B40";
        sCtx.beginPath(); sCtx.arc(n.x, n.y, n.rOuter + 5, 0, Math.PI * 2); sCtx.fill();
        sCtx.fillStyle = "#394463";
        sCtx.beginPath(); sCtx.arc(n.x, n.y, n.rOuter + 2, 0, Math.PI * 2); sCtx.fill();
      });

      map.edges.forEach(e => {
        const col = e.highway === "motorway" ? "#1E2436" : (e.highway === "primary" ? T.asphaltMain : T.asphaltSec);
        drawPolyline(sCtx, e.points, e.width, col);
      });

      map.nodes.forEach(n => {
        if (!n.isRoundabout) return;
        sCtx.fillStyle = T.asphaltMain;
        sCtx.beginPath(); sCtx.arc(n.x, n.y, n.rOuter, 0, Math.PI * 2); sCtx.fill();
        sCtx.fillStyle = T.parkGrassLit;
        sCtx.beginPath(); sCtx.arc(n.x, n.y, n.rOuter - 8, 0, Math.PI * 2); sCtx.fill();
        sCtx.strokeStyle = T.neonCyan;
        sCtx.lineWidth = 1;
        sCtx.beginPath(); sCtx.arc(n.x, n.y, n.rOuter - 8, 0, Math.PI * 2); sCtx.stroke();
      });

      map.edges.forEach(e => {
        if (e.highway === "motorway") {
          drawPolyline(sCtx, e.points, 3, "#121622");
          drawPolyline(sCtx, e.points, 1.5, T.laneYellow);
        } else if (e.highway === "primary") {
          drawPolyline(sCtx, e.points, 1.5, T.laneDash, [5, 5]);
        } else if (e.highway === "secondary") {
          drawPolyline(sCtx, e.points, 1, "#323D57", [3, 6]);
        }
      });

      // Hospital access driveways (connects off-road hospital cleanly to its anchor road node)
      map.hospitals.forEach(h => {
        const n = map.nodeById[h.nodeId];
        if (!n) return;
        drawPolyline(sCtx, [{ x: h.x, y: h.y }, { x: n.x, y: n.y }], 6, "#28354F");
        drawPolyline(sCtx, [{ x: h.x, y: h.y }, { x: n.x, y: n.y }], 2, "rgba(0, 245, 212, 0.35)", [3, 3]);
      });

      if (assets.cables) {
        sCtx.strokeStyle = "rgba(10, 12, 22, 0.55)";
        sCtx.lineWidth = 1;
        assets.cables.forEach(cb => {
          sCtx.beginPath();
          sCtx.moveTo(cb.x1, cb.y1);
          sCtx.quadraticCurveTo((cb.x1 + cb.x2) * 0.5, (cb.y1 + cb.y2) * 0.5 + 3, cb.x2, cb.y2);
          sCtx.stroke();
        });
      }

      // Bake flat 2D overview city layer (puddles + buildings + stations + props at p25d=0)
      s2dCtx.drawImage(staticCanvas, 0, 0);
      assets.puddles.forEach(pd => {
        s2dCtx.fillStyle = "rgba(10, 20, 38, 0.72)";
        s2dCtx.beginPath();
        s2dCtx.ellipse(pd.x, pd.y, pd.rx, pd.ry, 0, 0, Math.PI * 2);
        s2dCtx.fill();
      });
      const flatList = [];
      assets.buildings.forEach(b => flatList.push({ sortY: b.y + b.d, kind: "building", data: b }));
      map.stations.forEach(s => flatList.push({ sortY: s.y + 8, kind: "station", data: s }));
      assets.props.forEach(p => flatList.push({ sortY: p.y + 1, kind: "prop", data: p }));
      flatList.sort((a, b) => a.sortY - b.sortY);
      for (let i = 0; i < flatList.length; i++) {
        const item = flatList[i];
        if (item.kind === "building") drawCyberBuilding(s2dCtx, item.data, 0, 0, T);
        else if (item.kind === "station") drawStation(s2dCtx, item.data, 0, T);
        else if (item.kind === "prop") drawProp(s2dCtx, item.data, 0, 0);
      }
    }

    bakeStaticLayer();

    // Helper: draw extruded box with crisp outline
    function drawBox(g, x, y, w, d, h, wallCol, shadeCol, roofCol, trimCol, outline) {
      const ry = y - h;
      if (h > 0) {
        g.fillStyle = wallCol;
        g.fillRect(x, y + d - h, w, h);
        g.fillStyle = shadeCol;
        g.fillRect(x + w - Math.max(2, Math.round(w * 0.16)), y + d - h, Math.max(2, Math.round(w * 0.16)), h);
        g.strokeStyle = outline;
        g.lineWidth = 1;
        g.strokeRect(x + 0.5, y + d - h + 0.5, w - 1, h - 1);
      }
      g.fillStyle = roofCol;
      g.fillRect(x, ry, w, d);
      if (trimCol) {
        g.fillStyle = trimCol;
        g.fillRect(x, ry, w, 1.5);
      }
      g.strokeStyle = outline;
      g.lineWidth = 1;
      g.strokeRect(x + 0.5, ry + 0.5, w - 1, d - 1);
    }

    // 8 Artistic Cyberpunk Building Archetypes!
    function drawCyberBuilding(g, b, p25d, tick, T) {
      const distPals = T.districts[b.zone] || T.districts.transit_market;
      const pal = distPals[b.palIdx % distPals.length];
      const hR = Math.round(b.h * p25d);
      const bx = b.x, by = b.y, bw = b.w, bd = b.d;
      const ry = by - hR;

      // Ground drop shadow
      if (hR > 1) {
        g.fillStyle = "rgba(4, 5, 12, 0.58)";
        g.fillRect(bx + 3, by + 3, bw + Math.round(hR * 0.2), bd + Math.round(hR * 0.15));
      }

      if (b.archetype === "arcology_tower") {
        // Tapered 2-tier cyberpunk megatower with glowing corner ribs & spire
        const baseH = Math.round(hR * 0.62);
        const topH = hR - baseH;
        drawBox(g, bx, by, bw, bd, baseH, pal.wall, pal.shade, pal.roof, pal.trim, T.outlineInk);
        // Vertical glowing corner ribs
        if (baseH > 4) {
          g.fillStyle = b.neonColor;
          g.fillRect(bx + 1, by + bd - baseH + 2, 1.5, baseH - 4);
          g.fillRect(bx + bw - 3, by + bd - baseH + 2, 1.5, baseH - 4);
          // Horizontal glass band windows
          g.fillStyle = pal.win;
          for (let wy = by + bd - baseH + 4; wy < by + bd - 2; wy += 4) {
            g.fillRect(bx + 4, wy, bw - 8, 1.5);
          }
        }
        // Upper stepped setback crown
        const inset = Math.max(3, Math.floor(bw * 0.2));
        drawBox(g, bx + inset, by - baseH + 2, bw - inset * 2, Math.max(6, bd - 4), topH, pal.shade, "#0D1120", pal.roof, b.neonColor, T.outlineInk);
        // Spire + blinking beacon
        const spireX = bx + Math.floor(bw * 0.5);
        g.fillStyle = "#64748B";
        g.fillRect(spireX, ry - 8, 1.5, 9);
        if ((tick + b.flickerPhase) % 44 < 22) {
          g.fillStyle = "#FF2E4C";
          g.fillRect(spireX - 0.5, ry - 9, 2.5, 2.5);
        }
      } else if (b.archetype === "neon_arcade") {
        // Layered ramen/cyber storefront with warm amber shop spill, striped awning & hanging neon blade sign
        if (p25d > 0.3) {
          g.fillStyle = "rgba(255, 174, 66, 0.18)";
          g.fillRect(bx + 1, by + bd, bw - 2, 6);
        }
        drawBox(g, bx, by, bw, bd, hR, pal.wall, pal.shade, pal.roof, b.neonColor, T.outlineInk);
        if (hR >= 7) {
          // Glowing ground-floor shop window
          g.fillStyle = "#FFD166";
          g.fillRect(bx + 2, by + bd - 4, bw - 4, 4);
          g.fillStyle = "#FF7B29";
          g.fillRect(bx + 3, by + bd - 2, bw - 6, 1.5);
          // Striped cantilevered awning
          g.fillStyle = b.awningColor;
          g.fillRect(bx, by + bd - 6, bw, 2.5);
          g.fillStyle = "#161B2E";
          for (let ax = bx + 2; ax < bx + bw - 1; ax += 4) g.fillRect(ax, by + bd - 6, 2, 2.5);
          // Upper stylized windows
          for (let wy = by + bd - hR + 3; wy < by + bd - 8; wy += 4) {
            for (let wx = bx + 3; wx < bx + bw - 4; wx += 5) {
              g.fillStyle = hash2D(wx + b.winSeed, wy) > 0.35 ? pal.win : "#0D111E";
              g.fillRect(wx, wy, 3, 2);
            }
          }
          // Hanging vertical blade sign protruding off right edge
          const on = ((tick + b.flickerPhase) % 160) > 6;
          if (on) {
            g.fillStyle = "#090B12";
            g.fillRect(bx + bw - 1, by + bd - hR + 2, 4, Math.min(hR - 4, 12));
            g.fillStyle = b.neonColor;
            g.fillRect(bx + bw, by + bd - hR + 3, 2.5, Math.min(hR - 6, 10));
          }
        }
        // Rooftop neon billboard frame
        if (hR > 4) {
          g.fillStyle = "#161E33";
          g.fillRect(bx + 2, ry - 6, bw - 4, 6);
          g.strokeStyle = b.neonColor2;
          g.strokeRect(bx + 2.5, ry - 5.5, bw - 5, 5);
          g.fillStyle = b.neonColor2;
          g.fillRect(bx + 4, ry - 4, Math.max(3, bw - 8), 2);
        }
      } else if (b.archetype === "factory_sawtooth") {
        // Industrial brutalist sawtooth roof + hazard bay door + twin smoking chimneys!
        drawBox(g, bx, by, bw, bd, hR, "#242632", "#171821", "#2F3242", "#D97724", T.outlineInk);
        // Sawtooth roof skylight ridges
        for (let sx = bx + 2; sx < bx + bw - 4; sx += 6) {
          g.fillStyle = "#3E4359";
          g.fillRect(sx, ry + 2, 4, bd - 4);
          g.fillStyle = "#FFAE42";
          g.fillRect(sx + 3, ry + 2, 1, bd - 4);
        }
        if (hR >= 6) {
          // Hazard-striped loading bay door
          g.fillStyle = "#0D101A";
          g.fillRect(bx + 3, by + bd - 5, Math.min(10, bw - 6), 5);
          g.fillStyle = "#FFB703";
          g.fillRect(bx + 3, by + bd - 6, Math.min(10, bw - 6), 1.5);
        }
        // Smokestack + animated rising dark steam puff
        const stX = bx + bw - 5;
        g.fillStyle = "#4A5168";
        g.fillRect(stX, ry - 7, 3, 8);
        const puffY = ry - 9 - ((tick + b.flickerPhase) >> 2) % 10;
        g.fillStyle = "rgba(110, 125, 155, 0.35)";
        g.fillRect(stX - 1, puffY, 5, 3);
      } else if (b.archetype === "cyber_dome") {
        // Dark octagonal/drum base topped with glowing teal glass conservatory bio-dome!
        drawBox(g, bx, by, bw, bd, Math.round(hR * 0.55), pal.wall, pal.shade, pal.roof, pal.trim, T.outlineInk);
        const dBaseY = by - Math.round(hR * 0.55);
        const dcx = bx + bw * 0.5;
        const dcy = dBaseY + bd * 0.5;
        const drx = bw * 0.42;
        const dry = bd * 0.42 + Math.round(hR * 0.35);
        g.fillStyle = "#104E5B";
        g.beginPath(); g.ellipse(dcx, dcy - 2, drx, dry, 0, Math.PI, Math.PI * 2); g.fill();
        g.fillStyle = "#1C7A8A";
        g.beginPath(); g.ellipse(dcx, dcy - 2, drx * 0.72, dry * 0.75, 0, Math.PI, Math.PI * 2); g.fill();
        // Glowing structural dome ribs
        g.strokeStyle = "#00F5D4";
        g.lineWidth = 1;
        g.beginPath(); g.ellipse(dcx, dcy - 2, drx, dry, 0, Math.PI, Math.PI * 2); g.stroke();
        g.beginPath(); g.moveTo(dcx, dcy - 2 - dry); g.lineTo(dcx, dcy - 2); g.stroke();
      } else if (b.archetype === "skyway_twin") {
        // Twin parallel towers connected by an elevated glowing neon glass skybridge!
        const gap = Math.max(4, Math.floor(bw * 0.24));
        const tw = Math.max(6, Math.floor((bw - gap) * 0.5));
        drawBox(g, bx, by, tw, bd, hR, pal.wall, pal.shade, pal.roof, b.neonColor, T.outlineInk);
        drawBox(g, bx + bw - tw, by, tw, bd, Math.round(hR * 0.85), pal.wall, pal.shade, pal.roof, b.neonColor2, T.outlineInk);
        // Glowing elevated skybridge linking the two towers
        if (hR >= 8) {
          const brY = by + bd - Math.round(hR * 0.62);
          g.fillStyle = "#162C3D";
          g.fillRect(bx + tw - 1, brY, gap + 2, 4);
          g.fillStyle = "#00F5D4";
          g.fillRect(bx + tw, brY + 1, gap, 1.5);
        }
        // Lit tower strips
        if (hR >= 6) {
          g.fillStyle = pal.win;
          for (let wy = by + bd - hR + 3; wy < by + bd - 2; wy += 4) {
            g.fillRect(bx + 2, wy, Math.max(2, tw - 4), 1.5);
            g.fillRect(bx + bw - tw + 2, wy + 2, Math.max(2, tw - 4), 1.5);
          }
        }
      } else if (b.archetype === "corner_diner") {
        // Low-rise glowing cyber diner with wrap-around neon roof rim & bright warm counter windows
        drawBox(g, bx, by, bw, bd, hR, "#2B1E36", "#1C1224", "#3B284A", b.neonColor, T.outlineInk);
        // Wrap-around glowing neon roof tube
        g.strokeStyle = b.neonColor;
        g.lineWidth = 1.5;
        g.strokeRect(bx + 1.5, ry + 1.5, bw - 3, bd - 3);
        if (hR >= 5) {
          g.fillStyle = "#FFE082";
          g.fillRect(bx + 2, by + bd - 4, bw - 4, 3);
          g.fillStyle = b.awningColor;
          g.fillRect(bx + 1, by + bd - 6, bw - 2, 2);
        }
      } else if (b.archetype === "comm_relay") {
        // Armored data relay hub + tall lattice comms mast + glowing dishes
        drawBox(g, bx, by, bw, bd, Math.round(hR * 0.5), "#1D2436", "#121724", "#28324A", "#3A86FF", T.outlineInk);
        const topY = by - Math.round(hR * 0.5);
        const mx = bx + Math.floor(bw * 0.5);
        // Lattice mast
        g.strokeStyle = "#64748B";
        g.lineWidth = 1.2;
        g.beginPath();
        g.moveTo(mx - 3, topY + bd * 0.5);
        g.lineTo(mx, topY - 12 * p25d);
        g.lineTo(mx + 3, topY + bd * 0.5);
        g.stroke();
        // Glowing cyan dish & blinking red top beacon
        g.fillStyle = "#00F5D4";
        g.fillRect(mx - 4, topY - 6 * p25d, 3, 3);
        if ((tick + b.flickerPhase) % 36 < 18) {
          g.fillStyle = "#FF2E4C";
          g.fillRect(mx - 1, topY - 13 * p25d, 2.5, 2.5);
        }
      } else {
        // terrace_slab: Brutalist residential slab with terraced balconies, fire-escape & rooftop water tank
        drawBox(g, bx, by, bw, bd, hR, pal.wall, pal.shade, pal.roof, pal.trim, T.outlineInk);
        if (hR >= 7) {
          for (let wy = by + bd - hR + 3; wy < by + bd - 2; wy += 4) {
            // Balcony rail
            g.fillStyle = pal.shade;
            g.fillRect(bx + 1, wy + 2, bw - 2, 1);
            for (let wx = bx + 2; wx < bx + bw - 3; wx += 4) {
              if (hash2D(wx + b.winSeed, wy * 3) > 0.42) {
                g.fillStyle = pal.win;
                g.fillRect(wx, wy, 2, 2);
              }
            }
          }
          // Exterior zigzag fire-escape on left side
          g.strokeStyle = "#64748B";
          g.lineWidth = 0.8;
          g.beginPath();
          for (let fy = by + bd - hR + 3; fy < by + bd - 2; fy += 5) {
            g.moveTo(bx + 1, fy); g.lineTo(bx + 4, fy + 3);
          }
          g.stroke();
        }
        // Rooftop cylindrical water tank + dish
        g.fillStyle = "#4A5A78";
        g.fillRect(bx + 3, ry + 3, 6, 5);
        g.fillStyle = "#7B8EB0";
        g.fillRect(bx + 4, ry + 2, 4, 2);
      }
    }

    // Unmistakable Multi-Wing White & Cobalt Medical Hospital Complex
    function drawHospitalBuilding(g, h, p25d, tick, T) {
      const hR = Math.round(h.h * p25d);
      const bx = Math.round(h.x - h.w * 0.5);
      const by = Math.round(h.y - h.d * 0.5);

      // Glowing cyan-white medical plaza apron
      g.fillStyle = "rgba(0, 245, 212, 0.16)";
      g.fillRect(bx - 5, by - 4, h.w + 10, h.d + 8);
      g.strokeStyle = "rgba(0, 245, 212, 0.55)";
      g.lineWidth = 1;
      g.strokeRect(bx - 4.5, by - 3.5, h.w + 9, h.d + 7);

      // Left & Right medical wings (stepped lower) + Tall central glass atrium tower
      const wingW = Math.round(h.w * 0.34);
      const wingH = Math.round(hR * 0.65);
      drawBox(g, bx, by + 2, wingW, h.d - 2, wingH, "#CBD5E1", "#94A3B8", "#E2E8F0", "#00F5D4", T.outlineInk);
      drawBox(g, bx + h.w - wingW, by + 2, wingW, h.d - 2, wingH, "#CBD5E1", "#94A3B8", "#E2E8F0", "#00F5D4", T.outlineInk);

      // Central tall atrium tower
      const midX = bx + Math.round(h.w * 0.24);
      const midW = Math.round(h.w * 0.52);
      drawBox(g, midX, by, midW, h.d, hR, "#E2E8F0", "#94A3B8", "#F8FAFC", "#FF2A55", T.outlineInk);

      // Glowing teal glass atrium strips on facade
      if (hR >= 6) {
        g.fillStyle = "#0EA5E9";
        for (let wy = by + h.d - hR + 4; wy < by + h.d - 2; wy += 4) {
          g.fillRect(midX + 3, wy, midW - 6, 2);
        }
      }

      // Roof crimson medical cross + pulsing beacon
      const ry = by - hR;
      const cx = Math.round(midX + midW * 0.5);
      const cy = Math.round(ry + h.d * 0.5);
      g.fillStyle = "#FF2A55";
      g.fillRect(cx - 6, cy - 2, 12, 4);
      g.fillRect(cx - 2, cy - 6, 4, 12);

      // Helipad circle on left wing roof
      if (h.totalBays >= 5) {
        const hx = bx + Math.round(wingW * 0.5);
        const hy = by + 2 - wingH + Math.round((h.d - 2) * 0.5);
        g.strokeStyle = "#00F5D4";
        g.lineWidth = 1;
        g.beginPath(); g.arc(hx, hy, 5, 0, Math.PI * 2); g.stroke();
      }
    }

    function drawStation(g, s, p25d, T) {
      const hR = Math.round(11 * p25d);
      const bx = s.x - 12, by = s.y - 8;
      drawBox(g, bx, by, 24, 16, hR, T.stationWall, "#1F141A", T.stationRoof, T.stationTrim, T.outlineInk);
      if (hR >= 5) {
        g.fillStyle = "#FFAE42";
        g.fillRect(bx + 3, by + 16 - 5, 7, 5);
        g.fillRect(bx + 14, by + 16 - 5, 7, 5);
      }
    }

    function drawProp(g, p, p25d, tick) {
      const hS = 0.35 + 0.65 * p25d;
      if (p.type === "lamp") {
        g.save();
        g.globalAlpha = 0.22;
        g.fillStyle = p.color;
        g.fillRect(p.x - 1, p.y + 1, 3, 2);
        g.fillRect(p.x, p.y + 4, 2, 2);
        g.restore();
        const postH = Math.round(9 * hS);
        g.fillStyle = "#3E4C66";
        g.fillRect(p.x, p.y - postH, 1, postH);
        g.fillStyle = p.color;
        g.fillRect(p.x - 1, p.y - postH - 1, 3, 2);
      } else if (p.type === "tree") {
        const sway = Math.round(Math.sin(tick * 0.05 + (p.seed || 0)) * 0.8);
        g.fillStyle = "rgba(4, 6, 12, 0.5)";
        g.fillRect(p.x - 3, p.y, 7, 3);
        g.fillStyle = "#2E2326";
        g.fillRect(p.x, p.y - Math.round(4 * hS), 2, Math.round(4 * hS));
        g.fillStyle = "#102E34";
        g.fillRect(p.x - 4 + sway, p.y - Math.round(9 * hS), 9, 6);
        g.fillStyle = "#1C4D52";
        g.fillRect(p.x - 3 + sway, p.y - Math.round(10 * hS), 6, 4);
      } else if (p.type === "kiosk") {
        const kh = Math.round(7 * hS);
        g.fillStyle = "#262038";
        g.fillRect(p.x - 4, p.y - kh, 8, kh + 3);
        g.fillStyle = p.color;
        g.fillRect(p.x - 4, p.y - kh, 8, 2);
        g.fillStyle = "#FFE082";
        g.fillRect(p.x - 2, p.y - kh + 3, 4, 3);
      } else if (p.type === "crates") {
        g.fillStyle = "#4F3B2B"; g.fillRect(p.x - 3, p.y - 3, 4, 4);
        g.fillStyle = "#6B4E37"; g.fillRect(p.x + 1, p.y - 2, 3, 3);
      } else if (p.type === "holo_totem") {
        const th = Math.round(11 * hS);
        g.fillStyle = "#1E273B"; g.fillRect(p.x - 2, p.y - 2, 4, 4);
        if (tick % 30 < 26) { g.fillStyle = p.color; g.fillRect(p.x - 2, p.y - th, 4, th - 2); }
      } else if (p.type === "dumpster") {
        g.fillStyle = "#22333B"; g.fillRect(p.x - 3, p.y - 3, 6, 4);
        g.fillStyle = "#354F52"; g.fillRect(p.x - 3, p.y - 4, 6, 1);
      } else if (p.type === "parked_car") {
        g.fillStyle = "#090B12"; g.fillRect(p.x - 5, p.y - 3, 10, 6);
        g.fillStyle = "#3D4A6B"; g.fillRect(p.x - 4, p.y - 2, 8, 4);
        g.fillStyle = "#5B6D99"; g.fillRect(p.x - 2, p.y - 3, 4, 2);
      }
    }

    function drawPixelBarrier(g, bx, by, flashOn) {
      // Pixel-art construction barrier with brown posts, yellow/black hazard stripes, and twin red beacons
      const px = Math.round(bx), py = Math.round(by);
      // Drop shadow
      g.fillStyle = "rgba(4, 6, 12, 0.55)";
      g.fillRect(px - 10, py + 4, 20, 3);
      // Wooden legs / posts (#261C18 outline, #7C4A21 body, #A46632 highlight)
      g.fillStyle = "#261C18";
      g.fillRect(px - 8, py - 5, 4, 11);
      g.fillRect(px + 4, py - 5, 4, 11);
      g.fillStyle = "#7C4A21";
      g.fillRect(px - 7, py - 4, 2, 9);
      g.fillRect(px + 5, py - 4, 2, 9);
      g.fillStyle = "#A46632";
      g.fillRect(px - 7, py - 4, 1, 7);
      g.fillRect(px + 5, py - 4, 1, 7);

      // Lower crossbeam with diagonal yellow/black stripes
      g.fillStyle = "#261C18";
      g.fillRect(px - 6, py + 1, 12, 3);
      for (let sx = -5; sx < 5; sx += 2) {
        g.fillStyle = ((sx + 6) % 4 === 0) ? "#F59E0B" : "#1F242D";
        g.fillRect(px + sx, py + 1, 2, 2);
      }

      // Main upper hazard beam (yellow/black diagonal stripes + top highlight)
      g.fillStyle = "#261C18";
      g.fillRect(px - 10, py - 5, 20, 6);
      for (let sx = -9; sx < 9; sx += 2) {
        const isYellow = ((sx + 10) % 4 === 0);
        g.fillStyle = isYellow ? "#F59E0B" : "#1F242D";
        g.fillRect(px + sx, py - 4, 2, 4);
        if (isYellow) {
          g.fillStyle = "#FDE047";
          g.fillRect(px + sx, py - 4, 2, 1);
        }
      }

      // Twin red beacon lights mounted on top of the posts
      [-6, 6].forEach((lx, idx) => {
        const lit = idx === 0 ? flashOn : !flashOn;
        g.fillStyle = "#261C18";
        g.fillRect(px + lx - 2, py - 9, 4, 4);
        g.fillStyle = "#7C4A21";
        g.fillRect(px + lx - 1, py - 6, 2, 1);
        g.fillStyle = lit ? "#FF2A55" : "#881337";
        g.fillRect(px + lx - 1, py - 8, 2, 2);
        if (lit) {
          g.fillStyle = "#FFFFFF";
          g.fillRect(px + lx - 1, py - 8, 1, 1);
          g.fillStyle = "rgba(255, 42, 85, 0.35)";
          g.beginPath(); g.arc(px + lx, py - 7, 4.5, 0, Math.PI * 2); g.fill();
        }
      });
    }

    function drawObstacle(g, obs, tick) {
      const ox = Math.round(obs.x), oy = Math.round(obs.y);
      if (obs.type === "crash") {
        // Multi-frame animated pixel-art explosion (shockwave ring + ash smoke + fireball core)
        const f = Math.floor(tick / 6) % 4;
        const p = 2;

        // Expanding pixel shockwave ring
        const ringR = 11 + f * 3;
        g.strokeStyle = f < 2 ? "rgba(250, 204, 21, 0.85)" : "rgba(249, 115, 22, 0.55)";
        g.lineWidth = f === 0 ? 2.2 : 1.5;
        g.setLineDash([4, 3]);
        g.beginPath(); g.arc(ox, oy, ringR, 0, Math.PI * 2); g.stroke();
        g.setLineDash([]);

        // Dark ash/charcoal smoke clusters around base & top
        const smokeOffsets = [
          [-9 - f, 2], [-5, 5 + (f % 2)], [4 + f, 4], [8 + f, -1],
          [-7 - (f % 2), -6 - f], [5 + (f % 2), -7 - f], [0, 6 + (f % 2)]
        ];
        smokeOffsets.forEach(([sx, sy], i) => {
          g.fillStyle = i % 2 === 0 ? "#2B2625" : "#4A4341";
          g.fillRect(ox + sx - p, oy + sy - p, p * 2, p * 2);
          if (f >= 2) {
            g.fillStyle = "#6E6560";
            g.fillRect(ox + sx, oy + sy - p, p, p);
          }
        });

        // Outer crimson-red fire pixels
        const redBlocks = [
          [-7, -3], [5, -3], [-6, 1], [4, 1], [-3, -7], [1, -7], [-2, 3], [2, 3]
        ];
        g.fillStyle = "#B91C1C";
        redBlocks.forEach(([rx, ry]) => {
          const jx = f % 2 === 0 ? 0 : (rx < 0 ? -1 : 1);
          g.fillRect(ox + rx + jx, oy + ry - (f === 1 ? 1 : 0), p * 2, p * 2);
        });

        // Mid orange fireball cluster
        const orangeBlocks = [
          [-5, -4], [1, -4], [-4, 0], [0, 0], [-2, -5], [-1, 1]
        ];
        g.fillStyle = f % 2 === 0 ? "#F97316" : "#FB923C";
        orangeBlocks.forEach(([fx, fy]) => {
          g.fillRect(ox + fx, oy + fy - (f === 1 ? 1 : 0), p * 2, p * 2);
        });

        // Bright yellow/white hot explosion core
        const coreSize = f === 0 ? 7 : (f === 1 ? 8 : (f === 2 ? 6 : 5));
        g.fillStyle = "#FACC15";
        g.fillRect(ox - Math.floor(coreSize / 2), oy - Math.floor(coreSize / 2) - 1, coreSize, coreSize);
        g.fillStyle = "#FEF08A";
        g.fillRect(ox - 2, oy - 3, 4, 4);
        if (f < 2) {
          g.fillStyle = "#FFFFFF";
          g.fillRect(ox - 1, oy - 2, 2, 2);
        }
      } else {
        // Multiple staggered pixel-art construction barriers across the closed road
        const flashOn = Math.floor(tick / 10) % 2 === 0;
        const ang = obs.angle || 0;
        const nx = -Math.sin(ang), ny = Math.cos(ang);
        const tx = Math.cos(ang), ty = Math.sin(ang);
        drawPixelBarrier(g, ox - nx * 8 - tx * 5, oy - ny * 8 - ty * 5, flashOn);
        drawPixelBarrier(g, ox + nx * 8 + tx * 4, oy + ny * 8 + ty * 4, !flashOn);
        drawPixelBarrier(g, ox, oy + 2, flashOn);
      }
    }

    // TRUE 2.5D Multi-Slice Sprite-Stacked Vehicle (rotates smoothly along curve tangent + vertical 3D slices!)
    function drawVehicle(g, v, p25d, tick, T) {
      const vx = v.x, vy = v.y;
      const ang = v.angle || 0;
      const len = v.isAmbulance ? 14 : (v.isTruck ? 12 : 9.5);
      const wid = v.isAmbulance ? 7.5 : (v.isTruck ? 6.5 : 5.4);
      const sliceStep = 1.15 * (0.25 + 0.75 * p25d); // vertical extrusion per slice

      // Helper to draw one rotated slice shifted upward by z pixels
      function drawSlice(z, slLen, slWid, fill, stroke, offsetX) {
        g.save();
        g.translate(vx, vy - z);
        g.rotate(ang);
        g.fillStyle = fill;
        g.fillRect(-slLen * 0.5 + (offsetX || 0), -slWid * 0.5, slLen, slWid);
        if (stroke) {
          g.strokeStyle = stroke;
          g.lineWidth = 0.8;
          g.strokeRect(-slLen * 0.5 + (offsetX || 0), -slWid * 0.5, slLen, slWid);
        }
        g.restore();
      }

      if (v.isGhost) {
        // Semi-transparent crimson stacked silhouette for Naive counterfactual Ghost-Twin
        g.save();
        g.globalAlpha = 0.52;
        drawSlice(0, len, wid, "rgba(255,42,133,0.35)", "#FF85B3");
        drawSlice(sliceStep * 2, len, wid, "#FF2A85", "#FF85B3");
        drawSlice(sliceStep * 4, len * 0.72, wid * 0.85, "#FF5C9E", null, -1);
        g.restore();
        return;
      }

      // Slice 0: Ground Contact Shadow
      drawSlice(-0.8, len + 1.5, wid + 1.5, "rgba(3, 4, 10, 0.58)");

      if (v.isAmbulance) {
        // Directional twin headlight cone on wet asphalt
        g.save();
        g.translate(vx, vy);
        g.rotate(ang);
        g.fillStyle = "rgba(254, 240, 138, 0.22)";
        g.beginPath(); g.moveTo(len * 0.45, -3); g.lineTo(28, -10); g.lineTo(28, 10); g.lineTo(len * 0.45, 3); g.closePath(); g.fill();
        g.restore();

        // Alternating red/cyan siren light pool on wet asphalt
        const strobeRed = (tick >> 2) % 2 === 0;
        g.fillStyle = strobeRed ? "rgba(255, 42, 85, 0.30)" : "rgba(0, 245, 212, 0.30)";
        g.beginPath(); g.arc(vx, vy, 13, 0, Math.PI * 2); g.fill();

        // Slice 1: Dark Tires & Undercarriage
        drawSlice(sliceStep * 0.5, len - 1, wid + 0.6, "#0B0E17");
        // Slice 2: Lower Chassis + Red EMS Side Stripe
        drawSlice(sliceStep * 1.5, len, wid, "#CBD5E1", "#090B12");
        drawSlice(sliceStep * 2.2, len, wid, "#E2E8F0");
        // Slice 3: Red EMS Waist Stripe + Headlights/Taillights
        drawSlice(sliceStep * 2.8, len, wid, "#FF2A55");
        // Slice 4: Upper Box Body & Angled Dark Front Windshield
        drawSlice(sliceStep * 3.8, len * 0.96, wid * 0.94, "#F8FAFC", "#090B12");
        drawSlice(sliceStep * 4.2, 2.8, wid * 0.82, "#0F172A", null, len * 0.28); // windshield
        // Slice 5: Pure-White Roof Cap + Red Medical Cross + 3D Alternating Strobe Bar
        const roofZ = sliceStep * 5.0;
        g.save();
        g.translate(vx, vy - roofZ);
        g.rotate(ang);
        g.fillStyle = "#FFFFFF";
        g.fillRect(-len * 0.46, -wid * 0.44, len * 0.86, wid * 0.88);
        g.strokeStyle = "#090B12";
        g.lineWidth = 0.8;
        g.strokeRect(-len * 0.46, -wid * 0.44, len * 0.86, wid * 0.88);
        // Red medical cross on rear roof
        g.fillStyle = "#FF2A55";
        g.fillRect(-len * 0.28, -1.0, 4.5, 2.0);
        g.fillRect(-len * 0.28 + 1.25, -2.25, 2.0, 4.5);
        // Alternating red/cyan 3D roof lightbar on cab
        g.fillStyle = strobeRed ? "#FF2E4C" : "#00F5D4";
        g.fillRect(len * 0.14, -wid * 0.36, 2.2, wid * 0.72);
        // Bright headlights & tail lights
        g.fillStyle = "#FEF08A";
        g.fillRect(len * 0.42, -wid * 0.35, 1.2, 1.5);
        g.fillRect(len * 0.42, wid * 0.35 - 1.5, 1.2, 1.5);
        g.restore();
      } else {
        const pal = T.civCars[v.palIdx % T.civCars.length];
        // Slice 1: Dark tires
        drawSlice(sliceStep * 0.5, len - 1, wid + 0.4, "#0B0E17");
        // Slice 2: Lower body chassis
        drawSlice(sliceStep * 1.5, len, wid, pal.shade, "#090B12");
        drawSlice(sliceStep * 2.3, len, wid, pal.body);
        // Slice 3: Stepped Cabin + Dark Glass
        drawSlice(sliceStep * 3.3, len * 0.62, wid * 0.84, "#0F172A", null, -0.4);
        // Slice 4: Roof cap
        drawSlice(sliceStep * 4.0, len * 0.48, wid * 0.78, pal.roof, "#090B12", -0.6);
        // Headlights / Brake lights
        g.save();
        g.translate(vx, vy - sliceStep * 2.0);
        g.rotate(ang);
        g.fillStyle = v.braking ? "#FF1E42" : "#FEF08A";
        const lx = v.braking ? -len * 0.5 : len * 0.44;
        g.fillRect(lx, -wid * 0.32, 1.4, 1.4);
        g.fillRect(lx, wid * 0.32 - 1.4, 1.4, 1.4);
        g.restore();
      }
    }

    function drawTram(g, tram) {
      const pts = map.tramPoints;
      if (!pts || pts.length < 2) return;
      const scaled = tram.t * (pts.length - 1);
      const idx = Math.min(pts.length - 2, Math.floor(scaled));
      const frac = scaled - idx;
      const p0 = pts[idx], p1 = pts[idx + 1];
      const tx = p0.x + (p1.x - p0.x) * frac, ty = p0.y + (p1.y - p0.y) * frac;
      g.save();
      g.translate(tx, ty);
      g.rotate(Math.atan2(p1.y - p0.y, p1.x - p0.x));
      g.fillStyle = "rgba(0, 245, 212, 0.24)"; g.fillRect(-16, -5, 32, 10);
      g.fillStyle = "#1E293B"; g.fillRect(-14, -3, 28, 6);
      g.fillStyle = "#00F5D4"; g.fillRect(-12, -2, 24, 1);
      g.fillStyle = "#FFE082"; for (let wx = -10; wx <= 8; wx += 5) g.fillRect(wx, 0, 3, 2);
      g.restore();
    }

    // Crisp Screen-Space NUMERIC Hospital Badges (NO filling bars!)
    function drawHospitalScreenOverlays(camObj, engine) {
      const cam = camObj.cam;
      const tick = engine.state.tick;
      const viewLayerMode = engine.state.viewLayerMode;

      map.hospitals.forEach(h => {
        const sp = camObj.worldToScreen(h.x, h.y - h.d * 0.5 - h.h * cam.p25d);
        if (sp.x < -50 || sp.x > VIEW_W + 50 || sp.y < 36 || sp.y > VIEW_H - 18) return;
        const load = engine.state.hospitalLoads[h.id];
        if (!load) return;

        const cx = Math.round(sp.x);
        const cy = Math.round(sp.y) - 10;
        const effOcc = load.physicalOccupied + load.shadowReserved;
        const isFull = effOcc >= h.totalBays;
        const naiveOvr = load.naiveOccupied > h.totalBays;

        const cardW = viewLayerMode === "DUEL" ? 132 : 112;
        const cardH = 30;
        const bx = cx - Math.floor(cardW * 0.5);
        const by = cy - cardH;

        ctx.fillStyle = "rgba(8, 12, 24, 0.94)";
        ctx.fillRect(bx, by, cardW, cardH);
        ctx.strokeStyle = isFull ? "#FF9F1C" : "#00F5D4";
        ctx.lineWidth = 1.2;
        ctx.strokeRect(bx + 0.5, by + 0.5, cardW - 1, cardH - 1);

        // Mini glowing red cross
        ctx.fillStyle = "#FF2A55";
        ctx.fillRect(bx + 5, by + 6, 7, 2.2);
        ctx.fillRect(bx + 7.4, by + 3.6, 2.2, 7);

        // Crisp 10px hospital name
        ctx.font = "bold 10px monospace";
        ctx.textAlign = "left";
        ctx.fillStyle = "#F8FAFC";
        ctx.fillText(h.id + " " + h.shortName, bx + 16, by + 11);

        // Pure NUMERIC bed capacity readout (NO progress bars!)
        ctx.font = "bold 10px monospace";
        ctx.fillStyle = isFull ? "#FF9F1C" : "#00F5D4";
        const orText = "OR " + effOcc + "/" + h.totalBays;
        ctx.fillText(orText, bx + 6, by + 24);

        if (viewLayerMode !== "ADAPTIVE") {
          ctx.fillStyle = naiveOvr && (tick % 18 < 9) ? "#FFFFFF" : "#FF2A85";
          const naText = "NAIVE " + load.naiveOccupied + "/" + h.totalBays + (naiveOvr ? "!" : "");
          ctx.fillText(naText, bx + 52, by + 24);
        }
      });

      // Obvious Hospital Drop-off Halo & Floating "+1 DELIVERED" Pill
      (engine.state.dropoffPopups || []).forEach(pop => {
        const sp = camObj.worldToScreen(pop.x, pop.y);
        if (sp.x < -80 || sp.x > VIEW_W + 80 || sp.y < 36 || sp.y > VIEW_H - 18) return;
        const progress = 1 - pop.ttl / 100;
        const alpha = Math.max(0, Math.min(1, pop.ttl / 25));
        const px = Math.round(sp.x);
        const py = Math.round(sp.y - 36 - progress * 22);

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = "#38EF7D";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(Math.round(sp.x), Math.round(sp.y), 14 + progress * 22, 0, Math.PI * 2);
        ctx.stroke();

        const pw = 148, ph = 18;
        const bx = px - Math.floor(pw * 0.5);
        ctx.fillStyle = "rgba(6, 20, 16, 0.95)";
        ctx.fillRect(bx, py, pw, ph);
        ctx.strokeStyle = "#38EF7D";
        ctx.lineWidth = 1.2;
        ctx.strokeRect(bx + 0.5, py + 0.5, pw - 1, ph - 1);
        ctx.font = "bold 9px monospace";
        ctx.textAlign = "center";
        ctx.fillStyle = "#38EF7D";
        ctx.fillText(pop.text, px, py + 12);
        ctx.restore();
      });
    }

    // Pixel-art SOS pinpoint sprite for active emergency scenes
    function drawPixelSosPin(px, py, bob, tick) {
      const x = px - 9;
      const y = py - 28 + bob;
      const blink = (tick % 24) < 12;
      const bg = blink ? "#FF2A55" : "#FF6B1A";
      // Pixel teardrop/shield silhouette (18x20)
      ctx.fillStyle = "#080B18";
      ctx.fillRect(x + 2, y, 14, 14);
      ctx.fillRect(x, y + 2, 18, 10);
      ctx.fillRect(x + 4, y + 14, 10, 3);
      ctx.fillRect(x + 7, y + 17, 4, 3);
      // Inner fill
      ctx.fillStyle = bg;
      ctx.fillRect(x + 3, y + 1, 12, 12);
      ctx.fillRect(x + 1, y + 3, 16, 8);
      ctx.fillRect(x + 5, y + 13, 8, 3);
      ctx.fillRect(x + 8, y + 16, 2, 3);
      // White pixel '!' / SOS beacon inside pin
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(x + 8, y + 3, 2, 6);
      ctx.fillRect(x + 8, y + 11, 2, 2);
    }

    // Explicit Destination Pins showing WHICH ambulance is going there!
    function drawDestinationPins(camObj, engine) {
      const tick = engine.state.tick;
      engine.state.ambulances.forEach(amb => {
        if (!amb.destX || !amb.destY || amb.phase === "IDLE" || amb.phase === "DROPOFF") return;
        const sp = camObj.worldToScreen(amb.destX, amb.destY);
        if (sp.x < 16 || sp.x > VIEW_W - 16 || sp.y < 36 || sp.y > VIEW_H - 20) return;
        const isScene = amb.phase === "TO_SCENE" || amb.phase === "TRIAGE";
        const col = isScene ? "#FF2A55" : "#00F5D4";
        const px = Math.round(sp.x), py = Math.round(sp.y);
        const bob = Math.round(Math.sin(tick * 0.12 + amb.index) * 2.5);

        // Pulsing target ring on road/destination
        const r = 8 + ((tick >> 1) % 10);
        ctx.strokeStyle = col;
        ctx.lineWidth = isScene ? 1.8 : 1.4;
        ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.stroke();

        if (isScene) {
          drawPixelSosPin(px, py, bob, tick);
        }

        // Destination flag pill showing WHICH ambulance is coming here
        const label = isScene ? ("SOS! " + amb.id) : (amb.id + " > " + amb.targetHospitalId);
        const pw = isScene ? 76 : 82, ph = 16;
        const bx = px - Math.floor(pw * 0.5);
        const by = py + 10 + bob;

        ctx.fillStyle = "rgba(8, 10, 22, 0.94)";
        ctx.fillRect(bx, by, pw, ph);
        ctx.strokeStyle = col;
        ctx.lineWidth = 1;
        ctx.strokeRect(bx + 0.5, by + 0.5, pw - 1, ph - 1);

        ctx.font = "bold 9px monospace";
        ctx.textAlign = "center";
        ctx.fillStyle = col;
        ctx.fillText(label, px, by + 11);
      });
    }

    function drawObstacleScreenBadges(camObj, engine) {
      const cam = camObj.cam;
      if (cam.p25d > 0.65) return;
      const BADGE_META = {
        crash:    { txt: "BLAST",   col: "#FF5A1F" },
        collapse: { txt: "BLOCKED", col: "#F59E0B" }
      };
      Object.keys(engine.state.obstaclesByEdge).forEach(k => {
        const obs = engine.state.obstaclesByEdge[k];
        const sp = camObj.worldToScreen(obs.x, obs.y);
        if (sp.x < 16 || sp.x > VIEW_W - 16 || sp.y < 36 || sp.y > VIEW_H - 20) return;
        const m = BADGE_META[obs.type] || BADGE_META.crash;
        const px = Math.round(sp.x), py = Math.round(sp.y);

        ctx.fillStyle = m.col;
        ctx.beginPath();
        ctx.moveTo(px, py - 7); ctx.lineTo(px + 7, py); ctx.lineTo(px, py + 7); ctx.lineTo(px - 7, py);
        ctx.closePath(); ctx.fill();

        ctx.fillStyle = "rgba(8, 10, 20, 0.94)";
        ctx.fillRect(px - 24, py - 24, 48, 14);
        ctx.strokeStyle = m.col;
        ctx.lineWidth = 1;
        ctx.strokeRect(px - 23.5, py - 23.5, 47, 13);
        ctx.font = "bold 9px monospace";
        ctx.textAlign = "center";
        ctx.fillStyle = m.col;
        ctx.fillText(m.txt, px, py - 14);
      });
    }

    // Crisp Pop-Out Clickable Ambulance Pin Badges in 2D Overview
    function drawAmbulancePins(camObj, engine) {
      const cam = camObj.cam;
      const tick = engine.state.tick;

      engine.state.ambulances.forEach(amb => {
        const sp = camObj.worldToScreen(amb.x, amb.y);
        if (sp.x < -30 || sp.x > VIEW_W + 30 || sp.y < -30 || sp.y > VIEW_H + 30) return;
        const isFollowed = cam.followedAmbId === amb.id && cam.mode === "FOLLOW_25D";
        const px = Math.round(sp.x), py = Math.round(sp.y);

        if (cam.p25d < 0.72) {
          const pulse = 11 + ((tick >> 2) % 12);
          const accent = amb.reroutedCount > 0 ? "#FF9F1C" : "#00F5D4";
          ctx.strokeStyle = accent;
          ctx.globalAlpha = 0.65;
          ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(px, py, pulse, 0, Math.PI * 2); ctx.stroke();
          ctx.globalAlpha = 1.0;

          const bob = Math.round(Math.sin(tick * 0.09 + amb.index * 1.4) * 2);
          const pw = 76, ph = 20;
          const bx = px - Math.floor(pw * 0.5);
          const by = py - 36 + bob;

          ctx.fillStyle = accent;
          ctx.beginPath();
          ctx.moveTo(px - 4, by + ph); ctx.lineTo(px + 4, by + ph); ctx.lineTo(px, py - 4);
          ctx.closePath(); ctx.fill();

          ctx.fillStyle = "#080C18";
          ctx.fillRect(bx, by, pw, ph);
          ctx.strokeStyle = accent;
          ctx.lineWidth = 1.4;
          ctx.strokeRect(bx + 0.5, by + 0.5, pw - 1, ph - 1);

          // Red medical cross glyph
          ctx.fillStyle = "#FF2A55";
          ctx.fillRect(bx + 5, by + 8.5, 7, 2.5);
          ctx.fillRect(bx + 7.2, by + 6.3, 2.5, 7);

          ctx.font = "bold 10px monospace";
          ctx.textAlign = "left";
          ctx.fillStyle = "#FFFFFF";
          ctx.fillText(amb.id, bx + 15, by + 13);
          ctx.fillStyle = accent;
          ctx.fillText(amb.targetHospitalId || "", bx + 53, by + 13);
        } else if (isFollowed) {
          const bob = Math.round(Math.sin(tick * 0.12) * 2);
          ctx.fillStyle = "#00F5D4";
          ctx.fillRect(px - 5, py - 30 + bob, 10, 2);
          ctx.fillRect(px - 3, py - 28 + bob, 6, 2);
          ctx.fillRect(px - 1, py - 26 + bob, 2, 2);
        }
      });
    }

    function drawFollowMinimap(cam, engine) {
      if (cam.p25d < 0.35) return;
      const alpha = Math.min(0.94, (cam.p25d - 0.35) / 0.5);
      const mw = 160, mh = 90;
      const mx = VIEW_W - mw - 12, my = VIEW_H - mh - 42;
      const sx = mw / map.worldW, sy = mh / map.worldH;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = "rgba(9, 12, 24, 0.92)";
      ctx.fillRect(mx, my - 15, mw, mh + 15);
      ctx.strokeStyle = "#2D3B5E";
      ctx.lineWidth = 1;
      ctx.strokeRect(mx + 0.5, my - 14.5, mw - 1, mh + 14);

      ctx.font = "bold 9px monospace";
      ctx.textAlign = "left";
      ctx.fillStyle = "#00F5D4";
      ctx.fillText("TACTICAL RADAR", mx + 6, my - 4);

      if (map.riverPoints && map.riverPoints.length > 1) {
        ctx.strokeStyle = "#1B4F6C"; ctx.lineWidth = 3;
        ctx.beginPath();
        map.riverPoints.forEach((p, i) => {
          if (i === 0) ctx.moveTo(mx + p.x * sx, my + p.y * sy);
          else ctx.lineTo(mx + p.x * sx, my + p.y * sy);
        });
        ctx.stroke();
      }
      ctx.strokeStyle = "#33415C"; ctx.lineWidth = 1;
      map.edges.forEach(e => {
        const a = e.points[0], b = e.points[e.points.length - 1];
        ctx.beginPath(); ctx.moveTo(mx + a.x * sx, my + a.y * sy); ctx.lineTo(mx + b.x * sx, my + b.y * sy); ctx.stroke();
      });

      map.hospitals.forEach(h => {
        ctx.fillStyle = "#FF2A55";
        ctx.fillRect(Math.round(mx + h.x * sx) - 2, Math.round(my + h.y * sy) - 2, 4, 4);
      });
      engine.state.ambulances.forEach(a => {
        ctx.fillStyle = a.id === cam.followedAmbId ? "#FFFFFF" : "#00F5D4";
        ctx.fillRect(Math.round(mx + a.x * sx) - 2, Math.round(my + a.y * sy) - 2, 4, 4);
      });

      const visW = (VIEW_W / cam.zoom) * sx;
      const visH = (VIEW_H / cam.zoom) * sy;
      ctx.strokeStyle = "#FF9F1C";
      ctx.lineWidth = 1.2;
      ctx.strokeRect(mx + cam.x * sx - visW * 0.5, my + cam.y * sy - visH * 0.5, visW, visH);
      ctx.restore();
    }

    function render(camObj, engine, hoveredEdgeIdx) {
      const T = root.IntelliRoute.Theme.current;
      const cam = camObj.cam;
      const tick = engine.state.tick;
      const viewLayerMode = engine.state.viewLayerMode;

      ctx.fillStyle = T.groundDark;
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);

      ctx.save();
      ctx.translate(VIEW_W * 0.5, VIEW_H * 0.5);
      ctx.scale(cam.zoom, cam.zoom);
      ctx.translate(-cam.x, -cam.y);

      const isFlatOverview = cam.p25d <= 0.02;
      ctx.drawImage(isFlatOverview ? static2DCityCanvas : staticCanvas, 0, 0);

      if (map.riverPoints) {
        for (let i = 1; i < map.riverPoints.length; i++) {
          const p = map.riverPoints[i];
          const wave = ((tick + i * 17) % 40) - 20;
          ctx.fillStyle = "rgba(0, 245, 212, 0.24)";
          ctx.fillRect(Math.round(p.x - 6), Math.round(p.y + wave * 0.5), 12, 2);
        }
      }

      const halfW = (VIEW_W * 0.5) / cam.zoom + 80;
      const halfH = (VIEW_H * 0.5) / cam.zoom + 80;
      const minX = cam.x - halfW, maxX = cam.x + halfW;
      const minY = cam.y - halfH, maxY = cam.y + halfH;

      if (!isFlatOverview) {
        for (let i = 0; i < assets.puddles.length; i++) {
          const pd = assets.puddles[i];
          if (pd.x < minX || pd.x > maxX || pd.y < minY || pd.y > maxY) continue;
          ctx.fillStyle = "rgba(10, 20, 38, 0.72)";
          ctx.beginPath(); ctx.ellipse(pd.x, pd.y, pd.rx, pd.ry, 0, 0, Math.PI * 2); ctx.fill();
          const ph = (tick + pd.phase) % 45;
          if (ph < 22) {
            ctx.fillStyle = pd.glowColor; ctx.globalAlpha = 0.26;
            ctx.fillRect(pd.x - 2, pd.y, 4, 1); ctx.globalAlpha = 1.0;
          }
          if (ph < 9 && cam.p25d > 0.4) {
            ctx.strokeStyle = "rgba(160, 220, 255, 0.35)"; ctx.lineWidth = 0.8;
            ctx.beginPath(); ctx.ellipse(pd.x, pd.y, 1 + ph * 0.4, 0.7 + ph * 0.25, 0, 0, Math.PI * 2); ctx.stroke();
          }
        }
      }

      if (hoveredEdgeIdx !== null && map.edges[hoveredEdgeIdx]) {
        const he = map.edges[hoveredEdgeIdx];
        const hasObs = !!engine.state.obstaclesByEdge[hoveredEdgeIdx];
        drawPolyline(ctx, he.points, he.width + 4, hasObs ? "rgba(56, 239, 125, 0.55)" : "rgba(255, 159, 28, 0.55)");
      }

      // Active Route Polylines
      engine.state.ambulances.forEach(a => {
        if (!a.pathEdges || a.pathIdx >= a.pathEdges.length) return;
        const isFocus = cam.followedAmbId === a.id;
        for (let k = a.pathIdx; k < a.pathEdges.length; k++) {
          const e = map.edges[a.pathEdges[k].edgeIndex];
          drawPolyline(ctx, e.points, isFocus ? 3.5 : 2.2, isFocus ? "rgba(0, 245, 212, 0.90)" : "rgba(0, 245, 212, 0.45)");
        }
      });

      drawTram(ctx, engine.state.tram);

      // Frustum-culled Painter's Y-Sorted Entities
      const drawList = [];
      if (!isFlatOverview) {
        assets.buildings.forEach(b => {
          if (b.x + b.w < minX || b.x > maxX || b.y + b.d < minY || b.y - b.h > maxY) return;
          drawList.push({ sortY: b.y + b.d, kind: "building", data: b });
        });
        map.stations.forEach(s => drawList.push({ sortY: s.y + 8, kind: "station", data: s }));
        assets.props.forEach(p => {
          if (p.x < minX || p.x > maxX || p.y < minY || p.y > maxY) return;
          drawList.push({ sortY: p.y + 1, kind: "prop", data: p });
        });
      }
      map.hospitals.forEach(h => drawList.push({ sortY: h.y + h.d * 0.5 + 2, kind: "hospital", data: h }));
      Object.keys(engine.state.obstaclesByEdge).forEach(k => {
        const obs = engine.state.obstaclesByEdge[k];
        drawList.push({ sortY: obs.y + 4, kind: "obstacle", data: obs });
      });
      engine.state.civilians.forEach(c => {
        if (c.x < minX || c.x > maxX || c.y < minY || c.y > maxY) return;
        drawList.push({ sortY: c.y + 2, kind: "vehicle", data: c });
      });
      for (let i = 0; i < engine.state.ambulances.length; i++) {
        const a = engine.state.ambulances[i];
        a.isAmbulance = true;
        a.isGhost = false;
        drawList.push({ sortY: a.y + 3, kind: "vehicle", data: a });
      }

      drawList.sort((a, b) => a.sortY - b.sortY);
      for (let i = 0; i < drawList.length; i++) {
        const item = drawList[i];
        if (item.kind === "building") drawCyberBuilding(ctx, item.data, cam.p25d, tick, T);
        else if (item.kind === "hospital") drawHospitalBuilding(ctx, item.data, cam.p25d, tick, T);
        else if (item.kind === "station") drawStation(ctx, item.data, cam.p25d, T);
        else if (item.kind === "prop") drawProp(ctx, item.data, cam.p25d, tick);
        else if (item.kind === "obstacle") drawObstacle(ctx, item.data, tick);
        else if (item.kind === "vehicle") drawVehicle(ctx, item.data, cam.p25d, tick, T);
      }

      ctx.restore();

      // 2-Layer Slanted Rain Pass (NO flawed parallax skyline!)
      ctx.save();
      const camDriftX = cam.x * 0.55, camDriftY = cam.y * 0.55;
      ctx.lineWidth = 1.2;
      for (let pass = 0; pass < 2; pass++) {
        const isFg = pass === 1;
        ctx.strokeStyle = isFg ? "rgba(155, 220, 255, 0.30)" : "rgba(110, 165, 210, 0.14)";
        ctx.beginPath();
        for (let i = 0; i < rainDrops.length; i++) {
          const r = rainDrops[i];
          if (r.fg !== isFg) continue;
          const rx = ((r.x - tick * 1.8 * r.layer - camDriftX * r.layer) % VIEW_W + VIEW_W) % VIEW_W;
          const ry = ((r.y + tick * r.spd * r.layer - camDriftY * r.layer) % VIEW_H + VIEW_H) % VIEW_H;
          ctx.moveTo(rx, ry);
          ctx.lineTo(rx - 3, ry + r.len);
        }
        ctx.stroke();
      }
      ctx.restore();

      // Subtle Edge Vignette (pre-baked offscreen)
      ctx.drawImage(vignetteCanvas, 0, 0);

      // Crisp Screen-Space Tactical Overlays (Obstacle Badges -> Destination Pins -> Hospital Numbers -> Ambulance Pins -> Minimap)
      drawObstacleScreenBadges(camObj, engine);
      if (viewLayerMode !== "NAIVE") drawDestinationPins(camObj, engine);
      drawHospitalScreenOverlays(camObj, engine);
      if (viewLayerMode !== "NAIVE") drawAmbulancePins(camObj, engine);
      drawFollowMinimap(cam, engine);
    }

    return { VIEW_W, VIEW_H, bakeStaticLayer, render };
  }

  root.IntelliRoute.Renderer25D = { VIEW_W, VIEW_H, createRenderer };
})(window);
