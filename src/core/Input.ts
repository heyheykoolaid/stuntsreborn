/** InputManager — keyboard + standard-mapping gamepad, unified into actions. */
import { Controls } from '../vehicle/VehiclePhysics';
import { clamp } from './util';

export type Action = 'camera' | 'recover' | 'restart' | 'pause' | 'replayToggle' | 'ghostToggle' | 'confirm' | 'back';

export class Input {
  keys = new Set<string>();
  private pressedQ: Action[] = [];
  private padPrev: boolean[] = [];
  private steerSmooth = 0;
  gamepadConnected = false;
  enabled = true;

  constructor() {
    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'TEXTAREA') return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      if (!e.repeat) {
        const a = this.keyAction(e);
        if (a) this.pressedQ.push(a);
      }
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    window.addEventListener('gamepadconnected', () => (this.gamepadConnected = true));
  }

  private keyAction(e: KeyboardEvent): Action | null {
    switch (e.code) {
      case 'KeyC': return 'camera';
      case 'KeyR': return e.shiftKey ? 'restart' : 'recover';
      case 'Enter': return 'confirm';
      case 'Backspace': return 'restart';
      case 'Escape': case 'KeyP': return 'pause';
      case 'KeyG': return 'ghostToggle';
      default: return null;
    }
  }

  /** Drain one-shot actions (keyboard + gamepad buttons). */
  actions(): Action[] {
    this.pollPadButtons();
    const q = this.pressedQ;
    this.pressedQ = [];
    return q;
  }

  private pad(): Gamepad | null {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) if (p && p.connected) return p;
    return null;
  }

  private pollPadButtons() {
    const p = this.pad();
    if (!p) return;
    this.gamepadConnected = true;
    const map: [number, Action][] = [[3, 'camera'], [1, 'recover'], [8, 'restart'], [9, 'pause'], [0, 'confirm']];
    for (const [i, a] of map) {
      const down = !!p.buttons[i]?.pressed;
      if (down && !this.padPrev[i]) this.pressedQ.push(a);
      this.padPrev[i] = down;
    }
  }

  private navHeld: string | null = null;
  private navT = 0;
  private menuPrev: boolean[] = [];
  /** Gamepad menu navigation: d-pad / left stick with key-repeat, A = select, B = back. */
  menuNav(dt: number): { dir: 'up' | 'down' | 'left' | 'right' | null; select: boolean; back: boolean } {
    const out = { dir: null as any, select: false, back: false };
    const p = this.pad();
    if (!p) return out;
    const ax = p.axes[0] ?? 0, ay = p.axes[1] ?? 0;
    const b = (i: number) => !!p.buttons[i]?.pressed;
    const dir = b(12) || ay < -0.6 ? 'up' : b(13) || ay > 0.6 ? 'down' : b(14) || ax < -0.6 ? 'left' : b(15) || ax > 0.6 ? 'right' : null;
    if (dir !== this.navHeld) { this.navHeld = dir; this.navT = 0.38; out.dir = dir; }
    else if (dir) { this.navT -= dt; if (this.navT <= 0) { this.navT = 0.12; out.dir = dir; } }
    for (const [i, k] of [[0, 'select'], [1, 'back']] as const) {
      const d = b(i);
      if (d && !this.menuPrev[i]) (out as any)[k] = true;
      this.menuPrev[i] = d;
    }
    return out;
  }

  driving(out: Controls, dt: number): Controls {
    if (!this.enabled) { out.throttle = out.brake = out.steer = 0; out.handbrake = false; return out; }
    const k = this.keys;
    let thr = k.has('KeyW') || k.has('ArrowUp') ? 1 : 0;
    let brk = k.has('KeyS') || k.has('ArrowDown') ? 1 : 0;
    let st = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    let hb = k.has('Space');
    // keyboard steering is ramped for analog-like feel
    const target = st;
    const rate = target === 0 ? 9 : Math.sign(target) !== Math.sign(this.steerSmooth) ? 13 : 7.5;
    this.steerSmooth += clamp(target - this.steerSmooth, -rate * dt, rate * dt);
    st = this.steerSmooth;
    const p = this.pad();
    if (p) {
      const ax = p.axes[0] ?? 0;
      const dz = Math.abs(ax) < 0.12 ? 0 : (ax - Math.sign(ax) * 0.12) / 0.88;
      if (Math.abs(dz) > Math.abs(st)) st = Math.sign(dz) * Math.pow(Math.abs(dz), 1.4);
      thr = Math.max(thr, p.buttons[7]?.value ?? 0);
      brk = Math.max(brk, p.buttons[6]?.value ?? 0);
      hb = hb || !!p.buttons[2]?.pressed || !!p.buttons[5]?.pressed;
    }
    out.throttle = thr; out.brake = brk; out.steer = clamp(st, -1, 1); out.handbrake = hb;
    return out;
  }
}
