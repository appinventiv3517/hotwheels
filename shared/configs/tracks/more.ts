import type { TrackDef } from '../../track/types';

export const BEDROOM_BLAST: TrackDef = {
  id: 'bedroom-blast', name: 'Bedroom Blast', tagline: 'A beginner-friendly blast between the bed and the toy box.',
  theme: 'bedroom', difficulty: 1, start: { x: 0, y: 18, z: 0, heading: 0 }, width: 17, finishAt: 80,
  segments: [
    { type: 'straight', length: 150, label: 'Starting Straight' },
    { type: 'curve', angle: 90, radius: 75, bank: 20, label: 'Toy Box Turn', checkpoint: true, items: [0.6] },
    { type: 'straight', length: 140, label: 'Split Path', split: 4.5, checkpoint: true, boosters: [{ at: 0.45, type: 'standard', d: 7, width: 5 }] },
    { type: 'straight', length: 40, label: 'Loop Entry', boosters: [{ at: 0.1, type: 'standard', d: 0, width: 8 }] },
    { type: 'loop', radius: 19, shift: 20, label: 'Vertical Loop', checkpoint: true },
    { type: 'straight', length: 60, label: 'Loop Exit', bolts: [{ from: 0.2, to: 0.8, count: 4 }] },
    { type: 'curve', angle: -180, radius: 68, bank: 28, climb: 10, label: 'Banked Hairpin', checkpoint: true },
    { type: 'straight', length: 50, label: 'Launch Run', boosters: [{ at: 0.4, type: 'jump', d: 0 }] },
    { type: 'jump', rampLength: 32, rampAngle: 10, gap: 38, landingLength: 110, designSpeed: 60, midCheckpoint: true, label: 'Pillow Jump' },
    { type: 'straight', length: 40, label: 'Landing Zone' },
    { type: 'curve', angle: -90, radius: 85, bank: 15, climb: -10, label: 'Bookshelf Curve', checkpoint: true, items: [0.5] },
    { type: 'straight', length: 470, label: 'Long Home Straight', checkpoint: true, boosters: [{ at: 0.15, type: 'mega', d: 0 }], bolts: [{ from: 0.4, to: 0.7, count: 5, d: -4 }], items: [0.85] },
    { type: 'curve', angle: -180, radius: 62, bank: 26, label: 'Bedpost Hairpin', checkpoint: true },
  ],
};

export const NEON_CITY: TrackDef = {
  id: 'neon-city', name: 'Neon City Rush', tagline: 'Double loop and a giant spiral through a glowing skyline.',
  theme: 'neon', difficulty: 2, start: { x: 0, y: 22, z: 0, heading: 0 }, width: 16, finishAt: 80, trackColor: '#ff6a00', pillarColor: '#7c3aed',
  segments: [
    { type: 'straight', length: 150, label: 'Neon Straight' },
    { type: 'straight', length: 70, label: 'Booster Alley', boosters: [{ at: 0.15, type: 'double', d: 0, width: 9 }], items: [0.85] },
    { type: 'loop', radius: 19, shift: 20, label: 'Double Loop', checkpoint: true },
    { type: 'straight', length: 30, label: 'Double Loop', boosters: [{ at: 0.1, type: 'standard', d: 0, width: 10 }] },
    { type: 'loop', radius: 19, shift: 20, label: 'Double Loop' },
    { type: 'straight', length: 80, label: 'Plaza', checkpoint: true, bolts: [{ from: 0.1, to: 0.9, count: 5, d: 3 }] },
    { type: 'curve', angle: -90, radius: 70, bank: 25, label: 'Tower Turn' },
    { type: 'spiral', turns: 1.5, radius: 48, climb: 36, bank: 18, dir: 1, label: 'Giant Spiral', checkpoint: true },
    { type: 'straight', length: 140, label: 'Sky Split', split: 4.5, checkpoint: true, obstacles: [{ at: 0.6, d: 7 }] },
    { type: 'curve', angle: 90, radius: 85, bank: 20, climb: -36, label: 'Downtown Dive', items: [0.5] },
    { type: 'straight', length: 90, label: 'Final Rush', boosters: [{ at: 0.3, type: 'mega', d: 0 }] },
  ],
};

export const DESERT_CANYON: TrackDef = {
  id: 'desert-canyon', name: 'Desert Canyon', tagline: 'Sun-baked corkscrews, canyon jumps and a sheer drop.',
  theme: 'desert', difficulty: 2, start: { x: 0, y: 26, z: 0, heading: Math.PI / 2 }, width: 16, finishAt: 80, trackColor: '#ff7a00', pillarColor: '#7c2d12',
  segments: [
    { type: 'straight', length: 160, label: 'Mesa Straight' },
    { type: 'curve', angle: 120, radius: 80, bank: 24, climb: 12, label: 'Canyon Bend', checkpoint: true, items: [0.7] },
    { type: 'straight', length: 60, label: 'Corkscrew Run', boosters: [{ at: 0.3, type: 'double', d: 0, width: 9 }] },
    { type: 'corkscrew', length: 130, radius: 10, turns: 1, dir: -1, label: 'Corkscrew', checkpoint: true },
    { type: 'straight', length: 60, label: 'Launch Run', boosters: [{ at: 0.45, type: 'jump', d: 0 }] },
    { type: 'jump', rampLength: 34, rampAngle: 10, gap: 44, landingLength: 110, designSpeed: 62, midCheckpoint: true, label: 'Canyon Jump' },
    { type: 'straight', length: 40, label: 'Landing Zone' },
    { type: 'curve', angle: 150, radius: 70, bank: 26, label: 'Dust Devil', checkpoint: true, bolts: [{ from: 0.3, to: 0.7, count: 4, d: -3 }] },
    { type: 'straight', length: 90, climb: -26, label: 'Sheer Drop', kind: 'drop' },
    { type: 'straight', length: 60, label: 'Dry Riverbed', checkpoint: true, obstacles: [{ at: 0.5, d: -4 }, { at: 0.6, d: 4 }] },
    { type: 'curve', angle: -60, radius: 100, bank: 12, climb: 14, label: 'Oasis Sweep', items: [0.5] },
    { type: 'straight', length: 80, label: 'Home Stretch', boosters: [{ at: 0.3, type: 'mega', d: 0 }] },
  ],
};

export const SKY_TRACK: TrackDef = {
  id: 'sky-track', name: 'Sky Track', tagline: 'Expert-only: sky-high spirals, double loops and a narrow cloud bridge.',
  theme: 'sky', difficulty: 3, start: { x: 0, y: 60, z: 0, heading: 0 }, width: 15, finishAt: 80, trackColor: '#ff7a00', pillarColor: '#e2e8f0',
  segments: [
    { type: 'straight', length: 150, label: 'Cloud Runway' },
    { type: 'straight', length: 50, label: 'Boost', boosters: [{ at: 0.1, type: 'double', d: 0, width: 9 }] },
    { type: 'loop', radius: 20, shift: 19, label: 'Double Loop', checkpoint: true },
    { type: 'straight', length: 26, label: 'Double Loop' },
    { type: 'loop', radius: 18, shift: 19, label: 'Double Loop' },
    { type: 'curve', angle: 90, radius: 70, bank: 26, label: 'Stratus Turn', checkpoint: true, items: [0.5] },
    { type: 'spiral', turns: 1, radius: 50, climb: -30, bank: 20, dir: 1, label: 'Descending Spiral', checkpoint: true },
    { type: 'straight', length: 110, label: 'Cloud Bridge', kind: 'bridge', width: 9.5, rails: 'low', transparent: true, checkpoint: true },
    { type: 'corkscrew', length: 120, radius: 10, turns: 1, dir: 1, label: 'Corkscrew' },
    { type: 'straight', length: 55, label: 'Launch', boosters: [{ at: 0.4, type: 'jump', d: 0 }] },
    { type: 'jump', rampLength: 34, rampAngle: 10, gap: 44, landingLength: 110, designSpeed: 62, midCheckpoint: true, label: 'Sky Leap' },
    { type: 'straight', length: 40, label: 'Landing Zone' },
    { type: 'curve', angle: 90, radius: 90, bank: 18, climb: 30, label: 'Updraft Curve', checkpoint: true },
    { type: 'straight', length: 100, label: 'Final Glide', boosters: [{ at: 0.3, type: 'mega', d: 0 }] },
  ],
};
