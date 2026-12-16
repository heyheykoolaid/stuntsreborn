/**
 * TrackPieceLibrary — every snap-together track piece is defined here as a
 * set of parametric centerline segments in LOCAL piece space.
 *
 * Local space convention:
 *  - The piece's anchor cell is (0,0). Cell (cx,cz) spans x∈[cx*S-S/2, cx*S+S/2].
 *  - The ENTRY end is always the south edge of cell (0,0): (0, 0, -S/2), heading +Z.
 *  - Facing +Z, LEFT is +X (three.js is right handed, y up).
 *  - The EXIT end is described by a cell, an outward direction and a level delta.
 *  - Direction indices: 0:+Z  1:+X  2:-Z  3:-X
 *
 * Adding a piece = adding one entry to PIECES. Footprint/occupancy is derived
 * automatically from the geometry, so nothing else needs to change.
 */
import * as THREE from 'three';
import { smootherstep, smoothstep, clamp01 } from '../core/util';

export const S = 24;          // grid cell size (m)
export const H = 4;           // height of one level (m)
export const ROAD_W = 10;     // road width (m)
export const HW = ROAD_W / 2;
export const Y0 = 0.2;        // road surface lift above the ground plane
export const BARRIER_H = 1.1;
export const SLAB = 0.55;     // road slab thickness

export type Category = 'road' | 'curves' | 'elevation' | 'stunts' | 'special' | 'scenery';
export const CATEGORIES: { id: Category; name: string }[] = [
  { id: 'road', name: 'Road' },
  { id: 'curves', name: 'Curves' },
  { id: 'elevation', name: 'Elevation' },
  { id: 'stunts', name: 'Stunts' },
  { id: 'special', name: 'Structures' },
  { id: 'scenery', name: 'Scenery' },
];

export interface PathSample { p: THREE.Vector3; up?: THREE.Vector3; roll?: number }
export interface Segment {
  fn: (t: number) => PathSample;
  adhesive?: boolean;     // stunt surface: gravity follows the road at speed
  barriers?: boolean;     // default true
  bankLift?: boolean;     // lift centerline so a banked inner edge stays above the entry plane
  noSupports?: boolean;
  heartline?: number;     // roll around a pivot this far above the road (car CG height) instead of the road surface
  skipBarrier?: -1 | 1;   // omit the barrier on this side (-1 = left/+X side, 1 = right)
}
export interface ExitDef { x: number; z: number; dir: number; dl: number }
export type Deco = 'tunnel' | 'bridge' | 'trees' | 'rock' | 'building' | 'grandstand' | 'tower';
export interface PieceDef {
  id: string;
  name: string;
  category: Category;
  desc: string;
  segments: Segment[];
  exit: ExitDef | null;
  gate?: 'start' | 'finish' | 'checkpoint';
  deco?: Deco;
  scenery?: boolean;
  /** Entry speed (m/s) this piece needs; recovery respawns with at least this much when close. */
  minSpeed?: number;
}

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const DEG = Math.PI / 180;
/** 0 at both ends, 1 in the middle with smooth ramps of width w. */
const plateau = (t: number, w = 0.3) => smootherstep(t / w) * smootherstep((1 - t) / w);

/** Chain several sub-paths into one segment parametrised by arc length. */
function compose(parts: { len: number; fn: (t: number) => PathSample }[]): (t: number) => PathSample {
  const total = parts.reduce((a, p) => a + p.len, 0);
  return (t: number) => {
    let d = clamp01(t) * total;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (d <= p.len || i === parts.length - 1) return p.fn(clamp01(d / p.len));
      d -= p.len;
    }
    return parts[parts.length - 1].fn(1);
  };
}

// ---------------------------------------------------------------- builders
function straight(id: string, name: string, cells: number, extra: Partial<PieceDef> = {}): PieceDef {
  return {
    id, name, category: 'road', desc: `${cells * S} m straight`,
    segments: [{ fn: (t) => ({ p: v(0, 0, -S / 2 + t * S * cells) }) }],
    exit: { x: 0, z: cells - 1, dir: 0, dl: 0 },
    ...extra,
  };
}

/**
 * Asymmetric ramp profile: the concave (compression) part is short and the
 * convex crest is long, so ordinary ramps don't launch the car at speed.
 * a = fraction of the length spent accelerating vertically.
 */
function rampProfile(t: number, a: number) {
  t = clamp01(t);
  if (t < a) return t * t / a;
  const w = 1 - t;
  return 1 - w * w / (1 - a);
}

function slope(id: string, name: string, cells: number, dl: number, desc: string): PieceDef {
  const a = dl > 0 ? 0.3 : 0.7; // crest is at the top: long for climbs, at the start for drops
  return {
    id, name, category: 'elevation', desc,
    segments: [{ fn: (t) => ({ p: v(0, dl * H * rampProfile(t, a), -S / 2 + t * S * cells) }) }],
    exit: { x: 0, z: cells - 1, dir: 0, dl },
  };
}

/** Quarter turn. s=+1 turns left (toward +X), s=-1 turns right. k = size (0,1,2). */
function curve(id: string, name: string, k: number, s: number, opts: { bank?: number; dl?: number; adhesive?: boolean; cat?: Category; desc?: string } = {}): PieceDef {
  const R = S / 2 + S * k;
  const bank = (opts.bank ?? 0) * DEG;
  const dl = opts.dl ?? 0;
  const pw = bank > 50 * DEG ? 0.4 : 0.45;
  return {
    id, name, category: opts.cat ?? 'curves', desc: opts.desc ?? `Radius ${R} m`,
    segments: [{
      fn: (t) => {
        const a = t * Math.PI / 2;
        return { p: v(s * (R - R * Math.cos(a)), dl * H * smootherstep(t), -S / 2 + R * Math.sin(a)), roll: s * bank * plateau(t, pw) };
      },
      bankLift: bank > 0, adhesive: opts.adhesive,
      skipBarrier: bank > 50 * DEG ? (s > 0 ? -1 : 1) : undefined,
    }],
    exit: { x: s * k, z: k, dir: s > 0 ? 1 : 3, dl },
  };
}

function hairpin(id: string, name: string, s: number): PieceDef {
  const r = S / 2;
  return {
    id, name, category: 'curves', desc: '180° turn',
    segments: [{
      fn: compose([
        { len: S, fn: (t) => ({ p: v(0, 0, -S / 2 + t * S) }) },
        { len: Math.PI * r, fn: (t) => { const a = t * Math.PI; return { p: v(s * (r - r * Math.cos(a)), 0, S / 2 + r * Math.sin(a)), roll: s * 8 * DEG * Math.sin(a) }; } },
        { len: S, fn: (t) => ({ p: v(s * S, 0, S / 2 - t * S) }) },
      ]),
      bankLift: true,
    }],
    exit: { x: s, z: 0, dir: 2, dl: 0 },
  };
}

function spiral(id: string, name: string, s: number): PieceDef {
  const r = S, rise = 3 * H;
  return {
    id, name, category: 'elevation', desc: '360° climbing spiral, +3 levels',
    segments: [{
      fn: compose([
        { len: S, fn: (t) => ({ p: v(0, 0, -S / 2 + t * S) }) },
        { len: 2 * Math.PI * r, fn: (t) => {
          const a = t * Math.PI * 2;
          return { p: v(s * (r - r * Math.cos(a)), rise * smootherstep(t), S / 2 + r * Math.sin(a)), roll: s * 10 * DEG * plateau(t, 0.15) };
        } },
      ]),
      bankLift: true,
    }],
    exit: { x: 0, z: 0, dir: 0, dl: 3 },
  };
}

function scenery(id: string, name: string, deco: Deco, desc: string): PieceDef {
  return { id, name, category: 'scenery', desc, segments: [], exit: null, deco, scenery: true };
}

// ---------------------------------------------------------------- stunts
const LOOP_R = 11, LOOP_SHIFT = 12.5, LOOP_ZC = 16;
const loopPiece: PieceDef = {
  id: 'loop', name: 'Vertical Loop', category: 'stunts', desc: `${LOOP_R * 2} m loop — needs speed!`,
  segments: [
    { fn: (t) => ({ p: v(0, 0, -S / 2 + t * (LOOP_ZC + S / 2)) }) },
    {
      fn: (t) => {
        const a = t * Math.PI * 2;
        return {
          p: v(LOOP_SHIFT * smootherstep(t), LOOP_R - LOOP_R * Math.cos(a), LOOP_ZC + LOOP_R * Math.sin(a)),
          up: v(0, Math.cos(a), -Math.sin(a)),
        };
      },
      adhesive: true, noSupports: true,
    },
    { fn: (t) => ({ p: v(LOOP_SHIFT * (1 - smootherstep(t)), 0, LOOP_ZC + t * (S * 2.5 - LOOP_ZC)) }) },
  ],
  exit: { x: 0, z: 2, dir: 0, dl: 0 },
};

const CORK_R = 3.2, CORK_LEN = 96;
/** Trapezoidal angular-velocity profile: eased in/out, constant twist in the middle. */
function trapezoid(u: number, a = 0.22) {
  const vmax = 1 / (1 - a);
  if (u < a) return 0.5 * vmax * u * u / a;
  if (u > 1 - a) { const w = 1 - u; return 1 - 0.5 * vmax * w * w / a; }
  return 0.5 * vmax * a + vmax * (u - a);
}
const corkscrew: PieceDef = {
  id: 'corkscrew', name: 'Corkscrew', category: 'stunts', desc: 'Helical 360° roll — 5 cells',
  segments: [
    { fn: (t) => ({ p: v(0, 0, -S / 2 + t * 12) }) },
    {
      fn: (t) => {
        const a = trapezoid(t) * Math.PI * 2;
        return { p: v(CORK_R * Math.sin(a), CORK_R * (1 - Math.cos(a)), t * CORK_LEN), up: v(-Math.sin(a), Math.cos(a), 0) };
      },
      adhesive: true, noSupports: true,
    },
    { fn: (t) => ({ p: v(0, 0, CORK_LEN + t * 12) }) },
  ],
  exit: { x: 0, z: 4, dir: 0, dl: 0 },
};

const barrelRoll: PieceDef = {
  id: 'barrel', name: 'Barrel Roll', category: 'stunts', desc: 'Twisting road — full roll over a hump, 4 cells',
  segments: [{
    fn: (t) => ({
      p: v(0, 7 * Math.pow(Math.sin(Math.PI * t), 2), -S / 2 + t * S * 4),
      roll: Math.PI * 2 * trapezoid(clamp01((t - 0.14) / 0.72)),
    }),
    adhesive: true, heartline: 0.9,
  }],
  exit: { x: 0, z: 3, dir: 0, dl: 0 },
};

function jump(id: string, name: string, cells: number, zk: number, hk: number, zl: number, hl: number, desc: string): PieceDef {
  const zEnd = S * cells - S / 2;
  return {
    id, name, category: 'stunts', desc,
    segments: [
      // kicker: curved transition, then a straight lip so the car takes off with no pitch spin
      { fn: (t) => { const L = zk + S / 2, f = 0.55, slope = hk / (L * (1 - f / 2)), z = t * L;
        const y = z < f * L ? slope * z * z / (2 * f * L) : slope * (f * L / 2 + (z - f * L));
        return { p: v(0, y, -S / 2 + z) }; } },
      { fn: (t) => ({ p: v(0, hl * (1 - smootherstep(t)), zl + t * (zEnd - zl)) }) },
    ],
    exit: { x: 0, z: cells - 1, dir: 0, dl: 0 },
  };
}

function chicane(): PieceDef {
  return {
    id: 'chicane', name: 'Chicane', category: 'road', desc: 'S-bend over 2 cells',
    segments: [{ fn: (t) => ({ p: v(4.5 * Math.sin(2 * Math.PI * t) * Math.pow(Math.sin(Math.PI * t), 2), 0, -S / 2 + t * S * 2) }) }],
    exit: { x: 0, z: 1, dir: 0, dl: 0 },
  };
}

// ---------------------------------------------------------------- registry
export const PIECES: PieceDef[] = [
  // Road
  straight('straight', 'Straight', 1),
  straight('straight2', 'Long Straight', 2),
  straight('straight4', 'Runway', 4, { desc: '96 m straight — build speed' }),
  chicane(),
  straight('start', 'Start Line', 1, { gate: 'start', desc: 'Where every run begins' }),
  straight('checkpoint', 'Checkpoint', 1, { gate: 'checkpoint', desc: 'Must be passed in order' }),
  straight('finish', 'Finish Line', 1, { gate: 'finish', desc: 'End of a sprint track' }),
  // Curves
  curve('sharpL', 'Sharp Left', 0, 1),
  curve('sharpR', 'Sharp Right', 0, -1),
  curve('curveL', 'Curve Left', 1, 1),
  curve('curveR', 'Curve Right', 1, -1),
  curve('wideL', 'Wide Left', 2, 1),
  curve('wideR', 'Wide Right', 2, -1),
  hairpin('hairpinL', 'Hairpin Left', 1),
  hairpin('hairpinR', 'Hairpin Right', -1),
  curve('bankL', 'Banked Left', 1, 1, { bank: 20, desc: '20° banked turn' }),
  curve('bankR', 'Banked Right', 1, -1, { bank: 20, desc: '20° banked turn' }),
  // Elevation
  slope('slopeUp', 'Ramp Up', 1, 1, '+1 level'),
  slope('slopeDown', 'Ramp Down', 1, -1, '−1 level'),
  slope('longUp', 'Long Ramp Up', 2, 1, 'Gentle +1 level'),
  slope('longDown', 'Long Ramp Down', 2, -1, 'Gentle −1 level'),
  slope('steepUp', 'Steep Incline', 1, 2, '+2 levels, steep'),
  slope('steepDown', 'Steep Drop', 1, -2, '−2 levels, steep'),
  curve('climbL', 'Climbing Left', 1, 1, { dl: 1, cat: 'elevation', desc: 'Curve, +1 level' }),
  curve('climbR', 'Climbing Right', 1, -1, { dl: 1, cat: 'elevation', desc: 'Curve, +1 level' }),
  spiral('spiralL', 'Spiral Left', 1),
  spiral('spiralR', 'Spiral Right', -1),
  // Stunts
  loopPiece,
  corkscrew,
  barrelRoll,
  jump('jumpS', 'Small Jump', 3, 8, 2.9, 30, 3.0, 'Gap jump — ~90 km/h'),
  jump('jumpL', 'Big Jump', 5, 10, 5.2, 54, 5.0, 'Huge gap — 110+ km/h'),
  curve('wallL', 'Wall Ride Left', 2, 1, { bank: 70, adhesive: true, cat: 'stunts', desc: 'Near-vertical banked wall' }),
  curve('wallR', 'Wall Ride Right', 2, -1, { bank: 70, adhesive: true, cat: 'stunts', desc: 'Near-vertical banked wall' }),
  // Structures
  straight('tunnel', 'Tunnel', 2, { category: 'special', deco: 'tunnel', desc: 'Covered 48 m tunnel' }),
  straight('bridge', 'Truss Bridge', 2, { category: 'special', deco: 'bridge', desc: 'Best used elevated' }),
  // Scenery
  scenery('trees', 'Tree Grove', 'trees', 'A cluster of trees'),
  scenery('rock', 'Boulders', 'rock', 'Rock formation'),
  scenery('building', 'Building', 'building', 'Trackside building'),
  scenery('grandstand', 'Grandstand', 'grandstand', 'Spectator stand'),
  scenery('tower', 'Light Tower', 'tower', 'Floodlight mast'),
];

// speed each stunt needs on entry (m/s), used for recovery run-up help
const MIN_SPEED: Record<string, number> = { jumpS: 29, jumpL: 33, loop: 25, corkscrew: 26, barrel: 25, wallL: 24, wallR: 24 };
for (const p of PIECES) if (MIN_SPEED[p.id]) p.minSpeed = MIN_SPEED[p.id];

export const PIECE_MAP: Record<string, PieceDef> = Object.fromEntries(PIECES.map((p) => [p.id, p]));
export const getPiece = (id: string) => PIECE_MAP[id];

// ---------------------------------------------------------------- frames
export interface Frame { p: THREE.Vector3; t: THREE.Vector3; u: THREE.Vector3; r: THREE.Vector3; d: number }

/** Sample a segment into an orthonormal frame list (local space). */
export function sampleSegment(seg: Segment, spacing = 1.0): Frame[] {
  // estimate length
  let len = 0;
  let prev = seg.fn(0).p;
  for (let i = 1; i <= 64; i++) { const p = seg.fn(i / 64).p; len += p.distanceTo(prev); prev = p; }
  const n = Math.max(4, Math.ceil(len / spacing));
  const frames: Frame[] = [];
  const eps = 1e-4;
  let dist = 0;
  let last: THREE.Vector3 | null = null;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const s = seg.fn(t);
    const a = seg.fn(Math.max(0, t - eps)).p, b = seg.fn(Math.min(1, t + eps)).p;
    const tan = b.sub(a).normalize();
    const up0 = (s.up ?? new THREE.Vector3(0, 1, 0)).clone();
    let u = up0.sub(tan.clone().multiplyScalar(up0.dot(tan)));
    if (u.lengthSq() < 1e-8) u = new THREE.Vector3(0, 1, 0);
    u.normalize();
    let r = new THREE.Vector3().crossVectors(tan, u).normalize();
    const roll = s.roll ?? 0;
    const u0 = u.clone();
    if (roll !== 0) {
      u = u.multiplyScalar(Math.cos(roll)).addScaledVector(r, -Math.sin(roll)).normalize();
      r = new THREE.Vector3().crossVectors(tan, u).normalize();
    }
    const p = s.p.clone();
    if (seg.heartline && roll !== 0) p.addScaledVector(u0, seg.heartline).addScaledVector(u, -seg.heartline);
    if (seg.bankLift && roll !== 0) p.y += (HW + 0.4) * Math.abs(Math.sin(roll));
    if (last) dist += p.distanceTo(last);
    last = p;
    frames.push({ p, t: tan, u, r, d: dist });
  }
  return frames;
}

const frameCache = new Map<string, Frame[][]>();
export function pieceFrames(def: PieceDef): Frame[][] {
  let f = frameCache.get(def.id);
  if (!f) { f = def.segments.map((s) => sampleSegment(s)); frameCache.set(def.id, f); }
  return f;
}

/** Cells (local) occupied by a piece with their height ranges. */
export interface Occ { x: number; z: number; y0: number; y1: number }
const occCache = new Map<string, Occ[]>();
export function pieceOccupancy(def: PieceDef): Occ[] {
  const c = occCache.get(def.id);
  if (c) return c;
  const map = new Map<string, Occ>();
  const add = (x: number, y: number, z: number, top: number) => {
    const cx = Math.floor((x + S / 2) / S), cz = Math.floor((z + S / 2) / S);
    const k = `${cx},${cz}`;
    const o = map.get(k);
    const lo = y - SLAB, hi = y + top;
    if (!o) map.set(k, { x: cx, z: cz, y0: lo, y1: hi });
    else { o.y0 = Math.min(o.y0, lo); o.y1 = Math.max(o.y1, hi); }
  };
  if (def.scenery) {
    map.set('0,0', { x: 0, z: 0, y0: 0, y1: 12 });
  } else {
    for (const seg of pieceFrames(def)) {
      for (let i = 1; i < seg.length - 1; i++) {
        const f = seg[i];
        for (const o of [-HW + 0.5, 0, HW - 0.5]) {
          const q = f.p.clone().addScaledVector(f.r, o);
          add(q.x, Math.min(q.y, q.y + f.u.y * 2), q.z, Math.max(1.2, f.u.y * 2.5));
        }
      }
    }
  }
  const out = [...map.values()];
  occCache.set(def.id, out);
  return out;
}

// ---------------------------------------------------------------- grid math
export const DIRS: [number, number][] = [[0, 1], [1, 0], [0, -1], [-1, 0]];
/** Rotate a local cell offset by rot quarter turns (matches Object3D.rotation.y = rot*π/2). */
export function rotCell(x: number, z: number, rot: number): [number, number] {
  switch (((rot % 4) + 4) % 4) {
    case 0: return [x, z];
    case 1: return [z, -x];
    case 2: return [-x, -z];
    default: return [-z, x];
  }
}
