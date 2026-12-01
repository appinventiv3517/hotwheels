import { BRAKE_DECEL, DT } from '../constants';
import { clamp, wrapAngle, vdist } from '../math/vec';
import { Rng } from '../math/rng';
import { steerCapability, type Track } from '../track/track';
import type { CarState, CarInput, Difficulty, Personality } from '../types';
import type { CarSpec } from '../configs/cars';

export interface AIWorld {
  track: Track;
  cars: CarState[];
  pickupActive: boolean[];
  obstacleActive: boolean[];
  time: number;
  /** progress lead of this car over the best human (positive = ahead). */
  leadOverHumans: number;
}

interface Skill {
  topSpeed: number; throttleCap: number; corner: number; noise: number; mistakeEvery: number;
  nitroUse: number; drift: boolean; items: number; overtake: number;
}
const SKILL: Record<Difficulty, Skill> = {
  easy: { topSpeed: 0.8, throttleCap: 0.84, corner: 0.84, noise: 0.9, mistakeEvery: 7, nitroUse: 0.35, drift: false, items: 0.4, overtake: 0.4 },
  medium: { topSpeed: 0.92, throttleCap: 0.95, corner: 0.96, noise: 0.4, mistakeEvery: 20, nitroUse: 0.75, drift: true, items: 0.75, overtake: 0.8 },
  hard: { topSpeed: 1.0, throttleCap: 1.0, corner: 1.04, noise: 0.08, mistakeEvery: 0, nitroUse: 1, drift: true, items: 1, overtake: 1 },
};

/** Track-aware AI racer: racing line + braking model + tactical layer. */
export class AIDriver {
  readonly difficulty: Difficulty;
  readonly personality: Personality;
  private rng: Rng;
  private sk: Skill;
  private laneBias: number;
  private mistakeT: number;
  private mistakeLeft = 0;
  private mistakeKind = 0;
  private mistakeSteer = 0;
  private itemDelay = 0;
  private stuckT = 0;
  private wrongT = 0;
  private trickDone = false;
  private wobble = 0;

  constructor(difficulty: Difficulty, personality: Personality, seed: number) {
    this.difficulty = difficulty;
    this.personality = personality;
    this.rng = new Rng(seed);
    this.sk = SKILL[difficulty];
    this.laneBias = this.rng.range(-1.5, 1.5);
    this.mistakeT = this.sk.mistakeEvery ? this.rng.range(this.sk.mistakeEvery * 0.5, this.sk.mistakeEvery * 1.5) : Infinity;
  }

  decide(car: CarState, spec: CarSpec, w: AIWorld): CarInput {
    const inp: CarInput = { throttle: 0, brake: 0, steer: 0, drift: false, nitro: false, usePowerup: false, respawn: false };
    if (car.crash > 0) return inp;
    const tr = w.track;
    const sk = this.sk;
    const pers = this.personality;
    const st = spec.stats;

    // ---------------- airborne: hold steady, maybe show off ----------------
    if (!car.grounded) {
      inp.throttle = 1;
      if (car.air.boosted && !this.trickDone && car.air.time > 0.15 && (this.difficulty === 'hard' || pers === 'technical')) {
        inp.drift = true; inp.steer = 1;
        if (Math.abs(car.air.roll) > Math.PI * 2 - 0.25) { this.trickDone = true; inp.drift = false; inp.steer = 0; }
      }
      return inp;
    }
    this.trickDone = false;
    const v = car.v;

    // ---------------- recovery ----------------
    if (Math.abs(v) < 4 && w.time > 1) this.stuckT += DT; else this.stuckT = 0;
    if (Math.abs(car.psi) > 1.7) this.wrongT += DT; else this.wrongT = 0;
    if (this.stuckT > 2.2 || this.wrongT > 1.5) { this.stuckT = 0; this.wrongT = 0; inp.respawn = true; return inp; }

    // ---------------- mistakes ----------------
    this.mistakeT -= DT;
    if (this.mistakeT <= 0) {
      this.mistakeT = this.rng.range(sk.mistakeEvery * 0.6, sk.mistakeEvery * 1.4);
      this.mistakeLeft = this.rng.range(0.4, 0.9);
      this.mistakeKind = this.rng.int(2);
      this.mistakeSteer = this.rng.range(-0.7, 0.7);
    }
    this.wobble += DT * (0.7 + this.rng.next() * 0.2);

    // ---------------- lateral target ----------------
    const look = clamp(9 + Math.abs(v) * 0.28, 9, 34);
    const sAhead = car.s + look;
    const fA = tr.frame(sAhead);
    const halfA = fA.width / 2 - 2.0;
    let target = tr.racingLine[tr.indexAt(sAhead)] * (pers === 'technical' ? 1 : 0.85) + this.laneBias;
    target += Math.sin(this.wobble) * sk.noise;

    // boosters ahead
    for (const b of tr.boosters) {
      const dist = tr.deltaS(car.s, b.s0);
      if (dist > -4 && dist < 70) { target = b.d + (b.half > 4 ? this.laneBias * 0.5 : 0); break; }
    }
    // power-up boxes
    if (!car.powerup && this.rng.next() < 0.995 + sk.items * 0.005) {
      let best = Infinity, bd = 0;
      tr.pickups.forEach((p, i) => {
        if (!w.pickupActive[i]) return;
        const dist = tr.deltaS(car.s, p.s);
        if (dist > 8 && dist < 60 && sk.items > 0.5) {
          const cost = Math.abs(p.d - target);
          if (cost < best) { best = cost; bd = p.d; }
        }
      });
      if (best < 7) target = bd;
    }
    // traffic: overtake slower cars ahead, aggression, blocking
    for (const o of w.cars) {
      if (o === car || o.crash > 0 || !o.grounded) continue;
      const ds = tr.deltaS(car.s, o.s);
      const dd = o.d - car.d;
      if (ds > 0 && ds < 16 && Math.abs(dd) < 3.2 && o.v < v + 4) {
        const room = (side: number) => fA.width / 2 - Math.abs(o.d + side * 4);
        const side = room(1) > room(-1) ? 1 : -1;
        target = target * (1 - sk.overtake) + (o.d + side * 4.2) * sk.overtake;
      }
      if (pers === 'aggressive' && Math.abs(ds) < 5 && Math.abs(dd) < 5 && Math.abs(dd) > 1.5) target = o.d;
      if (pers === 'defensive' && ds < 0 && ds > -14 && Math.abs(dd) < 6) target = target * 0.5 + o.d * 0.5;
    }
    // obstacles
    tr.obstacles.forEach((o, i) => {
      if (!w.obstacleActive[i]) return;
      const dist = tr.deltaS(car.s, o.s);
      if (dist > 0 && dist < 55 && Math.abs(target - o.d) < 3.6) target = o.d + (o.d > 0 ? -4.2 : 4.2);
    });
    // split path: commit to one side
    if (fA.split > 0.5) {
      const side = target >= 0 ? 1 : -1;
      const mid = fA.split + (fA.width / 2 - fA.split) / 2;
      target = side * mid;
    }
    target = clamp(target, -halfA, halfA);

    // ---------------- steering ----------------
    const f = tr.frame(car.s);
    let kAvg = 0;
    for (let k = 0; k <= 8; k += 2) kAvg += tr.frame(car.s + k).kLat;
    kAvg /= 5;
    const cap = Math.max(0.3, steerCapability(v, st.handling) * (1 + 0.8 * Math.sin(Math.abs(f.bank))));
    const desiredPsi = Math.atan2(target - car.d, look);
    const u = v * Math.cos(car.psi);
    let steer = (kAvg * u + (desiredPsi - wrapAngle(car.psi)) * 3.2) / cap;
    if (car.drift.active) steer = (steer - car.drift.dir * 0.62 * 1.25) / (0.5 * 1.25);
    steer = clamp(steer, -1, 1);

    // ---------------- speed ----------------
    const handlingScale = st.handling;
    let targetV = Infinity;
    let hazardAhead = false;
    for (let k = 3; k < 120; k += 3) {
      const i = tr.indexAt(car.s + k);
      if (tr.inverted[i] || tr.gap[i]) { hazardAhead = hazardAhead || k < 90; continue; }
      const lim = tr.speedLimit[i] * sk.corner * handlingScale;
      targetV = Math.min(targetV, Math.sqrt(lim * lim + 2 * BRAKE_DECEL * 0.7 * k));
    }
    if (f.inverted || f.gap) targetV = Infinity;
    const boosting = car.padBoost > 0 || car.turbo > 0 || car.nitroActive;
    if (!boosting && !hazardAhead) targetV = Math.min(targetV, st.maxSpeed * sk.topSpeed * (pers === 'speed' ? 1.03 : 1));
    let throttleCap = sk.throttleCap;
    if (w.leadOverHumans > 250 && this.difficulty !== 'hard') throttleCap *= 0.9;
    if (w.leadOverHumans < -400) throttleCap = Math.min(1, throttleCap + 0.08);
    if (v < targetV - 1) inp.throttle = throttleCap;
    else if (v > targetV + 3) inp.brake = clamp((v - targetV) / 12, 0.15, 1);
    else inp.throttle = 0.4;

    // ---------------- drift in long tight corners ----------------
    if (sk.drift && (pers === 'technical' || this.difficulty === 'hard' || this.rng.next() < 0.5)) {
      const kAhead = Math.abs(tr.frame(car.s + 14).kLat);
      if (car.drift.active) inp.drift = kAhead > 0.006 && v > 30;
      else if (kAhead > 0.013 && v > 42 && Math.abs(f.bank) < 0.3 && !f.inverted) {
        inp.drift = true;
        steer = Math.sign(tr.frame(car.s + 14).kLat) || 1;
      }
    }

    // ---------------- nitro ----------------
    const minLimAhead = targetV;
    if (car.nitro > st.boostCapacity * 0.25 && v > 30 && this.rng.next() < sk.nitroUse) {
      const straight = minLimAhead > v + 18;
      const needSpeed = hazardAhead && v < 70;
      if ((straight && (pers === 'speed' || car.nitro > st.boostCapacity * 0.55)) || (needSpeed && this.difficulty !== 'easy')) inp.nitro = true;
    }
    if (hazardAhead && v < 52) { inp.throttle = 1; inp.brake = 0; }

    // ---------------- power-ups ----------------
    if (car.powerup && car.powerupCd <= 0) {
      this.itemDelay += DT;
      if (this.itemDelay > 0.6 + (1 - sk.items) * 2) {
        let use = false;
        const near = w.cars.filter((o) => o !== car && o.crash <= 0 && vdist(o.pos, car.pos) < 26).length;
        const behind = w.cars.some((o) => o !== car && tr.deltaS(o.s, car.s) > 0 && tr.deltaS(o.s, car.s) < 20);
        switch (car.powerup) {
          case 'nitro': use = car.nitro < st.boostCapacity * 0.3; break;
          case 'shield': use = behind || near > 0 || pers === 'defensive'; break;
          case 'turbo': use = minLimAhead > v + 15 && !hazardAhead; break;
          case 'shockwave': use = near >= (pers === 'aggressive' ? 1 : 2) || (near >= 1 && this.itemDelay > 6); break;
          case 'magnet': use = true; break;
        }
        if (use) { inp.usePowerup = true; this.itemDelay = 0; }
      }
    } else this.itemDelay = 0;

    // ---------------- apply mistake ----------------
    if (this.mistakeLeft > 0) {
      this.mistakeLeft -= DT;
      if (this.mistakeKind === 0) steer = clamp(steer + this.mistakeSteer, -1, 1);
      else { inp.throttle *= 0.3; inp.nitro = false; }
    }
    inp.steer = steer;
    return inp;
  }
}
