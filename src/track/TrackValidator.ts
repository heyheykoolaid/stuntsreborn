/**
 * TrackValidator — pure logic (no rendering). Works out how placed pieces
 * connect, walks the driving route from the start line, and reports problems.
 */
import * as THREE from 'three';
import { DIRS, Frame, H, PieceDef, S, Y0, getPiece, pieceFrames, pieceOccupancy, rotCell } from './PieceLibrary';
import { PieceInstance, TrackData } from './TrackTypes';

export interface WorldEnd {
  piece: number;      // index into pieces
  end: 0 | 1;         // 0 = entry, 1 = exit
  key: string;
  dir: number;        // outward direction index
  level: number;
  pos: THREE.Vector3; // world position of the road centre at this end
}

export interface RoutePiece { index: number; reversed: boolean }
export interface Gate {
  kind: 'checkpoint' | 'finish' | 'start';
  piece: number;
  pos: THREE.Vector3; fwd: THREE.Vector3; up: THREE.Vector3; right: THREE.Vector3;
}
export interface RouteSample { p: THREE.Vector3; t: THREE.Vector3; u: THREE.Vector3; d: number; piece: number; routeIdx: number; stunt: boolean }

export interface Route {
  pieces: RoutePiece[];
  circuit: boolean;
  complete: boolean;
  gates: Gate[];              // checkpoints in order, last one = finish line
  samples: RouteSample[];     // world centreline in driving order
  length: number;
  pieceStartSample: number[]; // per route piece
  minSpeed: number[];         // per route piece: entry speed the piece needs (0 = none)
}

export interface Validation {
  ok: boolean;
  errors: string[];
  warnings: string[];
  openEnds: WorldEnd[];
  overlaps: [number, number][];
  route: Route | null;
  badPieces: Set<number>;
}

export function pieceMatrix(inst: PieceInstance) {
  const m = new THREE.Matrix4().makeRotationY(inst.rot * Math.PI / 2);
  m.setPosition(inst.x * S, inst.level * H + Y0, inst.z * S);
  return m;
}

const tmpN = new THREE.Matrix3();
export function worldFrames(inst: PieceInstance, def: PieceDef): Frame[][] {
  const m = pieceMatrix(inst);
  tmpN.setFromMatrix4(m);
  return pieceFrames(def).map((seg) => seg.map((f) => ({
    p: f.p.clone().applyMatrix4(m),
    t: f.t.clone().applyMatrix3(tmpN),
    u: f.u.clone().applyMatrix3(tmpN),
    r: f.r.clone().applyMatrix3(tmpN),
    d: f.d,
  })));
}

export function endKey(cx: number, cz: number, dir: number, level: number) {
  const [dx, dz] = DIRS[dir];
  return `${cx * 2 + dx},${cz * 2 + dz},${level}`;
}

export function pieceEnds(inst: PieceInstance, index: number): WorldEnd[] {
  const def = getPiece(inst.type);
  if (!def || !def.exit) return [];
  const ends: WorldEnd[] = [];
  const entryDir = (2 + inst.rot) % 4;
  const ex = rotCell(def.exit.x, def.exit.z, inst.rot);
  const exitDir = (def.exit.dir + inst.rot) % 4;
  const mk = (end: 0 | 1, cx: number, cz: number, dir: number, level: number): WorldEnd => {
    const [dx, dz] = DIRS[dir];
    return {
      piece: index, end, key: endKey(cx, cz, dir, level), dir, level,
      pos: new THREE.Vector3((cx + dx / 2) * S, level * H + Y0, (cz + dz / 2) * S),
    };
  };
  ends.push(mk(0, inst.x, inst.z, entryDir, inst.level));
  ends.push(mk(1, inst.x + ex[0], inst.z + ex[1], exitDir, inst.level + def.exit.dl));
  return ends;
}

export interface OccWorld { x: number; z: number; y0: number; y1: number }
export function pieceOccWorld(inst: PieceInstance): OccWorld[] {
  const def = getPiece(inst.type);
  if (!def) return [];
  const base = inst.level * H + Y0;
  return pieceOccupancy(def).map((o) => {
    const [cx, cz] = rotCell(o.x, o.z, inst.rot);
    return { x: inst.x + cx, z: inst.z + cz, y0: base + o.y0, y1: base + o.y1 };
  });
}

export function occOverlap(a: OccWorld[], b: OccWorld[]) {
  for (const p of a) for (const q of b) {
    if (p.x === q.x && p.z === q.z && p.y0 < q.y1 - 0.6 && q.y0 < p.y1 - 0.6) return true;
  }
  return false;
}

export function validateTrack(track: TrackData): Validation {
  const errors: string[] = [];
  const warnings: string[] = [];
  const pieces = track.pieces;
  const bad = new Set<number>();

  // unknown types
  pieces.forEach((p, i) => { if (!getPiece(p.type)) { errors.push(`Unknown piece "${p.type}"`); bad.add(i); } });

  // overlaps
  const occ = pieces.map((p) => pieceOccWorld(p));
  const overlaps: [number, number][] = [];
  for (let i = 0; i < pieces.length; i++) for (let j = i + 1; j < pieces.length; j++) {
    if (occOverlap(occ[i], occ[j])) { overlaps.push([i, j]); bad.add(i); bad.add(j); }
  }
  if (overlaps.length) errors.push(`${overlaps.length} overlapping piece pair${overlaps.length > 1 ? 's' : ''}`);

  // ends
  const ends: WorldEnd[] = [];
  pieces.forEach((p, i) => ends.push(...pieceEnds(p, i)));
  const byKey = new Map<string, WorldEnd[]>();
  for (const e of ends) { const l = byKey.get(e.key) ?? []; l.push(e); byKey.set(e.key, l); }
  const partner = (e: WorldEnd) => (byKey.get(e.key) ?? []).find((o) => o.piece !== e.piece && o.dir === (e.dir + 2) % 4) ?? null;
  const openEnds = ends.filter((e) => !partner(e));

  const starts = pieces.map((p, i) => (getPiece(p.type)?.gate === 'start' ? i : -1)).filter((i) => i >= 0);
  if (starts.length === 0) errors.push('No Start Line placed');
  if (starts.length > 1) { errors.push('More than one Start Line'); starts.slice(1).forEach((i) => bad.add(i)); }

  let route: Route | null = null;
  if (starts.length >= 1) {
    route = walkRoute(track, starts[0], ends, partner);
    if (!route.complete) {
      errors.push(route.circuit ? 'Route is broken' : 'Route never reaches a Finish Line — keep building from the green arrow');
    }
    const onRoute = new Set(route.pieces.map((r) => r.index));
    const strayCps = pieces.filter((p, i) => getPiece(p.type)?.gate === 'checkpoint' && !onRoute.has(i)).length;
    if (strayCps) warnings.push(`${strayCps} checkpoint${strayCps > 1 ? 's are' : ' is'} not on the route`);
    const strayRoad = pieces.filter((p, i) => !getPiece(p.type)?.scenery && !onRoute.has(i)).length - strayCps;
    if (strayRoad > 0) warnings.push(`${strayRoad} road piece${strayRoad > 1 ? 's are' : ' is'} not connected to the route`);
    if (route.complete && route.gates.filter((g) => g.kind === 'checkpoint').length === 0) warnings.push('Tip: add checkpoints so drivers can recover');
  }

  return { ok: errors.length === 0, errors, warnings, openEnds, overlaps, route, badPieces: bad };
}

function walkRoute(track: TrackData, startIdx: number, ends: WorldEnd[], partner: (e: WorldEnd) => WorldEnd | null): Route {
  const pieces = track.pieces;
  const endsOf = (i: number) => ends.filter((e) => e.piece === i);
  const routePieces: RoutePiece[] = [{ index: startIdx, reversed: false }];
  const visited = new Set<number>([startIdx]);
  let cur = endsOf(startIdx)[1];
  let complete = false, circuit = false;
  for (let guard = 0; guard < 2000 && cur; guard++) {
    const nxt = partner(cur);
    if (!nxt) break;
    if (nxt.piece === startIdx) { complete = true; circuit = true; break; }
    if (visited.has(nxt.piece)) break;
    visited.add(nxt.piece);
    const reversed = nxt.end === 1;
    routePieces.push({ index: nxt.piece, reversed });
    if (getPiece(pieces[nxt.piece].type).gate === 'finish') { complete = true; break; }
    cur = endsOf(nxt.piece).find((e) => e.end !== nxt.end)!;
  }

  // samples & gates
  const samples: RouteSample[] = [];
  const pieceStartSample: number[] = [];
  const gates: Gate[] = [];
  let dist = 0;
  routePieces.forEach((rp, ri) => {
    const inst = pieces[rp.index];
    const def = getPiece(inst.type);
    let segs = worldFrames(inst, def).map((s, si) => s.map((f) => ({ ...f, stunt: !!def.segments[si].adhesive })));
    if (rp.reversed) segs = segs.slice().reverse().map((s) => s.slice().reverse().map((f) => ({ ...f, t: f.t.clone().negate(), r: f.r.clone().negate() })));
    pieceStartSample.push(samples.length);
    for (const seg of segs) {
      for (const f of seg) {
        const last = samples[samples.length - 1];
        if (last) {
          const step = last.p.distanceTo(f.p);
          if (step < 0.05) continue;
          dist += step > 40 ? step : step; // gaps (jumps) included as straight-line distance
        }
        samples.push({ p: f.p, t: f.t, u: f.u, d: dist, piece: rp.index, routeIdx: ri, stunt: f.stunt });
      }
    }
    if (def.gate && (def.gate === 'checkpoint' || def.gate === 'finish' || (def.gate === 'start' && ri === 0))) {
      const fr = segs[0][Math.floor(segs[0].length / 2)];
      const g: Gate = { kind: def.gate, piece: rp.index, pos: fr.p.clone(), fwd: fr.t.clone(), up: fr.u.clone(), right: fr.r.clone() };
      if (def.gate !== 'start') gates.push(g);
    }
  });
  if (circuit) {
    const inst = pieces[startIdx];
    const fr = worldFrames(inst, getPiece(inst.type))[0];
    const f = fr[Math.floor(fr.length / 2)];
    gates.push({ kind: 'finish', piece: startIdx, pos: f.p.clone(), fwd: f.t.clone(), up: f.u.clone(), right: f.r.clone() });
  }
  const minSpeed = routePieces.map((rp) => getPiece(pieces[rp.index].type)?.minSpeed ?? 0);
  return { pieces: routePieces, circuit, complete, gates, samples, length: dist, pieceStartSample, minSpeed };
}
