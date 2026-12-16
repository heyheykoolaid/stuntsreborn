/**
 * ReplayManager / GhostSystem — runs are recorded as fixed-rate transform
 * frames (position, orientation, steer, wheel spin, rpm, speed), which is
 * compact, deterministic to play back and independent of physics changes.
 */
import * as THREE from 'three';

export const REPLAY_HZ = 30;
export const STRIDE = 11; // t, px,py,pz, qx,qy,qz,qw, steer, speed, rpm

export interface ReplayFrame { pos: THREE.Vector3; quat: THREE.Quaternion; steer: number; speed: number; rpm: number }

export class Recorder {
  frames: number[] = [];
  private acc = 0;
  private t = 0;
  reset() { this.frames = []; this.acc = 0; this.t = 0; }
  push(dt: number, pos: THREE.Vector3, q: THREE.Quaternion, steer: number, speed: number, rpm: number, force = false) {
    this.t += dt; this.acc += dt;
    if (!force && this.acc < 1 / REPLAY_HZ && this.frames.length) return;
    this.acc = 0;
    const r = (n: number, k = 1000) => Math.round(n * k) / k;
    this.frames.push(r(this.t), r(pos.x, 100), r(pos.y, 100), r(pos.z, 100), r(q.x, 10000), r(q.y, 10000), r(q.z, 10000), r(q.w, 10000), r(steer, 100), r(speed, 10), Math.round(rpm));
  }
  get duration() { return this.frames.length ? this.frames[this.frames.length - STRIDE] : 0; }
}

/** Sample a recorded frame buffer at time t (linear + slerp interpolation). */
export class Playback {
  constructor(public frames: number[]) {}
  get count() { return Math.floor(this.frames.length / STRIDE); }
  get duration() { return this.count ? this.frames[(this.count - 1) * STRIDE] : 0; }
  private idx = 0;
  private qa = new THREE.Quaternion();
  private qb = new THREE.Quaternion();
  sample(t: number, out: ReplayFrame): ReplayFrame {
    const f = this.frames, n = this.count;
    if (!n) return out;
    if (this.idx >= n || f[this.idx * STRIDE] > t) this.idx = 0;
    while (this.idx < n - 1 && f[(this.idx + 1) * STRIDE] <= t) this.idx++;
    const a = this.idx * STRIDE, b = Math.min(n - 1, this.idx + 1) * STRIDE;
    const ta = f[a], tb = f[b];
    const k = tb > ta ? Math.min(1, Math.max(0, (t - ta) / (tb - ta))) : 0;
    out.pos.set(f[a + 1] + (f[b + 1] - f[a + 1]) * k, f[a + 2] + (f[b + 2] - f[a + 2]) * k, f[a + 3] + (f[b + 3] - f[a + 3]) * k);
    this.qa.set(f[a + 4], f[a + 5], f[a + 6], f[a + 7]); this.qb.set(f[b + 4], f[b + 5], f[b + 6], f[b + 7]);
    out.quat.slerpQuaternions(this.qa, this.qb, k);
    out.steer = f[a + 8] + (f[b + 8] - f[a + 8]) * k;
    out.speed = f[a + 9] + (f[b + 9] - f[a + 9]) * k;
    out.rpm = f[a + 10] + (f[b + 10] - f[a + 10]) * k;
    return out;
  }
  /** Velocity estimate (for cameras) */
  velocity(t: number, out: THREE.Vector3) {
    const a = this.sample(Math.max(0, t - 0.05), { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), steer: 0, speed: 0, rpm: 0 }).pos.clone();
    const b = this.sample(t + 0.05, { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), steer: 0, speed: 0, rpm: 0 }).pos;
    return out.subVectors(b, a).divideScalar(0.1);
  }
}

export function newFrame(): ReplayFrame { return { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), steer: 0, speed: 0, rpm: 0 }; }
