import * as THREE from 'three';
import {
  getCar, type Entrant, type SimEvent, type Standing, type PowerupType, type CameraMode, type Track,
} from '@turbo/shared';
import type { Controller } from './Engine';
import type { TrackWorld } from '../scenes/TrackWorld';
import { CarView, emptyVisual, type CarVisual } from '../vehicles/CarView';
import { ChaseCamera, CinematicCamera } from '../camera/ChaseCamera';
import { AudioEngine } from '../audio/AudioEngine';
import { setStartLights } from '../tracks/TrackMesh';
import { useHud, type HudRow } from '../../store/hud';
import { useSettings } from '../../store/settings';

export const POWERUP_LABEL: Record<PowerupType, string> = { nitro: 'NITRO CANISTER', shield: 'SHIELD', turbo: 'TURBO BLAST', shockwave: 'SHOCKWAVE', magnet: 'MAGNET' };
const BOOST_COLOR: Record<string, number> = { standard: 0x22d3ee, double: 0xe879f9, mega: 0xffd400, jump: 0x4ade80 };

/** Live data read by the HUD minimap without React re-renders. */
export const liveMap = { dots: [] as { x: number; z: number; color: string; you: boolean }[], track: null as Track | null };

/**
 * Shared presentation layer for any race: car views, cameras, FX + audio reactions,
 * start lights and HUD publishing. Subclasses supply the simulation.
 */
export abstract class RaceView implements Controller {
  readonly world: TrackWorld;
  readonly entrants: Entrant[];
  readonly views: CarView[] = [];
  readonly visuals: CarVisual[];
  readonly chase: ChaseCamera;
  readonly cine: CinematicCamera;
  camera: THREE.PerspectiveCamera;
  localIdx: number;
  cinematic: boolean;
  protected time = 0;
  protected hudTimer = 0;
  protected audio = AudioEngine.get();
  protected lastCount = 99;
  protected disposed = false;
  protected followIdx: number;
  private crashedPrev: boolean[] = [];

  constructor(world: TrackWorld, entrants: Entrant[], localIdx: number, cinematic: boolean) {
    this.world = world;
    this.entrants = entrants;
    this.localIdx = localIdx;
    this.followIdx = Math.max(0, localIdx);
    this.cinematic = cinematic;
    const aspect = window.innerWidth / window.innerHeight;
    this.chase = new ChaseCamera(aspect);
    this.cine = new CinematicCamera(aspect);
    this.camera = cinematic ? this.cine.camera : this.chase.camera;
    const st = useSettings.getState();
    this.chase.mode = st.camera;
    this.chase.shakeEnabled = st.shake;
    entrants.forEach((e, i) => {
      const view = new CarView(e.carId, e.custom, { name: e.name, bot: e.isBot, showLabel: i !== localIdx && !cinematic, lod: i === localIdx ? 'high' : 'low' });
      world.scene.add(view.root);
      this.views.push(view);
    });
    this.visuals = entrants.map(() => emptyVisual());
    this.crashedPrev = entrants.map(() => false);
    liveMap.track = world.track;
  }

  setCameraMode(m: CameraMode) { this.chase.mode = m; }
  setCinematic(on: boolean, follow?: number) {
    this.cinematic = on;
    this.camera = on ? this.cine.camera : this.chase.camera;
    if (follow !== undefined) this.followIdx = follow;
    this.views.forEach((v, i) => v.setLabelVisible(!on && i !== this.localIdx));
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
  }

  /** Called every render frame by the engine. */
  abstract frame(dt: number): void;

  protected render(dt: number, items: { pickups: boolean[]; bolts: boolean[]; obstacles: boolean[] }, startTime: number) {
    this.time += dt;
    const follow = this.visuals[this.followIdx];
    const camPos = this.camera.position;
    const magnets: THREE.Vector3[] = [];
    this.views.forEach((v, i) => {
      const s = this.visuals[i];
      // crashed cars tumble in the Rapier debris world
      if (s.crashed && !this.crashedPrev[i] && !s.grounded) this.world.debris.carCrash(i, s.pos, s.quat, s.vel);
      if (!s.crashed && this.crashedPrev[i]) this.world.debris.carRelease(i);
      this.crashedPrev[i] = s.crashed;
      if (s.crashed) this.world.debris.carPose(i, s.pos, s.quat);
      if (s.magnet) magnets.push(s.pos);
      const near = s.pos.distanceToSquared(camPos) < 160 * 160;
      v.update(dt, s, this.world.fx, this.time, near, this.camera.position);
    });
    // start lights
    if (startTime < 0) setStartLights(this.world.visual.group, Math.max(0, Math.min(5, Math.floor((startTime + 3.5) / 0.6))));
    else setStartLights(this.world.visual.group, startTime < 4 ? 6 : 0);
    this.world.update(dt, this.time, items, magnets);
    if (this.cinematic) this.cine.update(dt, { pos: follow.pos, quat: follow.quat });
    else this.chase.update(dt, { pos: follow.pos, quat: follow.quat, vel: follow.vel, speed: follow.speed, grounded: follow.grounded, boosting: follow.nitro || follow.boost || follow.turbo, spinning: Math.abs(follow.spinAngle) > 0.001 });
    this.world.followShadow(follow.pos);
    // minimap
    liveMap.dots = this.visuals.map((s, i) => ({ x: s.pos.x, z: s.pos.z, color: this.views[i].color, you: i === this.localIdx }));
  }

  protected countdownAudio(t: number) {
    if (t < 0) {
      const c = Math.ceil(-t);
      if (c <= 3 && c !== this.lastCount) { this.lastCount = c; this.audio.play('count'); }
    }
  }

  /** React to simulation events with particles, sounds, camera shake and HUD notes. */
  protected handleEvents(events: SimEvent[], skipLocalCosmetic = false) {
    const fx = this.world.fx;
    const hud = useHud.getState();
    const L = this.localIdx;
    for (const e of events) {
      const isLocal = e.car === L && L >= 0;
      if (skipLocalCosmetic && isLocal && ['boostPad', 'jump', 'land', 'wallHit', 'drift', 'stunt'].includes(e.type)) continue;
      const pos = e.pos ? new THREE.Vector3(e.pos.x, e.pos.y, e.pos.z) : e.car !== undefined ? this.visuals[e.car]?.pos.clone() : undefined;
      const near = pos ? pos.distanceTo(this.camera.position) < 120 : false;
      switch (e.type) {
        case 'go': this.audio.play('go'); hud.note({ text: 'GO!', kind: 'big' }); break;
        case 'boostPad':
          if (pos && near) fx.burst(pos.clone().add(new THREE.Vector3(0, 0.6, 0)), BOOST_COLOR[e.label ?? 'standard'] ?? 0x22d3ee, 26, 10, 1);
          if (isLocal) { this.audio.play('boost'); this.chase.addShake(0.25); hud.note({ text: e.label === 'mega' ? 'MEGA BOOST!' : e.label === 'double' ? 'DOUBLE BOOST!' : e.label === 'jump' ? 'JUMP BOOST!' : 'BOOST!', kind: 'boost' }); }
          break;
        case 'wallHit':
          if (pos && near) fx.sparks(pos.clone().add(new THREE.Vector3(0, 0.6, 0)), Math.min(30, 6 + (e.value ?? 0)), 0xffb347, 10);
          if (isLocal) { this.audio.play('wall', e.value); this.chase.addShake(Math.min(0.6, (e.value ?? 0) * 0.02)); }
          break;
        case 'carHit':
          if (pos && near) { fx.sparks(pos.clone().add(new THREE.Vector3(0, 0.8, 0)), Math.min(40, 8 + (e.value ?? 0)), 0xffd27a, 14); if ((e.value ?? 0) > 25) this.world.debris.shatter(pos, new THREE.Vector3(), 4); }
          if (isLocal || e.other === L) { this.audio.play('hit', e.value); this.chase.addShake(Math.min(1, (e.value ?? 0) * 0.03)); if ((e.value ?? 0) > 22) hud.note({ text: 'IMPACT!', kind: 'warn' }); }
          break;
        case 'jump':
          if (isLocal) this.audio.play('jump');
          break;
        case 'land':
          if (pos && near) { fx.dust(pos, (e.value ?? 0) > 15 ? 18 : 6); if ((e.value ?? 0) > 18) fx.sparks(pos, 12); }
          if (isLocal) { this.audio.play('land', e.value); this.chase.addShake(Math.min(1, (e.value ?? 0) * 0.03)); }
          if (isLocal && (e.label === 'ROUGH LANDING' || e.label === 'WIPEOUT!')) hud.note({ text: e.label, kind: 'warn' });
          break;
        case 'stunt':
          if (isLocal && e.label && e.label !== 'ROUGH LANDING' && e.label !== 'WIPEOUT!') { this.audio.play('stunt'); hud.note({ text: e.label, sub: e.value ? `+${e.value}` : undefined, kind: 'stunt' }); }
          if (pos && near && (e.value ?? 0) > 200) fx.burst(pos.clone().add(new THREE.Vector3(0, 1, 0)), 0xffd400, 30, 12);
          break;
        case 'drift':
          if (isLocal) { this.audio.play('drift'); hud.note({ text: e.label ?? 'DRIFT', sub: `+${e.value}`, kind: 'drift' }); }
          break;
        case 'crash': case 'fall':
          if (pos) { fx.sparks(pos, 30); fx.smoke(pos, new THREE.Vector3(), 10, 0x777777); if (e.type === 'fall' || (e.value ?? 0) > 0) this.world.debris.shatter(pos, new THREE.Vector3(0, 0, 0), 8); }
          if (isLocal) {
            this.audio.play('crash');
            this.chase.addShake(1.2);
            hud.note({ text: e.type === 'fall' ? 'OFF THE TRACK!' : e.value === 0 ? 'RESPAWNING' : 'CRASHED!', kind: 'warn' });
          }
          break;
        case 'respawn':
          if (pos) fx.ring(pos.clone().add(new THREE.Vector3(0, 1, 0)), new THREE.Vector3(0, 1, 0), 0x7dd3fc, 3);
          if (isLocal) this.audio.play('respawn');
          break;
        case 'checkpoint':
          if (isLocal) { this.audio.play('checkpoint'); hud.note({ text: e.label === 'air' ? 'MID-AIR CHECKPOINT!' : 'CHECKPOINT', kind: 'info' }); }
          break;
        case 'lap':
          if (isLocal) {
            this.audio.play('lap');
            const final = (e.value ?? 0) >= hud.laps;
            hud.note({ text: final ? 'FINAL LAP!' : `LAP ${e.value}/${hud.laps}`, kind: 'lap' });
          }
          break;
        case 'finish':
          if (isLocal) { this.audio.play('finish'); hud.note({ text: 'FINISH!', kind: 'big' }); }
          if (pos) fx.burst(pos.clone().add(new THREE.Vector3(0, 2, 0)), 0xffd400, 60, 18, 1.6);
          break;
        case 'pickup':
          if (pos && near) fx.burst(pos.clone().add(new THREE.Vector3(0, 1.5, 0)), 0xff9a1f, 30, 10);
          if (isLocal && e.powerup) { this.audio.play('pickup'); hud.note({ text: POWERUP_LABEL[e.powerup], sub: 'PRESS E', kind: 'info' }); }
          break;
        case 'bolt':
          if (pos && near) fx.burst(pos.clone().add(new THREE.Vector3(0, 1.5, 0)), 0xffc83d, 10, 6, 0.8);
          if (isLocal) this.audio.play('bolt');
          break;
        case 'obstacle': {
          const o = e.item !== undefined ? this.world.visual.obstacleObjs[e.item] : undefined;
          if (o) this.world.debris.knock(o, e.car !== undefined ? this.visuals[e.car].vel : new THREE.Vector3());
          if (isLocal) { this.audio.play('obstacle'); this.chase.addShake(0.4); }
          break;
        }
        case 'usePowerup':
          if (pos && near) fx.burst(pos.clone().add(new THREE.Vector3(0, 1, 0)), e.powerup === 'shield' ? 0x38bdf8 : e.powerup === 'magnet' ? 0xf43f5e : e.powerup === 'turbo' ? 0xff6a00 : 0x4fd1ff, 30, 10);
          if (isLocal) { this.audio.play(e.powerup === 'shield' ? 'shield' : 'use'); if (e.powerup !== 'shockwave') hud.note({ text: POWERUP_LABEL[e.powerup!] + '!', kind: 'boost' }); }
          break;
        case 'shockwave':
          if (pos) { fx.ring(pos.clone().add(new THREE.Vector3(0, 1, 0)), new THREE.Vector3(0, 1, 0), 0xa78bfa, (e.value ?? 30) / 1.6); fx.ring(pos.clone().add(new THREE.Vector3(0, 1.5, 0)), new THREE.Vector3(0, 1, 0), 0xffffff, (e.value ?? 30) / 2.2); }
          if (pos && pos.distanceTo(this.visuals[Math.max(0, L)].pos) < 60) { this.audio.play('shockwave'); this.chase.addShake(0.8); }
          if (isLocal) hud.note({ text: 'SHOCKWAVE!', kind: 'boost' });
          else if (L >= 0 && pos && pos.distanceTo(this.visuals[L].pos) < (e.value ?? 34)) hud.note({ text: 'HIT BY SHOCKWAVE', kind: 'warn' });
          break;
        case 'shieldBlock':
          if (pos) fx.burst(pos.clone().add(new THREE.Vector3(0, 1, 0)), 0x38bdf8, 40, 12);
          if (isLocal) hud.note({ text: 'SHIELD BLOCKED!', kind: 'info' });
          break;
        case 'overtake':
          if (isLocal) { this.audio.play('overtake'); hud.note({ text: 'OVERTAKE!', sub: `P${e.value}`, kind: 'info' }); }
          break;
      }
    }
  }

  protected buildRows(standings: Standing[], connected?: boolean[]): HudRow[] {
    return standings.map((s) => {
      const i = this.entrants.findIndex((e) => e.id === s.id);
      const e = this.entrants[i];
      return {
        id: s.id, name: e?.name ?? '?', rank: s.rank, isBot: !!e?.isBot, isYou: i === this.localIdx,
        gap: s.rank === 1 ? (s.finished ? 'FINISHED' : 'LEADER') : s.finished ? `+${s.gap.toFixed(1)}s` : `+${Math.max(0, s.gap).toFixed(1)}s`,
        finished: s.finished, carColor: this.views[i]?.color ?? '#fff', connected: connected ? connected[i] !== false : true,
      };
    });
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.views.forEach((v, i) => { this.world.scene.remove(v.root); v.dispose(); this.world.debris.carRelease(i); });
    setStartLights(this.world.visual.group, 0);
  }
}

export const specOf = (e: Entrant) => getCar(e.carId);
