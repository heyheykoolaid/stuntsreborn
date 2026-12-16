/**
 * StuntTracker — per-run statistics (airtime, jumps, inversion, impacts, speed,
 * stunts cleared). Presentation-free; also used by the headless test harness.
 */
import * as THREE from 'three';
import type { VehiclePhysics } from '../vehicle/VehiclePhysics';
import type { Route } from '../track/TrackValidator';

export interface RunStats {
  airTotal: number;      // s, sum of airborne spells longer than 0.25 s
  longestAir: number;    // s
  longestJump: number;   // m, horizontal take-off → landing
  inverted: number;      // s driving upside down (wheels on the road, roof toward the ground)
  wallHits: number;
  topSpeed: number;      // m/s
  distance: number;      // m
  stuntsCleared: number;
  stuntsTotal: number;
}

export function emptyStats(): RunStats {
  return { airTotal: 0, longestAir: 0, longestJump: 0, inverted: 0, wallHits: 0, topSpeed: 0, distance: 0, stuntsCleared: 0, stuntsTotal: 0 };
}

export class StuntTracker {
  stats = emptyStats();
  currentAir = 0;
  private airStart: THREE.Vector3 | null = null;
  private prev = new THREE.Vector3();
  private hasPrev = false;
  private hitCooldown = 0;
  private failed = new Set<number>();
  private route: Route | null = null;

  reset(route: Route | null) {
    this.stats = emptyStats();
    this.route = route;
    this.stats.stuntsTotal = route ? route.minSpeed.filter((v) => v > 0).length : 0;
    this.currentAir = 0; this.airStart = null; this.hasPrev = false; this.hitCooldown = 0;
    this.failed.clear();
  }

  /** Call every physics step while the run is live. */
  update(car: VehiclePhysics, dt: number) {
    const s = this.stats;
    s.topSpeed = Math.max(s.topSpeed, car.speed);
    if (this.hasPrev) { const d = car.pos.distanceTo(this.prev); if (d < 5) s.distance += d; }
    this.prev.copy(car.pos); this.hasPrev = true;
    this.hitCooldown = Math.max(0, this.hitCooldown - dt);
    if (car.grounded === 0) {
      if (!this.airStart) { this.airStart = car.pos.clone(); this.currentAir = 0; }
      this.currentAir += dt;
    } else if (this.airStart) {
      if (this.currentAir > 0.25) {
        s.airTotal += this.currentAir;
        s.longestAir = Math.max(s.longestAir, this.currentAir);
        s.longestJump = Math.max(s.longestJump, Math.hypot(car.pos.x - this.airStart.x, car.pos.z - this.airStart.z));
      }
      this.airStart = null; this.currentAir = 0;
    }
    if (car.grounded > 0 && car.up.y < -0.5) s.inverted += dt;
  }

  /** A body impact (wall, barrier, hard landing on the chassis). */
  hit() { if (this.hitCooldown <= 0) { this.stats.wallHits++; this.hitCooldown = 0.5; } }

  /** A recovery voids the stunt being attempted and the one just before it. */
  recovered(routeIdx: number) { this.failed.add(routeIdx); this.failed.add(routeIdx + 1); }

  /** Count stunts passed (route pieces behind the furthest progress) that weren't voided. */
  finalize(maxRouteIdx: number, finished: boolean) {
    const r = this.route;
    if (!r) return this.stats;
    let n = 0;
    const upto = finished ? r.pieces.length : maxRouteIdx;
    for (let i = 0; i < upto; i++) if (r.minSpeed[i] > 0 && !this.failed.has(i)) n++;
    this.stats.stuntsCleared = n;
    if (finished && this.airStart && this.currentAir > 0.25) { this.stats.airTotal += this.currentAir; this.airStart = null; this.currentAir = 0; }
    return this.stats;
  }
}
