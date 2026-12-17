import * as THREE from 'three';
import { CAREER } from '../src/track/DefaultTracks';
import { buildTrack } from '../src/track/TrackBuilder';
import { computeTrackStats } from '../src/track/TrackStats';
const mats: any = new Proxy({}, { get: () => new THREE.MeshBasicMaterial() });
// autopilot (Vela) reference times from tests/sim.ts
const ref: Record<string, number> = { c1: 20.30, c2: 31.31, c3: 57.93, c4: 47.73, c5: 58.10, c6: 25.15, c7: 27.34, c8: 42.75, c9: 26.98, c10: 41.92, c11: 39.45, c12: 48.77 };
for (const t of CAREER) {
  const r = buildTrack(t, mats, { shadows: false }).validation.route;
  if (!r?.complete) { console.log(t.id, 'no route'); continue; }
  const s = computeTrackStats(r, t);
  console.log(`${t.id} ${t.name.padEnd(16)} len=${s.length.toFixed(0).padStart(5)} climb=${s.climb.toFixed(0).padStart(3)} stunts=${s.stunts} curves=${s.curves} diff=${s.difficultyName.padEnd(9)} est=${s.estTime.toFixed(1).padStart(5)} auto=${ref[t.id]} ratio=${(s.estTime / ref[t.id]).toFixed(2)}`);
}
