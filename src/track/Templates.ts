/**
 * Starter templates for the editor. Each one is built with the same snapping Chain
 * the career tracks use, and tests/templates.ts checks that every template validates
 * as a complete, drivable route.
 */
import { Chain } from './DefaultTracks';
import { EnvId, TRACK_VERSION, TrackData } from './TrackTypes';

export interface TrackTemplate { id: string; name: string; desc: string; env: EnvId; build: () => Chain }

export const TEMPLATES: TrackTemplate[] = [
  {
    id: 'circuit', name: 'Circuit', env: 'classic',
    desc: 'A closed lap with fast straights and four corners. Cross the start line to finish a lap.',
    build: () => {
      // rectangle: opposite sides differ by exactly one cell for the loop to close
      const c = new Chain().add('start', 'straight4', 'straight', 'curveR', 'straight2', 'straight', 'bankR', 'straight4', 'checkpoint', 'straight', 'curveR', 'straight2', 'straight', 'bankR');
      c.deco('grandstand', 2, 1).deco('tower', -2, 0).deco('trees', 3, 6).deco('trees', -9, 2).deco('rock', -9, 8);
      return c;
    },
  },
  {
    id: 'stunt', name: 'Stunt Playground', env: 'neon',
    desc: 'A straight run of stunts with a jump, loop, barrel roll and corkscrew to experiment with.',
    build: () => {
      const c = new Chain().add('start', 'straight4', 'jumpL', 'straight2', 'loop', 'straight', 'checkpoint', 'straight2', 'barrel', 'straight', 'jumpS', 'straight2', 'corkscrew', 'straight2', 'finish');
      c.deco('tower', 2, 0).deco('grandstand', -2, 1).deco('building', 3, 8);
      return c;
    },
  },
  {
    id: 'mountain', name: 'Mountain Course', env: 'alpine',
    desc: 'Climb a spiral up the mountainside, then race down the far side.',
    build: () => {
      const c = new Chain().add('start', 'straight2', 'curveL', 'straight', 'longUp', 'longUp', 'curveR', 'straight', 'spiralR', 'checkpoint', 'straight2', 'curveL', 'straight', 'longDown', 'longDown', 'steepDown', 'straight2', 'curveR', 'straight2', 'finish');
      c.deco('trees', 2, 1).deco('trees', -2, 3).deco('tower', 2, 0).deco('rock', 3, 6);
      return c;
    },
  },
  {
    id: 'technical', name: 'Technical Course', env: 'industrial',
    desc: 'Chicanes, banked bends and a hairpin. Smooth driving beats raw speed.',
    build: () => {
      const c = new Chain().add('start', 'straight2', 'chicane', 'curveR', 'straight', 'bankL', 'straight', 'checkpoint', 'chicane', 'hairpinR', 'straight', 'chicane', 'curveL', 'straight2', 'finish');
      c.deco('building', 2, 2).deco('tower', -2, 0).deco('building', -2, 5);
      return c;
    },
  },
];

export function buildTemplate(t: TrackTemplate): TrackData {
  const c = t.build();
  return { version: TRACK_VERSION, id: 'custom-' + Date.now().toString(36), name: t.name, environment: t.env, pieces: c.pieces, author: undefined };
}
