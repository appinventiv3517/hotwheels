// Launch a car at fixed speeds at the jump and report whether it lands.
import { getTrack } from '../track/track';
import { TRACK_LIST } from '../configs/tracks';
import { CARS } from '../configs/cars';
import { createCar, stepCar } from '../sim/car';
import type { SimEvent } from '../types';
for (const def of TRACK_LIST) {
  const track = getTrack(def);
  const jumps = track.sections.filter((s) => s.kind === 'jump');
  for (const j of jumps) {
    const row: string[] = [];
    for (const v0 of [40, 50, 58, 65, 75, 85, 95, 105, 115, 125]) {
      const car = createCar('x', 0, track, j.s0 + 2, 0, CARS[0]);
      car.v = v0;
      const events: SimEvent[] = [];
      const ctx = { track, spec: CARS[0], time: 0, laps: 3, racing: true, events };
      let t = 0, res = 'none';
      while (t < 8) {
        stepCar(car, { throttle: 0, brake: 0, steer: 0, drift: false, nitro: false, usePowerup: false, respawn: false }, ctx, 1 / 60);
        car.v = car.grounded && t < 0.5 ? v0 : car.v; // hold launch speed
        t += 1 / 60;
        const e = events.find((x) => x.type === 'land' || x.type === 'fall' || x.type === 'crash');
        if (e) { res = `${e.type}${e.label ? '(' + e.label + ')' : ''}@${track.deltaS(j.s0, car.s).toFixed(0)}`; break; }
      }
      row.push(`${v0}:${res}`);
    }
    console.log(def.id, j.label, row.join('  '));
  }
}
