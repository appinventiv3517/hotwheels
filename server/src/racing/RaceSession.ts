import {
  RaceSim, getTrack, getTrackDef, DT, TICK_RATE, SNAPSHOT_RATE, FLAG, EMPTY_INPUT,
  type CarInput, type CarState, type Entrant, type SimEvent, type SnapshotPayload, type CompactCar, type RaceResults,
  type Difficulty, type TrackId,
} from '@turbo/shared';
import { makeCollisionProvider } from '../physics/collision';

const r2 = (x: number) => Math.round(x * 100) / 100;
const r3 = (x: number) => Math.round(x * 1000) / 1000;
const PU_CODE: Record<string, number> = { nitro: 1, shield: 2, turbo: 3, shockwave: 4, magnet: 5 };

export function compactCar(c: CarState): CompactCar {
  let flags = 0;
  if (c.grounded) flags |= FLAG.GROUNDED;
  if (c.nitroActive) flags |= FLAG.NITRO;
  if (c.braking) flags |= FLAG.BRAKE;
  if (c.drift.active) flags |= FLAG.DRIFT;
  if (c.crash > 0) flags |= FLAG.CRASH;
  if (c.shield > 0) flags |= FLAG.SHIELD;
  if (c.padBoost > 0) flags |= FLAG.BOOST;
  if (c.invuln > 0) flags |= FLAG.INVULN;
  if (c.magnet > 0) flags |= FLAG.MAGNET;
  if (c.slow > 0) flags |= FLAG.SLOW;
  if (c.turbo > 0) flags |= FLAG.TURBO;
  if (c.finished) flags |= FLAG.FINISHED;
  return [
    r2(c.pos.x), r2(c.pos.y), r2(c.pos.z), r3(c.quat.x), r3(c.quat.y), r3(c.quat.z), r3(c.quat.w),
    r2(c.v), r2(c.steerVis), flags, r2(c.s), r2(c.d), r2(c.nitro), r2(c.spinAngle), c.powerup ? PU_CODE[c.powerup] : 0,
    r2(c.throttle), r2(c.drift.dir),
  ];
}

export interface SessionHooks {
  /** per-human snapshot delivery (idx = car index) */
  sendSnapshot(idx: number, snap: SnapshotPayload): void;
  broadcastEvents(events: SimEvent[]): void;
  finished(results: RaceResults): void;
}

/**
 * Server-authoritative race: owns the simulation, consumes validated player inputs
 * (one per tick, in order), simulates AI, and streams snapshots.
 */
export class RaceSession {
  readonly sim: RaceSim;
  readonly raceId: number;
  readonly humanIdx: number[];
  private queues = new Map<number, (CarInput & { seq: number })[]>();
  private last = new Map<number, CarInput>();
  private lastSeq = new Map<number, number>();
  private timer: NodeJS.Timeout | null = null;
  private acc = 0;
  private lastTime = 0;
  private pendingEvents: SimEvent[] = [];
  private snapCounter = 0;
  connected: boolean[];
  done = false;

  constructor(raceId: number, opts: { trackId: TrackId; laps: number; difficulty: Difficulty; entrants: Entrant[]; seed: number }, private hooks: SessionHooks) {
    this.raceId = raceId;
    const track = getTrack(getTrackDef(opts.trackId));
    this.sim = new RaceSim({
      track, entrants: opts.entrants, seed: opts.seed, collision: makeCollisionProvider(),
      settings: { trackId: opts.trackId, laps: opts.laps, mode: 'race', difficulty: opts.difficulty },
    });
    this.humanIdx = opts.entrants.map((e, i) => (e.isBot ? -1 : i)).filter((i) => i >= 0);
    this.connected = opts.entrants.map(() => true);
  }

  start() {
    this.lastTime = performance.now();
    this.timer = setInterval(() => this.loop(), 1000 / TICK_RATE / 2);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  pushInputs(idx: number, inputs: (CarInput & { seq: number })[]) {
    let q = this.queues.get(idx);
    if (!q) { q = []; this.queues.set(idx, q); }
    const lastSeq = this.lastSeq.get(idx) ?? -1;
    for (const i of inputs) {
      const tail = q.length ? q[q.length - 1].seq : lastSeq;
      if (i.seq > tail) q.push(i);
    }
    // never let a client build up a big backlog (latency / speed-hack protection)
    if (q.length > 12) q.splice(0, q.length - 6);
  }

  setConnected(idx: number, on: boolean) {
    this.connected[idx] = on;
    this.sim.setAutopilot(idx, !on || this.sim.cars[idx].finished);
    if (on) this.queues.set(idx, []);
  }

  private loop() {
    const now = performance.now();
    this.acc += (now - this.lastTime) / 1000;
    this.lastTime = now;
    let steps = 0;
    while (this.acc >= DT && steps < 6) {
      this.acc -= DT;
      steps++;
      this.tick();
      if (this.done) return;
    }
    if (this.acc > DT * 6) this.acc = 0; // event loop stalled: don't spiral
  }

  private tick() {
    const sim = this.sim;
    const inputs: (CarInput | undefined)[] = [];
    for (const idx of this.humanIdx) {
      const q = this.queues.get(idx) ?? [];
      // consume one input per tick; catch up gently when the queue grows
      let inp = q.shift();
      if (q.length > 4) inp = q.shift() ?? inp;
      if (inp) {
        this.last.set(idx, inp);
        this.lastSeq.set(idx, inp.seq);
        inputs[idx] = inp;
      } else {
        const l = this.last.get(idx) ?? EMPTY_INPUT;
        inputs[idx] = { ...l, usePowerup: false, respawn: false, seq: undefined };
      }
    }
    sim.step(inputs);
    this.pendingEvents.push(...sim.takeEvents());
    this.snapCounter++;
    if (this.snapCounter % Math.round(TICK_RATE / SNAPSHOT_RATE) === 0 || sim.phase === 'finished') this.sendSnapshots();
    if (sim.phase === 'finished' && !this.done) {
      this.done = true;
      this.stop();
      this.hooks.finished(sim.results());
    }
  }

  private sendSnapshots() {
    const sim = this.sim;
    if (this.pendingEvents.length) { this.hooks.broadcastEvents(this.pendingEvents); this.pendingEvents = []; }
    const cars = sim.cars.map(compactCar);
    const includeStandings = this.snapCounter % (Math.round(TICK_RATE / SNAPSHOT_RATE) * 2) === 0 || sim.phase === 'finished';
    const inactive = (flags: boolean[]) => flags.map((f, i) => (f ? -1 : i)).filter((i) => i >= 0);
    const base: SnapshotPayload = {
      raceId: this.raceId, tick: sim.tick, time: r3(sim.time), phase: sim.phase, cars,
      standings: includeStandings ? sim.standings() : undefined,
      items: { p: inactive(sim.items.pickups), b: inactive(sim.items.bolts), o: inactive(sim.items.obstacles) },
      connected: this.connected,
    };
    for (const idx of this.humanIdx) {
      if (!this.connected[idx]) continue;
      const you = { ...sim.cars[idx], lastSeq: this.lastSeq.get(idx) ?? 0 };
      this.hooks.sendSnapshot(idx, { ...base, you });
    }
  }
}
