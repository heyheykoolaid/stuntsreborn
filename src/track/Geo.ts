/** Small procedural geometry accumulator used by the track and scenery builders. */
import * as THREE from 'three';

export const SURF_ROAD = 0, SURF_STUNT = 1, SURF_SOLID = 2, SURF_GROUND = 3;

export class GeoAcc {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  idx: number[] = [];
  col: number[] | null = null;

  vert(p: THREE.Vector3, n: THREE.Vector3, u: number, v: number) {
    this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.uv.push(u, v);
    return this.pos.length / 3 - 1;
  }

  /** Quad a-b-c-d; flips winding so the geometric normal agrees with `n`. */
  quad(a: number, b: number, c: number, d: number, n?: THREE.Vector3) {
    let flip = false;
    if (n) {
      const P = this.pos;
      const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
      const e1x = P[b * 3] - ax, e1y = P[b * 3 + 1] - ay, e1z = P[b * 3 + 2] - az;
      const e2x = P[c * 3] - ax, e2y = P[c * 3 + 1] - ay, e2z = P[c * 3 + 2] - az;
      const cx = e1y * e2z - e1z * e2y, cy = e1z * e2x - e1x * e2z, cz = e1x * e2y - e1y * e2x;
      flip = cx * n.x + cy * n.y + cz * n.z < 0;
    }
    if (flip) this.idx.push(a, c, b, a, d, c);
    else this.idx.push(a, b, c, a, c, d);
  }

  /** Strip between two polylines with explicit normals per row. */
  strip(A: THREE.Vector3[], B: THREE.Vector3[], N: THREE.Vector3[], vCoord: number[], u0 = 0, u1 = 1, NB?: THREE.Vector3[]) {
    const base = this.pos.length / 3;
    for (let i = 0; i < A.length; i++) {
      this.vert(A[i], N[i], u0, vCoord[i]);
      this.vert(B[i], (NB ?? N)[i], u1, vCoord[i]);
    }
    for (let i = 0; i < A.length - 1; i++) {
      const a = base + i * 2, b = a + 1, c = a + 3, d = a + 2;
      this.quad(a, b, c, d, N[i]);
    }
  }

  /** Oriented box. */
  box(c: THREE.Vector3, ax: THREE.Vector3, ay: THREE.Vector3, az: THREE.Vector3, hx: number, hy: number, hz: number, uvScale = 1) {
    const faces: [THREE.Vector3, THREE.Vector3, THREE.Vector3, number, number, number][] = [
      [ax, ay, az, hx, hy, hz], [ax.clone().negate(), ay, az.clone().negate(), hx, hy, hz],
      [ay, az, ax, hy, hz, hx], [ay.clone().negate(), az, ax.clone().negate(), hy, hz, hx],
      [az, ax, ay, hz, hx, hy], [az.clone().negate(), ax, ay.clone().negate(), hz, hx, hy],
    ];
    for (const [n, u, w, hn, hu, hw] of faces) {
      const center = c.clone().addScaledVector(n, hn);
      const p = (su: number, sw: number) => center.clone().addScaledVector(u, su * hu).addScaledVector(w, sw * hw);
      const a = this.vert(p(-1, -1), n, 0, 0);
      const b = this.vert(p(1, -1), n, hu * 2 * uvScale, 0);
      const cc = this.vert(p(1, 1), n, hu * 2 * uvScale, hw * 2 * uvScale);
      const d = this.vert(p(-1, 1), n, 0, hw * 2 * uvScale);
      this.quad(a, b, cc, d, n);
    }
  }

  merge(g: THREE.BufferGeometry, m: THREE.Matrix4) {
    const base = this.pos.length / 3;
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), uv = g.getAttribute('uv');
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m); this.pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); this.nor.push(v.x, v.y, v.z);
      if (uv) this.uv.push(uv.getX(i), uv.getY(i)); else this.uv.push(0, 0);
    }
    const index = g.getIndex();
    if (index) for (let i = 0; i < index.count; i++) this.idx.push(base + index.getX(i));
    else for (let i = 0; i < p.count; i++) this.idx.push(base + i);
  }

  get empty() { return this.idx.length === 0; }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    return g;
  }
}

/** Collision soup: flat triangles with per-vertex surface type and owning piece. */
export class ColAcc {
  pos: number[] = [];
  nor: number[] = [];
  type: number[] = [];
  piece: number[] = [];

  tri(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, type: number, piece: number, na?: THREE.Vector3, nb?: THREE.Vector3, nc?: THREE.Vector3) {
    this.pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    if (!na) { na = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize(); nb = nc = na; }
    this.nor.push(na.x, na.y, na.z, nb!.x, nb!.y, nb!.z, nc!.x, nc!.y, nc!.z);
    this.type.push(type, type, type); this.piece.push(piece, piece, piece);
  }
  /** Copy all triangles of a GeoAcc slice into the collision soup. */
  fromGeo(g: GeoAcc, fromIdx: number, type: number, piece: number) {
    const P = g.pos, N = g.nor, I = g.idx;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const na = new THREE.Vector3(), nb = new THREE.Vector3(), nc = new THREE.Vector3();
    for (let i = fromIdx; i < I.length; i += 3) {
      a.fromArray(P, I[i] * 3); b.fromArray(P, I[i + 1] * 3); c.fromArray(P, I[i + 2] * 3);
      na.fromArray(N, I[i] * 3); nb.fromArray(N, I[i + 1] * 3); nc.fromArray(N, I[i + 2] * 3);
      this.tri(a, b, c, type, piece, na, nb, nc);
    }
  }
}
