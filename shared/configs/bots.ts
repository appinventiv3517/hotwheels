import type { Personality } from '../types';

export const BOT_NAMES = [
  'Axel Torque', 'Nitro Nell', 'Piston Pete', 'Vroom Vera', 'Gearbox Gus', 'Turbo Tess',
  'Sprocket Sam', 'Drifty Dee', 'Clutch Kai', 'Rivet Rosa', 'Spark Plug Sid', 'Chrome Cleo',
  'Bolt Bianca', 'Lugnut Leo', 'Camber Cass', 'Exhaust Ezra',
];
export const PERSONALITIES: Personality[] = ['aggressive', 'technical', 'speed', 'defensive'];
export const PERSONALITY_LABEL: Record<Personality, string> = {
  aggressive: 'Aggressive', technical: 'Technical', speed: 'Speed Demon', defensive: 'Defensive',
};
