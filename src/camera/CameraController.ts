/** CameraController — chase / hood / cockpit / cinematic trackside cameras. */
import * as THREE from 'three';
import { clamp, damp } from '../core/util';
import { CollisionWorld } from '../track/CollisionWorld';
import { Route } from '../track/TrackValidator';

export const CAMERA_NAMES = ['Chase', 'Far Chase', 'Hood', 'Cockpit', 'Cinematic'];

export interface CamTarget {
  pos: THREE.Vector3; quat: THREE.Quaternion; vel: THREE.Vector3; speed: number;
  grounded: boolean; stunt: boolean; hood: THREE.Vector3; cockpit: THREE.Vector3;
}

export class CameraController {
  camera: THREE.PerspectiveCamera;
  mode = 0;
  shakeEnabled = true;
  private pos = new THREE.Vector3();
  private look = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);
  private heading = new THREE.Vector3(0, 0, 1);
  private shake = 0;
  private cineSpot = new THREE.Vector3();
  private cineIdx = -1;
  private initialized = false;
  world: CollisionWorld | null = null;
  route: Route | null = null;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(65, aspect, 0.1, 6000);
  }

  reset() { this.initialized = false; this.cineIdx = -1; }
  cycle() { this.mode = (this.mode + 1) % CAMERA_NAMES.length; this.cineIdx = -1; return CAMERA_NAMES[this.mode]; }
  addShake(a: number) { if (this.shakeEnabled) this.shake = Math.min(1, this.shake + a); }

  update(t: CamTarget, dt: number) {
    const cam = this.camera;
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(t.quat);
    const carUp = new THREE.Vector3(0, 1, 0).applyQuaternion(t.quat);
    // heading follows the car when driving, the velocity when flying
    const targetHeading = fwd.clone();
    if (!t.grounded && t.speed > 5) targetHeading.lerp(t.vel.clone().normalize(), 0.6).normalize();
    if (!this.initialized) { this.heading.copy(targetHeading); this.up.copy(t.stunt ? carUp : new THREE.Vector3(0, 1, 0)); }
    this.heading.lerp(targetHeading, damp(t.grounded ? 6 : 2.5, dt)).normalize();
    const upTarget = t.stunt ? carUp : new THREE.Vector3(0, 1, 0).lerp(carUp, 0.15).normalize();
    this.up.lerp(upTarget, damp(t.stunt ? 5 : 3, dt)).normalize();

    let fov = 64;
    const sp = clamp(t.speed / 80, 0, 1);
    if (this.mode === 0 || this.mode === 1) {
      const far = this.mode === 1;
      const dist = (far ? 9.5 : 6.4) + sp * 1.6;
      const hgt = far ? 3.6 : 2.1;
      const desired = t.pos.clone().addScaledVector(this.heading, -dist).addScaledVector(this.up, hgt);
      const lookAt = t.pos.clone().addScaledVector(this.up, 0.9).addScaledVector(this.heading, 3);
      if (!this.initialized) { this.pos.copy(desired); this.look.copy(lookAt); }
      this.pos.lerp(desired, damp(10, dt));
      this.look.lerp(lookAt, damp(18, dt));
      // keep the camera out of walls/tunnel roofs
      if (this.world) {
        const dir = this.pos.clone().sub(lookAt);
        const len = dir.length();
        dir.normalize();
        const h = this.world.raycast(lookAt, dir, len);
        if (h && h.type !== 3) this.pos.copy(lookAt).addScaledVector(dir, Math.max(1.2, h.dist - 0.4));
      }
      fov = 64 + sp * 16;
      cam.position.copy(this.pos);
      cam.up.copy(this.up);
      cam.lookAt(this.look);
    } else if (this.mode === 2 || this.mode === 3) {
      const anchor = (this.mode === 2 ? t.hood : t.cockpit).clone().applyQuaternion(t.quat).add(t.pos);
      cam.position.copy(anchor);
      cam.up.copy(carUp);
      cam.lookAt(anchor.clone().addScaledVector(fwd, 20).addScaledVector(carUp, this.mode === 3 ? -1.8 : -0.8));
      fov = (this.mode === 3 ? 72 : 70) + sp * 10;
      this.pos.copy(cam.position); this.look.copy(t.pos);
    } else {
      // cinematic: trackside cameras along the route, switching as the car passes
      const r = this.route;
      let need = this.cineIdx < 0 || this.cineSpot.distanceTo(t.pos) > 75;
      if (!need) {
        const toCar = t.pos.clone().sub(this.cineSpot);
        if (toCar.dot(t.vel) > 0 && toCar.length() > 30) need = true;
      }
      if (need) {
        if (r && r.samples.length) {
          let best = 0, bd = Infinity;
          for (let i = 0; i < r.samples.length; i += 4) { const d = r.samples[i].p.distanceToSquared(t.pos); if (d < bd) { bd = d; best = i; } }
          let j = best;
          while (j < r.samples.length - 1 && r.samples[j].d - r.samples[best].d < 45) j++;
          const s = r.samples[j];
          const side = new THREE.Vector3().crossVectors(s.t, new THREE.Vector3(0, 1, 0)).normalize();
          const sign = (this.cineIdx++ % 2 === 0) ? 1 : -1;
          this.cineSpot.copy(s.p).addScaledVector(side, sign * (14 + Math.random() * 8));
          this.cineSpot.y = Math.max(s.p.y, 0) + 3 + Math.random() * 7;
        } else {
          this.cineSpot.copy(t.pos).addScaledVector(fwd, 40).add(new THREE.Vector3(12, 5, 0));
          this.cineIdx++;
        }
      }
      cam.position.copy(this.cineSpot);
      cam.up.set(0, 1, 0);
      this.look.lerp(t.pos, this.initialized ? damp(12, dt) : 1);
      cam.lookAt(this.look);
      const d = this.cineSpot.distanceTo(t.pos);
      fov = clamp(1400 / Math.max(d, 8), 18, 60);
      this.pos.copy(cam.position);
    }
    if (this.shake > 0.001) {
      const s = this.shake * 0.35;
      cam.position.add(new THREE.Vector3((Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s));
      this.shake *= Math.exp(-dt * 7);
    }
    cam.fov += (fov - cam.fov) * damp(4, dt);
    cam.updateProjectionMatrix();
    this.initialized = true;
  }

  /** Slow orbit used by the menu attract mode / track previews. */
  orbit(center: THREE.Vector3, radius: number, height: number, time: number) {
    const a = time * 0.06;
    this.camera.position.set(center.x + Math.cos(a) * radius, center.y + height, center.z + Math.sin(a) * radius);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(center);
    this.camera.fov = 50;
    this.camera.updateProjectionMatrix();
  }
}
