import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { getTrack, getTrackDef, type Track, type TrackId } from '@turbo/shared';
import { buildTrackMesh, type TrackVisual } from '../tracks/TrackMesh';
import { buildEnvironment, type Environment } from './environment';
import { Effects } from '../effects/Particles';
import { DebrisWorld } from '../physics/DebrisWorld';

/** Everything static about a race venue: track model, environment, lighting, FX pools, debris physics. */
export class TrackWorld {
  readonly scene = new THREE.Scene();
  readonly track: Track;
  readonly visual: TrackVisual;
  readonly env: Environment;
  readonly fx = new Effects();
  readonly debris: DebrisWorld;
  private envTex: THREE.Texture | null = null;

  constructor(trackId: TrackId, renderer: THREE.WebGLRenderer) {
    this.track = getTrack(getTrackDef(trackId));
    this.env = buildEnvironment(this.track.def.theme, this.track);
    this.visual = buildTrackMesh(this.track);
    this.scene.add(this.env.group, this.visual.group, this.fx.group);
    this.scene.background = this.env.background;
    this.scene.fog = this.env.fog;
    const pmrem = new THREE.PMREMGenerator(renderer);
    this.envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    this.scene.environment = this.envTex;
    this.scene.environmentIntensity = 0.55;
    this.debris = new DebrisWorld(this.track, this.env.colliders);
    this.scene.add(this.debris.group);
  }

  /** Keep the shadow-casting light centred on the action. */
  followShadow(p: THREE.Vector3) {
    const sun = this.env.sun;
    const dir = sun.position.clone().sub(sun.target.position).normalize();
    sun.target.position.copy(p);
    sun.position.copy(p).addScaledVector(dir, 300);
    sun.target.updateMatrixWorld();
  }

  update(dt: number, time: number, items: { pickups: boolean[]; bolts: boolean[]; obstacles: boolean[] }, magnets: THREE.Vector3[]) {
    this.visual.update(dt, time, items, magnets);
    this.env.update(dt, time);
    this.fx.update(dt);
    this.debris.update(dt);
  }

  dispose() {
    this.visual.dispose();
    this.debris.dispose();
    this.envTex?.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) { m.geometry?.dispose(); }
    });
  }
}
