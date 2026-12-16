import * as THREE from 'three';
import { CAREER_MAP } from '../src/track/DefaultTracks';
import { buildTrack } from '../src/track/TrackBuilder';
import { VehiclePhysics } from '../src/vehicle/VehiclePhysics';
import { VEHICLE_MAP } from '../src/vehicle/VehicleDefs';
import { RaceLogic } from '../src/race/RaceLogic';
import { Autopilot } from '../src/race/Autopilot';
const mats: any = new Proxy({}, { get: () => new THREE.MeshBasicMaterial() });
const trk = CAREER_MAP[process.argv[2] ?? 'c2'];
const t0 = +(process.argv[3] ?? 0), t1 = +(process.argv[4] ?? 20), every = +(process.argv[5] ?? 0.25);
const built = buildTrack(trk, mats, { shadows: false });
const route = built.validation.route!;
const car = new VehiclePhysics(VEHICLE_MAP[process.argv[6] ?? 'vela'], built.collision);
const race = new RaceLogic(route); race.reset(car); race.running = true;
const ap = new Autopilot(route);
const dt = 1/240; let next = t0;
for (let t = 0; t < t1; t += dt) {
  ap.drive(car, car.controls); car.step(dt); const ev = race.update(car, dt);
  for (const e of ev) console.log('EVENT', e.type, t.toFixed(2));
  if (car.events.crash > 0.2) { console.log(`  crash ${car.events.crash.toFixed(2)} at ${car.events.crashPos.toArray().map(n=>n.toFixed(1))}`); }
  car.events.crash = 0;
  if (t >= next) { next += every;
    const rp = route.pieces.findIndex(p => p.index === car.onPiece);
    console.log(`t=${t.toFixed(2)} pos=${car.pos.toArray().map(n=>n.toFixed(1))} v=${car.speed.toFixed(1)} fwd=${car.forwardSpeed.toFixed(1)} upY=${car.up.y.toFixed(2)} gnd=${car.grounded} sf=${car.stuntFactor.toFixed(2)} piece=${trk.pieces[car.onPiece]?.type}/${rp} thr=${car.controls.throttle.toFixed(1)} br=${car.controls.brake.toFixed(1)} st=${car.controls.steer.toFixed(2)} comp=${car.wheels.map(w=>w.comp.toFixed(2)).join(',')}`);
  }
}
