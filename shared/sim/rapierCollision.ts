import { CAR_HEIGHT, CAR_LENGTH, CAR_WIDTH } from '../constants';
import type { Track } from '../track/track';
import type { CarState } from '../types';
import {
  type CollisionProvider, type CollisionResult, type ItemState, type HitKind,
  PICKUP_RADIUS, BOLT_RADIUS, MAGNET_RADIUS, OBSTACLE_RADIUS,
} from './collision';

/* eslint-disable @typescript-eslint/no-explicit-any */
type RapierModule = any;

/**
 * Rapier-backed collision detection: cars are kinematic cuboids, pickups/bolts/obstacles are
 * fixed sensor colliders. Shape queries give exact oriented-box overlaps (works upside down in loops).
 */
export class RapierCollisionProvider implements CollisionProvider {
  private R: RapierModule;
  private world: any;
  private carBodies: any[] = [];
  private carColliders: any[] = [];
  private kindOf = new Map<number, { kind: HitKind; idx: number }>();
  private carOfHandle = new Map<number, number>();
  private carShape: any;
  private magnetShape: any;

  constructor(rapier: RapierModule) { this.R = rapier; }

  init(track: Track) {
    const R = this.R;
    this.world = new R.World({ x: 0, y: 0, z: 0 });
    this.carShape = new R.Cuboid(CAR_WIDTH / 2, CAR_HEIGHT / 2, CAR_LENGTH / 2);
    this.magnetShape = new R.Ball(MAGNET_RADIUS);
    const addSensor = (pos: { x: number; y: number; z: number }, radius: number, kind: HitKind, idx: number) => {
      const body = this.world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(pos.x, pos.y, pos.z));
      const col = this.world.createCollider(R.ColliderDesc.ball(radius).setSensor(true), body);
      this.kindOf.set(col.handle, { kind, idx });
    };
    track.pickups.forEach((p, i) => addSensor(track.worldPos(p.s, p.d, 1.3), PICKUP_RADIUS, 'pickup', i));
    track.bolts.forEach((p, i) => addSensor(track.worldPos(p.s, p.d, 1.3), BOLT_RADIUS, 'bolt', i));
    track.obstacles.forEach((p, i) => addSensor(track.worldPos(p.s, p.d, 0.8), OBSTACLE_RADIUS, 'obstacle', i));
  }

  private ensureCars(n: number) {
    const R = this.R;
    while (this.carBodies.length < n) {
      const body = this.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased());
      const col = this.world.createCollider(
        R.ColliderDesc.cuboid(CAR_WIDTH / 2, CAR_HEIGHT / 2, CAR_LENGTH / 2).setTranslation(0, CAR_HEIGHT / 2, 0), body);
      this.carOfHandle.set(col.handle, this.carBodies.length);
      this.carBodies.push(body);
      this.carColliders.push(col);
    }
  }

  query(cars: CarState[], items: ItemState): CollisionResult {
    this.ensureCars(cars.length);
    cars.forEach((c, i) => {
      const b = this.carBodies[i];
      b.setTranslation(c.pos, false);
      b.setRotation(c.quat, false);
      this.carColliders[i].setEnabled(c.crash <= 0);
    });
    this.world.step();
    const res: CollisionResult = { carPairs: [], hits: [] };
    const seen = new Set<string>();
    cars.forEach((c, i) => {
      if (c.crash > 0) return;
      const col = this.carColliders[i];
      const center = col.translation();
      this.world.intersectionsWithShape(center, c.quat, this.carShape, (other: any) => {
        const h = other.handle;
        const ci = this.carOfHandle.get(h);
        if (ci !== undefined) {
          if (ci !== i) {
            const key = i < ci ? `${i}:${ci}` : `${ci}:${i}`;
            if (!seen.has(key)) { seen.add(key); res.carPairs.push(i < ci ? [i, ci] : [ci, i]); }
          }
        } else {
          const k = this.kindOf.get(h);
          if (k && ((k.kind === 'pickup' && items.pickups[k.idx]) || (k.kind === 'bolt' && items.bolts[k.idx]) || (k.kind === 'obstacle' && items.obstacles[k.idx]))) {
            res.hits.push({ car: i, kind: k.kind, idx: k.idx });
          }
        }
        return true;
      }, undefined, undefined, col);
      if (c.magnet > 0) {
        this.world.intersectionsWithShape(center, { x: 0, y: 0, z: 0, w: 1 }, this.magnetShape, (other: any) => {
          const k = this.kindOf.get(other.handle);
          if (k && k.kind === 'bolt' && items.bolts[k.idx]) res.hits.push({ car: i, kind: 'bolt', idx: k.idx });
          return true;
        }, undefined, undefined, col);
      }
    });
    return res;
  }

  dispose() { this.world?.free?.(); }
}
