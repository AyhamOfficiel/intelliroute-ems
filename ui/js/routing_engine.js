/**
 * routing_engine.js — Operations Research Adaptive Dispatch, Binary-Heap A*, Ghost-Twin & Static Route Delta
 * Round 3 Upgrades:
 * - Static mission total route length (plannedRouteM) + baselineRouteM + routeDeltaM (+XXXm / -XXXm)
 *   so clicking an ambulance shows the static route length and exact delta when a road is broken!
 * - Smooth angle interpolation (lerpAngle) so 2.5D multi-slice vehicles hug curved roads cleanly!
 * - Explicit destination coordinates (destX, destY, destLabel) for clear destination pins.
 */
(function (root) {
  "use strict";
  root.IntelliRoute = root.IntelliRoute || {};

  const OBSTACLE_TYPES = ["crash", "collapse"];

  function lerpAngle(a, b, t) {
    let diff = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    return a + diff * t;
  }

  class MinHeap {
    constructor() { this.arr = []; }
    push(item) {
      this.arr.push(item);
      let i = this.arr.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (this.arr[p].f <= this.arr[i].f) break;
        const tmp = this.arr[p]; this.arr[p] = this.arr[i]; this.arr[i] = tmp;
        i = p;
      }
    }
    pop() {
      const top = this.arr[0];
      const last = this.arr.pop();
      if (this.arr.length > 0) {
        this.arr[0] = last;
        let i = 0;
        const n = this.arr.length;
        while (true) {
          let l = (i << 1) + 1, r = l + 1, sm = i;
          if (l < n && this.arr[l].f < this.arr[sm].f) sm = l;
          if (r < n && this.arr[r].f < this.arr[sm].f) sm = r;
          if (sm === i) break;
          const tmp = this.arr[i]; this.arr[i] = this.arr[sm]; this.arr[sm] = tmp;
          i = sm;
        }
      }
      return top;
    }
    get size() { return this.arr.length; }
  }

  function createEngine(map) {
    const sampleEdgeAt = root.IntelliRoute.MapBuilder.sampleEdgeAt;
    const hash2D = root.IntelliRoute.MapBuilder.hash2D;
    const metersPerPx = (map.meta && map.meta.metersPerPx) || 5.6;
    const maxSpeedKph = (map.meta && map.meta.maxSpeedKph) || 85;

    const hospitalById = {};
    const hospitalLoads = {};
    map.hospitals.forEach(h => {
      hospitalById[h.id] = h;
      hospitalLoads[h.id] = {
        physicalOccupied: h.initOccupied ?? 0,
        shadowReserved: 0,
        naiveOccupied: h.initOccupied ?? 0
      };
    });

    const state = {
      tick: 0,
      simSeconds: 0,
      activeScenarioId: "S1",
      trafficScale: 1.0,
      paused: false,
      speedMult: 1.0,
      replayMode: false,
      externalTrace: null,
      selectedObstacleType: "crash",
      viewLayerMode: "DUEL",
      obstaclesByEdge: {},
      queueByEdge: new Int16Array(map.edges.length),
      hospitalLoads,
      incidents: [],
      ambulances: [],
      ghostTwins: [],
      civilians: [],
      tram: { t: 0.15, dir: 1, speed: 0.0014 },
      kpis: {
        adaptiveCompleted: 0, naiveCompleted: 0,
        adaptiveTotalBedS: 0, naiveTotalBedS: 0,
        adaptiveOverflows: 0, naiveOverflows: 0,
        adaptiveReroutes: 0, naiveCollisions: 0
      },
      alerts: [],
      dropoffPopups: [],
      nextIncidentId: 101
    };

    function pushAlert(text, color) {
      const T = root.IntelliRoute.Theme.current;
      state.alerts.unshift({ text, color: color || T.neonCyan, ttl: 200 });
      if (state.alerts.length > 4) state.alerts.pop();
    }

    function calcPathMeters(pathEdges) {
      if (!pathEdges || pathEdges.length === 0) return 0;
      let m = 0;
      for (let i = 0; i < pathEdges.length; i++) {
        const e = map.edges[pathEdges[i].edgeIndex];
        if (e) m += e.lengthM;
      }
      return Math.round(m);
    }

    function assignTargetHospital(unit, newHospId, isGhost) {
      if (!isGhost) {
        if (unit.targetHospitalId && hospitalLoads[unit.targetHospitalId]) {
          hospitalLoads[unit.targetHospitalId].shadowReserved = Math.max(0, hospitalLoads[unit.targetHospitalId].shadowReserved - 1);
        }
        if (newHospId && hospitalLoads[newHospId]) {
          hospitalLoads[newHospId].shadowReserved++;
        }
      }
      unit.targetHospitalId = newHospId;
    }

    function edgeWeight(edgeIdx, isAdaptive) {
      const e = map.edges[edgeIdx];
      const base = e.freeFlowTimeS * (state.trafficScale || 1.0);
      if (!isAdaptive) return base;
      const r = e.bprRatio + (state.queueByEdge[edgeIdx] || 0) * 0.22;
      return base * (1 + 0.25 * Math.pow(r, 3));
    }

    function computeAStar(startId, goalId, isAdaptive) {
      if (startId === goalId) return { nodes: [startId], edges: [], cost: 0 };
      const goalNode = map.nodeById[goalId];
      if (!goalNode || !map.nodeById[startId]) return null;

      const open = new MinHeap();
      open.push({ id: startId, f: 0 });
      const gScore = { [startId]: 0 };
      const cameFrom = {};
      const closed = new Set();

      while (open.size > 0) {
        const curr = open.pop();
        if (curr.id === goalId) {
          const pathNodes = [goalId];
          const pathEdges = [];
          let k = goalId;
          while (cameFrom[k]) {
            const step = cameFrom[k];
            pathEdges.unshift({ edgeIndex: step.edgeIndex, reverse: step.reverse });
            pathNodes.unshift(step.prev);
            k = step.prev;
          }
          return { nodes: pathNodes, edges: pathEdges, cost: gScore[goalId] };
        }
        if (closed.has(curr.id)) continue;
        closed.add(curr.id);

        const neighbors = map.adjacency[curr.id] || [];
        for (let i = 0; i < neighbors.length; i++) {
          const nb = neighbors[i];
          if (closed.has(nb.to)) continue;
          if (isAdaptive && state.obstaclesByEdge[nb.edgeIndex]) continue;
          const w = edgeWeight(nb.edgeIndex, isAdaptive);
          const tentative = gScore[curr.id] + w;
          if (tentative < (gScore[nb.to] !== undefined ? gScore[nb.to] : Infinity)) {
            cameFrom[nb.to] = { prev: curr.id, edgeIndex: nb.edgeIndex, reverse: nb.reverse };
            gScore[nb.to] = tentative;
            const nPos = map.nodeById[nb.to];
            const h = (Math.hypot(nPos.x - goalNode.x, nPos.y - goalNode.y) * metersPerPx * 3.6) / maxSpeedKph;
            open.push({ id: nb.to, f: tentative + h });
          }
        }
      }
      return null;
    }

    function chooseHospital(fromNodeId, isAdaptive, currentReservedHospId) {
      let bestOpenH = null;
      let bestOpenScore = Infinity;
      let bestOpenPath = null;
      let bestFullH = map.hospitals[0];
      let bestFullScore = Infinity;
      let bestFullPath = null;

      for (let i = 0; i < map.hospitals.length; i++) {
        const h = map.hospitals[i];
        const res = computeAStar(fromNodeId, h.nodeId, isAdaptive);
        if (!res) continue;

        if (!isAdaptive) {
          if (res.cost < bestOpenScore) {
            bestOpenScore = res.cost;
            bestOpenH = h;
            bestOpenPath = res;
          }
          continue;
        }

        const load = hospitalLoads[h.id];
        const ownRes = (h.id === currentReservedHospId && load.shadowReserved > 0) ? 1 : 0;
        const effOcc = load.physicalOccupied + Math.max(0, load.shadowReserved - ownRes);
        const hasCapacity = load.physicalOccupied < h.totalBays && effOcc < h.totalBays;

        if (hasCapacity) {
          const loadPenalty = (effOcc / Math.max(1, h.totalBays)) * 45;
          const score = res.cost + loadPenalty;
          if (score < bestOpenScore) {
            bestOpenScore = score;
            bestOpenH = h;
            bestOpenPath = res;
          }
        } else {
          const ovr = Math.max(1, effOcc - h.totalBays + 1);
          const score = res.cost + ovr * (h.meanTreatS / Math.max(1, h.totalBays));
          if (score < bestFullScore) {
            bestFullScore = score;
            bestFullH = h;
            bestFullPath = res;
          }
        }
      }

      if (bestOpenH) return { hospital: bestOpenH, path: bestOpenPath, hasCapacity: true };
      return { hospital: bestFullH, path: bestFullPath, hasCapacity: false };
    }

    const nonHospNodes = map.nodes.filter(n => !map.hospitals.some(h => h.nodeId === n.id));
    const incidentPool = (nonHospNodes.length > 0 ? nonHospNodes : map.nodes).map((n, idx) => ({
      nodeId: n.id, label: n.label || n.id, severity: (idx % 3) + 1
    }));

    function updateUnitDest(unit) {
      if (unit.phase === "TO_SCENE") {
        const n = map.nodeById[unit.incidentNode];
        if (n) { unit.destX = n.x; unit.destY = n.y; unit.destLabel = "SCENE"; }
      } else if (unit.phase === "TO_HOSPITAL") {
        const h = hospitalById[unit.targetHospitalId];
        if (h) { unit.destX = h.x; unit.destY = h.y; unit.destLabel = h.id; }
      }
    }

    function assignMissionToSingleUnit(unit, isGhost, poolIdx, preferredIncident) {
      let incId = null;
      let specNodeId = null;
      let specLabel = "";
      let specSeverity = 2;

      if (!isGhost) {
        const waitingInc = preferredIncident || state.incidents.find(inc => inc.active && !inc.assignedAmbId);
        if (waitingInc) {
          waitingInc.assignedAmbId = unit.id;
          incId = waitingInc.id;
          specNodeId = waitingInc.nodeId;
          specLabel = waitingInc.label || waitingInc.nodeId;
          specSeverity = waitingInc.severity || 2;
        }
      }

      if (!specNodeId) {
        const spec = incidentPool[poolIdx % incidentPool.length];
        const node = map.nodeById[spec.nodeId];
        if (!node) return;
        incId = "INC-" + (state.nextIncidentId++);
        specNodeId = spec.nodeId;
        specLabel = spec.label;
        specSeverity = spec.severity;
        if (!isGhost) {
          state.incidents.push({
            id: incId, nodeId: spec.nodeId, label: spec.label, severity: spec.severity,
            x: node.x, y: node.y, spawnSec: state.simSeconds, assignedAmbId: unit.id, active: true
          });
        }
      }

      const toScene = computeAStar(unit.currentNode, specNodeId, !isGhost);
      const hospChoice = chooseHospital(specNodeId, !isGhost, isGhost ? null : unit.targetHospitalId);
      assignTargetHospital(unit, hospChoice.hospital.id, isGhost);

      unit.incidentId = incId;
      unit.incidentNode = specNodeId;
      unit.incidentLabel = specLabel;
      unit.severity = specSeverity;
      unit.missionStartSec = state.simSeconds;

      if (!toScene) {
        unit.phase = "BLOCKED";
        unit.pathEdges = [];
        unit.pathIdx = 0;
        unit.edgeProgress = 0;
        return;
      }

      unit.phase = "TO_SCENE";
      unit.pathEdges = toScene.edges;
      unit.pathIdx = 0;
      unit.edgeProgress = 0;
      if (!isGhost) {
        const totalM = calcPathMeters(toScene.edges);
        unit.baselineRouteM = totalM;
        unit.plannedRouteM = totalM;
        unit.routeDeltaM = 0;
        unit.traveledLegM = 0;
        unit.reroutedCount = 0;
        unit.statusTag = hospChoice.hospital.totalBays >= 5 ? "DIVERTED OR" : "ADAPTIVE OR";
      }
      updateUnitDest(unit);
    }

    function routeUnitToNodeNow(amb, goalNode) {
      if (!amb.pathEdges || amb.pathIdx >= amb.pathEdges.length) {
        const res = computeAStar(amb.currentNode, goalNode, true);
        if (!res) return false;
        amb.pathEdges = res.edges;
        amb.pathIdx = 0;
        amb.edgeProgress = 0;
        amb.backingOutEdge = null;
        const m = calcPathMeters(res.edges);
        amb.baselineRouteM = m;
        amb.plannedRouteM = m;
        amb.routeDeltaM = 0;
        amb.traveledLegM = 0;
        return true;
      }
      const curStep = amb.pathEdges[amb.pathIdx];
      const curEdge = map.edges[curStep.edgeIndex];
      const nextNode = curStep.reverse ? curEdge.from : curEdge.to;
      const tailNode = curStep.reverse ? curEdge.to : curEdge.from;
      const curW = edgeWeight(curStep.edgeIndex, true);
      const fwd = state.obstaclesByEdge[curStep.edgeIndex] ? null : computeAStar(nextNode, goalNode, true);
      const rev = state.obstaclesByEdge[curStep.edgeIndex] ? null : computeAStar(tailNode, goalNode, true);
      const fwdCost = fwd ? curW * (1 - amb.edgeProgress) + fwd.cost : Infinity;
      const revCost = rev ? curW * amb.edgeProgress + rev.cost + 1.5 : Infinity;
      if (rev && revCost < fwdCost) {
        const revStep = { edgeIndex: curStep.edgeIndex, reverse: !curStep.reverse };
        const newProg = Math.max(0, Math.min(1, 1 - amb.edgeProgress));
        amb.pathEdges = [revStep].concat(rev.edges);
        amb.pathIdx = 0;
        amb.edgeProgress = newProg;
        amb.backingOutEdge = curStep.edgeIndex;
        const m = Math.round(curEdge.lengthM * (1 - newProg) + calcPathMeters(rev.edges));
        amb.baselineRouteM = m;
        amb.plannedRouteM = m;
        amb.routeDeltaM = 0;
        amb.traveledLegM = 0;
        return true;
      }
      if (fwd) {
        amb.pathEdges = [curStep].concat(fwd.edges);
        amb.pathIdx = 0;
        amb.backingOutEdge = null;
        const m = Math.round(curEdge.lengthM * (1 - amb.edgeProgress) + calcPathMeters(fwd.edges));
        amb.baselineRouteM = m;
        amb.plannedRouteM = m;
        amb.routeDeltaM = 0;
        amb.traveledLegM = 0;
        return true;
      }
      return false;
    }

    function optimizeClosestAmbulanceToSos() {
      const units = state.ambulances.filter(a => a.phase === "TO_SCENE" && a.incidentNode);
      const n = units.length;
      if (n < 2) return;
      const targets = units.map(u => ({
        incidentId: u.incidentId,
        incidentNode: u.incidentNode,
        incidentLabel: u.incidentLabel,
        severity: u.severity
      }));
      const cost = Array.from({ length: n }, () => new Array(n).fill(Infinity));
      for (let i = 0; i < n; i++) {
        const u = units[i];
        const hasEdge = u.pathEdges && u.pathIdx < u.pathEdges.length;
        const curStep = hasEdge ? u.pathEdges[u.pathIdx] : null;
        const curEdge = curStep ? map.edges[curStep.edgeIndex] : null;
        for (let j = 0; j < n; j++) {
          const goal = targets[j].incidentNode;
          if (!curEdge || state.obstaclesByEdge[curStep.edgeIndex]) {
            const r = computeAStar(u.currentNode, goal, true);
            cost[i][j] = r ? r.cost : Infinity;
          } else {
            const nextNode = curStep.reverse ? curEdge.from : curEdge.to;
            const tailNode = curStep.reverse ? curEdge.to : curEdge.from;
            const w = edgeWeight(curStep.edgeIndex, true);
            const f = computeAStar(nextNode, goal, true);
            const b = computeAStar(tailNode, goal, true);
            const fc = f ? w * (1 - u.edgeProgress) + f.cost : Infinity;
            const bc = b ? w * u.edgeProgress + b.cost + 1.5 : Infinity;
            cost[i][j] = Math.min(fc, bc);
          }
        }
      }
      let curSum = 0;
      for (let i = 0; i < n; i++) curSum += cost[i][i];
      let bestSum = curSum;
      let bestPerm = null;
      const used = new Array(n).fill(false);
      const perm = new Array(n);
      function search(idx, acc) {
        if (acc >= bestSum) return;
        if (idx === n) { bestSum = acc; bestPerm = perm.slice(); return; }
        for (let j = 0; j < n; j++) {
          if (used[j] || !Number.isFinite(cost[idx][j])) continue;
          used[j] = true; perm[idx] = j;
          search(idx + 1, acc + cost[idx][j]);
          used[j] = false;
        }
      }
      search(0, 0);
      if (!bestPerm || bestSum >= curSum - 2.0) return;

      for (let i = 0; i < n; i++) {
        if (bestPerm[i] === i) continue;
        const u = units[i];
        const t = targets[bestPerm[i]];
        u.incidentId = t.incidentId;
        u.incidentNode = t.incidentNode;
        u.incidentLabel = t.incidentLabel;
        u.severity = t.severity;
        const inc = state.incidents.find(x => x.id === t.incidentId);
        if (inc) inc.assignedAmbId = u.id;
        routeUnitToNodeNow(u, t.incidentNode);
        updateUnitDest(u);
      }
    }

    const unitCount = Math.min(4, Math.max(1, map.stations.length));
    for (let i = 0; i < unitCount; i++) {
      const st = map.stations[i % map.stations.length];
      const n = map.nodeById[st.nodeId] || map.nodes[0];
      const amb = {
        id: "AMB-" + (i + 1), index: i, isGhost: false, currentNode: n.id,
        x: n.x, y: n.y, vx: 0, vy: 0, angle: 0, speed: 0.78 + i * 0.03,
        phase: "IDLE", triageTimer: 0, pathEdges: [], pathIdx: 0, edgeProgress: 0,
        targetHospitalId: null, incidentId: null, incidentNode: null, incidentLabel: "",
        severity: 2, distanceM: 0, baselineRouteM: 0, plannedRouteM: 0, routeDeltaM: 0, traveledLegM: 0,
        destX: n.x, destY: n.y, destLabel: "",
        reroutedCount: 0, statusTag: "ADAPTIVE OR", missionCounter: i * 3 + 2
      };
      state.ambulances.push(amb);
      assignMissionToSingleUnit(amb, false, amb.missionCounter);
    }
    optimizeClosestAmbulanceToSos();

    for (let c = 0; c < 34; c++) {
      const eIdx = Math.floor(hash2D(c, 501) * map.edges.length);
      const rev = hash2D(c, 503) > 0.5;
      const edge = map.edges[eIdx];
      const t = hash2D(c, 509);
      const pos = sampleEdgeAt(edge, t, rev);
      state.civilians.push({
        id: "CIV-" + c, edgeIndex: eIdx, reverse: rev, t: t,
        speed: 0.28 + hash2D(c, 521) * 0.22, palIdx: c % 6, isTruck: c % 5 === 0,
        x: pos.x, y: pos.y, angle: pos.angle, braking: false
      });
    }

    function rerouteAdaptiveAroundObstacles(forceReeval) {
      const T = root.IntelliRoute.Theme.current;
      let reroutedAny = false;
      state.ambulances.forEach(amb => {
        if (amb.phase === "BLOCKED") {
          assignMissionToSingleUnit(amb, false, amb.missionCounter);
          return;
        }
        if (amb.phase !== "TO_SCENE" && amb.phase !== "TO_HOSPITAL") return;
        if (!amb.pathEdges || amb.pathIdx >= amb.pathEdges.length) return;

        let blockedIdx = -1;
        let currentRemainingCost = 0;
        for (let k = amb.pathIdx; k < amb.pathEdges.length; k++) {
          const eIdx = amb.pathEdges[k].edgeIndex;
          if (state.obstaclesByEdge[eIdx]) {
            if (blockedIdx === -1) blockedIdx = k;
            currentRemainingCost = Infinity;
          } else if (Number.isFinite(currentRemainingCost)) {
            const w = edgeWeight(eIdx, true);
            currentRemainingCost += k === amb.pathIdx ? w * Math.max(0, 1 - amb.edgeProgress) : w;
          }
        }
        if (blockedIdx === -1 && !forceReeval) return;

        const goalNode = amb.phase === "TO_SCENE"
          ? amb.incidentNode
          : (hospitalById[amb.targetHospitalId] || map.hospitals[0]).nodeId;

        const curStep = amb.pathEdges[amb.pathIdx];
        const curEdge = map.edges[curStep.edgeIndex];
        const nextNode = curStep.reverse ? curEdge.from : curEdge.to;
        const tailNode = curStep.reverse ? curEdge.to : curEdge.from;
        const curStepW = edgeWeight(curStep.edgeIndex, true);

        if (blockedIdx === amb.pathIdx) {
          // Already backing out of this broken edge — do NOT flip direction again!
          if (amb.backingOutEdge === curStep.edgeIndex) return;
          const detour = computeAStar(tailNode, goalNode, true);
          if (detour) {
            const revStep = { edgeIndex: curStep.edgeIndex, reverse: !curStep.reverse };
            const newProgress = Math.max(0, Math.min(1, 1 - amb.edgeProgress));
            const newRemainingM = Math.round(curEdge.lengthM * (1 - newProgress) + calcPathMeters(detour.edges));
            const newTotalM = Math.round(amb.traveledLegM + newRemainingM);
            amb.routeDeltaM = newTotalM - amb.baselineRouteM;
            amb.plannedRouteM = newTotalM;
            amb.pathEdges = [revStep].concat(detour.edges);
            amb.pathIdx = 0;
            amb.edgeProgress = newProgress;
            amb.backingOutEdge = curStep.edgeIndex;
            amb.reroutedCount++;
            const sign = amb.routeDeltaM >= 0 ? "+" : "";
            amb.statusTag = "U-TURN (" + sign + amb.routeDeltaM + "m)";
            state.kpis.adaptiveReroutes++;
            reroutedAny = true;
            pushAlert(amb.id + " U-TURN (" + sign + amb.routeDeltaM + "m)", T.neonAmber);
          } else {
            amb.phase = "BLOCKED";
          }
          return;
        }

        const forwardDetour = computeAStar(nextNode, goalNode, true);
        const backtrackDetour = computeAStar(tailNode, goalNode, true);
        const forwardCost = forwardDetour
          ? curStepW * Math.max(0, 1 - amb.edgeProgress) + forwardDetour.cost
          : Infinity;
        const backtrackCost = backtrackDetour
          ? curStepW * Math.max(0, amb.edgeProgress) + backtrackDetour.cost + 1.5
          : Infinity;

        if (backtrackDetour && backtrackCost < forwardCost && (blockedIdx !== -1 || backtrackCost + 1.5 < currentRemainingCost)) {
          if (amb.backingOutEdge === curStep.edgeIndex) return;
          const revStep = { edgeIndex: curStep.edgeIndex, reverse: !curStep.reverse };
          const newProgress = Math.max(0, Math.min(1, 1 - amb.edgeProgress));
          const newRemainingM = Math.round(curEdge.lengthM * (1 - newProgress) + calcPathMeters(backtrackDetour.edges));
          const newTotalM = Math.round(amb.traveledLegM + newRemainingM);
          amb.routeDeltaM = newTotalM - amb.baselineRouteM;
          amb.plannedRouteM = newTotalM;
          amb.pathEdges = [revStep].concat(backtrackDetour.edges);
          amb.pathIdx = 0;
          amb.edgeProgress = newProgress;
          amb.backingOutEdge = curStep.edgeIndex;
          amb.reroutedCount++;
          const sign = amb.routeDeltaM >= 0 ? "+" : "";
          amb.statusTag = blockedIdx === -1 ? "FAST U-TURN (" + sign + amb.routeDeltaM + "m)" : "U-TURN (" + sign + amb.routeDeltaM + "m)";
          state.kpis.adaptiveReroutes++;
          reroutedAny = true;
          pushAlert(amb.id + " U-TURN (" + sign + amb.routeDeltaM + "m)", blockedIdx === -1 ? T.neonMint : T.neonAmber);
        } else if (forwardDetour) {
          const sameEdgeSeq = forwardDetour.edges.length === (amb.pathEdges.length - amb.pathIdx - 1) &&
            forwardDetour.edges.every((s, idx) => s.edgeIndex === amb.pathEdges[amb.pathIdx + 1 + idx].edgeIndex);
          if (blockedIdx === -1 && (sameEdgeSeq || forwardCost + 1.5 >= currentRemainingCost)) return;

          const newEdges = [curStep].concat(forwardDetour.edges);
          const newRemainingM = Math.round(curEdge.lengthM * Math.max(0, 1 - amb.edgeProgress) + calcPathMeters(forwardDetour.edges));
          const newTotalM = Math.round(amb.traveledLegM + newRemainingM);
          amb.routeDeltaM = newTotalM - amb.baselineRouteM;
          amb.plannedRouteM = newTotalM;
          amb.pathEdges = newEdges;
          amb.pathIdx = 0;
          amb.backingOutEdge = null;
          amb.reroutedCount++;
          const sign = amb.routeDeltaM >= 0 ? "+" : "";
          amb.statusTag = blockedIdx === -1 ? "RE-OPTIMIZED (" + sign + amb.routeDeltaM + "m)" : "REROUTED (" + sign + amb.routeDeltaM + "m)";
          state.kpis.adaptiveReroutes++;
          reroutedAny = true;
          pushAlert(amb.id + (blockedIdx === -1 ? " FASTER ROUTE (" : " REROUTED (") + sign + amb.routeDeltaM + "m)", blockedIdx === -1 ? T.neonMint : T.neonAmber);
        } else if (blockedIdx !== -1) {
          amb.phase = "BLOCKED";
        }
      });
      if (reroutedAny && root.IntelliRoute.AudioSFX) root.IntelliRoute.AudioSFX.playReroute();
      return reroutedAny;
    }

    function toggleObstacleOnEdge(edgeIndex, forcedType) {
      const T = root.IntelliRoute.Theme.current;
      const edge = map.edges[edgeIndex];
      if (!edge) return null;
      if (state.obstaclesByEdge[edgeIndex]) {
        delete state.obstaclesByEdge[edgeIndex];
        if (root.IntelliRoute.AudioSFX) root.IntelliRoute.AudioSFX.playClear();
        pushAlert("CLEARED: " + edge.name.toUpperCase(), T.neonMint);
        rerouteAdaptiveAroundObstacles(true);
        return null;
      }
      const oType = forcedType || state.selectedObstacleType;
      const mid = sampleEdgeAt(edge, 0.5, false);
      const obs = { type: oType, x: mid.x, y: mid.y, t: 0.5, angle: mid.angle, createdTick: state.tick };
      state.obstaclesByEdge[edgeIndex] = obs;
      if (root.IntelliRoute.AudioSFX) root.IntelliRoute.AudioSFX.playObstacle(oType);
      pushAlert(oType.toUpperCase() + " @ " + edge.name.toUpperCase(), T.neonAmber);
      rerouteAdaptiveAroundObstacles(true);
      return obs;
    }

    function clearAllObstacles() {
      const keys = Object.keys(state.obstaclesByEdge);
      keys.forEach(k => { delete state.obstaclesByEdge[k]; });
      if (keys.length > 0 && root.IntelliRoute.AudioSFX) root.IntelliRoute.AudioSFX.playClear();
      rerouteAdaptiveAroundObstacles(true);
      return keys.length;
    }

    function applyScenario(scenarioKey) {
      const T = root.IntelliRoute.Theme.current;
      const key = String(scenarioKey || "S1").toUpperCase();
      const presets = {
        S1: { label: "S1: NORMAL BASELINE", trafficScale: 1.0, collapses: 0, crashes: 0, surgeHospitals: false, extraIncidents: 0 },
        S2: { label: "S2: BRIDGE COLLAPSE", trafficScale: 1.25, collapses: 2, crashes: 1, surgeHospitals: false, extraIncidents: 2 },
        S3: { label: "S3: ER SURGE", trafficScale: 1.45, collapses: 0, crashes: 1, surgeHospitals: true, extraIncidents: 3 },
        S4: { label: "S4: COMPOUND CRISIS", trafficScale: 1.65, collapses: 2, crashes: 2, surgeHospitals: true, extraIncidents: 4 }
      };
      const cfg = presets[key] || presets.S1;
      state.activeScenarioId = presets[key] ? key : "S1";
      state.trafficScale = cfg.trafficScale;
      state.replayMode = false;
      state.externalTrace = null;
      state.tick = 0;
      state.simSeconds = 0;
      state.obstaclesByEdge = {};
      state.incidents = [];
      state.alerts = [];
      state.dropoffPopups = [];
      state.kpis = {
        adaptiveCompleted: 0, naiveCompleted: 0,
        adaptiveTotalBedS: 0, naiveTotalBedS: 0,
        adaptiveOverflows: 0, naiveOverflows: 0,
        adaptiveReroutes: 0, naiveCollisions: 0
      };

      map.hospitals.forEach(h => {
        const occ = cfg.surgeHospitals
          ? (h.id === "H1" ? Math.max(0, h.totalBays - 2) : (h.id === "H2" ? Math.max(0, h.totalBays - 1) : h.totalBays))
          : (h.initOccupied ?? 0);
        hospitalLoads[h.id].physicalOccupied = Math.min(h.totalBays, occ);
        hospitalLoads[h.id].naiveOccupied = Math.min(h.totalBays, occ);
        hospitalLoads[h.id].shadowReserved = 0;
      });

      const scenarioOffset = (key.charCodeAt(1) || 1) * 3;
      state.ambulances.forEach((a, i) => {
        const st = map.stations[i % map.stations.length];
        const baseNode = map.nodeById[st.nodeId] || map.nodes[0];
        a.currentNode = baseNode.id;
        a.x = baseNode.x;
        a.y = baseNode.y;
        a.vx = 0;
        a.vy = 0;
        a.phase = "IDLE";
        a.targetHospitalId = null;
        a.reroutedCount = 0;
        a.backingOutEdge = null;
        a.distanceM = 0;
        a.traveledLegM = 0;
        a.routeDeltaM = 0;
        a.missionCounter = i * 3 + scenarioOffset;
        assignMissionToSingleUnit(a, false, a.missionCounter);
      });

      const poolNodes = map.nodes.filter(n => !n.isHospital);
      for (let i = 0; i < cfg.extraIncidents && poolNodes.length > 0; i++) {
        const nd = poolNodes[(i * 7 + scenarioOffset + 5) % poolNodes.length];
        if (!nd) continue;
        state.incidents.push({
          id: "INC-" + (state.nextIncidentId++),
          nodeId: nd.id,
          label: nd.label || nd.id,
          x: nd.x,
          y: nd.y,
          severity: cfg.surgeHospitals ? 3 : ((i % 3) + 1),
          spawnSec: 0,
          assignedAmbId: null,
          active: true
        });
      }

      const usedEdgeIdxs = [];
      state.ambulances.forEach(a => {
        if (a.pathEdges && a.pathEdges.length > 2) {
          const midStep = a.pathEdges[Math.floor(a.pathEdges.length * 0.5)];
          if (midStep && usedEdgeIdxs.indexOf(midStep.edgeIndex) === -1) {
            usedEdgeIdxs.push(midStep.edgeIndex);
          }
        }
      });
      const bridgeIdxs = map.edges
        .map((e, i) => ((e.isBridge || e.isOverpass) ? i : -1))
        .filter(i => i >= 0);
      const arterialIdxs = map.edges
        .map((e, i) => i)
        .filter(i => usedEdgeIdxs.indexOf(i) === -1 && bridgeIdxs.indexOf(i) === -1);

      const collapsePool = bridgeIdxs.concat(usedEdgeIdxs, arterialIdxs);
      let placedCollapses = 0;
      for (let k = 0; k < collapsePool.length && placedCollapses < cfg.collapses; k++) {
        const edgeIdx = collapsePool[k];
        if (state.obstaclesByEdge[edgeIdx]) continue;
        const edge = map.edges[edgeIdx];
        if (!edge) continue;
        const mid = sampleEdgeAt(edge, 0.5, false);
        state.obstaclesByEdge[edgeIdx] = {
          type: "collapse", x: mid.x, y: mid.y, t: 0.5, angle: mid.angle, createdTick: 0
        };
        placedCollapses++;
      }

      const crashPool = usedEdgeIdxs.concat(arterialIdxs);
      let placedCrashes = 0;
      for (let k = 0; k < crashPool.length && placedCrashes < cfg.crashes; k++) {
        const edgeIdx = crashPool[(k + placedCollapses) % crashPool.length];
        if (state.obstaclesByEdge[edgeIdx]) continue;
        const edge = map.edges[edgeIdx];
        if (!edge) continue;
        const mid = sampleEdgeAt(edge, 0.5, false);
        state.obstaclesByEdge[edgeIdx] = {
          type: "crash", x: mid.x, y: mid.y, t: 0.5, angle: mid.angle, createdTick: 0
        };
        placedCrashes++;
      }

      optimizeClosestAmbulanceToSos();
      rerouteAdaptiveAroundObstacles(true);
      pushAlert("SCENARIO: " + cfg.label, T.neonCyan);
      return state.activeScenarioId;
    }

    function loadExternalTrace(traceJson) {
      if (!traceJson || !Array.isArray(traceJson.ticks) || traceJson.ticks.length === 0) {
        throw new Error("Invalid sim_trace.json: requires non-empty ticks[] array.");
      }
      state.externalTrace = traceJson;
      state.replayMode = true;
      state.tick = 0;
      pushAlert("LOADED SIM_TRACE (" + traceJson.ticks.length + " TICKS)", root.IntelliRoute.Theme.current.neonCyan);
    }

    function step(dtSec) {
      if (state.paused) return;
      const scaledDt = Math.min(0.05, dtSec) * state.speedMult;
      state.tick++;
      state.simSeconds += scaledDt * 12;

      if (state.replayMode && state.externalTrace) {
        const frameIdx = Math.floor(state.tick / 12) % state.externalTrace.ticks.length;
        const frame = state.externalTrace.ticks[frameIdx];
        if (frame && Array.isArray(frame.ambulances)) {
          frame.ambulances.forEach((fa, i) => {
            const target = state.ambulances[i];
            if (!target) return;
            const n = map.nodeById[String(fa.current_node)];
            if (n) {
              const dx = n.x - target.x, dy = n.y - target.y;
              target.vx = dx * 4; target.vy = dy * 4;
              if (Math.hypot(dx, dy) > 0.5) target.angle = lerpAngle(target.angle, Math.atan2(dy, dx), 0.25);
              target.x += dx * 0.15; target.y += dy * 0.15;
              target.targetHospitalId = fa.target_hospital_id || target.targetHospitalId;
              updateUnitDest(target);
            }
          });
        }
        return;
      }

      const scId = state.activeScenarioId || "S1";
      const isSurge = scId === "S3" || scId === "S4";
      const dischargeTicks = scId === "S4" ? 420 : (scId === "S3" ? 360 : (scId === "S2" ? 210 : 180));
      if (state.tick % dischargeTicks === 0) {
        Object.keys(hospitalLoads).forEach(hid => {
          const minFloor = (isSurge && (hid === "H3" || hid === "H4" || hid === "H5"))
            ? Math.max(0, (hospitalById[hid] ? hospitalById[hid].totalBays : 1) - 1)
            : 0;
          if (hospitalLoads[hid].physicalOccupied > minFloor) hospitalLoads[hid].physicalOccupied--;
          if (hospitalLoads[hid].naiveOccupied > minFloor) hospitalLoads[hid].naiveOccupied--;
        });
      }
      const walkInTicks = scId === "S4" ? 220 : (scId === "S3" ? 260 : 0);
      if (walkInTicks > 0 && state.tick % walkInTicks === 0) {
        ["H3", "H4", "H5"].forEach(hid => {
          const h = hospitalById[hid];
          const hl = hospitalLoads[hid];
          if (h && hl && hl.physicalOccupied < h.totalBays) hl.physicalOccupied++;
        });
      }
      const spawnTicks = scId === "S4" ? 120 : (scId === "S3" ? 150 : (scId === "S2" ? 240 : 360));
      if (state.tick % spawnTicks === 0) {
        const activeCount = state.incidents.filter(inc => inc.active).length;
        const targetFloor = scId === "S4" ? 7 : (scId === "S3" ? 6 : (scId === "S2" ? 5 : 3));
        if (activeCount < targetFloor && incidentPool.length > 0) {
          const spec = incidentPool[(state.nextIncidentId * 5 + state.tick) % incidentPool.length];
          const node = map.nodeById[spec.nodeId];
          if (node) {
            state.incidents.push({
              id: "INC-" + (state.nextIncidentId++),
              nodeId: spec.nodeId,
              label: spec.label,
              severity: isSurge ? 3 : spec.severity,
              x: node.x,
              y: node.y,
              spawnSec: state.simSeconds,
              assignedAmbId: null,
              active: true
            });
          }
        }
      }

      for (let i = state.alerts.length - 1; i >= 0; i--) {
        state.alerts[i].ttl--;
        if (state.alerts[i].ttl <= 0) state.alerts.splice(i, 1);
      }
      for (let i = state.dropoffPopups.length - 1; i >= 0; i--) {
        state.dropoffPopups[i].ttl--;
        if (state.dropoffPopups[i].ttl <= 0) state.dropoffPopups.splice(i, 1);
      }

      if (map.tramPoints && map.tramPoints.length >= 2) {
        state.tram.t += state.tram.speed * state.tram.dir * state.speedMult;
        if (state.tram.t >= 0.98) { state.tram.t = 0.98; state.tram.dir = -1; }
        if (state.tram.t <= 0.02) { state.tram.t = 0.02; state.tram.dir = 1; }
      }

      state.queueByEdge.fill(0);
      state.civilians.forEach(civ => {
        const edge = map.edges[civ.edgeIndex];
        if (state.obstaclesByEdge[civ.edgeIndex] && civ.t > 0.22 && civ.t < 0.47) {
          civ.braking = true;
          state.queueByEdge[civ.edgeIndex]++;
          return;
        }
        civ.braking = false;
        civ.t += (civ.speed * 60 * scaledDt) / Math.max(20, edge.lengthPx);
        if (civ.t >= 1.0) {
          const arrivalNode = civ.reverse ? edge.from : edge.to;
          const nbs = map.adjacency[arrivalNode] || [];
          const valid = nbs.filter(nb => nb.edgeIndex !== civ.edgeIndex && !state.obstaclesByEdge[nb.edgeIndex]);
          const pick = valid.length > 0
            ? valid[Math.floor(hash2D(state.tick + civ.edgeIndex, arrivalNode.charCodeAt(1) || 7) * valid.length)]
            : nbs[0];
          if (pick) { civ.edgeIndex = pick.edgeIndex; civ.reverse = pick.reverse; civ.t = 0.02; }
          else { civ.reverse = !civ.reverse; civ.t = 0.05; }
        }
        const eNow = map.edges[civ.edgeIndex];
        const sample = sampleEdgeAt(eNow, civ.t, civ.reverse);
        const laneOff = Math.min(3.0, eNow.width * 0.24);
        civ.x = sample.x - sample.ty * laneOff;
        civ.y = sample.y + sample.tx * laneOff;
        civ.angle = lerpAngle(civ.angle, sample.angle, 0.28);
      });

      function advanceUnit(unit, isGhost) {
        if (unit.phase === "BLOCKED") { unit.vx = 0; unit.vy = 0; return; }
        if (unit.phase === "DROPOFF") {
          unit.dropoffTimer -= scaledDt;
          unit.vx = 0; unit.vy = 0;
          if (unit.dropoffTimer <= 0) {
            unit.missionCounter += 3;
            assignMissionToSingleUnit(unit, false, unit.missionCounter);
            optimizeClosestAmbulanceToSos();
          }
          return;
        }
        if (unit.phase === "TRIAGE") {
          unit.triageTimer -= scaledDt;
          unit.vx = 0; unit.vy = 0;
          if (unit.triageTimer <= 0) {
            const hospChoice = chooseHospital(unit.currentNode, !isGhost, isGhost ? null : unit.targetHospitalId);
            assignTargetHospital(unit, hospChoice.hospital.id, isGhost);
            if (!hospChoice.path) { unit.phase = "BLOCKED"; return; }
            unit.pathEdges = hospChoice.path.edges;
            unit.pathIdx = 0;
            unit.edgeProgress = 0;
            unit.phase = "TO_HOSPITAL";
            if (!isGhost) {
              const totalM = calcPathMeters(hospChoice.path.edges);
              unit.baselineRouteM = totalM;
              unit.plannedRouteM = totalM;
              unit.routeDeltaM = 0;
              unit.traveledLegM = 0;
              unit.reroutedCount = 0;
              unit.statusTag = "TO " + hospChoice.hospital.id;
            }
            updateUnitDest(unit);
          }
          return;
        }
        if (isGhost && unit.blockedPause > 0) {
          unit.blockedPause -= scaledDt;
          unit.vx = 0; unit.vy = 0;
          return;
        }
        if (!unit.pathEdges || unit.pathIdx >= unit.pathEdges.length) {
          if (unit.phase === "TO_SCENE") {
            unit.phase = "TRIAGE";
            unit.triageTimer = 1.3;
            if (!isGhost) {
              const inc = state.incidents.find(x => x.id === unit.incidentId);
              if (inc) inc.active = false;
            }
          } else if (unit.phase === "TO_HOSPITAL") {
            const hosp = hospitalById[unit.targetHospitalId];
            const load = hosp ? hospitalLoads[hosp.id] : null;
            const elapsedS = Math.max(60, state.simSeconds - unit.missionStartSec);
            if (!isGhost) {
              if (hosp && load && load.physicalOccupied >= hosp.totalBays) {
                const alt = chooseHospital(unit.currentNode, true, unit.targetHospitalId);
                if (alt.hasCapacity && alt.hospital.id !== hosp.id && alt.path) {
                  assignTargetHospital(unit, alt.hospital.id, false);
                  unit.pathEdges = alt.path.edges;
                  unit.pathIdx = 0;
                  unit.edgeProgress = 0;
                  unit.reroutedCount++;
                  state.kpis.adaptiveReroutes++;
                  unit.statusTag = "DIVERT -> " + alt.hospital.id;
                  updateUnitDest(unit);
                  pushAlert(unit.id + " DIVERTED -> " + alt.hospital.id + " (" + hosp.id + " FULL)", root.IntelliRoute.Theme.current.neonAmber);
                } else {
                  unit.vx = 0; unit.vy = 0;
                  unit.statusTag = "HOLD @ " + hosp.id;
                }
                return;
              }
              if (hosp && load) {
                load.shadowReserved = Math.max(0, load.shadowReserved - 1);
                load.physicalOccupied = Math.min(hosp.totalBays, load.physicalOccupied + 1);
              }
              state.kpis.adaptiveCompleted++;
              state.kpis.adaptiveTotalBedS += elapsedS;
              unit.phase = "DROPOFF";
              unit.dropoffTimer = 1.6;
              unit.statusTag = "OFFLOADED @ " + (hosp ? hosp.id : "ER");
              if (hosp) {
                state.dropoffPopups.push({
                  x: hosp.x, y: hosp.y, hospId: hosp.id, ambId: unit.id,
                  text: "+1 DELIVERED (" + unit.id + " > " + hosp.id + ")", ttl: 100
                });
                pushAlert(unit.id + " DELIVERED PATIENT @ " + hosp.id, root.IntelliRoute.Theme.current.neonMint);
              }
            } else {
              let qPen = 0;
              if (hosp && load) {
                if (load.naiveOccupied >= hosp.totalBays) { state.kpis.naiveOverflows++; qPen = 420; }
                load.naiveOccupied = Math.min(hosp.totalBays + 5, load.naiveOccupied + 1);
              }
              state.kpis.naiveCompleted++;
              state.kpis.naiveTotalBedS += elapsedS + qPen;
              unit.missionCounter += 3;
              assignMissionToSingleUnit(unit, true, unit.missionCounter);
            }
          }
          return;
        }

        const stepEdge = unit.pathEdges[unit.pathIdx];
        const edge = map.edges[stepEdge.edgeIndex];
        const prevProg = unit.edgeProgress;
        const trafficSlowdown = 1 / (1 + Math.max(0, (state.trafficScale || 1.0) - 1.0) * 0.35);
        const stepPx = unit.speed * trafficSlowdown * 60 * scaledDt;
        const nextProg = prevProg + stepPx / Math.max(20, edge.lengthPx);

        if (isGhost && state.obstaclesByEdge[stepEdge.edgeIndex] && prevProg < 0.5 && nextProg >= 0.45) {
          state.kpis.naiveCollisions++;
          unit.blockedPause = 1.6;
          const backNode = stepEdge.reverse ? edge.to : edge.from;
          const goalNode = unit.phase === "TO_SCENE"
            ? unit.incidentNode
            : (hospitalById[unit.targetHospitalId] || map.hospitals[0]).nodeId;
          const detour = computeAStar(backNode, goalNode, true);
          if (detour) {
            const revStep = { edgeIndex: stepEdge.edgeIndex, reverse: !stepEdge.reverse };
            unit.pathEdges = [revStep].concat(detour.edges);
            unit.pathIdx = 0;
            unit.edgeProgress = 0.55;
          }
          return;
        }

        unit.edgeProgress = nextProg;
        if (!isGhost) {
          const dM = stepPx * metersPerPx;
          unit.distanceM += dM;
          unit.traveledLegM += dM;
        }

        if (unit.edgeProgress >= 1.0) {
          unit.currentNode = stepEdge.reverse ? edge.from : edge.to;
          unit.backingOutEdge = null;
          unit.pathIdx++;
          if (unit.pathIdx >= unit.pathEdges.length) {
            // Reached destination node smoothly without jumping back to t=0
            const endSample = sampleEdgeAt(edge, 1.0, stepEdge.reverse);
            const laneOff = isGhost ? 1.4 : Math.min(3.2, edge.width * 0.25);
            const nx = endSample.x - endSample.ty * laneOff;
            const ny = endSample.y + endSample.tx * laneOff;
            unit.vx = (nx - unit.x) / Math.max(0.001, scaledDt);
            unit.vy = (ny - unit.y) / Math.max(0.001, scaledDt);
            unit.x = nx;
            unit.y = ny;
            unit.angle = lerpAngle(unit.angle, endSample.angle, 0.30);
            return;
          }
          unit.edgeProgress = 0;
        }

        const activeStep = unit.pathEdges[unit.pathIdx];
        const activeEdge = map.edges[activeStep.edgeIndex];
        const sample = sampleEdgeAt(activeEdge, Math.min(1, unit.edgeProgress), activeStep.reverse);
        const laneOff = isGhost ? 1.4 : Math.min(3.2, activeEdge.width * 0.25);
        const nx = sample.x - sample.ty * laneOff;
        const ny = sample.y + sample.tx * laneOff;
        unit.vx = (nx - unit.x) / Math.max(0.001, scaledDt);
        unit.vy = (ny - unit.y) / Math.max(0.001, scaledDt);
        unit.x = nx;
        unit.y = ny;
        unit.angle = lerpAngle(unit.angle, sample.angle, 0.30);
      }

      state.ambulances.forEach(a => advanceUnit(a, false));
      if (state.tick % 30 === 0) {
        optimizeClosestAmbulanceToSos();
        rerouteAdaptiveAroundObstacles(true);
      }
      if (state.incidents.length > 16) state.incidents = state.incidents.filter(inc => inc.active);
    }

    function getRemainingDistM(amb) {
      if (!amb.pathEdges || amb.pathIdx >= amb.pathEdges.length) return 0;
      let px = 0;
      for (let i = amb.pathIdx; i < amb.pathEdges.length; i++) {
        const e = map.edges[amb.pathEdges[i].edgeIndex];
        px += i === amb.pathIdx ? e.lengthPx * (1 - amb.edgeProgress) : e.lengthPx;
      }
      return Math.round(px * metersPerPx);
    }

    function getUnitMetrics(amb) {
      if (!amb) {
        return {
          distM: 0, plannedRouteM: 0, traveledLegM: 0, traveledM: 0, speedKph: 0, etaMin: 0,
          erWaitMin: 0, rtpMin: 0, survivalPct: 0, timeSavedMin: 0,
          targetHospId: "H1", freeBays: 0, totalBays: 0,
          reroutedCount: 0, routeDeltaM: 0
        };
      }
      const distM = getRemainingDistM(amb);
      const plannedRouteM = Math.round(amb.plannedRouteM || 0);
      const traveledLegM = Math.min(plannedRouteM, Math.round(amb.traveledLegM || 0));
      const traveledM = Math.round(amb.distanceM || 0);
      const pxPerSec = (amb.speed || 0.8) * 60 * (state.speedMult || 1.0);
      const mPerSimSec = (pxPerSec * metersPerPx) / 12;
      const speedKph = Math.round(mPerSimSec * 3.6);
      const etaMin = mPerSimSec > 0.1 ? Number((distM / (mPerSimSec * 60)).toFixed(1)) : 0;
      const hId = amb.targetHospitalId || "H1";
      const h = hospitalById[hId];
      const hl = hospitalLoads[hId];
      const freeBays = h && hl ? Math.max(0, h.totalBays - hl.physicalOccupied) : 0;
      const totalBays = h ? h.totalBays : 0;
      const erWaitMin = (h && hl && hl.physicalOccupied >= h.totalBays) ? Math.round((h.meanTreatS || 1500) / 60) : 0;
      const rtpMin = Number((etaMin + erWaitMin).toFixed(1));
      const survivalPct = Math.round(100 / (1 + Math.exp(0.12 * (rtpMin - 25.0))));

      return {
        distM, plannedRouteM, traveledLegM, traveledM, speedKph, etaMin, erWaitMin, rtpMin,
        survivalPct, timeSavedMin: 0, targetHospId: hId, freeBays, totalBays,
        reroutedCount: amb.reroutedCount || 0, routeDeltaM: amb.routeDeltaM || 0
      };
    }

    return {
      state, OBSTACLE_TYPES, computeAStar, step,
      toggleObstacleOnEdge, clearAllObstacles, applyScenario, rerouteAdaptiveAroundObstacles,
      loadExternalTrace, getRemainingDistM, getUnitMetrics
    };
  }

  root.IntelliRoute.RoutingEngine = { OBSTACLE_TYPES, createEngine };
})(window);
