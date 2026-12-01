import type { TrackDef } from '../../track/types';
import type { TrackId } from '../../types';
import { GARAGE_GP } from './garage';

export const TRACKS: Record<string, TrackDef> = {
  [GARAGE_GP.id]: GARAGE_GP,
};
export const TRACK_LIST: TrackDef[] = Object.values(TRACKS);
export const getTrackDef = (id: TrackId | string): TrackDef => TRACKS[id] ?? GARAGE_GP;
