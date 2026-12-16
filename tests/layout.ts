import * as THREE from 'three';
import { CAREER } from '../src/track/DefaultTracks';
import { validateTrack, pieceOccWorld } from '../src/track/TrackValidator';
for (const t of CAREER) {
  const v = validateTrack(t);
  console.log(`${t.id} ok=${v.ok} ${v.errors.join(';')} ${v.warnings.join(';')} len=${v.route?.length.toFixed(0)}`);
  for (const [a,b] of v.overlaps) console.log('   overlap', JSON.stringify(t.pieces[a]), JSON.stringify(t.pieces[b]));
  // ascii map (top level shown)
  const cells = new Map<string,string>();
  t.pieces.forEach((p,i)=>pieceOccWorld(p).forEach(o=>{const k=`${o.x},${o.z}`; cells.set(k, (cells.get(k)??'') + (p.type[0]))}));
  let minx=99,maxx=-99,minz=99,maxz=-99; for (const k of cells.keys()){const [x,z]=k.split(',').map(Number);minx=Math.min(minx,x);maxx=Math.max(maxx,x);minz=Math.min(minz,z);maxz=Math.max(maxz,z);}
  if (process.argv[2]==='map') for (let z=maxz; z>=minz; z--) { let row=''; for (let x=minx;x<=maxx;x++){const c=cells.get(`${x},${z}`); row += c ? (c.length>1? c.length : c) : '.';} console.log('   '+row);}
}
