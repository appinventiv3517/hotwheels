import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import type { RaceResults, CarId } from '@turbo/shared';
import { log } from './utils/log';

export interface LbEntry { name: string; carId: CarId; time: number; date: number; verified: boolean }
interface LbData { tracks: Record<string, { bestLaps: LbEntry[]; bestRaces: Record<string, LbEntry[]> }> }

const DIR = process.env.DATA_DIR ?? join(process.cwd(), 'data');
const FILE = join(DIR, 'leaderboard.json');
let data: LbData = { tracks: {} };
try { if (existsSync(FILE)) data = JSON.parse(readFileSync(FILE, 'utf8')); } catch (e) { log.warn('leaderboard load failed', e); }

let saveTimer: NodeJS.Timeout | null = null;
const save = () => {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try { mkdirSync(DIR, { recursive: true }); writeFileSync(FILE, JSON.stringify(data)); } catch (e) { log.warn('leaderboard save failed', e); }
  }, 1000);
};

const insert = (list: LbEntry[], e: LbEntry) => {
  list.push(e);
  list.sort((a, b) => a.time - b.time);
  // keep one entry per name per board
  const seen = new Set<string>();
  const out = list.filter((x) => (seen.has(x.name) ? false : (seen.add(x.name), true)));
  list.splice(0, list.length, ...out.slice(0, 20));
};

const board = (track: string) => (data.tracks[track] ??= { bestLaps: [], bestRaces: {} });

/** Record human results. Server races are marked verified. */
export function recordResults(r: RaceResults, verified: boolean) {
  const b = board(r.trackId);
  const lapsKey = String(r.laps);
  for (const e of r.entries) {
    if (e.isBot) continue;
    if (e.bestLap > 5) insert(b.bestLaps, { name: e.name, carId: e.carId, time: e.bestLap, date: Date.now(), verified });
    if (!e.estimated && e.finishTime > 10) insert((b.bestRaces[lapsKey] ??= []), { name: e.name, carId: e.carId, time: e.finishTime, date: Date.now(), verified });
  }
  save();
}

export function getBoard(track: string) {
  const b = board(track);
  return { bestLaps: b.bestLaps, bestRaces: b.bestRaces };
}
