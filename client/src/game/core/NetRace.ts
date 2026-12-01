import * as THREE from 'three';
import {
  RaceSim, DT, EV, FLAG, stepCar, cloneCar, sanitizeCustom,
  type Entrant, type CarState, type CarInput, type SnapshotPayload, type EventsPayload, type ResultsPayload,
  type RaceStartPayload, type RaceResults, type Standing, type CompactCar, type PowerupType, type Personality,
} from '@turbo/shared';
import { RaceView } from './RaceView';
import type { TrackWorld } from '../scenes/TrackWorld';
import { InputManager } from './Input';
import { getSocket } from '../../services/socket';
import { useHud } from '../../store/hud';
import { SimpleCollisionProvider } from '@turbo/shared';

const PU: (PowerupType | null)[] = [null, 'nitro', 'shield', 'turbo', 'shockwave', 'magnet'];
const INTERP_DELAY = 0.1;

interface Snap { time: number; cars: CompactCar[] }

/**
 * Online race. The server is authoritative; this client:
 *  - sends sequenced inputs at the fixed tick rate,
 *  - predicts its own car with the shared physics and reconciles on every snapshot,
 *  - renders remote cars ~100ms in the past, interpolating between snapshots.
 */
export class NetRace extends RaceView {
  private sim: RaceSim; // used for track, specs and prediction context only
  private input = new InputManager();
  private pred: CarState;
  private predPrev = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
  private pending: (CarInput & { seq: number })[] = [];
  private outbox: (CarInput & { seq: number })[] = [];
  private seq = 0;
  private acc = 0;
  private snaps: Snap[] = [];
  private offset: number | null = null; // serverTime - localTime
  private phase: 'countdown' | 'racing' | 'finished' = 'countdown';
  private serverTime = -3.5;
  private standings: Standing[] = [];
  private items = { pickups: [] as boolean[], bolts: [] as boolean[], obstacles: [] as boolean[] };
  private connected: boolean[] = [];
  private errOffset = new THREE.Vector3();
  private raceId: number;
  private you: CarState | null = null;
  private onResults: (r: RaceResults, myId: string) => void;
  private resultsAt = -1;
  private pendingResults: RaceResults | null = null;
  private tickN = 0;
  private lastRemote: CarState[] = [];
  private listeners: [string, (...a: never[]) => void][] = [];
  private pingMs = 0;
  private pingTimer = 0;

  constructor(world: TrackWorld, start: RaceStartPayload, onResults: (r: RaceResults, myId: string) => void) {
    const entrants: Entrant[] = start.entrants.map((e) => ({ ...e, custom: sanitizeCustom(e.custom, e.carId), personality: e.personality as Personality | undefined }));
    super(world, entrants, start.youIdx, false);
    this.raceId = start.raceId;
    this.onResults = onResults;
    this.sim = new RaceSim({ track: world.track, entrants, runAI: false, collision: new SimpleCollisionProvider(), settings: { ...start.settings }, seed: start.seed });
    this.pred = cloneCar(this.sim.cars[start.youIdx]);
    this.lastRemote = this.sim.cars.map((c) => cloneCar(c));
    this.items = { pickups: world.track.pickups.map(() => true), bolts: world.track.bolts.map(() => true), obstacles: world.track.obstacles.map(() => true) };
    this.connected = entrants.map(() => true);
    this.sim.cars.forEach((c, i) => this.applyCompact(i, compactOf(c)));
    this.input.attach();
    this.input.onPause = () => useHud.setState({ paused: !useHud.getState().paused });
    const s = getSocket();
    const on = <T,>(ev: string, fn: (p: T) => void) => { s.on(ev, fn as never); this.listeners.push([ev, fn as never]); };
    on<SnapshotPayload>(EV.SNAPSHOT, (p) => this.onSnapshot(p));
    on<EventsPayload>(EV.RACE_EVENTS, (p) => { if (p.raceId === this.raceId) this.handleEvents(p.events, true); });
    on<ResultsPayload>(EV.RACE_RESULTS, (p) => { if (p.raceId === this.raceId || p.raceId === 0) this.pendingResults = p.results; });
    on<unknown>('disconnect', () => useHud.getState().note({ text: 'CONNECTION LOST', sub: 'RECONNECTING…', kind: 'warn' }));
    useHud.setState({ active: true, mode: 'race', net: true, laps: start.settings.laps, total: entrants.length, paused: false, notes: [], phase: 'countdown', trackRecord: 0, ghostDelta: null });
    this.audio.startEngine();
    this.audio.music(true, 'race');
  }

  private onSnapshot(p: SnapshotPayload) {
    if (p.raceId !== this.raceId) return;
    const nowS = performance.now() / 1000;
    const off = p.time - nowS;
    this.offset = this.offset === null || Math.abs(off - this.offset) > 1 ? off : this.offset + (off - this.offset) * 0.08;
    this.phase = p.phase;
    this.snaps.push({ time: p.time, cars: p.cars });
    if (this.snaps.length > 30) this.snaps.shift();
    if (p.standings) this.standings = p.standings;
    if (p.connected) this.connected = p.connected;
    if (p.items) {
      this.items.pickups = this.items.pickups.map((_, i) => !p.items!.p.includes(i));
      this.items.bolts = this.items.bolts.map((_, i) => !p.items!.b.includes(i));
      this.items.obstacles = this.items.obstacles.map((_, i) => !p.items!.o.includes(i));
    }
    if (p.you) this.reconcile(p.you, p.time);
  }

  /** Server state is truth: rewind to it and replay inputs it hasn't processed yet. */
  private reconcile(you: CarState, time: number) {
    this.you = you;
    const before = new THREE.Vector3(this.pred.pos.x, this.pred.pos.y, this.pred.pos.z);
    this.pending = this.pending.filter((i) => i.seq > you.lastSeq);
    const next = cloneCar(you);
    const ctx = { track: this.world.track, spec: this.sim.specs[this.localIdx], time, laps: this.sim.settings.laps, racing: this.phase !== 'countdown', events: [] };
    for (const inp of this.pending) { stepCar(next, inp, ctx, DT); ctx.time += DT; }
    const after = new THREE.Vector3(next.pos.x, next.pos.y, next.pos.z);
    const err = before.sub(after);
    if (err.length() < 6 && next.grounded === this.pred.grounded) this.errOffset.add(err); else this.errOffset.set(0, 0, 0);
    if (this.errOffset.length() > 6) this.errOffset.setLength(6);
    this.pred = next;
  }

  private serverNow() { return this.offset === null ? this.serverTime : performance.now() / 1000 + this.offset; }

  frame(dt: number) {
    this.acc += dt;
    let steps = 0;
    while (this.acc >= DT && steps < 5) {
      this.acc -= DT; steps++;
      this.predPrev.pos.set(this.pred.pos.x, this.pred.pos.y, this.pred.pos.z);
      this.predPrev.quat.set(this.pred.quat.x, this.pred.quat.y, this.pred.quat.z, this.pred.quat.w);
      const raw = useHud.getState().paused ? { throttle: 0, brake: 0, steer: 0, drift: false, nitro: false, usePowerup: false, respawn: false } : this.input.sample(DT);
      const inp = { ...raw, seq: ++this.seq };
      if (this.phase !== 'finished' || !this.pred.finished) {
        this.pending.push(inp);
        this.outbox.push(inp);
        if (this.pending.length > 120) this.pending.shift();
        const events: never[] = [];
        stepCar(this.pred, inp, { track: this.world.track, spec: this.sim.specs[this.localIdx], time: this.serverNow(), laps: this.sim.settings.laps, racing: this.phase !== 'countdown', events }, DT);
        // instant local feedback for cosmetic events; authoritative ones come from the server
        this.handleEvents((events as unknown as { type: string }[]).filter((e) => ['boostPad', 'jump', 'land', 'wallHit', 'drift', 'stunt'].includes(e.type)) as never);
      }
      if (++this.tickN % 2 === 0 && this.outbox.length) {
        getSocket().volatile.emit(EV.INPUT, { raceId: this.raceId, inputs: this.outbox.slice(-6) });
        this.outbox = [];
      }
    }
    if (this.acc > DT * 5) this.acc = 0;
    this.errOffset.multiplyScalar(Math.exp(-dt * 10));
    this.serverTime = this.serverNow();
    // local car
    const alpha = this.acc / DT;
    const v = this.visuals[this.localIdx];
    this.fillFromState(v, this.pred);
    if (this.predPrev.pos.distanceToSquared(v.pos) < 100) { v.pos.lerpVectors(this.predPrev.pos, v.pos, alpha); v.quat.slerpQuaternions(this.predPrev.quat, v.quat, alpha); }
    v.pos.add(this.errOffset);
    // remote cars
    const rt = this.serverTime - INTERP_DELAY;
    for (let i = 0; i < this.entrants.length; i++) if (i !== this.localIdx) this.interpolate(i, rt);
    this.countdownAudio(this.serverTime);
    this.render(dt, this.items, this.phase === 'countdown' ? this.serverTime : this.serverTime + 10);
    this.publishHud(dt);
    this.audioUpdate();
    this.pingTimer -= dt;
    if (this.pingTimer <= 0) { this.pingTimer = 2; const t0 = performance.now(); getSocket().emit(EV.PING, t0, () => { this.pingMs = Math.round(performance.now() - t0); }); }
    if (this.pendingResults) {
      if (this.resultsAt < 0) { this.resultsAt = 0; this.setCinematic(true, this.localIdx); }
      this.resultsAt += dt;
      if (this.resultsAt > 2.5) { const r = this.pendingResults; this.pendingResults = null; this.onResults(r, this.entrants[this.localIdx].id); }
    }
  }

  private interpolate(i: number, rt: number) {
    const s = this.snaps;
    if (!s.length) return;
    let a = s[0], b = s[s.length - 1];
    for (let k = 0; k < s.length - 1; k++) if (s[k].time <= rt && s[k + 1].time >= rt) { a = s[k]; b = s[k + 1]; break; }
    if (rt > b.time) a = b;
    const t = b.time > a.time ? Math.min(1, Math.max(0, (rt - a.time) / (b.time - a.time))) : 1;
    const ca = a.cars[i], cb = b.cars[i];
    if (!ca || !cb) return;
    this.applyCompact(i, cb);
    const v = this.visuals[i];
    const pa = new THREE.Vector3(ca[0], ca[1], ca[2]), pb = new THREE.Vector3(cb[0], cb[1], cb[2]);
    if (pa.distanceToSquared(pb) < 400) {
      v.pos.lerpVectors(pa, pb, t);
      v.quat.slerpQuaternions(new THREE.Quaternion(ca[3], ca[4], ca[5], ca[6]).normalize(), new THREE.Quaternion(cb[3], cb[4], cb[5], cb[6]).normalize(), t);
      v.vel.copy(pb).sub(pa).divideScalar(Math.max(0.016, b.time - a.time));
    }
  }

  private applyCompact(i: number, c: CompactCar) {
    const v = this.visuals[i];
    const f = c[9];
    v.pos.set(c[0], c[1], c[2]); v.quat.set(c[3], c[4], c[5], c[6]).normalize();
    v.speed = c[7]; v.steer = c[8]; v.grounded = !!(f & FLAG.GROUNDED); v.nitro = !!(f & FLAG.NITRO); v.braking = !!(f & FLAG.BRAKE);
    v.drifting = !!(f & FLAG.DRIFT); v.crashed = !!(f & FLAG.CRASH); v.shield = !!(f & FLAG.SHIELD); v.boost = !!(f & FLAG.BOOST);
    v.invuln = !!(f & FLAG.INVULN); v.magnet = !!(f & FLAG.MAGNET); v.slow = !!(f & FLAG.SLOW); v.turbo = !!(f & FLAG.TURBO);
    v.spinAngle = c[13]; v.throttle = c[15] ?? 0; v.driftDir = c[16] ?? 0;
    const r = this.lastRemote[i];
    if (r) { r.s = c[10]; r.d = c[11]; r.v = c[7]; r.powerup = PU[c[14]] ?? null; }
  }

  private fillFromState(v: (typeof this.visuals)[number], c: CarState) {
    v.pos.set(c.pos.x, c.pos.y, c.pos.z); v.quat.set(c.quat.x, c.quat.y, c.quat.z, c.quat.w);
    v.vel.set(c.vel.x, c.vel.y, c.vel.z);
    v.speed = c.v; v.steer = c.steerVis; v.throttle = c.throttle; v.grounded = c.grounded; v.nitro = c.nitroActive; v.braking = c.braking;
    v.drifting = c.drift.active; v.driftDir = c.drift.dir; v.crashed = c.crash > 0; v.shield = c.shield > 0; v.boost = c.padBoost > 0;
    v.turbo = c.turbo > 0; v.invuln = c.invuln > 0; v.magnet = c.magnet > 0; v.slow = c.slow > 0; v.spinAngle = c.spinAngle;
  }

  private publishHud(dt: number) {
    this.hudTimer -= dt;
    if (this.hudTimer > 0) return;
    this.hudTimer = 1 / 15;
    const c = this.pred;
    const auth = this.you ?? c;
    const spec = this.sim.specs[this.localIdx];
    const me = this.standings.find((s) => s.id === this.entrants[this.localIdx].id);
    const time = this.serverTime;
    useHud.getState().set({
      phase: this.phase, countdown: Math.max(0, -time), rank: me?.rank ?? this.localIdx + 1, total: this.entrants.length,
      lap: Math.min(this.sim.settings.laps, Math.max(1, auth.lapsDone + 1)), laps: this.sim.settings.laps,
      time: auth.finished ? auth.finishTime : Math.max(0, time), lapTime: auth.finished ? auth.lastLap : Math.max(0, time - auth.lapStart),
      bestLap: auth.bestLap, lastLap: auth.lastLap, speed: Math.abs(c.v), nitro: c.nitro, nitroMax: spec.stats.boostCapacity, nitroActive: c.nitroActive,
      powerup: auth.powerup, drift: c.drift.active ? c.drift.time : 0, driftMult: c.drift.mult, drifting: c.drift.active,
      boost: c.padBoost > 0 || c.turbo > 0 ? 1 : 0, rows: this.buildRows(this.standings, this.connected), wrongWay: c.wrongWay > 1.2,
      crashed: c.crash > 0, airborne: !c.grounded, shield: auth.shield, magnet: auth.magnet, ping: this.pingMs,
      progress: this.world.track.wrapS(c.s) / this.world.track.length,
    });
  }

  private audioUpdate() {
    const c = this.pred;
    let oppDist = 999, oppSpeed = 0;
    this.visuals.forEach((o, i) => {
      if (i === this.localIdx) return;
      const d = o.pos.distanceTo(this.visuals[this.localIdx].pos);
      if (d < oppDist) { oppDist = d; oppSpeed = o.speed; }
    });
    this.audio.updateEngine({ speed: c.v, throttle: c.throttle, drifting: c.drift.active ? 1 : 0, nitro: c.nitroActive, airborne: !c.grounded, oppDist, oppSpeed });
  }

  dispose() {
    const s = getSocket();
    this.listeners.forEach(([ev, fn]) => s.off(ev, fn as never));
    this.input.detach();
    this.audio.stopEngine();
    useHud.setState({ active: false });
    super.dispose();
  }
}

function compactOf(c: CarState): CompactCar {
  return [c.pos.x, c.pos.y, c.pos.z, c.quat.x, c.quat.y, c.quat.z, c.quat.w, c.v, c.steerVis, FLAG.GROUNDED, c.s, c.d, c.nitro, 0, 0, 0, 0];
}
