import { CAR_LENGTH, CAR_WIDTH } from '../constants';
import { vdist2 } from '../math/vec';
import type { Track } from '../track/track';
import type { CarState } from '../types';

export type HitKind = 'pickup' | 'bolt' | 'obstacle';
export interface CollisionResult {
  carPairs: [number, number][];
  hits: { car: number; kind: HitKind; idx: number }[];
}
export interface ItemState { pickups: boolean[]; bolts: boolean[]; obstacles: boolean[] }

/** Pluggable collision detection. RaceSim resolves the responses in track space. */
export interface CollisionProvider {
  init(track: Track): void;
  query(cars: CarState[], items: ItemState): CollisionResult;
  dispose?(): void;
}

export const PICKUP_RADIUS = 1.9;
export const BOLT_RADIUS = 1.6;
export const MAGNET_RADIUS = 16;
export const OBSTACLE_RADIUS = 1.3;

/** Dependency-free fallback (bounding spheres). Used by tests and if WASM fails to load. */
export class SimpleCollisionProvider implements CollisionProvider {
  private track!: Track;
  private pickupPos: { x: number; y: number; z: number }[] = [];
  private boltPos: { x: number; y: number; z: number }[] = [];
  private obstaclePos: { x: number; y: number; z: number }[] = [];
  init(track: Track) {
    this.track = track;
    this.pickupPos = track.pickups.map((p) => track.worldPos(p.s, p.d, 1.3));
    this.boltPos = track.bolts.map((p) => track.worldPos(p.s, p.d, 1.3));
    this.obstaclePos = track.obstacles.map((p) => track.worldPos(p.s, p.d, 0.8));
  }
  query(cars: CarState[], items: ItemState): CollisionResult {
    const res: CollisionResult = { carPairs: [], hits: [] };
    const r2 = (CAR_LENGTH * 0.5 + CAR_WIDTH * 0.5) ** 2;
    for (let i = 0; i < cars.length; i++) {
      const a = cars[i];
      if (a.crash > 0) continue;
      for (let j = i + 1; j < cars.length; j++) {
        const b = cars[j];
        if (b.crash > 0) continue;
        if (vdist2(a.pos, b.pos) < r2) res.carPairs.push([i, j]);
      }
      const pr = (PICKUP_RADIUS + 1.4) ** 2;
      this.pickupPos.forEach((p, k) => { if (items.pickups[k] && vdist2(a.pos, p) < pr) res.hits.push({ car: i, kind: 'pickup', idx: k }); });
      const br = ((a.magnet > 0 ? MAGNET_RADIUS : BOLT_RADIUS) + 1.4) ** 2;
      this.boltPos.forEach((p, k) => { if (items.bolts[k] && vdist2(a.pos, p) < br) res.hits.push({ car: i, kind: 'bolt', idx: k }); });
      const or = (OBSTACLE_RADIUS + 1.2) ** 2;
      this.obstaclePos.forEach((p, k) => { if (items.obstacles[k] && vdist2(a.pos, p) < or) res.hits.push({ car: i, kind: 'obstacle', idx: k }); });
    }
    void this.track;
    return res;
  }
}
