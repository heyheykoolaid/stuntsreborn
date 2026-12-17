/**
 * Procedural vehicle models (v2).
 *
 * Exterior: each body style is a smooth spline side-profile with real wheel-arch
 * cut-outs, extruded across the car and then *sculpted* — tapered in plan view
 * toward nose and tail, crowned on top — so cars read as curved shapes, not
 * boxes. The glasshouse is a separate shell (tinted glass sides/screens, painted
 * roof) with tumblehome. Details: lamps placed on the actual surface, grille,
 * mirrors, exhausts, wings, arch liners, lathe-turned tyres with tread, rims,
 * brake discs and calipers.
 *
 * Interior: dashboard + binnacle with live speedo/rev needles and a gear
 * readout, a steering wheel that turns, seats, console, door cards, headliner,
 * pillars, a rear-view mirror (render-to-texture) and a driver.
 */
import * as THREE from 'three';
import { BodyStyle, VehicleDef, WHEEL_STYLES } from './VehicleDefs';
import { mergeStatic } from '../track/TrackBuilder';
import { clamp, smoothstep } from '../core/util';

type P = [number, number];
interface BodySpec {
  sill: number;                         // sill height relative to the wheel centre
  top: (F: number, R: number) => P[];   // outline (z, y) from front-bottom, over the top, to rear-bottom
  gh: P[];                              // glasshouse (z, y): cowl → roof front → roof rear → deck
  ghW: number;                          // glasshouse width / body width
  tumble: number;                       // glasshouse lean-in at the roof
  noseTaper: number; noseLen: number;
  tailTaper: number; tailLen: number;
  crown: number;
  lampY: number; tailLampY: number;
  seats: 1 | 2;
  open?: boolean;                       // canopy prototype
}

const SPECS: Record<BodyStyle, BodySpec> = {
  coupe: {
    sill: -0.12, ghW: 0.8, tumble: 0.14, noseTaper: 0.2, noseLen: 0.9, tailTaper: 0.12, tailLen: 0.6, crown: 0.04, lampY: 0.17, tailLampY: 0.42, seats: 2,
    top: (F, R) => [[F, -0.1], [F + 0.01, 0.05], [F - 0.12, 0.23], [F - 0.6, 0.4], [0.75, 0.52], [-0.3, 0.55], [-1.3, 0.56], [R + 0.25, 0.54], [R + 0.03, 0.42], [R, 0.12], [R, -0.12]],
    gh: [[0.78, 0.5], [0.05, 0.86], [-0.55, 0.9], [-1.45, 0.53]],
  },
  muscle: {
    sill: -0.14, ghW: 0.82, tumble: 0.1, noseTaper: 0.07, noseLen: 0.6, tailTaper: 0.05, tailLen: 0.5, crown: 0.03, lampY: 0.33, tailLampY: 0.38, seats: 2,
    top: (F, R) => [[F, -0.14], [F + 0.02, 0.22], [F - 0.02, 0.5], [F - 0.3, 0.57], [0.6, 0.6], [-1.0, 0.61], [-1.55, 0.6], [R + 0.25, 0.58], [R + 0.02, 0.5], [R, 0.15], [R, -0.14]],
    gh: [[0.62, 0.56], [0.0, 0.92], [-0.85, 0.94], [-1.55, 0.58]],
  },
  super: {
    sill: -0.14, ghW: 0.76, tumble: 0.2, noseTaper: 0.26, noseLen: 1.1, tailTaper: 0.08, tailLen: 0.5, crown: 0.06, lampY: 0.2, tailLampY: 0.42, seats: 2,
    top: (F, R) => [[F, -0.14], [F - 0.04, 0.06], [F - 0.4, 0.24], [F - 1.0, 0.36], [0.35, 0.42], [-0.8, 0.5], [-1.7, 0.54], [R + 0.18, 0.55], [R, 0.35], [R, -0.12]],
    gh: [[0.45, 0.38], [-0.3, 0.76], [-0.9, 0.79], [-1.95, 0.5]],
  },
  hatch: {
    sill: -0.1, ghW: 0.84, tumble: 0.1, noseTaper: 0.16, noseLen: 0.7, tailTaper: 0.04, tailLen: 0.4, crown: 0.04, lampY: 0.26, tailLampY: 0.55, seats: 2,
    top: (F, R) => [[F, -0.1], [F + 0.01, 0.16], [F - 0.15, 0.37], [F - 0.65, 0.52], [0.9, 0.57], [-0.6, 0.6], [-1.6, 0.6], [R + 0.05, 0.58], [R, 0.3], [R, -0.1]],
    gh: [[0.95, 0.53], [0.25, 1.02], [-1.5, 1.05], [-1.93, 0.58]],
  },
  proto: {
    sill: -0.16, ghW: 0.56, tumble: 0.26, noseTaper: 0.3, noseLen: 1.2, tailTaper: 0.06, tailLen: 0.4, crown: 0.05, lampY: 0.12, tailLampY: 0.36, seats: 1, open: true,
    top: (F, R) => [[F, -0.16], [F - 0.1, 0.04], [F - 0.7, 0.2], [F - 1.3, 0.3], [0.45, 0.36], [-0.8, 0.42], [-1.6, 0.45], [R + 0.1, 0.44], [R, 0.22], [R, -0.12]],
    gh: [[0.6, 0.32], [0.0, 0.68], [-0.55, 0.69], [-1.5, 0.42]],
  },
  sedan: {
    sill: -0.12, ghW: 0.84, tumble: 0.1, noseTaper: 0.11, noseLen: 0.7, tailTaper: 0.07, tailLen: 0.6, crown: 0.03, lampY: 0.28, tailLampY: 0.43, seats: 2,
    top: (F, R) => [[F, -0.12], [F + 0.01, 0.2], [F - 0.14, 0.4], [F - 0.55, 0.53], [0.9, 0.58], [-0.6, 0.6], [-1.45, 0.61], [R + 0.4, 0.6], [R + 0.06, 0.55], [R, 0.28], [R, -0.12]],
    gh: [[0.95, 0.55], [0.18, 1.0], [-0.95, 1.03], [-1.6, 0.58]],
  },
  future: {
    sill: -0.12, ghW: 0.72, tumble: 0.22, noseTaper: 0.3, noseLen: 1.2, tailTaper: 0.2, tailLen: 0.8, crown: 0.06, lampY: 0.2, tailLampY: 0.34, seats: 2,
    top: (F, R) => [[F, -0.12], [F - 0.12, 0.12], [F - 0.7, 0.34], [0.3, 0.47], [-0.6, 0.5], [-1.3, 0.51], [R + 0.3, 0.47], [R, 0.22], [R, -0.1]],
    gh: [[0.6, 0.44], [-0.15, 0.74], [-0.7, 0.75], [-1.75, 0.46]],
  },
};

export interface CarVisual {
  root: THREE.Group;
  body: THREE.Group;
  wheels: { pivot: THREE.Group; spin: THREE.Group; baseY: number }[];
  paint: THREE.MeshPhysicalMaterial;
  rims: THREE.MeshStandardMaterial;
  brakeLights: THREE.MeshStandardMaterial;
  cockpit: THREE.Vector3;      // driver's eye point (car space)
  hood: THREE.Vector3;
  headlights: THREE.Group;
  headMat: THREE.MeshStandardMaterial;
  steering: THREE.Object3D;    // rotates about its local Z
  speedNeedle: THREE.Object3D;
  rpmNeedle: THREE.Object3D;
  gearDisplay: { set(g: string): void };
  driverHead: THREE.Object3D;  // hidden in cockpit view
  mirror: { camera: THREE.PerspectiveCamera; target: THREE.WebGLRenderTarget } | null;
  maxGaugeSpeed: number;       // m/s at full speedo sweep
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

function splinePts(pts: P[], n: number) {
  return new THREE.SplineCurve(pts.map(([z, y]) => new THREE.Vector2(z, y))).getSpacedPoints(n);
}

/** Smooth closed side outline: spline over the top, sill line with wheel-arch cut-outs. */
function bodyShape(top: P[], sill: number, arches: { z: number; y: number; r: number }[]) {
  const shape = new THREE.Shape();
  splinePts(top, 90).forEach((p, i) => (i ? shape.lineTo(p.x, p.y) : shape.moveTo(p.x, p.y)));
  const R = top[top.length - 1][0], F = top[0][0];
  const bottom: P[] = [[R, sill]];
  for (const a of [...arches].sort((x, y) => x.z - y.z)) {
    const dy = sill - a.y;
    const dz = Math.sqrt(Math.max(0, a.r * a.r - dy * dy));
    const t0 = Math.atan2(dy, -dz) + Math.PI * 2, t1 = Math.atan2(dy, dz);
    bottom.push([a.z - dz, sill]);
    const n = 20;
    for (let i = 1; i < n; i++) { const t = t0 + (t1 - t0) * (i / n); bottom.push([a.z + Math.cos(t) * a.r, a.y + Math.sin(t) * a.r]); }
    bottom.push([a.z + dz, sill]);
  }
  bottom.push([F, sill]);
  // densify long straight sill runs so plan-view tapering bends smoothly
  const dense: P[] = [];
  for (let i = 0; i < bottom.length - 1; i++) {
    const [a, b] = [bottom[i], bottom[i + 1]];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.12));
    for (let k = 0; k < n; k++) dense.push([a[0] + (b[0] - a[0]) * (k / n), a[1] + (b[1] - a[1]) * (k / n)]);
  }
  dense.push(bottom[bottom.length - 1]);
  for (const [z, y] of dense) shape.lineTo(z, y);
  shape.closePath();
  return shape;
}

function extrudeX(shape: THREE.Shape, width: number, bevel: number, steps = 10) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: width - bevel * 2, steps, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 6 });
  g.translate(0, 0, -(width - bevel * 2) / 2);
  g.rotateY(-Math.PI / 2); // profile x (forward) → +Z, extrusion → X
  return g;
}

function taperAt(spec: BodySpec, F: number, R: number, z: number) {
  const nose = clamp((z - (F - spec.noseLen)) / spec.noseLen, 0, 1);
  const tail = clamp(((R + spec.tailLen) - z) / spec.tailLen, 0, 1);
  return 1 - spec.noseTaper * nose * nose - spec.tailTaper * tail * tail;
}

/** Plan-view taper, crown and tumblehome: turns an extrusion into a car shape. */
interface Tub { z0: number; z1: number; half: number; minY: number; floor: number }
function sculpt(g: THREE.BufferGeometry, hw: number, F: number, R: number, spec: BodySpec, yBase: number, yTop: number, glass: boolean, tub?: Tub) {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    // open the cabin: drop the top surface inside the glasshouse footprint down to the floor
    if (tub && p.y > tub.minY && p.z < tub.z0 && p.z > tub.z1 && Math.abs(p.x) < tub.half) { p.y = tub.floor; pos.setXYZ(i, p.x, p.y, p.z); continue; }
    const h = clamp((p.y - yBase) / Math.max(0.01, yTop - yBase), 0, 1);
    const u = clamp(Math.abs(p.x) / hw, 0, 1);
    p.x *= taperAt(spec, F, R, p.z) * (1 - (glass ? spec.tumble : 0.05) * h * h);
    if (p.y > yBase + (glass ? 0.02 : 0.18)) p.y += spec.crown * (1 - u * u) * (glass ? 0.6 : smoothstep(h * 3));
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  g.computeVertexNormals();
  return g;
}

/** Split triangles by a predicate on the face normal (painted roof vs glass). */
function splitByNormal(g: THREE.BufferGeometry, pred: (n: THREE.Vector3, c: THREE.Vector3) => number): [THREE.BufferGeometry, THREE.BufferGeometry] {
  const ng = g.index ? g.toNonIndexed() : g;
  const pos = ng.getAttribute('position') as THREE.BufferAttribute;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  const A: number[] = [], B: number[] = [];
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, i + 1); c.fromBufferAttribute(pos, i + 2);
    n.subVectors(b, a).cross(c.clone().sub(a)).normalize();
    const k = pred(n, a.clone().add(b).add(c).multiplyScalar(1 / 3));
    if (k < 0) continue;
    (k ? A : B).push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  }
  const mk = (arr: number[]) => {
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    out.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((arr.length / 3) * 2).fill(0), 2));
    out.computeVertexNormals();
    return out;
  };
  return [mk(A), mk(B)];
}

/** z of the outline at height y — the front-most (front=true) or rear-most crossing. */
function surfaceZ(top: P[], y: number, front: boolean) {
  const pts = splinePts(top, 200);
  let best = front ? -99 : 99;
  for (let i = 0; i < pts.length - 1; i++) {
    const p = pts[i], q = pts[i + 1];
    if ((p.y - y) * (q.y - y) <= 0 && p.y !== q.y) {
      const z = p.x + (q.x - p.x) * ((y - p.y) / (q.y - p.y));
      if (front ? z > best : z < best) best = z;
    }
  }
  return best;
}

function tyreGeometry(r: number, w: number) {
  const pts: THREE.Vector2[] = [];
  const rim = r * 0.68, hw = w / 2, k = 0.06;
  pts.push(new THREE.Vector2(rim, -hw * 0.9));
  for (let i = 0; i <= 8; i++) { const a = -Math.PI / 2 + (i / 8) * (Math.PI / 2); pts.push(new THREE.Vector2(r - k + Math.cos(a) * k, -hw + k + Math.sin(a) * k)); }
  for (let i = 0; i <= 8; i++) { const a = (i / 8) * (Math.PI / 2); pts.push(new THREE.Vector2(r - k + Math.cos(a) * k, hw - k + Math.sin(a) * k)); }
  pts.push(new THREE.Vector2(rim, hw * 0.9));
  const g = new THREE.LatheGeometry(pts, 36);
  g.rotateZ(Math.PI / 2); // lathe axis Y → X
  return g;
}

function rimGeometry(r: number, w: number, dish: boolean) {
  const rr = r * 0.68, hw = w / 2;
  const pts = [
    new THREE.Vector2(0.02, -hw * 0.95),
    new THREE.Vector2(rr * 0.98, -hw * 0.9),
    new THREE.Vector2(rr * 1.03, hw * 0.98),
    new THREE.Vector2(rr, hw * 0.92),
    new THREE.Vector2(rr * 0.9, hw * 0.55),
    new THREE.Vector2(rr * 0.25, hw * (dish ? 0.5 : 0.25)),
    new THREE.Vector2(0.02, hw * (dish ? 0.5 : 0.2)),
  ];
  const g = new THREE.LatheGeometry(pts, 28);
  g.rotateZ(-Math.PI / 2); // +Y (outer face) → +X
  return g;
}

export function buildCar(def: VehicleDef, paintColor?: string, wheelStyle = 'spoke'): CarVisual {
  const spec = SPECS[def.style];
  const root = new THREE.Group();
  const body = new THREE.Group();
  const dynamic = new THREE.Group();
  root.add(body);
  const L = def.length, W = def.width, hw = W / 2;
  const F = L / 2, R = -L / 2;
  const r = def.wheelRadius;
  const yw = -0.02 - def.suspRest * 0.8;
  const fz = def.wheelbase / 2;
  // spec heights are relative to the wheel centre
  const top = spec.top(F, R).map(([z, y]) => [z, y + yw] as P);
  const gh = spec.gh.map(([z, y]) => [z, y + yw] as P);
  const sill = yw + spec.sill;
  const lampY = spec.lampY + yw, tailLampY = spec.tailLampY + yw;
  const topY = Math.max(...gh.map((p) => p[1]));

  // materials
  const paint = new THREE.MeshPhysicalMaterial({ color: paintColor ?? def.defaultPaint, metalness: 0.45, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.25 });
  const trim = new THREE.MeshStandardMaterial({ color: '#15171b', roughness: 0.55, metalness: 0.25 });
  const satin = new THREE.MeshStandardMaterial({ color: '#2a2d33', roughness: 0.4, metalness: 0.6 });
  const chrome = new THREE.MeshStandardMaterial({ color: '#e0e4ea', roughness: 0.12, metalness: 1 });
  const glass = new THREE.MeshStandardMaterial({ color: '#0b121c', roughness: 0.04, metalness: 0.85, transparent: true, opacity: 0.55, envMapIntensity: 1.8, depthWrite: false });
  const head = new THREE.MeshStandardMaterial({ color: '#f4f2ea', emissive: '#fff4d2', emissiveIntensity: 0.9, roughness: 0.1, metalness: 0.4 });
  const brake = new THREE.MeshStandardMaterial({ color: '#6a0b0b', emissive: '#ff1a1a', emissiveIntensity: 0.4, roughness: 0.2 });
  const cabin = new THREE.MeshStandardMaterial({ color: '#26282d', roughness: 0.85, side: THREE.DoubleSide });
  const leather = new THREE.MeshStandardMaterial({ color: def.style === 'muscle' ? '#6a3020' : def.style === 'future' ? '#2e2558' : def.style === 'hatch' ? '#2b4a7a' : '#1c1d22', roughness: 0.7 });
  const accent = new THREE.MeshStandardMaterial({ color: '#c9ccd2', roughness: 0.35, metalness: 0.8 });
  const liner = new THREE.MeshStandardMaterial({ color: '#0b0c0e', roughness: 1, side: THREE.DoubleSide });

  const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, parent: THREE.Object3D = body) => {
    const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); parent.add(o); return o;
  };

  // ---- body shell
  const archR = r + 0.07;
  const shell = extrudeX(bodyShape(top, sill, [{ z: fz, y: yw, r: archR }, { z: -fz, y: yw, r: archR }]), W, 0.09, 16);
  sculpt(shell, hw, F, R, spec, sill, topY, false, {
    z0: gh[0][0] - 0.04, z1: gh[gh.length - 1][0] + 0.06, half: hw * spec.ghW + 0.02,
    minY: gh[0][1] - 0.12, floor: sill + 0.12,
  });
  body.add(new THREE.Mesh(shell, paint));

  // ---- glasshouse
  const ghPts = splinePts(gh, 60);
  const ghShape = new THREE.Shape();
  ghPts.forEach((p, i) => (i ? ghShape.lineTo(p.x, p.y) : ghShape.moveTo(p.x, p.y)));
  ghShape.lineTo(gh[0][0], gh[0][1] - 0.05);
  ghShape.closePath();
  const ghWidth = W * spec.ghW;
  const ghGeo = extrudeX(ghShape, ghWidth, 0.05, 8);
  sculpt(ghGeo, ghWidth / 2, F, R, spec, gh[0][1], topY, true);
  const [roofG, glassG] = splitByNormal(ghGeo, (n, c) => {
    if (c.y < gh[0][1] + 0.03 && Math.abs(n.y) > 0.5) return -1; // floor of the glasshouse: drop (it would tint the view)
    return Math.abs(n.y) > 0.88 && c.y > topY - 0.12 ? 1 : 0;
  });
  body.add(new THREE.Mesh(roofG, spec.open ? glass : paint));
  const glassMesh = new THREE.Mesh(glassG, glass);
  glassMesh.renderOrder = 2;
  body.add(glassMesh);

  // ---- pillars
  const ghHalfAt = (z: number, y: number) => {
    const h = clamp((y - gh[0][1]) / Math.max(0.01, topY - gh[0][1]), 0, 1);
    return (ghWidth / 2 - 0.03) * taperAt(spec, F, R, z) * (1 - spec.tumble * h * h);
  };
  const roofFront = ghPts.reduce((b, p) => (p.y > topY - 0.03 && p.x > b.x ? p : b), new THREE.Vector2(-99, 0));
  const roofRear = ghPts.reduce((b, p) => (p.y > topY - 0.03 && p.x < b.x ? p : b), new THREE.Vector2(99, 0));
  const beam = (a: THREE.Vector3, b: THREE.Vector3, t: number, mat: THREE.Material) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(t, t, a.distanceTo(b)), mat);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.lookAt(b);
    m.updateMatrix();
    body.add(m);
  };
  const cowl = gh[0], last = gh[gh.length - 1];
  for (const sx of [-1, 1]) {
    beam(v3(sx * ghHalfAt(cowl[0], cowl[1]), cowl[1], cowl[0]), v3(sx * ghHalfAt(roofFront.x, roofFront.y), roofFront.y - 0.02, roofFront.x), 0.05, spec.open ? trim : paint);
    if (spec.open) continue;
    beam(v3(sx * ghHalfAt(last[0], last[1]), last[1], last[0]), v3(sx * ghHalfAt(roofRear.x, roofRear.y), roofRear.y - 0.02, roofRear.x), 0.09, paint);
    if (def.style === 'hatch' || def.style === 'sedan' || def.style === 'muscle') {
      const bz = (roofFront.x + roofRear.x) / 2 - 0.15, by0 = gh[0][1] + 0.03;
      beam(v3(sx * ghHalfAt(bz, by0), by0, bz), v3(sx * ghHalfAt(bz, topY - 0.02), topY - 0.03, bz), 0.07, trim);
    }
  }

  // ---- wheel wells + underbody
  for (const z of [fz, -fz]) {
    const g = new THREE.CylinderGeometry(archR - 0.01, archR - 0.01, W * 0.92, 20, 1, true);
    g.rotateZ(Math.PI / 2);
    add(g, liner, 0, yw, z);
  }
  add(new THREE.BoxGeometry(W * 0.86, 0.06, L * 0.9), trim, 0, sill + 0.03, 0);

  // ---- lamps, grille, mirrors, exhausts, plate
  // the extrusion bevel pushes the real surface ~9 cm beyond the profile line
  const SZ = (y: number, front: boolean) => surfaceZ(top, y, front) + (front ? 0.085 : -0.085);
  const lampZ = SZ(lampY, true);
  const tailZ = SZ(tailLampY, false);
  const lampHalf = hw * taperAt(spec, F, R, lampZ - 0.1);
  for (const sx of [-1, 1]) {
    const lens = new THREE.SphereGeometry(0.15, 18, 10);
    lens.scale(1.45, 0.48, 0.6);
    const lxp = sx * Math.max(0.25, lampHalf - 0.34);
    add(lens, head, lxp, lampY, SZ(lampY, true) - 0.05, -0.2, sx * 0.35);
    add(new THREE.BoxGeometry(0.06, 0.05, 0.02), new THREE.MeshStandardMaterial({ color: '#ffb02e', emissive: '#ff9a1a', emissiveIntensity: 0.6 }), sx * (Math.abs(lxp) + 0.26), lampY - 0.02, SZ(lampY - 0.02, true) - 0.12, 0, sx * 0.6);
    add(new THREE.BoxGeometry(0.44, 0.085, 0.05), brake, sx * (hw * taperAt(spec, F, R, tailZ + 0.1) - 0.32), tailLampY, tailZ + 0.015);
    const cz = cowl[0] - 0.14, cy = cowl[1] + 0.1;
    const mx = sx * (ghHalfAt(cz, cy) + 0.2);
    add(new THREE.BoxGeometry(0.2, 0.025, 0.05), trim, sx * (ghHalfAt(cz, cy) + 0.08), cy - 0.03, cz);
    add(new THREE.BoxGeometry(0.12, 0.09, 0.15), paint, mx, cy, cz - 0.02);
    add(new THREE.BoxGeometry(0.1, 0.075, 0.01), chrome, mx, cy, cz - 0.1);
    if (def.style !== 'future') {
      const ex = new THREE.CylinderGeometry(0.045, 0.05, 0.24, 12, 1, true); ex.rotateX(Math.PI / 2);
      add(ex, chrome, sx * (def.style === 'muscle' ? hw - 0.38 : 0.26), sill + 0.07, R + 0.06);
    }
  }
  const grilleY = lampY - 0.1;
  add(new THREE.BoxGeometry(Math.max(0.5, lampHalf * 0.9), 0.1, 0.05), trim, 0, grilleY, SZ(grilleY, true) - 0.02);
  const intakeY = sill + 0.11;
  add(new THREE.BoxGeometry(W * 0.62, 0.08, 0.06), trim, 0, intakeY, SZ(intakeY, true) - 0.03);
  const plateY = tailLampY - 0.17;
  add(new THREE.BoxGeometry(0.42, 0.11, 0.012), new THREE.MeshStandardMaterial({ color: '#f3f1e8', roughness: 0.6 }), 0, plateY, SZ(plateY, false) - 0.006);

  // ---- style extras
  const deckY = (z: number) => { let best = -9; for (const p of splinePts(top, 200)) if (Math.abs(p.x - z) < 0.05) best = Math.max(best, p.y); return best; };
  const wing = (span: number, chord: number, y: number, z: number, baseY: number) => {
    const s = new THREE.Shape();
    s.moveTo(0, 0); s.quadraticCurveTo(chord * 0.4, 0.05, chord, 0.012); s.lineTo(chord, -0.008); s.quadraticCurveTo(chord * 0.4, -0.015, 0, 0);
    const g = new THREE.ExtrudeGeometry(s, { depth: span, bevelEnabled: false });
    g.translate(-chord / 2, 0, -span / 2); g.rotateY(Math.PI / 2);
    add(g, trim, 0, y, z, 0, Math.PI);
    for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.03, Math.max(0.05, y - baseY), 0.12), trim, sx * span * 0.32, (y + baseY) / 2, z);
    for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.02, 0.14, chord * 0.95), paint, sx * span / 2, y + 0.02, z);
  };
  switch (def.style) {
    case 'coupe': add(new THREE.BoxGeometry(W * 0.7, 0.03, 0.2), paint, 0, deckY(R + 0.25) + 0.035, R + 0.22, -0.2); break;
    case 'muscle':
      add(new THREE.BoxGeometry(0.62, 0.1, 1.0), paint, 0, deckY(F - 1.2) + 0.03, F - 1.2);
      add(new THREE.BoxGeometry(0.5, 0.06, 0.04), trim, 0, deckY(F - 1.2) + 0.06, F - 0.71);
      add(new THREE.BoxGeometry(W * 1.0, 0.1, 0.1), chrome, 0, sill + 0.12, F + 0.02);
      add(new THREE.BoxGeometry(W * 1.0, 0.1, 0.1), chrome, 0, sill + 0.14, R - 0.02);
      break;
    case 'super':
      wing(W * 0.92, 0.42, deckY(R + 0.35) + 0.24, R + 0.32, deckY(R + 0.35));
      for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.05, 0.18, 0.7), trim, sx * (hw * taperAt(spec, F, R, -0.3) - 0.02), yw + 0.18, -0.35);
      break;
    case 'hatch':
      add(new THREE.BoxGeometry(W * 0.72, 0.035, 0.24), paint, 0, topY + 0.03, roofRear.x - 0.05, 0.12);
      add(new THREE.BoxGeometry(1.05, 0.05, 1.0), satin, 0, topY + 0.07, (roofFront.x + roofRear.x) / 2);
      for (const sx of [-0.36, 0.36]) add(new THREE.CylinderGeometry(0.1, 0.1, 0.07, 16).rotateX(Math.PI / 2), head, sx, grilleY - 0.04, SZ(grilleY - 0.04, true) + 0.02);
      for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.03, 0.18, 0.3), trim, sx * (hw - 0.12), sill - 0.02, R + 0.38);
      break;
    case 'proto':
      wing(W * 1.02, 0.5, deckY(R + 0.3) + 0.3, R + 0.35, deckY(R + 0.3));
      add(new THREE.BoxGeometry(0.05, 0.4, 1.4), paint, 0, deckY(-1.1) + 0.14, -1.15);
      add(new THREE.BoxGeometry(W * 1.06, 0.03, 0.35), trim, 0, sill + 0.02, F - 0.1);
      break;
    case 'sedan': add(new THREE.BoxGeometry(W * 0.55, 0.035, 0.16), trim, 0, deckY(R + 0.3) + 0.03, R + 0.2); break;
    case 'future': {
      const glow = new THREE.MeshStandardMaterial({ color: '#22e1ff', emissive: '#22e1ff', emissiveIntensity: 1.8 });
      for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.03, 0.035, L * 0.72), glow, sx * (hw - 0.05), sill + 0.1, 0);
      add(new THREE.BoxGeometry(W * 0.62, 0.03, 0.03), glow, 0, lampY + 0.05, SZ(lampY + 0.05, true) - 0.01);
      add(new THREE.BoxGeometry(W * 0.75, 0.03, 0.03), glow, 0, tailLampY + 0.06, SZ(tailLampY + 0.06, false) + 0.01);
      wing(W * 0.96, 0.4, deckY(R + 0.3) + 0.12, R + 0.3, deckY(R + 0.3));
      break;
    }
  }

  // ================================================================ interior
  const eyeX = spec.seats === 1 ? 0 : hw * 0.36;
  const eyeY = topY - (spec.open ? 0.1 : 0.15);
  const eyeZ = Math.min(roofFront.x - 0.3, cowl[0] - 0.95);
  const cockpit = v3(eyeX, eyeY, eyeZ);
  const beltY = cowl[1];
  const inner = ghWidth / 2 * taperAt(spec, F, R, eyeZ) - 0.06;
  const floorY = sill + 0.14;
  // tub: door cards, floor, firewall, rear bulkhead, headliner
  for (const sx of [-1, 1]) add(new THREE.PlaneGeometry(2.0, beltY + 0.06 - floorY), cabin, sx * (hw * spec.ghW - 0.07), (beltY + 0.06 + floorY) / 2, eyeZ - 0.1, 0, sx * Math.PI / 2);
  add(new THREE.PlaneGeometry(hw * 2 - 0.2, 2.0), cabin, 0, floorY, eyeZ - 0.1, -Math.PI / 2);
  add(new THREE.PlaneGeometry(hw * 2 - 0.2, beltY - floorY), cabin, 0, (beltY + floorY) / 2, cowl[0] - 0.02, 0, Math.PI);
  add(new THREE.PlaneGeometry(hw * 2 - 0.2, topY - floorY), cabin, 0, (topY + floorY) / 2, eyeZ - 0.75);
  if (!spec.open) add(new THREE.PlaneGeometry(inner * 1.8, Math.max(0.2, roofFront.x - roofRear.x) * 0.95), cabin, 0, topY - 0.03, (roofFront.x + roofRear.x) / 2, Math.PI / 2);
  // interior door tops: a trimmed sill over the painted shoulder, so the cabin reads as a cabin
  {
    const x0 = hw * spec.ghW - 0.08, x1 = hw * taperAt(spec, F, R, cowl[0]) - 0.04;
    const zc0 = cowl[0] + 0.02, zc1 = gh[gh.length - 1][0] + 0.1;
    for (const sx of [-1, 1]) add(new THREE.BoxGeometry(Math.max(0.05, x1 - x0), 0.05, zc0 - zc1), cabin, sx * (x0 + x1) / 2, beltY + 0.07, (zc0 + zc1) / 2);
  }
  for (const sx of [-1, 1]) {
    const dx = sx * (hw * spec.ghW - 0.08);
    add(new THREE.BoxGeometry(0.02, 0.025, 1.4), accent, dx, beltY - 0.05, eyeZ + 0.05);
    add(new THREE.BoxGeometry(0.09, 0.05, 0.45), leather, dx - sx * 0.04, beltY - 0.22, eyeZ - 0.02);
  }

  // dashboard + binnacle
  const dashZ = Math.min(cowl[0] - 0.1, eyeZ + 0.85);
  const dashTop = beltY + 0.07;
  const dash = new THREE.Shape();
  dash.moveTo(0, -0.26); dash.lineTo(0.42, -0.26); dash.quadraticCurveTo(0.46, 0.0, 0.25, 0.0); dash.lineTo(-0.02, -0.02); dash.closePath();
  const dashW = 2 * (hw * spec.ghW + 0.04);
  const dg = new THREE.ExtrudeGeometry(dash, { depth: dashW, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2 });
  dg.translate(0, 0, -dashW / 2); dg.rotateY(-Math.PI / 2);
  add(dg, trim, 0, dashTop, dashZ - 0.3);
  const binn = new THREE.CylinderGeometry(0.2, 0.2, 0.18, 20, 1, true, -Math.PI / 2, Math.PI);
  binn.rotateX(Math.PI / 2); binn.scale(1.25, 0.55, 1);
  add(binn, trim, eyeX, dashTop + 0.0, dashZ - 0.36);

  // gauges facing the driver's eye
  const gaugeY = dashTop - 0.06, gaugeZ = dashZ - 0.35;
  const maxKmh = Math.ceil((def.topSpeed * 3.6 * 1.15) / 40) * 40;
  const rpmMax = Math.ceil(def.redline / 1000 + 1) * 1000;
  const face = (label: string, max: number, step: number, red?: number) => canvasTex(256, 256, (g) => {
    g.fillStyle = '#0d0f14'; g.beginPath(); g.arc(128, 128, 126, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#c9ccd2'; g.lineWidth = 4; g.beginPath(); g.arc(128, 128, 121, 0, Math.PI * 2); g.stroke();
    if (red) { g.strokeStyle = '#e8331f'; g.lineWidth = 12; g.beginPath(); g.arc(128, 128, 104, DIAL_A0 + DIAL_SWEEP * (red / max), DIAL_A0 + DIAL_SWEEP); g.stroke(); }
    g.fillStyle = '#f2f2f2'; g.strokeStyle = '#f2f2f2'; g.font = 'bold 21px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let v = 0; v <= max + 1e-6; v += step / 2) {
      const a = DIAL_A0 + DIAL_SWEEP * (v / max), major = Math.abs(v / step - Math.round(v / step)) < 1e-6;
      g.lineWidth = major ? 4 : 2;
      g.beginPath(); g.moveTo(128 + Math.cos(a) * (major ? 92 : 101), 128 + Math.sin(a) * (major ? 92 : 101)); g.lineTo(128 + Math.cos(a) * 113, 128 + Math.sin(a) * 113); g.stroke();
      if (major) g.fillText(String(Math.round(max > 50 ? v : v)), 128 + Math.cos(a) * 72, 128 + Math.sin(a) * 72);
    }
    g.font = 'italic bold 16px Arial'; g.fillStyle = '#ffd23a'; g.fillText(label, 128, 182);
  });
  const eye = v3(eyeX, eyeY, eyeZ);
  const mkGauge = (x: number, tex: THREE.Texture | null, size: number) => {
    const grp = new THREE.Group();
    grp.position.set(x, gaugeY, gaugeZ);
    grp.lookAt(eye); // +Z toward the eye
    const faceM = new THREE.Mesh(new THREE.CircleGeometry(size, 32), new THREE.MeshBasicMaterial({ map: tex ?? undefined, color: tex ? '#ffffff' : '#111111' }));
    grp.add(faceM);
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
    add(new THREE.BoxGeometry(0.22, 0.28, 0.12), trim, 0, dashTop - 0.14, dashZ - 0.34);
    add(new THREE.BoxGeometry(0.15, 0.07, 0.01), new THREE.MeshBasicMaterial({ color: def.style === 'future' ? '#22e1ff' : '#3a6a8a' }), 0, dashTop - 0.08, dashZ - 0.405);
    add(new THREE.BoxGeometry(0.2, 0.16, 0.8), trim, 0, floorY + 0.08, eyeZ + 0.1);
    add(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 8), chrome, 0, floorY + 0.23, eyeZ + 0.18, 0.25);
    add(new THREE.SphereGeometry(0.028, 12, 8), leather, 0, floorY + 0.31, eyeZ + 0.2);
  }
  const seatXs = spec.seats === 1 ? [0] : [eyeX, -eyeX];
  for (const sx of seatXs) {
    const sy = floorY + 0.12;
    add(new THREE.BoxGeometry(0.46, 0.1, 0.48), leather, sx, sy, eyeZ - 0.02);
    for (const bx of [-0.2, 0.2]) add(new THREE.BoxGeometry(0.07, 0.14, 0.46), leather, sx + bx, sy + 0.06, eyeZ - 0.02);
    add(new THREE.BoxGeometry(0.46, 0.6, 0.09), leather, sx, sy + 0.32, eyeZ - 0.3, -0.2);
    for (const bx of [-0.2, 0.2]) add(new THREE.BoxGeometry(0.07, 0.5, 0.13), leather, sx + bx, sy + 0.3, eyeZ - 0.27, -0.2);
    add(new THREE.BoxGeometry(0.24, 0.15, 0.08), leather, sx, sy + 0.68, eyeZ - 0.4, -0.2);
  }

  // steering wheel
  const steering = new THREE.Group();
  const swPos = v3(eyeX, eyeY - 0.38, eyeZ + 0.44);
  const swMount = new THREE.Group();
  swMount.position.copy(swPos);
  swMount.lookAt(v3(eyeX, eyeY - 0.1, eyeZ));
  swMount.add(steering);
  steering.add(new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.017, 10, 40), leather));
  for (const a of [-Math.PI / 2, 0, Math.PI]) {
    const sp = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.026, 0.012), satin);
    sp.position.set(Math.cos(a) * 0.08, Math.sin(a) * 0.08, 0); sp.rotation.z = a;
    steering.add(sp);
  }
  steering.add(new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.04, 16).rotateX(Math.PI / 2), trim));
  const mark = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.022, 0.02), new THREE.MeshBasicMaterial({ color: '#ffd23a' }));
  mark.position.set(0, 0.165, 0);
  steering.add(mark);
  dynamic.add(swMount);
  const colLen = 0.35;
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, colLen, 10).rotateX(Math.PI / 2), trim);
  col.position.copy(swPos); col.lookAt(v3(eyeX, eyeY - 0.1, eyeZ)); col.translateZ(-colLen / 2 - 0.02);
  body.add(col);

  // driver
  const suit = new THREE.MeshStandardMaterial({ color: '#d63a22', roughness: 0.7 });
  add(new THREE.BoxGeometry(0.38, 0.5, 0.24), suit, eyeX, eyeY - 0.43, eyeZ - 0.14, -0.18);
  for (const sx of [-1, 1]) {
    const sh = v3(eyeX + sx * 0.2, eyeY - 0.25, eyeZ - 0.1), hand = v3(eyeX + sx * 0.15, swPos.y + 0.02, swPos.z - 0.03);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, sh.distanceTo(hand), 8).rotateX(Math.PI / 2), suit);
    arm.position.copy(sh).add(hand).multiplyScalar(0.5); arm.lookAt(hand);
    body.add(arm);
  }
  const driverHead = new THREE.Group();
  driverHead.add(new THREE.Mesh(new THREE.SphereGeometry(0.135, 18, 14), new THREE.MeshPhysicalMaterial({ color: '#f2f2f2', clearcoat: 1, roughness: 0.3 })));
  const visor = new THREE.Mesh(new THREE.SphereGeometry(0.139, 18, 10, -0.95, 1.9, 1.15, 0.65), new THREE.MeshStandardMaterial({ color: '#101820', metalness: 0.9, roughness: 0.1 }));
  visor.rotation.y = Math.PI / 2;
  driverHead.add(visor);
  const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.137, 0.012, 6, 30, Math.PI), suit);
  stripe.rotation.y = Math.PI / 2;
  driverHead.add(stripe);
  driverHead.position.copy(cockpit).add(v3(0, 0.02, -0.06));
  dynamic.add(driverHead);

  // rear-view mirror (closed cars)
  let mirror: CarVisual['mirror'] = null;
  if (!spec.open && typeof document !== 'undefined') {
    const target = new THREE.WebGLRenderTarget(256, 80);
    target.texture.colorSpace = THREE.SRGBColorSpace;
    const mcam = new THREE.PerspectiveCamera(30, 256 / 80, 1.8, 1500);
    const my = topY - 0.09, mz = Math.min(roofFront.x - 0.04, eyeZ + 0.62);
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
  const rimsMat = new THREE.MeshStandardMaterial({ color: ws.color, metalness: 0.9, roughness: 0.25 });
  const tyreTex = canvasTex(64, 256, (g) => {
    g.fillStyle = '#1a1a1a'; g.fillRect(0, 0, 64, 256);
    g.fillStyle = '#0c0c0c'; for (let y = 0; y < 256; y += 16) { g.fillRect(10, y, 18, 8); g.fillRect(36, y + 8, 18, 8); }
  });
  if (tyreTex) { tyreTex.wrapS = tyreTex.wrapT = THREE.RepeatWrapping; tyreTex.repeat.set(1, 4); }
  const tyreMat = new THREE.MeshStandardMaterial({ color: '#ffffff', map: tyreTex ?? undefined, roughness: 0.92 });
  const tw = def.style === 'proto' || def.style === 'super' ? 0.33 : def.style === 'muscle' ? 0.3 : 0.27;
  const tyreGeo = tyreGeometry(r, tw);
  const caliperMat = new THREE.MeshStandardMaterial({ color: def.style === 'super' || def.style === 'proto' ? '#ffcf3f' : '#c81e1e', roughness: 0.4, metalness: 0.3 });
  const discMat = new THREE.MeshStandardMaterial({ color: '#8b8e94', metalness: 0.9, roughness: 0.35 });
  const wheels: CarVisual['wheels'] = [];
  for (const [x, z] of [[def.track / 2, fz], [-def.track / 2, fz], [def.track / 2, -fz], [-def.track / 2, -fz]] as [number, number][]) {
    const pivot = new THREE.Group();
    pivot.position.set(x, yw, z);
    const side = Math.sign(x); // +1 = left (+X)
    const spin = new THREE.Group();
    spin.add(new THREE.Mesh(tyreGeo, tyreMat));
    const rimMesh = new THREE.Mesh(rimGeometry(r, tw, ws.id === 'dish'), ws.id === 'black' ? trim : rimsMat);
    rimMesh.scale.x = side;
    spin.add(rimMesh);
    if (ws.id !== 'dish') {
      const n = ws.id === 'gold' ? 10 : 5;
      for (let i = 0; i < n; i++) {
        const holder = new THREE.Group();
        holder.rotation.x = (i / n) * Math.PI * 2;
        const sp = new THREE.Mesh(new THREE.BoxGeometry(0.035, r * 0.6, ws.id === 'gold' ? 0.03 : 0.065), ws.id === 'black' ? trim : rimsMat);
        sp.position.set(side * tw * 0.22, r * 0.32, 0);
        holder.add(sp);
        spin.add(holder);
      }
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.13, r * 0.13, 0.04, 10).rotateZ(Math.PI / 2), chrome);
    hub.position.x = side * tw * 0.28;
    spin.add(hub);
    pivot.add(spin);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r * 0.55, 0.03, 24).rotateZ(Math.PI / 2), discMat);
    disc.position.x = -side * 0.03;
    pivot.add(disc);
    const cal = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.1), caliperMat);
    cal.position.set(side * 0.0, r * 0.38, z > 0 ? -0.09 : 0.09);
    pivot.add(cal);
    root.add(pivot);
    wheels.push({ pivot, spin, baseY: yw });
  }

  // merge static parts; moving parts (instruments, wheel, head, mirror) stay separate
  const merged = mergeStatic(body);
  body.clear(); body.add(...merged.children); body.add(dynamic);
  for (const w of wheels) { const m = mergeStatic(w.spin); w.spin.clear(); w.spin.add(...m.children); }
  root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = m.material !== glass && !(m.material as THREE.MeshBasicMaterial).isMeshBasicMaterial; m.receiveShadow = true; } });

  const headlights = new THREE.Group();
  for (const sx of [-1, 1]) {
    const Ls = new THREE.SpotLight('#fff4dc', 0, 90, 0.42, 0.55, 1.2);
    Ls.position.set(sx * Math.max(0.25, lampHalf - 0.32), lampY, lampZ);
    Ls.target.position.set(sx * 1.2, yw - 1.2, lampZ + 25);
    headlights.add(Ls, Ls.target);
  }
  headlights.visible = false;
  root.add(headlights);

  const hood = v3(0, cowl[1] + 0.3, cowl[0] - 0.1);
  return { root, body, wheels, paint, rims: rimsMat, brakeLights: brake, cockpit, hood, headlights, headMat: head, steering, speedNeedle, rpmNeedle, gearDisplay, driverHead, mirror, maxGaugeSpeed: maxKmh / 3.6, rpmMax };
}

/** Animate cockpit instruments. */
export function updateCockpit(v: CarVisual, steerAngle: number, speed: number, rpm: number, gear: string) {
  v.steering.rotation.z = -steerAngle * 7.5;
  // needle points +Y at rest; rotating by φ about the face normal (toward the viewer) turns it
  // counter-clockwise on screen, while the dial is drawn clockwise from +X in canvas space
  const ang = (frac: number) => -(DIAL_A0 + DIAL_SWEEP * frac) + Math.PI * 1.5 - Math.PI;
  v.speedNeedle.rotation.z = ang(clamp(Math.abs(speed) / v.maxGaugeSpeed, 0, 1));
  v.rpmNeedle.rotation.z = ang(clamp(rpm / v.rpmMax, 0, 1));
  v.gearDisplay.set(gear);
}

export function dentCar(v: CarVisual, worldPoint: THREE.Vector3, strength: number) {
  const local = v.body.worldToLocal(worldPoint.clone());
  const radius = 0.55 + strength * 0.5;
  const depth = Math.min(0.16, 0.05 + strength * 0.08);
  v.body.children.forEach((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.material !== v.paint) return; // only painted panels deform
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
      dir.set(-p.x, -0.35 * Math.sign(p.y), -p.z * 0.3).normalize();
      p.addScaledVector(dir, depth * f * f * (0.7 + Math.random() * 0.6));
      const ox = orig[i * 3], oy = orig[i * 3 + 1], oz = orig[i * 3 + 2];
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
  v.paint.roughness = 0.32;
  v.paint.clearcoatRoughness = 0.06;
}

export function disposeCar(v: CarVisual) {
  v.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) { m.geometry.dispose(); (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => { (x as any).map?.dispose?.(); x.dispose(); }); }
  });
  v.mirror?.target.dispose();
}
