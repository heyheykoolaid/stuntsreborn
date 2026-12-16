import * as THREE from 'three';
import { CAREER_MAP } from '../src/track/DefaultTracks';
import { buildTrack } from '../src/track/TrackBuilder';
const mats: any = new Proxy({}, { get: () => new THREE.MeshBasicMaterial() });
const trk = CAREER_MAP[process.argv[2]];
const built = buildTrack(trk, mats, { shadows: false });
const [x,y,z] = process.argv[3].split(',').map(Number);
const out: any = { point: new THREE.Vector3(), normal: new THREE.Vector3(), dist:0, type:0, piece:0 };
const h = built.collision.closest(new THREE.Vector3(x,y,z), 3, out);
console.log(h ? `closest d=${h.dist.toFixed(2)} type=${h.type} piece=${h.piece} ${JSON.stringify(trk.pieces[h.piece])} n=${h.normal.toArray().map(n=>n.toFixed(2))} pt=${h.point.toArray().map(n=>n.toFixed(2))}` : 'none');
for (const dy of [5, 2, 0.5]) { const r = built.collision.raycast(new THREE.Vector3(x,y+dy,z), new THREE.Vector3(0,-1,0), 20); console.log('down from +'+dy, r && `${r.dist.toFixed(2)} type=${r.type} piece=${r.piece} y=${r.point.y.toFixed(2)}`); }
