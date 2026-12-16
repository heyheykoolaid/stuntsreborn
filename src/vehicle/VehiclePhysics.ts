/**
 * VehiclePhysics — custom rigid body with ray-cast suspension and an arcade
 * tyre model. No scripted repositioning: loops, corkscrews and wall rides are
 * driven for real. On stunt surfaces gravity smoothly bends toward the road
 * normal once the car carries enough speed ("stunt adhesion"); too slow and
 * you fall off, exactly as you'd hope.
 *
 * Local car axes: +Z forward, +Y up, +X left.
 */
import * as THREE from 'three';
import { CollisionWorld, PointHit, RayHit } from '../track/CollisionWorld';
import { SURF_GROUND, SURF_SOLID, SURF_STUNT } from '../track/Geo';
import { VehicleDef } from './VehicleDefs';
import { clamp, smoothRange } from '../core/util';

export interface Controls { throttle: number; brake: number; steer: number; handbrake: boolean }

export interface Wheel {
  mount: THREE.Vector3;
  front: boolean;
  driven: boolean;
  comp: number;
  prevComp: number;
  contact: boolean;
  surf: number;
  piece: number;
  normal: THREE.Vector3;
  point: THREE.Vector3;
  spin: number;
  spinVel: number;
  slip: number;
  load: number;
  travel: number; // visual distance from mount to wheel centre
}

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const GRAV = 9.81;

const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3();
const _q = new THREE.Quaternion(), _qi = new THREE.Quaternion();
const _hit: RayHit = { dist: 0, point: new THREE.Vector3(), normal: new THREE.Vector3(), type: 0, piece: -1 };
const _phit: PointHit = { dist: 0, point: new THREE.Vector3(), normal: new THREE.Vector3(), type: 0, piece: -1 };

export class VehiclePhysics {
  def: VehicleDef;
  world: CollisionWorld;
  pos = new THREE.Vector3();
  vel = new THREE.Vector3();
  quat = new THREE.Quaternion();
  angVel = new THREE.Vector3();
  controls: Controls = { throttle: 0, brake: 0, steer: 0, handbrake: false };

  wheels: Wheel[] = [];
  steerAngle = 0;
  gear = 1;
  rpm = 900;
  shiftTimer = 0;
  grounded = 0;
  airTime = 0;
  time = 0;
  stuntFactor = 0;
  lastStuntTime = -10;
  lastStuntN = new THREE.Vector3(0, 1, 0);
  private stuntNS = new THREE.Vector3(0, 1, 0);   // smoothed stunt normal
  private stuntRate = new THREE.Vector3();         // angular velocity of the surface frame
  private hadStunt = false;
  private stuntH = 0;          // COM height above the stunt surface (last step)
  private rideH = 0.7;         // nominal COM height above the road
  frozen = false;
  offTrack = false;
  onPiece = -1;
  damage = 0;
  /** false = classic 1990 behaviour: pure ballistic flight, no input or assists in the air. */
  airControlEnabled = true;

  // events consumed by audio/fx each frame
  events = { landing: 0, crash: 0, crashPos: new THREE.Vector3(), scrape: 0, shift: 0 };

  private mass: number;
  private invMass: number;
  private invI = new THREE.Vector3();
  private k: number;
  private c: number;
  private cd: number;
  private gearTop: number[] = [];
  private bodyPts: THREE.Vector3[] = [];
  private bodyR = 0.3;

  constructor(def: VehicleDef, world: CollisionWorld) {
    this.def = def;
    this.world = world;
    this.mass = def.mass;
    this.invMass = 1 / def.mass;
    const w = def.width, h = def.height * 0.8, l = def.length;
    const s = 1.6; // inertia scale (arcade stability)
    const Ix = (def.mass / 12) * (h * h + l * l) * s;
    const Iy = (def.mass / 12) * (w * w + l * l) * s;
    const Iz = (def.mass / 12) * (w * w + h * h) * s * 1.4;
    this.invI.set(1 / Ix, 1 / Iy, 1 / Iz);
    const mq = def.mass / 4;
    this.k = mq * Math.pow(2 * Math.PI * def.suspFreq, 2);
    this.c = 2 * def.suspDamp * Math.sqrt(this.k * mq);
    this.cd = def.power / Math.pow(def.topSpeed, 3) * 0.92;
    this.rideH = 0.02 + def.suspRest + def.wheelRadius - (def.mass * GRAV / 4) / (def.mass / 4 * Math.pow(2 * Math.PI * def.suspFreq, 2)) + 0.08;
    for (let g = 1; g <= def.gears; g++) this.gearTop.push(def.topSpeed * 1.04 * Math.pow(g / def.gears, 0.78));

    const fz = def.wheelbase / 2, tx = def.track / 2;
    const mk = (x: number, z: number, front: boolean): Wheel => ({
      mount: new THREE.Vector3(x, -0.02, z), front,
      driven: def.drive === 'AWD' || (def.drive === 'FWD' ? front : !front),
      comp: 0, prevComp: 0, contact: false, surf: 0, piece: -1, normal: new THREE.Vector3(0, 1, 0), point: new THREE.Vector3(),
      spin: 0, spinVel: 0, slip: 0, load: 0, travel: def.suspRest,
    });
    this.wheels = [mk(tx, fz, true), mk(-tx, fz, true), mk(tx, -fz, false), mk(-tx, -fz, false)];

    // body collision spheres: ends sit higher so concave stunt surfaces don't scrape
    const hx = w / 2 - 0.12, fl = l / 2 - 0.2, yb = -0.1, ye = 0.08, yt = def.height - 0.75;
    for (const x of [-hx, hx]) for (const z of [-fl, fl]) { this.bodyPts.push(new THREE.Vector3(x, ye, z)); this.bodyPts.push(new THREE.Vector3(x * 0.8, yt, z * 0.55)); }
    this.bodyPts.push(new THREE.Vector3(0, ye, fl + 0.1), new THREE.Vector3(0, ye, -fl - 0.1), new THREE.Vector3(hx, yb, 0), new THREE.Vector3(-hx, yb, 0), new THREE.Vector3(0, yb, 0), new THREE.Vector3(0, yt + 0.05, 0));
  }

  get speed() { return this.vel.length(); }
  get forwardSpeed() { return this.vel.dot(_v1.copy(Z).applyQuaternion(this.quat)); }
  get up() { return new THREE.Vector3(0, 1, 0).applyQuaternion(this.quat); }
  get forward() { return new THREE.Vector3(0, 0, 1).applyQuaternion(this.quat); }
  get rpmNorm() { return clamp((this.rpm - 900) / (this.def.redline - 900), 0, 1); }

  setPose(pos: THREE.Vector3, quat: THREE.Quaternion, speed = 0) {
    this.pos.copy(pos);
    this.quat.copy(quat).normalize();
    this.vel.copy(Z).applyQuaternion(this.quat).multiplyScalar(speed);
    this.angVel.set(0, 0, 0);
    this.steerAngle = 0;
    this.airTime = 0;
    this.gear = 1;
    for (const w of this.wheels) { w.comp = w.prevComp = 0; w.contact = false; w.spinVel = speed / this.def.wheelRadius; }
    this.damage = 0;
  }

  /** world-space inverse inertia applied to v (in place) */
  private applyInvI(v: THREE.Vector3) {
    _qi.copy(this.quat).invert();
    v.applyQuaternion(_qi).multiply(this.invI).applyQuaternion(this.quat);
    return v;
  }

  private applyImpulse(J: THREE.Vector3, rel: THREE.Vector3) {
    this.vel.addScaledVector(J, this.invMass);
    this.angVel.add(this.applyInvI(_v4.crossVectors(rel, J)));
  }

  step(dt: number) {
    this.time += dt;
    const def = this.def;
    const q = this.quat;
    const up = _v1.copy(Y).applyQuaternion(q).clone();
    const fwd = _v1.copy(Z).applyQuaternion(q).clone();
    const left = _v1.copy(X).applyQuaternion(q).clone();
    const speed = this.vel.length();
    const fwdSpeed = this.vel.dot(fwd);
    const ctl = this.controls;

    if (this.frozen) {
      // revving on the start line
      const target = 900 + ctl.throttle * (def.redline - 900) * 0.85;
      this.rpm += (target - this.rpm) * Math.min(1, dt * 6);
      this.vel.set(0, 0, 0); this.angVel.set(0, 0, 0);
      this.probeWheels(up);
      return;
    }

    // ------------------------------------------------ steering
    const maxSteer = def.maxSteer / (1 + Math.max(0, Math.abs(fwdSpeed) - 4) * def.steerFalloff * 0.72);
    const target = -ctl.steer * maxSteer;
    const rate = Math.sign(target - this.steerAngle) === Math.sign(this.steerAngle) || target === 0 ? 7 : 5;
    this.steerAngle += clamp(target - this.steerAngle, -rate * dt, rate * dt);

    // ------------------------------------------------ wheels: ray casts
    this.probeWheels(up);
    let grounded = 0, stuntN = _v2.set(0, 0, 0), stuntCount = 0, groundCount = 0;
    const pieceVotes = new Map<number, number>();
    for (const w of this.wheels) if (w.contact) {
      grounded++;
      if (w.surf === SURF_STUNT) { stuntN.add(w.normal); stuntCount++; }
      if (w.surf === SURF_GROUND) groundCount++;
      if (w.piece >= 0) pieceVotes.set(w.piece, (pieceVotes.get(w.piece) ?? 0) + 1);
    }
    let bestPiece = -1, bestVotes = 0;
    pieceVotes.forEach((v, p) => { if (v > bestVotes) { bestVotes = v; bestPiece = p; } });
    if (bestPiece >= 0) this.onPiece = bestPiece;
    this.offTrack = grounded > 0 && groundCount >= 2;

    // landing detection
    if (grounded > 0 && this.airTime > 0.35) {
      let maxV = 0;
      for (const w of this.wheels) if (w.contact) maxV = Math.max(maxV, (w.comp - w.prevComp) / dt);
      this.events.landing = Math.max(this.events.landing, clamp(maxV / 6, 0.15, 1.5) * Math.min(1, this.airTime));
    }
    this.grounded = grounded;
    if (grounded === 0) this.airTime += dt; else this.airTime = 0;

    // ------------------------------------------------ stunt adhesion
    // the target normal comes from one smooth probe under the centre of mass,
    // not from whichever wheels happen to be touching
    let stuntNormal: THREE.Vector3 | null = null;
    let stuntHeight = -1;
    if (stuntCount > 0 || this.time - this.lastStuntTime < 0.6) {
      const h = this.world.raycast(this.pos, _v3.copy(up).negate(), 4, _hit);
      if (h && h.type === SURF_STUNT) {
        stuntNormal = h.normal.clone();
        stuntHeight = _v4.subVectors(this.pos, h.point).dot(stuntNormal);
        this.lastStuntTime = this.time; this.lastStuntN.copy(stuntNormal);
      } else if (stuntCount > 0) {
        stuntNormal = stuntN.normalize().clone();
        this.lastStuntTime = this.time;
      }
    }
    const sf = stuntNormal ? smoothRange(6, 14, speed) : 0;
    this.stuntFactor = sf;

    const force = new THREE.Vector3();
    const torque = new THREE.Vector3();
    const g = new THREE.Vector3(0, -GRAV, 0);
    if (stuntNormal && sf > 0) {
      // keep the tangential part of real gravity (speed still bleeds on the climb),
      // but bend the normal part toward the road so a fast car stays planted
      const gn = g.dot(stuntNormal);
      g.addScaledVector(stuntNormal, -gn + (gn + (-GRAV - gn) * sf) );
      force.addScaledVector(stuntNormal, -this.mass * 4 * sf);
      // "magnetic" ride-height constraint: if the surface falls away from the car
      // (twisting/rising stunt geometry), pull the car back down onto it
      if (stuntHeight > 0) {
        const hdot = this.hadStunt ? (stuntHeight - this.stuntH) / dt : 0;
        const over = stuntHeight - this.rideH;
        if (over > 0) {
          const a = Math.min(400, 260 * over + 30 * Math.max(0, hdot));
          force.addScaledVector(stuntNormal, -this.mass * a * sf);
        }
        this.stuntH = stuntHeight;
      }
      // align body to the surface (stunt assist) — tracks the rotation rate of the
      // road itself so the car rolls/pitches with twisting sections instead of lagging
      if (this.hadStunt) {
        const prev = this.stuntNS.clone();
        this.stuntNS.lerp(stuntNormal, Math.min(1, dt * 60)).normalize();
        const nDot = this.stuntNS.clone().sub(prev).divideScalar(dt);
        const rate = new THREE.Vector3().crossVectors(this.stuntNS, nDot);
        if (rate.length() > 8) rate.setLength(8);
        this.stuntRate.lerp(rate, Math.min(1, dt * 35));
      } else { this.stuntNS.copy(stuntNormal); this.stuntRate.set(0, 0, 0); }
      const err = _v3.crossVectors(up, stuntNormal);
      const rel = this.angVel.clone().sub(this.stuntRate);
      const relTilt = rel.sub(stuntNormal.clone().multiplyScalar(rel.dot(stuntNormal)));
      this.angVel.addScaledVector(err, 80 * sf * dt).addScaledVector(relTilt, -14 * sf * dt);
    }
    this.hadStunt = !!stuntNormal && sf > 0;
    force.addScaledVector(g, this.mass);

    // ------------------------------------------------ engine & gearbox
    const absV = Math.abs(fwdSpeed);
    this.shiftTimer = Math.max(0, this.shiftTimer - dt);
    const gTop = this.gearTop[this.gear - 1];
    let rpmN = clamp(absV / gTop, 0, 1.05);
    if (fwdSpeed > 1 && rpmN > 0.95 && this.gear < def.gears && ctl.throttle > 0.1) { this.gear++; this.shiftTimer = 0.14; this.events.shift = 1; }
    else if (this.gear > 1 && absV < this.gearTop[this.gear - 2] * 0.62) { this.gear--; }
    rpmN = clamp(absV / this.gearTop[this.gear - 1], 0, 1.05);
    const reversing = fwdSpeed < 0.5 && ctl.brake > 0.1 && ctl.throttle < 0.1;
    let driveForce = 0;
    if (ctl.throttle > 0) {
      const v = Math.max(absV, 1);
      driveForce = ctl.throttle * Math.min(def.accel * this.mass, def.power / v);
      if (this.shiftTimer > 0) driveForce *= 0.35;
      if (fwdSpeed > def.topSpeed * 1.08) driveForce = 0;
    } else if (reversing) {
      driveForce = fwdSpeed > -12 ? -ctl.brake * def.accel * this.mass * 0.5 : 0;
    }
    const engineSpinTarget = grounded === 0 ? (ctl.throttle > 0 ? 1 : 0.15) : Math.max(rpmN, ctl.throttle * 0.15);
    const targetRpm = 900 + (def.redline - 900) * clamp(engineSpinTarget, 0, 1.03);
    this.rpm += (targetRpm - this.rpm) * Math.min(1, dt * (grounded ? 14 : 5));

    // ------------------------------------------------ tyre forces
    const drivenGrounded = this.wheels.filter((w) => w.driven && w.contact).length;
    const braking = (ctl.brake > 0.05 && fwdSpeed > 0.6) || (ctl.throttle > 0.05 && fwdSpeed < -0.6);
    const brakeAmt = ctl.brake > 0.05 && fwdSpeed > 0.6 ? ctl.brake : ctl.throttle;
    const lowSpeed = speed < 2.5;
    for (const w of this.wheels) {
      if (!w.contact) { w.slip = 0; w.load = 0; continue; }
      const n = w.normal;
      // spring
      const x = w.comp;
      const cv = (w.comp - w.prevComp) / dt;
      // progressive bump stop + stiffer rebound damping (no pogo on landings)
      let N = this.k * x + this.c * cv * (cv < 0 ? 2.2 : 1);
      const bumpStart = def.suspRest * 0.72;
      if (x > bumpStart) N += this.k * 14 * (x - bumpStart) + (cv > 0 ? this.c * 3 * cv : 0);
      N = Math.max(0, N);
      w.load = N;
      // tyre frame
      const wf = _v3.copy(Z);
      if (w.front) wf.applyAxisAngle(Y, this.steerAngle);
      wf.applyQuaternion(q);
      const f = wf.addScaledVector(n, -wf.dot(n)).normalize().clone();
      const side = new THREE.Vector3().crossVectors(n, f).normalize();
      const rel = _v4.subVectors(w.point, this.pos).clone();
      const vc = new THREE.Vector3().crossVectors(this.angVel, rel).add(this.vel);
      const vLong = vc.dot(f), vLat = vc.dot(side);
      const surfGrip = w.surf === SURF_GROUND ? 0.72 : w.surf === SURF_SOLID ? 0.85 : w.surf === SURF_STUNT ? 1.4 : 1;
      const mu = def.grip * surfGrip;
      const loadN = Math.min(N, this.mass * GRAV * 1.8); // tyre load sensitivity cap

      let Fx = 0;
      if (w.driven && drivenGrounded) Fx += driveForce / drivenGrounded;
      if (braking) Fx -= Math.sign(vLong) * (def.brake / 4) * brakeAmt * (w.front ? 1.15 : 0.85);
      if (lowSpeed && ctl.throttle < 0.05 && !reversing) Fx -= vLong * this.mass * 0.6;
      Fx -= vLong * 18; // rolling resistance
      let latMul = w.front ? 1 : def.rearGrip;
      if (ctl.handbrake && !w.front) {
        latMul *= 0.42;
        Fx -= Math.sign(vLong) * Math.min(Math.abs(vLong) * this.mass, mu * loadN * 0.7);
      }
      const slipAng = Math.atan2(vLat, Math.max(Math.abs(vLong), 4));
      const peak = 0.15;
      const kk = slipAng / peak;
      const ak = Math.abs(kk);
      const lat = ak < 1 ? kk : Math.sign(kk) * (1 - 0.18 * Math.min(1, (ak - 1) / 2.5));
      let Fy = -mu * loadN * lat * latMul;
      if (lowSpeed) Fy = clamp(-vLat * this.mass * 2.5, -mu * loadN, mu * loadN);
      const maxF = mu * loadN * 1.05;
      const mag = Math.hypot(Fx, Fy);
      if (mag > maxF && mag > 0) { Fx *= maxF / mag; Fy *= maxF / mag; }

      w.slip = Math.max(0, Math.abs(vLat) - 2.0) + (ctl.handbrake && !w.front ? Math.abs(vLong) * 0.3 : 0) + (Math.abs(Fx) > maxF * 0.98 && ctl.throttle > 0.5 && absV < 15 ? 3 : 0);
      w.spinVel = (ctl.handbrake && !w.front) ? w.spinVel * 0.8 : vLong / def.wheelRadius;

      const F = new THREE.Vector3().addScaledVector(n, N).addScaledVector(f, Fx).addScaledVector(side, Fy);
      force.add(F);
      // apply tyre (not spring) forces nearer the CG to limit body roll / flips
      const app = rel.clone().addScaledVector(up, 0.42);
      torque.add(new THREE.Vector3().crossVectors(rel, n.clone().multiplyScalar(N)));
      torque.add(new THREE.Vector3().crossVectors(app, F.clone().addScaledVector(n, -N)));
    }

    // ------------------------------------------------ aero
    force.addScaledVector(this.vel, -this.cd * speed);
    if (grounded > 0) force.addScaledVector(up, -Math.min(speed * speed * 0.55, this.mass * 4));

    // ------------------------------------------------ air control
    const angLocal = this.angVel.clone().applyQuaternion(_q.copy(q).invert());
    if (grounded === 0 && this.airControlEnabled) {
      const ac = def.airControl;
      const pitchIn = ctl.throttle - ctl.brake;
      angLocal.x += pitchIn * ac * dt;
      angLocal.z += ctl.steer * ac * 0.9 * dt;
      angLocal.y += -ctl.steer * ac * 0.35 * dt;
      // gentle self-levelling toward the flight direction
      const st = def.airStability;
      if (st > 0 && sf === 0) {
        const lv = new THREE.Vector3().crossVectors(up, Y).applyQuaternion(_q);
        angLocal.x += lv.x * st * 0.6 * dt; angLocal.z += lv.z * st * 0.6 * dt;
      }
      angLocal.multiplyScalar(1 - 0.35 * dt);
      angLocal.x = clamp(angLocal.x, -4, 4); angLocal.z = clamp(angLocal.z, -4.5, 4.5); angLocal.y = clamp(angLocal.y, -3, 3);
    } else if (grounded === 0) {
      angLocal.multiplyScalar(1 - 0.1 * dt); // classic: momentum only
    } else {
      // damp pitch/roll wobble when on the ground
      angLocal.x *= 1 - Math.min(1, 1.6 * dt);
      angLocal.z *= 1 - Math.min(1, 2.2 * dt);
      if (!ctl.handbrake) angLocal.y *= 1 - Math.min(1, 0.6 * dt);
    }
    this.angVel.copy(angLocal.applyQuaternion(q));

    // ------------------------------------------------ integrate
    this.vel.addScaledVector(force, this.invMass * dt);
    this.angVel.add(this.applyInvI(torque.multiplyScalar(dt)));
    const wl = this.angVel.length();
    if (wl > 12) this.angVel.multiplyScalar(12 / wl);
    this.pos.addScaledVector(this.vel, dt);
    _q.set(this.angVel.x * dt * 0.5, this.angVel.y * dt * 0.5, this.angVel.z * dt * 0.5, 0).multiply(q);
    q.set(q.x + _q.x, q.y + _q.y, q.z + _q.z, q.w + _q.w).normalize();

    for (const w of this.wheels) w.spin += w.spinVel * dt;

    this.resolveBody();
  }

  /** Cast suspension rays; fills wheel contact state. */
  private probeWheels(up: THREE.Vector3) {
    const def = this.def;
    const len = def.suspRest + def.wheelRadius;
    const down = _v3.copy(up).negate().clone();
    for (const w of this.wheels) {
      w.prevComp = w.comp;
      const origin = _v4.copy(w.mount).applyQuaternion(this.quat).add(this.pos);
      const h = this.world.raycast(origin, down, len, _hit);
      if (h && h.normal.dot(up) > 0.3) {
        w.contact = true;
        w.comp = len - h.dist;
        w.surf = h.type; w.piece = h.piece;
        w.normal.copy(h.normal); w.point.copy(h.point);
        w.travel = h.dist - def.wheelRadius;
      } else {
        w.contact = false; w.comp = 0;
        w.travel += (def.suspRest - w.travel) * 0.15;
      }
    }
  }

  private resolveBody() {
    let maxImpact = 0;
    const r = this.bodyR;
    const P = new THREE.Vector3(), n = new THREE.Vector3(), rel = new THREE.Vector3(), vp = new THREE.Vector3();
    for (const lp of this.bodyPts) {
      P.copy(lp).applyQuaternion(this.quat).add(this.pos);
      for (let pass = 0; pass < 2; pass++) {
        let depth = 0;
        if (pass === 0) {
          if (P.y >= r) continue;
          n.set(0, 1, 0); depth = r - P.y;
        } else {
          const h = this.world.closest(P, r, _phit);
          if (!h) continue;
          if (h.dist > 1e-4) n.subVectors(P, h.point).divideScalar(h.dist);
          else { n.copy(h.normal); if (n.dot(_v1.subVectors(this.pos, P)) < 0) n.negate(); }
          depth = r - h.dist;
        }
        rel.subVectors(P, this.pos);
        vp.crossVectors(this.angVel, rel).add(this.vel);
        const vn = vp.dot(n);
        if (vn < 0) {
          const rn = new THREE.Vector3().crossVectors(rel, n);
          const k = this.invMass + n.dot(new THREE.Vector3().crossVectors(this.applyInvI(rn), rel));
          const j = (-(1 + 0.12) * vn) / k;
          this.applyImpulse(n.clone().multiplyScalar(j), rel);
          // friction
          vp.crossVectors(this.angVel, rel).add(this.vel);
          const vt = vp.clone().addScaledVector(n, -vp.dot(n));
          const vtl = vt.length();
          if (vtl > 1e-3) {
            const jt = Math.min(vtl / k * 0.5, 0.45 * j);
            this.applyImpulse(vt.multiplyScalar(-jt / vtl), rel);
          }
          if (-vn > maxImpact) { maxImpact = -vn; this.events.crashPos.copy(P); }
          this.events.scrape = Math.max(this.events.scrape, Math.min(1, vtl / 12));
        }
        this.pos.addScaledVector(n, depth * 0.85);
        P.addScaledVector(n, depth * 0.85);
      }
    }
    if (maxImpact > 5) {
      this.events.crash = Math.max(this.events.crash, Math.min(1.5, (maxImpact - 4) / 10));
      this.damage = Math.min(1, this.damage + (maxImpact - 5) / 60);
    }
  }
}
