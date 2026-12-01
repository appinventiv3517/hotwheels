import type { CarId, CarCustomization, WheelStyle, SpoilerStyle, DecalStyle, FinishStyle } from '../types';

export interface CarStats {
  maxSpeed: number; // world units / s
  accel: number;
  handling: number; // steering multiplier
  stability: number; // 0..1 resistance to spins
  boostCapacity: number; // nitro tank size
}

export type BodyShape = 'wedge' | 'muscle' | 'hatch' | 'aero' | 'monster' | 'cyber' | 'gt' | 'phantom';

export interface CarSpec {
  id: CarId;
  name: string;
  tagline: string;
  shape: BodyShape;
  stats: CarStats;
  /** 0..10 ratings for the UI */
  rating: { speed: number; accel: number; handling: number; stability: number; boost: number };
  defaults: CarCustomization;
}

// Ratings are balanced: every car sums to 30 rating points.
const mk = (
  id: CarId, name: string, tagline: string, shape: BodyShape,
  r: CarSpec['rating'], defaults: CarCustomization,
): CarSpec => ({
  id, name, tagline, shape, rating: r, defaults,
  stats: {
    maxSpeed: 72 + r.speed * 1.4,
    accel: 30 + r.accel * 2.4,
    handling: 0.86 + r.handling * 0.032,
    stability: 0.3 + r.stability * 0.06,
    boostCapacity: 80 + r.boost * 8,
  },
});

export const CARS: CarSpec[] = [
  mk('hyper-speed', 'Hyper Speed', 'Low-slung wedge built for top speed.', 'wedge',
    { speed: 9, accel: 6, handling: 6, stability: 4, boost: 5 },
    { paint: '#e11d2a', accent: '#111111', wheels: 'spoke5', spoiler: 'wing', decal: 'stripes', finish: 'metallic', number: 7 }),
  mk('muscle-racer', 'Muscle Racer', 'Big engine, bigger attitude.', 'muscle',
    { speed: 7, accel: 8, handling: 4, stability: 7, boost: 4 },
    { paint: '#1e40af', accent: '#f8fafc', wheels: 'classic', spoiler: 'lip', decal: 'stripes', finish: 'gloss', number: 69 }),
  mk('street-drifter', 'Street Drifter', 'Hatchback hero that loves sideways.', 'hatch',
    { speed: 5, accel: 7, handling: 9, stability: 4, boost: 5 },
    { paint: '#f5d90a', accent: '#111111', wheels: 'mesh', spoiler: 'gt', decal: 'checker', finish: 'pearl', number: 86 }),
  mk('aero-x', 'Aero X', 'Prototype racer that cuts the air.', 'aero',
    { speed: 8, accel: 6, handling: 7, stability: 5, boost: 4 },
    { paint: '#f8fafc', accent: '#0ea5e9', wheels: 'turbine', spoiler: 'wing', decal: 'lightning', finish: 'pearl', number: 1 }),
  mk('monster-mini', 'Monster Mini', 'Huge wheels. Lands anything.', 'monster',
    { speed: 4, accel: 7, handling: 6, stability: 9, boost: 4 },
    { paint: '#16a34a', accent: '#facc15', wheels: 'offroad', spoiler: 'none', decal: 'flames', finish: 'matte', number: 4 }),
  mk('neon-runner', 'Neon Runner', 'Glowing cyber coupe with a huge tank.', 'cyber',
    { speed: 6, accel: 6, handling: 6, stability: 4, boost: 8 },
    { paint: '#7c3aed', accent: '#22d3ee', wheels: 'turbine', spoiler: 'lip', decal: 'lightning', finish: 'metallic', number: 99 }),
  mk('rocket-gt', 'Rocket GT', 'Grand tourer with rocket acceleration.', 'gt',
    { speed: 6, accel: 9, handling: 5, stability: 5, boost: 5 },
    { paint: '#f97316', accent: '#1f2937', wheels: 'spoke5', spoiler: 'gt', decal: 'number', finish: 'metallic', number: 23 }),
  mk('track-phantom', 'Track Phantom', 'Stealth hypercar, balanced in every way.', 'phantom',
    { speed: 7, accel: 6, handling: 7, stability: 5, boost: 5 },
    { paint: '#27272a', accent: '#ef4444', wheels: 'mesh', spoiler: 'wing', decal: 'none', finish: 'chrome', number: 0 }),
];

export const CAR_MAP: Record<string, CarSpec> = Object.fromEntries(CARS.map((c) => [c.id, c]));
export const getCar = (id: string): CarSpec => CAR_MAP[id] ?? CARS[0];

export const PAINT_COLORS = [
  '#e11d2a', '#f97316', '#f5d90a', '#16a34a', '#0ea5e9', '#1e40af', '#7c3aed', '#db2777',
  '#f8fafc', '#a1a1aa', '#27272a', '#14b8a6', '#84cc16', '#b45309', '#fda4af', '#22d3ee',
];
export const WHEEL_STYLES: WheelStyle[] = ['spoke5', 'turbine', 'mesh', 'classic', 'offroad'];
export const SPOILER_STYLES: SpoilerStyle[] = ['none', 'lip', 'wing', 'gt'];
export const DECAL_STYLES: DecalStyle[] = ['none', 'stripes', 'flames', 'number', 'lightning', 'checker'];
export const FINISH_STYLES: FinishStyle[] = ['metallic', 'gloss', 'matte', 'chrome', 'pearl'];

export const sanitizeCustom = (c: Partial<CarCustomization> | undefined, carId: string): CarCustomization => {
  const d = getCar(carId).defaults;
  const hex = (x: unknown, f: string) => (typeof x === 'string' && /^#[0-9a-fA-F]{6}$/.test(x) ? x : f);
  return {
    paint: hex(c?.paint, d.paint),
    accent: hex(c?.accent, d.accent),
    wheels: WHEEL_STYLES.includes(c?.wheels as WheelStyle) ? (c!.wheels as WheelStyle) : d.wheels,
    spoiler: SPOILER_STYLES.includes(c?.spoiler as SpoilerStyle) ? (c!.spoiler as SpoilerStyle) : d.spoiler,
    decal: DECAL_STYLES.includes(c?.decal as DecalStyle) ? (c!.decal as DecalStyle) : d.decal,
    finish: FINISH_STYLES.includes(c?.finish as FinishStyle) ? (c!.finish as FinishStyle) : d.finish,
    number: Number.isInteger(c?.number) && c!.number! >= 0 && c!.number! < 100 ? c!.number! : d.number,
  };
};
