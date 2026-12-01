import {
  COUNTDOWN_SECONDS, DT, FINISH_GRACE_SECONDS, PICKUP_RESPAWN, BOLT_RESPAWN, OBSTACLE_RESPAWN, SHIELD_TIME,
  TURBO_TIME, MAGNET_TIME, SHOCKWAVE_RADIUS, POWERUP_COOLDOWN, CAR_LENGTH, CAR_WIDTH,
} from '../constants';
import { vdist, vsub, vdot, vnorm, vaddScaled, clamp } from '../math/vec';
import { Rng, hashString } from '../math/rng';
import type { Track } from '../track/track';
import { getCar, type CarSpec } from '../configs/cars';
import type {
  CarState, CarInput, Entrant, RaceSettings, SimEvent, Standing, RaceResults, RaceResultEntry, PowerupType,
} from '../types';
import { EMPTY_INPUT } from '../types';
import { createCar, stepCar, raceProgress, type CarContext, endDrift, syncGroundPose, cloneCar } from './car';
import { AIDriver, type AIWorld } from '../ai/driver';
import { SimpleCollisionProvider, type CollisionProvider, type ItemState } from './collision';

export type RacePhase = 'countdown' | 'racing' | 'finished';
const POINTS = [25, 18, 15, 12, 10, 8, 6, 4];

export interface RaceSimOptions {
  track: Track;
  settings: RaceSettings;
  entrants: Entrant[];
  collision?: CollisionProvider;
  seed?: number;
  /** if false, AI is not run for bots (client-side prediction mirrors) */
  runAI?: boolean;
}

/**
 * Authoritative race simulation. Identical code runs on the server (multiplayer) and in the
 * browser (single-player / time trial). Fixed time step = DT.
 */
export class RaceSim {
  readonly track: Track;
  readonly settings: RaceSettings;
  readonly entrants: Entrant[];
  readonly specs: CarSpec[];
  readonly cars: CarState[];
  readonly bots = new Map<number, AIDriver>();
  phase: RacePhase = 'countdown';
  time = -COUNTDOWN_SECONDS;
  tick = 0;
  events: SimEvent[] = [];
  items: ItemState;
  pickupTimers: number[];
  boltTimers: number[];
  obstacleTimers: number[];
  firstFinish = -1;
  ranks: number[] = [];
  private collision: CollisionProvider;
  private rng: Rng;
  private runAI: boolean;
  private lastCount = Math.ceil(COUNTDOWN_SECONDS);
  private overtakeCd: number[] = [];

  constructor(opts: RaceSimOptions) {
    this.track = opts.track;
    this.settings = opts.settings;
    this.entrants = opts.entrants;
    this.runAI = opts.runAI ?? true;
    this.rng = new Rng(opts.seed ?? 1234);
    this.specs = opts.entrants.map((e) => getCar(e.carId));
    // starting grid: rows of 3 behind the line, humans placed at the back for a fair fight
    const L = this.track.length;
    const w = this.track.width[0];
    this.cars = opts.entrants.map((e, i) => {
      const row = Math.floor(i / 3), col = i % 3;
      const lanes = [-w * 0.28, 0, w * 0.28];
      const car = createCar(e.id, i, this.track, L - 8 - row * 8.5 - col * 1.5, lanes[col], this.specs[i]);
      car.safeS = car.s;
      return car;
    });
    opts.entrants.forEach((e, i) => {
      if (e.isBot) this.bots.set(i, new AIDriver(e.difficulty ?? opts.settings.difficulty, e.personality ?? 'technical', hashString(e.id) ^ (opts.seed ?? 7)));
    });
    this.items = {
      pickups: this.track.pickups.map(() => true),
      bolts: this.track.bolts.map(() => true),
      obstacles: this.track.obstacles.map(() => true),
    };
    this.pickupTimers = this.track.pickups.map(() => 0);
    this.boltTimers = this.track.bolts.map(() => 0);
    this.obstacleTimers = this.track.obstacles.map(() => 0);
    this.overtakeCd = this.cars.map(() => 0);
    this.collision = opts.collision ?? new SimpleCollisionProvider();
    this.collision.init(this.track);
    this.ranks = this.cars.map((_, i) => i + 1);
    this.updateRanks();
  }

  ctx(i: number): CarContext {
    return {
      track: this.track, spec: this.specs[i], time: this.time, laps: this.settings.laps,
      racing: this.phase !== 'countdown', events: this.events,
    };
  }

  /** Ensure a car is driven by the AI (finished humans, disconnected players). */
  setAutopilot(i: number, on: boolean) {
    this.cars[i].autopilot = on;
    if (on && !this.bots.has(i)) this.bots.set(i, new AIDriver('medium', 'technical', i * 977 + 13));
  }

  aiWorld(i: number): AIWorld {
    const car = this.cars[i];
    let bestHuman = -Infinity;
    this.cars.forEach((c, k) => { if (!this.entrants[k].isBot) bestHuman = Math.max(bestHuman, raceProgress(c, this.track)); });
    return {
      track: this.track, cars: this.cars, pickupActive: this.items.pickups, obstacleActive: this.items.obstacles,
      time: this.time, leadOverHumans: bestHuman === -Infinity ? 0 : raceProgress(car, this.track) - bestHuman,
    };
  }

  /** Advance one fixed tick. `inputs[i]` is used for human cars; bots use their AI. */
  step(inputs: (CarInput | undefined)[]) {
    this.tick++;
    this.time += DT;
    if (this.phase === 'countdown') {
      const c = Math.ceil(-this.time);
      if (c < this.lastCount && c >= 0) { this.lastCount = c; }
      if (this.time >= 0) { this.phase = 'racing'; this.time = 0; this.events.push({ type: 'go' }); }
    }
    if (this.phase === 'finished') {
      // victory laps: everyone is on autopilot, no more race logic
      for (let i = 0; i < this.cars.length; i++) {
        const car = this.cars[i];
        if (!this.bots.has(i)) this.setAutopilot(i, true);
        const inp = this.runAI ? this.bots.get(i)!.decide(car, this.specs[i], this.aiWorld(i)) : (inputs[i] ?? EMPTY_INPUT);
        stepCar(car, { ...inp, usePowerup: false }, this.ctx(i), DT);
      }
      return;
    }
    for (let i = 0; i < this.cars.length; i++) {
      const car = this.cars[i];
      const ctx = this.ctx(i);
      let inp: CarInput = inputs[i] ?? EMPTY_INPUT;
      const bot = this.bots.get(i);
      if (bot && this.runAI && (this.entrants[i].isBot || car.autopilot) && this.phase === 'racing') inp = bot.decide(car, this.specs[i], this.aiWorld(i));
      if (this.phase === 'racing') this.handlePowerupUse(i, inp);
      stepCar(car, inp, ctx, DT);
      car.prevUse = inp.usePowerup;
      if (inp.seq !== undefined) car.lastSeq = inp.seq;
    }
    if (this.phase === 'racing') {
      this.updateItems();
      this.handleCollisions();
      this.updateRanks();
      this.checkEnd();
    }
  }

  // ------------------------------------------------------------------
  private handlePowerupUse(i: number, inp: CarInput) {
    const car = this.cars[i];
    const edge = inp.usePowerup && !car.prevUse;
    if (!edge || !car.powerup || car.powerupCd > 0 || car.crash > 0) return;
    const p = car.powerup;
    car.powerup = null;
    car.powerupCd = POWERUP_COOLDOWN;
    const st = this.specs[i].stats;
    switch (p) {
      case 'nitro': car.nitro = st.boostCapacity; break;
      case 'shield': car.shield = SHIELD_TIME; break;
      case 'turbo': car.turbo = TURBO_TIME; break;
      case 'magnet': car.magnet = MAGNET_TIME; break;
      case 'shockwave': {
        this.events.push({ type: 'shockwave', car: i, pos: { ...car.pos }, value: SHOCKWAVE_RADIUS });
        this.cars.forEach((o, k) => {
          if (k === i || o.crash > 0 || o.finished) return;
          if (vdist(o.pos, car.pos) > SHOCKWAVE_RADIUS) return;
          if (o.shield > 0) { o.shield = 0; this.events.push({ type: 'shieldBlock', car: k, other: i, pos: { ...o.pos } }); return; }
          o.slow = 1.8;
          o.v *= 0.6;
          if (o.grounded) { o.spin = 0.7 * (1.2 - this.specs[k].stats.stability); o.spinAngle = 0.01; }
          endDrift(o, this.ctx(k), true);
        });
        break;
      }
    }
    this.events.push({ type: 'usePowerup', car: i, powerup: p, pos: { ...car.pos } });
  }

  private rollPowerup(i: number): PowerupType {
    const n = this.cars.length;
    const frac = n > 1 ? (this.ranks[i] - 1) / (n - 1) : 0.5; // 0 = leader
    const table: [PowerupType, number][] = [
      ['nitro', 3 - frac], ['shield', 2.2 - frac], ['magnet', 1.5],
      ['turbo', 0.6 + frac * 2.6], ['shockwave', 0.5 + frac * 2.2],
    ];
    if (this.settings.mode === 'timetrial') return 'nitro';
    const total = table.reduce((a, b) => a + b[1], 0);
    let r = this.rng.next() * total;
    for (const [p, wgt] of table) { r -= wgt; if (r <= 0) return p; }
    return 'nitro';
  }

  private updateItems() {
    const res = this.collision.query(this.cars, this.items);
    for (const h of res.hits) {
      const car = this.cars[h.car];
      if (car.crash > 0) continue;
      if (h.kind === 'pickup') {
        if (!this.items.pickups[h.idx] || car.powerup) continue;
        this.items.pickups[h.idx] = false;
        this.pickupTimers[h.idx] = PICKUP_RESPAWN;
        car.powerup = this.rollPowerup(h.car);
        this.events.push({ type: 'pickup', car: h.car, item: h.idx, powerup: car.powerup, pos: { ...car.pos } });
      } else if (h.kind === 'bolt') {
        if (!this.items.bolts[h.idx]) continue;
        this.items.bolts[h.idx] = false;
        this.boltTimers[h.idx] = BOLT_RESPAWN;
        car.nitro = Math.min(this.specs[h.car].stats.boostCapacity, car.nitro + 12);
        car.stuntScore += 50;
        this.events.push({ type: 'bolt', car: h.car, item: h.idx, pos: { ...car.pos } });
      } else if (h.kind === 'obstacle') {
        if (!this.items.obstacles[h.idx]) continue;
        this.items.obstacles[h.idx] = false;
        this.obstacleTimers[h.idx] = OBSTACLE_RESPAWN;
        if (car.shield <= 0 && car.invuln <= 0) {
          car.v *= 0.72;
          if (car.grounded) { car.spin = 0.35 * (1.2 - this.specs[h.car].stats.stability); car.spinAngle = 0.01; }
        }
        this.events.push({ type: 'obstacle', car: h.car, item: h.idx, pos: { ...car.pos }, value: car.v });
      }
    }
    const tickDown = (timers: number[], flags: boolean[]) => {
      for (let k = 0; k < timers.length; k++) if (!flags[k]) { timers[k] -= DT; if (timers[k] <= 0) flags[k] = true; }
    };
    tickDown(this.pickupTimers, this.items.pickups);
    tickDown(this.boltTimers, this.items.bolts);
    tickDown(this.obstacleTimers, this.items.obstacles);
    this.collisionPairs = res.carPairs;
  }
  private collisionPairs: [number, number][] = [];

  private handleCollisions() {
    // pairs come from the previous query (updateItems runs right after) – resolve the latest set
    for (const [i, j] of this.collisionPairs) this.resolvePair(i, j);
  }

  private resolvePair(i: number, j: number) {
    const a = this.cars[i], b = this.cars[j];
    if (a.crash > 0 || b.crash > 0 || a.invuln > 0 || b.invuln > 0) return;
    const tr = this.track;
    const sa = this.specs[i].stats, sb = this.specs[j].stats;
    if (a.grounded && b.grounded) {
      const ds = tr.deltaS(a.s, b.s); // + => b ahead
      const dd = b.d - a.d;
      const penS = CAR_LENGTH - Math.abs(ds);
      const penD = CAR_WIDTH - Math.abs(dd);
      if (penS <= 0 || penD <= 0) return;
      let intensity = 0;
      if (penD < penS * 0.8) {
        // side-by-side bump
        const side = Math.sign(dd) || 1;
        a.d -= side * penD * 0.5; b.d += side * penD * 0.5;
        const rel = (a.v * Math.sin(a.psi) + a.vLat) - (b.v * Math.sin(b.psi) + b.vLat);
        intensity = Math.abs(rel) + 4;
        const push = 3 + Math.abs(rel) * 0.5;
        a.vLat = -side * push * (b.shield > 0 ? 2 : 1) * (1.2 - sa.stability * 0.5);
        b.vLat = side * push * (a.shield > 0 ? 2 : 1) * (1.2 - sb.stability * 0.5);
        if (intensity > 20) {
          if (a.shield <= 0 && sa.stability < sb.stability + 0.2) { a.spin = 0.45 * (1.2 - sa.stability); a.spinAngle = -side * 0.01; }
          if (b.shield <= 0 && sb.stability < sa.stability + 0.2) { b.spin = 0.45 * (1.2 - sb.stability); b.spinAngle = side * 0.01; }
        }
      } else {
        // rear-end: the car behind transfers momentum to the one ahead
        const [back, front] = ds > 0 ? [a, b] : [b, a];
        const sh = Math.sign(ds) || 1;
        a.s = tr.wrapS(a.s - sh * penS * 0.5); b.s = tr.wrapS(b.s + sh * penS * 0.5);
        const dv = back.v - front.v;
        intensity = Math.abs(dv);
        if (dv > 0) {
          front.v += dv * 0.55;
          back.v -= dv * 0.65;
          if (dv > 26 && front.shield <= 0) { front.spin = 0.4; front.spinAngle = 0.01; }
        }
      }
      syncGroundPose(a, tr.frame(a.s));
      syncGroundPose(b, tr.frame(b.s));
      if (intensity > 6) this.events.push({ type: 'carHit', car: i, other: j, pos: vaddScaled(a.pos, vsub(b.pos, a.pos), 0.5), value: intensity });
    } else {
      // at least one airborne: world-space separation
      const n = vnorm(vsub(b.pos, a.pos));
      const rel = vdot(vsub(a.vel, b.vel), n);
      if (rel > 0) {
        if (!a.grounded) a.vel = vaddScaled(a.vel, n, -rel * 0.6);
        if (!b.grounded) b.vel = vaddScaled(b.vel, n, rel * 0.6);
        if (a.grounded) a.v -= rel * 0.3;
        if (b.grounded) b.v += rel * 0.3;
        this.events.push({ type: 'carHit', car: i, other: j, pos: vaddScaled(a.pos, vsub(b.pos, a.pos), 0.5), value: rel });
      }
    }
  }

  // ------------------------------------------------------------------
  private updateRanks() {
    const order = this.cars.map((c, i) => ({ i, p: raceProgress(c, this.track) })).sort((x, y) => y.p - x.p);
    const prev = this.ranks.slice();
    order.forEach((o, r) => { this.ranks[o.i] = r + 1; });
    if (this.phase !== 'racing') return;
    for (let i = 0; i < this.cars.length; i++) {
      this.overtakeCd[i] = Math.max(0, this.overtakeCd[i] - DT);
      if (this.ranks[i] < prev[i] && this.overtakeCd[i] <= 0 && !this.cars[i].finished && this.time > 3) {
        const passed = prev.findIndex((r, k) => k !== i && r === this.ranks[i] && this.ranks[k] > r);
        this.cars[i].overtakes++;
        this.overtakeCd[i] = 1.5;
        this.events.push({ type: 'overtake', car: i, other: passed >= 0 ? passed : undefined, value: this.ranks[i] });
      }
    }
  }

  standings(): Standing[] {
    const L = this.track.length;
    const leader = this.cars.find((_, i) => this.ranks[i] === 1)!;
    const lp = raceProgress(leader, this.track);
    return this.cars
      .map((c, i) => ({
        id: c.id, rank: this.ranks[i], lap: clamp(c.lapsDone + 1, 1, this.settings.laps),
        progress: raceProgress(c, this.track) / L, finished: c.finished, finishTime: c.finishTime,
        gap: c.finished ? c.finishTime - (leader.finished ? leader.finishTime : 0) : (lp - raceProgress(c, this.track)) / Math.max(20, c.v || 40),
      }))
      .sort((a, b) => a.rank - b.rank);
  }

  private humansDone(): boolean {
    const humans = this.cars.filter((_, i) => !this.entrants[i].isBot);
    return humans.length > 0 && humans.every((c) => c.finished);
  }

  private checkEnd() {
    const firstDone = this.cars.find((c) => c.finished);
    if (firstDone && this.firstFinish < 0) this.firstFinish = this.time;
    // finished humans are taken over by the autopilot (victory lap)
    this.cars.forEach((c, i) => { if (c.finished && !this.entrants[i].isBot && !c.autopilot) this.setAutopilot(i, true); });
    const allDone = this.cars.every((c) => c.finished);
    if (allDone) { this.phase = 'finished'; return; }
    if (this.humansDone()) { this.fastForward(); return; }
    if (this.firstFinish >= 0 && this.time - this.firstFinish > FINISH_GRACE_SECONDS) this.closeRace();
  }

  /** All humans finished: simulate the bots to the line without rendering. */
  fastForward(maxSeconds = 150) {
    const saved = this.events;
    // remember where everyone physically is so the visuals don't jump after the results are computed
    const poses = this.cars.map((c) => cloneCar(c));
    const savedTime = this.time, savedTick = this.tick;
    const savedItems = { p: [...this.items.pickups], b: [...this.items.bolts], o: [...this.items.obstacles] };
    const limit = this.time + maxSeconds;
    while (this.phase === 'racing' && this.time < limit && !this.cars.every((c) => c.finished)) {
      this.events = [];
      this.tick++;
      this.time += DT;
      for (let i = 0; i < this.cars.length; i++) {
        const car = this.cars[i];
        if (car.finished) continue;
        const bot = this.bots.get(i);
        const inp = bot ? bot.decide(car, this.specs[i], this.aiWorld(i)) : EMPTY_INPUT;
        this.handlePowerupUse(i, inp);
        stepCar(car, inp, this.ctx(i), DT);
        car.prevUse = inp.usePowerup;
      }
      this.updateItems();
      this.handleCollisions();
      this.updateRanks();
    }
    this.events = saved;
    this.closeRace();
    const keep: (keyof CarState)[] = ['lapsDone', 'nextCp', 'lapStart', 'lastLap', 'bestLap', 'lapTimes', 'finished', 'finishTime', 'estimated', 'driftScore', 'stuntScore', 'boostTime', 'overtakes'];
    this.cars.forEach((c, i) => {
      const result: Partial<CarState> = {};
      for (const k of keep) (result as Record<string, unknown>)[k] = c[k];
      Object.assign(c, poses[i], result);
    });
    this.time = savedTime; this.tick = savedTick;
    this.items.pickups = savedItems.p; this.items.bolts = savedItems.b; this.items.obstacles = savedItems.o;
  }

  /** Close the race: unfinished cars get an estimated time from their remaining distance. */
  closeRace() {
    const L = this.track.length;
    for (const c of this.cars) {
      if (c.finished) continue;
      const remaining = this.settings.laps * L - raceProgress(c, this.track);
      const avg = Math.max(25, (raceProgress(c, this.track) + L) / Math.max(1, this.time));
      c.finishTime = this.time + Math.max(0, remaining) / avg;
      c.finished = true;
      c.estimated = true;
    }
    this.updateRanksFinal();
    this.phase = 'finished';
  }

  private updateRanksFinal() {
    const order = this.cars.map((c, i) => ({ i, t: c.finishTime })).sort((a, b) => a.t - b.t);
    order.forEach((o, r) => { this.ranks[o.i] = r + 1; });
  }

  results(): RaceResults {
    const entries: RaceResultEntry[] = this.cars.map((c, i) => {
      const e = this.entrants[i];
      const rank = this.ranks[i];
      return {
        id: c.id, name: e.name, carId: e.carId, custom: e.custom, isBot: e.isBot, rank,
        finishTime: c.finishTime, estimated: c.estimated, bestLap: c.bestLap, lapTimes: c.lapTimes,
        stuntScore: Math.round(c.stuntScore), driftScore: Math.round(c.driftScore), boostTime: Math.round(c.boostTime * 10) / 10,
        points: POINTS[rank - 1] ?? 0,
      };
    }).sort((a, b) => a.rank - b.rank);
    return { trackId: this.settings.trackId, laps: this.settings.laps, mode: this.settings.mode, entries };
  }

  takeEvents(): SimEvent[] { const e = this.events; this.events = []; return e; }
}
