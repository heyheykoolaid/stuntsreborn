export const TRACK_VERSION = 1;

export type EnvId = 'classic' | 'facility' | 'desert' | 'alpine' | 'coastal' | 'industrial' | 'neon';

export interface PieceInstance {
  type: string;
  x: number;
  z: number;
  level: number;
  rot: number;
}

export interface MedalTimes { gold: number; silver: number; bronze: number }

export interface TrackData {
  version: number;
  id: string;
  name: string;
  author?: string;
  environment: EnvId;
  pieces: PieceInstance[];
  medals?: MedalTimes;
  authorTime?: number;
  laps?: number;
}

export function emptyTrack(name = 'Untitled Track'): TrackData {
  return {
    version: TRACK_VERSION,
    id: 'custom-' + Date.now().toString(36),
    name,
    environment: 'classic',
    pieces: [{ type: 'start', x: 0, z: 0, level: 0, rot: 0 }],
  };
}

/** Upgrade older track files. Throws on garbage. */
export function migrateTrack(raw: any): TrackData {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.pieces)) throw new Error('Not a STUNTS: REBORN track file');
  const v = raw.version ?? 0;
  if (v > TRACK_VERSION) throw new Error(`Track version ${v} is newer than this game supports`);
  const t: TrackData = {
    version: TRACK_VERSION,
    id: String(raw.id ?? 'custom-' + Date.now().toString(36)),
    name: String(raw.name ?? 'Imported Track'),
    author: raw.author,
    environment: raw.environment ?? 'classic',
    pieces: raw.pieces.map((p: any) => ({ type: String(p.type), x: p.x | 0, z: p.z | 0, level: p.level | 0, rot: ((p.rot | 0) % 4 + 4) % 4 })),
    medals: raw.medals,
    authorTime: raw.authorTime,
    laps: raw.laps,
  };
  return t;
}

export function medalsFor(track: TrackData): MedalTimes | null {
  if (track.medals) return track.medals;
  if (track.authorTime) {
    const a = track.authorTime;
    return { gold: Math.ceil(a * 1.05 * 10) / 10, silver: Math.ceil(a * 1.2 * 10) / 10, bronze: Math.ceil(a * 1.45 * 10) / 10 };
  }
  return null;
}

export function trackKey(track: TrackData) {
  // content-based key so edits invalidate records
  const s = track.pieces.map((p) => `${p.type}${p.x},${p.z},${p.level},${p.rot}`).join('|');
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return `${track.id}:${(h >>> 0).toString(36)}`;
}
