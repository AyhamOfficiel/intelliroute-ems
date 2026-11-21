/**
 * asset_generator.js — Artistic Cyberpunk Building Archetypes & Strict Zero-Road-Overlap Placement
 * - Enforces generous road/sidewalk clearance mask (`edge.width * 0.5 + 11px`) so NO building
 *   ever touches a road or overlaps a moving vehicle.
 * - Assigns 8 creative artistic architectural archetypes:
 *   arcology_tower | neon_arcade | factory_sawtooth | cyber_dome |
 *   terrace_slab | skyway_twin | corner_diner | comm_relay
 */
(function (root) {
  "use strict";
  root.IntelliRoute = root.IntelliRoute || {};

  const MASK_SCALE = 2;

  function getZoneAt(map, x, y) {
    if (!map.zones || map.zones.length === 0) return "transit_market";
    let bestZone = map.zones[0].id;
    let bestScore = Infinity;
    for (let i = 0; i < map.zones.length; i++) {
      const z = map.zones[i];
      const nx = (x - z.cx) / Math.max(1, z.rx);
      const ny = (y - z.cy) / Math.max(1, z.ry);
      const d = nx * nx + ny * ny;
      if (d < bestScore) { bestScore = d; bestZone = z.id; }
    }
    return bestZone;
  }

  function createClearanceMask(map) {
    const mw = Math.ceil(map.worldW / MASK_SCALE);
    const mh = Math.ceil(map.worldH / MASK_SCALE);
    const mask = new Uint8Array(mw * mh);

    function stampDisc(wx, wy, radius, val) {
      const cx = Math.floor(wx / MASK_SCALE);
      const cy = Math.floor(wy / MASK_SCALE);
      const r = Math.ceil(radius / MASK_SCALE);
      const r2 = r * r;
      for (let dy = -r; dy <= r; dy++) {
        const py = cy + dy;
        if (py < 0 || py >= mh) continue;
        const row = py * mw;
        for (let dx = -r; dx <= r; dx++) {
          const px = cx + dx;
          if (px < 0 || px >= mw) continue;
          if (dx * dx + dy * dy <= r2) mask[row + px] = val;
        }
      }
    }

    function stampRect(wx, wy, ww, wh, pad, val) {
      const x0 = Math.max(0, Math.floor((wx - pad) / MASK_SCALE));
      const y0 = Math.max(0, Math.floor((wy - pad) / MASK_SCALE));
      const x1 = Math.min(mw - 1, Math.ceil((wx + ww + pad) / MASK_SCALE));
      const y1 = Math.min(mh - 1, Math.ceil((wy + wh + pad) / MASK_SCALE));
      for (let py = y0; py <= y1; py++) {
        const row = py * mw;
        for (let px = x0; px <= x1; px++) mask[row + px] = val;
      }
    }

    function isRectFree(wx, wy, ww, wh, pad) {
      if (wx < 12 || wy < 14 || wx + ww > map.worldW - 12 || wy + wh > map.worldH - 14) return false;
      const x0 = Math.max(0, Math.floor((wx - pad) / MASK_SCALE));
      const y0 = Math.max(0, Math.floor((wy - pad) / MASK_SCALE));
      const x1 = Math.min(mw - 1, Math.ceil((wx + ww + pad) / MASK_SCALE));
      const y1 = Math.min(mh - 1, Math.ceil((wy + wh + pad) / MASK_SCALE));
      for (let py = y0; py <= y1; py++) {
        const row = py * mw;
        for (let px = x0; px <= x1; px++) {
          if (mask[row + px] !== 0) return false;
        }
      }
      return true;
    }

    // River channel clearance
    for (let i = 1; i < map.riverPoints.length; i++) {
      const p0 = map.riverPoints[i - 1], p1 = map.riverPoints[i];
      const steps = Math.ceil(Math.hypot(p1.x - p0.x, p1.y - p0.y) / 3);
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        stampDisc(p0.x + (p1.x - p0.x) * t, p0.y + (p1.y - p0.y) * t, ((p0.w + (p1.w - p0.w) * t) * 0.5) + 12, 1);
      }
    }

    // Rail & Tram clearance
    [map.railPoints, map.tramPoints].forEach((pts, idx) => {
      const rad = idx === 0 ? 12 : 9;
      for (let i = 1; i < pts.length; i++) {
        const p0 = pts[i - 1], p1 = pts[i];
        const steps = Math.ceil(Math.hypot(p1.x - p0.x, p1.y - p0.y) / 3);
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          stampDisc(p0.x + (p1.x - p0.x) * t, p0.y + (p1.y - p0.y) * t, rad, 1);
        }
      }
    });

    // STRICT Road + Sidewalk clearance (edge.width * 0.5 + 11px!) so ZERO buildings ever touch asphalt
    map.edges.forEach(edge => {
      const clearR = edge.width * 0.5 + 11;
      for (let i = 1; i < edge.points.length; i++) {
        const p0 = edge.points[i - 1], p1 = edge.points[i];
        const steps = Math.ceil(Math.hypot(p1.x - p0.x, p1.y - p0.y) / 2.5);
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          stampDisc(p0.x + (p1.x - p0.x) * t, p0.y + (p1.y - p0.y) * t, clearR, 1);
        }
      }
    });

    map.nodes.forEach(n => {
      if (n.isRoundabout) stampDisc(n.x, n.y, (n.rOuter || 20) + 12, 1);
    });
    map.hospitals.forEach(h => stampRect(h.x - h.w * 0.5, h.y - h.d * 0.5, h.w, h.d, 10, 1));
    map.stations.forEach(s => stampRect(s.x - 14, s.y - 10, 28, 20, 8, 1));
    map.landmarks.forEach(l => stampRect(l.x - l.w * 0.5, l.y - l.d * 0.5, l.w, l.d, 7, 1));

    return { mask, mw, mh, stampDisc, stampRect, isRectFree };
  }

  function pickArchetype(zone, r) {
    if (zone === "cbd_towers") {
      if (r < 0.34) return "arcology_tower";
      if (r < 0.58) return "skyway_twin";
      if (r < 0.78) return "comm_relay";
      return "neon_arcade";
    }
    if (zone === "riverfront") {
      if (r < 0.45) return "factory_sawtooth";
      if (r < 0.72) return "terrace_slab";
      if (r < 0.88) return "comm_relay";
      return "corner_diner";
    }
    if (zone === "usthb_campus") {
      if (r < 0.45) return "cyber_dome";
      if (r < 0.75) return "arcology_tower";
      return "terrace_slab";
    }
    if (zone === "transit_market") {
      if (r < 0.48) return "neon_arcade";
      if (r < 0.72) return "corner_diner";
      if (r < 0.88) return "skyway_twin";
      return "terrace_slab";
    }
    // sorecal_slabs & cite_5_juillet
    if (r < 0.44) return "terrace_slab";
    if (r < 0.68) return "neon_arcade";
    if (r < 0.84) return "cyber_dome";
    return "corner_diner";
  }

  function generateCityAssets(map) {
    const hash2D = root.IntelliRoute.MapBuilder.hash2D;
    const T = root.IntelliRoute.Theme.current;
    const cm = createClearanceMask(map);
    const buildings = [];
    const props = [];
    const puddles = [];
    const cables = [];

    const SIGN_COLORS = [T.neonCyan, T.neonMagenta, T.neonAmber, T.neonViolet, T.neonMint, "#4CC9F0"];
    const AWNING_COLORS = ["#E62A76", "#00B4D8", "#FF7B29", "#7B2CBF", "#2EC4B6"];

    function makeBuilding(bx, by, w, d, zone, seed) {
      const r1 = hash2D(seed, 11);
      const r2 = hash2D(seed, 23);
      const r3 = hash2D(seed, 37);
      const r4 = hash2D(seed, 53);
      const r5 = hash2D(seed, 71);
      const archetype = pickArchetype(zone, hash2D(seed, 131));

      let h = 16;
      if (archetype === "arcology_tower") h = Math.round(28 + r1 * 22);
      else if (archetype === "skyway_twin") h = Math.round(24 + r1 * 18);
      else if (archetype === "comm_relay") h = Math.round(20 + r1 * 14);
      else if (archetype === "cyber_dome") h = Math.round(13 + r1 * 8);
      else if (archetype === "factory_sawtooth") h = Math.round(12 + r1 * 9);
      else if (archetype === "corner_diner") h = Math.round(10 + r1 * 6);
      else if (archetype === "neon_arcade") h = Math.round(16 + r1 * 14);
      else h = Math.round(16 + r1 * 12);

      return {
        id: "B" + buildings.length,
        x: Math.round(bx), y: Math.round(by),
        w: Math.round(w), d: Math.round(d), h: h,
        zone, archetype,
        palIdx: Math.floor(r2 * 4),
        winSeed: seed,
        awningColor: AWNING_COLORS[Math.floor(r5 * AWNING_COLORS.length)],
        neonColor: SIGN_COLORS[Math.floor(hash2D(seed, 89) * SIGN_COLORS.length)],
        neonColor2: SIGN_COLORS[Math.floor(hash2D(seed, 97) * SIGN_COLORS.length)],
        flickerPhase: Math.floor(r5 * 140),
        hasSign: r3 > 0.25
      };
    }

    // Pass 1: Edge-tangent street-front buildings (strictly behind sidewalk clearance)
    let seedCounter = 100;
    map.edges.forEach(edge => {
      const steps = Math.max(4, Math.floor(edge.lengthPx / 24));
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        const sample = root.IntelliRoute.MapBuilder.sampleEdgeAt(edge, t, false);
        const nx = -sample.ty, ny = sample.tx;
        for (let side = -1; side <= 1; side += 2) {
          seedCounter++;
          const zone = getZoneAt(map, sample.x + nx * side * 28, sample.y + ny * side * 28);
          const w = 18 + Math.floor(hash2D(seedCounter, 3) * 16);
          const d = 14 + Math.floor(hash2D(seedCounter, 7) * 10);
          const setback = edge.width * 0.5 + 13 + Math.max(w, d) * 0.5;
          const bx = Math.round(sample.x + nx * side * setback - w * 0.5);
          const by = Math.round(sample.y + ny * side * setback - d * 0.5);
          if (cm.isRectFree(bx, by, w, d, 2)) {
            cm.stampRect(bx, by, w, d, 2, 2);
            buildings.push(makeBuilding(bx, by, w, d, zone, seedCounter));
          }
        }
      }
    });

    // Pass 2: Urban block interior infill
    for (let gy = 20; gy < map.worldH - 28; gy += 20) {
      for (let gx = 20; gx < map.worldW - 28; gx += 22) {
        seedCounter++;
        const bx = gx + Math.round((hash2D(gx, gy) - 0.5) * 6);
        const by = gy + Math.round((hash2D(gy, gx) - 0.5) * 5);
        const zone = getZoneAt(map, bx + 10, by + 8);
        const w = 16 + Math.floor(hash2D(seedCounter, 5) * 16);
        const d = 12 + Math.floor(hash2D(seedCounter, 9) * 10);
        if (cm.isRectFree(bx, by, w, d, 2)) {
          cm.stampRect(bx, by, w, d, 2, 2);
          buildings.push(makeBuilding(bx, by, w, d, zone, seedCounter));
        }
      }
    }

    // Pass 3: Streetlamps, wet-asphalt reflection puddles, overhead cables
    map.edges.forEach((edge, eIdx) => {
      const lampCount = Math.max(2, Math.floor(edge.lengthPx / 42));
      for (let i = 1; i < lampCount; i++) {
        const t = i / lampCount;
        const sample = root.IntelliRoute.MapBuilder.sampleEdgeAt(edge, t, false);
        const nx = -sample.ty, ny = sample.tx;
        const side = (i + eIdx) % 2 === 0 ? 1 : -1;
        const px = Math.round(sample.x + nx * side * (edge.width * 0.5 + 4));
        const py = Math.round(sample.y + ny * side * (edge.width * 0.5 + 4));
        const lampColor = edge.highway === "motorway"
          ? T.sodiumGlow
          : ((eIdx + i) % 3 === 0 ? T.neonCyan : ((eIdx + i) % 5 === 0 ? T.neonMagenta : T.sodiumGlow));
        props.push({ type: "lamp", x: px, y: py, color: lampColor });

        if (edge.highway !== "motorway" && i % 3 === 1) {
          cables.push({
            x1: px, y1: py,
            x2: Math.round(sample.x - nx * side * (edge.width * 0.5 + 4)),
            y2: Math.round(sample.y - ny * side * (edge.width * 0.5 + 4))
          });
        }
        if (hash2D(eIdx * 31 + i, 99) > 0.45) {
          puddles.push({
            x: Math.round(sample.x + (hash2D(i, eIdx) - 0.5) * (edge.width * 0.35)),
            y: Math.round(sample.y + (hash2D(eIdx, i) - 0.5) * (edge.width * 0.35)),
            rx: 4 + Math.floor(hash2D(i, 41) * 5),
            ry: 2 + Math.floor(hash2D(eIdx, 43) * 3),
            glowColor: SIGN_COLORS[(eIdx + i) % SIGN_COLORS.length],
            phase: (eIdx * 13 + i * 7) % 60
          });
        }
      }
    });

    // Pass 4: Off-road props (trees, vending kiosks, crates, dumpsters, holo-totems, parked cars)
    for (let gy = 24; gy < map.worldH - 24; gy += 24) {
      for (let gx = 24; gx < map.worldW - 24; gx += 26) {
        const r = hash2D(gx * 7, gy * 13);
        if (r < 0.46) continue;
        if (cm.isRectFree(gx - 4, gy - 4, 8, 8, 1)) {
          const zone = getZoneAt(map, gx, gy);
          let pType = "tree";
          if (zone === "transit_market" && r > 0.58) pType = r > 0.78 ? "kiosk" : "crates";
          else if (zone === "riverfront" && r > 0.58) pType = "dumpster";
          else if (zone === "cbd_towers" && r > 0.68) pType = "holo_totem";
          else if (r > 0.74) pType = "parked_car";
          props.push({ type: pType, x: gx, y: gy, seed: gx * 31 + gy, color: SIGN_COLORS[Math.floor(r * 100) % SIGN_COLORS.length] });
        }
      }
    }

    map.landmarks.forEach(lm => {
      for (let k = 0; k < 10; k++) {
        const rx = hash2D(k * 19, lm.x) - 0.5;
        const ry = hash2D(lm.y, k * 23) - 0.5;
        props.push({
          type: "tree",
          x: Math.round(lm.x + rx * (lm.w - 14)),
          y: Math.round(lm.y + ry * (lm.d - 10)),
          seed: k * 77 + lm.x,
          color: "#1B4F54"
        });
      }
    });

    return { buildings, props, puddles, cables };
  }

  root.IntelliRoute.AssetGenerator = { getZoneAt, generateCityAssets };
})(window);
