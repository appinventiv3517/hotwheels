import { RaceSim } from '../sim/race';
import { getTrack } from '../track/track';
import { TRACK_LIST } from '../configs/tracks';
import { CARS } from '../configs/cars';
const def = TRACK_LIST.find((t) => t.id === (process.argv[2] ?? 'garage-gp'))!;
const track = getTrack(def);
const n = Number(process.argv[3] ?? 1);
const sim = new RaceSim({ track, settings: { trackId: def.id, laps: 2, mode: 'race', difficulty: 'hard' }, entrants: Array.from({ length: n }, (_, i) => ({ id: 'b' + i, name: 'b' + i, carId: CARS[i].id, custom: CARS[i].defaults, isBot: true, difficulty: 'hard' as const, personality: 'technical' as const })), seed: 1 });
let shown = 0;
let lastSec = -1;
while (sim.phase !== 'finished' && sim.time < 200 && shown < 25) {
  sim.step([]);
  const c = sim.cars[0];
  if (Math.floor(sim.time) !== lastSec && sim.time > 0 && process.argv[4]) { lastSec = Math.floor(sim.time); console.log(`t=${sim.time.toFixed(1)} s=${c.s.toFixed(0)} d=${c.d.toFixed(1)} v=${c.v.toFixed(1)} psi=${c.psi.toFixed(2)} g=${c.grounded} ${track.sectionAt(c.s)?.label}`); }
  for (const e of sim.takeEvents()) {
    if (['jump', 'fall', 'crash', 'land', 'lap', 'stunt'].includes(e.type) && e.car === 0) {
      const c = sim.cars[e.car!];
      console.log(`t=${sim.time.toFixed(2)} ${e.type} ${e.label ?? ''} s=${c.s.toFixed(1)} d=${c.d.toFixed(2)} v=${c.v.toFixed(1)} vel=${JSON.stringify(c.vel).slice(0, 60)} pos=${c.pos.y.toFixed(1)} sec=${track.sectionAt(c.s)?.label} kN=${track.frame(c.s).kN.toFixed(4)} ny=${track.frame(c.s).n.y.toFixed(2)}`);
      shown++;
    }
  }
}
