/** SaveManager — versioned localStorage persistence with safe fallbacks. */
import { TrackData, migrateTrack } from '../track/TrackTypes';

const NS = 'stuntsReborn.v1.';
const mem = new Map<string, string>();

function get(key: string): string | null {
  try { return localStorage.getItem(NS + key); } catch { return mem.get(key) ?? null; }
}
function set(key: string, val: string) {
  try { localStorage.setItem(NS + key, val); } catch { mem.set(key, val); }
}
function del(key: string) { try { localStorage.removeItem(NS + key); } catch { mem.delete(key); } }
function json<T>(key: string, fallback: T): T {
  const s = get(key);
  if (!s) return fallback;
  try { return JSON.parse(s) as T; } catch { return fallback; }
}

export interface Settings {
  master: number; music: number; sfx: number;
  shadows: boolean; quality: 'low' | 'high';
  camera: number; ghost: boolean; showFps: boolean; cameraShake: boolean; airControl: boolean; adaptiveRes: boolean;
}
export const DEFAULT_SETTINGS: Settings = { master: 0.8, music: 0.4, sfx: 0.9, shadows: true, quality: 'high', camera: 0, ghost: true, showFps: false, cameraShake: true, airControl: true, adaptiveRes: true };

export interface Profile { helpShown?: number; car: string; paints: Record<string, string>; wheels: Record<string, string>; medals: Record<string, 'bronze' | 'silver' | 'gold'>; finished: Record<string, number> }
export const DEFAULT_PROFILE: Profile = { car: 'vela', paints: {}, wheels: {}, medals: {}, finished: {} };

export interface StoredReplay { id: string; trackId: string; trackName: string; trackKey: string; car: string; paint: string; wheels: string; time: number; date: number; frames: number[]; track?: TrackData }

export const Save = {
  settings(): Settings { return { ...DEFAULT_SETTINGS, ...json<Partial<Settings>>('settings', {}) }; },
  saveSettings(s: Settings) { set('settings', JSON.stringify(s)); },

  profile(): Profile { const p = json<Partial<Profile>>('profile', {}); return { ...DEFAULT_PROFILE, ...p, paints: { ...p.paints }, wheels: { ...p.wheels }, medals: { ...p.medals }, finished: { ...p.finished } }; },
  saveProfile(p: Profile) { set('profile', JSON.stringify(p)); },

  bestTime(key: string): number | null { const v = get('pb.' + key); return v ? +v : null; },
  setBestTime(key: string, t: number) { set('pb.' + key, String(t)); },
  ghost(key: string): StoredReplay | null { return json<StoredReplay | null>('ghost.' + key, null); },
  setGhost(key: string, r: StoredReplay) { set('ghost.' + key, JSON.stringify(r)); },

  customTracks(): TrackData[] {
    const list = json<any[]>('tracks', []);
    const out: TrackData[] = [];
    for (const t of list) { try { out.push(migrateTrack(t)); } catch { /* skip corrupt */ } }
    return out;
  },
  saveCustomTrack(t: TrackData) {
    const list = Save.customTracks().filter((x) => x.id !== t.id);
    list.unshift(t);
    set('tracks', JSON.stringify(list));
  },
  deleteCustomTrack(id: string) { set('tracks', JSON.stringify(Save.customTracks().filter((x) => x.id !== id))); },
  editorDraft(): TrackData | null { const d = json<any>('editorDraft', null); try { return d ? migrateTrack(d) : null; } catch { return null; } },
  setEditorDraft(t: TrackData) { set('editorDraft', JSON.stringify(t)); },

  replays(): StoredReplay[] { return json<StoredReplay[]>('replays', []); },
  saveReplay(r: StoredReplay) {
    const list = Save.replays().filter((x) => x.id !== r.id);
    list.unshift(r);
    while (list.length > 12) list.pop();
    try { set('replays', JSON.stringify(list)); return true; } catch { return false; }
  },
  deleteReplay(id: string) { set('replays', JSON.stringify(Save.replays().filter((x) => x.id !== id))); },
  clearAll() { try { Object.keys(localStorage).filter((k) => k.startsWith(NS)).forEach((k) => localStorage.removeItem(k)); } catch { mem.clear(); } del('x'); },
};
