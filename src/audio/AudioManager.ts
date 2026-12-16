/**
 * AudioManager — everything is synthesised with WebAudio (no sample files):
 * layered engine, tyre squeal, wind, impacts, UI cues and a small music sequencer.
 */
import { clamp } from '../core/util';

export class AudioManager {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private music!: GainNode;
  private noiseBuf!: AudioBuffer;
  private engine: { o1: OscillatorNode; o2: OscillatorNode; o3: OscillatorNode; filter: BiquadFilterNode; gain: GainNode; rasp: GainNode; raspF: BiquadFilterNode } | null = null;
  private squeal: { gain: GainNode; f: BiquadFilterNode } | null = null;
  private wind: { gain: GainNode; f: BiquadFilterNode } | null = null;
  private musicTimer = 0;
  private musicStep = 0;
  private musicNext = 0;
  private musicOn = false;
  private musicMood: 'menu' | 'race' = 'menu';
  vol = { master: 0.8, music: 0.4, sfx: 0.9 };

  /** Must be called from a user gesture. */
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!AC) return;
    const ctx: AudioContext = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain(); this.master.connect(ctx.destination);
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    comp.connect(this.master);
    this.sfx = ctx.createGain(); this.sfx.connect(comp);
    this.music = ctx.createGain(); this.music.connect(comp);
    const len = ctx.sampleRate * 2;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.applyVolumes();
    if (this.musicOn) this.startMusicLoop();
  }

  setVolumes(master: number, music: number, sfx: number) { this.vol = { master, music, sfx }; this.applyVolumes(); }
  private applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.vol.master, t, 0.05);
    this.music.gain.setTargetAtTime(this.vol.music * 0.5, t, 0.05);
    this.sfx.gain.setTargetAtTime(this.vol.sfx, t, 0.05);
  }

  private noise(loop = true) {
    const s = this.ctx!.createBufferSource();
    s.buffer = this.noiseBuf; s.loop = loop;
    s.playbackRate.value = 0.8 + Math.random() * 0.4;
    return s;
  }

  // ------------------------------------------------------------ engine
  startEngine() {
    if (!this.ctx || this.engine) return;
    const c = this.ctx;
    const o1 = c.createOscillator(); o1.type = 'sawtooth';
    const o2 = c.createOscillator(); o2.type = 'square';
    const o3 = c.createOscillator(); o3.type = 'sawtooth'; o3.detune.value = 9;
    const filter = c.createBiquadFilter(); filter.type = 'lowpass'; filter.Q.value = 2.5;
    const gain = c.createGain(); gain.gain.value = 0;
    const g2 = c.createGain(); g2.gain.value = 0.5;
    const g3 = c.createGain(); g3.gain.value = 0.35;
    o1.connect(filter); o2.connect(g2).connect(filter); o3.connect(g3).connect(filter);
    filter.connect(gain).connect(this.sfx);
    const n = this.noise(); const raspF = c.createBiquadFilter(); raspF.type = 'bandpass'; raspF.Q.value = 1.4;
    const rasp = c.createGain(); rasp.gain.value = 0;
    n.connect(raspF).connect(rasp).connect(this.sfx);
    o1.start(); o2.start(); o3.start(); n.start();
    this.engine = { o1, o2, o3, filter, gain, rasp, raspF };
    // squeal + wind beds
    const sn = this.noise(); const sf = c.createBiquadFilter(); sf.type = 'bandpass'; sf.frequency.value = 1150; sf.Q.value = 6;
    const sg = c.createGain(); sg.gain.value = 0; sn.connect(sf).connect(sg).connect(this.sfx); sn.start();
    this.squeal = { gain: sg, f: sf };
    const wn = this.noise(); const wf = c.createBiquadFilter(); wf.type = 'lowpass'; wf.frequency.value = 500;
    const wg = c.createGain(); wg.gain.value = 0; wn.connect(wf).connect(wg).connect(this.sfx); wn.start();
    this.wind = { gain: wg, f: wf };
  }

  stopEngine() {
    if (!this.engine || !this.ctx) return;
    const t = this.ctx.currentTime;
    const e = this.engine, s = this.squeal, w = this.wind;
    e.gain.gain.setTargetAtTime(0, t, 0.05); e.rasp.gain.setTargetAtTime(0, t, 0.05);
    s?.gain.gain.setTargetAtTime(0, t, 0.05); w?.gain.gain.setTargetAtTime(0, t, 0.05);
    setTimeout(() => { try { e.o1.stop(); e.o2.stop(); e.o3.stop(); } catch { /* */ } }, 300);
    this.engine = null; this.squeal = null; this.wind = null;
  }

  updateEngine(rpmNorm: number, throttle: number, tone: number, slip: number, speed: number, airborne: boolean, paused = false) {
    if (!this.ctx || !this.engine) return;
    const t = this.ctx.currentTime;
    const e = this.engine;
    const f = (34 + rpmNorm * 118) * tone;
    e.o1.frequency.setTargetAtTime(f, t, 0.03);
    e.o2.frequency.setTargetAtTime(f / 2, t, 0.03);
    e.o3.frequency.setTargetAtTime(f * 2, t, 0.03);
    e.filter.frequency.setTargetAtTime(280 + throttle * 1500 + rpmNorm * 1700, t, 0.04);
    const vol = paused ? 0 : 0.07 + throttle * 0.09 + rpmNorm * 0.05;
    e.gain.gain.setTargetAtTime(vol, t, 0.05);
    e.raspF.frequency.setTargetAtTime(f * 6, t, 0.05);
    e.rasp.gain.setTargetAtTime(paused ? 0 : throttle * rpmNorm * 0.06, t, 0.05);
    if (this.squeal) {
      this.squeal.gain.gain.setTargetAtTime(paused ? 0 : clamp(slip * 0.05, 0, 0.22), t, 0.06);
      this.squeal.f.frequency.setTargetAtTime(950 + clamp(slip, 0, 10) * 30, t, 0.1);
    }
    if (this.wind) {
      const w = paused ? 0 : clamp(speed / 70, 0, 1) * (airborne ? 0.35 : 0.12);
      this.wind.gain.gain.setTargetAtTime(w, t, 0.15);
      this.wind.f.frequency.setTargetAtTime(300 + speed * 18, t, 0.2);
    }
  }

  // ------------------------------------------------------------ one-shots
  private env(node: AudioNode, gain: number, attack: number, decay: number, when = 0) {
    const c = this.ctx!; const g = c.createGain();
    const t = c.currentTime + when;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    node.connect(g).connect(this.sfx);
    return t;
  }

  tone(freq: number, dur: number, type: OscillatorType = 'sine', gain = 0.2, when = 0, slideTo?: number) {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = freq;
    const t = this.env(o, gain, 0.005, dur, when);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    o.start(t); o.stop(t + dur + 0.05);
  }

  thump(strength: number) {
    if (!this.ctx) return;
    const s = clamp(strength, 0.1, 1.5);
    this.tone(95, 0.28, 'sine', 0.35 * s, 0, 38);
    const n = this.noise(false); const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700;
    n.connect(f); const t = this.env(f, 0.25 * s, 0.003, 0.22); n.start(t); n.stop(t + 0.3);
  }

  crash(strength: number) {
    if (!this.ctx) return;
    const s = clamp(strength, 0.1, 1.5);
    const n = this.noise(false); const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900 + Math.random() * 900; f.Q.value = 0.8;
    n.connect(f); const t = this.env(f, 0.45 * s, 0.002, 0.35); n.start(t); n.stop(t + 0.45);
    this.tone(160 + Math.random() * 80, 0.25, 'square', 0.08 * s, 0, 90);
  }

  scrape(amount: number) {
    if (!this.ctx || amount < 0.15) return;
    const n = this.noise(false); const f = this.ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 2200;
    n.connect(f); const t = this.env(f, 0.08 * amount, 0.01, 0.12); n.start(t); n.stop(t + 0.2);
  }

  checkpoint() { this.tone(880, 0.12, 'triangle', 0.22); this.tone(1320, 0.22, 'triangle', 0.22, 0.09); }
  countdown(go: boolean) { go ? (this.tone(880, 0.45, 'square', 0.15), this.tone(1760, 0.45, 'sine', 0.1)) : this.tone(440, 0.18, 'square', 0.13); }
  finish(pb: boolean) {
    const notes = pb ? [523, 659, 784, 1046, 1318] : [523, 659, 784, 1046];
    notes.forEach((n, i) => this.tone(n, 0.3, 'triangle', 0.2, i * 0.1));
  }
  click() { this.tone(1400, 0.04, 'square', 0.04); }
  hover() { this.tone(2000, 0.02, 'sine', 0.02); }
  place() { this.tone(300, 0.08, 'triangle', 0.15, 0, 520); }
  remove() { this.tone(400, 0.1, 'triangle', 0.12, 0, 180); }
  error() { this.tone(180, 0.18, 'sawtooth', 0.08); }
  whoosh() {
    if (!this.ctx) return;
    const n = this.noise(false); const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 600; f.Q.value = 0.7;
    n.connect(f); const t = this.env(f, 0.18, 0.08, 0.35);
    f.frequency.exponentialRampToValueAtTime(2400, t + 0.4); n.start(t); n.stop(t + 0.5);
  }

  // ------------------------------------------------------------ music
  setMusic(on: boolean, mood: 'menu' | 'race' = 'menu') {
    this.musicMood = mood;
    if (on === this.musicOn) return;
    this.musicOn = on;
    if (on) this.startMusicLoop(); else { clearInterval(this.musicTimer); this.musicTimer = 0; }
  }

  private startMusicLoop() {
    if (!this.ctx || this.musicTimer) return;
    this.musicNext = this.ctx.currentTime + 0.1;
    this.musicTimer = window.setInterval(() => this.schedule(), 60);
  }

  private schedule() {
    const c = this.ctx!;
    const bpm = this.musicMood === 'race' ? 128 : 104;
    const step = 60 / bpm / 4;
    const prog = [[57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 65], [52, 55, 59, 64]]; // Am F G Em (with 7ths)
    while (this.musicNext < c.currentTime + 0.25) {
      const i = this.musicStep;
      const bar = Math.floor(i / 16) % 4;
      const chord = prog[bar];
      const t = this.musicNext;
      const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
      const note = (m: number, dur: number, type: OscillatorType, gain: number, cutoff = 2000) => {
        const o = c.createOscillator(); o.type = type; o.frequency.value = hz(m);
        const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff;
        const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(f).connect(g).connect(this.music); o.start(t); o.stop(t + dur + 0.02);
      };
      if (i % 4 === 0 || (this.musicMood === 'race' && i % 4 === 2)) note(chord[0] - 24, step * 2.5, 'sawtooth', 0.16, 500);
      const arp = [0, 1, 2, 3, 2, 1, 3, 2];
      note(chord[arp[i % 8]] + 12, step * 1.6, 'square', 0.035, 2600);
      if (i % 16 === 0) chord.forEach((m) => note(m, step * 15, 'triangle', 0.03, 1200));
      if (this.musicMood === 'race' || i % 8 === 4) {
        if (i % 4 === 0) { const o = c.createOscillator(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.12); const g = c.createGain(); g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15); o.connect(g).connect(this.music); o.start(t); o.stop(t + 0.16); }
        if (i % 2 === 1) { const n = this.noise(false); const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000; const g = c.createGain(); g.gain.setValueAtTime(0.05, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05); n.connect(f).connect(g).connect(this.music); n.start(t); n.stop(t + 0.06); }
      }
      this.musicNext += step;
      this.musicStep++;
    }
  }
}
