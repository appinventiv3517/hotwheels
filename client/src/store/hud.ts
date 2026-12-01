import { create } from 'zustand';
import type { PowerupType } from '@turbo/shared';

export interface HudRow { id: string; name: string; rank: number; isBot: boolean; isYou: boolean; gap: string; finished: boolean; carColor: string; connected: boolean }
export interface HudNote { id: number; text: string; sub?: string; kind: 'stunt' | 'boost' | 'info' | 'warn' | 'lap' | 'big' | 'drift' }

export interface HudState {
  active: boolean;
  phase: 'countdown' | 'racing' | 'finished';
  countdown: number;
  rank: number; total: number; lap: number; laps: number;
  time: number; lapTime: number; bestLap: number; lastLap: number; trackRecord: number;
  speed: number; nitro: number; nitroMax: number; nitroActive: boolean;
  powerup: PowerupType | null;
  drift: number; driftMult: number; drifting: boolean;
  boost: number;
  rows: HudRow[];
  notes: HudNote[];
  wrongWay: boolean; crashed: boolean; airborne: boolean;
  shield: number; magnet: number;
  mode: 'race' | 'timetrial';
  net: boolean; ping: number; fps: number;
  progress: number;
  ghostDelta: number | null;
  paused: boolean;
  set(p: Partial<HudState>): void;
  note(n: Omit<HudNote, 'id'>): void;
}
let nid = 1;
export const useHud = create<HudState>((set, get) => ({
  active: false, phase: 'countdown', countdown: 3, rank: 1, total: 1, lap: 1, laps: 3,
  time: 0, lapTime: 0, bestLap: 0, lastLap: 0, trackRecord: 0,
  speed: 0, nitro: 0, nitroMax: 100, nitroActive: false, powerup: null, drift: 0, driftMult: 1, drifting: false, boost: 0,
  rows: [], notes: [], wrongWay: false, crashed: false, airborne: false, shield: 0, magnet: 0,
  mode: 'race', net: false, ping: 0, fps: 0, progress: 0, ghostDelta: null, paused: false,
  set: (p) => set(p),
  note: (n) => {
    const note = { ...n, id: nid++ };
    set({ notes: [...get().notes.slice(-4), note] });
    setTimeout(() => set({ notes: get().notes.filter((x) => x.id !== note.id) }), n.kind === 'big' ? 2200 : 1800);
  },
}));
