import { create } from 'zustand';
import { CARS, getCar, type CarCustomization, type CarId, type TrackId, type RaceResults } from '@turbo/shared';
import { load, save, randomToken } from '../services/storage';

export const AVATARS = ['🏎️', '🚀', '⚡', '🔥', '🦊', '🐯', '🤖', '👾', '🐙', '🦅', '🐉', '🌪️'];

export interface Records { bestLap: Record<string, number>; bestRace: Record<string, number> }
export interface ProfileState {
  token: string;
  name: string;
  avatar: string;
  carId: CarId;
  customs: Record<string, CarCustomization>;
  races: number;
  wins: number;
  podiums: number;
  stuntTotal: number;
  records: Records;
  history: { trackId: TrackId; rank: number; of: number; time: number; date: number; mode: string }[];
  seenControls: boolean;
}

const defaults: ProfileState = {
  token: randomToken(),
  name: `Racer${Math.floor(100 + Math.random() * 900)}`,
  avatar: AVATARS[0],
  carId: 'hyper-speed',
  customs: Object.fromEntries(CARS.map((c) => [c.id, c.defaults])),
  races: 0, wins: 0, podiums: 0, stuntTotal: 0,
  records: { bestLap: {}, bestRace: {} },
  history: [],
  seenControls: false,
};

interface ProfileActions {
  set(p: Partial<ProfileState>): void;
  setCustom(carId: CarId, c: Partial<CarCustomization>): void;
  custom(carId?: CarId): CarCustomization;
  recordRace(r: RaceResults, myId: string): { newBestLap: boolean; newBestRace: boolean };
}

const KEY = 'turbo-tracks:profile';
export const useProfile = create<ProfileState & ProfileActions>((set, get) => {
  const initial = load<ProfileState>(KEY, defaults);
  initial.customs = { ...defaults.customs, ...initial.customs };
  initial.records = { ...defaults.records, ...initial.records };
  if (!initial.token) initial.token = randomToken();
  save(KEY, initial);
  const persist = () => {
    const { set: _s, setCustom: _c, custom: _cu, recordRace: _r, ...data } = get();
    void _s; void _c; void _cu; void _r;
    save(KEY, data);
  };
  return {
    ...initial,
    set(p) { set(p); persist(); },
    setCustom(carId, c) { set({ customs: { ...get().customs, [carId]: { ...get().custom(carId), ...c } } }); persist(); },
    custom(carId) { const id = carId ?? get().carId; return get().customs[id] ?? getCar(id).defaults; },
    recordRace(r, myId) {
      const me = r.entries.find((e) => e.id === myId);
      if (!me) return { newBestLap: false, newBestRace: false };
      const st = get();
      const records: Records = { bestLap: { ...st.records.bestLap }, bestRace: { ...st.records.bestRace } };
      const raceKey = `${r.trackId}:${r.laps}`;
      let newBestLap = false, newBestRace = false;
      if (me.bestLap > 0 && (!records.bestLap[r.trackId] || me.bestLap < records.bestLap[r.trackId])) { records.bestLap[r.trackId] = me.bestLap; newBestLap = true; }
      if (!me.estimated && (!records.bestRace[raceKey] || me.finishTime < records.bestRace[raceKey])) { records.bestRace[raceKey] = me.finishTime; newBestRace = true; }
      const solo = r.entries.length === 1;
      set({
        races: st.races + 1,
        wins: st.wins + (me.rank === 1 && !solo ? 1 : 0),
        podiums: st.podiums + (me.rank <= 3 && !solo ? 1 : 0),
        stuntTotal: st.stuntTotal + me.stuntScore,
        records,
        history: [{ trackId: r.trackId, rank: me.rank, of: r.entries.length, time: me.finishTime, date: Date.now(), mode: r.mode }, ...st.history].slice(0, 30),
      });
      persist();
      return { newBestLap, newBestRace };
    },
  };
});
