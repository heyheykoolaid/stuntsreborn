/**
 * Procedural vehicle models. Each body style is a side profile (extruded and
 * bevelled) plus a glasshouse profile, wheels, lights and style-specific parts,
 * so every car has a distinct silhouette without any external assets.
 */
import * as THREE from 'three';
import { BodyStyle, VehicleDef, WHEEL_STYLES } from './VehicleDefs';
import { mergeStatic } from '../track/TrackBuilder';

interface Profile { body: [number, number][]; glass: [number, number][]; glassInset: number; bodyInset?: number }

// side profiles in (z, y) — z forward (+ = nose), y up from the wheel-centre line
const PROFILES: Record<BodyStyle, Profile> = {
  coupe: {
    body: [[-2.15, -0.12], [-2.2, 0.28], [-2.0, 0.5], [-1.2, 0.56], [0.9, 0.52], [1.9, 0.36], [2.2, 0.18], [2.2, -0.12]],
    glass: [[-1.55, 0.52], [-0.9, 0.98], [0.15, 1.0], [0.85, 0.54]], glassInset: 0.14,
  },
  muscle: {
    body: [[-2.45, -0.14], [-2.5, 0.42], [-2.3, 0.58], [-1.3, 0.6], [1.0, 0.6], [2.35, 0.56], [2.5, 0.36], [2.48, -0.14]],
    glass: [[-1.5, 0.6], [-0.75, 1.06], [0.4, 1.06], [1.05, 0.6]], glassInset: 0.16,
  },
  super: {
    body: [[-2.3, -0.12], [-2.35, 0.36], [-2.1, 0.5], [-1.0, 0.56], [0.6, 0.48], [1.9, 0.26], [2.3, 0.08], [2.3, -0.12]],
    glass: [[-1.3, 0.54], [-0.5, 0.86], [0.25, 0.86], [1.25, 0.4]], glassInset: 0.18,
  },
  hatch: {
    body: [[-1.95, -0.12], [-2.0, 0.55], [-1.85, 0.66], [0.9, 0.6], [1.75, 0.46], [2.0, 0.28], [2.0, -0.12]],
    glass: [[-1.9, 0.64], [-1.65, 1.16], [0.3, 1.18], [1.0, 0.6]], glassInset: 0.13,
  },
  proto: {
    body: [[-2.25, -0.16], [-2.3, 0.5], [-1.9, 0.52], [-0.6, 0.4], [1.2, 0.26], [2.25, 0.02], [2.25, -0.16]],
    glass: [[-0.65, 0.42], [-0.3, 0.72], [0.35, 0.7], [0.7, 0.36]], glassInset: 0.42,
  },
  sedan: {
    body: [[-2.5, -0.12], [-2.5, 0.48], [-2.25, 0.62], [-1.5, 0.64], [1.2, 0.62], [2.3, 0.5], [2.5, 0.3], [2.5, -0.12]],
    glass: [[-1.95, 0.64], [-1.2, 1.14], [0.55, 1.14], [1.25, 0.64]], glassInset: 0.14,
  },
  future: {
    body: [[-2.2, -0.1], [-2.25, 0.3], [-1.6, 0.66], [0.2, 0.7], [1.6, 0.42], [2.2, 0.06], [2.2, -0.1]],
    glass: [[-0.9, 0.68], [-0.35, 0.98], [0.5, 0.96], [1.25, 0.5]], glassInset: 0.3,
  },
};

export interface CarVisual {
  root: THREE.Group;           // positioned at the physics body
  body: THREE.Group;           // gets a little extra roll/pitch for feel
  wheels: { pivot: THREE.Group; spin: THREE.Group; baseY: number }[];
  paint: THREE.MeshStandardMaterial;
  rims: THREE.MeshStandardMaterial;
  brakeLights: THREE.MeshStandardMaterial;
  cockpit: THREE.Vector3;      // camera anchor for cockpit view
  hood: THREE.Vector3;
  headlights: THREE.Group;     // spot lights, only switched on for night tracks
  headMat: THREE.MeshStandardMaterial;
}

/**
 * Dent the body around a world-space impact point. Vertices near the hit are
 * pushed toward the car's centre; originals are kept so restart can repair.
 */
export function dentCar(v: CarVisual, worldPoint: THREE.Vector3, strength: number) {
  const local = v.body.worldToLocal(worldPoint.clone());
  const radius = 0.55 + strength * 0.5;
  const depth = Math.min(0.16, 0.05 + strength * 0.08);
  v.body.children.forEach((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const pos = m.geometry.getAttribute('position') as THREE.BufferAttribute;
    if (!m.userData.orig) m.userData.orig = Float32Array.from(pos.array as Float32Array);
    const orig: Float32Array = m.userData.orig;
    const p = new THREE.Vector3(), dir = new THREE.Vector3();
    let changed = false;
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      const d = p.distanceTo(local);
      if (d > radius) continue;
      const f = 1 - d / radius;
      dir.set(-p.x, -0.35 * Math.sign(p.y), -p.z * 0.3).normalize();
      p.addScaledVector(dir, depth * f * f * (0.7 + Math.random() * 0.6));
      // never more than 0.28 m from the factory shape
      const ox = orig[i * 3], oy = orig[i * 3 + 1], oz = orig[i * 3 + 2];
      const off = new THREE.Vector3(p.x - ox, p.y - oy, p.z - oz);
      if (off.length() > 0.28) off.setLength(0.28);
      pos.setXYZ(i, ox + off.x, oy + off.y, oz + off.z);
      changed = true;
    }
    if (changed) { pos.needsUpdate = true; m.geometry.computeVertexNormals(); }
  });
  v.paint.roughness = Math.min(0.75, v.paint.roughness + 0.04 * strength);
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
  v.paint.roughness = 0.28;
}

function extrudeProfile(pts: [number, number][], width: number, bevel: number) {
  const shape = new THREE.Shape();
  pts.forEach(([z, y], i) => (i ? shape.lineTo(z, y) : shape.moveTo(z, y)));
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 4 });
  // shape (x=z_forward, y=up) extruded along +Z → rotate so extrusion is across the car (X)
  g.translate(0, 0, -(width - bevel * 2) / 2);
  g.rotateY(-Math.PI / 2);
  g.computeVertexNormals();
  return g;
}

export function buildCar(def: VehicleDef, paintColor?: string, wheelStyle = 'spoke'): CarVisual {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const prof = PROFILES[def.style];
  const paint = new THREE.MeshStandardMaterial({ color: paintColor ?? def.defaultPaint, metalness: 0.55, roughness: 0.28, envMapIntensity: 1.2 });
  const dark = new THREE.MeshStandardMaterial({ color: '#16181c', roughness: 0.6, metalness: 0.2 });
  const glass = new THREE.MeshStandardMaterial({ color: '#10161f', roughness: 0.08, metalness: 0.9, envMapIntensity: 1.6 });
  const chrome = new THREE.MeshStandardMaterial({ color: '#d0d4da', roughness: 0.2, metalness: 1.0 });
  const head = new THREE.MeshStandardMaterial({ color: '#fffbe8', emissive: '#fff6d0', emissiveIntensity: 0.9 });
  const brake = new THREE.MeshStandardMaterial({ color: '#5a0a0a', emissive: '#ff1a1a', emissiveIntensity: 0.4 });

  // body sits so the wheel centre line is at y = -(suspension travel) from the physics origin
  const rideY = -0.02 - def.suspRest * 0.8;
  const yOff = rideY;
  const W = def.width;
  const bodyMesh = new THREE.Mesh(extrudeProfile(prof.body, W, 0.12), paint);
  bodyMesh.position.y = yOff;
  body.add(bodyMesh);
  const gw = W - prof.glassInset * 2;
  const glassMesh = new THREE.Mesh(extrudeProfile(prof.glass, gw, 0.07), glass);
  glassMesh.position.y = yOff;
  body.add(glassMesh);
  // roof cap (paint over the glasshouse top) for closed cars
  if (def.style !== 'proto') {
    const g = prof.glass;
    const roof: [number, number][] = [[g[1][0] + 0.12, g[1][1] - 0.04], [g[1][0] + 0.05, g[1][1] + 0.02], [g[2][0] - 0.02, g[2][1] + 0.02], [g[2][0] + 0.06, g[2][1] - 0.05]];
    const roofMesh = new THREE.Mesh(extrudeProfile(roof, gw + 0.02, 0.03), paint);
    roofMesh.position.y = yOff;
    body.add(roofMesh);
  }
  // lower body / sills in dark trim
  const sill = new THREE.Mesh(new THREE.BoxGeometry(W * 0.98, 0.18, def.length * 0.92), dark);
  sill.position.set(0, yOff - 0.06, 0);
  body.add(sill);

  const front = prof.body.reduce((m, p) => Math.max(m, p[0]), -9);
  const rear = prof.body.reduce((m, p) => Math.min(m, p[0]), 9);
  // lights
  for (const sx of [-1, 1]) {
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.08), head);
    h.position.set(sx * (W / 2 - 0.35), yOff + 0.22, front + 0.02);
    body.add(h);
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.12, 0.08), brake);
    b.position.set(sx * (W / 2 - 0.33), yOff + 0.3, rear - 0.02);
    body.add(b);
  }
  // grille
  const grille = new THREE.Mesh(new THREE.BoxGeometry(W * 0.45, 0.14, 0.06), dark);
  grille.position.set(0, yOff + 0.12, front + 0.03);
  body.add(grille);

  // style extras
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => { const o = new THREE.Mesh(g, m); o.position.set(x, yOff + y, z); body.add(o); return o; };
  switch (def.style) {
    case 'coupe':
      add(new THREE.BoxGeometry(W * 0.8, 0.05, 0.3), dark, 0, 0.62, rear + 0.25);
      break;
    case 'muscle':
      add(new THREE.BoxGeometry(0.6, 0.12, 1.2), dark, 0, 0.66, 1.3); // hood scoop
      for (const sx of [-0.25, 0.25]) add(new THREE.BoxGeometry(0.16, 0.02, def.length * 0.98), new THREE.MeshStandardMaterial({ color: '#f2f2f2', roughness: 0.4 }), sx, 0.61, 0);
      add(new THREE.BoxGeometry(W * 1.02, 0.12, 0.12), chrome, 0, 0.0, front + 0.06);
      add(new THREE.BoxGeometry(W * 1.02, 0.12, 0.12), chrome, 0, 0.0, rear - 0.06);
      break;
    case 'super': {
      add(new THREE.BoxGeometry(W * 0.95, 0.05, 0.42), dark, 0, 0.78, rear + 0.3);
      for (const sx of [-0.6, 0.6]) add(new THREE.BoxGeometry(0.06, 0.26, 0.12), dark, sx, 0.62, rear + 0.32);
      for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.1, 0.24, 0.9), dark, sx * (W / 2 + 0.01), 0.22, -0.2);
      break;
    }
    case 'hatch':
      add(new THREE.BoxGeometry(W * 0.85, 0.05, 0.3), paint, 0, 1.18, rear + 0.2);
      add(new THREE.BoxGeometry(1.0, 0.06, 1.2), dark, 0, 1.2, -0.5); // roof rack
      for (const sx of [-0.35, 0.35]) add(new THREE.BoxGeometry(0.26, 0.2, 0.08), head, sx, 0.4, front + 0.06); // rally lamps
      break;
    case 'proto': {
      add(new THREE.BoxGeometry(W * 1.05, 0.05, 0.55), dark, 0, 0.82, rear + 0.35);
      for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.05, 0.5, 0.7), paint, sx * W * 0.5, 0.6, rear + 0.4);
      add(new THREE.BoxGeometry(0.08, 0.42, 1.5), paint, 0, 0.55, rear + 1.0); // shark fin
      add(new THREE.BoxGeometry(W * 1.1, 0.04, 0.35), dark, 0, -0.05, front - 0.1); // splitter
      break;
    }
    case 'sedan':
      add(new THREE.BoxGeometry(W * 0.5, 0.04, 0.18), dark, 0, 0.66, rear + 0.15);
      break;
    case 'future': {
      const glow = new THREE.MeshStandardMaterial({ color: '#22e1ff', emissive: '#22e1ff', emissiveIntensity: 1.6 });
      for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.04, 0.05, def.length * 0.85), glow, sx * (W / 2 + 0.03), 0.12, 0);
      add(new THREE.BoxGeometry(W * 0.9, 0.04, 0.06), glow, 0, 0.32, front - 0.15);
      add(new THREE.BoxGeometry(W * 1.08, 0.05, 0.5), dark, 0, 0.78, rear + 0.3);
      break;
    }
  }

  // wheels
  const ws = WHEEL_STYLES.find((w) => w.id === wheelStyle) ?? WHEEL_STYLES[0];
  const rims = new THREE.MeshStandardMaterial({ color: ws.color, metalness: 0.9, roughness: 0.3 });
  const tyre = new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.9 });
  const r = def.wheelRadius, tw = def.style === 'proto' || def.style === 'super' ? 0.34 : 0.27;
  const tyreGeo = new THREE.CylinderGeometry(r, r, tw, 20); tyreGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(r * 0.68, r * 0.68, tw + 0.02, 16); rimGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(r * 0.14, r * 0.14, tw + 0.06, 8); hubGeo.rotateZ(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(tw + 0.04, r * 1.2, 0.07);
  const wheels: CarVisual['wheels'] = [];
  const fz = def.wheelbase / 2, tx = def.track / 2;
  for (const [x, z] of [[tx, fz], [-tx, fz], [tx, -fz], [-tx, -fz]]) {
    const pivot = new THREE.Group();
    pivot.position.set(x, -0.02 - def.suspRest * 0.8, z);
    const spin = new THREE.Group();
    spin.add(new THREE.Mesh(tyreGeo, tyre));
    const rim = new THREE.Mesh(rimGeo, ws.id === 'dish' ? rims : dark);
    spin.add(rim);
    spin.add(new THREE.Mesh(hubGeo, chrome));
    if (ws.id !== 'dish') {
      const n = ws.id === 'gold' ? 8 : 5;
      for (let i = 0; i < n; i++) { const sp = new THREE.Mesh(spokeGeo, rims); sp.rotation.x = (i / n) * Math.PI; spin.add(sp); }
    }
    pivot.add(spin);
    root.add(pivot);
    wheels.push({ pivot, spin, baseY: pivot.position.y });
  }
  // merge static parts per material: ~40 meshes → ~10 draw calls per car
  const mergedBody = mergeStatic(body);
  body.clear(); body.add(...mergedBody.children);
  for (const w of wheels) { const m = mergeStatic(w.spin); w.spin.clear(); w.spin.add(...m.children); }
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });

  const g = prof.glass;
  const cockpit = new THREE.Vector3(def.style === 'proto' ? 0.3 : 0.38, yOff + (g[1][1] + g[2][1]) / 2 - 0.12, (g[1][0] + g[2][0]) / 2 + 0.05);
  const hood = new THREE.Vector3(0, yOff + prof.body[3][1] + 0.5, front - 1.4);
  // headlights (off unless the track is at night)
  const headlights = new THREE.Group();
  for (const sx of [-1, 1]) {
    const L = new THREE.SpotLight('#fff4dc', 0, 90, 0.42, 0.55, 1.2);
    L.position.set(sx * (W / 2 - 0.35), yOff + 0.25, front);
    L.target.position.set(sx * 1.2, yOff - 1.5, front + 25);
    headlights.add(L, L.target);
  }
  headlights.visible = false;
  root.add(headlights);
  return { root, body, wheels, paint, rims, brakeLights: brake, cockpit, hood, headlights, headMat: head };
}

export function disposeCar(v: CarVisual) {
  v.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) { m.geometry.dispose(); (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => x.dispose()); }
  });
}
