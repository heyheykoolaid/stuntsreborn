/**
 * TrackStats — numbers about a drivable route: length, elevation, stunt counts,
 * a difficulty rating and an estimated lap time. Pure (no rendering), used by the
 * editor panel and by tests.
 */
import * as THREE from 'three';
import type { Route } from './TrackValidator';
import type { TrackData } from './TrackTypes';

export interface TrackStats {
  length: number;                    // m
  climb: number;                     // m gained in total
  drop: number;                      // m lost in total
  maxHeight: number;                 // m above the lowest point
  stunts: number;                    // stunt pieces on the route
  stuntCounts: Record<string, number>;
  curves: number;                    // sharp flat bends
  difficulty: number;                // 1..5
  difficultyName: string;
  estTime: number;                   // s, for a typical car driven cleanly
}

const STUNT_WEIGHT: Record<string, number> = { jumpS: 1, jumpL: 2, loop: 1.5, corkscrew: 2, barrel: 1.5, wallL: 1.5, wallR: 1.5 };
export const STUNT_LABEL: Record<string, string> = { jumpS: 'small jump', jumpL: 'big jump', loop: 'loop', corkscrew: 'corkscrew', barrel: 'barrel roll', wallL: 'wall ride', wallR: 'wall ride' };
const DIFF_NAMES = ['', 'Easy', 'Medium', 'Hard', 'Extreme', 'Legendary'];

// reference car for the estimate (a mid-range car; the Vela GT behaves like this)
const TYPICAL_DRIVER = 1.15;
const REF = { grip: 1.3, accelPerSpeed: 200, maxAccel: 8, brake: 8.5, top: 58 };

export function computeTrackStats(route: Route, track: Pick<TrackData, 'pieces'>): TrackStats {
  const s = route.samples;
  let climb = 0, drop = 0, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < s.length; i++) {
    const y = s[i].p.y;
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    if (i > 0) { const dy = y - s[i - 1].p.y; if (dy > 0) climb += dy; else drop -= dy; }
  }

  const stuntCounts: Record<string, number> = {};
  let stunts = 0, weight = 0;
  route.pieces.forEach((rp, i) => {
    if (!(route.minSpeed[i] > 0)) return;
    const type = track.pieces[rp.index]?.type ?? '';
    stuntCounts[type] = (stuntCounts[type] ?? 0) + 1;
    stunts++; weight += STUNT_WEIGHT[type] ?? 1;
  });

  // corner-speed cap per sample (flat bends only; stunts are driven straight through)
  const n = s.length;
  const cap = new Array<number>(n).fill(REF.top);
  let curves = 0, inCurve = false;
  for (let i = 0; i < n - 1; i++) {
    const a = s[i], b = s[Math.min(n - 1, i + 6)];
    if (a.u.y < 0.9 || a.stunt || b.stunt) { inCurve = false; continue; }
    const ta = new THREE.Vector2(a.t.x, a.t.z).normalize(), tb = new THREE.Vector2(b.t.x, b.t.z).normalize();
    const dAng = Math.acos(THREE.MathUtils.clamp(ta.dot(tb), -1, 1));
    const dd = b.d - a.d;
    if (dAng > 0.02 && dd > 0) {
      const R = dd / dAng;
      const v = Math.sqrt(R * 9.81 * REF.grip * 0.95) + 2;
      cap[i] = Math.min(REF.top, v);
      if (v < 30 && !inCurve) { curves++; inCurve = true; }
      if (v >= 30) inCurve = false;
    } else inCurve = false;
  }
  // forward (acceleration) and backward (braking) passes
  const v = cap.slice();
  v[0] = Math.min(v[0], 3);
  for (let i = 1; i < n; i++) {
    const ds = Math.max(0.01, s[i].d - s[i - 1].d);
    const a = Math.min(REF.maxAccel, REF.accelPerSpeed / Math.max(v[i - 1], 8));
    v[i] = Math.min(v[i], Math.sqrt(v[i - 1] * v[i - 1] + 2 * a * ds));
  }
  for (let i = n - 2; i >= 0; i--) {
    const ds = Math.max(0.01, s[i + 1].d - s[i].d);
    v[i] = Math.min(v[i], Math.sqrt(v[i + 1] * v[i + 1] + 2 * REF.brake * ds));
  }
  let estTime = 0;
  for (let i = 1; i < n; i++) {
    const ds = s[i].d - s[i - 1].d;
    estTime += ds / Math.max(1, (v[i] + v[i - 1]) / 2);
  }
  estTime *= TYPICAL_DRIVER; // calibrated against autopilot runs (tests/stats.ts)

  const length = route.length;
  const score = weight + curves * 0.35 + length / 700 + climb / 60;
  const difficulty = score < 3.5 ? 1 : score < 7 ? 2 : score < 10 ? 3 : score < 14 ? 4 : 5;
  return { length, climb, drop, maxHeight: maxY - minY, stunts, stuntCounts, curves, difficulty, difficultyName: DIFF_NAMES[difficulty], estTime };
}
