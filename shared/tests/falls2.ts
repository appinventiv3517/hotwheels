import { RaceSim } from '../sim/race';
import { getTrack } from '../track/track';
import { TRACK_LIST } from '../configs/tracks';
import { CARS } from '../configs/cars';
import { PERSONALITIES } from '../configs/bots';
const def = TRACK_LIST.find((t) => t.id === (process.argv[2] ?? 'garage-gp'))!;
const track = getTrack(def);
const sim = new RaceSim({ track, settings: { trackId: def.id, laps: 3, mode: 'race', difficulty: 'hard' }, entrants: Array.from({ length: 8 }, (_, i) => ({ id: 'b' + i, name: 'b' + i, carId: CARS[i].id, custom: CARS[i].defaults, isBot: true, difficulty: 'hard' as const, personality: PERSONALITIES[i % 4] })), seed: 3 });
const lastJump: Record<number, string> = {};
while (sim.phase !== 'finished' && sim.time < 400) {
  const pre = sim.cars.map((c) => `v=${c.v.toFixed(0)} d=${c.d.toFixed(1)} psi=${c.psi.toFixed(2)} kN=${track.frame(c.s).kN.toFixed(4)} spin=${c.spin.toFixed(2)}`);
  sim.step([]);
  for (const e of sim.takeEvents()) {
    const c = sim.cars[e.car!];
    if (e.type === 'jump') lastJump[e.car!] = `${track.sectionAt(c.s)?.label}@${c.s.toFixed(0)} ${pre[e.car!]}`;
    if (e.type === 'fall' || e.type === 'crash') console.log(`fall @${track.sectionAt(c.s)?.label}  launched from: ${lastJump[e.car!]}`);
  }
}
