import * as THREE from 'three';
import {
  RaceSim, DT, CARS, BOT_NAMES, PERSONALITIES, getTrackDef, Rng, EMPTY_INPUT, cloneCar,
  type Entrant, type RaceResults, type CarState, type Difficulty, type TrackId, type RaceMode,
} from '@turbo/shared';
import { RaceView } from './RaceView';
import type { TrackWorld } from '../scenes/TrackWorld';
import { InputManager } from './Input';
import { collisionProvider } from '../physics/rapier';
import { CarView, emptyVisual } from '../vehicles/CarView';
import { useHud } from '../../store/hud';
import { useProfile } from '../../store/profile';
import { loadRaw, save } from '../../services/storage';

export interface LocalRaceOptions {
  trackId: TrackId;
  mode: RaceMode;
  laps: number;
  opponents: number;
  difficulty: Difficulty;
  demo?: boolean;
  onFinish?: (r: RaceResults, myId: string) => void;
}

interface Ghost { lap: number; frames: number[]; car: string; paint: string }
const GHOST_EVERY = 3;
const ghostKey = (t: string) => `turbo-tracks:ghost:${t}`;

export function makeEntrants(opts: LocalRaceOptions, seed: number): { entrants: Entrant[]; humanIdx: number } {
  const rng = new Rng(seed);
  const prof = useProfile.getState();
  const names = [...BOT_NAMES];
  const bots: Entrant[] = Array.from({ length: opts.opponents }, (_, i) => {
    const car = CARS[(i + 1 + CARS.findIndex((c) => c.id === prof.carId)) % CARS.length];
    const name = names.splice(rng.int(names.length), 1)[0];
    return {
      id: `bot_${i}`, name, carId: car.id, custom: { ...car.defaults, number: 10 + rng.int(89) }, isBot: true,
      difficulty: opts.difficulty, personality: PERSONALITIES[(i + rng.int(4)) % 4],
    };
  });
  if (opts.demo) return { entrants: bots, humanIdx: -1 };
  const human: Entrant = { id: 'you', name: prof.name, carId: prof.carId, custom: prof.custom(prof.carId), isBot: false };
  const humanIdx = Math.min(bots.length, Math.floor((bots.length + 1) / 2));
  bots.splice(humanIdx, 0, human);
  return { entrants: bots, humanIdx };
}

/** Offline race (Quick Race / Time Trial / menu demo): the full simulation runs in the browser. */
export class LocalRace extends RaceView {
  readonly sim: RaceSim;
  readonly input = new InputManager();
  private acc = 0;
  private prev: { pos: THREE.Vector3; quat: THREE.Quaternion }[];
  paused = false;
  private opts: LocalRaceOptions;
  private finishedAt = -1;
  private resultsSent = false;
  private ghost: Ghost | null = null;
  private ghostView: CarView | null = null;
  private recording: number[] = [];
  private recTick = 0;
  private lapStartTick = 0;
  private trackRecord = 0;

  constructor(world: TrackWorld, opts: LocalRaceOptions) {
    const dbg = new URLSearchParams(location.search).get('debugLaps');
    if (dbg && !opts.demo) opts = { ...opts, laps: Number(dbg) || 1 };
    const seed = (Date.now() & 0xffff) + 7;
    const { entrants, humanIdx } = makeEntrants(opts, seed);
    super(world, entrants, humanIdx, !!opts.demo);
    this.opts = opts;
    this.sim = new RaceSim({
      track: world.track, entrants, seed, collision: collisionProvider(),
      settings: { trackId: opts.trackId, laps: opts.demo ? 999 : opts.laps, mode: opts.mode, difficulty: opts.difficulty },
    });
    if (opts.demo) { this.sim.time = -0.01; this.followIdx = 0; }
    this.prev = this.sim.cars.map((c) => ({ pos: new THREE.Vector3(c.pos.x, c.pos.y, c.pos.z), quat: new THREE.Quaternion(c.quat.x, c.quat.y, c.quat.z, c.quat.w) }));
    if (!opts.demo) {
      this.input.attach();
      this.input.onPause = () => this.togglePause();
      const prof = useProfile.getState();
      this.trackRecord = prof.records.bestLap[opts.trackId] ?? 0;
      useHud.setState({
        active: true, mode: opts.mode, net: false, laps: opts.laps, total: entrants.length, paused: false, notes: [],
        trackRecord: this.trackRecord, ghostDelta: null, phase: 'countdown',
      });
      if (location.search.includes('autodrive')) this.sim.setAutopilot(humanIdx, true);
      if (opts.mode === 'timetrial') {
        this.ghost = loadRaw<Ghost>(ghostKey(opts.trackId));
        if (this.ghost?.frames?.length) {
          const car = CARS.find((c) => c.id === this.ghost!.car) ?? CARS[0];
          this.ghostView = new CarView(car.id, { ...car.defaults, paint: this.ghost.paint }, { ghost: true });
          this.ghostView.root.visible = false;
          world.scene.add(this.ghostView.root);
        }
      }
      this.audio.startEngine();
      this.audio.music(true, 'race');
    }
  }

  togglePause() {
    if (this.opts.demo || this.sim.phase === 'finished') return;
    this.paused = !this.paused;
    useHud.setState({ paused: this.paused });
    if (this.paused) this.audio.updateEngine({ speed: 0, throttle: 0, drifting: 0, nitro: false, airborne: false, oppDist: 999, oppSpeed: 0 });
  }

  frame(dt: number) {
    if (!this.paused) {
      this.acc += dt;
      let steps = 0;
      while (this.acc >= DT && steps < 5) {
        this.acc -= DT; steps++;
        this.prev.forEach((p, i) => { const c = this.sim.cars[i]; p.pos.set(c.pos.x, c.pos.y, c.pos.z); p.quat.set(c.quat.x, c.quat.y, c.quat.z, c.quat.w); });
        const inputs = this.sim.cars.map((_, i) => (i === this.localIdx ? { ...this.input.sample(DT) } : undefined));
        if (this.localIdx >= 0 && this.sim.phase === 'countdown') inputs[this.localIdx] = { ...inputs[this.localIdx]!, respawn: false };
        this.sim.step(inputs);
        this.handleEvents(this.sim.takeEvents().filter((e) => !this.opts.demo || e.type === 'boostPad' || e.type === 'land' || e.type === 'carHit'));
        this.recordGhost();
        if (this.opts.demo && this.sim.time > 600) this.resetDemo();
      }
      if (this.acc > DT * 5) this.acc = 0;
    }
    const alpha = this.paused ? 1 : this.acc / DT;
    this.sim.cars.forEach((c, i) => this.fillVisual(i, c, alpha));
    this.countdownAudio(this.sim.phase === 'countdown' ? this.sim.time : 1);
    this.render(this.paused ? 0 : dt, this.sim.items, this.sim.phase === 'countdown' ? this.sim.time : this.sim.time + 10);
    this.updateGhost();
    if (!this.opts.demo) { this.publishHud(dt); this.updateAudio(); this.checkFinish(dt); }
  }

  private resetDemo() {
    // keep the attract mode alive forever
    this.sim.cars.forEach((c) => { c.lapsDone = 0; });
    this.sim.time = 0;
  }

  private fillVisual(i: number, c: CarState, alpha: number) {
    const v = this.visuals[i];
    const p = this.prev[i];
    v.pos.set(c.pos.x, c.pos.y, c.pos.z);
    v.quat.set(c.quat.x, c.quat.y, c.quat.z, c.quat.w);
    if (p.pos.distanceToSquared(v.pos) < 100) { v.pos.lerpVectors(p.pos, v.pos, alpha); v.quat.slerpQuaternions(p.quat, v.quat, alpha); }
    v.vel.set(c.vel.x, c.vel.y, c.vel.z);
    v.speed = c.v; v.steer = c.steerVis; v.throttle = c.throttle; v.grounded = c.grounded; v.nitro = c.nitroActive; v.braking = c.braking;
    v.drifting = c.drift.active; v.driftDir = c.drift.dir; v.crashed = c.crash > 0; v.shield = c.shield > 0; v.boost = c.padBoost > 0;
    v.turbo = c.turbo > 0; v.invuln = c.invuln > 0; v.magnet = c.magnet > 0; v.slow = c.slow > 0; v.spinAngle = c.spinAngle;
  }

  private recordGhost() {
    if (this.opts.mode !== 'timetrial' || this.localIdx < 0 || this.sim.phase !== 'racing') return;
    const c = this.sim.cars[this.localIdx];
    if (this.recTick++ % GHOST_EVERY === 0) this.recording.push(...[c.pos.x, c.pos.y, c.pos.z, c.quat.x, c.quat.y, c.quat.z, c.quat.w].map((x) => Math.round(x * 1000) / 1000));
    // lap completed?
    if (c.lapTimes.length && c.lapTimes.length * 1 !== this.lapStartTick) {
      const lt = c.lapTimes[c.lapTimes.length - 1];
      this.lapStartTick = c.lapTimes.length;
      const prof = useProfile.getState();
      if (!this.ghost || lt < this.ghost.lap) {
        this.ghost = { lap: lt, frames: this.recording, car: prof.carId, paint: prof.custom().paint };
        save(ghostKey(this.opts.trackId), this.ghost);
        useHud.getState().note({ text: 'NEW GHOST SAVED', sub: lt.toFixed(2) + 's', kind: 'info' });
        if (!this.ghostView) {
          const car = CARS.find((x) => x.id === prof.carId)!;
          this.ghostView = new CarView(car.id, { ...car.defaults, paint: prof.custom().paint }, { ghost: true });
          this.world.scene.add(this.ghostView.root);
        }
      }
      this.recording = [];
      this.recTick = 0;
    }
  }

  private updateGhost() {
    if (!this.ghostView || !this.ghost || this.localIdx < 0) return;
    const c = this.sim.cars[this.localIdx];
    const lapT = this.sim.time - c.lapStart;
    const f = Math.floor(lapT / (DT * GHOST_EVERY));
    const fr = this.ghost.frames;
    const k = f * 7;
    const visible = this.sim.phase === 'racing' && k + 6 < fr.length && !c.finished;
    this.ghostView.root.visible = visible;
    if (!visible) return;
    const vis = emptyVisual();
    vis.pos.set(fr[k], fr[k + 1], fr[k + 2]);
    vis.quat.set(fr[k + 3], fr[k + 4], fr[k + 5], fr[k + 6]);
    vis.speed = 60;
    this.ghostView.update(1 / 60, vis, null, this.time, false);
  }

  private publishHud(dt: number) {
    this.hudTimer -= dt;
    if (this.hudTimer > 0) return;
    this.hudTimer = 1 / 15;
    const c = this.sim.cars[this.localIdx];
    const spec = this.sim.specs[this.localIdx];
    const st = this.sim.standings();
    useHud.getState().set({
      phase: this.sim.phase, countdown: Math.max(0, -this.sim.time),
      rank: this.sim.ranks[this.localIdx], total: this.entrants.length,
      lap: Math.min(this.opts.laps, Math.max(1, c.lapsDone + 1)), laps: this.opts.laps,
      time: c.finished ? c.finishTime : Math.max(0, this.sim.time), lapTime: c.finished ? c.lastLap : Math.max(0, this.sim.time - c.lapStart),
      bestLap: c.bestLap, lastLap: c.lastLap, speed: Math.abs(c.v), nitro: c.nitro, nitroMax: spec.stats.boostCapacity, nitroActive: c.nitroActive,
      powerup: c.powerup, drift: c.drift.active ? c.drift.time : 0, driftMult: c.drift.mult, drifting: c.drift.active,
      boost: c.padBoost > 0 || c.turbo > 0 ? 1 : 0, rows: this.buildRows(st), wrongWay: c.wrongWay > 1.2, crashed: c.crash > 0,
      airborne: !c.grounded, shield: c.shield, magnet: c.magnet, fps: 0, progress: this.sim.track.wrapS(c.s) / this.sim.track.length,
      ghostDelta: null,
    });
  }

  private updateAudio() {
    const c = this.sim.cars[this.localIdx];
    let oppDist = 999, oppSpeed = 0;
    this.sim.cars.forEach((o, i) => {
      if (i === this.localIdx) return;
      const d = Math.hypot(o.pos.x - c.pos.x, o.pos.y - c.pos.y, o.pos.z - c.pos.z);
      if (d < oppDist) { oppDist = d; oppSpeed = o.v; }
    });
    this.audio.updateEngine({ speed: c.v, throttle: c.throttle, drifting: c.drift.active ? 1 : 0, nitro: c.nitroActive, airborne: !c.grounded, oppDist, oppSpeed });
  }

  private checkFinish(dt: number) {
    if (this.sim.phase !== 'finished' || this.resultsSent) return;
    if (this.finishedAt < 0) { this.finishedAt = 0; this.setCinematic(true, this.localIdx); }
    this.finishedAt += dt;
    if (this.finishedAt > 3.2) {
      this.resultsSent = true;
      this.opts.onFinish?.(this.sim.results(), 'you');
    }
  }

  dispose() {
    this.input.detach();
    if (this.ghostView) { this.world.scene.remove(this.ghostView.root); this.ghostView.dispose(); }
    if (!this.opts.demo) { this.audio.stopEngine(); useHud.setState({ active: false }); }
    super.dispose();
  }
}

export const snapshotCar = cloneCar;
void EMPTY_INPUT;
void getTrackDef;
