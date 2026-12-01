import { RaceSim } from '../sim/race';
import { getTrack } from '../track/track';
import { TRACK_LIST } from '../configs/tracks';
import { CARS } from '../configs/cars';
import { PERSONALITIES } from '../configs/bots';
import type { Difficulty } from '../types';
const id = process.argv[2] ?? 'garage-gp';
for (const diff of ['easy', 'medium', 'hard'] as Difficulty[]) {
  const def = TRACK_LIST.find((t) => t.id === id)!;
  const track = getTrack(def);
  const sim = new RaceSim({ track, settings: { trackId: def.id, laps: 3, mode: 'race', difficulty: diff }, entrants: Array.from({ length: 8 }, (_, i) => ({ id: 'b' + i, name: 'b' + i, carId: CARS[i].id, custom: CARS[i].defaults, isBot: true, difficulty: diff, personality: PERSONALITIES[i % 4] })), seed: 3 });
  const where: Record<string, number> = {};
  const prevV = sim.cars.map(() => 0);
  while (sim.phase !== 'finished' && sim.time < 400) {
    sim.cars.forEach((c, i) => (prevV[i] = c.v));
    sim.step([]);
    for (const e of sim.takeEvents()) if (e.type === 'fall' || e.type === 'crash') {
      const c = sim.cars[e.car!];
      const k = `${e.type}:${track.sectionAt(c.s)?.label}`;
      where[k] = (where[k] ?? 0) + 1;
      if (process.argv[3]) console.log(diff, k, 'v', prevV[e.car!].toFixed(0), 'd', c.d.toFixed(1), 'grounded', c.grounded);
    }
  }
  const r = sim.results().entries;
  console.log(diff, 'times', r.map((e) => e.finishTime.toFixed(1)).join(' '), JSON.stringify(where));
}
