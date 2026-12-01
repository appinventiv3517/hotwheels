import RAPIER from '@dimforge/rapier3d-compat';
import { RapierCollisionProvider, SimpleCollisionProvider, type CollisionProvider } from '@turbo/shared';

let ready: Promise<boolean> | null = null;
let ok = false;
export function initRapier(): Promise<boolean> {
  if (!ready) {
    ready = RAPIER.init().then(() => { ok = true; return true; }).catch((e) => { console.warn('Rapier init failed, using fallback collisions', e); return false; });
  }
  return ready;
}
export const rapierReady = () => ok;
export const RAPIER_MODULE = RAPIER;
export function collisionProvider(): CollisionProvider {
  return ok ? new RapierCollisionProvider(RAPIER) : new SimpleCollisionProvider();
}
