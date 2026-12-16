/** Built-in career tracks, authored with a small chain DSL that always snaps. */
import { DIRS, getPiece, rotCell } from './PieceLibrary';
import { EnvId, PieceInstance, TRACK_VERSION, TrackData } from './TrackTypes';

export class Chain {
  pieces: PieceInstance[] = [];
  constructor(public x = 0, public z = 0, public level = 0, public dir = 0) {}
  add(...types: string[]) {
    for (const type of types) {
      const def = getPiece(type);
      if (!def || !def.exit) throw new Error('bad chain piece ' + type);
      this.pieces.push({ type, x: this.x, z: this.z, level: this.level, rot: this.dir });
      const [ex, ez] = rotCell(def.exit.x, def.exit.z, this.dir);
      const out = (def.exit.dir + this.dir) % 4;
      this.x += ex + DIRS[out][0];
      this.z += ez + DIRS[out][1];
      this.level += def.exit.dl;
      this.dir = out;
    }
    return this;
  }
  deco(type: string, x: number, z: number, level = 0) { this.pieces.push({ type, x, z, level, rot: 0 }); return this; }
}

function track(id: string, name: string, env: EnvId, c: Chain, medals: [number, number, number]): TrackData {
  return { version: TRACK_VERSION, id, name, environment: env, pieces: c.pieces, medals: { gold: medals[0], silver: medals[1], bronze: medals[2] }, author: 'Stunts Reborn' };
}

export function careerTracks(): TrackData[] {
  // 1 — basics: straights, curves, a small jump
  const c1 = new Chain().add('start', 'straight2', 'curveR', 'straight', 'checkpoint', 'jumpS', 'straight', 'curveR', 'straight', 'bankR', 'straight2', 'finish');
  c1.deco('trees', 2, 2).deco('trees', -3, 2).deco('grandstand', 2, 0).deco('tower', -2, 0).deco('trees', -9, 6).deco('rock', -5, 6).deco('trees', -10, 1).deco('building', -4, -2);

  // 2 — the vertical slice showcase: loop, ramps, jumps, elevated section
  const c2 = new Chain().add('start', 'straight2', 'loop', 'straight', 'curveR', 'straight', 'slopeUp', 'straight', 'checkpoint', 'bankR', 'straight', 'slopeDown', 'jumpS', 'straight', 'curveR', 'straight2', 'checkpoint', 'straight', 'finish');
  c2.deco('grandstand', 2, 1).deco('tower', -2, 0).deco('trees', 3, 4).deco('trees', -2, 6).deco('building', 6, 2).deco('rock', 4, 8).deco('trees', 8, 9);

  // 3 — desert: big jumps and an elevated gap
  const c3 = new Chain().add('start', 'straight4', 'jumpL', 'straight', 'curveR', 'straight', 'longUp', 'longUp', 'slopeUp', 'bridge', 'checkpoint', 'straight2', 'jumpL', 'straight', 'wideR', 'longDown', 'longDown', 'slopeDown', 'curveR', 'checkpoint', 'straight2', 'wallR', 'straight4', 'finish');
  c3.deco('rock', 2, 3).deco('rock', -2, 6).deco('rock', 3, 9).deco('tower', -2, 0);

  // 4 — alpine: spiral climb, barrel roll, corkscrew
  const c4 = new Chain().add('start', 'straight2', 'curveL', 'straight', 'spiralR', 'straight', 'checkpoint', 'straight', 'barrel', 'straight', 'curveR', 'longDown', 'steepDown', 'checkpoint', 'straight2', 'corkscrew', 'straight', 'curveR', 'straight2', 'checkpoint', 'curveR', 'straight', 'finish');
  c4.deco('trees', -2, 1).deco('trees', 2, 2).deco('trees', -2, 4).deco('trees', 3, -2).deco('tower', 2, 0);

  // 5 — neon: everything at once
  const c5 = new Chain().add('start', 'straight4', 'loop', 'straight', 'curveR', 'straight', 'checkpoint', 'corkscrew', 'straight', 'wallL', 'straight', 'longUp', 'slopeUp', 'straight4', 'jumpS', 'straight', 'checkpoint', 'barrel', 'straight', 'curveL', 'straight', 'steepDown', 'chicane', 'bankL', 'straight2', 'loop', 'straight2', 'finish');
  c5.deco('building', 2, 2).deco('building', -2, 4).deco('tower', 2, 0).deco('building', -2, -1).deco('grandstand', -2, 1);

  // 2 — ramps & elevation basics
  const c6 = new Chain().add('start', 'straight2', 'slopeUp', 'straight', 'checkpoint', 'curveR', 'straight', 'slopeDown', 'jumpS', 'straight', 'curveR', 'longUp', 'bankR', 'longDown', 'straight', 'finish');
  c6.deco('grandstand', 2, 1).deco('tower', -2, 0).deco('building', 3, 4);

  // 4 — fast coastal run: tunnel, bridges, first big jump
  const c7 = new Chain().add('start', 'straight4', 'tunnel', 'curveL', 'straight2', 'checkpoint', 'slopeUp', 'bridge', 'bridge', 'slopeDown', 'straight', 'jumpL', 'straight', 'curveL', 'straight2', 'finish');
  c7.deco('trees', -2, 2).deco('trees', 2, 4).deco('rock', -2, 6);

  // 6 — industrial: elevated network, hairpin, steep drop, loop
  const c8 = new Chain().add('start', 'straight2', 'longUp', 'longUp', 'curveR', 'bridge', 'checkpoint', 'hairpinR', 'straight', 'steepDown', 'straight4', 'straight2', 'loop', 'straight', 'curveR', 'straight2', 'slopeUp', 'straight', 'jumpS', 'straight', 'slopeDown', 'finish');
  c8.deco('tower', 2, 0).deco('building', -2, 1).deco('building', 2, 3);

  // 8 — sunset cliffs: wall rides and a barrel roll
  const c9 = new Chain().add('start', 'straight4', 'wallR', 'straight2', 'checkpoint', 'barrel', 'straight', 'curveL', 'straight2', 'wallL', 'straight', 'jumpS', 'straight', 'finish');
  c9.deco('trees', 2, 1).deco('rock', -2, 3);

  // 9 — two loops and a corkscrew
  const c10 = new Chain().add('start', 'straight4', 'loop', 'straight', 'curveR', 'straight2', 'checkpoint', 'loop', 'straight', 'curveR', 'straight', 'corkscrew', 'straight', 'curveL', 'straight2', 'jumpL', 'straight', 'finish');
  c10.deco('grandstand', 2, 1).deco('trees', -2, 2).deco('trees', 3, 6);

  // 11 — mesa madness: a gauntlet of big gaps, one of them high up
  const c11 = new Chain().add('start', 'straight4', 'jumpL', 'straight', 'longUp', 'longUp', 'straight2', 'jumpL', 'straight', 'curveL', 'checkpoint', 'straight2', 'jumpS', 'straight', 'longDown', 'longDown', 'curveL', 'straight4', 'jumpL', 'straight', 'finish');
  c11.deco('rock', 2, 2).deco('rock', -2, 5).deco('rock', 3, 9);

  // 12 — finale: everything, mostly elevated
  const c12 = new Chain().add('start', 'straight4', 'loop', 'straight', 'curveR', 'straight', 'checkpoint', 'longUp', 'slopeUp', 'straight4', 'jumpL', 'straight', 'wallL', 'straight', 'barrel', 'straight', 'checkpoint', 'curveR', 'straight', 'corkscrew', 'straight', 'longDown', 'longDown', 'straight2', 'finish');
  c12.deco('grandstand', 2, 1).deco('tower', -2, 0);

  return [
    track('c1', 'First Gear', 'classic', c1, [19.5, 22.5, 27.5]),
    track('c6', 'Ramp School', 'facility', c6, [24, 28, 34]),
    track('c2', 'Stunt Park', 'facility', c2, [30, 34.5, 42]),
    track('c7', 'Harbour Run', 'coastal', c7, [26.5, 31, 37.5]),
    track('c3', 'Canyon Leap', 'desert', c3, [42.5, 48.5, 59]),
    track('c8', 'Steel Works', 'industrial', c8, [41, 48, 58]),
    track('c4', 'Alpine Spiral', 'alpine', c4, [46, 52.5, 64]),
    track('c9', 'Sunset Cliffs', 'coastal', c9, [25.5, 29.5, 36]),
    track('c10', 'Twin Loops', 'classic', c10, [40.5, 47, 57]),
    track('c5', 'Neon Gauntlet', 'neon', c5, [56, 64, 78]),
    track('c11', 'Mesa Madness', 'desert', c11, [37.5, 44, 53]),
    track('c12', 'Reborn', 'industrial', c12, [48, 55, 67]),
  ];
}

export const CAREER = careerTracks();
export const CAREER_MAP: Record<string, TrackData> = Object.fromEntries(CAREER.map((t) => [t.id, t]));
