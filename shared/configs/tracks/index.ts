import type { TrackDef } from '../../track/types';
import type { TrackId } from '../../types';
import { GARAGE_GP } from './garage';
import { BEDROOM_BLAST, NEON_CITY, DESERT_CANYON, SKY_TRACK } from './more';

export const TRACKS: Record<string, TrackDef> = {
  [GARAGE_GP.id]: GARAGE_GP,
  [BEDROOM_BLAST.id]: BEDROOM_BLAST,
  [NEON_CITY.id]: NEON_CITY,
  [DESERT_CANYON.id]: DESERT_CANYON,
  [SKY_TRACK.id]: SKY_TRACK,
};
export const TRACK_LIST: TrackDef[] = Object.values(TRACKS);
export const getTrackDef = (id: TrackId | string): TrackDef => TRACKS[id] ?? GARAGE_GP;
