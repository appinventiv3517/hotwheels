import {
  BRAKE_DECEL, REVERSE_MAX, COAST_DRAG, NITRO_ACCEL, NITRO_SPEED_MULT, NITRO_DRAIN, BOOST_PAD_ACCEL, DRIFT_MIN_SPEED,
  GRAVITY, TRACK_MAGNET, FLOOR_Y, CAR_HALF_WIDTH, RESPAWN_DELAY, RESPAWN_INVULN, MANUAL_RESPAWN_DELAY,
} from '../constants';
import {
  type Vec3, v3, vadd, vscale, vaddScaled, vdot, vcross, vnorm, vorthoNorm, qfromBasis, qmul, qaxisAngle, qrotate,
  qslerp, qnorm, clamp, approach, wrapAngle, vlen,
} from '../math/vec';
import { steerCapability, type Track, type Frame } from '../track/track';
import type { CarState, CarInput, SimEvent } from '../types';
import type { CarSpec } from '../configs/cars';

export interface CarContext {
  track: Track;
  spec: CarSpec;
  time: number; // race time (negative during countdown)
  laps: number;
  racing: boolean; // false during countdown -> cars frozen
  events: SimEvent[];
}

const UPV = v3(0, 1, 0);
const FWDV = v3(0, 0, 1);
const RIGHTV = v3(-1, 0, 0);

export function createCar(id: string, idx: number, track: Track, s: number, d: number, spec: CarSpec): CarState {
  const car: CarState = {
    id, idx, s: track.wrapS(s), d, h: 0, psi: 0, v: 0, vLat: 0, yawRate: 0, grounded: true,
    pos: v3(), vel: v3(), quat: { x: 0, y: 0, z: 0, w: 1 },
    air: { time: 0, roll: 0, yaw: 0, pitch: 0, startY: 0, maxY: 0, falling: false, boosted: false },
    steerVis: 0, throttle: 0, braking: false,
    nitro: spec.stats.boostCapacity * 0.35, nitroActive: false, padBoost: 0, padLevel: 0, onPad: -1, jumpKick: 0,
    turbo: 0, drift: { active: false, dir: 0, time: 0, mult: 1 },
    spin: 0, spinAngle: 0, crash: 0, invuln: 0, shield: 0, magnet: 0, slow: 0,
    powerup: null, powerupCd: 0, prevUse: false, prevRespawn: false, stuckTime: 0, autopilot: false,
    lapsDone: -1, nextCp: 0, safeS: track.wrapS(s), lapStart: 0, lastLap: 0, bestLap: 0, lapTimes: [],
    finished: false, finishTime: 0, estimated: false, wrongWay: 0,
    driftScore: 0, stuntScore: 0, boostTime: 0, overtakes: 0, lastSeq: 0,
  };
  syncGroundPose(car, track.frame(car.s));
  return car;
}

/** Deep clone (used for client prediction / reconciliation). */
export function cloneCar(c: CarState): CarState {
  return {
    ...c, pos: { ...c.pos }, vel: { ...c.vel }, quat: { ...c.quat }, air: { ...c.air }, drift: { ...c.drift },
    lapTimes: [...c.lapTimes],
  };
}

function headingVec(f: Frame, psi: number): Vec3 {
  return vnorm(vadd(vscale(f.t, Math.cos(psi)), vscale(f.r, Math.sin(psi))));
}

export function syncGroundPose(car: CarState, f: Frame) {
  car.pos = vaddScaled(f.p, f.r, car.d);
  const fwd = headingVec(f, car.psi);
  const right = vcross(fwd, f.n);
  car.vel = vadd(vscale(fwd, car.v), vscale(right, car.vLat));
  const visFwd = car.spinAngle ? headingVec(f, car.psi + car.spinAngle) : fwd;
  car.quat = qfromBasis(visFwd, f.n);
}

export function emit(ctx: CarContext, e: SimEvent) { ctx.events.push(e); }

// =====================================================================
export function stepCar(car: CarState, input: CarInput, ctx: CarContext, dt: number) {
  const st = ctx.spec.stats;
  // ---- timers ----
  car.invuln = Math.max(0, car.invuln - dt);
  car.shield = Math.max(0, car.shield - dt);
  car.magnet = Math.max(0, car.magnet - dt);
  car.slow = Math.max(0, car.slow - dt);
  car.turbo = Math.max(0, car.turbo - dt);
  car.padBoost = Math.max(0, car.padBoost - dt);
  car.jumpKick = Math.max(0, car.jumpKick - dt);
  car.powerupCd = Math.max(0, car.powerupCd - dt);
  const respawnEdge = input.respawn && !car.prevRespawn;
  car.prevRespawn = input.respawn;

  if (!ctx.racing) {
    // countdown: engine revs only
    car.throttle = clamp(input.throttle, 0, 1);
    car.steerVis = approach(car.steerVis, clamp(input.steer, -1, 1), 10, dt);
    return;
  }

  if (car.crash > 0) {
    car.crash -= dt;
    car.nitroActive = false;
    if (!car.grounded) {
      car.vel.y -= GRAVITY * dt;
      car.pos = vaddScaled(car.pos, car.vel, dt);
      if (car.pos.y < FLOOR_Y + 0.6) { car.pos.y = FLOOR_Y + 0.6; car.vel = v3(); }
    } else {
      car.v = approach(car.v, 0, 6, dt);
      const f = ctx.track.frame(car.s);
      const prevS = car.s;
      car.s = ctx.track.wrapS(car.s + car.v * Math.cos(car.psi) * dt);
      updateProgress(car, prevS, ctx);
      syncGroundPose(car, ctx.track.frame(car.s));
      void f;
    }
    if (car.crash <= 0) respawnCar(car, ctx);
    return;
  }

  if (respawnEdge && !car.finished) {
    car.crash = MANUAL_RESPAWN_DELAY;
    car.drift.active = false;
    emit(ctx, { type: 'crash', car: car.idx, pos: { ...car.pos }, value: 0 });
    return;
  }

  if (car.grounded) groundStep(car, input, ctx, dt);
  else airStep(car, input, ctx, dt);

  // stuck protection (humans and bots alike)
  if (car.grounded && Math.abs(car.v) < 3 && input.throttle > 0.5 && car.spin <= 0) car.stuckTime += dt;
  else car.stuckTime = Math.max(0, car.stuckTime - dt * 2);
  if (car.stuckTime > 4) { car.stuckTime = 0; crash(car, ctx, 'crash'); }
  void st;
}

// ---------------------------------------------------------------------
function groundStep(car: CarState, inp: CarInput, ctx: CarContext, dt: number) {
  const tr = ctx.track, st = ctx.spec.stats;
  const f = tr.frame(car.s);
  if (f.gap) { launch(car, f, ctx, false); airStep(car, inp, ctx, dt); return; }

  let throttle = clamp(inp.throttle, 0, 1), brake = clamp(inp.brake, 0, 1), steer = clamp(inp.steer, -1, 1);
  const lost = car.spin > 0;
  if (lost) {
    car.spin -= dt;
    throttle *= 0.1; brake = 0; steer = 0;
    car.spinAngle += dt * 13 * (car.spinAngle >= 0 ? 1 : -1);
    if (car.spin <= 0) car.spinAngle = 0;
  } else {
    car.spinAngle = 0;
  }
  car.throttle = throttle;
  car.braking = brake > 0.1 && car.v > 1;
  car.steerVis = approach(car.steerVis, steer, 10, dt);

  // ---- boost pads ----
  let onPad = -1;
  for (let i = 0; i < tr.boosters.length; i++) {
    const b = tr.boosters[i];
    const into = tr.deltaS(b.s0, car.s);
    const len = tr.deltaS(b.s0, b.s1);
    if (into >= 0 && into <= len && Math.abs(car.d - b.d) < b.half + CAR_HALF_WIDTH * 0.6) { onPad = i; break; }
  }
  if (onPad >= 0 && onPad !== car.onPad) {
    const b = tr.boosters[onPad];
    const cfg = b.type === 'mega' ? [2.2, 1.6, 14] : b.type === 'double' ? [1.6, 1.3, 10] : b.type === 'jump' ? [1.0, 1.0, 6] : [1.2, 1.0, 7];
    car.padBoost = Math.max(car.padBoost, cfg[0]);
    car.padLevel = Math.max(car.padBoost > cfg[0] ? car.padLevel : 0, cfg[1]);
    car.v = Math.min(Math.max(car.v, 0) + cfg[2], st.maxSpeed * (1 + 0.2 * cfg[1]));
    if (b.type === 'jump') { car.jumpKick = 2.5; car.v = Math.max(car.v, 82); }
    emit(ctx, { type: 'boostPad', car: car.idx, pos: { ...car.pos }, label: b.type, value: cfg[1] });
  }
  car.onPad = onPad;

  // ---- speed targets ----
  car.nitroActive = inp.nitro && car.nitro > 0.5 && !lost && throttle > 0.1;
  // boosts don't stack linearly: the strongest applies, extras add a little
  const bonuses = [car.padBoost > 0 ? 0.2 * car.padLevel : 0, car.turbo > 0 ? 0.36 : 0, car.nitroActive ? NITRO_SPEED_MULT - 1 : 0].sort((x, y) => y - x);
  let vmax = st.maxSpeed * (1 + bonuses[0] + bonuses[1] * 0.3);
  if (car.slow > 0) vmax *= 0.6;
  if (ctx.spec.stats && car.autopilot && car.finished) vmax *= 0.8;

  let a = 0;
  if (throttle > 0) {
    if (car.v < -0.5) a += BRAKE_DECEL * throttle;
    else {
      const r = clamp(car.v / vmax, 0, 1.3);
      a += throttle * st.accel * Math.max(0, 1 - Math.pow(r, 2.4)) + (r < 0.25 ? st.accel * 0.3 : 0);
    }
  }
  if (brake > 0) {
    if (car.v > 0.5) a -= BRAKE_DECEL * brake;
    else if (car.v > -REVERSE_MAX) a -= 24 * brake;
  }
  if (throttle === 0 && brake === 0) a -= Math.sign(car.v) * Math.min(Math.abs(car.v) / dt, 3 + Math.abs(car.v) * COAST_DRAG);
  if (car.v > vmax) a -= (car.v - vmax) * 1.1 + 3;
  const under = car.v < vmax ? 1 : 0;
  if (car.nitroActive) {
    a += NITRO_ACCEL * under;
    car.nitro = Math.max(0, car.nitro - NITRO_DRAIN * dt);
    car.boostTime += dt;
  }
  if (car.padBoost > 0) { a += BOOST_PAD_ACCEL * car.padLevel * 0.5 * under; car.boostTime += dt; }
  if (car.turbo > 0) { a += 55 * under; car.boostTime += dt; }
  // gravity along the car's heading (slows climbs, speeds descents, decides loops)
  const fwd0 = headingVec(f, car.psi);
  a += -GRAVITY * fwd0.y * 0.9;

  // ---- drifting ----
  const wantDrift = inp.drift && !lost;
  if (!car.drift.active && wantDrift && Math.abs(steer) > 0.3 && car.v > DRIFT_MIN_SPEED) {
    car.drift = { active: true, dir: Math.sign(steer), time: 0, mult: 1 };
  }
  if (car.drift.active && (!wantDrift || car.v < DRIFT_MIN_SPEED * 0.75 || lost)) endDrift(car, ctx);

  const bankHelp = 1 + 0.8 * Math.sin(Math.abs(f.bank));
  const cap = steerCapability(car.v, st.handling) * bankHelp;
  let targetYaw: number, targetSlip: number, grip: number;
  if (car.drift.active) {
    const dd = car.drift.dir;
    targetYaw = (dd * 0.62 + steer * 0.5) * cap * 1.25;
    targetSlip = -dd * car.v * 0.3 * (0.75 + 0.25 * Math.abs(steer));
    grip = 3;
    car.drift.time += dt;
    car.drift.mult = Math.min(5, 1 + Math.floor(car.drift.time / 1.1));
    car.nitro = Math.min(st.boostCapacity, car.nitro + (6 + car.v * 0.07) * dt);
    car.driftScore += car.v * dt * car.drift.mult * 0.5;
    a -= car.v * 0.07;
  } else {
    const low = clamp(Math.abs(car.v) / 7, 0, 1) * (car.v < 0 ? -1 : 1);
    targetYaw = steer * cap * low;
    targetSlip = 0;
    grip = 7 * (0.7 + 0.3 * st.stability);
  }
  car.yawRate = approach(car.yawRate, targetYaw, car.drift.active ? 6 : 11, dt);
  car.v = clamp(car.v + a * dt, -REVERSE_MAX - 4, 400);
  car.vLat = approach(car.vLat, targetSlip, grip, dt);
  car.psi += car.yawRate * dt;

  // ---- integrate in track space ----
  const cps = Math.cos(car.psi), sps = Math.sin(car.psi);
  const u = car.v * cps - car.vLat * sps;
  const w = car.v * sps + car.vLat * cps;
  const denom = Math.max(0.35, 1 - f.kLat * car.d);
  const ds = (u / denom) * dt;
  const prevS = car.s, prevD = car.d;
  car.s = tr.wrapS(car.s + ds);
  car.d += w * dt;
  car.psi = wrapAngle(car.psi - f.kLat * ds);

  const f2 = tr.frame(car.s);
  // ---- barriers ----
  const lim = f2.width / 2 - CAR_HALF_WIDTH * 0.95;
  if (Math.abs(car.d) > lim) {
    const side = Math.sign(car.d);
    const impact = w * side;
    if (f2.rails < 0.8 && impact > 22 && car.invuln <= 0 && Math.abs(car.d) > lim) {
      // over the low rail!
      syncGroundPose(car, f2);
      launch(car, f2, ctx, false, side * 6);
      updateProgress(car, prevS, ctx);
      return;
    }
    car.d = side * lim;
    wallResponse(car, ctx, impact, side, st.stability);
  }
  if (f2.split > 0.5) {
    const inner = f2.split + CAR_HALF_WIDTH * 0.95;
    if (Math.abs(car.d) < inner) {
      const side = Math.sign(prevD) || 1;
      const impact = -w * side;
      car.d = side * inner;
      wallResponse(car, ctx, impact, -side, st.stability);
    }
  }

  // ---- adhesion (magnetic grip on loops, crests can launch) ----
  const support = car.v * car.v * f2.kN + GRAVITY * f2.n.y + TRACK_MAGNET;
  if (support < 0 || (f2.n.y < 0.2 && Math.abs(car.v) < 14)) {
    syncGroundPose(car, f2);
    launch(car, f2, ctx, f2.inverted || f2.n.y < 0.2);
    updateProgress(car, prevS, ctx);
    return;
  }

  // wrong-way tracking
  if (u < -4) car.wrongWay += dt; else car.wrongWay = Math.max(0, car.wrongWay - dt * 2);

  // safe respawn location
  const idx = tr.indexAt(car.s);
  if (tr.safe[idx] && ds > 0 && Math.abs(car.d) < f2.width / 2 - 1.5) car.safeS = car.s;

  syncGroundPose(car, f2);
  updateProgress(car, prevS, ctx);
}

function wallResponse(car: CarState, ctx: CarContext, impact: number, side: number, stability: number) {
  if (impact <= 0) return;
  if (car.psi * side > 0) car.psi *= 0.45;
  car.v *= 1 - Math.min(0.3, impact * 0.009);
  car.vLat *= -0.2;
  car.yawRate *= 0.3;
  if (impact > 7) emit(ctx, { type: 'wallHit', car: car.idx, pos: { ...car.pos }, value: impact });
  if (impact > 34 && car.shield <= 0 && car.invuln <= 0) {
    car.spin = 0.55 * (1.2 - stability);
    car.spinAngle = side * 0.01;
    if (car.drift.active) endDrift(car, ctx, true);
  }
}

export function endDrift(car: CarState, ctx: CarContext, failed = false) {
  const d = car.drift;
  if (!d.active) return;
  d.active = false;
  if (!failed && d.time > 0.9) {
    const pts = Math.round(d.time * 100 * d.mult);
    car.padBoost = Math.max(car.padBoost, Math.min(1.2, 0.35 + d.time * 0.2));
    car.padLevel = Math.max(car.padLevel, 0.8);
    car.stuntScore += 0; // drift score is accumulated continuously
    emit(ctx, { type: 'drift', car: car.idx, value: pts, label: d.time > 3 ? 'MEGA DRIFT' : d.time > 1.8 ? 'SUPER DRIFT' : 'DRIFT BOOST' });
  }
  d.time = 0; d.mult = 1;
}

// ---------------------------------------------------------------------
export function launch(car: CarState, f: Frame, ctx: CarContext, falling: boolean, sideKick = 0) {
  if (car.drift.active) endDrift(car, ctx);
  const boosted = car.jumpKick > 0;
  car.grounded = false;
  car.air = { time: 0, roll: 0, yaw: 0, pitch: 0, startY: car.pos.y, maxY: car.pos.y, falling, boosted };
  let vel = { ...car.vel };
  if (boosted && !falling) car.jumpKick = 0;
  if (sideKick) vel = vaddScaled(vaddScaled(vel, f.r, sideKick), f.n, 4);
  vel = vaddScaled(vel, f.n, falling ? -2 : 1.2);
  car.vel = vel;
  car.yawRate = 0;
  if (!falling) emit(ctx, { type: 'jump', car: car.idx, pos: { ...car.pos }, value: vlen(vel) });
  else emit(ctx, { type: 'fall', car: car.idx, pos: { ...car.pos } });
}

function airStep(car: CarState, inp: CarInput, ctx: CarContext, dt: number) {
  const tr = ctx.track, st = ctx.spec.stats;
  const air = car.air;
  air.time += dt;
  car.vel.y -= GRAVITY * dt;
  car.nitroActive = inp.nitro && car.nitro > 0.5 && !air.falling;
  if (car.nitroActive) {
    const fwd = qrotate(car.quat, FWDV);
    car.vel = vaddScaled(car.vel, fwd, NITRO_ACCEL * 0.5 * dt);
    car.nitro = Math.max(0, car.nitro - NITRO_DRAIN * dt);
    car.boostTime += dt;
  }
  if (!air.falling) {
    // arcade air control + landing assist: nudge lateral velocity relative to the track below
    const f = tr.frame(car.s);
    const half = f.width / 2;
    const vl = vdot(car.vel, f.r);
    if (Math.abs(car.d) < half * 3) {
      const assist = clamp(-(car.d * 0.9 + vl * 1.4), -14, 14) * (Math.abs(car.d) > half - 1 ? 1.4 : 1);
      const ctrl = clamp(inp.steer, -1, 1) * (inp.drift ? 0 : 10);
      car.vel = vaddScaled(car.vel, f.r, (assist + ctrl) * dt);
    }
  }
  car.pos = vaddScaled(car.pos, car.vel, dt);
  air.maxY = Math.max(air.maxY, car.pos.y);
  car.steerVis = approach(car.steerVis, clamp(inp.steer, -1, 1), 10, dt);
  car.throttle = clamp(inp.throttle, 0, 1);
  car.braking = inp.brake > 0.1;

  if (air.falling) {
    // tumbling, uncontrollable
    car.quat = qnorm(qmul(car.quat, qaxisAngle(vnorm(v3(0.3, 0.2, 1)), 4 * dt)));
  } else {
    const steer = clamp(inp.steer, -1, 1);
    if (inp.drift && Math.abs(steer) > 0.25) {
      const rate = steer * 7.5 * dt;
      car.quat = qnorm(qmul(car.quat, qaxisAngle(FWDV, -rate)));
      air.roll += rate;
    } else if (inp.drift && (inp.throttle > 0.5 || inp.brake > 0.5)) {
      const rate = (inp.brake > 0.5 ? 1 : -1) * 6.5 * dt;
      car.quat = qnorm(qmul(car.quat, qaxisAngle(RIGHTV, rate)));
      air.pitch += rate;
    } else {
      if (Math.abs(steer) > 0.1) {
        const rate = steer * 3.2 * dt;
        car.quat = qnorm(qmul(car.quat, qaxisAngle(UPV, -rate)));
        air.yaw += rate;
      }
      // auto-level toward the surface below for friendly landings
      const loc = tr.localize(car.pos, car.s);
      const f = tr.frame(loc.s);
      const fwd = qrotate(car.quat, FWDV);
      let fwdP = vorthoNorm(fwd, f.n);
      if (!isFinite(fwdP.x)) fwdP = f.t;
      const target = qfromBasis(fwdP, f.n);
      car.quat = qslerp(car.quat, target, Math.min(1, (Math.abs(steer) > 0.1 ? 1.2 : 2.6) * dt));
    }
  }

  // ---- track-relative tracking + landing ----
  if (!air.falling) {
    const prevS = car.s;
    const loc = tr.localize(car.pos, car.s);
    if (Math.abs(tr.deltaS(prevS, loc.s)) < 40) {
      car.s = loc.s; car.d = loc.lat; car.h = loc.h;
      updateProgress(car, prevS, ctx);
    }
    const f = tr.frame(car.s);
    const onWidth = Math.abs(loc.lat) < f.width / 2 + 1.0 && Math.abs(loc.lat) > f.split - 0.3;
    if (!f.gap && onWidth && loc.h <= 0.05 && loc.h > -4 && vdot(car.vel, f.n) < 2 && f.n.y > -0.3) {
      land(car, f, loc.lat, ctx);
      return;
    }
  }
  if (car.pos.y < FLOOR_Y + 0.6) {
    car.pos.y = FLOOR_Y + 0.6;
    crash(car, ctx, 'fall');
    car.vel = vscale(car.vel, 0);
  } else if (air.time > 6.5) {
    crash(car, ctx, 'fall');
  }
  void st;
}

function land(car: CarState, f: Frame, lat: number, ctx: CarContext) {
  const st = ctx.spec.stats;
  const up = qrotate(car.quat, UPV);
  const fwd = qrotate(car.quat, FWDV);
  const align = vdot(up, f.n);
  let fwdP = vorthoNorm(fwd, f.n);
  if (!isFinite(fwdP.x) || vlen(fwdP) < 0.5) fwdP = f.t;
  const vn = vdot(car.vel, f.n);
  const velP = vaddScaled(car.vel, f.n, -vn);
  car.psi = Math.atan2(vdot(fwdP, f.r), vdot(fwdP, f.t));
  car.v = vdot(velP, fwdP);
  car.vLat = vdot(velP, vcross(fwdP, f.n)) * 0.3;
  car.d = clamp(lat, -(f.width / 2 - CAR_HALF_WIDTH), f.width / 2 - CAR_HALF_WIDTH);
  car.h = 0;
  car.grounded = true;
  car.yawRate = 0;
  const air = car.air;
  const TAU = Math.PI * 2;
  const rolls = Math.floor(Math.abs(air.roll) / TAU + 0.12);
  const flips = Math.floor(Math.abs(air.pitch) / TAU + 0.12);
  const spins = Math.floor(Math.abs(air.yaw) / TAU + 0.15);
  const impact = Math.max(0, -vn);
  const forwardOk = Math.abs(car.psi) < 0.7;
  let label = '';
  let pts = 0;
  if (align > 0.8 && forwardOk) {
    if (air.time > 0.7) pts += Math.round(air.time * 120);
    const tricks: string[] = [];
    if (rolls) { pts += rolls * 600; tricks.push(rolls > 1 ? `${rolls}x BARREL ROLL` : 'BARREL ROLL'); }
    if (flips) { pts += flips * 700; tricks.push(flips > 1 ? `${flips}x FLIP` : 'FLIP'); }
    if (spins) { pts += spins * 400; tricks.push(spins > 1 ? `${spins * 360} SPIN` : '360 SPIN'); }
    const perfect = align > 0.96 && Math.abs(car.psi) < 0.22;
    if (perfect && air.time > 0.6) { pts += 250; tricks.push('PERFECT LANDING'); }
    else if (air.time > 1.0 && !tricks.length) tricks.push('BIG AIR');
    if (tricks.length) {
      label = tricks.join(' + ');
      car.nitro = Math.min(st.boostCapacity, car.nitro + (rolls + flips + spins) * 18 + (perfect ? 10 : 0));
      if (perfect) { car.padBoost = Math.max(car.padBoost, 0.6); car.padLevel = Math.max(car.padLevel, 0.8); }
    }
  } else if (align > 0.35) {
    car.v *= 0.72;
    if (car.shield <= 0) car.spin = 0.45 * (1.25 - st.stability);
    car.spinAngle = 0.01;
    label = 'ROUGH LANDING';
  } else {
    car.v *= 0.35;
    car.spin = 1.1 * (1.3 - st.stability);
    car.spinAngle = 0.01;
    label = 'WIPEOUT!';
  }
  if (Math.abs(car.psi) > 2.2) { car.psi = wrapAngle(car.psi + Math.PI); car.v = -car.v * 0.5; }
  if (pts > 0) car.stuntScore += pts;
  air.falling = false;
  air.boosted = false;
  syncGroundPose(car, f);
  emit(ctx, { type: 'land', car: car.idx, pos: { ...car.pos }, value: impact, label: label || undefined });
  if (label) emit(ctx, { type: 'stunt', car: car.idx, value: pts, label, pos: { ...car.pos } });
}

export function crash(car: CarState, ctx: CarContext, kind: 'crash' | 'fall') {
  if (car.crash > 0) return;
  car.crash = RESPAWN_DELAY;
  car.drift.active = false;
  car.nitroActive = false;
  emit(ctx, { type: kind, car: car.idx, pos: { ...car.pos }, value: 1 });
}

export function respawnCar(car: CarState, ctx: CarContext) {
  const tr = ctx.track;
  let s = car.safeS;
  // guarantee a safe sample (search backwards)
  let i = tr.indexAt(s);
  for (let k = 0; k < tr.n && !tr.safe[i]; k++) i = tr.wrapIndex(i - 1);
  s = i * 1.0;
  const prevS = car.s;
  car.s = tr.wrapS(s);
  car.d = 0; car.h = 0; car.psi = 0; car.v = 30; car.vLat = 0; car.yawRate = 0;
  car.grounded = true; car.crash = 0; car.spin = 0; car.spinAngle = 0;
  car.invuln = RESPAWN_INVULN; car.padBoost = 0.7; car.padLevel = 1; car.stuckTime = 0;
  car.drift = { active: false, dir: 0, time: 0, mult: 1 };
  car.air = { time: 0, roll: 0, yaw: 0, pitch: 0, startY: 0, maxY: 0, falling: false, boosted: false };
  car.onPad = -1;
  syncGroundPose(car, tr.frame(car.s));
  void prevS; // progress is preserved: checkpoints are never un-passed
  emit(ctx, { type: 'respawn', car: car.idx, pos: { ...car.pos } });
}

// ---------------------------------------------------------------------
export function updateProgress(car: CarState, prevS: number, ctx: CarContext) {
  const tr = ctx.track;
  const delta = tr.deltaS(prevS, car.s);
  if (Math.abs(delta) > 60 || delta <= 0) return;
  const cps = tr.checkpoints;
  const cp = cps[car.nextCp];
  const before = tr.deltaS(prevS, cp.s); // >0: checkpoint ahead of prev position
  const after = tr.deltaS(car.s, cp.s);
  if (before > 0 && after <= 0) {
    if (car.nextCp === 0) {
      if (car.lapsDone >= 0) {
        const lt = ctx.time - car.lapStart;
        car.lapTimes.push(lt);
        car.lastLap = lt;
        if (!car.bestLap || lt < car.bestLap) car.bestLap = lt;
        car.lapStart = ctx.time;
      }
      car.lapsDone++;
      if (car.lapsDone >= 1 && !car.finished) {
        if (car.lapsDone >= ctx.laps) {
          car.finished = true;
          car.finishTime = ctx.time;
          emit(ctx, { type: 'finish', car: car.idx, value: ctx.time });
        } else emit(ctx, { type: 'lap', car: car.idx, value: car.lapsDone + 1 });
      }
    } else if (!car.finished) {
      emit(ctx, { type: 'checkpoint', car: car.idx, value: car.nextCp, label: cp.kind });
    }
    car.nextCp = (car.nextCp + 1) % cps.length;
  }
}

/** Ranking key: larger = further ahead. */
export function raceProgress(car: CarState, track: Track): number {
  if (car.finished) return 1e9 - car.finishTime * 1000;
  let sRel = car.s;
  const cps = track.checkpoints;
  if (car.nextCp !== 0 && sRel > cps[car.nextCp].s + 60) sRel -= track.length;
  if (car.nextCp === 0 && car.lapsDone >= 0 && sRel < cps[cps.length - 1].s - 60) sRel += track.length;
  return car.lapsDone * track.length + sRel;
}
