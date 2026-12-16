/** Stunt Challenges: objective-based runs evaluated from StuntTracker stats. */
import { RunStats } from './StuntTracker';
import { formatTime } from '../core/util';

export type Goal =
  | { kind: 'clean' }                 // no recoveries
  | { kind: 'time'; v: number }       // finish under v seconds
  | { kind: 'air'; v: number }        // total airtime ≥ v s
  | { kind: 'jump'; v: number }       // single jump ≥ v m
  | { kind: 'inverted'; v: number }   // upside-down time ≥ v s
  | { kind: 'hits'; v: number }       // at most v impacts
  | { kind: 'speed'; v: number }      // reach v km/h
  | { kind: 'allStunts' };            // clear every stunt piece without recovering

export interface StuntChallenge { id: string; track: string; name: string; desc: string; goals: Goal[]; hint?: string }

export const STUNT_CHALLENGES: StuntChallenge[] = [
  { id: 's1', track: 'c2', name: 'Clean Loop', desc: 'Stunt Park without a single recovery.', goals: [{ kind: 'clean' }, { kind: 'time', v: 40 }] },
  { id: 's2', track: 'c6', name: 'First Flight', desc: 'Spend real time in the air on Ramp School.', goals: [{ kind: 'air', v: 4 }], hint: 'Hit every crest flat out.' },
  { id: 's3', track: 'c6', name: 'Gentle Hands', desc: 'Ramp School with at most one impact.', goals: [{ kind: 'hits', v: 1 }] },
  { id: 's4', track: 'c7', name: 'Long Jump', desc: 'Clear 70 m in a single jump on Harbour Run.', goals: [{ kind: 'jump', v: 70 }], hint: 'Arrive at the big jump as fast as you can.' },
  { id: 's5', track: 'c3', name: 'Leap of Faith', desc: 'Canyon Leap clean — every gap, no second chances.', goals: [{ kind: 'clean' }, { kind: 'time', v: 62 }] },
  { id: 's6', track: 'c9', name: 'Terminal Velocity', desc: 'Touch 190 km/h on Sunset Cliffs.', goals: [{ kind: 'speed', v: 190 }], hint: 'A faster car helps.' },
  { id: 's7', track: 'c11', name: 'Hang Time', desc: 'Rack up 11 seconds of airtime on Mesa Madness.', goals: [{ kind: 'air', v: 11 }] },
  { id: 's8', track: 'c4', name: 'Upside Down', desc: 'Spend 2.5 s inverted on Alpine Spiral, no recoveries.', goals: [{ kind: 'inverted', v: 2.5 }, { kind: 'clean' }], hint: 'Slower through the rolls means longer upside down — but not too slow.' },
  { id: 's9', track: 'c10', name: 'Full Set', desc: 'Clear all four stunts on Twin Loops under 50 s.', goals: [{ kind: 'allStunts' }, { kind: 'time', v: 50 }] },
  { id: 's10', track: 'c5', name: 'Gauntlet Master', desc: 'The Neon Gauntlet, clean, under 70 s.', goals: [{ kind: 'clean' }, { kind: 'time', v: 70 }] },
  { id: 's11', track: 'c12', name: 'Reborn Flawless', desc: 'Every stunt on Reborn, zero recoveries.', goals: [{ kind: 'allStunts' }, { kind: 'clean' }] },
];

export interface GoalState { text: string; ok: boolean; failed: boolean }

/** Live/final state of one goal. `finished` = the run is over. */
export function goalState(g: Goal, s: RunStats, recoveries: number, time: number, finished: boolean): GoalState {
  const kmh = s.topSpeed * 3.6;
  switch (g.kind) {
    case 'clean': return { text: recoveries ? 'No recoveries ✗' : 'No recoveries', ok: recoveries === 0 && finished, failed: recoveries > 0 };
    case 'time': return { text: `Finish under ${formatTime(g.v)}`, ok: finished && time <= g.v, failed: time > g.v };
    case 'air': return { text: `Airtime ${s.airTotal.toFixed(1)} / ${g.v} s`, ok: s.airTotal >= g.v, failed: false };
    case 'jump': return { text: `Longest jump ${Math.round(s.longestJump)} / ${g.v} m`, ok: s.longestJump >= g.v, failed: false };
    case 'inverted': return { text: `Upside down ${s.inverted.toFixed(1)} / ${g.v} s`, ok: s.inverted >= g.v, failed: false };
    case 'hits': return { text: `Impacts ${s.wallHits} / max ${g.v}`, ok: finished && s.wallHits <= g.v, failed: s.wallHits > g.v };
    case 'speed': return { text: `Top speed ${Math.round(kmh)} / ${g.v} km/h`, ok: kmh >= g.v, failed: false };
    case 'allStunts': return { text: `Stunts cleared ${s.stuntsCleared} / ${s.stuntsTotal}`, ok: finished && s.stuntsTotal > 0 && s.stuntsCleared >= s.stuntsTotal, failed: false };
  }
}

/** A challenge succeeds when the run finished and every goal is met. */
export function challengeResult(c: StuntChallenge, s: RunStats, recoveries: number, time: number) {
  const states = c.goals.map((g) => goalState(g, s, recoveries, time, true));
  return { ok: states.every((x) => x.ok), states };
}

/** Short label for menus. */
export function goalLabel(g: Goal): string {
  switch (g.kind) {
    case 'clean': return 'No recoveries';
    case 'time': return `Under ${formatTime(g.v)}`;
    case 'air': return `${g.v} s airtime`;
    case 'jump': return `${g.v} m jump`;
    case 'inverted': return `${g.v} s upside down`;
    case 'hits': return g.v === 0 ? 'No impacts' : `Max ${g.v} impact${g.v > 1 ? 's' : ''}`;
    case 'speed': return `Reach ${g.v} km/h`;
    case 'allStunts': return 'Clear every stunt';
  }
}
