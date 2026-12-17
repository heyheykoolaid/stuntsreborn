/**
 * CollisionWorld — BVH-accelerated triangle soup for the track plus an
 * analytic infinite ground plane at y = 0.
 */
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { ColAcc, SURF_GROUND, SURF_SOLID } from './Geo';

export interface RayHit { dist: number; point: THREE.Vector3; normal: THREE.Vector3; type: number; piece: number }
export interface PointHit { point: THREE.Vector3; dist: number; normal: THREE.Vector3; type: number; piece: number }

const _ray = new THREE.Ray();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();

export class CollisionWorld {
  geometry: THREE.BufferGeometry | null = null;
  bvh: MeshBVH | null = null;
  vType: Uint8Array = new Uint8Array(0);
  vPiece: Int32Array = new Int32Array(0);
  vNor: Float32Array = new Float32Array(0);
  groundY = 0;
  /** surface type reported for the ground plane (tests use SURF_ROAD for a flat road) */
  groundSurf: number = SURF_GROUND;
  private tri = new THREE.Triangle();
  private bary = new THREE.Vector3();

  constructor(col?: ColAcc) { if (col) this.set(col); }

  set(col: ColAcc) {
    if (col.pos.length === 0) { this.geometry = null; this.bvh = null; return; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(col.pos, 3));
    this.vType = Uint8Array.from(col.type);
    this.vPiece = Int32Array.from(col.piece);
    this.vNor = Float32Array.from(col.nor);
    this.bvh = new MeshBVH(g, { maxLeafSize: 8 } as any);
    this.geometry = g;
  }

  raycast(origin: THREE.Vector3, dir: THREE.Vector3, far: number, out?: RayHit): RayHit | null {
    let best: RayHit | null = null;
    if (this.bvh) {
      _ray.origin.copy(origin); _ray.direction.copy(dir);
      const h = this.bvh.raycastFirst(_ray, THREE.DoubleSide, 0, far) as any;
      if (h && h.distance <= far) {
        const vi = h.face.a as number;
        const n = h.face.normal.clone();
        if (this.vType[vi] !== SURF_SOLID) {
          // smooth (interpolated) normal so curved stunt surfaces feel continuous
          const pos = this.geometry!.getAttribute('position') as THREE.BufferAttribute;
          const ia = h.face.a, ib = h.face.b, ic = h.face.c;
          this.tri.a.fromBufferAttribute(pos, ia); this.tri.b.fromBufferAttribute(pos, ib); this.tri.c.fromBufferAttribute(pos, ic);
          this.tri.getBarycoord(h.point, this.bary);
          const N = this.vNor, b = this.bary;
          const sn = new THREE.Vector3(
            N[ia * 3] * b.x + N[ib * 3] * b.y + N[ic * 3] * b.z,
            N[ia * 3 + 1] * b.x + N[ib * 3 + 1] * b.y + N[ic * 3 + 1] * b.z,
            N[ia * 3 + 2] * b.x + N[ib * 3 + 2] * b.y + N[ic * 3 + 2] * b.z);
          if (sn.lengthSq() > 1e-6) { sn.normalize(); if (sn.dot(n) < 0) sn.negate(); if (sn.dot(n) > 0.5) n.copy(sn); }
        }
        if (n.dot(dir) > 0) n.negate();
        best = out ?? { dist: 0, point: new THREE.Vector3(), normal: new THREE.Vector3(), type: 0, piece: -1 };
        best.dist = h.distance; best.point.copy(h.point); best.normal.copy(n);
        best.type = this.vType[vi]; best.piece = this.vPiece[vi];
      }
    }
    // ground plane
    if (dir.y < -1e-6) {
      const t = (this.groundY - origin.y) / dir.y;
      if (t >= 0 && t <= far && (!best || t < best.dist)) {
        best = out ?? best ?? { dist: 0, point: new THREE.Vector3(), normal: new THREE.Vector3(), type: 0, piece: -1 };
        best.dist = t; best.point.copy(origin).addScaledVector(dir, t); best.normal.set(0, 1, 0);
        best.type = this.groundSurf; best.piece = -1;
      }
    }
    return best;
  }

  private _target: any = { point: new THREE.Vector3(), distance: 0, faceIndex: 0 };
  /** Nearest track triangle within maxDist (ground not included). */
  closest(p: THREE.Vector3, maxDist: number, out: PointHit): PointHit | null {
    if (!this.bvh || !this.geometry) return null;
    const r = this.bvh.closestPointToPoint(p, this._target, 0, maxDist) as any;
    if (!r || r.distance > maxDist) return null;
    const index = this.geometry.index!.array;
    const pos = this.geometry.getAttribute('position') as THREE.BufferAttribute;
    const i0 = index[r.faceIndex * 3], i1 = index[r.faceIndex * 3 + 1], i2 = index[r.faceIndex * 3 + 2];
    _a.fromBufferAttribute(pos, i0); _b.fromBufferAttribute(pos, i1); _c.fromBufferAttribute(pos, i2);
    out.normal.subVectors(_b, _a).cross(_c.sub(_a)).normalize();
    out.point.copy(r.point);
    out.dist = r.distance;
    out.type = this.vType[i0];
    out.piece = this.vPiece[i0];
    return out;
  }
}
