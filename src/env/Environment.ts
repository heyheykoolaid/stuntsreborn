/**
 * EnvironmentSystem — sky, lighting, fog, ground, background scenery and the
 * per-theme track materials. Each theme is pure data + a scenery generator.
 */
import * as THREE from 'three';
import { EnvId } from '../track/TrackTypes';
import { TrackMaterials } from '../track/TrackBuilder';
import { S } from '../track/PieceLibrary';
import { mulberry32 } from '../core/util';
import * as T from './Textures';

export interface Theme {
  id: EnvId;
  name: string;
  blurb: string;
  skyTop: string; skyHorizon: string; skyBottom: string;
  fogNear: number; fogFar: number;
  sunColor: string; sunIntensity: number; sunDir: [number, number, number];
  hemiSky: string; hemiGround: string; hemiIntensity: number;
  ground: { kind: string; a: string; b: string; scale: number };
  road: T.RoadStyle; stunt: T.RoadStyle;
  barrier: [string, string]; slab: string; support: string;
  scenery: 'classic' | 'facility' | 'desert' | 'alpine' | 'coastal' | 'industrial' | 'neon';
  night?: boolean;
  exposure: number;
  accent: string;
}

export const THEMES: Record<EnvId, Theme> = {
  classic: {
    id: 'classic', name: 'Classic Test World', blurb: 'Bold colours and blocky hills — a love letter to 1990.',
    skyTop: '#2a6fd6', skyHorizon: '#bfe3ff', skyBottom: '#7fb85a', fogNear: 250, fogFar: 1500,
    sunColor: '#fff4dd', sunIntensity: 2.6, sunDir: [0.5, 0.8, 0.3], hemiSky: '#cfe8ff', hemiGround: '#5d8a3a', hemiIntensity: 1.1,
    ground: { kind: 'checker', a: '#5fae3c', b: '#57a236', scale: 48 },
    road: { asphalt: '#4a4d55', line: '#f4f4f4', curbA: '#e23b2e', curbB: '#f4f4f4', center: '#ffd23a' },
    stunt: { asphalt: '#3d4a66', line: '#f4f4f4', curbA: '#ffd23a', curbB: '#2f5fe0', center: '#ffd23a', stunt: true },
    barrier: ['#f2f2f2', '#e23b2e'], slab: '#c9c4b8', support: '#b9b3a6', scenery: 'classic', exposure: 1.0, accent: '#ffd23a',
  },
  facility: {
    id: 'facility', name: 'Test Facility', blurb: 'Clean concrete, hangars and floodlit stunt rigs.',
    skyTop: '#4f86c6', skyHorizon: '#dfe9f2', skyBottom: '#8c9196', fogNear: 300, fogFar: 1700,
    sunColor: '#ffffff', sunIntensity: 2.8, sunDir: [-0.4, 0.85, 0.35], hemiSky: '#e6f0ff', hemiGround: '#7a7f86', hemiIntensity: 1.0,
    ground: { kind: 'concrete', a: '#868a8f', b: '#74787d', scale: 64 },
    road: { asphalt: '#3b3e44', line: '#ffffff', curbA: '#ff7a1a', curbB: '#f2f2f2', center: '#ffffff' },
    stunt: { asphalt: '#2f3a52', line: '#ffffff', curbA: '#ff7a1a', curbB: '#22262e', center: '#ff7a1a', stunt: true },
    barrier: ['#f2f2f2', '#ff7a1a'], slab: '#bfc3c8', support: '#a9adb3', scenery: 'facility', exposure: 1.0, accent: '#ff7a1a',
  },
  desert: {
    id: 'desert', name: 'Desert Canyon', blurb: 'Red mesas, dust and enormous gaps.',
    skyTop: '#3d7bd1', skyHorizon: '#f7d7a8', skyBottom: '#c98a4e', fogNear: 300, fogFar: 1800,
    sunColor: '#ffe2b0', sunIntensity: 3.0, sunDir: [0.6, 0.65, -0.4], hemiSky: '#ffe9c7', hemiGround: '#b06a35', hemiIntensity: 0.9,
    ground: { kind: 'organic', a: '#d39a5c', b: '#b97a40', scale: 60 },
    road: { asphalt: '#5b4f47', line: '#f6efe0', curbA: '#c23b22', curbB: '#f6efe0', center: '#f2c14e' },
    stunt: { asphalt: '#4c3f3a', line: '#f6efe0', curbA: '#f2c14e', curbB: '#7a2f1c', center: '#f2c14e', stunt: true },
    barrier: ['#e8d9bd', '#9c3a1f'], slab: '#c7a27a', support: '#a87e57', scenery: 'desert', exposure: 1.0, accent: '#f2c14e',
  },
  alpine: {
    id: 'alpine', name: 'Alpine Summit', blurb: 'Snow, pines and dizzying elevated roads.',
    skyTop: '#2c5fa8', skyHorizon: '#e3eef8', skyBottom: '#f4f7fb', fogNear: 220, fogFar: 1400,
    sunColor: '#fff8ee', sunIntensity: 2.7, sunDir: [-0.3, 0.6, -0.6], hemiSky: '#ffffff', hemiGround: '#b8c8da', hemiIntensity: 1.2,
    ground: { kind: 'organic', a: '#e4ebf3', b: '#cbd7e5', scale: 60 },
    road: { asphalt: '#3e4148', line: '#ffffff', curbA: '#2a62c9', curbB: '#ffffff', center: '#ffffff' },
    stunt: { asphalt: '#36404f', line: '#ffffff', curbA: '#e23b2e', curbB: '#ffffff', center: '#7fd0ff', stunt: true },
    barrier: ['#ffffff', '#2a62c9'], slab: '#9aa3ad', support: '#7f8893', scenery: 'alpine', exposure: 0.95, accent: '#7fd0ff',
  },
  coastal: {
    id: 'coastal', name: 'Coastal Circuit', blurb: 'Sea cliffs and a sunset that never ends.',
    skyTop: '#3b4f9a', skyHorizon: '#ffb37a', skyBottom: '#3c7ea6', fogNear: 300, fogFar: 1800,
    sunColor: '#ffc38a', sunIntensity: 2.6, sunDir: [0.85, 0.3, 0.2], hemiSky: '#ffd8b8', hemiGround: '#557a4c', hemiIntensity: 1.0,
    ground: { kind: 'organic', a: '#7da35a', b: '#6a9249', scale: 50 },
    road: { asphalt: '#45464d', line: '#f7f1e6', curbA: '#1f8fb0', curbB: '#f7f1e6', center: '#f7f1e6' },
    stunt: { asphalt: '#3a4253', line: '#f7f1e6', curbA: '#ff8a3d', curbB: '#f7f1e6', center: '#ff8a3d', stunt: true },
    barrier: ['#f7f1e6', '#1f8fb0'], slab: '#d1c6b2', support: '#b8ab95', scenery: 'coastal', exposure: 1.0, accent: '#ff8a3d',
  },
  industrial: {
    id: 'industrial', name: 'Industrial Zone', blurb: 'Cranes, tanks and pipelines under a smoggy sky.',
    skyTop: '#5d6b78', skyHorizon: '#c9b9a0', skyBottom: '#5a554e', fogNear: 160, fogFar: 1100,
    sunColor: '#ffd9a8', sunIntensity: 2.3, sunDir: [-0.55, 0.55, 0.45], hemiSky: '#d7d2c8', hemiGround: '#5d5650', hemiIntensity: 1.0,
    ground: { kind: 'concrete', a: '#6e6a64', b: '#5a5650', scale: 48 },
    road: { asphalt: '#34363a', line: '#f2c230', curbA: '#f2c230', curbB: '#1d1d1f', center: '#f2c230' },
    stunt: { asphalt: '#2d3440', line: '#ffffff', curbA: '#ff6a1a', curbB: '#1d1d1f', center: '#ff6a1a', stunt: true },
    barrier: ['#f2c230', '#1d1d1f'], slab: '#8f8a82', support: '#a0522d', scenery: 'industrial', exposure: 1.0, accent: '#f2c230',
  },
  neon: {
    id: 'neon', name: 'Neon Future', blurb: 'A city of light at the edge of tomorrow.',
    skyTop: '#05030f', skyHorizon: '#3a1257', skyBottom: '#0b0618', fogNear: 200, fogFar: 1300,
    sunColor: '#b4bcff', sunIntensity: 1.4, sunDir: [0.3, 0.8, 0.4], hemiSky: '#8a70ff', hemiGround: '#2a1648', hemiIntensity: 1.4,
    ground: { kind: 'grid', a: '#0c0a1a', b: '#2b1d66', scale: 24 },
    road: { asphalt: '#15131f', line: '#22e1ff', curbA: '#ff2bd6', curbB: '#15131f', center: '#22e1ff', neon: true },
    stunt: { asphalt: '#1a1430', line: '#ff2bd6', curbA: '#22e1ff', curbB: '#1a1430', center: '#ff2bd6', stunt: true, neon: true },
    barrier: ['#141024', '#ff2bd6'], slab: '#221c38', support: '#1a1530', scenery: 'neon', night: true, exposure: 1.15, accent: '#22e1ff',
  },
};
export const THEME_LIST = Object.values(THEMES);

function std(o: THREE.MeshStandardMaterialParameters) { return new THREE.MeshStandardMaterial(o); }

const matCache = new Map<EnvId, TrackMaterials>();
export function trackMaterials(theme: Theme): TrackMaterials {
  const c = matCache.get(theme.id);
  if (c) return c;
  const roadMap = T.roadTexture(theme.road);
  const stuntMap = T.roadTexture(theme.stunt);
  const m: TrackMaterials = {
    road: std({ map: roadMap, roughness: 0.82, metalness: 0.0 }),
    roadStunt: std({ map: stuntMap, roughness: 0.6, metalness: 0.05 }),
    slab: std({ map: T.concreteTexture(theme.slab), roughness: 0.9 }),
    barrier: std({ map: T.stripeTexture(theme.barrier[0], theme.barrier[1]), roughness: 0.6 }),
    support: std({ map: T.concreteTexture(theme.support), roughness: 0.9 }),
    post: std({ color: theme.barrier[1], roughness: 0.5, metalness: 0.2 }),
    tunnel: std({ map: T.concreteTexture(theme.slab), roughness: 0.95, side: THREE.DoubleSide }),
    tunnelLight: new THREE.MeshBasicMaterial({ color: theme.night ? theme.accent : '#fff6d8' }),
    truss: std({ color: theme.barrier[1], roughness: 0.45, metalness: 0.5 }),
    leaf: std({ color: theme.scenery === 'alpine' ? '#2f5a3c' : theme.scenery === 'desert' ? '#6d8a3a' : '#3f8f3a', roughness: 0.9, flatShading: true }),
    trunk: std({ color: '#6b4a2f', roughness: 0.9 }),
    rock: std({ color: theme.scenery === 'desert' ? '#b4643a' : theme.scenery === 'alpine' ? '#8a929c' : '#8f8a80', roughness: 0.95, flatShading: true }),
    building: std({ map: T.windowTexture(theme.night ? '#1d1830' : '#c9ccd2', theme.night ? theme.accent : '#9fc6e8', theme.night ? '#120f20' : '#5d7086'), roughness: 0.6, metalness: 0.2 }),
    roof: std({ color: theme.night ? '#241e3c' : '#7b818a', roughness: 0.8 }),
    stand: std({ color: '#b9bec6', roughness: 0.8 }),
    seat: std({ color: theme.accent, roughness: 0.6 }),
    tower: std({ color: '#9aa0a8', roughness: 0.5, metalness: 0.6 }),
    lamp: new THREE.MeshBasicMaterial({ color: '#fffbe6' }),
    bannerStart: new THREE.MeshBasicMaterial({ map: T.bannerTexture('START', '#16a34a', '#ffffff') }),
    bannerFinish: new THREE.MeshBasicMaterial({ map: T.bannerTexture('FINISH', '#f4f4f4', '#111111', true) }),
    bannerCheck: new THREE.MeshBasicMaterial({ map: T.bannerTexture('CHECKPOINT', '#1d4ed8', '#ffd23a') }),
    checker: std({ map: T.checkerTexture(), roughness: 0.7 }),
    startGrid: std({ color: '#ffffff', roughness: 0.7 }),
  };
  if (theme.road.neon) {
    const r = m.road as THREE.MeshStandardMaterial;
    r.emissiveMap = T.roadEmissive(theme.road); r.emissive = new THREE.Color('#ffffff'); r.emissiveIntensity = 1.4;
    const rs = m.roadStunt as THREE.MeshStandardMaterial;
    rs.emissiveMap = T.roadEmissive(theme.stunt); rs.emissive = new THREE.Color('#ffffff'); rs.emissiveIntensity = 1.4;
    const b = m.barrier as THREE.MeshStandardMaterial; b.emissive = new THREE.Color(theme.barrier[1]); b.emissiveIntensity = 0.35;
    const bd = m.building as THREE.MeshStandardMaterial; bd.emissiveMap = T.windowEmissive(theme.accent); bd.emissive = new THREE.Color('#ffffff'); bd.emissiveIntensity = 1.2;
  }
  // road texture repeats every 10 m along; u spans the width
  matCache.set(theme.id, m);
  return m;
}

const SKY_VS = `varying vec3 vDir; void main(){ vDir = normalize((modelMatrix*vec4(position,1.0)).xyz - cameraPosition); gl_Position = projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.0); gl_Position.z = gl_Position.w; }`;
const SKY_FS = `uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom; uniform vec3 sunDir; uniform vec3 sunColor; uniform float night;
varying vec3 vDir;
float hash(vec3 p){ p = fract(p*0.3183099+.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
void main(){ vec3 d = normalize(vDir); float h = d.y;
  vec3 col = h > 0.0 ? mix(horizon, top, pow(clamp(h,0.0,1.0), 0.55)) : mix(horizon, bottom, pow(clamp(-h,0.0,1.0),0.4));
  float s = max(dot(d, normalize(sunDir)), 0.0);
  col += sunColor * (pow(s, 600.0) * 3.0 + pow(s, 12.0) * 0.25) * (1.0 - night*0.7);
  if (night > 0.5 && h > 0.05) { vec3 q = floor(d*420.0); float st = step(0.9975, hash(q)); col += vec3(st)*0.9*clamp(h*3.0,0.0,1.0); }
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

export class EnvironmentSystem {
  group = new THREE.Group();
  theme: Theme = THEMES.classic;
  sun = new THREE.DirectionalLight();
  hemi = new THREE.HemisphereLight();
  private sky: THREE.Mesh;
  private ground: THREE.Mesh;
  private scenery = new THREE.Group();
  private pmrem: THREE.PMREMGenerator | null = null;
  private envRT: THREE.WebGLRenderTarget | null = null;
  shadowSize = 90;

  constructor(private scene: THREE.Scene, private renderer: THREE.WebGLRenderer | null) {
    this.group.name = 'environment';
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(4000, 32, 16), new THREE.ShaderMaterial({
      vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false,
      uniforms: { top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, bottom: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3() }, sunColor: { value: new THREE.Color() }, night: { value: 0 } },
    }));
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -1;
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), new THREE.MeshStandardMaterial({ roughness: 0.95 }));
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.6;
    const sc = this.sun.shadow.camera;
    sc.left = -this.shadowSize; sc.right = this.shadowSize; sc.top = this.shadowSize; sc.bottom = -this.shadowSize; sc.near = 1; sc.far = 600;
    this.group.add(this.sky, this.ground, this.sun, this.sun.target, this.hemi, this.scenery);
    scene.add(this.group);
    if (renderer) this.pmrem = new THREE.PMREMGenerator(renderer);
  }

  setShadows(on: boolean, size = 2048) {
    this.sun.castShadow = on;
    if (on && this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      this.sun.shadow.map?.dispose(); (this.sun.shadow as any).map = null;
    }
  }

  apply(id: EnvId, bounds: THREE.Box3, occupied: Set<string>) {
    const th = THEMES[id] ?? THEMES.classic;
    this.theme = th;
    const u = (this.sky.material as THREE.ShaderMaterial).uniforms;
    u.top.value.set(th.skyTop); u.horizon.value.set(th.skyHorizon); u.bottom.value.set(th.skyBottom);
    u.sunDir.value.set(...th.sunDir).normalize(); u.sunColor.value.set(th.sunColor); u.night.value = th.night ? 1 : 0;
    this.scene.fog = new THREE.Fog(th.skyHorizon, th.fogNear, th.fogFar);
    this.scene.background = new THREE.Color(th.skyHorizon);
    this.sun.color.set(th.sunColor); this.sun.intensity = th.sunIntensity;
    this.hemi.color.set(th.hemiSky); this.hemi.groundColor.set(th.hemiGround); this.hemi.intensity = th.hemiIntensity;
    const gm = this.ground.material as THREE.MeshStandardMaterial;
    gm.map?.dispose();
    gm.map = T.groundTexture(th.ground.kind, th.ground.a, th.ground.b);
    gm.map.repeat.set(6000 / th.ground.scale, 6000 / th.ground.scale);
    gm.color.set('#ffffff');
    if (th.night) { gm.emissiveMap = gm.map; gm.emissive = new THREE.Color('#ffffff'); gm.emissiveIntensity = 0.5; } else { gm.emissiveMap = null; gm.emissive = new THREE.Color('#000000'); }
    gm.needsUpdate = true;
    this.buildScenery(th, bounds, occupied);
    this.buildEnvMap();
  }

  /** Reflection probe from the sky gradient (cheap, matches the theme). */
  private buildEnvMap() {
    if (!this.pmrem) return;
    const s = new THREE.Scene();
    const sky = this.sky.clone();
    sky.scale.setScalar(0.01);
    s.add(sky);
    const g = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshBasicMaterial({ color: this.theme.ground.a }));
    g.rotation.x = -Math.PI / 2; g.position.y = -2; s.add(g);
    this.envRT?.dispose();
    this.envRT = this.pmrem.fromScene(s, 0.02);
    this.scene.environment = this.envRT.texture;
    (this.scene as any).environmentIntensity = this.theme.night ? 1.1 : 0.9;
  }

  /** Keep the shadow frustum centred on whatever matters (car / editor focus). */
  follow(target: THREE.Vector3) {
    const d = new THREE.Vector3(...this.theme.sunDir).normalize();
    // snap to texel grid to avoid shimmering
    const step = (this.shadowSize * 2) / this.sun.shadow.mapSize.x;
    const tx = Math.round(target.x / step) * step, tz = Math.round(target.z / step) * step;
    this.sun.target.position.set(tx, target.y, tz);
    this.sun.position.set(tx + d.x * 250, target.y + d.y * 250, tz + d.z * 250);
  }

  // ------------------------------------------------------------ scenery
  private buildScenery(th: Theme, bounds: THREE.Box3, occupied: Set<string>) {
    this.scenery.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      for (const mat of (Array.isArray(m.material) ? m.material : [m.material]) as THREE.MeshStandardMaterial[]) {
        mat.map?.dispose(); mat.emissiveMap?.dispose(); mat.dispose();
      }
    });
    this.scenery.clear();
    const rnd = mulberry32(1234 + th.id.length * 77);
    const c = bounds.getCenter(new THREE.Vector3());
    const size = bounds.getSize(new THREE.Vector3());
    const r0 = Math.max(size.x, size.z) / 2 + 30;
    const free = (x: number, z: number, pad = 1) => {
      const cx = Math.round(x / S), cz = Math.round(z / S);
      for (let dx = -pad; dx <= pad; dx++) for (let dz = -pad; dz <= pad; dz++) if (occupied.has(`${cx + dx},${cz + dz}`)) return false;
      return true;
    };
    const scatter = (n: number, rMin: number, rMax: number, cb: (x: number, z: number, i: number) => void, pad = 1) => {
      let placed = 0;
      for (let i = 0; i < n * 4 && placed < n; i++) {
        const a = rnd() * Math.PI * 2, r = rMin + Math.sqrt(rnd()) * (rMax - rMin);
        const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
        if (!free(x, z, pad)) continue;
        cb(x, z, placed++);
      }
    };
    const inst = (geo: THREE.BufferGeometry, mat: THREE.Material, mats: THREE.Matrix4[], shadow = true) => {
      if (!mats.length) return;
      const im = new THREE.InstancedMesh(geo, mat, mats.length);
      mats.forEach((m, i) => im.setMatrixAt(i, m));
      im.castShadow = shadow; im.receiveShadow = true;
      this.scenery.add(im);
    };
    const M = (x: number, y: number, z: number, sx: number, sy: number, sz: number, ry = 0) =>
      new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(sx, sy, sz));
    const flat = (color: string, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, flatShading: true, ...extra });

    // distant ring of mountains / mesas / skyline
    const ringR = Math.max(r0 + 420, 900);
    const ring: THREE.Matrix4[] = [];
    for (let i = 0; i < 46; i++) {
      const a = (i / 46) * Math.PI * 2 + rnd() * 0.08;
      const rr = ringR + rnd() * 380;
      const hgt = 120 + rnd() * 260;
      const w = 160 + rnd() * 200;
      ring.push(M(c.x + Math.cos(a) * rr, 0, c.z + Math.sin(a) * rr, w, hgt, w * (0.6 + rnd() * 0.5), rnd() * 6));
    }

    switch (th.scenery) {
      case 'classic': {
        const hill = new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
        inst(hill, flat('#4f9e35'), ring.map((m) => m.clone().multiply(new THREE.Matrix4().makeScale(1, 0.55, 1))), false);
        const tree = new THREE.SphereGeometry(1, 7, 5);
        const trunk = new THREE.CylinderGeometry(0.25, 0.35, 1, 6); trunk.translate(0, 0.5, 0);
        const tm: THREE.Matrix4[] = [], tt: THREE.Matrix4[] = [];
        scatter(260, r0 * 0.2, r0 + 300, (x, z) => { const s = 3 + rnd() * 3; tm.push(M(x, s * 1.3, z, s, s * 1.1, s)); tt.push(M(x, 0, z, 1, s * 1.2, 1)); });
        inst(tree, flat('#3e9a3a'), tm); inst(trunk, flat('#7a5233'), tt);
        const blocks: THREE.Matrix4[] = []; const box = new THREE.BoxGeometry(1, 1, 1); box.translate(0, 0.5, 0);
        scatter(40, r0 + 40, r0 + 260, (x, z) => { const h = 8 + rnd() * 20; blocks.push(M(x, 0, z, 10 + rnd() * 14, h, 10 + rnd() * 14, rnd() * 3)); }, 2);
        const colors = ['#e23b2e', '#ffd23a', '#2f5fe0', '#f2f2f2'];
        colors.forEach((col, k) => inst(box, flat(col, { flatShading: false, roughness: 0.6 }), blocks.filter((_, i) => i % 4 === k)));
        break;
      }
      case 'facility': {
        const box = new THREE.BoxGeometry(1, 1, 1); box.translate(0, 0.5, 0);
        inst(new THREE.ConeGeometry(1, 1, 5), flat('#7d8b99'), ring.map((m) => m.clone().multiply(new THREE.Matrix4().makeScale(1.2, 0.5, 1.2)).premultiply(new THREE.Matrix4().makeTranslation(0, 0, 0))), false);
        const hangars: THREE.Matrix4[] = [];
        scatter(18, r0 + 30, r0 + 220, (x, z) => hangars.push(M(x, 0, z, 30 + rnd() * 20, 12 + rnd() * 8, 20 + rnd() * 10, Math.round(rnd() * 4) * Math.PI / 2)), 3);
        inst(box, flat('#d7dbe0', { flatShading: false }), hangars);
        const roofs = new THREE.CylinderGeometry(1, 1, 1, 12, 1, false, 0, Math.PI); roofs.rotateZ(Math.PI / 2); roofs.rotateY(Math.PI / 2);
        inst(roofs, flat('#9aa3ad'), hangars.map((m) => { const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); m.decompose(p, q, s); return new THREE.Matrix4().compose(p.setY(s.y), q, new THREE.Vector3(s.z / 2, s.z / 4, s.x / 2)); }));
        const masts: THREE.Matrix4[] = []; const mast = new THREE.CylinderGeometry(0.4, 0.6, 1, 6); mast.translate(0, 0.5, 0);
        scatter(26, r0 * 0.3, r0 + 120, (x, z) => masts.push(M(x, 0, z, 1, 22, 1)));
        inst(mast, flat('#b0b6bd'), masts);
        const pads: THREE.Matrix4[] = []; const pad = new THREE.BoxGeometry(1, 0.1, 1);
        scatter(30, r0 * 0.2, r0 + 150, (x, z) => pads.push(M(x, 0.05, z, 20 + rnd() * 30, 1, 20 + rnd() * 30)), 1);
        inst(pad, flat('#7a7f86', { flatShading: false }), pads, false);
        break;
      }
      case 'desert': {
        const mesa = new THREE.CylinderGeometry(0.8, 1, 1, 9, 3); mesa.translate(0, 0.5, 0);
        inst(mesa, flat('#b5603a'), ring);
        const mid: THREE.Matrix4[] = [];
        scatter(40, r0 + 60, r0 + 380, (x, z) => { const s = 20 + rnd() * 40; mid.push(M(x, 0, z, s, s * (1 + rnd()), s * 0.8, rnd() * 6)); }, 3);
        inst(mesa, flat('#c46e42'), mid);
        const rock = new THREE.DodecahedronGeometry(1, 0);
        const rocks: THREE.Matrix4[] = [];
        scatter(160, r0 * 0.2, r0 + 300, (x, z) => { const s = 1 + rnd() * 3; rocks.push(M(x, s * 0.4, z, s, s * 0.7, s, rnd() * 6)); });
        inst(rock, flat('#a85d36'), rocks);
        const cactus = new THREE.CylinderGeometry(0.35, 0.45, 1, 7); cactus.translate(0, 0.5, 0);
        const cs: THREE.Matrix4[] = [];
        scatter(90, r0 * 0.2, r0 + 260, (x, z) => cs.push(M(x, 0, z, 1, 3 + rnd() * 3, 1)));
        inst(cactus, flat('#4f7a3a'), cs);
        break;
      }
      case 'alpine': {
        const peak = new THREE.ConeGeometry(1, 1, 7, 1); peak.translate(0, 0.5, 0);
        inst(peak, flat('#8e9aa8'), ring.map((m) => m.clone().multiply(new THREE.Matrix4().makeScale(1, 1.4, 1))), false);
        inst(peak, flat('#ffffff'), ring.map((m) => m.clone().multiply(new THREE.Matrix4().makeScale(0.45, 0.62, 0.45)).premultiply(new THREE.Matrix4().makeTranslation(0, 0, 0)).multiply(new THREE.Matrix4().makeTranslation(0, 1.25, 0))), false);
        const pine = new THREE.ConeGeometry(1, 1, 7); pine.translate(0, 0.5, 0);
        const ps: THREE.Matrix4[] = [], snow: THREE.Matrix4[] = [];
        scatter(420, r0 * 0.15, r0 + 360, (x, z) => { const s = 2 + rnd() * 2.5, h = 8 + rnd() * 8; ps.push(M(x, 0.8, z, s, h, s)); snow.push(M(x, 0.8 + h * 0.62, z, s * 0.42, h * 0.38, s * 0.42)); });
        inst(pine, flat('#24513a'), ps); inst(pine, flat('#f2f6fa'), snow);
        break;
      }
      case 'coastal': {
        const water = new THREE.Mesh(new THREE.PlaneGeometry(8000, 8000), new THREE.MeshStandardMaterial({ color: '#2a6f95', roughness: 0.15, metalness: 0.3 }));
        water.rotation.x = -Math.PI / 2; water.position.set(c.x, -0.4, c.z);
        // land island under the track
        const island = new THREE.Mesh(new THREE.CircleGeometry(r0 + 240, 48), new THREE.MeshStandardMaterial({ color: '#d9c49a', roughness: 0.95 }));
        island.rotation.x = -Math.PI / 2; island.position.set(c.x, -0.25, c.z);
        this.scenery.add(water, island);
        this.ground.visible = false;
        const cliff = new THREE.CylinderGeometry(0.7, 1, 1, 8, 2); cliff.translate(0, 0.5, 0);
        inst(cliff, flat('#8a7a63'), ring.map((m) => m.clone().multiply(new THREE.Matrix4().makeScale(0.8, 0.5, 0.8))), false);
        const palm = new THREE.CylinderGeometry(0.2, 0.35, 1, 6); palm.translate(0, 0.5, 0);
        const fronds = new THREE.ConeGeometry(1, 0.6, 6);
        const pt: THREE.Matrix4[] = [], pf: THREE.Matrix4[] = [];
        scatter(150, r0 * 0.2, r0 + 200, (x, z) => { const h = 7 + rnd() * 5; pt.push(M(x, 0, z, 1, h, 1)); pf.push(M(x, h, z, 3, 1.5, 3, rnd() * 6)); });
        inst(palm, flat('#7a5a3a'), pt); inst(fronds, flat('#3f8a3a'), pf);
        break;
      }
      case 'industrial': {
        const box = new THREE.BoxGeometry(1, 1, 1); box.translate(0, 0.5, 0);
        const cyl = new THREE.CylinderGeometry(1, 1, 1, 18); cyl.translate(0, 0.5, 0);
        // distant smokestacks + slag heaps
        inst(new THREE.ConeGeometry(1, 1, 6), flat('#4d4842'), ring.map((m) => m.clone().multiply(new THREE.Matrix4().makeScale(1, 0.35, 1))), false);
        const stacks: THREE.Matrix4[] = [];
        for (let i = 0; i < 14; i++) { const a = rnd() * Math.PI * 2, rr = r0 + 200 + rnd() * 400; stacks.push(M(c.x + Math.cos(a) * rr, 0, c.z + Math.sin(a) * rr, 5, 70 + rnd() * 60, 5)); }
        inst(cyl, flat('#8a5a3c', { flatShading: false }), stacks, false);
        inst(cyl, flat('#d8d2c4', { flatShading: false }), stacks.map((m) => { const p = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3(); m.decompose(p, q, sc); return M(p.x, sc.y * 0.82, p.z, 5.2, 6, 5.2); }), false);
        // warehouses with sawtooth roofs
        const wh: THREE.Matrix4[] = [], teeth: THREE.Matrix4[] = [];
        const tooth = new THREE.CylinderGeometry(0.7, 0.7, 1, 3, 1); tooth.rotateZ(Math.PI / 2); tooth.translate(0, 0.35, 0);
        scatter(22, r0 + 30, r0 + 260, (x, z) => {
          const w = 26 + rnd() * 20, d = 18 + rnd() * 14, h = 9 + rnd() * 6, ry = Math.round(rnd() * 4) * Math.PI / 2;
          wh.push(M(x, 0, z, w, h, d, ry));
          const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry);
          for (let k = 0; k < 4; k++) { const off = new THREE.Vector3(0, 0, (k - 1.5) * d / 4).applyQuaternion(q); teeth.push(new THREE.Matrix4().compose(new THREE.Vector3(x + off.x, h, z + off.z), q, new THREE.Vector3(w, 4, d / 4))); }
        }, 3);
        inst(box, flat('#9a8f80', { flatShading: false }), wh);
        inst(tooth, flat('#5f6872'), teeth);
        // tanks
        const tanks: THREE.Matrix4[] = [];
        scatter(30, r0 + 20, r0 + 220, (x, z) => { const r = 5 + rnd() * 6; tanks.push(M(x, 0, z, r, 8 + rnd() * 12, r)); }, 2);
        inst(cyl, flat('#c9c3b6', { flatShading: false, metalness: 0.4, roughness: 0.5 }), tanks);
        // cranes: mast + jib + counterweight
        const masts: THREE.Matrix4[] = [], jibs: THREE.Matrix4[] = [];
        scatter(10, r0 * 0.4, r0 + 160, (x, z) => {
          const h = 35 + rnd() * 20, ry = rnd() * Math.PI * 2;
          masts.push(M(x, 0, z, 1.6, h, 1.6));
          const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry);
          const off = new THREE.Vector3(9, 0, 0).applyQuaternion(q);
          jibs.push(new THREE.Matrix4().compose(new THREE.Vector3(x + off.x, h, z + off.z), q, new THREE.Vector3(40, 1.4, 1.4)));
        }, 1);
        inst(box, flat('#f2c230'), masts); inst(box, flat('#f2c230'), jibs);
        // pipelines on trestles
        const pipes: THREE.Matrix4[] = [], legs: THREE.Matrix4[] = [];
        const pipe = new THREE.CylinderGeometry(1, 1, 1, 10); pipe.rotateZ(Math.PI / 2);
        scatter(12, r0 + 15, r0 + 200, (x, z) => {
          const len = 60 + rnd() * 60, ry = rnd() * Math.PI;
          const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry);
          pipes.push(new THREE.Matrix4().compose(new THREE.Vector3(x, 5, z), q, new THREE.Vector3(len, 0.9, 0.9)));
          for (let k = -2; k <= 2; k++) { const o = new THREE.Vector3(k * len / 5, 0, 0).applyQuaternion(q); legs.push(M(x + o.x, 0, z + o.z, 0.5, 5, 0.5)); }
        }, 2);
        inst(pipe, flat('#8c4a2f', { flatShading: false, metalness: 0.5 }), pipes); inst(box, flat('#55524d'), legs);
        break;
      }
      case 'neon': {
        const box = new THREE.BoxGeometry(1, 1, 1); box.translate(0, 0.5, 0);
        const towers: THREE.Matrix4[] = [];
        for (let i = 0; i < 120; i++) {
          const a = rnd() * Math.PI * 2, rr = r0 + 120 + rnd() * 700;
          const x = c.x + Math.cos(a) * rr, z = c.z + Math.sin(a) * rr;
          const w = 18 + rnd() * 30, h = 60 + rnd() * 260;
          towers.push(M(x, 0, z, w, h, w, rnd() * 3));
        }
        const wm = new THREE.MeshStandardMaterial({ map: T.windowTexture('#120f20', '#22e1ff', '#0a0814', 9), emissiveMap: T.windowEmissive('#22e1ff', 9), emissive: new THREE.Color('#ffffff'), emissiveIntensity: 1.3, roughness: 0.5 });
        wm.map!.repeat.set(2, 6); wm.emissiveMap!.repeat.set(2, 6);
        const wm2 = new THREE.MeshStandardMaterial({ map: T.windowTexture('#140c1c', '#ff2bd6', '#0a0814', 5), emissiveMap: T.windowEmissive('#ff2bd6', 5), emissive: new THREE.Color('#ffffff'), emissiveIntensity: 1.3, roughness: 0.5 });
        wm2.map!.repeat.set(2, 6); wm2.emissiveMap!.repeat.set(2, 6);
        inst(box, wm, towers.filter((_, i) => i % 2 === 0), false);
        inst(box, wm2, towers.filter((_, i) => i % 2 === 1), false);
        const pylons: THREE.Matrix4[] = [];
        scatter(50, r0 * 0.2, r0 + 120, (x, z) => pylons.push(M(x, 0, z, 0.6, 10 + rnd() * 14, 0.6)));
        inst(box, new THREE.MeshBasicMaterial({ color: '#22e1ff' }), pylons, false);
        break;
      }
    }
    if (th.scenery !== 'coastal') this.ground.visible = true;
  }
}
