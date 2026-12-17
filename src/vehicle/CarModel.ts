/**
 * Procedural vehicle models (v3, crisp low-poly).
 *
 * Every car is a hand-authored list of cross-section "stations" from nose to
 * tail. Each station is a 9-point half-section (under-tray, rocker, flank,
 * shoulder crease, sill, window line, roof edge, roof centre) that is mirrored
 * and lofted into a closed, flat-shaded hull with sharp creases. Faces are
 * coloured by role: paint, glass (side windows, windscreen, rear screen) or
 * black trim (rockers, under-tray, wheel wells). Wheel arches are cut by
 * inserting stations around each axle and lifting their lower edge along the
 * arch. All faces are single-sided, so from the cockpit the hull and glass
 * vanish and only the modelled interior (dash, gauges, wheel, seats, door
 * cards, headliner, mirror) is seen.
 */
import * as THREE from 'three';
import { BodyStyle, VehicleDef, WHEEL_STYLES } from './VehicleDefs';
import { mergeStatic } from '../track/TrackBuilder';
import { clamp } from '../core/util';

// ------------------------------------------------------------------ stations
/** [u (0 nose → 1 tail), half-width fraction, bottom h, shoulder h, top h, glasshouse?, glass-base width frac, roof width frac]
 *  Heights are metres above the ground. */
type Station = [number, number, number, number, number, number?, number?, number?];
interface Spec {
  st: Station[];
  seats: 1 | 2;
  canopy?: boolean;   // all-glass bubble (prototype)
  bPillar?: number;   // fraction along the glasshouse for the B pillar
  lamps: 'wide' | 'twin' | 'round' | 'slim';
}
const SPECS: Record<BodyStyle, Spec> = {
  coupe: { seats: 2, bPillar: 0.68, lamps: 'wide', st: [
    [0, 0.84, 0.2, 0.46, 0.48], [0.06, 0.96, 0.18, 0.58, 0.6], [0.3, 1, 0.18, 0.72, 0.74],
    [0.45, 1, 0.18, 0.74, 1.22, 1, 0.87, 0.64], [0.65, 1, 0.18, 0.75, 1.23, 1, 0.87, 0.64],
    [0.87, 0.97, 0.19, 0.78, 0.8], [1, 0.9, 0.25, 0.72, 0.74]] },
  muscle: { seats: 2, bPillar: 0.72, lamps: 'round', st: [
    [0, 0.97, 0.22, 0.64, 0.66], [0.035, 1, 0.2, 0.7, 0.72], [0.36, 1, 0.2, 0.75, 0.77],
    [0.48, 1, 0.2, 0.76, 1.28, 1, 0.88, 0.7], [0.66, 1, 0.2, 0.77, 1.29, 1, 0.88, 0.7],
    [0.77, 1, 0.2, 0.79, 0.81], [0.975, 1, 0.22, 0.79, 0.81], [1, 0.97, 0.26, 0.75, 0.77]] },
  hatch: { seats: 2, bPillar: 0.42, lamps: 'wide', st: [
    [0, 0.86, 0.22, 0.5, 0.52], [0.05, 0.96, 0.2, 0.63, 0.65], [0.26, 1, 0.2, 0.79, 0.81],
    [0.42, 1, 0.2, 0.82, 1.38, 1, 0.9, 0.74], [0.91, 1, 0.21, 0.84, 1.37, 1, 0.9, 0.74],
    [1, 0.95, 0.27, 0.86, 0.9]] },
  sedan: { seats: 2, bPillar: 0.45, lamps: 'wide', st: [
    [0, 0.9, 0.22, 0.6, 0.62], [0.04, 0.98, 0.2, 0.7, 0.72], [0.3, 1, 0.2, 0.79, 0.81],
    [0.44, 1, 0.2, 0.8, 1.4, 1, 0.88, 0.7], [0.68, 1, 0.2, 0.81, 1.41, 1, 0.88, 0.7],
    [0.8, 1, 0.2, 0.84, 0.86], [0.98, 1, 0.22, 0.84, 0.86], [1, 0.97, 0.26, 0.8, 0.82]] },
  super: { seats: 2, lamps: 'slim', st: [
    [0, 0.8, 0.16, 0.33, 0.35], [0.1, 0.95, 0.16, 0.5, 0.52], [0.36, 1, 0.16, 0.66, 0.68],
    [0.5, 1, 0.16, 0.7, 1.12, 1, 0.8, 0.54], [0.64, 1, 0.17, 0.72, 1.14, 1, 0.8, 0.54],
    [0.88, 1, 0.2, 0.82, 0.86], [1, 0.97, 0.26, 0.82, 0.84]] },
  proto: { seats: 1, canopy: true, lamps: 'slim', st: [
    [0, 0.74, 0.1, 0.22, 0.24], [0.12, 0.92, 0.12, 0.4, 0.42], [0.32, 1, 0.14, 0.58, 0.6],
    [0.42, 1, 0.14, 0.62, 0.98, 1, 0.5, 0.32], [0.6, 1, 0.15, 0.64, 0.99, 1, 0.5, 0.32],
    [0.72, 1, 0.18, 0.7, 0.74], [0.95, 1, 0.22, 0.72, 0.74], [1, 0.98, 0.26, 0.7, 0.72]] },
  future: { seats: 2, lamps: 'slim', st: [
    [0, 0.7, 0.16, 0.3, 0.32], [0.1, 0.9, 0.16, 0.48, 0.5], [0.34, 1, 0.16, 0.64, 0.66],
    [0.46, 1, 0.16, 0.68, 1.08, 1, 0.76, 0.5], [0.6, 1, 0.16, 0.7, 1.08, 1, 0.76, 0.5],
    [0.86, 0.96, 0.2, 0.74, 0.76], [1, 0.85, 0.3, 0.7, 0.72]] },
};

// ------------------------------------------------------------------ public types
export interface CarVisual {
  root: THREE.Group;
  body: THREE.Group;
  wheels: { pivot: THREE.Group; spin: THREE.Group; baseY: number }[];
  paint: THREE.MeshPhysicalMaterial;
  rims: THREE.MeshStandardMaterial;
  brakeLights: THREE.MeshStandardMaterial;
  cockpit: THREE.Vector3;
  hood: THREE.Vector3;
  headlights: THREE.Group;
  headMat: THREE.MeshStandardMaterial;
  steering: THREE.Object3D;
  speedNeedle: THREE.Object3D;
  rpmNeedle: THREE.Object3D;
  gearDisplay: { set(g: string): void };
  driverHead: THREE.Object3D;
  mirror: { camera: THREE.PerspectiveCamera; target: THREE.WebGLRenderTarget } | null;
  maxGaugeSpeed: number;
  rpmMax: number;
}

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const DIAL_A0 = Math.PI * 0.75, DIAL_SWEEP = Math.PI * 1.5;

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// ------------------------------------------------------------------ hull
interface Ring { z: number; gh: boolean; pts: [number, number][] } // half-section, 9 points, car-space (x ≥ 0, y)
type Role = 'paint' | 'glass' | 'trim';

function sectionOf(s: Station, hw: number, y0: number, L: number, F: number): Ring {
  const [u, wf, bot, belt, top, gh, gb, rf] = s;
  const w = wf * hw;
  const Y = (h: number) => y0 + h;
  const pts: [number, number][] = [[0, Y(bot)], [w - 0.1, Y(bot)], [w, Y(bot + 0.12)], [w, Y(belt - 0.07)], [w - 0.045, Y(belt)]];
  if (gh) {
    pts.push([gb! * hw, Y(belt + 0.03)], [(rf! + 0.05) * hw, Y(top - 0.06)], [rf! * hw, Y(top)], [0, Y(top)]);
  } else {
    const c = Math.min(0.025, (top - belt) * 0.5);
    pts.push([w - 0.13, Y(top)], [w * 0.62, Y(top + c)], [w * 0.58, Y(top + c)], [0, Y(top + c)]);
  }
  return { z: F - u * L, gh: !!gh, pts };
}

function lerpRing(a: Ring, b: Ring, z: number): Ring {
  const t = (z - a.z) / (b.z - a.z);
  return { z, gh: a.gh && b.gh, pts: a.pts.map((p, i) => [p[0] + (b.pts[i][0] - p[0]) * t, p[1] + (b.pts[i][1] - p[1]) * t] as [number, number]) };
}

/** Insert stations around each wheel and lift their lower edge along a polygonal arch. */
function cutArches(base: Ring[], wheels: { z: number; yc: number; R: number }[]) {
  const sampled = (z: number): Ring => {
    for (let i = 0; i < base.length - 1; i++) if (base[i].z >= z && base[i + 1].z <= z) return lerpRing(base[i], base[i + 1], z);
    return lerpRing(base[0], base[1], z);
  };
  const extra: Ring[] = [];
  for (const wh of wheels) {
    for (const o of [-1.02, -1, -0.82, -0.5, 0, 0.5, 0.82, 1, 1.02]) {
      const z = wh.z + o * wh.R;
      if (z >= base[0].z || z <= base[base.length - 1].z) continue;
      const r = sampled(z);
      if (Math.abs(o) <= 1) {
        const lift = wh.yc + Math.sqrt(Math.max(0, wh.R * wh.R - (o * wh.R) ** 2));
        for (const k of [0, 1, 2]) r.pts[k][1] = Math.max(r.pts[k][1], lift);
        if (r.pts[2][1] > r.pts[3][1] - 0.04) r.pts[2][1] = r.pts[3][1] - 0.04;
        if (r.pts[1][1] > r.pts[2][1]) r.pts[1][1] = r.pts[2][1];
        if (r.pts[0][1] > r.pts[1][1]) r.pts[0][1] = r.pts[1][1];
      }
      extra.push(r);
    }
  }
  return [...base, ...extra].sort((a, b) => b.z - a.z);
}

function roleOf(seg: number, a: Ring, b: Ring, canopy: boolean): Role {
  if (seg <= 1) return 'trim';
  const both = a.gh && b.gh, one = a.gh !== b.gh;
  if (canopy && (both || one) && seg >= 5) return 'glass';
  if (seg === 5) return both ? 'glass' : 'paint';
  if (seg === 7) return one ? 'glass' : 'paint';
  return 'paint';
}

function buildHull(rings: Ring[], canopy: boolean) {
  const buf: Record<Role, number[]> = { paint: [], glass: [], trim: [] };
  const tri = (r: Role, a: number[], b: number[], c: number[]) => buf[r].push(...a, ...b, ...c);
  for (let i = 0; i < rings.length - 1; i++) {
    const A = rings[i], B = rings[i + 1]; // A is ahead (larger z)
    for (let s = 0; s < 8; s++) {
      const role = roleOf(s, A, B, canopy);
      for (const side of [1, -1]) {
        const a0 = [side * A.pts[s][0], A.pts[s][1], A.z], a1 = [side * A.pts[s + 1][0], A.pts[s + 1][1], A.z];
        const b0 = [side * B.pts[s][0], B.pts[s][1], B.z], b1 = [side * B.pts[s + 1][0], B.pts[s + 1][1], B.z];
        // outward winding: on the +x side, going up the section and backwards along z
        if (side > 0) { tri(role, a0, b0, b1); tri(role, a0, b1, a1); }
        else { tri(role, a0, b1, b0); tri(role, a0, a1, b1); }
      }
    }
  }
  // end caps (fan around the section centroid)
  const cap = (R: Ring, front: boolean) => {
    const ring: number[][] = [];
    for (const p of R.pts) ring.push([p[0], p[1], R.z]);
    for (let k = R.pts.length - 2; k >= 1; k--) ring.push([-R.pts[k][0], R.pts[k][1], R.z]);
    const c = ring.reduce((m, p) => [m[0] + p[0] / ring.length, m[1] + p[1] / ring.length, R.z], [0, 0, 0]);
    for (let k = 0; k < ring.length; k++) {
      const p = ring[k], q = ring[(k + 1) % ring.length];
      if (front) tri('paint', c, q, p); else tri('paint', c, p, q);
    }
  };
  cap(rings[0], true);
  cap(rings[rings.length - 1], false);
  const geo = (arr: number[]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((arr.length / 3) * 2).fill(0), 2));
    g.computeVertexNormals(); // non-indexed → flat facets
    return g;
  };
  return { paint: geo(buf.paint), glass: geo(buf.glass), trim: geo(buf.trim) };
}

/** Interpolated section point at z (for placing details on the surface). */
function ringAt(rings: Ring[], z: number): Ring {
  if (z >= rings[0].z) return rings[0];
  for (let i = 0; i < rings.length - 1; i++) if (rings[i].z >= z && rings[i + 1].z <= z) return lerpRing(rings[i], rings[i + 1], z);
  return rings[rings.length - 1];
}

// ------------------------------------------------------------------ wheels
function tyreGeometry(r: number, w: number) {
  const pts: THREE.Vector2[] = [];
  const rim = r * 0.66, hw = w / 2, k = 0.05;
  pts.push(new THREE.Vector2(rim, -hw * 0.86));
  pts.push(new THREE.Vector2(r - k, -hw));
  pts.push(new THREE.Vector2(r, -hw + k));
  pts.push(new THREE.Vector2(r, hw - k));
  pts.push(new THREE.Vector2(r - k, hw));
  pts.push(new THREE.Vector2(rim, hw * 0.86));
  const g = new THREE.LatheGeometry(pts, 20).toNonIndexed();
  g.rotateZ(Math.PI / 2);
  g.computeVertexNormals();
  return g;
}

function rimGeometry(r: number, w: number, dish: boolean) {
  const rr = r * 0.66, hw = w / 2;
  const pts = [
    new THREE.Vector2(0.02, -hw * 0.9), new THREE.Vector2(rr * 0.98, -hw * 0.88), new THREE.Vector2(rr * 1.02, hw * 0.9),
    new THREE.Vector2(rr * 0.9, hw * 0.8), new THREE.Vector2(rr * 0.3, hw * (dish ? 0.62 : 0.3)), new THREE.Vector2(0.02, hw * (dish ? 0.62 : 0.3)),
  ];
  const g = new THREE.LatheGeometry(pts, 20).toNonIndexed();
  g.rotateZ(-Math.PI / 2);
  g.computeVertexNormals();
  return g;
}

// ------------------------------------------------------------------ build
export function buildCar(def: VehicleDef, paintColor?: string, wheelStyle = 'spoke'): CarVisual {
  const spec = SPECS[def.style];
  const root = new THREE.Group();
  const body = new THREE.Group();
  const dynamic = new THREE.Group();
  root.add(body);
  body.add(dynamic);
  const L = def.length, W = def.width, hw = W / 2;
  const F = L / 2, R = -L / 2;
  const r = def.wheelRadius;
  const yw = -0.02 - def.suspRest * 0.8;    // wheel-centre height (car space) at rest
  const y0 = yw - r;                          // ground (car space) at rest
  const fz = def.wheelbase / 2;

  // ---- materials
  const paint = new THREE.MeshPhysicalMaterial({ color: paintColor ?? def.defaultPaint, metalness: 0.35, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.08, flatShading: true });
  const trim = new THREE.MeshStandardMaterial({ color: '#16181c', roughness: 0.7, metalness: 0.15, flatShading: true });
  const satin = new THREE.MeshStandardMaterial({ color: '#2c2f35', roughness: 0.45, metalness: 0.6, flatShading: true });
  const chrome = new THREE.MeshStandardMaterial({ color: '#dfe3ea', roughness: 0.15, metalness: 1, flatShading: true });
  const glass = new THREE.MeshStandardMaterial({ color: '#2a3e52', roughness: 0.06, metalness: 0.7, transparent: true, opacity: 0.78, envMapIntensity: 2.2, flatShading: true, depthWrite: false });
  const head = new THREE.MeshStandardMaterial({ color: '#fbf8ee', emissive: '#fff4d2', emissiveIntensity: 1.1, roughness: 0.15 });
  const headHousing = new THREE.MeshStandardMaterial({ color: '#0e1014', roughness: 0.3, metalness: 0.5 });
  const brake = new THREE.MeshStandardMaterial({ color: '#7a0d0d', emissive: '#ff1a1a', emissiveIntensity: 0.4, roughness: 0.25 });
  const amber = new THREE.MeshStandardMaterial({ color: '#ffa630', emissive: '#ff8a10', emissiveIntensity: 0.5, roughness: 0.3 });
  const cabin = new THREE.MeshStandardMaterial({ color: '#2a2c31', roughness: 0.9, side: THREE.DoubleSide });
  const leather = new THREE.MeshStandardMaterial({ color: def.style === 'muscle' ? '#6a3020' : def.style === 'future' ? '#2e2558' : def.style === 'hatch' ? '#2b4a7a' : def.style === 'super' ? '#7a5a2a' : '#1c1d22', roughness: 0.75, flatShading: true });
  const accent = new THREE.MeshStandardMaterial({ color: '#b9bcc4', roughness: 0.35, metalness: 0.8 });

  const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, parent: THREE.Object3D = body) => {
    const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); parent.add(o); return o;
  };
  const beam = (a: THREE.Vector3, b: THREE.Vector3, tw: number, th: number, mat: THREE.Material, parent: THREE.Object3D = body) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(tw, th, a.distanceTo(b)), mat);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.lookAt(b);
    parent.add(m);
    return m;
  };

  // ---- hull
  const base = spec.st.map((s) => sectionOf(s, hw, y0, L, F));
  const archR = r + 0.07;
  const rings = cutArches(base, [{ z: fz, yc: yw, R: archR }, { z: -fz, yc: yw, R: archR }]);
  const hull = buildHull(rings, !!spec.canopy);
  body.add(new THREE.Mesh(hull.paint, paint));
  body.add(new THREE.Mesh(hull.trim, trim));
  const glassMesh = new THREE.Mesh(hull.glass, glass);
  glassMesh.renderOrder = 2;
  body.add(glassMesh);

  // key cabin references
  const ghIdx = base.map((b, i) => (b.gh ? i : -1)).filter((i) => i >= 0);
  const gF = base[ghIdx[0]], gR = base[ghIdx[ghIdx.length - 1]];
  const cowl = base[ghIdx[0] - 1], deck = base[ghIdx[ghIdx.length - 1] + 1];
  const roofY = gF.pts[8][1];
  const beltY = gF.pts[4][1];
  const ghHalf = gF.pts[5][0];
  const sideHalf = gF.pts[3][0];
  const cowlTop = cowl.pts[8][1];

  // ---- pillars on the side glass
  if (spec.bPillar && !spec.canopy) {
    const t = spec.bPillar;
    const z = gF.z + (gR.z - gF.z) * t;
    for (const sx of [-1, 1]) {
      const p5 = gF.pts[5], p6 = gF.pts[6];
      beam(v3(sx * (p5[0] + 0.01), p5[1], z), v3(sx * (p6[0] + 0.01), p6[1], z), 0.03, 0.09, paint);
    }
  }

  // ---- front: lamps, grille, indicators
  const nose = rings[0];
  const nb = nose.pts[0][1], nt = nose.pts[4][1], nw = nose.pts[3][0];
  const fzF = nose.z + 0.012;
  const lampY = nb + (nt - nb) * 0.62;
  const lampH = Math.min(0.13, (nt - nb) * 0.38);
  const lampX = nw - 0.3;
  for (const sx of [-1, 1]) {
    if (spec.lamps === 'round') {
      add(new THREE.CylinderGeometry(0.09, 0.09, 0.03, 10).rotateX(Math.PI / 2), head, sx * (nw - 0.22), lampY, fzF);
      add(new THREE.CylinderGeometry(0.075, 0.075, 0.03, 10).rotateX(Math.PI / 2), head, sx * (nw - 0.42), lampY, fzF);
    } else {
      const lw = spec.lamps === 'slim' ? 0.42 : 0.36;
      add(new THREE.BoxGeometry(lw + 0.04, lampH + 0.04, 0.02), headHousing, sx * lampX, lampY, fzF - 0.004);
      add(new THREE.BoxGeometry(lw, lampH, 0.025), head, sx * lampX, lampY, fzF);
    }
    add(new THREE.BoxGeometry(0.1, 0.05, 0.025), amber, sx * (nw - 0.08), lampY - lampH * 0.5 - 0.06, fzF);
  }
  // grille / intake
  const grilleW = spec.lamps === 'round' ? nw * 2 - 0.2 : Math.max(0.5, (lampX - 0.24) * 2);
  add(new THREE.BoxGeometry(grilleW, Math.max(0.06, (nt - nb) * 0.28), 0.02), trim, 0, spec.lamps === 'round' ? lampY : nb + (nt - nb) * 0.28, fzF);
  if (spec.lamps !== 'round') add(new THREE.BoxGeometry(nw * 1.5, 0.05, 0.02), trim, 0, nb + 0.06, fzF);

  // ---- rear: lamps, plate, exhausts, diffuser
  const tail = rings[rings.length - 1];
  const tb = tail.pts[0][1], tt = tail.pts[4][1], tw = tail.pts[3][0];
  const rz = tail.z - 0.012;
  const tlY = tb + (tt - tb) * 0.7;
  if (def.style === 'future' || def.style === 'super') {
    add(new THREE.BoxGeometry(tw * 2 - 0.2, 0.06, 0.025), brake, 0, tlY, rz);
  } else {
    for (const sx of [-1, 1]) add(new THREE.BoxGeometry(def.style === 'muscle' ? 0.6 : 0.42, def.style === 'muscle' ? 0.1 : 0.12, 0.025), brake, sx * (tw - (def.style === 'muscle' ? 0.38 : 0.3)), tlY, rz);
  }
  add(new THREE.BoxGeometry(0.42, 0.11, 0.02), new THREE.MeshStandardMaterial({ color: '#efeee6', roughness: 0.6 }), 0, tb + (tt - tb) * 0.35, rz);
  add(new THREE.BoxGeometry(tw * 1.6, 0.06, 0.02), trim, 0, tb + 0.05, rz);
  if (def.style !== 'future') {
    const ex = new THREE.CylinderGeometry(0.05, 0.05, 0.18, 10, 1, true).rotateX(Math.PI / 2);
    const exX = def.style === 'muscle' ? [-(tw - 0.4), tw - 0.4] : def.style === 'hatch' || def.style === 'sedan' ? [-(tw - 0.45)] : [-0.14, 0.14];
    for (const x of exX) add(ex, chrome, x, tb + 0.06, rz + 0.02);
  }

  // ---- mirrors
  for (const sx of [-1, 1]) {
    const mz = cowl.z - 0.15, my = beltY + 0.12;
    const mx = sx * (cowl.pts[4][0] + 0.12);
    add(new THREE.BoxGeometry(0.14, 0.03, 0.06), trim, sx * (cowl.pts[4][0] + 0.05), my - 0.05, mz);
    add(new THREE.BoxGeometry(0.13, 0.09, 0.14), paint, mx, my, mz);
    add(new THREE.BoxGeometry(0.11, 0.07, 0.01), chrome, mx, my, mz - 0.075);
  }

  // ---- style extras
  const topAt = (z: number) => ringAt(rings, z).pts[8][1];
  const wing = (span: number, chord: number, h: number, z: number) => {
    const baseY = topAt(z);
    add(new THREE.BoxGeometry(span, 0.03, chord), trim, 0, baseY + h, z, -0.08);
    for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.035, h, 0.12), trim, sx * span * 0.3, baseY + h / 2, z);
    for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.02, 0.13, chord + 0.04), paint, sx * span / 2, baseY + h + 0.03, z);
  };
  switch (def.style) {
    case 'coupe': add(new THREE.BoxGeometry(W * 0.74, 0.03, 0.2), paint, 0, topAt(R + 0.2) + 0.04, R + 0.18, 0.18); break;
    case 'muscle': {
      const z = cowl.z + 0.8;
      add(new THREE.BoxGeometry(0.66, 0.08, 1.1), paint, 0, topAt(z) + 0.04, z);
      add(new THREE.BoxGeometry(0.5, 0.06, 0.03), trim, 0, topAt(z) + 0.05, z + 0.56);
      add(new THREE.BoxGeometry(W + 0.02, 0.09, 0.08), chrome, 0, nb + 0.04, F + 0.02);
      add(new THREE.BoxGeometry(W + 0.02, 0.09, 0.08), chrome, 0, tb + 0.08, R - 0.02);
      add(new THREE.BoxGeometry(W * 0.8, 0.03, 0.14), paint, 0, topAt(R + 0.15) + 0.03, R + 0.12, 0.2);
      // racing stripes
      const stripe = new THREE.MeshStandardMaterial({ color: '#f2f2ee', roughness: 0.35, flatShading: true });
      for (const sx of [-0.2, 0.2]) {
        add(new THREE.BoxGeometry(0.16, 0.005, cowl.z - F + 0.02 > 0 ? 0 : F - cowl.z - 0.05), stripe, sx, topAt((F + cowl.z) / 2) + 0.03, (F + cowl.z) / 2);
        add(new THREE.BoxGeometry(0.16, 0.005, gF.z - gR.z), stripe, sx, roofY + 0.003, (gF.z + gR.z) / 2);
        add(new THREE.BoxGeometry(0.16, 0.005, deck.z - R - 0.1), stripe, sx, topAt((deck.z + R) / 2) + 0.003, (deck.z + R) / 2);
      }
      break;
    }
    case 'super':
      wing(W * 0.9, 0.38, 0.24, R + 0.3);
      for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.04, 0.2, 0.6), trim, sx * (hw + 0.005), y0 + 0.55, gR.z - 0.25); // side intakes
      for (let k = 0; k < 4; k++) add(new THREE.BoxGeometry(0.9, 0.012, 0.05), trim, 0, topAt(deck.z - 0.15 - k * 0.12) + 0.008, deck.z - 0.15 - k * 0.12); // engine louvres
      break;
    case 'hatch':
      add(new THREE.BoxGeometry(W * 0.7, 0.035, 0.24), paint, 0, roofY + 0.03, gR.z - 0.02, 0.12);
      add(new THREE.BoxGeometry(1.05, 0.04, 1.0), satin, 0, roofY + 0.08, (gF.z + gR.z) / 2);
      for (const sx of [-0.75, 0.75]) add(new THREE.BoxGeometry(0.04, 0.06, 1.0), satin, sx * 0.55, roofY + 0.04, (gF.z + gR.z) / 2);
      for (const sx of [-0.32, 0.32]) add(new THREE.CylinderGeometry(0.09, 0.09, 0.07, 10).rotateX(Math.PI / 2), head, sx, nb + 0.12, F + 0.06);
      for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.03, 0.18, 0.28), trim, sx * (hw - 0.14), y0 + 0.14, -fz - archR - 0.06);
      break;
    case 'proto':
      wing(W * 1.0, 0.46, 0.3, R + 0.32);
      add(new THREE.BoxGeometry(0.04, 0.34, 1.3), paint, 0, topAt(-0.9) + 0.15, deck.z - 0.6);
      add(new THREE.BoxGeometry(W * 1.04, 0.025, 0.36), trim, 0, nb + 0.01, F - 0.1);
      break;
    case 'sedan': add(new THREE.BoxGeometry(W * 0.5, 0.03, 0.14), trim, 0, topAt(R + 0.15) + 0.02, R + 0.14); break;
    case 'future': {
      const glow = new THREE.MeshStandardMaterial({ color: '#22e1ff', emissive: '#22e1ff', emissiveIntensity: 1.8 });
      for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.02, 0.03, L * 0.55), glow, sx * (hw + 0.004), y0 + 0.36, 0);
      add(new THREE.BoxGeometry(nw * 1.6, 0.025, 0.02), glow, 0, nt - 0.03, F + 0.014);
      wing(W * 0.94, 0.36, 0.12, R + 0.28);
      break;
    }
  }

  // ================================================================ interior
  const eyeX = spec.seats === 1 ? 0 : Math.min(0.4, ghHalf * 0.47);
  const eyeY = Math.min(roofY - (spec.canopy ? 0.1 : 0.12), beltY + 0.3);
  const eyeZ = Math.min(gF.z - 0.2, cowl.z - 1.05);
  const cockpit = v3(eyeX, eyeY, eyeZ);
  const eye = cockpit.clone();
  const floorY = Math.max(gF.pts[0][1], y0 + 0.16) + 0.05;
  const cabinFront = cowl.z - 0.02, cabinBack = Math.max(deck.z + 0.05, eyeZ - 1.3);
  const cabinLen = cabinFront - cabinBack, cabinMid = (cabinFront + cabinBack) / 2;
  const innerHalf = sideHalf - 0.06;
  // tub: floor, door cards, firewall, rear bulkhead, headliner
  add(new THREE.PlaneGeometry(innerHalf * 2, cabinLen), cabin, 0, floorY, cabinMid, -Math.PI / 2);
  for (const sx of [-1, 1]) add(new THREE.PlaneGeometry(cabinLen, beltY + 0.02 - floorY), cabin, sx * innerHalf, (beltY + 0.02 + floorY) / 2, cabinMid, 0, sx * Math.PI / 2);
  add(new THREE.PlaneGeometry(innerHalf * 2, cowlTop - floorY), cabin, 0, (cowlTop + floorY) / 2, cabinFront);
  add(new THREE.PlaneGeometry(innerHalf * 2, beltY + 0.05 - floorY), cabin, 0, (beltY + 0.05 + floorY) / 2, cabinBack);
  if (!spec.canopy) add(new THREE.PlaneGeometry(gF.pts[7][0] * 2 + 0.1, gF.z - gR.z), cabin, 0, roofY - 0.025, (gF.z + gR.z) / 2, Math.PI / 2);
  // door tops (cover the painted sill seen from inside) with a bright trim strip and armrests
  for (const sx of [-1, 1]) {
    add(new THREE.BoxGeometry(innerHalf - ghHalf + 0.06, 0.04, cabinLen * 0.9), cabin, sx * (ghHalf + innerHalf - 0.06) / 2, beltY + 0.01, cabinMid);
    add(new THREE.BoxGeometry(0.015, 0.02, cabinLen * 0.85), accent, sx * (innerHalf - 0.012), beltY - 0.06, cabinMid);
    add(new THREE.BoxGeometry(0.08, 0.05, 0.42), leather, sx * (innerHalf - 0.05), beltY - 0.2, eyeZ);
  }

  // dashboard: faceted slab + binnacle
  const dashTop = Math.max(cowlTop + 0.03, beltY + 0.05);
  const dashBack = cowl.z - 0.5;
  {
    const s = new THREE.Shape();
    s.moveTo(0, -0.3); s.lineTo(0.5, -0.3); s.lineTo(0.5, 0); s.lineTo(0.12, 0); s.lineTo(0, -0.08); s.closePath();
    const dg = new THREE.ExtrudeGeometry(s, { depth: innerHalf * 2, bevelEnabled: false });
    dg.translate(0, 0, -innerHalf); dg.rotateY(-Math.PI / 2);
    const dm = add(dg.toNonIndexed(), trim, 0, dashTop, dashBack);
    dm.geometry.computeVertexNormals();
  }
  const binn = new THREE.CylinderGeometry(0.2, 0.2, 0.16, 10, 1, true, -Math.PI / 2, Math.PI);
  binn.rotateX(Math.PI / 2); binn.scale(1.2, 0.55, 1);
  add(binn, trim, eyeX, dashTop - 0.01, dashBack - 0.02);

  // gauges facing the eye
  const gaugeY = dashTop - 0.075, gaugeZ = dashBack - 0.01;
  const maxKmh = Math.ceil((def.topSpeed * 3.6 * 1.15) / 40) * 40;
  const rpmMax = Math.ceil(def.redline / 1000 + 1) * 1000;
  const face = (label: string, max: number, step: number, red?: number) => canvasTex(256, 256, (g) => {
    g.fillStyle = '#0d0f14'; g.beginPath(); g.arc(128, 128, 126, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#c9ccd2'; g.lineWidth = 5; g.beginPath(); g.arc(128, 128, 120, 0, Math.PI * 2); g.stroke();
    if (red) { g.strokeStyle = '#e8331f'; g.lineWidth = 12; g.beginPath(); g.arc(128, 128, 104, DIAL_A0 + DIAL_SWEEP * (red / max), DIAL_A0 + DIAL_SWEEP); g.stroke(); }
    g.fillStyle = '#f2f2f2'; g.strokeStyle = '#f2f2f2'; g.font = 'bold 22px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let v = 0; v <= max + 1e-6; v += step / 2) {
      const a = DIAL_A0 + DIAL_SWEEP * (v / max), major = Math.abs(v / step - Math.round(v / step)) < 1e-6;
      g.lineWidth = major ? 4 : 2;
      g.beginPath(); g.moveTo(128 + Math.cos(a) * (major ? 92 : 101), 128 + Math.sin(a) * (major ? 92 : 101)); g.lineTo(128 + Math.cos(a) * 113, 128 + Math.sin(a) * 113); g.stroke();
      if (major) g.fillText(String(Math.round(v)), 128 + Math.cos(a) * 72, 128 + Math.sin(a) * 72);
    }
    g.font = 'italic bold 16px Arial'; g.fillStyle = '#ffd23a'; g.fillText(label, 128, 182);
  });
  const mkGauge = (x: number, tex: THREE.Texture | null, size: number) => {
    const grp = new THREE.Group();
    grp.position.set(x, gaugeY, gaugeZ);
    grp.lookAt(eye);
    grp.add(new THREE.Mesh(new THREE.CircleGeometry(size, 32), new THREE.MeshBasicMaterial({ map: tex ?? undefined, color: tex ? '#ffffff' : '#111111' })));
    const needle = new THREE.Group();
    const nm = new THREE.Mesh(new THREE.BoxGeometry(size * 0.06, size * 0.86, 0.004), new THREE.MeshBasicMaterial({ color: '#ff4a1c' }));
    nm.position.y = size * 0.36;
    needle.add(nm);
    needle.position.z = 0.006;
    const cap = new THREE.Mesh(new THREE.CircleGeometry(size * 0.1, 12), new THREE.MeshBasicMaterial({ color: '#222' }));
    cap.position.z = 0.009;
    grp.add(needle, cap);
    dynamic.add(grp);
    return needle;
  };
  const speedNeedle = mkGauge(eyeX + 0.095, face('km/h', maxKmh, maxKmh > 300 ? 40 : 20), 0.075);
  const rpmNeedle = mkGauge(eyeX - 0.095, face('x1000 rpm', rpmMax / 1000, 1, def.redline / 1000), 0.075);
  let gearCanvas: HTMLCanvasElement | null = null, gearTex: THREE.CanvasTexture | null = null, gearLast = '';
  if (typeof document !== 'undefined') {
    gearCanvas = document.createElement('canvas'); gearCanvas.width = 64; gearCanvas.height = 64;
    gearTex = new THREE.CanvasTexture(gearCanvas); gearTex.colorSpace = THREE.SRGBColorSpace;
  }
  const gearMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.045, 0.045), new THREE.MeshBasicMaterial({ map: gearTex ?? undefined, color: gearTex ? '#ffffff' : '#111111' }));
  gearMesh.position.set(eyeX, gaugeY - 0.02, gaugeZ + 0.01);
  gearMesh.lookAt(eye);
  dynamic.add(gearMesh);
  const gearDisplay = {
    set(g: string) {
      if (!gearCanvas || g === gearLast) return;
      gearLast = g;
      const c = gearCanvas.getContext('2d')!;
      c.fillStyle = '#050608'; c.fillRect(0, 0, 64, 64);
      c.fillStyle = g === 'R' ? '#ff4a1c' : '#2ee6ff'; c.font = 'bold 46px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(g, 32, 35);
      gearTex!.needsUpdate = true;
    },
  };
  gearDisplay.set('1');

  if (spec.seats === 2) {
    add(new THREE.BoxGeometry(0.22, 0.28, 0.1), trim, 0, dashTop - 0.16, dashBack - 0.04);
    add(new THREE.BoxGeometry(0.15, 0.07, 0.01), new THREE.MeshBasicMaterial({ color: def.style === 'future' ? '#22e1ff' : '#3a6a8a' }), 0, dashTop - 0.09, dashBack - 0.095);
    add(new THREE.BoxGeometry(0.2, 0.16, 0.8), trim, 0, floorY + 0.08, eyeZ + 0.1);
    add(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 8), chrome, 0, floorY + 0.23, eyeZ + 0.18, 0.25);
    add(new THREE.SphereGeometry(0.028, 8, 6), leather, 0, floorY + 0.31, eyeZ + 0.2);
  }
  const seatXs = spec.seats === 1 ? [0] : [eyeX, -eyeX];
  for (const sx of seatXs) {
    const sy = floorY + 0.1;
    add(new THREE.BoxGeometry(0.46, 0.1, 0.48), leather, sx, sy, eyeZ - 0.02);
    for (const bx of [-0.2, 0.2]) add(new THREE.BoxGeometry(0.07, 0.14, 0.46), leather, sx + bx, sy + 0.06, eyeZ - 0.02);
    add(new THREE.BoxGeometry(0.46, 0.6, 0.09), leather, sx, sy + 0.32, eyeZ - 0.3, -0.2);
    for (const bx of [-0.2, 0.2]) add(new THREE.BoxGeometry(0.07, 0.5, 0.13), leather, sx + bx, sy + 0.3, eyeZ - 0.27, -0.2);
    add(new THREE.BoxGeometry(0.24, 0.15, 0.08), leather, sx, sy + 0.68, eyeZ - 0.4, -0.2);
  }

  // steering wheel
  const steering = new THREE.Group();
  const swPos = v3(eyeX, eyeY - 0.31, eyeZ + 0.45);
  const swMount = new THREE.Group();
  swMount.position.copy(swPos);
  swMount.lookAt(v3(eyeX, eyeY - 0.1, eyeZ));
  swMount.add(steering);
  steering.add(new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.018, 6, 16), leather));
  for (const a of [-Math.PI / 2, 0, Math.PI]) {
    const sp = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.026, 0.012), satin);
    sp.position.set(Math.cos(a) * 0.08, Math.sin(a) * 0.08, 0); sp.rotation.z = a;
    steering.add(sp);
  }
  steering.add(new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.04, 8).rotateX(Math.PI / 2), trim));
  const mark = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.022, 0.02), new THREE.MeshBasicMaterial({ color: '#ffd23a' }));
  mark.position.set(0, 0.165, 0);
  steering.add(mark);
  dynamic.add(swMount);
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.35, 8).rotateX(Math.PI / 2), trim);
  col.position.copy(swPos); col.lookAt(v3(eyeX, eyeY - 0.1, eyeZ)); col.translateZ(-0.195);
  body.add(col);

  // driver
  const suit = new THREE.MeshStandardMaterial({ color: '#d63a22', roughness: 0.7, flatShading: true });
  add(new THREE.BoxGeometry(0.38, 0.5, 0.24), suit, eyeX, eyeY - 0.43, eyeZ - 0.14, -0.18);
  for (const sx of [-1, 1]) {
    const sh = v3(eyeX + sx * 0.2, eyeY - 0.25, eyeZ - 0.1), hand = v3(eyeX + sx * 0.15, swPos.y + 0.02, swPos.z - 0.03);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, sh.distanceTo(hand), 6).rotateX(Math.PI / 2), suit);
    arm.position.copy(sh).add(hand).multiplyScalar(0.5); arm.lookAt(hand);
    body.add(arm);
  }
  const driverHead = new THREE.Group();
  driverHead.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.135, 1), new THREE.MeshPhysicalMaterial({ color: '#f2f2f2', clearcoat: 1, roughness: 0.3, flatShading: true })));
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.07, 0.06), new THREE.MeshStandardMaterial({ color: '#101820', metalness: 0.9, roughness: 0.1 }));
  visor.position.set(0, 0.0, 0.11);
  driverHead.add(visor);
  driverHead.position.copy(cockpit).add(v3(0, 0.02, -0.06));
  dynamic.add(driverHead);

  // rear-view mirror (closed cars)
  let mirror: CarVisual['mirror'] = null;
  if (!spec.canopy && typeof document !== 'undefined') {
    const target = new THREE.WebGLRenderTarget(256, 80);
    target.texture.colorSpace = THREE.SRGBColorSpace;
    const mcam = new THREE.PerspectiveCamera(30, 256 / 80, 1.8, 1500);
    const my = roofY - 0.09, mz = gF.z - 0.04;
    add(new THREE.BoxGeometry(0.23, 0.07, 0.025), trim, 0, my, mz + 0.012, 0, 0, 0, dynamic);
    const mm = add(new THREE.PlaneGeometry(0.21, 0.055), new THREE.MeshBasicMaterial({ map: target.texture }), 0, my, mz - 0.006, 0, Math.PI, 0, dynamic);
    mm.scale.x = -1;
    mcam.position.set(0, my + 0.04, mz - 0.3);
    mcam.rotation.y = Math.PI;
    dynamic.add(mcam);
    mirror = { camera: mcam, target };
  }

  // ================================================================ wheels
  const ws = WHEEL_STYLES.find((w) => w.id === wheelStyle) ?? WHEEL_STYLES[0];
  const rimsMat = new THREE.MeshStandardMaterial({ color: ws.color, metalness: 0.85, roughness: 0.28, flatShading: true });
  const tyreMat = new THREE.MeshStandardMaterial({ color: '#1b1b1d', roughness: 0.9, flatShading: true });
  const tw2 = def.style === 'proto' || def.style === 'super' ? 0.34 : def.style === 'muscle' ? 0.31 : 0.28;
  const tyreGeo = tyreGeometry(r, tw2);
  const caliperMat = new THREE.MeshStandardMaterial({ color: def.style === 'super' || def.style === 'proto' ? '#ffcf3f' : '#c81e1e', roughness: 0.4, metalness: 0.3 });
  const discMat = new THREE.MeshStandardMaterial({ color: '#8b8e94', metalness: 0.9, roughness: 0.35, flatShading: true });
  const wheels: CarVisual['wheels'] = [];
  const wx = Math.max(def.track / 2, hw - tw2 / 2 - 0.03); // sit the tyres flush with the body side (visual only)
  for (const [x, z] of [[wx, fz], [-wx, fz], [wx, -fz], [-wx, -fz]] as [number, number][]) {
    const pivot = new THREE.Group();
    pivot.position.set(x, yw, z);
    const side = Math.sign(x);
    const spin = new THREE.Group();
    spin.add(new THREE.Mesh(tyreGeo, tyreMat));
    const rimMesh = new THREE.Mesh(rimGeometry(r, tw2, ws.id === 'dish'), ws.id === 'black' ? trim : rimsMat);
    rimMesh.scale.x = side;
    spin.add(rimMesh);
    if (ws.id !== 'dish') {
      const n = ws.id === 'gold' ? 10 : 5;
      for (let i = 0; i < n; i++) {
        const holder = new THREE.Group();
        holder.rotation.x = (i / n) * Math.PI * 2;
        const sp = new THREE.Mesh(new THREE.BoxGeometry(0.04, r * 0.58, ws.id === 'gold' ? 0.03 : 0.07), ws.id === 'black' ? trim : rimsMat);
        sp.position.set(side * tw2 * 0.18, r * 0.32, 0);
        holder.add(sp);
        spin.add(holder);
      }
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.14, r * 0.14, 0.05, 6).rotateZ(Math.PI / 2), chrome);
    hub.position.x = side * tw2 * 0.24;
    spin.add(hub);
    pivot.add(spin);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r * 0.55, 0.03, 16).rotateZ(Math.PI / 2), discMat);
    disc.position.x = -side * 0.03;
    pivot.add(disc);
    const cal = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.1), caliperMat);
    cal.position.set(0, r * 0.38, z > 0 ? -0.09 : 0.09);
    pivot.add(cal);
    root.add(pivot);
    wheels.push({ pivot, spin, baseY: yw });
  }

  // merge static parts; moving parts (instruments, steering wheel, head, mirror) stay separate
  body.remove(dynamic);
  const merged = mergeStatic(body);
  body.clear(); body.add(...merged.children); body.add(dynamic);
  for (const w of wheels) { const m = mergeStatic(w.spin); w.spin.clear(); w.spin.add(...m.children); }
  root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = m.material !== glass && !(m.material as THREE.MeshBasicMaterial).isMeshBasicMaterial; m.receiveShadow = true; } });

  const headlights = new THREE.Group();
  for (const sx of [-1, 1]) {
    const Ls = new THREE.SpotLight('#fff4dc', 0, 90, 0.42, 0.55, 1.2);
    Ls.position.set(sx * lampX, lampY, F + 0.05);
    Ls.target.position.set(sx * 1.2, y0, F + 25);
    headlights.add(Ls, Ls.target);
  }
  headlights.visible = false;
  root.add(headlights);

  const hood = v3(0, cowlTop + 0.32, cowl.z - 0.1);
  return { root, body, wheels, paint, rims: rimsMat, brakeLights: brake, cockpit, hood, headlights, headMat: head, steering, speedNeedle, rpmNeedle, gearDisplay, driverHead, mirror, maxGaugeSpeed: maxKmh / 3.6, rpmMax };
}

/** Animate cockpit instruments. */
export function updateCockpit(v: CarVisual, steerAngle: number, speed: number, rpm: number, gear: string) {
  v.steering.rotation.z = -steerAngle * 7.5;
  const ang = (frac: number) => -(DIAL_A0 + DIAL_SWEEP * frac) + Math.PI * 0.5;
  v.speedNeedle.rotation.z = ang(clamp(Math.abs(speed) / v.maxGaugeSpeed, 0, 1));
  v.rpmNeedle.rotation.z = ang(clamp(rpm / v.rpmMax, 0, 1));
  v.gearDisplay.set(gear);
}

/** Dent the painted hull around a world-space impact point (deterministic per vertex position, so facets stay joined). */
export function dentCar(v: CarVisual, worldPoint: THREE.Vector3, strength: number) {
  const local = v.body.worldToLocal(worldPoint.clone());
  const radius = 0.55 + strength * 0.5;
  const depth = Math.min(0.16, 0.05 + strength * 0.08);
  v.body.children.forEach((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.material !== v.paint) return;
    const pos = m.geometry.getAttribute('position') as THREE.BufferAttribute;
    if (!m.userData.orig) m.userData.orig = Float32Array.from(pos.array as Float32Array);
    const orig: Float32Array = m.userData.orig;
    const p = new THREE.Vector3(), dir = new THREE.Vector3(), off = new THREE.Vector3();
    let changed = false;
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      const d = p.distanceTo(local);
      if (d > radius) continue;
      const f = 1 - d / radius;
      const ox = orig[i * 3], oy = orig[i * 3 + 1], oz = orig[i * 3 + 2];
      const jitter = 0.85 + 0.3 * Math.sin(ox * 13.1 + oy * 7.7 + oz * 5.3);
      dir.set(-ox, -0.35 * Math.sign(oy), -oz * 0.3).normalize();
      p.addScaledVector(dir, depth * f * f * jitter);
      off.set(p.x - ox, p.y - oy, p.z - oz);
      if (off.length() > 0.28) off.setLength(0.28);
      pos.setXYZ(i, ox + off.x, oy + off.y, oz + off.z);
      changed = true;
    }
    if (changed) { pos.needsUpdate = true; m.geometry.computeVertexNormals(); }
  });
  v.paint.roughness = Math.min(0.75, v.paint.roughness + 0.04 * strength);
  v.paint.clearcoatRoughness = Math.min(0.6, v.paint.clearcoatRoughness + 0.05 * strength);
}

export function repairCar(v: CarVisual) {
  v.body.children.forEach((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.userData.orig) return;
    const pos = m.geometry.getAttribute('position') as THREE.BufferAttribute;
    (pos.array as Float32Array).set(m.userData.orig);
    pos.needsUpdate = true;
    m.geometry.computeVertexNormals();
  });
  v.paint.roughness = 0.38;
  v.paint.clearcoatRoughness = 0.08;
}

export function disposeCar(v: CarVisual) {
  v.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) { m.geometry.dispose(); (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => { (x as any).map?.dispose?.(); x.dispose(); }); }
  });
  v.mirror?.target.dispose();
}
