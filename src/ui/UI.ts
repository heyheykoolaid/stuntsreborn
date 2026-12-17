/** UIManager — DOM menus, HUD, pause/results modals, replay controls. */
import type { Game, ResultInfo, SessionMode } from '../core/Game';
import { STUNT_CHALLENGES, StuntChallenge, goalState, goalLabel } from '../race/Challenges';
import { CAREER, CAREER_MAP } from '../track/DefaultTracks';
import { THEMES, THEME_LIST } from '../env/Environment';
import { TrackData, medalsFor, trackKey } from '../track/TrackTypes';
import { validateTrack } from '../track/TrackValidator';
import { PAINTS, VEHICLES, VEHICLE_MAP, WHEEL_STYLES, vehicleStats } from '../vehicle/VehicleDefs';
import { Save, Settings } from '../core/Save';
import { formatDelta, formatTime } from '../core/util';
import { CAMERA_NAMES } from '../camera/CameraController';

type Handlers = Record<string, (el: HTMLElement) => void>;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export class UI {
  private screen: HTMLDivElement;
  private hud: HTMLDivElement;
  private modal: HTMLDivElement;
  private toastEl: HTMLDivElement;
  private fpsEl: HTMLDivElement;
  private toastTimer = 0;
  private centerTimer = 0;
  private menuStack: (() => void)[] = [];

  constructor(private game: Game, public root: HTMLElement) {
    this.screen = this.div('');
    this.hud = this.div('hud hidden');
    this.modal = this.div('hidden');
    this.toastEl = this.div('toast hidden');
    this.fpsEl = this.div('fps hidden');
    window.addEventListener('keydown', (e) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const menuish = game.state === 'menu' || game.state === 'garage' || (game.state === 'race' && (game.paused || game.phase === 'finished'));
      if (menuish && tag !== 'INPUT' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
        const m: Record<string, 'up' | 'down' | 'left' | 'right'> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
        if (m[e.key]) { e.preventDefault(); this.navigate(m[e.key]); return; }
      }
      if (e.code === 'Escape' && !this.screen.classList.contains('hidden') && this.screen.innerHTML && this.menuStack.length && (game.state === 'menu' || game.state === 'garage')) {
        e.preventDefault();
        this.back();
      }
    });
  }

  /** Spatial focus navigation across visible clickable elements (gamepad + arrow keys). */
  navigate(dir: 'up' | 'down' | 'left' | 'right') {
    const layer = [...this.root.querySelectorAll<HTMLElement>('.dialog, .modal, .screen')].reverse().find((el) => el.offsetParent !== null || getComputedStyle(el).position === 'fixed');
    const scope = layer ?? this.root;
    const items = [...scope.querySelectorAll<HTMLElement>('[data-a], [data-y], [data-n], .tab, .pc, [data-e], [data-t]')].filter((el) => el.offsetParent !== null && !(el as HTMLButtonElement).disabled);
    if (!items.length) return;
    const cur = document.activeElement as HTMLElement;
    if (!items.includes(cur)) { items[0].focus(); return; }
    const r0 = cur.getBoundingClientRect();
    const cx = r0.left + r0.width / 2, cy = r0.top + r0.height / 2;
    let best: HTMLElement | null = null, bd = Infinity;
    for (const el of items) {
      if (el === cur) continue;
      const r = el.getBoundingClientRect();
      const dx = r.left + r.width / 2 - cx, dy = r.top + r.height / 2 - cy;
      const along = dir === 'up' ? -dy : dir === 'down' ? dy : dir === 'left' ? -dx : dx;
      const across = dir === 'up' || dir === 'down' ? Math.abs(dx) : Math.abs(dy);
      if (along <= 4) continue;
      const score = along + across * 2.2;
      if (score < bd) { bd = score; best = el; }
    }
    if (best) { best.focus(); best.scrollIntoView({ block: 'nearest' }); this.game.audio.hover(); }
  }

  activateFocused() {
    const el = document.activeElement as HTMLElement;
    if (el && el !== document.body && this.root.contains(el)) el.click();
  }

  /** Back / cancel from wherever we are in the menus. */
  goBack() {
    const dlg = this.root.querySelector<HTMLElement>('.dialog [data-n], .dialog [data-d=close]');
    if (dlg) { dlg.click(); return; }
    const b = this.screen.querySelector<HTMLElement>('[data-a=back]');
    if (b) b.click();
  }

  private div(cls: string) { const d = document.createElement('div'); d.className = cls; this.root.appendChild(d); return d; }

  private mount(el: HTMLElement, html: string, handlers: Handlers) {
    el.innerHTML = html;
    el.classList.remove('hidden');
    el.querySelectorAll<HTMLElement>('[data-a]').forEach((b) => {
      const name = b.dataset.a!;
      if (b.tagName !== 'BUTTON' && b.tagName !== 'INPUT') { b.tabIndex = 0; b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); b.click(); } }); }
      b.addEventListener('click', (ev) => { ev.stopPropagation(); this.game.audio.click(); handlers[name]?.(b); });
      b.addEventListener('mouseenter', () => this.game.audio.hover());
    });
  }

  hideAll() {
    this.screen.classList.add('hidden'); this.screen.innerHTML = '';
    this.hud.classList.add('hidden');
    this.modal.classList.add('hidden'); this.modal.innerHTML = '';
  }

  private back() {
    if (this.game.state === 'garage') { if (!this.game.isUnlocked(this.game.carDef())) { this.game.profile.car = 'vela'; } this.game.goMenu(); return; }
    this.menuStack.pop(); const f = this.menuStack.pop(); (f ?? (() => this.showMain()))();
  }

  setFps(n: string | null) { if (n == null) this.fpsEl.classList.add('hidden'); else { this.fpsEl.classList.remove('hidden'); this.fpsEl.textContent = n; } }

  /** In-page confirm (window.confirm is blocked in sandboxed frames). */
  ask(text: string, yes: () => void, yesLabel = 'Yes') {
    const d = document.createElement('div');
    d.className = 'dialog';
    d.style.pointerEvents = 'auto';
    d.innerHTML = `<div class="modal"><h2>Are you sure?</h2><div>${esc(text)}</div><div class="row"><button class="btn primary" data-y><span>${esc(yesLabel)}</span></button><button class="btn" data-n><span>Cancel</span></button></div></div>`;
    d.querySelector('[data-y]')!.addEventListener('click', () => { d.remove(); this.game.audio.click(); yes(); });
    d.querySelector('[data-n]')!.addEventListener('click', () => { d.remove(); this.game.audio.click(); });
    this.root.appendChild(d);
  }

  /** Fade to black, run a heavy step (track build), fade back in. */
  curtain(fn: () => void, label = 'LOADING') {
    let c = document.querySelector<HTMLElement>('.curtain');
    if (!c) { c = document.createElement('div'); c.className = 'curtain'; document.body.appendChild(c); }
    c.textContent = label;
    c.classList.add('on');
    setTimeout(() => requestAnimationFrame(() => { try { fn(); } finally { requestAnimationFrame(() => c!.classList.remove('on')); } }), 190);
  }

  toast(text: string) {
    this.toastEl.textContent = text;
    this.toastEl.classList.remove('hidden');
    this.toastEl.style.animation = 'none'; void this.toastEl.offsetWidth; this.toastEl.style.animation = '';
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.add('hidden'), 1600);
  }

  // =================================================================== MAIN
  showMain() {
    this.menuStack = [() => this.showMain()];
    this.hud.classList.add('hidden'); this.modal.classList.add('hidden');
    const g0 = this.game;
    const nextIdx = CAREER.findIndex((t, i) => g0.careerUnlocked(i) && !g0.profile.medals[t.id]);
    const cont = Object.keys(g0.profile.medals).length > 0 && nextIdx >= 0 ? CAREER[nextIdx] : null;
    const items: [string, string, string, boolean?][] = [
      ...(cont ? [['continue', 'Continue Career', cont.name, true] as [string, string, string, boolean]] : []),
      ['quick', 'Quick Play', 'Stunt Park', !cont],
      ['career', 'Career', 'Stunt Tour'],
      ['timetrial', 'Time Trial', 'Ghosts & PBs'],
      ['stunts', 'Stunt Challenges', 'No recoveries'],
      ['free', 'Free Drive', 'No clock'],
      ['editor', 'Track Editor', 'Build & test'],
      ['garage', 'Garage', 'Cars & paint'],
      ['replays', 'Replays', 'Saved runs'],
      ['settings', 'Settings', ''],
    ];
    this.mount(this.screen, `
      <div class="screen menuBg mainMenu">
        <div class="stripes" style="top:0"></div>
        <div class="logo"><span class="a">STUNTS</span><span class="b">REBORN</span></div>
        <div class="tag">Drive · Stunt · Create</div>
        <div class="menuList" id="mainList">
          ${items.map(([a, t, k, p], i) => `<button class="mbtn ${p ? 'primary' : ''}" data-a="${a}" style="animation-delay:${i * 0.04}s"><span>${t}</span><span class="k">${k}</span></button>`).join('')}
        </div>
        <div class="footer"><span>W/A/S/D or arrows · Space handbrake · R recover · C camera · Esc pause · Gamepad supported</span><span>v0.1 vertical slice</span></div>
      </div>`, {
      quick: () => this.game.startSession({ mode: 'quick', track: CAREER_MAP.c2 }),
      continue: () => cont && this.game.startSession({ mode: 'career', track: cont }),
      career: () => this.showCareer(),
      timetrial: () => this.showTrackSelect('timetrial'),
      stunts: () => this.showStunts(),
      free: () => this.showTrackSelect('free'),
      editor: () => this.game.goEditor(),
      garage: () => this.game.goGarage(),
      replays: () => this.showReplays(),
      settings: () => this.showSettings(),
    });
    if (this.game.input.gamepadConnected) this.screen.querySelector<HTMLElement>('.mbtn')?.focus();
  }

  private head(title: string, sub = '') {
    return `<div class="pageHead"><h1>${title}</h1><div class="sub">${sub}</div><button class="btn back" data-a="back"><span>← Back</span></button></div>`;
  }

  private medalPills(trackId: string | null, medals: ReturnType<typeof medalsFor>, got?: string | null) {
    if (!medals) return '<div class="medalRow"><span class="medal">No medal times yet</span></div>';
    const rank = { bronze: 1, silver: 2, gold: 3 } as Record<string, number>;
    const g = got ? rank[got] : 0;
    return `<div class="medalRow">${(['gold', 'silver', 'bronze'] as const).map((m) => `<span class="medal ${m} ${g >= rank[m] ? 'got' : ''}"><i></i>${formatTime(medals[m]).replace(/^0:/, '')}</span>`).join('')}</div>`;
  }

  // =================================================================== CAREER
  showCareer() {
    this.menuStack.push(() => this.showCareer());
    const g = this.game;
    const unlockedCount = CAREER.filter((_, i) => g.careerUnlocked(i)).length;
    const card = (t: TrackData, i: number) => {
      const unlocked = g.careerUnlocked(i);
      const th = THEMES[t.environment];
      const pb = Save.bestTime(trackKey(t));
      const unlocksCar = VEHICLES.filter((v) => v.unlock?.needs.track === t.id).map((v) => `${v.name} (${v.unlock!.needs.medal})`).join(', ');
      return `<div class="card ${unlocked ? '' : 'locked'}" data-a="${unlocked ? 'play' : 'locked'}" data-id="${t.id}">
        <div class="swatch" style="background:linear-gradient(90deg, ${th.skyTop}, ${th.accent})"></div>
        <div class="num">${i + 1}</div>
        <div class="env">${th.name}</div><h3>${esc(t.name)}</h3>
        ${this.medalPills(t.id, medalsFor(t), g.profile.medals[t.id])}
        <div class="meta"><span>PB ${formatTime(pb)}</span>${unlocksCar ? `<span>Unlocks: ${unlocksCar}</span>` : ''}${unlocked ? '' : '<span>🔒 Earn a medal on the previous track</span>'}</div>
      </div>`;
    };
    const tiers: [string, string, number, number][] = [['Rookie', 'Jumps, ramps and your first loop', 0, 4], ['Pro', 'Big gaps, wall rides and inversions', 4, 8], ['Legend', 'Everything, all at once', 8, 12]];
    const medalsWon = CAREER.filter((t) => g.profile.medals[t.id]).length;
    const golds = CAREER.filter((t) => g.profile.medals[t.id] === 'gold').length;
    const cards = tiers.map(([name, sub, a, b]) => `<div class="section">${name} <span style="text-transform:none;letter-spacing:0;font-family:var(--body);font-style:normal">— ${sub}</span></div><div class="cards">${CAREER.slice(a, b).map((t, k) => card(t, a + k)).join('')}</div>`).join('');
    this.mount(this.screen, `<div class="screen dim page">
      ${this.head('Stunt Tour', `${medalsWon}/${CAREER.length} medals · ${golds} gold · bronze unlocks the next track, medals unlock cars, new worlds unlock in the editor`)}
      ${cards}
      <div class="section">Championship</div>
      <div class="row"><button class="btn primary" data-a="champ" ${unlockedCount < 2 ? 'disabled' : ''}><span>Start Championship — ${unlockedCount} rounds</span></button>
      <span style="color:var(--dim);font-size:13px">Every unlocked tour track back-to-back; cumulative time decides your trophy.${unlockedCount < 2 ? ' Unlock 2 tracks first.' : ''}</span></div>
    </div>`, {
      back: () => this.back(),
      locked: () => { this.game.audio.error(); this.toast('Locked'); },
      play: (el) => g.startSession({ mode: 'career', track: CAREER_MAP[el.dataset.id!] }),
      champ: () => {
        const list = CAREER.filter((_, i) => g.careerUnlocked(i));
        g.startSession({ mode: 'championship', track: list[0], champ: { queue: list.slice(1), results: [] } });
      },
    });
  }

  // =================================================================== TRACK SELECT
  showTrackSelect(mode: SessionMode) {
    this.menuStack.push(() => this.showTrackSelect(mode));
    const g = this.game;
    const custom = Save.customTracks();
    const card = (t: TrackData, kind: string, i: number) => {
      const th = THEMES[t.environment] ?? THEMES.classic;
      const v = validateTrack(t);
      const pb = Save.bestTime(trackKey(t));
      const playable = v.ok && v.route?.complete;
      return `<div class="card ${playable ? '' : 'locked'}" data-a="${playable ? 'play' : 'bad'}" data-kind="${kind}" data-i="${i}">
        <div class="swatch" style="background:linear-gradient(90deg, ${th.skyTop}, ${th.accent})"></div>
        <div class="env">${th.name}</div><h3>${esc(t.name)}</h3>
        ${mode === 'free' ? '' : this.medalPills(null, medalsFor(t), null)}
        <div class="meta"><span>${t.pieces.length} pieces</span><span>${v.route ? Math.round(v.route.length) + ' m' : ''}</span>${mode !== 'free' ? `<span>PB ${formatTime(pb)}</span>` : ''}${playable ? '' : '<span style="color:var(--bad)">Needs fixing in the editor</span>'}</div>
      </div>`;
    };
    const title = mode === 'free' ? 'Free Drive' : 'Time Trial';
    const sub = mode === 'free' ? 'No clock, no pressure. Find the lines.' : 'Beat your best. Your fastest run races you as a ghost.';
    this.mount(this.screen, `<div class="screen dim page">
      ${this.head(title, sub)}
      <div class="section">Tour tracks</div>
      <div class="cards">${CAREER.map((t, i) => card(t, 'c', i)).join('')}</div>
      <div class="section">Your tracks</div>
      ${custom.length ? `<div class="cards">${custom.map((t, i) => card(t, 'u', i)).join('')}</div>` : '<div class="empty">No custom tracks yet — build one in the Track Editor.</div>'}
    </div>`, {
      back: () => this.back(),
      bad: () => { g.audio.error(); this.toast('Open it in the editor to fix it'); },
      play: (el) => {
        const t = el.dataset.kind === 'c' ? CAREER[+el.dataset.i!] : custom[+el.dataset.i!];
        g.startSession({ mode, track: t });
      },
    });
  }

  // =================================================================== STUNTS
  showStunts() {
    this.menuStack.push(() => this.showStunts());
    const g = this.game;
    const cards = STUNT_CHALLENGES.map((c: StuntChallenge, i) => {
      const t = CAREER_MAP[c.track];
      const th = THEMES[t.environment];
      const done = g.profile.finished['stunt:' + c.id];
      const open = g.careerUnlocked(CAREER.indexOf(t));
      const goals = c.goals.map(goalLabel);
      return `<div class="card ${open ? '' : 'locked'}" data-a="${open ? 'play' : 'locked'}" data-i="${i}">
        <div class="swatch" style="background:linear-gradient(90deg, ${th.accent}, ${th.skyTop})"></div>
        <div class="num">${i + 1}</div>
        <div class="env">${esc(t.name)}</div><h3>${esc(c.name)}</h3>
        <div class="meta" style="color:var(--text)">${esc(c.desc)}</div>
        <div class="meta">${goals.map((x) => `<span>◆ ${esc(x)}</span>`).join('')}</div>
        <div class="meta">${!open ? '<span>🔒 Reach this track in the career</span>' : done ? `<span style="color:var(--ok)">★ Completed — ${formatTime(done)}</span>` : `<span>${esc(c.hint ?? 'Not completed')}</span>`}</div>
      </div>`;
    }).join('');
    const doneN = STUNT_CHALLENGES.filter((c) => g.profile.finished['stunt:' + c.id]).length;
    this.mount(this.screen, `<div class="screen dim page">${this.head('Stunt Challenges', `${doneN} / ${STUNT_CHALLENGES.length} complete · unlock more by progressing the career`)}<div class="cards">${cards}</div></div>`, {
      back: () => this.back(),
      locked: () => { g.audio.error(); this.toast('Locked'); },
      play: (el) => { const c = STUNT_CHALLENGES[+el.dataset.i!]; g.startSession({ mode: 'stunt', track: CAREER_MAP[c.track], challenge: c }); },
    });
  }

  // =================================================================== GARAGE
  showGarage() {
    this.menuStack.push(() => this.showGarage());
    const g = this.game;
    const sel = g.carDef();
    const st = vehicleStats(sel);
    const paint = g.paintFor(sel.id), wheel = g.wheelFor(sel.id);
    const unlocked = g.isUnlocked(sel);
    this.mount(this.screen, `<div class="screen page" style="background:linear-gradient(90deg, rgba(5,8,18,.85), rgba(5,8,18,0) 35%, rgba(5,8,18,0) 62%, rgba(5,8,18,.85))">
      ${this.head('Garage')}
      <div class="garage">
        <div class="carList">${VEHICLES.map((v) => `<div class="carItem ${v.id === sel.id ? 'sel' : ''} ${g.isUnlocked(v) ? '' : 'locked'}" data-a="pick" data-id="${v.id}"><b>${v.name}</b><small>${g.isUnlocked(v) ? v.category : '🔒 ' + v.unlock!.text}</small></div>`).join('')}</div>
        <div></div>
        <div class="carInfo">
          <div class="env" style="color:var(--cyan);font-size:12px;letter-spacing:1px;text-transform:uppercase">${sel.category} · ${sel.drive}</div>
          <h2>${sel.name}</h2>
          <div style="color:var(--dim);font-size:14px">${sel.blurb}</div>
          ${Object.entries(st).map(([k, v]) => `<div class="stat"><span>${k}</span><div class="bar"><i style="width:${v * 10}%"></i></div><span>${v.toFixed(1)}</span></div>`).join('')}
          <div style="font-size:12px;color:var(--dim)">${Math.round(sel.power / 745.7)} hp · ${sel.mass} kg · ${Math.round(sel.topSpeed * 3.6)} km/h</div>
          <div class="section">Paint</div>
          <div class="swatches">${PAINTS.map((p) => `<div class="sw ${p === paint ? 'sel' : ''}" style="background:${p}" data-a="paint" data-c="${p}"></div>`).join('')}</div>
          <div class="section">Wheels</div>
          <div class="row">${WHEEL_STYLES.map((w) => `<div class="wheelOpt ${w.id === wheel ? 'sel' : ''}" data-a="wheel" data-id="${w.id}">${w.name}</div>`).join('')}</div>
          ${unlocked ? '' : `<div class="unlock">🔒 Locked — ${sel.unlock!.text}. You can preview it here but not drive it yet.</div>`}
        </div>
      </div></div>`, {
      back: () => { if (!g.isUnlocked(g.carDef())) { g.profile.car = 'vela'; g.saveProfile(); } g.goMenu(); },
      pick: (el) => { g.profile.car = el.dataset.id!; if (g.isUnlocked(VEHICLE_MAP[el.dataset.id!])) g.saveProfile(); g.refreshGarageCar(); this.menuStack.pop(); this.showGarage(); },
      paint: (el) => { g.profile.paints[sel.id] = el.dataset.c!; g.saveProfile(); g.carVis?.paint.color.set(el.dataset.c!); this.menuStack.pop(); this.showGarage(); },
      wheel: (el) => { g.profile.wheels[sel.id] = el.dataset.id!; g.saveProfile(); g.refreshGarageCar(); this.menuStack.pop(); this.showGarage(); },
    });
  }

  // =================================================================== SETTINGS
  showSettings(onClose?: () => void) {
    this.menuStack.push(() => this.showSettings(onClose));
    const g = this.game;
    const s: Settings = { ...g.settings };
    const slider = (k: keyof Settings, label: string) => `<div class="setRow"><span>${label}</span><input type="range" min="0" max="1" step="0.05" value="${s[k]}" data-k="${k}"></div>`;
    const toggle = (k: keyof Settings, label: string) => `<div class="setRow"><span>${label}</span><button class="toggle ${s[k] ? 'on' : ''}" data-a="tog" data-k="${k}"></button></div>`;
    this.mount(this.screen, `<div class="screen dim page">${this.head('Settings')}
      <div class="settings">
        <div class="setGroup"><h4>Audio</h4>${slider('master', 'Master volume')}${slider('music', 'Music')}${slider('sfx', 'Effects')}</div>
        <div class="setGroup"><h4>Video</h4>${toggle('shadows', 'Shadows')}
          <div class="setRow"><span>Quality</span><select data-k="quality" style="background:#121831;color:#fff;border:1px solid var(--line);padding:5px"><option value="high" ${s.quality === 'high' ? 'selected' : ''}>High</option><option value="low" ${s.quality === 'low' ? 'selected' : ''}>Performance</option></select></div>
          ${toggle('adaptiveRes', 'Adaptive resolution (keeps frame rate up)')}${toggle('showFps', 'Show FPS')}</div>
        <div class="setGroup"><h4>Gameplay</h4>
          <div class="setRow"><span>Default camera</span><select data-k="camera" style="background:#121831;color:#fff;border:1px solid var(--line);padding:5px">${CAMERA_NAMES.map((n, i) => `<option value="${i}" ${s.camera === i ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
          ${toggle('ghost', 'Show ghost of personal best')}${toggle('cameraShake', 'Camera shake on impacts')}</div>
        <div class="setGroup"><h4>Controls</h4><div class="keys">
          <span><kbd>W</kbd> <kbd>↑</kbd></span><span>Throttle</span>
          <span><kbd>S</kbd> <kbd>↓</kbd></span><span>Brake / reverse</span>
          <span><kbd>A</kbd> <kbd>D</kbd></span><span>Steer</span>
          <span><kbd>Space</kbd></span><span>Handbrake</span>
          <span><kbd>R</kbd></span><span>Recover (press again to go further back)</span>
          <span><kbd>Backspace</kbd></span><span>Restart run</span>
          <span><kbd>C</kbd></span><span>Cycle camera</span>
          <span><kbd>G</kbd></span><span>Toggle ghost</span>
          <span><kbd>Esc</kbd></span><span>Pause</span>
          <span>Gamepad</span><span>RT/LT throttle/brake · stick steer · X/RB handbrake · B recover · Y camera · Start pause</span>
        </div></div>
        <div class="setGroup"><h4>Data</h4><div style="font-size:13px;color:var(--dim)">Progress, tracks, ghosts and replays are stored in this browser.</div><button class="btn small" data-a="reset"><span>Reset all progress</span></button></div>
      </div></div>`, {
      back: () => { onClose ? onClose() : this.back(); },
      tog: (el) => { const k = el.dataset.k as keyof Settings; (s as any)[k] = !s[k]; el.classList.toggle('on'); g.applySettings({ ...s }); },
      reset: () => this.ask('Erase all progress, tracks, ghosts and replays?', () => { Save.clearAll(); location.reload(); }, 'Erase everything'),
    });
    this.screen.querySelectorAll<HTMLInputElement>('input[type=range]').forEach((r) => r.addEventListener('input', () => { (s as any)[r.dataset.k!] = +r.value; g.applySettings({ ...s }); }));
    this.screen.querySelectorAll<HTMLSelectElement>('select').forEach((r) => r.addEventListener('change', () => { const k = r.dataset.k!; (s as any)[k] = k === 'camera' ? +r.value : r.value; g.applySettings({ ...s }); if (k === 'camera') g.cam.mode = +r.value; }));
  }

  // =================================================================== REPLAYS
  showReplays() {
    this.menuStack.push(() => this.showReplays());
    const g = this.game;
    const list = Save.replays();
    this.mount(this.screen, `<div class="screen dim page">${this.head('Replays', 'Saved from the results screen. Up to 12 are kept.')}
      ${list.length ? `<div class="cards">${list.map((r, i) => `<div class="card" data-a="play" data-i="${i}"><div class="env">${esc(VEHICLE_MAP[r.car]?.name ?? r.car)}</div><h3>${esc(r.trackName)}</h3><div class="meta"><span>${formatTime(r.time)}</span><span>${new Date(r.date).toLocaleString()}</span></div><div class="row" style="margin-top:10px"><button class="btn small" data-a="del" data-i="${i}"><span>Delete</span></button></div></div>`).join('')}</div>` : '<div class="empty">No saved replays yet. Finish a run and press “Save Replay”.</div>'}
    </div>`, {
      back: () => this.back(),
      play: (el) => g.watchReplay(list[+el.dataset.i!]),
      del: (el) => { Save.deleteReplay(list[+el.dataset.i!].id); this.menuStack.pop(); this.showReplays(); },
    });
  }

  // =================================================================== HUD
  showHud() {
    this.screen.classList.add('hidden'); this.screen.innerHTML = '';
    const g = this.game;
    const s = g.session!;
    const free = s.mode === 'free';
    const gates = g.route?.gates.length ?? 1;
    const objective = s.mode === 'stunt' ? `${s.challenge!.name}: ${s.challenge!.desc}`
      : s.mode === 'free' ? 'Free drive — explore the track'
      : s.mode === 'test' ? 'Test drive — Esc to return to the editor'
      : s.mode === 'championship' ? `Championship round ${s.champ!.results.length + 1} of ${s.champ!.results.length + s.champ!.queue.length + 1}`
      : (() => { const m = medalsFor(s.track); return m ? `Gold ${formatTime(m.gold)}` : 'Set a time'; })();
    this.hud.innerHTML = `
      <div class="tl">${free ? '<div class="time">FREE DRIVE</div>' : `<div class="time" id="hTime">0:00.000</div>
        <div class="best" id="hBest"></div>
        <div class="cps">${Array.from({ length: gates }, (_, i) => `<i class="${i === gates - 1 ? 'fin' : ''}" id="hcp${i}"></i>`).join('')}</div>`}</div>
      <div class="tr"><div class="pos" id="hPos"></div><div class="obj">${esc(s.track.name)}<br>${esc(objective)}<div id="hGoals"></div></div></div>
      <div class="br"><div class="speed"><span id="hSpd">0</span> <span class="unit">km/h</span></div>
        <div class="gearRow"><div class="rpm"><i id="hRpm" style="width:0%"></i></div><div class="gear" id="hGear">1</div></div></div>
      <div class="bl">R recover · Backspace restart · C camera · Esc pause</div>
      <div class="center" id="hCenter"></div>
      ${(g.profile.helpShown ?? 0) < 3 && s.mode !== 'test' ? `<div class="helpCard" id="hHelp"><b>Controls</b>
        <span><kbd>W</kbd> <kbd>S</kbd></span><span>Throttle · brake/reverse</span><span><kbd>A</kbd> <kbd>D</kbd></span><span>Steer</span>
        <span><kbd>Space</kbd></span><span>Handbrake drift</span><span><kbd>R</kbd></span><span>Recover (keeps your run-up speed)</span>
        <span><kbd>C</kbd></span><span>Camera</span><span>Jumps</span><span>No air control — line up before take-off</span></div>` : ''}
      <div class="warn hidden" id="hWarn"></div>`;
    this.hud.classList.remove('hidden');
    if (this.hud.querySelector('#hHelp')) {
      g.profile.helpShown = (g.profile.helpShown ?? 0) + 1; g.saveProfile();
      setTimeout(() => this.hud.querySelector('#hHelp')?.remove(), 9000);
    }
    const pb = Save.bestTime(trackKey(s.track));
    const best = this.hud.querySelector('#hBest');
    if (best) best.textContent = pb ? `Best ${formatTime(pb)}${g.ghost ? ' · ghost on' : ''}` : 'No best time yet';
  }

  updateHud() {
    const g = this.game, car = g.car, race = g.race;
    if (!car || !race) return;
    const $ = (id: string) => this.hud.querySelector<HTMLElement>('#' + id);
    const t = $('hTime'); if (t) t.textContent = formatTime(race.time);
    $('hSpd')!.textContent = String(Math.round(Math.abs(car.forwardSpeed) * 3.6));
    $('hGear')!.textContent = car.forwardSpeed < -0.5 && car.controls.brake > 0 ? 'R' : String(car.gear);
    $('hRpm')!.style.width = `${Math.round(car.rpmNorm * 100)}%`;
    race.splits.forEach((_, i) => $('hcp' + i)?.classList.add('on'));
    for (let i = race.splits.length; i < race.route.gates.length; i++) $('hcp' + i)?.classList.remove('on');
    // position vs ghost
    const pos = $('hPos')!;
    if (g.ghost && g.session?.mode !== 'free' && g.phase !== 'countdown') {
      const gp = g.ghost.frame.pos;
      const gi = this.nearestRouteDist(gp), pi = this.nearestRouteDist(car.pos);
      pos.textContent = pi >= gi ? 'P1 / 2' : 'P2 / 2';
    } else pos.textContent = '';
    const goalsEl = $('hGoals');
    if (goalsEl && g.session?.challenge) {
      const st = g.tracker.finalize(race.maxRouteIdx, false);
      const html = g.session.challenge.goals.map((x) => { const gs = goalState(x, st, g.recoveries, race.time, false); return `<div style="color:${gs.failed ? 'var(--bad)' : gs.ok ? 'var(--ok)' : '#fff'}">${gs.ok ? '✓' : gs.failed ? '✗' : '◆'} ${esc(gs.text)}</div>`; }).join('');
      if (goalsEl.innerHTML !== html) goalsEl.innerHTML = html;
    }
    const warn = $('hWarn')!;
    let msg = '';
    if (g.phase === 'racing') {
      if (car.offTrack) msg = 'OFF TRACK — press R to recover';
      else if (car.up.y < 0.25 && car.speed < 3) msg = 'Recovering…';
    }
    warn.textContent = msg;
    warn.classList.toggle('hidden', !msg);
  }

  private routeIdx = 0;
  private nearestRouteDist(p: import('three').Vector3) {
    const s = this.game.route!.samples;
    let best = 0, bd = Infinity;
    for (let i = 0; i < s.length; i += 3) { const d = s[i].p.distanceToSquared(p); if (d < bd) { bd = d; best = i; } }
    return s[best].d;
  }

  countdown(text: string) {
    const c = this.hud.querySelector<HTMLElement>('#hCenter');
    if (!c) return;
    c.innerHTML = `<div class="big">${text}</div>`;
    clearTimeout(this.centerTimer);
    if (text === 'GO!') this.centerTimer = window.setTimeout(() => (c.innerHTML = ''), 800);
  }

  split(n: number, total: number, time: number, delta: number | null) {
    const c = this.hud.querySelector<HTMLElement>('#hCenter');
    if (!c) return;
    c.innerHTML = `<div class="split">CHECKPOINT ${n}/${total} · ${formatTime(time)}</div>${delta != null ? `<div class="split ${delta < 0 ? 'minus' : 'plus'}">${formatDelta(delta)}</div>` : ''}`;
    clearTimeout(this.centerTimer);
    this.centerTimer = window.setTimeout(() => (c.innerHTML = ''), 1800);
  }

  flash(text: string, kind: 'bad' | 'ok' = 'ok') {
    const c = this.hud.querySelector<HTMLElement>('#hCenter');
    if (!c) return;
    c.innerHTML = `<div class="split ${kind === 'bad' ? 'plus' : 'minus'}">${esc(text)}</div>`;
    clearTimeout(this.centerTimer);
    this.centerTimer = window.setTimeout(() => (c.innerHTML = ''), 2200);
  }

  finishBanner(time: number, pb: boolean) {
    const c = this.hud.querySelector<HTMLElement>('#hCenter');
    if (!c) return;
    clearTimeout(this.centerTimer);
    c.innerHTML = `<div class="big" style="font-size:90px">FINISH!</div><div class="split">${formatTime(time)}${pb ? ' · NEW BEST' : ''}</div>`;
  }

  // =================================================================== PAUSE
  showPause() {
    const g = this.game;
    const test = g.session?.mode === 'test';
    this.mount(this.modal, `<div class="screen dim"><div class="modal"><h2>Paused</h2>
      <button class="mbtn primary" data-a="resume"><span>Resume</span></button>
      <button class="mbtn" data-a="restart"><span>Restart run</span><span class="k">Backspace</span></button>
      <button class="mbtn" data-a="recover"><span>Recover car</span><span class="k">R</span></button>
      <button class="mbtn" data-a="cam"><span>Camera: ${CAMERA_NAMES[g.cam.mode]}</span><span class="k">C</span></button>
      ${test ? '<button class="mbtn" data-a="editor"><span>Back to editor</span></button>' : ''}
      <button class="mbtn" data-a="quit"><span>Quit to menu</span></button>
    </div></div>`, {
      resume: () => g.setPaused(false),
      restart: () => g.restart(),
      recover: () => { g.setPaused(false); g.recover(); },
      cam: (el) => { g.cam.cycle(); g.settings.camera = g.cam.mode; Save.saveSettings(g.settings); el.querySelector('span')!.textContent = `Camera: ${CAMERA_NAMES[g.cam.mode]}`; },
      editor: () => g.backToEditor(),
      quit: () => g.goMenu(),
    });
  }
  hidePause() { this.modal.classList.add('hidden'); this.modal.innerHTML = ''; }

  // =================================================================== RESULTS
  showResults(r: ResultInfo) {
    const g = this.game;
    const c = this.hud.querySelector<HTMLElement>('#hCenter'); if (c) c.innerHTML = '';
    const s = g.session!;
    const medalColor = r.medal ? `var(--${r.medal})` : 'transparent';
    const nextCareer = s.mode === 'career' ? CAREER[CAREER.findIndex((t) => t.id === s.track.id) + 1] : undefined;
    const nextUnlocked = nextCareer && g.careerUnlocked(CAREER.indexOf(nextCareer));
    let extra = '';
    if (s.mode === 'stunt') extra = `<div class="unlock" style="border-color:var(--${r.challengeOk ? 'ok' : 'bad'})">${r.challengeOk ? '★ Challenge complete!' : 'Challenge not met'}${(r.challengeGoals ?? []).map((x) => `<div>${x.ok ? '✓' : '✗'} ${esc(x.text)}</div>`).join('')}</div>`;
    const st = r.stats;
    const statsHtml = `<table><tr><td>Airtime</td><td class="v">${st.airTotal.toFixed(1)} s</td><td>Longest jump</td><td class="v">${Math.round(st.longestJump)} m</td></tr>
      <tr><td>Top speed</td><td class="v">${Math.round(st.topSpeed * 3.6)} km/h</td><td>Upside down</td><td class="v">${st.inverted.toFixed(1)} s</td></tr>
      <tr><td>Stunts cleared</td><td class="v">${st.stuntsCleared} / ${st.stuntsTotal}</td><td>Impacts</td><td class="v">${st.wallHits}</td></tr>
      <tr><td>Clean landings</td><td class="v">${st.cleanLandings ?? 0}</td><td>Rough landings</td><td class="v">${st.roughLandings ?? 0}</td></tr></table>`;
    if (r.authorSet) extra += `<div class="unlock">Author time set: ${formatTime(r.time)} — medal times now derive from it.</div>`;
    let champHtml = '';
    if (s.mode === 'championship' && r.champ) {
      const total = r.champ.results.reduce((a, x) => a + x.time, 0);
      const finished = r.champ.queue.length === 0;
      const par = r.champ.results.reduce((a, x) => a + (medalsFor(x.track)?.gold ?? x.time), 0);
      const trophy = total <= par ? 'Gold' : total <= par * 1.15 ? 'Silver' : total <= par * 1.4 ? 'Bronze' : 'Participation';
      champHtml = `<table>${r.champ.results.map((x, i) => `<tr><td>Round ${i + 1}</td><td>${esc(x.track.name)}</td><td class="v">${formatTime(x.time)}</td></tr>`).join('')}<tr><td>Total</td><td></td><td class="v">${formatTime(total)}</td></tr></table>
        ${finished ? `<div class="unlock">🏆 Championship complete — ${trophy} trophy (gold par ${formatTime(par)})</div>` : ''}`;
    }
    const m = r.medals;
    this.mount(this.modal, `<div class="screen dim"><div class="modal results">
      <h2>${s.mode === 'free' ? 'Run complete' : 'Finished'}</h2>
      <div><span class="bigTime">${formatTime(r.time)}</span>${r.pb && s.mode !== 'free' ? '<span class="pbTag">NEW BEST</span>' : ''}</div>
      ${r.prevBest != null ? `<div style="color:var(--dim)">Previous best ${formatTime(r.prevBest)} (${formatDelta(r.time - r.prevBest)})</div>` : ''}
      ${m ? `<div class="medalBig"><div class="disc" style="background:${medalColor};${r.medal ? '' : 'border:2px dashed var(--line)'}"></div>${r.medal ? r.medal + ' medal' : 'No medal'}</div>
        <table><tr><td>Gold</td><td class="v">${formatTime(m.gold)}</td><td>Silver</td><td class="v">${formatTime(m.silver)}</td><td>Bronze</td><td class="v">${formatTime(m.bronze)}</td></tr></table>` : ''}
      <table>${r.splits.slice(0, -1).map((t, i) => `<tr><td>Checkpoint ${i + 1}</td><td class="v">${formatTime(t)}</td></tr>`).join('')}<tr><td>Recoveries</td><td class="v">${r.recoveries}</td></tr></table>
      ${statsHtml}
      ${r.unlocks.map((u) => `<div class="unlock">🔓 New car unlocked: <b>${esc(u)}</b></div>`).join('')}
      ${r.envUnlocks.map((u) => `<div class="unlock">🔓 New editor environment: <b>${esc(u)}</b></div>`).join('')}
      ${extra}${champHtml}
      <div class="row" style="margin-top:8px">
        ${s.mode === 'championship' && r.champ && r.champ.queue.length ? '<button class="btn primary" data-a="nextRound"><span>Next round →</span></button>' : '<button class="btn primary" data-a="retry"><span>Retry</span></button>'}
        ${nextUnlocked ? '<button class="btn" data-a="next"><span>Next track →</span></button>' : ''}
        <button class="btn" data-a="replay"><span>Watch replay</span></button>
        <button class="btn" data-a="save"><span>Save replay</span></button>
        ${s.mode === 'test' ? '<button class="btn" data-a="editor"><span>Back to editor</span></button>' : ''}
        <button class="btn" data-a="menu"><span>Menu</span></button>
      </div></div></div>`, {
      retry: () => g.restart(),
      nextRound: () => g.nextChampionshipRound(),
      next: () => g.startSession({ mode: 'career', track: nextCareer! }),
      replay: () => g.watchReplay(),
      save: (el) => { const ok = g.saveCurrentReplay(); this.toast(ok ? 'Replay saved' : 'Storage full — delete old replays'); (el as HTMLButtonElement).disabled = true; },
      editor: () => g.backToEditor(),
      menu: () => g.goMenu(),
    });
  }
  hideResults() { this.modal.classList.add('hidden'); this.modal.innerHTML = ''; }

  // =================================================================== REPLAY
  showReplay() {
    const g = this.game;
    this.hud.classList.add('hidden');
    const r = g.replay!;
    this.mount(this.modal, `<div class="replayTag">● REPLAY</div>
      <div class="replayBar">
        <div class="row"><span class="t" id="rT">0:00.000</span><span style="color:var(--dim)">${esc(r.meta.trackName ?? '')} · ${esc(VEHICLE_MAP[r.meta.car ?? 'vela']?.name ?? '')}</span><span class="t" id="rD"></span></div>
        <input type="range" min="0" max="1000" value="0" id="rScrub">
        <div class="row">
          <div class="row"><button class="ibtn" data-a="play" id="rPlay">⏸ Pause</button>
          ${[0.25, 0.5, 1, 2].map((s) => `<button class="ibtn ${s === 1 ? 'on' : ''}" data-a="speed" data-s="${s}">${s}×</button>`).join('')}</div>
          <div class="row"><button class="ibtn ${r.style === 'director' ? 'on' : ''}" data-a="style" data-s="director">🎬 Director</button><button class="ibtn ${r.style === 'free' ? 'on' : ''}" data-a="style" data-s="free" title="Drag to orbit, wheel to zoom">✋ Free cam</button><button class="ibtn" data-a="cam" id="rCam">🎥 ${CAMERA_NAMES[g.cam.mode]}</button><button class="ibtn" data-a="restart">⟲ Start</button><button class="ibtn" data-a="exit">✕ Exit</button></div>
        </div>
      </div>`, {
      play: () => { r.paused = !r.paused; },
      speed: (el) => { r.speed = +el.dataset.s!; this.modal.querySelectorAll('[data-a=speed]').forEach((b) => b.classList.toggle('on', b === el)); },
      cam: (el) => { r.style = 'manual'; g.cam.cycle(); el.textContent = `🎥 ${CAMERA_NAMES[g.cam.mode]}`; this.modal.querySelectorAll('[data-a=style]').forEach((b) => b.classList.remove('on')); },
      style: (el) => { r.style = el.dataset.s as any; r.shotUntil = 0; g.cam.reset(); this.modal.querySelectorAll('[data-a=style]').forEach((b) => b.classList.toggle('on', b === el)); },
      restart: () => { r.t = 0; g.cam.reset(); },
      exit: () => g.exitReplay(),
    });
    this.modal.classList.remove('hidden');
    const sc = this.modal.querySelector<HTMLInputElement>('#rScrub')!;
    sc.addEventListener('input', () => { r.t = (+sc.value / 1000) * r.play.duration; g.cam.reset(); });
  }

  updateReplay(t: number, dur: number, paused: boolean, _speed: number) {
    const $ = (id: string) => this.modal.querySelector<HTMLElement>('#' + id);
    const tEl = $('rT'); if (!tEl) return;
    tEl.textContent = formatTime(t);
    $('rD')!.textContent = formatTime(dur);
    const sc = $('rScrub') as HTMLInputElement;
    if (document.activeElement !== sc) sc.value = String(Math.round((t / Math.max(dur, 0.001)) * 1000));
    $('rPlay')!.textContent = paused ? '▶ Play' : '⏸ Pause';
  }
}

export { THEME_LIST };
