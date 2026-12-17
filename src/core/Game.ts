/**
 * GameCore — owns the renderer, the main loop and the high-level state machine
 * (menu attract mode, garage, race, replay, editor). Gameplay rules live in
 * RaceLogic/VehiclePhysics; this class wires them to presentation.
 */
import * as THREE from 'three';
import { EnvironmentSystem, THEMES, trackMaterials } from '../env/Environment';
import { BuiltTrack, buildTrack, mergeStatic } from '../track/TrackBuilder';
import { EnvId, TrackData, medalsFor, trackKey } from '../track/TrackTypes';
import { pieceOccWorld, Route } from '../track/TrackValidator';
import { CAREER, CAREER_MAP } from '../track/DefaultTracks';
import { VehiclePhysics } from '../vehicle/VehiclePhysics';
import { VEHICLE_MAP, VEHICLES, VehicleDef } from '../vehicle/VehicleDefs';
import { buildCar, CarVisual, disposeCar, dentCar, repairCar, updateCockpit } from '../vehicle/CarModel';
import { CameraController, CAMERA_NAMES } from '../camera/CameraController';
import { Input } from './Input';
import { AudioManager } from '../audio/AudioManager';
import { Particles, SkidMarks } from '../fx/Particles';
import { RaceLogic, RaceEvent } from '../race/RaceLogic';
import { Autopilot } from '../race/Autopilot';
import { StuntTracker, RunStats } from '../race/StuntTracker';
import { StuntChallenge, challengeResult, GoalState } from '../race/Challenges';
import { Recorder, Playback, newFrame, ReplayFrame } from '../replay/Replay';
import { Profile, Save, Settings, StoredReplay } from './Save';
import { SURF_GROUND, SURF_STUNT } from '../track/Geo';
import { UI } from '../ui/UI';
import { Editor } from '../editor/Editor';
import { clamp } from './util';

export type SessionMode = 'quick' | 'career' | 'timetrial' | 'free' | 'stunt' | 'championship' | 'test';
export interface Session {
  mode: SessionMode;
  track: TrackData;
  challenge?: StuntChallenge;
  champ?: { queue: TrackData[]; results: { track: TrackData; time: number }[] };
}
export { STUNT_CHALLENGES } from '../race/Challenges';

export interface ResultInfo {
  time: number; pb: boolean; prevBest: number | null; medal: 'gold' | 'silver' | 'bronze' | null;
  medals: { gold: number; silver: number; bronze: number } | null; splits: number[]; recoveries: number;
  unlocks: string[]; challengeOk?: boolean; challengeGoals?: GoalState[]; authorSet?: boolean; champ?: Session['champ']; stats: RunStats; envUnlocks: string[];
}

const FIXED = 1 / 240;
const MEDAL_RANK = { bronze: 1, silver: 2, gold: 3 } as const;

export class Game {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  env: EnvironmentSystem;
  cam: CameraController;
  input = new Input();
  audio = new AudioManager();
  particles: Particles;
  skids: SkidMarks;
  ui: UI;
  editor: Editor;
  settings: Settings = Save.settings();
  profile: Profile = Save.profile();

  state: 'menu' | 'garage' | 'race' | 'replay' | 'editor' = 'menu';
  track: TrackData | null = null;
  built: BuiltTrack | null = null;
  car: VehiclePhysics | null = null;
  carVis: CarVisual | null = null;
  ghost: { vis: CarVisual; play: Playback; frame: ReplayFrame } | null = null;
  race: RaceLogic | null = null;
  session: Session | null = null;
  phase: 'countdown' | 'racing' | 'finished' = 'countdown';
  countdown = 0;
  paused = false;
  recoveries = 0;
  recorder = new Recorder();
  tracker = new StuntTracker();
  demo: Autopilot | null = null;
  replay: {
    play: Playback; t: number; speed: number; paused: boolean; meta: Partial<StoredReplay>; spin: number;
    style: 'director' | 'free' | 'manual'; shot: string; shotUntil: number; shotStart: number;
    free: { yaw: number; pitch: number; dist: number }; camPos: THREE.Vector3;
  } | null = null;
  lastResult: ResultInfo | null = null;
  private acc = 0;
  private lastT = performance.now();
  private stuckT = 0;
  private hudT = 0;
  private time = 0;
  private fpsT = 0; private fpsN = 0; fps = 0;
  resScale = 1;
  private resT = 0;
  private lastCountdownShown = -1;
  private scrapeT = 0;
  private garageSpin = 0;
  /** Debug/test hook: let the autopilot drive the current race (window.__game.debugAuto = true). */
  debugAuto = false;
  private dbgPilot: Autopilot | null = null;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.settings.quality === 'high' ? 2 : 1));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.env = new EnvironmentSystem(this.scene, this.renderer);
    this.env.setShadows(this.settings.shadows, this.settings.quality === 'high' ? 2048 : 1024);
    this.cam = new CameraController(window.innerWidth / window.innerHeight);
    this.cam.mode = this.settings.camera;
    this.cam.shakeEnabled = this.settings.cameraShake;
    this.particles = new Particles(this.scene);
    this.skids = new SkidMarks(this.scene);
    this.audio.setVolumes(this.settings.master, this.settings.music, this.settings.sfx);
    this.ui = new UI(this, uiRoot);
    this.editor = new Editor(this);
    this.bindReplayFreeCam();
    window.addEventListener('resize', () => this.resize());
    const unlock = () => { this.audio.unlock(); };
    window.addEventListener('pointerdown', unlock); window.addEventListener('keydown', unlock);
  }

  start() {
    this.goMenu();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.cam.camera.aspect = w / h; this.cam.camera.updateProjectionMatrix();
    this.editor.resize(w, h);
  }

  applySettings(s: Settings) {
    this.settings = s;
    Save.saveSettings(s);
    this.audio.setVolumes(s.master, s.music, s.sfx);
    this.env.setShadows(s.shadows, s.quality === 'high' ? 2048 : 1024);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, s.quality === 'high' ? 2 : 1) * this.resScale);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.cam.shakeEnabled = s.cameraShake;
    if (!s.adaptiveRes) this.resScale = 1;
    if (this.ghost) this.ghost.vis.root.visible = s.ghost;
  }

  saveProfile() { Save.saveProfile(this.profile); }

  // ------------------------------------------------------------------ helpers
  carDef(): VehicleDef { return VEHICLE_MAP[this.profile.car] ?? VEHICLES[0]; }
  paintFor(id: string) { return this.profile.paints[id] ?? VEHICLE_MAP[id].defaultPaint; }
  wheelFor(id: string) { return this.profile.wheels[id] ?? 'spoke'; }
  isUnlocked(v: VehicleDef) {
    if (!v.unlock) return true;
    const got = this.profile.medals[v.unlock.needs.track];
    return !!got && MEDAL_RANK[got] >= MEDAL_RANK[v.unlock.needs.medal];
  }
  /** Environments available in the editor: the two starters + any reached in the career. */
  unlockedEnvs(): EnvId[] {
    const out = new Set<EnvId>(['classic', 'facility']);
    CAREER.forEach((t, i) => { if (this.careerUnlocked(i)) out.add(t.environment); });
    return [...out];
  }

  careerUnlocked(i: number) {
    if (i === 0) return true;
    return !!this.profile.medals[CAREER[i - 1].id];
  }

  /** Build the world for a track. */
  loadTrack(track: TrackData) {
    this.clearTrack();
    const theme = THEMES[track.environment] ?? THEMES.classic;
    this.track = track;
    this.built = buildTrack(track, trackMaterials(theme), { shadows: true });
    // race mode never needs per-piece objects: merge by material for far fewer draw calls
    const merged = mergeStatic(this.built.group);
    this.built.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); });
    this.built.group = merged;
    this.built.pieceGroups = [];
    this.scene.add(this.built.group);
    const occ = new Set<string>();
    track.pieces.forEach((p) => pieceOccWorld(p).forEach((o) => occ.add(`${o.x},${o.z}`)));
    this.env.apply(track.environment, this.built.bounds, occ);
    this.renderer.toneMappingExposure = theme.exposure;
    this.cam.world = this.built.collision;
    this.cam.route = this.built.validation.route;
    this.particles.clear(); this.skids.clear();
  }

  clearTrack() {
    if (this.built) {
      this.scene.remove(this.built.group);
      this.built.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); });
      this.built = null;
    }
    this.removeCar();
    this.removeGhost();
  }

  spawnCar(def: VehicleDef, paint?: string, wheels?: string) {
    this.removeCar();
    if (!this.built) return;
    this.car = new VehiclePhysics(def, this.built.collision);
    this.carVis = buildCar(def, paint, wheels);
    this.setHeadlights(this.carVis);
    this.scene.add(this.carVis.root);
  }

  /** Headlights on night tracks only (two shadowless spots). */
  setHeadlights(v: CarVisual) {
    const night = !!this.env.theme.night;
    v.headlights.visible = night;
    v.headlights.children.forEach((l) => { if ((l as THREE.SpotLight).isSpotLight) (l as THREE.SpotLight).intensity = night ? 2400 : 0; });
    v.headMat.emissiveIntensity = night ? 3 : 0.9;
  }

  removeCar() {
    if (this.carVis) { this.scene.remove(this.carVis.root); disposeCar(this.carVis); }
    this.carVis = null; this.car = null;
  }

  removeGhost() {
    if (this.ghost) { this.scene.remove(this.ghost.vis.root); disposeCar(this.ghost.vis); }
    this.ghost = null;
  }

  get route(): Route | null { return this.built?.validation.route ?? null; }

  // ------------------------------------------------------------------ menu
  goMenu() {
    this.editor.exit();
    this.state = 'menu';
    this.paused = false;
    this.session = null;
    this.replay = null;
    this.input.enabled = true;
    const showcase = CAREER_MAP.c2;
    if (this.track?.id !== showcase.id || !this.built) this.loadTrack(showcase);
    this.removeGhost();
    this.startDemo();
    this.audio.stopEngine();
    this.audio.setMusic(true, 'menu');
    this.ui.showMain();
  }

  private startDemo() {
    if (!this.route) return;
    const def = VEHICLE_MAP.vela;
    this.spawnCar(def, '#e8452c', 'spoke');
    this.race = new RaceLogic(this.route);
    this.race.freeDrive = true;
    this.race.reset(this.car!);
    this.demo = new Autopilot(this.route);
    this.cam.reset();
    this.cam.mode = 4;
  }

  goGarage() {
    if (!this.built) this.loadTrack(CAREER_MAP.c2);
    this.state = 'garage';
    this.demo = null;
    this.refreshGarageCar();
    this.ui.showGarage();
  }

  refreshGarageCar() {
    const def = this.carDef();
    this.spawnCar(def, this.paintFor(def.id), this.wheelFor(def.id));
    if (!this.race || !this.car) return;
    const { pos, quat } = this.race.spawnPose();
    this.car.setPose(pos, quat, 0);
    for (let i = 0; i < 120; i++) this.car.step(FIXED); // settle on suspension
    this.syncCarVisual(1 / 60);
  }

  // ------------------------------------------------------------------ race
  startSession(s: Session) {
    this.session = s;
    if (this.track === s.track && this.built) this.startRace();
    else this.ui.curtain(() => this.startRace());
  }

  startRace() {
    const s = this.session!;
    this.editor.exit();
    this.ui.hideAll();
    if (this.track !== s.track || !this.built) this.loadTrack(s.track);
    const route = this.route;
    if (!route || !route.complete) { this.ui.toast('This track has no complete route'); this.goMenu(); return; }
    let def = this.carDef();
    if (!this.isUnlocked(def)) { def = VEHICLES[0]; this.profile.car = def.id; }
    this.spawnCar(def, this.paintFor(def.id), this.wheelFor(def.id));
    this.race = new RaceLogic(route);
    this.race.freeDrive = s.mode === 'free';
    this.ghostSplits = null;
    this.demo = null;
    this.state = 'race';
    this.cam.mode = this.settings.camera;
    this.removeGhost();
    if ((s.mode === 'timetrial' || s.mode === 'quick' || s.mode === 'career' || s.mode === 'test') && this.settings.ghost) {
      const g = Save.ghost(trackKey(s.track));
      if (g && g.frames?.length) {
        const vdef = VEHICLE_MAP[g.car] ?? def;
        const vis = buildCar(vdef, g.paint, g.wheels);
        vis.root.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh) { const mm = (m.material as THREE.MeshStandardMaterial).clone(); mm.transparent = true; mm.opacity = 0.35; mm.depthWrite = false; m.material = mm; m.castShadow = false; }
        });
        this.scene.add(vis.root);
        this.ghost = { vis, play: new Playback(g.frames), frame: newFrame() };
      }
    }
    this.audio.setMusic(this.settings.music > 0.01, 'race');
    this.audio.startEngine();
    this.restart();
    this.ui.showHud();
  }

  restart() {
    if (!this.race || !this.car) return;
    this.race.reset(this.car);
    this.recorder.reset();
    this.tracker.reset(this.race.route, this.track ?? undefined);
    this.recoveries = 0;
    this.stuckT = 0;
    this.paused = false;
    this.input.enabled = true;
    this.particles.clear(); this.skids.clear();
    if (this.carVis) repairCar(this.carVis);
    this.cam.reset();
    const free = this.session?.mode === 'free';
    this.phase = free ? 'racing' : 'countdown';
    this.countdown = free ? 0 : 3.2;
    this.lastCountdownShown = -1;
    this.car.frozen = !free;
    if (free) this.race.running = true;
    this.ui.hidePause();
    this.ui.hideResults();
    this.ui.showHud();
    this.lastResult = null;
  }

  recover() {
    if (!this.race || !this.car || this.phase === 'finished') return;
    if (this.phase === 'countdown') return;
    this.tracker.recovered(this.race.maxRouteIdx);
    const s = this.race.recover(this.car, this.time);
    this.recoveries++;
    this.stuckT = 0;
    this.cam.reset();
    this.audio.whoosh();
    this.ui.toast(s.speed > 2 ? 'Recovered' : 'Recovered — floor it!');
    if (this.session?.mode === 'stunt') this.ui.flash('Challenge failed — recovery used', 'bad');
  }

  setPaused(p: boolean) {
    if (this.state !== 'race' || this.phase === 'finished') return;
    this.paused = p;
    if (p) this.ui.showPause(); else this.ui.hidePause();
  }

  private onRaceEvent(e: RaceEvent) {
    if (!this.race) return;
    if (e.type === 'checkpoint') {
      this.audio.checkpoint();
      let delta: number | null = null;
      if (this.ghost) {
        // ghost split = time at which ghost passed the same gate
        const gs = this.ghostSplit(e.index);
        if (gs != null) delta = e.time - gs;
      }
      this.ui.split(e.index + 1, this.race.route.gates.length - 1, e.time, delta);
    } else if (e.type === 'finish') {
      this.finish(e.time);
    }
  }

  private ghostSplits: number[] | null = null;
  private ghostSplit(i: number) {
    if (!this.ghost || !this.race) return null;
    if (!this.ghostSplits) {
      // reconstruct ghost gate times from its frames
      const gates = this.race.route.gates;
      const out: number[] = [];
      const p = this.ghost.play, f = newFrame(), prev = new THREE.Vector3();
      let gi = 0;
      for (let t = 0; t <= p.duration && gi < gates.length; t += 1 / 30) {
        p.sample(t, f);
        if (t > 0) {
          const g = gates[gi];
          const d0 = prev.clone().sub(g.pos).dot(g.fwd), d1 = f.pos.clone().sub(g.pos).dot(g.fwd);
          if (d0 < 0 && d1 >= 0 && f.pos.distanceTo(g.pos) < 14) { out.push(t); gi++; }
        }
        prev.copy(f.pos);
      }
      this.ghostSplits = out;
    }
    return this.ghostSplits[i] ?? null;
  }

  private finish(time: number) {
    const s = this.session!;
    const track = s.track;
    this.phase = 'finished';
    this.input.enabled = false;
    const key = trackKey(track);
    const prev = Save.bestTime(key);
    const pb = prev == null || time < prev;
    const medals = medalsFor(track);
    let medal: ResultInfo['medal'] = null;
    if (medals) medal = time <= medals.gold ? 'gold' : time <= medals.silver ? 'silver' : time <= medals.bronze ? 'bronze' : null;
    const unlocksBefore = VEHICLES.filter((v) => this.isUnlocked(v)).map((v) => v.id);
    const stats = { ...this.tracker.finalize(this.race!.maxRouteIdx, true) };
    const envBefore = this.unlockedEnvs();
    const result: ResultInfo = { time, pb, prevBest: prev, medal, medals, splits: this.race!.splits.slice(), recoveries: this.recoveries, unlocks: [], stats, envUnlocks: [] };
    this.recorder.push(0, this.car!.pos, this.car!.quat, this.car!.steerAngle, this.car!.speed, this.car!.rpm, true);
    if (s.mode !== 'free') {
      if (pb) {
        Save.setBestTime(key, time);
        Save.setGhost(key, this.makeStoredReplay(time));
      }
      if (CAREER_MAP[track.id] && medal) {
        const cur = this.profile.medals[track.id];
        if (!cur || MEDAL_RANK[medal] > MEDAL_RANK[cur]) this.profile.medals[track.id] = medal;
      }
      if (CAREER_MAP[track.id]) {
        const best = this.profile.finished[track.id];
        if (!best || time < best) this.profile.finished[track.id] = time;
      }
      if (s.mode === 'stunt' && s.challenge) {
        const cr = challengeResult(s.challenge, stats, this.recoveries, time);
        result.challengeOk = cr.ok; result.challengeGoals = cr.states;
        if (cr.ok) { const best = this.profile.finished['stunt:' + s.challenge.id]; if (!best || time < best) this.profile.finished['stunt:' + s.challenge.id] = time; }
      }
      if (s.mode === 'test') {
        if (!track.authorTime || time < track.authorTime) { track.authorTime = Math.round(time * 1000) / 1000; result.authorSet = true; this.editor.onAuthorTime(track.authorTime); }
      }
      if (s.mode === 'championship' && s.champ) {
        s.champ.results.push({ track, time });
        result.champ = s.champ;
      }
      this.saveProfile();
      const after = VEHICLES.filter((v) => this.isUnlocked(v)).map((v) => v.id);
      result.unlocks = after.filter((id) => !unlocksBefore.includes(id)).map((id) => VEHICLE_MAP[id].name);
      result.envUnlocks = this.unlockedEnvs().filter((e) => !envBefore.includes(e)).map((e) => THEMES[e].name);
    }
    this.lastResult = result;
    this.audio.finish(pb);
    this.ui.finishBanner(time, pb);
    setTimeout(() => { if (this.state === 'race' && this.phase === 'finished') this.ui.showResults(result); }, 1600);
  }

  makeStoredReplay(time: number): StoredReplay {
    const t = this.session!.track;
    const def = this.carDef();
    return {
      id: 'r' + Date.now().toString(36), trackId: t.id, trackName: t.name, trackKey: trackKey(t), car: def.id,
      paint: this.paintFor(def.id), wheels: this.wheelFor(def.id), time, date: Date.now(), frames: this.recorder.frames.slice(),
      track: CAREER_MAP[t.id] ? undefined : t,
    };
  }

  saveCurrentReplay() {
    if (!this.lastResult || !this.session) return false;
    return Save.saveReplay(this.makeStoredReplay(this.lastResult.time));
  }

  nextChampionshipRound() {
    const s = this.session;
    if (!s?.champ || !s.champ.queue.length) return;
    const next = s.champ.queue.shift()!;
    this.session = { mode: 'championship', track: next, champ: s.champ };
    this.startRace();
  }

  // ------------------------------------------------------------------ replay
  watchReplay(r?: StoredReplay) {
    let frames: number[], meta: Partial<StoredReplay>;
    if (r) {
      const track = r.track ?? CAREER_MAP[r.trackId];
      if (!track) { this.ui.toast('Track for this replay is missing'); return; }
      if (this.track?.id !== track.id || trackKey(this.track) !== trackKey(track) || !this.built) this.loadTrack(track);
      frames = r.frames; meta = r;
    } else {
      frames = this.recorder.frames.slice();
      const def = this.carDef();
      meta = { car: def.id, paint: this.paintFor(def.id), wheels: this.wheelFor(def.id), trackName: this.track?.name, time: this.lastResult?.time };
    }
    const def = VEHICLE_MAP[meta.car ?? 'vela'] ?? VEHICLES[0];
    this.spawnCar(def, meta.paint, meta.wheels);
    this.removeGhost();
    this.replay = { play: new Playback(frames), t: 0, speed: 1, paused: false, meta, spin: 0, style: 'director', shot: '', shotUntil: 0, shotStart: 0, free: { yaw: 0.8, pitch: 0.35, dist: 12 }, camPos: new THREE.Vector3() };
    this.state = 'replay';
    this.cam.reset();
    this.cam.mode = 4;
    this.audio.startEngine();
    this.ui.showReplay();
  }

  exitReplay() {
    this.audio.stopEngine();
    this.replay = null;
    if (this.session && this.lastResult) {
      // back to the results of the run we just watched
      this.state = 'race';
      this.startRaceKeepResult();
    } else this.goMenu();
  }

  private startRaceKeepResult() {
    const res = this.lastResult;
    this.startRace();
    if (res) { this.phase = 'finished'; this.input.enabled = false; this.lastResult = res; this.ui.showResults(res); }
  }

  // ------------------------------------------------------------------ editor
  goEditor() {
    this.audio.stopEngine();
    this.audio.setMusic(false);
    this.removeCar(); this.removeGhost();
    this.demo = null; this.session = null; this.replay = null;
    this.clearTrack();
    this.track = null;
    this.state = 'editor';
    this.ui.hideAll();
    this.editor.enter();
  }

  testDrive(track: TrackData) {
    this.editor.exit();
    this.track = null; // force rebuild with collision
    this.session = { mode: 'test', track };
    this.startRace();
  }

  backToEditor() {
    this.audio.stopEngine();
    this.removeCar(); this.removeGhost();
    this.session = null;
    this.state = 'editor';
    this.ui.hideAll();
    this.clearTrack();
    this.track = null;
    this.editor.enter();
  }

  // ------------------------------------------------------------------ loop
  private frame() {
    const now = performance.now();
    const dt = Math.min((now - this.lastT) / 1000, 0.1);
    this.lastT = now;
    this.time += dt;
    this.fpsT += dt; this.fpsN++;
    if (this.fpsT > 0.5) {
      this.fps = Math.round(this.fpsN / this.fpsT); this.fpsT = 0; this.fpsN = 0;
      this.ui.setFps(this.settings.showFps ? `${this.fps} fps · ${Math.round(this.resScale * 100)}% res · ${this.renderer.info.render.calls} calls` : null);
      this.adaptResolution();
    }
    const actions = this.input.actions();
    // gamepad menu navigation
    const menuish = this.state === 'menu' || this.state === 'garage' || (this.state === 'race' && (this.paused || this.phase === 'finished'));
    const nav = this.input.menuNav(dt);
    if (menuish) {
      if (nav.dir) this.ui.navigate(nav.dir);
      if (nav.select) this.ui.activateFocused();
      if (nav.back) { if (this.state === 'race' && this.paused) this.setPaused(false); else this.ui.goBack(); }
    }
    let renderCam: THREE.Camera = this.cam.camera;

    switch (this.state) {
      case 'menu': this.stepDemo(dt); break;
      case 'garage': this.stepGarage(dt); break;
      case 'race': this.stepRace(dt, actions); break;
      case 'replay': this.stepReplay(dt, actions); break;
      case 'editor': renderCam = this.editor.update(dt, actions); break;
    }
    this.particles.update(dt);
    this.skids.update(dt);
    if (this.state !== 'editor') {
      const focus = this.car ? this.car.pos : new THREE.Vector3();
      this.env.follow(focus);
    }
    if (this.state !== 'editor') this.renderMirror();
    this.renderer.render(this.scene, renderCam);
  }

  /** Dynamic resolution: trade pixels for frame rate on slower machines. */
  private adaptResolution() {
    if (!this.settings.adaptiveRes || this.state === 'editor') return;
    this.resT += 0.5;
    if (this.resT < 2) return;
    let next = this.resScale;
    if (this.fps < 48 && this.resScale > 0.6) next = Math.max(0.6, this.resScale - 0.1);
    else if (this.fps > 58 && this.resScale < 1) next = Math.min(1, this.resScale + 0.05);
    if (next !== this.resScale) {
      this.resScale = next; this.resT = 0;
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.settings.quality === 'high' ? 2 : 1) * this.resScale);
    }
  }

  private stepDemo(dt: number) {
    if (!this.car || !this.demo || !this.race) return;
    this.acc += dt;
    let steps = 0;
    while (this.acc >= FIXED && steps < 30) {
      this.demo.drive(this.car, this.car.controls, FIXED);
      this.car.controls.throttle *= 0.92;
      this.car.step(FIXED);
      this.race.update(this.car, FIXED);
      this.acc -= FIXED; steps++;
    }
    // loop the demo
    const r = this.route!;
    if (this.demo.idx > r.samples.length - 30 || (this.car.speed < 0.5 && this.time % 8 < dt)) { this.race.reset(this.car); this.demo.reset(); this.cam.reset(); }
    if (this.car.up.y < 0.2 && this.car.speed < 2) { this.race.recover(this.car, this.time); }
    this.syncCarVisual(dt);
    this.fx(dt, false);
    this.updateCamera(dt);
  }

  private stepGarage(dt: number) {
    if (!this.carVis || !this.car) return;
    this.garageSpin += dt;
    this.syncCarVisual(dt);
    const c = this.car.pos.clone();
    const a = this.garageSpin * 0.35;
    const cam = this.cam.camera;
    const R = 6 + this.carDef().length * 1.1;
    cam.position.set(c.x + Math.cos(a) * R, c.y + 2.4, c.z + Math.sin(a) * R);
    cam.up.set(0, 1, 0);
    cam.lookAt(c.x, c.y + 0.4, c.z);
    cam.fov = 42; cam.updateProjectionMatrix();
  }

  private stepRace(dt: number, actions: string[]) {
    const car = this.car, race = this.race;
    if (!car || !race) return;
    for (const a of actions) {
      if (a === 'pause') { if (this.phase === 'finished') continue; this.setPaused(!this.paused); }
      else if (this.paused) continue;
      else if (a === 'camera') { this.ui.toast(this.cam.cycle()); this.settings.camera = this.cam.mode; Save.saveSettings(this.settings); }
      else if (a === 'recover') this.recover();
      else if (a === 'restart') this.restart();
      else if (a === 'ghostToggle' && this.ghost) { this.ghost.vis.root.visible = !this.ghost.vis.root.visible; this.ui.toast(this.ghost.vis.root.visible ? 'Ghost on' : 'Ghost off'); }
    }
    if (this.paused) {
      this.audio.updateEngine(0, 0, 1, 0, 0, false, true);
      return;
    }
    if (this.phase === 'countdown') {
      this.countdown -= dt;
      const n = Math.ceil(this.countdown);
      if (n !== this.lastCountdownShown && n <= 3) {
        this.lastCountdownShown = n;
        if (n > 0) { this.ui.countdown(String(n)); this.audio.countdown(false); }
        else { this.ui.countdown('GO!'); this.audio.countdown(true); }
      }
      if (this.countdown <= 0) { this.phase = 'racing'; car.frozen = false; race.running = true; }
    }
    this.acc += dt;
    let steps = 0;
    while (this.acc >= FIXED && steps < 30) {
      if (this.phase === 'finished') {
        car.controls.throttle = 0; car.controls.brake = 0.6; car.controls.steer *= 0.95; car.controls.handbrake = false;
      } else if (this.debugAuto && this.route) {
        if (!this.dbgPilot || this.dbgPilot.route !== this.route) this.dbgPilot = new Autopilot(this.route);
        this.dbgPilot.drive(car, car.controls, FIXED);
      } else this.input.driving(car.controls, FIXED);
      car.step(FIXED);
      const evs = race.update(car, FIXED);
      for (const e of evs) this.onRaceEvent(e);
      if (this.phase === 'racing') { this.recorder.push(FIXED, car.pos, car.quat, car.steerAngle, car.speed, car.rpm); this.tracker.update(car, FIXED, race.curRouteIdx); const notes = this.tracker.drain(); if (notes.length) this.ui.flash(notes.map((n) => n.text).join('  |  '), notes.every((n) => n.good) ? 'ok' : 'bad'); }
      this.acc -= FIXED; steps++;
    }
    if (this.ghost) {
      const t = this.phase === 'countdown' ? 0 : race.time;
      this.ghost.play.sample(t, this.ghost.frame);
      this.applyFrame(this.ghost.vis, this.ghost.frame, dt);
    }
    // stuck / upside-down auto recovery
    if (this.phase === 'racing') {
      const flipped = (car.up.y < 0.25 && car.speed < 3) || (car.grounded === 0 && car.speed < 0.5);
      const wedged = car.speed < 1 && car.controls.throttle > 0.5;
      this.stuckT = flipped ? this.stuckT + dt : wedged ? this.stuckT + dt * 0.75 : 0;
      if (this.stuckT > 2.2) this.recover();
    }
    this.syncCarVisual(dt);
    this.fx(dt, true);
    this.updateCamera(dt);
    this.hudT -= dt;
    if (this.hudT <= 0) { this.hudT = 1 / 20; this.ui.updateHud(); }
  }

  private stepReplay(dt: number, actions: string[]) {
    const r = this.replay;
    if (!r || !this.carVis) return;
    for (const a of actions) {
      if (a === 'pause' || a === 'back') { this.exitReplay(); return; }
      if (a === 'camera') { r.style = 'manual'; this.ui.toast(this.cam.cycle()); }
      if (a === 'confirm') r.paused = !r.paused;
    }
    const prevT = r.t;
    if (!r.paused) r.t = Math.min(r.play.duration, r.t + dt * r.speed);
    if (Math.abs(r.t - prevT) > 0.5) r.shotUntil = 0; // scrubbed: re-pick a shot
    const f = newFrame();
    r.play.sample(r.t, f);
    this.applyFrame(this.carVis, f, r.paused ? 0 : dt * r.speed);
    const vel = r.play.velocity(r.t, new THREE.Vector3());
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(f.quat);
    const target = { pos: f.pos, quat: f.quat, vel, speed: f.speed, grounded: true, stunt: up.y < 0.6, hood: this.carVis.hood, cockpit: this.carVis.cockpit };
    const camDt = r.paused ? 0.0001 : dt * Math.max(0.25, r.speed);
    if (r.style === 'free') {
      const cam = this.cam.camera, fr = r.free;
      cam.position.set(f.pos.x + Math.cos(fr.pitch) * Math.sin(fr.yaw) * fr.dist, f.pos.y + 0.8 + Math.sin(fr.pitch) * fr.dist, f.pos.z + Math.cos(fr.pitch) * Math.cos(fr.yaw) * fr.dist);
      cam.up.set(0, 1, 0); cam.lookAt(f.pos.x, f.pos.y + 0.6, f.pos.z); cam.fov = 55; cam.updateProjectionMatrix();
    } else {
      if (r.style === 'director') this.directShot(r, f, up);
      if (r.shot === 'heli') {
        const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(f.quat); fwd.y = 0; fwd.normalize();
        const want = f.pos.clone().addScaledVector(fwd, -16).add(new THREE.Vector3(0, 13, 0));
        if (r.t - r.shotStart < 0.05) r.camPos.copy(want);
        r.camPos.lerp(want, Math.min(1, camDt * 2.5));
        const cam = this.cam.camera;
        cam.position.copy(r.camPos); cam.up.set(0, 1, 0); cam.lookAt(f.pos); cam.fov = 50; cam.updateProjectionMatrix();
      } else this.cam.update(target, camDt);
    }
    if (this.car) this.car.pos.copy(f.pos);
    const rpmN = clamp((f.rpm - 900) / (this.carDef().redline - 900), 0, 1);
    this.audio.updateEngine(rpmN, 0.5, VEHICLE_MAP[r.meta.car ?? 'vela']?.engineTone ?? 1, 0, f.speed, false, r.paused || r.speed !== 1);
    this.ui.updateReplay(r.t, r.play.duration, r.paused, r.speed);
  }

  /** Replay auto-director: picks shots from what the car is about to do. */
  private directShot(r: NonNullable<Game['replay']>, f: ReplayFrame, up: THREE.Vector3) {
    // look 1.5 s ahead for inversions and big vertical motion
    let stunt = up.y < 0.6, air = false;
    const g = newFrame();
    for (let k = 0.25; k <= 1.5; k += 0.25) {
      r.play.sample(r.t + k, g);
      if (new THREE.Vector3(0, 1, 0).applyQuaternion(g.quat).y < 0.5) stunt = true;
      if (Math.abs(g.pos.y - f.pos.y) > 2.5 * k + 1) air = true;
    }
    const calm = !stunt && !air;
    const age = r.t - r.shotStart;
    const wantsDrama = !calm && (r.shot === 'chase' || r.shot === 'hood') && age > 0.8;
    if (r.t < r.shotUntil && !wantsDrama && r.shot) return;
    const options = calm ? ['chase', 'far', 'hood', 'trackside', 'heli'] : ['trackside', 'heli', 'far'];
    let pick = options[Math.floor(Math.random() * options.length)];
    if (pick === r.shot) pick = options[(options.indexOf(pick) + 1) % options.length];
    r.shot = pick; r.shotStart = r.t; r.shotUntil = r.t + (calm ? 3.5 : 2.5) + Math.random() * 2;
    const modes: Record<string, number> = { chase: 0, far: 1, hood: 2, trackside: 4 };
    if (pick in modes) { this.cam.mode = modes[pick]; this.cam.reset(); }
  }

  /** Free replay camera: drag to orbit, wheel to zoom. */
  private bindReplayFreeCam() {
    const c = this.renderer.domElement;
    let drag: { x: number; y: number } | null = null;
    c.addEventListener('pointerdown', (e) => { if (this.state === 'replay' && this.replay?.style === 'free') drag = { x: e.clientX, y: e.clientY }; });
    window.addEventListener('pointerup', () => (drag = null));
    window.addEventListener('pointermove', (e) => {
      const r = this.replay;
      if (!drag || !r) return;
      r.free.yaw -= (e.clientX - drag.x) * 0.008;
      r.free.pitch = clamp(r.free.pitch + (e.clientY - drag.y) * 0.006, -0.1, 1.4);
      drag = { x: e.clientX, y: e.clientY };
    });
    c.addEventListener('wheel', (e) => { const r = this.replay; if (this.state === 'replay' && r?.style === 'free') { r.free.dist = clamp(r.free.dist * Math.exp(e.deltaY * 0.001), 4, 80); } }, { passive: true });
  }

  private applyFrame(vis: CarVisual, f: ReplayFrame, dt: number) {
    vis.root.position.copy(f.pos);
    vis.root.quaternion.copy(f.quat);
    const def = VEHICLES[0];
    vis.wheels.forEach((w, i) => {
      if (i < 2) w.pivot.rotation.y = f.steer;
      w.spin.rotation.x += (f.speed / def.wheelRadius) * dt;
    });
    updateCockpit(vis, f.steer, f.speed, f.rpm, '·');
  }

  private syncCarVisual(dt: number) {
    const car = this.car, vis = this.carVis;
    if (!car || !vis) return;
    vis.root.position.copy(car.pos);
    vis.root.quaternion.copy(car.quat);
    car.wheels.forEach((w, i) => {
      const wv = vis.wheels[i];
      wv.pivot.position.y = -0.02 - clamp(w.travel, 0.05, car.def.suspRest + 0.05);
      if (i < 2) wv.pivot.rotation.y = car.steerAngle;
      wv.spin.rotation.x = w.spin;
    });
    // a touch of visual body roll/pitch for feel
    const lat = car.controls.steer * clamp(car.speed / 40, 0, 1) * (car.grounded ? 1 : 0);
    vis.body.rotation.z += ((lat * 0.03) - vis.body.rotation.z) * Math.min(1, dt * 6);
    const pitch = (car.controls.brake - car.controls.throttle * 0.4) * (car.grounded ? 0.012 : 0);
    vis.body.rotation.x += (pitch - vis.body.rotation.x) * Math.min(1, dt * 6);
    vis.brakeLights.emissiveIntensity = car.controls.brake > 0.05 ? 3 : 0.4;
    const fwdV = car.vel.dot(new THREE.Vector3(0, 0, 1).applyQuaternion(car.quat));
    updateCockpit(vis, car.steerAngle, car.speed, car.rpm, fwdV < -0.5 ? 'R' : String(car.gear));
    if (this.inCockpit()) { vis.body.rotation.set(0, 0, 0); }
  }

  /** True when the player is looking out of the cockpit (driver's head hidden, mirror live). */
  private inCockpit() {
    return (this.state === 'race' || this.state === 'replay') && this.cam.mode === 3 && !this.replayDirectorActive();
  }

  private replayDirectorActive() {
    return this.state === 'replay' && this.replay?.style === 'free';
  }

  /** Rear-view mirror: render the scene behind the car into the mirror texture (cockpit view only). */
  private renderMirror() {
    const vis = this.carVis;
    if (!vis) return;
    const cockpit = this.inCockpit();
    vis.driverHead.visible = !cockpit;
    if (!cockpit || !vis.mirror) return;
    this.mirrorTick = (this.mirrorTick + 1) % 2;
    if (this.mirrorTick) return; // 30 Hz is plenty for a mirror
    vis.root.visible = false;
    const prev = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(vis.mirror.target);
    this.renderer.render(this.scene, vis.mirror.camera);
    this.renderer.setRenderTarget(prev);
    vis.root.visible = true;
  }
  private mirrorTick = 0;

  private updateCamera(dt: number) {
    const car = this.car, vis = this.carVis;
    if (!car || !vis) return;
    this.cam.update({
      pos: car.pos, quat: car.quat, vel: car.vel, speed: car.speed, grounded: car.grounded > 0,
      stunt: car.stuntFactor > 0.2 || car.up.y < 0.6, hood: vis.hood, cockpit: vis.cockpit,
    }, dt);
  }

  private fx(dt: number, sound: boolean) {
    const car = this.car;
    if (!car) return;
    let slip = 0;
    const theme = this.env.theme;
    car.wheels.forEach((w, i) => {
      const active = w.contact && w.slip > 2.5;
      if (active) {
        slip = Math.max(slip, w.slip);
        if (Math.random() < Math.min(1, w.slip * 0.12)) this.particles.smoke(w.point, car.vel, w.slip, w.surf === SURF_GROUND ? [0.7, 0.6, 0.45] : [0.85, 0.85, 0.85]);
      }
      const side = new THREE.Vector3(1, 0, 0).applyQuaternion(car.quat);
      this.skids.add(i, w.point, w.normal, side, active && w.surf !== SURF_STUNT);
    });
    const ev = car.events;
    if (ev.landing > 0) {
      const dustCol = theme.scenery === 'alpine' ? [0.95, 0.97, 1] : theme.scenery === 'desert' ? [0.82, 0.62, 0.42] : [0.75, 0.72, 0.66];
      this.particles.dust(car.pos.clone().addScaledVector(car.up, -0.6), ev.landing, dustCol);
      if (sound || this.state === 'menu') this.audio.thump(ev.landing);
      this.cam.addShake(ev.landing * 0.5);
    }
    if (ev.crash > 0) {
      if (ev.crash > 0.3 && this.state === 'race' && this.phase === 'racing') {
        this.tracker.hit();
        const ch = this.session?.challenge;
        if (ch?.goals.some((g) => g.kind === 'hits' && this.tracker.stats.wallHits === g.v + 1)) this.ui.flash('Challenge failed — too many impacts', 'bad');
      }
      this.particles.burst(ev.crashPos, ev.crash);
      if (this.carVis && ev.crash > 0.35 && this.state !== 'menu') dentCar(this.carVis, ev.crashPos, ev.crash);
      this.audio.crash(ev.crash);
      this.cam.addShake(ev.crash * 0.8);
    }
    this.scrapeT -= dt;
    if (ev.scrape > 0.2 && this.scrapeT <= 0) { this.audio.scrape(ev.scrape); this.scrapeT = 0.12; if (Math.random() < 0.5) this.particles.burst(ev.crashPos, 0.1); }
    if (ev.shift) this.audio.tone(70, 0.06, 'sawtooth', 0.04);
    ev.landing = 0; ev.crash = 0; ev.scrape = 0; ev.shift = 0;
    if (sound) this.audio.updateEngine(car.rpmNorm, car.controls.throttle, car.def.engineTone, slip, car.speed, car.grounded === 0);
  }
}
