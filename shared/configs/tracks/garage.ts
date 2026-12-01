import type { TrackDef } from '../../track/types';

/** GARAGE GRAND PRIX — the flagship circuit, built inside a giant workshop. */
export const GARAGE_GP: TrackDef = {
  id: 'garage-gp',
  name: 'Garage Grand Prix',
  tagline: 'Loops, corkscrews and a monster jump across a giant workshop.',
  theme: 'garage',
  difficulty: 2,
  start: { x: 0, y: 24, z: 0, heading: 0 },
  width: 16,
  finishAt: 80,
  segments: [
    { type: 'straight', length: 150, label: 'Starting Straight', kind: 'straight' },
    { type: 'straight', length: 90, label: 'Speed Booster', boosters: [{ at: 0.1, type: 'double', d: 0, width: 9 }], items: [0.8] },
    { type: 'curve', angle: 180, radius: 78, bank: 30, climb: 20, label: 'Banked Left Turn', checkpoint: true },
    {
      type: 'straight', length: 190, climb: 6, label: 'Long Elevated Straight', checkpoint: true,
      bolts: [{ from: 0.1, to: 0.5, count: 5, d: -4 }], obstacles: [{ at: 0.62, d: 3.5 }, { at: 0.7, d: -4 }],
      boosters: [{ at: 0.85, type: 'standard', d: 4 }],
    },
    { type: 'straight', length: 36, label: 'Loop Entry', boosters: [{ at: 0.05, type: 'standard', d: -3, width: 7 }] },
    { type: 'loop', radius: 21, shift: 20, label: 'Vertical Loop', checkpoint: true },
    { type: 'straight', length: 55, label: 'Loop Exit', items: [0.5] },
    { type: 'corkscrew', length: 240, radius: 10, turns: 2, dir: 1, label: 'Double Corkscrew', checkpoint: true },
    { type: 'straight', length: 55, label: 'Launch Run', boosters: [{ at: 0.45, type: 'jump', d: 0 }] },
    { type: 'jump', rampLength: 34, rampAngle: 10, gap: 44, landingLength: 110, designSpeed: 62, midCheckpoint: true, label: 'Giant Jump', rails: 'normal' },
    { type: 'straight', length: 40, label: 'Landing Zone' },
    { type: 'curve', angle: 90, radius: 62, bank: 22, label: 'Hairpin Approach', checkpoint: true, bolts: [{ from: 0.3, to: 0.7, count: 4, d: -4 }] },
    { type: 'straight', length: 84, climb: -26, label: 'Steep Downhill Drop', kind: 'drop' },
    { type: 'straight', length: 50, label: 'Bridge Approach' },
    { type: 'straight', length: 110, label: 'Narrow Bridge', kind: 'bridge', width: 9.5, rails: 'low', transparent: true, checkpoint: true },
    { type: 'curve', angle: 90, radius: 95, bank: 18, climb: 18, label: 'Final High-Speed Curve', items: [0.6] },
    { type: 'straight', length: 120, label: 'Back Straight', boosters: [{ at: 0.3, type: 'mega', d: 0 }] },
  ],
};
