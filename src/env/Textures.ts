/** Procedural canvas textures — no external assets required. */
import * as THREE from 'three';
import { mulberry32 } from '../core/util';

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')!] as const;
}

function tex(c: HTMLCanvasElement, repeat = true, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function noise(ctx: CanvasRenderingContext2D, w: number, h: number, amount: number, seed = 1, size = 1) {
  const r = mulberry32(seed);
  const img = ctx.getImageData(0, 0, w, h);
  for (let y = 0; y < h; y += size) for (let x = 0; x < w; x += size) {
    const n = (r() - 0.5) * amount;
    for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) {
      const i = ((y + dy) * w + (x + dx)) * 4;
      img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
    }
  }
  ctx.putImageData(img, 0, 0);
}

export interface RoadStyle { asphalt: string; line: string; curbA: string; curbB: string; center: string; stunt?: boolean; neon?: boolean }

/** Road: u across the road (0..1), v along (one tile = 10 m). */
export function roadTexture(s: RoadStyle) {
  const W = 256, Hh = 256;
  const [c, g] = canvas(W, Hh);
  g.fillStyle = s.asphalt; g.fillRect(0, 0, W, Hh);
  noise(g, W, Hh, s.neon ? 8 : 16, 7, 1);
  if (s.stunt) {
    // chevrons make stunt surfaces instantly readable
    g.globalAlpha = 0.22; g.fillStyle = s.center;
    for (let k = 0; k < 2; k++) {
      const y0 = k * 128;
      g.beginPath(); g.moveTo(40, y0 + 90); g.lineTo(128, y0 + 30); g.lineTo(216, y0 + 90); g.lineTo(216, y0 + 120); g.lineTo(128, y0 + 60); g.lineTo(40, y0 + 120); g.closePath(); g.fill();
    }
    g.globalAlpha = 1;
  }
  // curbs
  const cw = 14;
  for (let i = 0; i < 4; i++) {
    g.fillStyle = i % 2 ? s.curbA : s.curbB;
    g.fillRect(0, i * 64, cw, 64); g.fillRect(W - cw, i * 64, cw, 64);
  }
  // edge lines
  g.fillStyle = s.line; g.fillRect(cw + 6, 0, 5, Hh); g.fillRect(W - cw - 11, 0, 5, Hh);
  // centre dashes
  g.fillStyle = s.center; g.fillRect(W / 2 - 3, 20, 6, 90); g.fillRect(W / 2 - 3, 148, 6, 90);
  const t = tex(c);
  return t;
}

export function roadEmissive(s: RoadStyle) {
  const W = 256, Hh = 256;
  const [c, g] = canvas(W, Hh);
  g.fillStyle = '#000'; g.fillRect(0, 0, W, Hh);
  g.fillStyle = s.line; g.fillRect(20, 0, 5, Hh); g.fillRect(W - 25, 0, 5, Hh);
  g.fillStyle = s.center; g.fillRect(W / 2 - 3, 20, 6, 90); g.fillRect(W / 2 - 3, 148, 6, 90);
  for (let i = 0; i < 4; i += 2) { g.fillStyle = s.curbA; g.fillRect(0, i * 64, 14, 64); g.fillRect(W - 14, i * 64, 14, 64); }
  return tex(c);
}

export function stripeTexture(a: string, b: string, diag = true) {
  const [c, g] = canvas(64, 64);
  g.fillStyle = a; g.fillRect(0, 0, 64, 64);
  g.fillStyle = b;
  if (diag) {
    for (let i = -64; i < 128; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 16, 0); g.lineTo(i + 16 - 64, 64); g.lineTo(i - 64, 64); g.closePath(); g.fill(); }
  } else { g.fillRect(0, 0, 32, 64); }
  noise(g, 64, 64, 14, 3);
  return tex(c);
}

export function concreteTexture(base: string) {
  const [c, g] = canvas(128, 128);
  g.fillStyle = base; g.fillRect(0, 0, 128, 128);
  noise(g, 128, 128, 30, 11, 2);
  g.strokeStyle = 'rgba(0,0,0,0.15)'; g.lineWidth = 2; g.strokeRect(1, 1, 126, 126);
  return tex(c);
}

export function groundTexture(kind: string, a: string, b: string) {
  const N = 512;
  const [c, g] = canvas(N, N);
  g.fillStyle = a; g.fillRect(0, 0, N, N);
  const r = mulberry32(42);
  if (kind === 'grid') {
    g.strokeStyle = b; g.lineWidth = 3;
    for (let i = 0; i <= N; i += 64) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, N); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(N, i); g.stroke(); }
  } else if (kind === 'checker') {
    g.fillStyle = b;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if ((x + y) % 2) g.fillRect(x * 64, y * 64, 64, 64);
    noise(g, N, N, 10, 5, 4);
  } else if (kind === 'concrete') {
    noise(g, N, N, 22, 9, 2);
    g.strokeStyle = b; g.lineWidth = 2;
    for (let i = 0; i <= N; i += 128) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, N); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(N, i); g.stroke(); }
  } else {
    // organic blotches (grass/sand/snow)
    for (let i = 0; i < 900; i++) {
      g.fillStyle = b; g.globalAlpha = 0.05 + r() * 0.12;
      const x = r() * N, y = r() * N, rad = 6 + r() * 40;
      g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
      // wrap
      g.beginPath(); g.arc(x - N, y, rad, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(x, y - N, rad, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
    noise(g, N, N, 18, 21, 2);
  }
  return tex(c);
}

export function bannerTexture(text: string, bg: string, fg: string, checker = false) {
  const [c, g] = canvas(1024, 160);
  g.fillStyle = bg; g.fillRect(0, 0, 1024, 160);
  if (checker) {
    for (let y = 0; y < 2; y++) for (let x = 0; x < 64; x++) { g.fillStyle = (x + y) % 2 ? '#111' : '#f4f4f4'; g.fillRect(x * 16, y * 16, 16, 16); g.fillRect(x * 16, 128 + y * 16, 16, 16); }
  } else {
    g.fillStyle = fg; g.fillRect(0, 0, 1024, 10); g.fillRect(0, 150, 1024, 10);
  }
  g.fillStyle = fg;
  g.font = 'italic 900 92px "Arial Black", "Helvetica Neue", Arial, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 512, 84);
  return tex(c, false);
}

export function checkerTexture() {
  const [c, g] = canvas(64, 64);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.fillStyle = (x + y) % 2 ? '#111' : '#f2f2f2'; g.fillRect(x * 16, y * 16, 16, 16); }
  const t = tex(c);
  t.magFilter = THREE.NearestFilter;
  return t;
}

export function windowTexture(wall: string, lit: string, dark: string, seed = 3) {
  const [c, g] = canvas(128, 256);
  g.fillStyle = wall; g.fillRect(0, 0, 128, 256);
  const r = mulberry32(seed);
  for (let y = 8; y < 256; y += 20) for (let x = 8; x < 128; x += 20) {
    g.fillStyle = r() < 0.45 ? lit : dark;
    g.fillRect(x, y, 12, 12);
  }
  return tex(c);
}

export function windowEmissive(lit: string, seed = 3) {
  const [c, g] = canvas(128, 256);
  g.fillStyle = '#000'; g.fillRect(0, 0, 128, 256);
  const r = mulberry32(seed);
  for (let y = 8; y < 256; y += 20) for (let x = 8; x < 128; x += 20) {
    if (r() < 0.45) { g.fillStyle = lit; g.fillRect(x, y, 12, 12); }
  }
  return tex(c);
}
