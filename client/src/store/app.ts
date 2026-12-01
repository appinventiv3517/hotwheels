import { create } from 'zustand';
import type { Difficulty, RaceResults, RaceMode, TrackId, RoomStatePayload, RaceStartPayload } from '@turbo/shared';

export type Screen =
  | 'menu' | 'quick' | 'timetrial' | 'multiplayer' | 'lobby' | 'tracks' | 'garage' | 'leaderboard' | 'profile' | 'settings' | 'race' | 'results';

export interface LocalRaceConfig {
  mode: RaceMode;
  trackId: TrackId;
  laps: number;
  opponents: number; // AI count
  difficulty: Difficulty;
}

export type RaceSession =
  | { kind: 'local'; config: LocalRaceConfig; nonce: number }
  | { kind: 'net'; start: RaceStartPayload; nonce: number };

interface AppState {
  screen: Screen;
  prev: Screen;
  quick: LocalRaceConfig;
  trial: LocalRaceConfig;
  session: RaceSession | null;
  results: { results: RaceResults; myId: string; newBestLap?: boolean; newBestRace?: boolean; net: boolean } | null;
  room: RoomStatePayload | null;
  inviteCode: string | null;
  toast: { text: string; kind: 'info' | 'error'; id: number } | null;
  go(s: Screen): void;
  setQuick(p: Partial<LocalRaceConfig>): void;
  setTrial(p: Partial<LocalRaceConfig>): void;
  startLocal(cfg: LocalRaceConfig): void;
  startNet(start: RaceStartPayload): void;
  setResults(r: AppState['results']): void;
  setRoom(r: RoomStatePayload | null): void;
  setInvite(c: string | null): void;
  notify(text: string, kind?: 'info' | 'error'): void;
}

let nonce = 1;
export const useApp = create<AppState>((set, get) => ({
  screen: 'menu',
  prev: 'menu',
  quick: { mode: 'race', trackId: 'garage-gp', laps: 3, opponents: 7, difficulty: 'medium' },
  trial: { mode: 'timetrial', trackId: 'garage-gp', laps: 3, opponents: 0, difficulty: 'medium' },
  session: null,
  results: null,
  room: null,
  inviteCode: null,
  toast: null,
  go: (screen) => set({ screen, prev: get().screen }),
  setQuick: (p) => set({ quick: { ...get().quick, ...p } }),
  setTrial: (p) => set({ trial: { ...get().trial, ...p } }),
  startLocal: (config) => set({ session: { kind: 'local', config, nonce: nonce++ }, screen: 'race', results: null }),
  startNet: (start) => set({ session: { kind: 'net', start, nonce: nonce++ }, screen: 'race', results: null }),
  setResults: (results) => set({ results }),
  setRoom: (room) => set({ room }),
  setInvite: (inviteCode) => set({ inviteCode }),
  notify: (text, kind = 'info') => set({ toast: { text, kind, id: nonce++ } }),
}));
