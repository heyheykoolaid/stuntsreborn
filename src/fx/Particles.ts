/** Lightweight CPU particle system: tyre smoke, landing dust, crash sparks. */
import * as THREE from 'three';

const MAX = 1500;

const VS = `attribute float size; attribute vec4 pcolor; varying vec4 vColor;
void main(){ vColor = pcolor; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = size * (300.0 / -mv.z); gl_Position = projectionMatrix * mv; }`;
const FS = `varying vec4 vColor; void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c); if (d > 0.5) discard; float a = smoothstep(0.5, 0.1, d); gl_FragColor = vec4(vColor.rgb, vColor.a * a); }`;

interface P { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; size: number; grow: number; r: number; g: number; b: number; a: number; drag: number; grav: number; additive: boolean }

export class Particles {
  points: THREE.Points;
  sparks: THREE.Points;
  private ps: P[] = [];
  private geo: THREE.BufferGeometry;
  private sgeo: THREE.BufferGeometry;

  constructor(scene: THREE.Scene) {
    const mk = (blend: THREE.Blending) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX * 3), 3));
      g.setAttribute('size', new THREE.BufferAttribute(new Float32Array(MAX), 1));
      g.setAttribute('pcolor', new THREE.BufferAttribute(new Float32Array(MAX * 4), 4));
      g.setDrawRange(0, 0);
      const m = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, blending: blend });
      const p = new THREE.Points(g, m);
      p.frustumCulled = false;
      scene.add(p);
      return [p, g] as const;
    };
    [this.points, this.geo] = mk(THREE.NormalBlending);
    [this.sparks, this.sgeo] = mk(THREE.AdditiveBlending);
  }

  emit(o: Partial<P> & { x: number; y: number; z: number }) {
    if (this.ps.length >= MAX * 2 - 10) return;
    this.ps.push({ vx: 0, vy: 0, vz: 0, life: 0, max: 1, size: 1, grow: 1, r: 1, g: 1, b: 1, a: 0.5, drag: 1, grav: 0, additive: false, ...o });
  }

  smoke(pos: THREE.Vector3, vel: THREE.Vector3, amount: number, color = [0.85, 0.85, 0.85]) {
    this.emit({ x: pos.x, y: pos.y, z: pos.z, vx: vel.x * 0.2 + (Math.random() - 0.5), vy: 0.6 + Math.random(), vz: vel.z * 0.2 + (Math.random() - 0.5), max: 1.2 + Math.random() * 0.8, size: 0.8, grow: 3.5, r: color[0], g: color[1], b: color[2], a: Math.min(0.5, 0.15 + amount * 0.1), drag: 1.5 });
  }

  dust(pos: THREE.Vector3, strength: number, color = [0.75, 0.68, 0.55]) {
    const n = Math.floor(10 + strength * 25);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = 2 + Math.random() * 5 * strength;
      this.emit({ x: pos.x, y: pos.y + 0.2, z: pos.z, vx: Math.cos(a) * s, vy: 0.5 + Math.random() * 2, vz: Math.sin(a) * s, max: 0.8 + Math.random() * 0.8, size: 1.0, grow: 3, r: color[0], g: color[1], b: color[2], a: 0.4, drag: 2.5 });
    }
  }

  burst(pos: THREE.Vector3, strength: number) {
    const n = Math.floor(14 + strength * 30);
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8 + 0.2, Math.random() - 0.5).normalize().multiplyScalar(4 + Math.random() * 10 * strength);
      this.emit({ x: pos.x, y: pos.y, z: pos.z, vx: v.x, vy: v.y, vz: v.z, max: 0.3 + Math.random() * 0.5, size: 0.22, grow: 0, r: 1, g: 0.75 + Math.random() * 0.2, b: 0.3, a: 1, drag: 0.6, grav: 14, additive: true });
    }
  }

  update(dt: number) {
    const ps = this.ps;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.life += dt;
      if (p.life >= p.max) { ps[i] = ps[ps.length - 1]; ps.pop(); continue; }
      const d = Math.exp(-p.drag * dt);
      p.vx *= d; p.vz *= d; p.vy = p.vy * d - p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < 0.05 && p.grav > 0) { p.y = 0.05; p.vy *= -0.3; }
    }
    this.write(this.geo, ps.filter((p) => !p.additive));
    this.write(this.sgeo, ps.filter((p) => p.additive));
  }

  private write(g: THREE.BufferGeometry, list: P[]) {
    const pos = g.getAttribute('position') as THREE.BufferAttribute, size = g.getAttribute('size') as THREE.BufferAttribute, col = g.getAttribute('pcolor') as THREE.BufferAttribute;
    const n = Math.min(MAX, list.length);
    for (let i = 0; i < n; i++) {
      const p = list[i];
      const k = p.life / p.max;
      pos.setXYZ(i, p.x, p.y, p.z);
      size.setX(i, p.size * (1 + p.grow * k));
      col.setXYZW(i, p.r, p.g, p.b, p.a * (1 - k));
    }
    pos.needsUpdate = size.needsUpdate = col.needsUpdate = true;
    g.setDrawRange(0, n);
  }

  clear() { this.ps.length = 0; this.update(0); }
}

/** Skid marks: a ring buffer of thin dark quads that fade out over ~14 s. */
const SKID_VS = `attribute float born; uniform float uTime; varying float vA;
void main(){ vA = born < 0.0 ? 0.0 : 0.38 * clamp(1.0 - (uTime - born) / 14.0, 0.0, 1.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const SKID_FS = `varying float vA; void main(){ if (vA <= 0.003) discard; gl_FragColor = vec4(0.02, 0.02, 0.02, vA); }`;

export class SkidMarks {
  mesh: THREE.Mesh;
  private max = 2400;
  private head = 0;
  private last: (THREE.Vector3 | null)[] = [null, null, null, null];
  private pos: Float32Array;
  private born: Float32Array;
  private mat: THREE.ShaderMaterial;
  time = 0;
  constructor(scene: THREE.Scene) {
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(this.max * 6 * 3);
    this.born = new Float32Array(this.max * 6).fill(-1);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('born', new THREE.BufferAttribute(this.born, 1));
    this.mat = new THREE.ShaderMaterial({ vertexShader: SKID_VS, fragmentShader: SKID_FS, uniforms: { uTime: { value: 0 } }, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }
  update(dt: number) { this.time += dt; this.mat.uniforms.uTime.value = this.time; }
  add(wheel: number, p: THREE.Vector3, n: THREE.Vector3, side: THREE.Vector3, active: boolean) {
    const prev = this.last[wheel];
    if (!active) { this.last[wheel] = null; return; }
    const q = p.clone().addScaledVector(n, 0.03);
    if (prev && prev.distanceTo(q) > 0.25 && prev.distanceTo(q) < 3) {
      const w = 0.14;
      const a = prev.clone().addScaledVector(side, -w), b = prev.clone().addScaledVector(side, w);
      const c = q.clone().addScaledVector(side, w), d = q.clone().addScaledVector(side, -w);
      const o = this.head * 18;
      [a, b, c, a, c, d].forEach((v, i) => { this.pos[o + i * 3] = v.x; this.pos[o + i * 3 + 1] = v.y; this.pos[o + i * 3 + 2] = v.z; this.born[this.head * 6 + i] = this.time; });
      this.head = (this.head + 1) % this.max;
      const g = this.mesh.geometry;
      (g.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      (g.getAttribute('born') as THREE.BufferAttribute).needsUpdate = true;
      this.last[wheel] = q;
    } else if (!prev || prev.distanceTo(q) >= 3) this.last[wheel] = q;
  }
  clear() {
    this.pos.fill(0); this.born.fill(-1); this.last = [null, null, null, null];
    const g = this.mesh.geometry;
    (g.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (g.getAttribute('born') as THREE.BufferAttribute).needsUpdate = true;
  }
}
