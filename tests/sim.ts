import * as THREE from 'three';
import { CAREER } from '../src/track/DefaultTracks';
import { buildTrack } from '../src/track/TrackBuilder';
import { VehiclePhysics } from '../src/vehicle/VehiclePhysics';
import { VEHICLES, VEHICLE_MAP } from '../src/vehicle/VehicleDefs';
import { RaceLogic } from '../src/race/RaceLogic';
import { Autopilot } from '../src/race/Autopilot';
import { getPiece } from '../src/track/PieceLibrary';
import { StuntTracker } from '../src/race/StuntTracker';

const mats: any = new Proxy({}, { get: () => new THREE.MeshBasicMaterial() });
const only = process.argv[2];
const carIds = (process.argv[3] ?? 'vela').split(',');
for (const trk of CAREER) { const t = trk;
  if (only && only !== 'all' && !only.split(',').includes(t.id)) continue;
  const built = buildTrack(t, mats, { shadows: false });
  const v = built.validation;
  console.log(`\n== ${t.id} ${t.name}: ok=${v.ok} errors=${JSON.stringify(v.errors)} warn=${JSON.stringify(v.warnings)} routeLen=${v.route?.length.toFixed(0)} gates=${v.route?.gates.length}`);
  if (v.overlaps.length) console.log('  overlaps', v.overlaps.map(([a,b]) => `${t.pieces[a].type}@${t.pieces[a].x},${t.pieces[a].z},${t.pieces[a].level} x ${t.pieces[b].type}@${t.pieces[b].x},${t.pieces[b].z},${t.pieces[b].level}`));
  if (!v.route?.complete) continue;
  for (const cid of carIds) {
    const car = new VehiclePhysics(VEHICLE_MAP[cid], built.collision);
    const race = new RaceLogic(v.route);
    race.reset(car);
    race.running = true;
    const ap = new Autopilot(v.route);
    const tr = new StuntTracker(); tr.reset(v.route, trk);
    const dt = 1 / 240;
    let recoveries = 0, lastProgT = 0, lastMax = 0, minUpY = 1, crashes = 0, landings = 0;
    const log: string[] = [];
    const notes: string[] = [];
    let tt = 0;
    for (; tt < 300 && !race.finished; tt += dt) {
      ap.drive(car, car.controls);
      car.step(dt);
      tr.update(car, dt, race.curRouteIdx); for (const n of tr.drain()) notes.push(`${race.time.toFixed(1)}s ${n.good ? '+' : '-'} ${n.text}`);
      if (car.events.crash > 0.3) { crashes++; tr.hit(); }
      if (car.events.landing > 0) landings++;
      car.events.crash = 0; car.events.landing = 0;
      const ev = race.update(car, dt);
      for (const e of ev) log.push(`${e.type}@${race.time.toFixed(2)}`);
      minUpY = Math.min(minUpY, car.up.y);
      if (race.maxRouteIdx > lastMax) { lastMax = race.maxRouteIdx; lastProgT = tt; }
      if (tt - lastProgT > 14) {
        const rp = v.route.pieces[Math.min(race.maxRouteIdx + 1, v.route.pieces.length - 1)];
        log.push(`STUCK near ${trk.pieces[rp.index].type} (route ${race.maxRouteIdx}) pos=${car.pos.toArray().map(n=>n.toFixed(1))} spd=${car.speed.toFixed(1)}`);
        race.recover(car, tt); tr.recovered(race.maxRouteIdx); ap.idx = 0; recoveries++; lastProgT = tt;
        if (recoveries > 12) break;
      }
      if (car.pos.y < -5 || !isFinite(car.pos.x)) { log.push('FELL/NaN ' + car.pos.toArray()); break; }
    }
    console.log(`  [${cid}] finished=${race.finished} time=${race.time.toFixed(2)} recov=${recoveries} crashes=${crashes} landings=${landings} minUpY=${minUpY.toFixed(2)} route=${race.maxRouteIdx}/${v.route.pieces.length-1}`);
    const st = tr.finalize(race.maxRouteIdx, race.finished);
    if (process.env.NOTES) for (const l of log) if (l.startsWith('STUCK')) console.log('      '+l);
    console.log(`    stats air=${st.airTotal.toFixed(1)}s longestJump=${st.longestJump.toFixed(0)}m inverted=${st.inverted.toFixed(1)}s hits=${st.wallHits} top=${(st.topSpeed*3.6).toFixed(0)}kmh stunts=${st.stuntsCleared}/${st.stuntsTotal} clean=${st.cleanLandings} rough=${st.roughLandings}`);
    if (process.env.NOTES) for (const n of notes) console.log('      ' + n);
  }
}
