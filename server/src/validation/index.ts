import {
  CARS, MAX_RACERS, TRACK_LIST, sanitizeCustom, ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH,
  type CarInput, type CarId, type Difficulty, type TrackId, type RoomSettings, type PlayerProfilePayload,
} from '@turbo/shared';

const num = (x: unknown, lo: number, hi: number, d = 0) => (typeof x === 'number' && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d);
const bool = (x: unknown) => x === true;

export function validateInput(x: unknown): (CarInput & { seq: number }) | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  if (typeof o.seq !== 'number' || !Number.isInteger(o.seq) || o.seq < 0) return null;
  return {
    throttle: num(o.throttle, 0, 1), brake: num(o.brake, 0, 1), steer: num(o.steer, -1, 1),
    drift: bool(o.drift), nitro: bool(o.nitro), usePowerup: bool(o.usePowerup), respawn: bool(o.respawn), seq: o.seq,
  };
}

export function cleanName(x: unknown): string {
  const s = typeof x === 'string' ? x : '';
  const cleaned = s.replace(/[^\p{L}\p{N} _\-.!?]/gu, '').trim().slice(0, 16);
  return cleaned || 'Racer';
}

export function validateProfile(x: unknown): PlayerProfilePayload | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  if (typeof o.token !== 'string' || o.token.length < 8 || o.token.length > 64) return null;
  const carId = (CARS.some((c) => c.id === o.carId) ? o.carId : CARS[0].id) as CarId;
  return { token: o.token, name: cleanName(o.name), carId, custom: sanitizeCustom(o.custom as never, carId) };
}

export function validateSettings(x: unknown, prev: RoomSettings): RoomSettings {
  const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
  const trackId = (TRACK_LIST.some((t) => t.id === o.trackId) ? o.trackId : prev.trackId) as TrackId;
  const allowShort = process.env.TT_ALLOW_SHORT === '1' && o.laps === 1;
  const laps = o.laps === 3 || o.laps === 5 || allowShort ? (o.laps as number) : prev.laps;
  const difficulty = (['easy', 'medium', 'hard'].includes(o.difficulty as string) ? o.difficulty : prev.difficulty) as Difficulty;
  const aiFill = typeof o.aiFill === 'boolean' ? o.aiFill : prev.aiFill;
  const maxRacers = typeof o.maxRacers === 'number' && Number.isInteger(o.maxRacers) ? Math.min(MAX_RACERS, Math.max(2, o.maxRacers)) : prev.maxRacers;
  return { trackId, laps, difficulty, aiFill, maxRacers };
}

export function validRoomCode(x: unknown): string | null {
  if (typeof x !== 'string') return null;
  const c = x.trim().toUpperCase();
  if (c.length !== ROOM_CODE_LENGTH) return null;
  for (const ch of c) if (!ROOM_CODE_ALPHABET.includes(ch)) return null;
  return c;
}
