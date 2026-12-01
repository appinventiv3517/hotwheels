import RAPIER from '@dimforge/rapier3d-compat';
import { RapierCollisionProvider, SimpleCollisionProvider, type CollisionProvider } from '@turbo/shared';
import { log } from '../utils/log';

let ready = false;
export async function initPhysics() {
  try {
    await RAPIER.init();
    ready = true;
    log.info('Rapier 3D physics initialised (server-side collision detection)');
  } catch (e) {
    log.warn('Rapier failed to initialise, using fallback collision detection', e);
  }
}
export function makeCollisionProvider(): CollisionProvider {
  return ready ? new RapierCollisionProvider(RAPIER) : new SimpleCollisionProvider();
}
