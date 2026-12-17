/**
 * RaceLogic — presentation-free race rules: spawn, gates, timing, recovery.
 * Shared by the game, the replay system and the headless test harness.
 */
import * as THREE from 'three';
import { Route } from '../track/TrackValidator';
import { VehiclePhysics } from '../vehicle/VehiclePhysics';
import { SURF_STUNT } from '../track/Geo';

export interface Snapshot { pos: THREE.Vector3; quat: THREE.Quaternion; speed: number; routeIdx: number; gateIdx: number }
export type RaceEvent =
  | { type: 'checkpoint'; index: number; time: number; split: number }
  | { type: 'finish'; time: number }
  | { type: 'wrongGate' };

const _m = new THREE.Matrix4();

export function frameQuat(fwd: THREE.Vector3, up: THREE.Vector3) {
  const f = fwd.clone().normalize();
  const u = up.clone().addScaledVector(f, -up.dot(f)).normalize();
  const l = new THREE.Vector3().crossVectors(u, f); // +X (left)
  _m.makeBasis(l, u, f);
  return new THREE.Quaternion().setFromRotationMatrix(_m);
}

export class RaceLogic {
  route: Route;
  time = 0;
  running = false;
  finished = false;
  nextGate = 0;
  splits: number[] = [];
  maxRouteIdx = 0;
  /** route piece currently under the car (-1 when off the route) */
  curRouteIdx = -1;
  snapshots: Snapshot[] = [];
  private lastSnapRoute = -1;
  private prevPos = new THREE.Vector3();
  private recoverChain = 0;
  private lastRecoverTime = -99;
  freeDrive = false;

  constructor(route: Route) { this.route = route; }

  spawnPose() {
    const s = this.route.samples;
    // a few metres behind the start gate, on the start piece
    const gateD = s[Math.floor((this.route.pieceStartSample[1] ?? s.length) / 2)]?.d ?? 12;
    const target = Math.max(0, gateD - 7);
    let i = 0;
    while (i < s.length - 1 && s[i].d < target) i++;
    const smp = s[i];
    const pos = smp.p.clone().addScaledVector(smp.u, 0.85);
    return { pos, quat: frameQuat(smp.t, smp.u) };
  }

  reset(car: VehiclePhysics) {
    const { pos, quat } = this.spawnPose();
    car.setPose(pos, quat, 0);
    this.time = 0; this.running = false; this.finished = false; this.nextGate = 0; this.splits = [];
    this.maxRouteIdx = 0; this.snapshots = []; this.lastSnapRoute = -1; this.recoverChain = 0;
    this.prevPos.copy(pos);
    this.snapshots.push({ pos: pos.clone(), quat: quat.clone(), speed: 0, routeIdx: 0, gateIdx: 0 });
  }

  /** Call once per physics step after car.step(). */
  update(car: VehiclePhysics, dt: number): RaceEvent[] {
    const ev: RaceEvent[] = [];
    if (this.running && !this.finished) this.time += dt;

    // progress along the route via the piece under the wheels
    const ri = this.route.pieces.findIndex((p) => p.index === car.onPiece);
    this.curRouteIdx = ri;
    if (ri >= 0) {
      if (ri > this.maxRouteIdx && ri <= this.maxRouteIdx + 3) this.maxRouteIdx = ri;
      // recovery snapshot when entering a new route piece in a good state
      const upright = car.up.dot(this.route.samples[this.route.pieceStartSample[ri]].u) > 0.7;
      const onStunt = car.wheels.some((w) => w.surf === SURF_STUNT && w.contact);
      if (ri !== this.lastSnapRoute && ri >= this.maxRouteIdx && car.grounded >= 3 && upright && !onStunt) {
        this.lastSnapRoute = ri;
        const si = this.route.pieceStartSample[ri];
        const smp = this.route.samples[Math.min(si + 2, this.route.samples.length - 1)];
        this.snapshots.push({
          pos: smp.p.clone().addScaledVector(smp.u, 0.85), quat: frameQuat(smp.t, smp.u),
          speed: Math.max(0, Math.min(car.forwardSpeed, 60)), routeIdx: ri, gateIdx: this.nextGate,
        });
        if (this.snapshots.length > 60) this.snapshots.shift();
      }
    }

    // gates
    if (!this.freeDrive && this.running && !this.finished) {
      const g = this.route.gates[this.nextGate];
      if (g) {
        const d0 = this.prevPos.clone().sub(g.pos).dot(g.fwd);
        const d1 = car.pos.clone().sub(g.pos).dot(g.fwd);
        if (d0 < 0 && d1 >= 0) {
          const hit = car.pos.clone().sub(g.pos);
          const lateral = Math.abs(hit.dot(g.right)), vertical = hit.dot(g.up);
          const isFinish = this.nextGate === this.route.gates.length - 1;
          const progressOk = !this.route.circuit || !isFinish || this.maxRouteIdx >= this.route.pieces.length - 2;
          if (lateral < 7.5 && vertical > -2 && vertical < 9 && progressOk) {
            this.splits.push(this.time);
            if (isFinish) { this.finished = true; ev.push({ type: 'finish', time: this.time }); }
            else ev.push({ type: 'checkpoint', index: this.nextGate, time: this.time, split: this.time });
            this.nextGate++;
          }
        }
      }
    }
    this.prevPos.copy(car.pos);
    return ev;
  }

  /** Speed needed for the first stunt within ~160 m ahead of a route piece's start. */
  speedNeeded(routeIdx: number) {
    const r = this.route;
    if (!r.minSpeed) return 0;
    const d0 = r.samples[r.pieceStartSample[routeIdx]]?.d ?? 0;
    for (let i = routeIdx; i < r.pieces.length; i++) {
      const d = (r.samples[r.pieceStartSample[i]]?.d ?? 0) - d0;
      if (d > 160) break;
      if (r.minSpeed[i] > 0) {
        // only when the run-up is (nearly) straight — never fire the car into a corner
        const a = r.pieceStartSample[routeIdx], b = r.pieceStartSample[i];
        const t0 = r.samples[a].t;
        for (let k = a; k <= b; k += 2) {
          const t = r.samples[k].t;
          const dot = (t.x * t0.x + t.z * t0.z) / Math.max(1e-6, Math.hypot(t.x, t.z) * Math.hypot(t0.x, t0.z));
          if (dot < 0.94) return 0;
        }
        return r.minSpeed[i] * 1.06;
      }
    }
    return 0;
  }

  /** Respawn at the latest safe point; pressing again quickly steps further back. */
  recover(car: VehiclePhysics, now: number) {
    if (now - this.lastRecoverTime < 2.5) this.recoverChain++; else this.recoverChain = 0;
    this.lastRecoverTime = now;
    const idx = Math.max(0, this.snapshots.length - 1 - this.recoverChain);
    const s = this.snapshots[idx];
    // run-up help: if a speed-critical stunt is close ahead, respawn carrying enough speed for it
    const speed = Math.max(s.speed, this.speedNeeded(s.routeIdx));
    car.setPose(s.pos, s.quat, speed);
    this.prevPos.copy(s.pos);
    s.speed = Math.max(s.speed, speed);
    // trim later snapshots so the next press goes further back
    return s;
  }
}
