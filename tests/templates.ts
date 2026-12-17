import * as THREE from 'three';
import { TEMPLATES, buildTemplate } from '../src/track/Templates';
import { buildTrack } from '../src/track/TrackBuilder';
import { VehiclePhysics } from '../src/vehicle/VehiclePhysics';
import { VEHICLE_MAP } from '../src/vehicle/VehicleDefs';
import { RaceLogic } from '../src/race/RaceLogic';
import { Autopilot } from '../src/race/Autopilot';
import { computeTrackStats } from '../src/track/TrackStats';
const mats: any = new Proxy({}, { get: () => new THREE.MeshBasicMaterial() });
let bad = 0;
for (const t of TEMPLATES) {
  const d = buildTemplate(t);
  const built = buildTrack(d, mats, { shadows: false });
  const v = built.validation;
  const ok = v.ok && v.route?.complete;
  if (!ok) bad++;
  const st = v.route?.complete ? computeTrackStats(v.route, d) : null;
  let drive = '';
  if (ok) {
    const car = new VehiclePhysics(VEHICLE_MAP[process.argv[2] ?? 'vela'], built.collision);
    const race = new RaceLogic(v.route!); race.reset(car); race.running = true;
    const ap = new Autopilot(v.route!); const dt = 1 / 240; let rec = 0, lastMax = 0, lastT = 0, tt = 0;
    for (; tt < 200 && !race.finished; tt += dt) {
      ap.drive(car, car.controls); car.step(dt); race.update(car, dt);
      if (race.maxRouteIdx > lastMax) { lastMax = race.maxRouteIdx; lastT = tt; }
      if (tt - lastT > 14) { race.recover(car, tt); ap.idx = 0; rec++; lastT = tt; if (rec > 6) break; }
    }
    drive = ` drive: finished=${race.finished} time=${race.time.toFixed(1)} recov=${rec}`;
    if (!race.finished) bad++;
  }
  console.log(`${ok ? 'OK ' : 'BAD'} ${t.id.padEnd(10)} pieces=${d.pieces.length} circuit=${v.route?.circuit} errors=${JSON.stringify(v.errors)} warn=${JSON.stringify(v.warnings)} overlaps=${v.overlaps.length}${st ? ` len=${st.length.toFixed(0)} ${st.difficultyName} ~${st.estTime.toFixed(0)}s` : ''}${drive}`);
}
process.exit(bad ? 1 : 0);
