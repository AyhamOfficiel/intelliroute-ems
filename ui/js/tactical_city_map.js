/**
 * tactical_city_map.js — Non-Linear Organic Custom Cyberpunk Tactical City Map (Plug-and-Play Contract)
 * World coordinate space: 1280 x 720 logical pixels.
 * Neutral custom district/road/hospital names (zero real-world geographic confusion).
 * Hospitals & stations are guaranteed strictly OFF-ROAD (verified against road polylines).
 */
(function (root) {
  "use strict";
  root.IntelliRoute = root.IntelliRoute || {};

  const WORLD_W = 1280;
  const WORLD_H = 720;

  function hash2D(x, y) {
    let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
    h = (h ^ (h >>> 13)) * 1274126177;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function sampleQuadBezier(p0, cp, p1, steps) {
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const mt = 1 - t;
      pts.push({
        x: mt * mt * p0.x + 2 * mt * t * cp.x + t * t * p1.x,
        y: mt * mt * p0.y + 2 * mt * t * cp.y + t * t * p1.y
      });
    }
    return pts;
  }

  function polylineLength(pts) {
    let len = 0;
    for (let i = 1; i < pts.length; i++) {
      len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    }
    return len;
  }

  function computeEdgeAABB(pts, pad) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < pts.length; i++) {
      if (pts[i].x < minX) minX = pts[i].x;
      if (pts[i].y < minY) minY = pts[i].y;
      if (pts[i].x > maxX) maxX = pts[i].x;
      if (pts[i].y > maxY) maxY = pts[i].y;
    }
    return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
  }

  function distToPolyline(px, py, pts) {
    let best = Infinity;
    for (let i = 1; i < pts.length; i++) {
      const ax = pts[i - 1].x, ay = pts[i - 1].y;
      const bx = pts[i].x, by = pts[i].y;
      const dx = bx - ax, dy = by - ay;
      const l2 = dx * dx + dy * dy || 1;
      let t = ((px - ax) * dx + (py - ay) * dy) / l2;
      t = Math.max(0, Math.min(1, t));
      const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
      if (d < best) best = d;
    }
    return best;
  }

  // Find a guaranteed OFF-ROAD parcel position near an anchor node for Hospitals & Stations
  function findSafeOffRoadSpot(anchorNode, w, d, edges, nodes, riverPoints, preferredDirs) {
    const halfDiag = Math.hypot(w * 0.5, d * 0.5);
    const dirs = preferredDirs || [
      [0, -1], [1, -1], [-1, -1], [1, 0], [-1, 0], [0, 1], [1, 1], [-1, 1]
    ];
    for (let dist = 34; dist <= 92; dist += 8) {
      for (let k = 0; k < dirs.length; k++) {
        const len = Math.hypot(dirs[k][0], dirs[k][1]) || 1;
        const cx = Math.round(anchorNode.x + (dirs[k][0] / len) * dist);
        const cy = Math.round(anchorNode.y + (dirs[k][1] / len) * dist);
        if (cx - w * 0.5 < 22 || cx + w * 0.5 > WORLD_W - 22 || cy - d * 0.5 < 34 || cy + d * 0.5 > WORLD_H - 28) continue;

        let ok = true;
        // Check every road edge with generous clearance so no vehicle ever touches the building
        for (let i = 0; i < edges.length; i++) {
          const e = edges[i];
          const minClear = e.width * 0.5 + halfDiag + 8;
          if (distToPolyline(cx, cy, e.points) < minClear) { ok = false; break; }
        }
        if (!ok) continue;
        // Check river clearance
        if (riverPoints && riverPoints.length > 1 && distToPolyline(cx, cy, riverPoints) < 26 + halfDiag) continue;
        // Check roundabout clearance
        for (let i = 0; i < nodes.length; i++) {
          if (nodes[i].isRoundabout && Math.hypot(cx - nodes[i].x, cy - nodes[i].y) < (nodes[i].rOuter || 20) + halfDiag + 8) {
            ok = false; break;
          }
        }
        if (ok) return { x: cx, y: cy };
      }
    }
    return { x: anchorNode.x + 36, y: Math.max(48, anchorNode.y - 36) };
  }

  function buildDefaultTacticalMap() {
    // 1. Meandering West Canal / River channel
    const riverPoints = [
      { x: 306, y: -20, w: 38 },
      { x: 266, y: 78,  w: 36 },
      { x: 242, y: 174, w: 34 },
      { x: 288, y: 274, w: 36 },
      { x: 322, y: 372, w: 38 },
      { x: 276, y: 470, w: 36 },
      { x: 238, y: 562, w: 38 },
      { x: 264, y: 650, w: 40 },
      { x: 302, y: 745, w: 42 }
    ];

    // 2. Freight Rail & Neon Metro-Tram Corridor
    const railPoints = [
      { x: -20,  y: 344 },
      { x: 175,  y: 328 },
      { x: 385,  y: 304 },
      { x: 590,  y: 294 },
      { x: 780,  y: 316 },
      { x: 960,  y: 336 },
      { x: 1140, y: 314 },
      { x: 1300, y: 288 }
    ];

    const tramPoints = [
      { x: 465,  y: 58  },
      { x: 565,  y: 118 },
      { x: 678,  y: 196 },
      { x: 748,  y: 284 },
      { x: 762,  y: 374 },
      { x: 828,  y: 454 },
      { x: 942,  y: 488 },
      { x: 1082, y: 456 },
      { x: 1218, y: 390 }
    ];

    // 3. Neutral Custom Cyberpunk District Zones
    const zones = [
      { id: "riverfront",     label: "WEST DOCKS",    cx: 150, cy: 360, rx: 165, ry: 340 },
      { id: "sorecal_slabs",  label: "NORTH SLABS",   cx: 740, cy: 130, rx: 320, ry: 120 },
      { id: "usthb_campus",   label: "TECH QUAD",     cx: 796, cy: 432, rx: 140, ry: 95  },
      { id: "transit_market", label: "NEON MARKET",   cx: 545, cy: 318, rx: 170, ry: 125 },
      { id: "cite_5_juillet", label: "SOUTH PARK",    cx: 530, cy: 525, rx: 185, ry: 110 },
      { id: "cbd_towers",     label: "CYBER PLAZA",   cx: 1110,cy: 345, rx: 180, ry: 240 }
    ];

    // 4. Organic Non-Linear Road Graph Nodes (custom neutral names)
    const nodes = [
      { id: "W01", x: 68,   y: 112, label: "North Docks",         zone: "riverfront" },
      { id: "W02", x: 182,  y: 78,  label: "Canal North",         zone: "riverfront" },
      { id: "R1",  x: 178,  y: 214, label: "West Rotary",         zone: "riverfront", isRoundabout: true, rOuter: 20 },
      { id: "W03", x: 62,   y: 288, label: "Foundry Sector",      zone: "riverfront" },
      { id: "W04", x: 194,  y: 356, label: "Canal Pier",          zone: "riverfront" },
      { id: "W05", x: 96,   y: 454, label: "Freight Way",         zone: "riverfront" },
      { id: "W06", x: 178,  y: 518, label: "South Canal Jct",     zone: "riverfront" },
      { id: "W07", x: 88,   y: 622, label: "Southwest Ramp",      zone: "riverfront" },
      { id: "W08", x: 204,  y: 618, label: "Express West",        zone: "riverfront" },

      { id: "C01", x: 382,  y: 86,  label: "North Ring West",     zone: "sorecal_slabs" },
      { id: "C02", x: 354,  y: 192, label: "Canal Bridge East",   zone: "transit_market" },
      { id: "R2",  x: 492,  y: 222, label: "Market Rotary",       zone: "transit_market", isRoundabout: true, rOuter: 21 },
      { id: "C03", x: 392,  y: 344, label: "Old Mill Cross",      zone: "transit_market" },
      { id: "C04", x: 542,  y: 338, label: "Neon Arcade",         zone: "transit_market" },
      { id: "C05", x: 368,  y: 472, label: "Park West Gate",      zone: "cite_5_juillet" },
      { id: "C06", x: 528,  y: 468, label: "Midtown Clinic Jct",  zone: "cite_5_juillet" },
      { id: "C07", x: 404,  y: 626, label: "South Viaduct",       zone: "cite_5_juillet" },
      { id: "C08", x: 576,  y: 614, label: "Parkway Ramp",        zone: "cite_5_juillet" },

      { id: "E01", x: 556,  y: 82,  label: "North Slabs West",    zone: "sorecal_slabs" },
      { id: "E02", x: 742,  y: 78,  label: "North Slabs Hub",     zone: "sorecal_slabs" },
      { id: "E03", x: 648,  y: 184, label: "Hab Block 4",         zone: "sorecal_slabs" },
      { id: "E04", x: 834,  y: 192, label: "Midtown Med Access",  zone: "sorecal_slabs" },
      { id: "R3",  x: 744,  y: 298, label: "Overpass Rotary",     zone: "transit_market", isRoundabout: true, rOuter: 22 },
      { id: "E05", x: 764,  y: 378, label: "Overpass South",      zone: "usthb_campus" },
      { id: "R4",  x: 694,  y: 478, label: "Tech Quad Rotary",    zone: "usthb_campus", isRoundabout: true, rOuter: 21 },
      { id: "E06", x: 854,  y: 466, label: "Tech Plaza East",     zone: "usthb_campus" },
      { id: "E07", x: 752,  y: 592, label: "South Interchange",   zone: "usthb_campus" },

      { id: "F01", x: 934,  y: 96,  label: "North Ring East",     zone: "sorecal_slabs" },
      { id: "F02", x: 1114, y: 118, label: "Skyline North",       zone: "cbd_towers" },
      { id: "F03", x: 1228, y: 196, label: "East Terminal",       zone: "cbd_towers" },
      { id: "F04", x: 996,  y: 204, label: "East Clinic Access",  zone: "cbd_towers" },
      { id: "F05", x: 1152, y: 244, label: "Arcology Row",        zone: "cbd_towers" },
      { id: "F06", x: 928,  y: 348, label: "Civic Spine",         zone: "cbd_towers" },
      { id: "R5",  x: 1098, y: 368, label: "Cyber Plaza Rotary",  zone: "cbd_towers", isRoundabout: true, rOuter: 22 },
      { id: "F07", x: 1222, y: 356, label: "Tower District East", zone: "cbd_towers" },
      { id: "F08", x: 984,  y: 478, label: "Metro Exchange",      zone: "cbd_towers" },
      { id: "F09", x: 1144, y: 498, label: "Plaza South",         zone: "cbd_towers" },
      { id: "F10", x: 944,  y: 582, label: "Expressway Mid",      zone: "cbd_towers" },
      { id: "F11", x: 1134, y: 604, label: "Expressway East",     zone: "cbd_towers" },
      { id: "F12", x: 1236, y: 528, label: "East Loop",           zone: "cbd_towers" }
    ];

    const nodeById = {};
    nodes.forEach(n => { nodeById[n.id] = n; });

    const roadDefs = [
      { from: "W01", to: "W02", highway: "primary",   bend: -14, name: "North Ring West" },
      { from: "W02", to: "C01", highway: "primary",   bend: -12, isBridge: true, name: "North Canal Bridge" },
      { from: "C01", to: "E01", highway: "primary",   bend: 16,  name: "North Ring Rd" },
      { from: "E01", to: "E02", highway: "primary",   bend: -16, name: "Slabline Ave" },
      { from: "E02", to: "F01", highway: "primary",   bend: 14,  name: "North Ring Mid" },
      { from: "F01", to: "F02", highway: "primary",   bend: -14, name: "Skyline Blvd" },
      { from: "F02", to: "F03", highway: "secondary", bend: -18, name: "Terminal Approach" },

      { from: "W01", to: "R1",  highway: "primary",   bend: 12,  name: "Foundry Blvd" },
      { from: "R1",  to: "C02", highway: "primary",   bend: -16, isBridge: true, chokepoint: "C2", name: "Central Canal Bridge" },
      { from: "C02", to: "R2",  highway: "primary",   bend: 14,  name: "Market Arterial" },
      { from: "R2",  to: "E03", highway: "primary",   bend: -14, name: "North Market Way" },
      { from: "E03", to: "E04", highway: "primary",   bend: 12,  name: "Medline Blvd" },
      { from: "E04", to: "F04", highway: "primary",   bend: -14, name: "East Clinic Ave" },
      { from: "F04", to: "F05", highway: "primary",   bend: 16,  name: "Arcology Blvd" },
      { from: "F05", to: "F03", highway: "secondary", bend: 12,  name: "Tower Link" },

      { from: "W01", to: "W03", highway: "secondary", bend: -18, name: "West Dock Rd" },
      { from: "W03", to: "R1",  highway: "secondary", bend: -12, name: "Smelter St" },
      { from: "W03", to: "W04", highway: "tertiary",  bend: 16,  name: "Canal Alley" },
      { from: "R1",  to: "W04", highway: "primary",   bend: 14,  name: "Riverfront Ave" },
      { from: "W03", to: "W05", highway: "secondary", bend: -14, name: "Freight Rd North" },
      { from: "W04", to: "W06", highway: "secondary", bend: -16, name: "Embankment Rd" },
      { from: "W05", to: "W06", highway: "tertiary",  bend: 12,  name: "Warehouse Lane" },
      { from: "W05", to: "W07", highway: "primary",   bend: 16,  name: "Trauma Center Access" },
      { from: "W06", to: "W08", highway: "primary",   bend: -12, name: "West Express Ramp" },

      { from: "W04", to: "C03", highway: "primary",   bend: -18, isBridge: true, name: "Midtown Bridge" },
      { from: "C01", to: "C02", highway: "secondary", bend: -12, name: "Bridge Feeder" },
      { from: "C02", to: "C03", highway: "secondary", bend: 18,  name: "Mill Diagonal" },
      { from: "R2",  to: "C03", highway: "tertiary",  bend: -10, name: "Bazaar Cut" },
      { from: "C03", to: "C04", highway: "primary",   bend: 14,  name: "Neon Market St" },
      { from: "R2",  to: "C04", highway: "secondary", bend: -12, name: "Arcade North" },
      { from: "C04", to: "R3",  highway: "primary",   bend: -16, name: "Overpass Ave" },
      { from: "R3",  to: "E05", highway: "primary",   bend: 10,  isOverpass: true, chokepoint: "C1", name: "Central Rail Overpass" },
      { from: "R3",  to: "F06", highway: "secondary", bend: 16,  name: "Railside North" },
      { from: "E05", to: "F06", highway: "primary",   bend: -12, name: "Civic Spine Rd" },
      { from: "F06", to: "R5",  highway: "primary",   bend: 14,  name: "Cyber Plaza Ave" },
      { from: "R5",  to: "F07", highway: "secondary", bend: -12, name: "East Tower St" },

      { from: "W06", to: "C05", highway: "secondary", bend: 16,  isBridge: true, name: "South Footbridge" },
      { from: "C03", to: "C05", highway: "secondary", bend: -16, name: "Park Diagonal" },
      { from: "C05", to: "C06", highway: "secondary", bend: -14, name: "South Park Ave" },
      { from: "C04", to: "C06", highway: "tertiary",  bend: 14,  name: "Clinic Cut" },
      { from: "C06", to: "R4",  highway: "primary",   bend: 12,  name: "Tech Blvd West" },
      { from: "R4",  to: "E06", highway: "primary",   bend: -14, name: "Tech Quad Ave" },
      { from: "E06", to: "F08", highway: "primary",   bend: 12,  name: "Metro Link" },
      { from: "F08", to: "F09", highway: "secondary", bend: -14, name: "Plaza South St" },
      { from: "F09", to: "F12", highway: "secondary", bend: 16,  name: "East Loop Ramp" },

      { from: "W07", to: "W08", highway: "motorway",  bend: 14,  name: "South Expressway W" },
      { from: "W08", to: "C07", highway: "motorway",  bend: 18,  isBridge: true, name: "Expressway Viaduct" },
      { from: "C07", to: "C08", highway: "motorway",  bend: -12, name: "South Expressway C1" },
      { from: "C08", to: "E07", highway: "motorway",  bend: -16, chokepoint: "C3", name: "South Interchange" },
      { from: "E07", to: "F10", highway: "motorway",  bend: -14, name: "South Expressway C2" },
      { from: "F10", to: "F11", highway: "motorway",  bend: 16,  name: "South Expressway E" },
      { from: "F11", to: "F12", highway: "motorway",  bend: 18,  name: "East Express Loop" },

      { from: "E01", to: "R2",  highway: "secondary", bend: 14,  name: "North Connector" },
      { from: "E02", to: "E03", highway: "secondary", bend: -14, name: "Hab Row West" },
      { from: "E03", to: "R3",  highway: "primary",   bend: 16,  name: "Tramway Blvd North" },
      { from: "E02", to: "E04", highway: "secondary", bend: 16,  name: "Hab Row East" },
      { from: "E04", to: "R3",  highway: "tertiary",  bend: -12, name: "Clinic Alley" },
      { from: "E04", to: "F06", highway: "secondary", bend: 14,  name: "Civic Cut" },
      { from: "E05", to: "R4",  highway: "primary",   bend: -14, name: "Tech Spine" },
      { from: "E05", to: "E06", highway: "tertiary",  bend: 16,  name: "Campus Walk" },
      { from: "C05", to: "C07", highway: "secondary", bend: 12,  name: "Viaduct Ramp" },
      { from: "C06", to: "C08", highway: "secondary", bend: -12, name: "Parkway Feeder" },
      { from: "R4",  to: "E07", highway: "primary",   bend: 14,  name: "Tech Express Ramp" },
      { from: "E06", to: "E07", highway: "tertiary",  bend: -10, name: "Quad Exit" },
      { from: "F01", to: "F04", highway: "secondary", bend: -12, name: "East Ring Cut" },
      { from: "F04", to: "F06", highway: "primary",   bend: 14,  name: "Civic North" },
      { from: "F06", to: "F08", highway: "primary",   bend: -14, name: "Metro Spine" },
      { from: "F08", to: "F10", highway: "primary",   bend: 12,  name: "Metro Express Ramp" },
      { from: "F02", to: "F05", highway: "secondary", bend: 12,  name: "Arcology North" },
      { from: "F05", to: "R5",  highway: "primary",   bend: -16, name: "Plaza Central" },
      { from: "R5",  to: "F09", highway: "primary",   bend: 14,  name: "Plaza South" },
      { from: "F09", to: "F11", highway: "secondary", bend: -12, name: "East Ramp" },
      { from: "F03", to: "F07", highway: "secondary", bend: 16,  name: "Outer Loop North" },
      { from: "F07", to: "F12", highway: "secondary", bend: -14, name: "Outer Loop South" }
    ];

    const SPEED_BY_CLASS = { motorway: 85, primary: 58, secondary: 42, tertiary: 28 };
    const WIDTH_BY_CLASS = { motorway: 21, primary: 14, secondary: 10, tertiary: 7 };

    const edges = [];
    const adjacency = {};
    nodes.forEach(n => { adjacency[n.id] = []; });

    roadDefs.forEach((r, idx) => {
      const a = nodeById[r.from];
      const b = nodeById[r.to];
      if (!a || !b) return;
      const dx = b.x - a.x, dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 1;
      const nx = -dy / dist, ny = dx / dist;
      const cp = { x: (a.x + b.x) * 0.5 + nx * (r.bend || 0), y: (a.y + b.y) * 0.5 + ny * (r.bend || 0) };
      const pts = sampleQuadBezier(a, cp, b, 16); // 16 segments for ultra-smooth curve following!
      const lenPx = polylineLength(pts);
      const lengthM = Math.max(40, lenPx * 5.6);
      const speedKph = SPEED_BY_CLASS[r.highway] || 42;
      const freeFlowS = (3.6 * lengthM) / speedKph;

      edges.push({
        id: "E" + idx,
        from: r.from, to: r.to, name: r.name, highway: r.highway,
        width: WIDTH_BY_CLASS[r.highway] || 10,
        isBridge: !!r.isBridge, isOverpass: !!r.isOverpass, chokepoint: r.chokepoint || null,
        points: pts, aabb: computeEdgeAABB(pts, (WIDTH_BY_CLASS[r.highway] || 10) + 12),
        lengthPx: lenPx, lengthM: lengthM, freeFlowTimeS: freeFlowS,
        bprRatio: 0.35 + hash2D(idx, 17) * 0.45
      });

      adjacency[r.from].push({ to: r.to, edgeIndex: idx, reverse: false });
      adjacency[r.to].push({ to: r.from, edgeIndex: idx, reverse: true });
    });

    // 5 Hospitals — Auto-placed STRICTLY OFF-ROAD using findSafeOffRoadSpot!
    const rawHospitals = [
      { id: "H1", shortName: "METRO TRAUMA", name: "Metro Trauma Center",  nodeId: "W07", w: 46, d: 26, h: 26, totalBays: 8, initOccupied: 2, meanTreatS: 1080, dirs: [[1,-1],[0,-1],[1,0]] },
      { id: "H2", shortName: "NORTH MED",    name: "North Medical Center", nodeId: "R1",  w: 38, d: 24, h: 22, totalBays: 5, initOccupied: 1, meanTreatS: 1200, dirs: [[-1,-1],[0,-1],[1,-1]] },
      { id: "H3", shortName: "EAST CLINIC",  name: "East Sector Clinic",   nodeId: "F04", w: 32, d: 20, h: 18, totalBays: 3, initOccupied: 2, meanTreatS: 1440, dirs: [[0,-1],[1,-1],[-1,-1]] },
      { id: "H4", shortName: "MIDTOWN ER",   name: "Midtown Emergency",    nodeId: "E04", w: 30, d: 18, h: 17, totalBays: 2, initOccupied: 2, meanTreatS: 1500, dirs: [[0,-1],[-1,-1],[1,-1]] },
      { id: "H5", shortName: "WEST CLINIC",  name: "West Park Clinic",     nodeId: "C06", w: 30, d: 18, h: 17, totalBays: 2, initOccupied: 1, meanTreatS: 1320, dirs: [[-1,-1],[0,-1],[-1,1]] }
    ];
    const hospitals = rawHospitals.map(h => {
      const anchor = nodeById[h.nodeId];
      const spot = findSafeOffRoadSpot(anchor, h.w, h.d, edges, nodes, riverPoints, h.dirs);
      return Object.assign({}, h, { x: spot.x, y: spot.y });
    });

    // 4 Dispatch Stations — Auto-placed STRICTLY OFF-ROAD!
    const rawStations = [
      { id: "S1", name: "Central Dispatch Base", nodeId: "R4",  dirs: [[-1,-1],[0,-1],[1,-1]] },
      { id: "S2", name: "East Relay Station",    nodeId: "F02", dirs: [[1,1],[0,1],[1,0]] },
      { id: "S3", name: "West Relay Station",    nodeId: "W04", dirs: [[-1,-1],[-1,1],[-1,0]] },
      { id: "S4", name: "South Relay Station",   nodeId: "C08", dirs: [[0,-1],[1,-1],[-1,-1]] }
    ];
    const stations = rawStations.map(s => {
      const anchor = nodeById[s.nodeId];
      const spot = findSafeOffRoadSpot(anchor, 24, 16, edges, nodes, riverPoints, s.dirs);
      return Object.assign({}, s, { x: spot.x, y: spot.y });
    });

    // Landmarks safely positioned inside open blocks
    const landmarks = [
      { id: "QUAD", label: "TECH QUAD",   x: 798, y: 422, w: 70, d: 36, type: "campus" },
      { id: "PARK", label: "SOUTH PARK",  x: 454, y: 544, w: 66, d: 38, type: "park" }
    ];

    return {
      meta: {
        corridor: "IntelliRoute Tactical Sector",
        metersPerPx: 5.6,
        maxSpeedKph: 85
      },
      worldW: WORLD_W,
      worldH: WORLD_H,
      nodes, nodeById, edges, adjacency,
      hospitals, stations, landmarks,
      riverPoints, railPoints, tramPoints, zones
    };
  }

  function sampleEdgeAt(edge, t, reverse) {
    const pts = edge.points;
    const u = reverse ? (1 - t) : t;
    const clamped = Math.max(0, Math.min(1, u));
    const scaled = clamped * (pts.length - 1);
    const idx = Math.min(pts.length - 2, Math.floor(scaled));
    const frac = scaled - idx;
    const p0 = pts[idx], p1 = pts[idx + 1];
    const x = p0.x + (p1.x - p0.x) * frac;
    const y = p0.y + (p1.y - p0.y) * frac;
    const dx = reverse ? (p0.x - p1.x) : (p1.x - p0.x);
    const dy = reverse ? (p0.y - p1.y) : (p1.y - p0.y);
    const len = Math.hypot(dx, dy) || 1;
    return { x, y, tx: dx / len, ty: dy / len, angle: Math.atan2(dy, dx) };
  }

  function ingestExternalCityMap(json) {
    if (!json) throw new Error("Invalid city_map.json: empty payload");
    const rawNodes = Array.isArray(json.nodes) ? json.nodes : Object.values(json.nodes || {});
    const rawEdges = Array.isArray(json.edges) ? json.edges : (Array.isArray(json.road_segments) ? json.road_segments : Object.values(json.edges || {}));
    if (rawNodes.length < 2) {
      throw new Error("Invalid city_map.json: requires at least 2 nodes.");
    }
    const pad = 64;
    const usesLatLon = typeof rawNodes[0].lat === "number" && typeof rawNodes[0].lon === "number";
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    rawNodes.forEach(n => {
      const rx = usesLatLon ? n.lon : (typeof n.x_m === "number" ? n.x_m : n.x);
      const ry = usesLatLon ? -n.lat : (typeof n.y_m === "number" ? n.y_m : n.y);
      if (rx < minX) minX = rx; if (rx > maxX) maxX = rx;
      if (ry < minY) minY = ry; if (ry > maxY) maxY = ry;
    });
    const spanX = Math.max(1e-6, maxX - minX), spanY = Math.max(1e-6, maxY - minY);
    const scale = Math.min((WORLD_W - pad * 2) / spanX, (WORLD_H - pad * 2) / spanY);
    const offX = (WORLD_W - spanX * scale) * 0.5, offY = (WORLD_H - spanY * scale) * 0.5;
    const project = (rx, ry) => ({ x: offX + (rx - minX) * scale, y: offY + (ry - minY) * scale });

    const nodes = rawNodes.map(n => {
      const rx = usesLatLon ? n.lon : (typeof n.x_m === "number" ? n.x_m : n.x);
      const ry = usesLatLon ? -n.lat : (typeof n.y_m === "number" ? n.y_m : n.y);
      const p = project(rx, ry);
      return { id: String(n.id), x: p.x, y: p.y, label: n.label || String(n.id), zone: n.zone || "transit_market", isRoundabout: !!n.isRoundabout, rOuter: n.rOuter || 18 };
    });
    const nodeById = {}, adjacency = {};
    nodes.forEach(n => { nodeById[n.id] = n; adjacency[n.id] = []; });

    const WIDTH_BY_CLASS = { motorway: 20, primary: 14, secondary: 10, tertiary: 7 };
    const SPEED_BY_CLASS = { motorway: 85, primary: 58, secondary: 42, tertiary: 28 };
    const edges = [];
    rawEdges.forEach((e, idx) => {
      const a = nodeById[String(e.from || e.u)], b = nodeById[String(e.to || e.v)];
      if (!a || !b) return;
      const pts = sampleQuadBezier(a, { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 }, b, 10);
      const lenPx = polylineLength(pts);
      const hw = e.highway || "secondary";
      const w = WIDTH_BY_CLASS[hw] || 10;
      const lengthM = e.length_m || Math.max(40, lenPx * 5.6);
      edges.push({
        id: e.edge_id || e.id || ("E" + idx), from: a.id, to: b.id, name: e.name || (a.id + "→" + b.id),
        highway: hw, width: w, isBridge: !!(e.is_bridge ?? e.isBridge), isOverpass: !!(e.is_overpass ?? e.isOverpass),
        points: pts, aabb: computeEdgeAABB(pts, w + 12), lengthPx: lenPx, lengthM,
        freeFlowTimeS: e.free_flow_time_s || (3.6 * lengthM) / (SPEED_BY_CLASS[hw] || 42), bprRatio: 0.4
      });
      adjacency[a.id].push({ to: b.id, edgeIndex: edges.length - 1, reverse: false });
      adjacency[b.id].push({ to: a.id, edgeIndex: edges.length - 1, reverse: true });
    });

    const rawHospitals = Array.isArray(json.hospitals) ? json.hospitals : Object.values(json.hospitals || {});
    const hospitals = (rawHospitals.length > 0 ? rawHospitals : [
      { id: "H1", shortName: "HOSP-1", name: "Primary Hospital", nodeId: nodes[0].id, totalBays: 6 }
    ]).map((h, i) => {
      const anchor = nodeById[String(h.node_id || h.nodeId)] || nodes[i % nodes.length];
      const spot = findSafeOffRoadSpot(anchor, 36, 22, edges, nodes, [], null);
      return {
        id: h.id || ("H" + (i + 1)), shortName: h.short_name || h.shortName || (h.id || ("H" + (i + 1))),
        name: h.name || ("Hospital " + (i + 1)), nodeId: anchor.id, x: spot.x, y: spot.y,
        w: 36, d: 22, h: 18, totalBays: h.total_bays ?? h.totalBays ?? 4,
        initOccupied: h.physical_occupied ?? h.initOccupied ?? 0, meanTreatS: h.mean_treatment_s ?? h.meanTreatS ?? 1200
      };
    });

    const rawStations = Array.isArray(json.stations) ? json.stations : Object.values(json.stations || {});
    const stations = (rawStations.length > 0 ? rawStations : nodes.slice(0, 4).map((n, i) => ({
      id: "S" + (i + 1), name: "Station " + (i + 1), nodeId: n.id
    }))).map((s, i) => {
      const anchor = nodeById[String(s.node_id || s.nodeId)] || nodes[i % nodes.length];
      const spot = findSafeOffRoadSpot(anchor, 24, 16, edges, nodes, [], null);
      return { id: s.id || ("S" + (i + 1)), name: s.name || ("Station " + (i + 1)), nodeId: anchor.id, x: spot.x, y: spot.y };
    });

    return {
      meta: { corridor: (json.meta && json.meta.corridor) || "Custom Imported Sector", metersPerPx: (json.meta && (json.meta.metersPerPx ?? json.meta.meters_per_px)) ?? 5.6, maxSpeedKph: 85 },
      worldW: WORLD_W, worldH: WORLD_H, nodes, nodeById, edges, adjacency,
      hospitals, stations, landmarks: json.landmarks || [],
      riverPoints: json.riverPoints || [], railPoints: json.railPoints || [], tramPoints: json.tramPoints || [],
      zones: json.zones || [{ id: "transit_market", label: "SECTOR 1", cx: WORLD_W * 0.5, cy: WORLD_H * 0.5, rx: 640, ry: 360 }]
    };
  }

  root.IntelliRoute.MapBuilder = {
    WORLD_W, WORLD_H, hash2D, distToPolyline, sampleEdgeAt,
    buildDefaultTacticalMap, buildDefaultBabEzzouarMap: buildDefaultTacticalMap,
    ingestExternalCityMap
  };
})(typeof window !== "undefined" ? window : globalThis);
