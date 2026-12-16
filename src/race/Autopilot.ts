/**
 * Autopilot — follows the route centreline. Used for the attract-mode demo
 * behind the main menu and by the automated physics test harness.
 */
import * as THREE from 'three';
import { Route } from '../track/TrackValidator';
import { Controls, VehiclePhysics } from '../vehicle/VehiclePhysics';
import { clamp } from '../core/util';

export class Autopilot {
  idx = 0;
  private stuckT = 0;
  private reverseT = 0;
  constructor(public route: Route) {}

  reset() { this.idx = 0; }

  drive(car: VehiclePhysics, out: Controls, dt = 1 / 240) {
    const s = this.route.samples;
    // nearest sample in a moving window
    let best = this.idx, bd = Infinity;
    for (let i = Math.max(0, this.idx - 10); i < Math.min(s.length, this.idx + 80); i++) {
      const d = s[i].p.distanceToSquared(car.pos);
      if (d < bd) { bd = d; best = i; }
    }
    if (bd > 15 * 15) { // lost (respawned / fell): global search
      for (let i = 0; i < s.length; i++) { const d = s[i].p.distanceToSquared(car.pos); if (d < bd) { bd = d; best = i; } }
    }
    this.idx = best;
    const speed = car.speed;
    const look = 7 + speed * 0.45;
    let j = best;
    while (j < s.length - 1 && s[j].d - s[best].d < look) j++;
    const target = s[j].p;
    const inv = car.quat.clone().invert();
    const local = target.clone().sub(car.pos).applyQuaternion(inv);
    const ang = Math.atan2(local.x, Math.max(0.5, local.z));
    out.steer = clamp(-ang * 2.6, -1, 1);

    // curvature ahead → target speed (only for flat-ish horizontal bends)
    let vmax = 999;
    for (let k = best; k < s.length - 1 && s[k].d - s[best].d < 25 + speed * 1.2; k += 3) {
      const a = s[k], b = s[Math.min(s.length - 1, k + 6)];
      if (a.u.y < 0.9 || a.stunt || b.stunt) continue;
      const ta = new THREE.Vector2(a.t.x, a.t.z).normalize(), tb = new THREE.Vector2(b.t.x, b.t.z).normalize();
      const dAng = Math.acos(clamp(ta.dot(tb), -1, 1));
      const dd = b.d - a.d;
      if (dAng > 0.02 && dd > 0) {
        const R = dd / dAng;
        const v = Math.sqrt(R * 9.81 * car.def.grip * 0.95) + 2;
        const distTo = a.d - s[best].d;
        // allow braking distance
        const allowed = Math.sqrt(v * v + 2 * 6.5 * Math.max(0, distTo - speed * 0.25));
        vmax = Math.min(vmax, allowed);
      }
    }
    const fs = car.forwardSpeed;
    out.handbrake = false;
    if (fs > vmax + 1) { out.throttle = 0; out.brake = clamp((fs - vmax) / 3, 0.35, 1); }
    else { out.throttle = 1; out.brake = 0; }
    // unstick: reverse briefly if wedged against something
    if (car.grounded > 0 && speed < 1 && out.throttle > 0.5) this.stuckT += dt; else this.stuckT = Math.max(0, this.stuckT - dt / 2);
    if (this.stuckT > 1.2) { this.reverseT = 1.4; this.stuckT = 0; }
    if (this.reverseT > 0) { this.reverseT -= dt; out.throttle = 0; out.brake = 1; out.steer = -out.steer; }
    // keep the car level in the air
    if (car.grounded === 0) {
      const wl = new THREE.Vector3(0, 1, 0).applyQuaternion(inv);
      const p = clamp(wl.z * 2.5, -1, 1);
      out.throttle = Math.max(0, p);
      out.brake = Math.max(0, -p);
      out.steer = clamp(-wl.x * 2, -1, 1);
    }
    return out;
  }
}
