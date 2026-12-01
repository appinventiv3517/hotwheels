import { RaceSim } from '../sim/race';
import { getTrack } from '../track/track';
import { TRACK_LIST } from '../configs/tracks';
import { CARS } from '../configs/cars';
import { BOT_NAMES, PERSONALITIES } from '../configs/bots';
import type { Entrant, Difficulty, SimEvent } from '../types';
import { vdot, vlen } from '../math/vec';

let failures = 0;
const check = (cond: boolean, msg: string) => { console.log(`${cond ? '  PASS' : '  FAIL'} ${msg}`); if (!cond) failures++; };

function bots(n: number, diff: Difficulty): Entrant[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `bot${i}`, name: BOT_NAMES[i], carId: CARS[i % CARS.length].id, custom: CARS[i % CARS.length].defaults,
    isBot: true, difficulty: diff, personality: PERSONALITIES[i % 4],
  }));
}

function runRace(trackId: string, diff: Difficulty, laps = 3, n = 8, maxTime = 400) {
  const def = TRACK_LIST.find((t) => t.id === trackId)!;
  const track = getTrack(def);
  const sim = new RaceSim({ track, settings: { trackId: def.id, laps, mode: 'race', difficulty: diff }, entrants: bots(n, diff), seed: 42 });
  const counts: Record<string, number> = {};
  const perCar: Record<string, number>[] = sim.cars.map(() => ({}));
  let invertedSamples = 0, maxInvertedAlign = 1;
  const stunts: string[] = [];
  while (sim.phase !== 'finished' && sim.time < maxTime) {
    sim.step([]);
    for (const e of sim.takeEvents() as SimEvent[]) {
      counts[e.type] = (counts[e.type] ?? 0) + 1;
      if (e.car !== undefined) perCar[e.car][e.type] = (perCar[e.car][e.type] ?? 0) + 1;
      if (e.type === 'stunt' && e.label) stunts.push(e.label);
    }
    // track how cars sit in loops: car up should match track normal
    for (const c of sim.cars) {
      if (c.grounded && track.inverted[track.indexAt(c.s)]) {
        const f = track.frame(c.s);
        const up = { x: 2 * (c.quat.x * c.quat.y - c.quat.w * c.quat.z), y: 1 - 2 * (c.quat.x ** 2 + c.quat.z ** 2), z: 2 * (c.quat.y * c.quat.z + c.quat.w * c.quat.x) };
        maxInvertedAlign = Math.min(maxInvertedAlign, vdot(up, f.n) / vlen(up));
        if (f.n.y < -0.9) invertedSamples++;
      }
    }
  }
  return { sim, counts, perCar, invertedSamples, maxInvertedAlign, stunts };
}

for (const def of TRACK_LIST) {
  for (const diff of ['easy', 'medium', 'hard'] as Difficulty[]) {
    const t0 = Date.now();
    const { sim, counts, perCar, invertedSamples, maxInvertedAlign, stunts } = runRace(def.id, diff);
    const res = sim.results();
    console.log(`\n[${def.id} / ${diff}] sim ${sim.time.toFixed(1)}s in ${Date.now() - t0}ms  events:`, JSON.stringify(counts));
    for (const e of res.entries) {
      const pc = perCar[sim.cars.findIndex((c) => c.id === e.id)];
      console.log(`   ${e.rank}. ${e.name.padEnd(14)} ${e.carId.padEnd(14)} ${e.finishTime.toFixed(2)}s${e.estimated ? '~' : ' '} best ${e.bestLap.toFixed(2)} stunt ${e.stuntScore} drift ${e.driftScore} falls ${(pc.fall ?? 0) + (pc.crash ?? 0)} wall ${pc.wallHit ?? 0}`);
    }
    if (stunts.length) console.log('   stunts:', [...new Set(stunts)].slice(0, 6).join(' | '));
    check(res.entries.every((e) => !e.estimated), `${def.id}/${diff}: all 8 AI cars finished ${sim.settings.laps} laps`);
    if (getTrack(def).inverted.some((x) => x)) check(invertedSamples > 0, `${def.id}/${diff}: cars drove upside down through loops (${invertedSamples} samples)`);
    check(maxInvertedAlign > 0.95, `${def.id}/${diff}: car orientation followed track normal in inversions (min align ${maxInvertedAlign.toFixed(3)})`);
    if (getTrack(def).sections.some((x) => x.kind === 'jump')) check((counts.jump ?? 0) > 0 && (counts.land ?? 0) > 0, `${def.id}/${diff}: jumps + landings happened`);
    check((counts.boostPad ?? 0) > 0, `${def.id}/${diff}: boosters triggered`);
  }
}
console.log(failures ? `\n${failures} FAILURES` : '\nALL SIM TESTS PASSED');
process.exit(failures ? 1 : 0);
