/**
 * Vehicle test bench: drives every car through the same manoeuvres on flat
 * ground and prints measurable handling numbers, so differences between cars
 * are checked by driving, not by reading the stat sheet.
 *
 *   npx tsx tests/bench.ts            (all cars)
 *   npx tsx tests/bench.ts vela,apex  (some cars)
 *   npx tsx tests/bench.ts --json     (machine-readable)
 */
import * as THREE from 'three';
import { CollisionWorld } from '../src/track/CollisionWorld';
import { SURF_ROAD } from '../src/track/Geo';
import { VehiclePhysics } from '../src/vehicle/VehiclePhysics';
import { VEHICLES, VehicleDef } from '../src/vehicle/VehicleDefs';

const DT = 1 / 240;
const world = new CollisionWorld(); // ground plane only
world.groundSurf = SURF_ROAD; // flat asphalt

function spawn(def: VehicleDef, speed = 0, h = 0) {
  const car = new VehiclePhysics(def, world);
  car.setPose(new THREE.Vector3(0, 0.75 + h, 0), new THREE.Quaternion(), speed);
  // settle on the springs
  const c = car.controls;
  c.throttle = 0; c.brake = 0; c.steer = 0; c.handbrake = false;
  if (h === 0) for (let i = 0; i < 240; i++) { const v = car.vel.clone(); car.step(DT); if (speed > 0) { car.vel.copy(car.forward.multiplyScalar(speed)); car.vel.y = 0; } else car.vel.set(0, car.vel.y, 0); void v; }
  return car;
}
const heading = (car: VehiclePhysics) => { const f = car.forward; return Math.atan2(f.x, f.z); };
const pitchDeg = (car: VehiclePhysics) => THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(car.forward.y, -1, 1)));
const rollDeg = (car: VehiclePhysics) => { const r = new THREE.Vector3(1, 0, 0).applyQuaternion(car.quat); return THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(r.y, -1, 1))); };
const yawRate = (car: VehiclePhysics) => car.angVel.y;

/** hold a target speed with a simple P controller on throttle/brake */
function cruise(car: VehiclePhysics, target: number) {
  const e = target - car.forwardSpeed;
  car.controls.throttle = THREE.MathUtils.clamp(e * 0.6 + 0.25, 0, 1);
  car.controls.brake = e < -1.5 ? THREE.MathUtils.clamp(-e * 0.3, 0, 1) : 0;
}

function bench(def: VehicleDef) {
  const out: Record<string, number> = {};
  // ---- acceleration
  {
    const car = spawn(def);
    car.controls.throttle = 1;
    let t = 0, t100 = NaN, t160 = NaN, t400 = NaN, dist = 0;
    for (; t < 40; t += DT) {
      car.step(DT);
      dist += car.forwardSpeed * DT;
      const kmh = car.forwardSpeed * 3.6;
      if (isNaN(t100) && kmh >= 100) t100 = t;
      if (isNaN(t160) && kmh >= 160) t160 = t;
      if (isNaN(t400) && dist >= 400) t400 = t;
    }
    out['0-100 s'] = t100; out['0-160 s'] = t160; out['400m s'] = t400; out['vmax km/h'] = car.forwardSpeed * 3.6;
  }
  // ---- braking from 100 km/h: distance and nose dive
  {
    const car = spawn(def, 100 / 3.6);
    car.controls.brake = 1;
    let d = 0, minPitch = 0;
    for (let t = 0; t < 10 && car.forwardSpeed > 0.5; t += DT) { car.step(DT); d += car.forwardSpeed * DT; minPitch = Math.min(minPitch, pitchDeg(car)); }
    out['brake 100-0 m'] = d; out['dive deg'] = -minPitch;
  }
  // ---- launch squat
  {
    const car = spawn(def);
    car.controls.throttle = 1;
    let maxPitch = 0;
    for (let t = 0; t < 1.5; t += DT) { car.step(DT); maxPitch = Math.max(maxPitch, pitchDeg(car)); }
    out['squat deg'] = maxPitch;
  }
  // ---- steady cornering at 25 m/s, full lock: lateral g, roll, sideslip
  {
    const car = spawn(def, 25);
    let accLat = 0, n = 0, roll = 0, slip = 0;
    for (let t = 0; t < 6; t += DT) {
      cruise(car, 25); car.controls.steer = 1;
      car.step(DT);
      if (t > 4) {
        accLat += Math.abs(yawRate(car) * car.speed) / 9.81; n++;
        roll = Math.max(roll, Math.abs(rollDeg(car)));
        const lv = car.vel.clone().applyQuaternion(car.quat.clone().invert());
        slip = Math.max(slip, Math.abs(THREE.MathUtils.radToDeg(Math.atan2(lv.x, Math.abs(lv.z)))));
      }
    }
    out['lat g @90'] = accLat / n; out['roll deg'] = roll; out['slip deg'] = slip;
  }
  // ---- steering response at 30 m/s: time to reach 90% of the settled yaw rate after a step input
  {
    const car = spawn(def, 30);
    const rates: number[] = [];
    for (let t = 0; t < 3; t += DT) { cruise(car, 30); car.controls.steer = 0.5; car.step(DT); rates.push(Math.abs(yawRate(car))); }
    const early = rates.slice(0, Math.round(1.5 / DT));
    const settled = Math.max(...early);
    const i90 = early.findIndex((r) => r >= settled * 0.9);
    out['steer resp s'] = i90 * DT;
    out['yaw rate @108'] = settled;
  }
  // ---- high-speed stability: 55 m/s, half steer for 0.4 s, release; yaw overshoot and settle time
  {
    const car = spawn(def, 55);
    let peak = 0, settle = NaN, h0 = heading(car);
    for (let t = 0; t < 5; t += DT) {
      cruise(car, 55); car.controls.steer = t < 0.4 ? 0.5 : 0;
      car.step(DT);
      if (t > 0.4) {
        peak = Math.max(peak, Math.abs(yawRate(car)));
        if (isNaN(settle) && Math.abs(yawRate(car)) < 0.02 && t > 0.6) settle = t - 0.4;
      }
    }
    out['hs settle s'] = settle; out['hs heading deg'] = THREE.MathUtils.radToDeg(Math.abs(heading(car) - h0));
  }
  // ---- handbrake turn: 20 m/s, handbrake + full lock for 1 s
  {
    const car = spawn(def, 20);
    const h0 = heading(car);
    for (let t = 0; t < 1; t += DT) { car.controls.throttle = 0; car.controls.steer = 1; car.controls.handbrake = true; car.step(DT); }
    let dh = heading(car) - h0; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    out['hbrake turn deg'] = Math.abs(THREE.MathUtils.radToDeg(dh));
    out['hbrake exit km/h'] = car.speed * 3.6;
  }
  // ---- landing: drop 2.5 m at 25 m/s, nose 6° up; bounce and settle
  {
    const car = new VehiclePhysics(def, world);
    car.setPose(new THREE.Vector3(0, 3.2, 0), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.1), 25);
    let touched = -1, airborneAgain = 0, maxPitchSwing = 0, wasGround = false, settle = NaN;
    for (let t = 0; t < 4; t += DT) {
      car.controls.throttle = 0.3;
      car.step(DT);
      const g = car.grounded > 0;
      if (g && touched < 0) touched = t;
      if (touched >= 0) {
        maxPitchSwing = Math.max(maxPitchSwing, Math.abs(car.angVel.x));
        if (wasGround && !g) airborneAgain++;
        if (isNaN(settle) && t > touched + 0.1 && Math.abs(car.vel.y) < 0.05 && Math.abs(car.angVel.x) < 0.05) settle = t - touched;
      }
      wasGround = g;
    }
    out['land bounces'] = airborneAgain; out['land settle s'] = settle; out['land pitch rad/s'] = maxPitchSwing;
  }
  return out;
}

const json = process.argv.includes('--json');
const ids = process.argv.slice(2).find((a) => !a.startsWith('--'))?.split(',');
const rows = VEHICLES.filter((v) => !ids || ids.includes(v.id)).map((v) => ({ id: v.id, ...bench(v) }));
if (json) console.log(JSON.stringify(rows, null, 1));
else {
  const keys = Object.keys(rows[0]).filter((k) => k !== 'id');
  const pad = (s: string, n: number) => s.padStart(n);
  console.log(pad('', 18) + rows.map((r) => pad(r.id, 9)).join(''));
  for (const k of keys) console.log(pad(k, 18) + rows.map((r) => pad(isNaN((r as any)[k]) ? '—' : (r as any)[k].toFixed(2), 9)).join(''));
}
