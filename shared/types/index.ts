import type { Vec3, Quat } from '../math/vec';

export type CarId =
  | 'hyper-speed' | 'muscle-racer' | 'street-drifter' | 'aero-x'
  | 'monster-mini' | 'neon-runner' | 'rocket-gt' | 'track-phantom';

export type WheelStyle = 'spoke5' | 'turbine' | 'mesh' | 'classic' | 'offroad';
export type SpoilerStyle = 'none' | 'lip' | 'wing' | 'gt';
export type DecalStyle = 'none' | 'stripes' | 'flames' | 'number' | 'lightning' | 'checker';
export type FinishStyle = 'metallic' | 'gloss' | 'matte' | 'chrome' | 'pearl';

export interface CarCustomization {
  paint: string; // hex colour
  accent: string; // hex colour
  wheels: WheelStyle;
  spoiler: SpoilerStyle;
  decal: DecalStyle;
  finish: FinishStyle;
  number: number;
}

export type Difficulty = 'easy' | 'medium' | 'hard';
export type Personality = 'aggressive' | 'technical' | 'speed' | 'defensive';
export type RaceMode = 'race' | 'timetrial';
export type PowerupType = 'nitro' | 'shield' | 'turbo' | 'shockwave' | 'magnet';
export type TrackId = 'garage-gp' | 'bedroom-blast' | 'neon-city' | 'desert-canyon' | 'sky-track';
export type CameraMode = 'close' | 'standard' | 'wide';

export interface CarInput {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (left) .. 1 (right)
  drift: boolean;
  nitro: boolean;
  usePowerup: boolean; // edge-triggered by the sim (fires on rising edge)
  respawn: boolean; // edge-triggered
  seq?: number;
}
export const EMPTY_INPUT: CarInput = { throttle: 0, brake: 0, steer: 0, drift: false, nitro: false, usePowerup: false, respawn: false };

export interface Entrant {
  id: string;
  name: string;
  carId: CarId;
  custom: CarCustomization;
  isBot: boolean;
  difficulty?: Difficulty;
  personality?: Personality;
}

export interface RaceSettings {
  trackId: TrackId;
  laps: number;
  mode: RaceMode;
  difficulty: Difficulty;
}

export interface AirState {
  time: number;
  roll: number; // accumulated barrel-roll radians
  yaw: number; // accumulated flat-spin radians
  pitch: number; // accumulated flip radians
  startY: number;
  maxY: number;
  falling: boolean; // detached from an inverted section: no landing possible
  boosted: boolean;
}

export interface CarState {
  id: string;
  idx: number;
  // --- track-relative state ---
  s: number; // distance along centreline
  d: number; // lateral offset (+ right)
  h: number; // height above surface (air only)
  psi: number; // heading relative to track tangent (+ right)
  v: number; // forward speed
  vLat: number; // sideways slip speed (+ right)
  yawRate: number;
  grounded: boolean;
  // --- world state ---
  pos: Vec3;
  vel: Vec3;
  quat: Quat;
  air: AirState;
  // --- control feedback ---
  steerVis: number;
  throttle: number;
  braking: boolean;
  // --- boost / drift ---
  nitro: number;
  nitroActive: boolean;
  padBoost: number; // seconds of pad boost remaining
  padLevel: number; // multiplier strength of current pad
  onPad: number; // index of booster currently under the car (-1 none)
  jumpKick: number; // seconds a jump booster launch bonus remains armed
  turbo: number; // seconds of turbo blast remaining
  drift: { active: boolean; dir: number; time: number; mult: number };
  // --- damage / status ---
  spin: number; // seconds of lost control
  spinAngle: number; // visual spin offset
  crash: number; // >0 while crashed waiting for respawn
  invuln: number;
  shield: number;
  magnet: number;
  slow: number;
  powerup: PowerupType | null;
  powerupCd: number;
  prevUse: boolean;
  prevRespawn: boolean;
  stuckTime: number;
  autopilot: boolean;
  // --- race progress ---
  lapsDone: number; // -1 before crossing the start line
  nextCp: number;
  safeS: number; // last safe respawn distance
  lapStart: number;
  lastLap: number;
  bestLap: number;
  lapTimes: number[];
  finished: boolean;
  finishTime: number;
  estimated: boolean;
  wrongWay: number;
  // --- scoring ---
  driftScore: number;
  stuntScore: number;
  boostTime: number;
  overtakes: number;
  lastSeq: number;
}

export interface Standing {
  id: string;
  rank: number;
  lap: number;
  progress: number;
  finished: boolean;
  finishTime: number;
  gap: number;
}

export interface RaceResultEntry {
  id: string;
  name: string;
  carId: CarId;
  custom: CarCustomization;
  isBot: boolean;
  rank: number;
  finishTime: number;
  estimated: boolean;
  bestLap: number;
  lapTimes: number[];
  stuntScore: number;
  driftScore: number;
  boostTime: number;
  points: number;
}

export interface RaceResults {
  trackId: TrackId;
  laps: number;
  mode: RaceMode;
  entries: RaceResultEntry[];
}

export type SimEventType =
  | 'boostPad' | 'nitroStart' | 'wallHit' | 'carHit' | 'jump' | 'land' | 'crash' | 'fall'
  | 'respawn' | 'checkpoint' | 'lap' | 'finish' | 'pickup' | 'usePowerup' | 'shockwave'
  | 'shieldBlock' | 'stunt' | 'drift' | 'bolt' | 'obstacle' | 'overtake' | 'go';

export interface SimEvent {
  type: SimEventType;
  car?: number; // car idx
  other?: number;
  pos?: Vec3;
  value?: number;
  label?: string;
  item?: number; // pickup/obstacle/bolt index
  powerup?: PowerupType;
}
