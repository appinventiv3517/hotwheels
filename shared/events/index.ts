// Socket.IO event names and payload contracts shared by client + server.
import type {
  CarCustomization, CarId, CarInput, CarState, Difficulty, RaceResults, SimEvent, Standing, TrackId,
} from '../types';

export const EV = {
  // client -> server
  CREATE_ROOM: 'room:create',
  JOIN_ROOM: 'room:join',
  LEAVE_ROOM: 'room:leave',
  UPDATE_PLAYER: 'room:updatePlayer',
  SET_READY: 'room:ready',
  UPDATE_SETTINGS: 'room:settings',
  START_RACE: 'room:start',
  REMATCH: 'room:rematch',
  BACK_TO_LOBBY: 'room:lobby',
  KICK: 'room:kick',
  INPUT: 'race:input',
  PING: 'net:ping',
  // server -> client
  ROOM_STATE: 'room:state',
  ROOM_ERROR: 'room:error',
  RACE_START: 'race:start',
  SNAPSHOT: 'race:snap',
  RACE_EVENTS: 'race:events',
  RACE_RESULTS: 'race:results',
  CHAT: 'room:chat',
} as const;

export interface PlayerProfilePayload {
  token: string; // persistent identity for reconnection
  name: string;
  carId: CarId;
  custom: CarCustomization;
}

export interface LobbyPlayer {
  id: string;
  name: string;
  carId: CarId;
  custom: CarCustomization;
  ready: boolean;
  isHost: boolean;
  isBot: boolean;
  connected: boolean;
  personality?: string;
  difficulty?: Difficulty;
}

export interface RoomSettings {
  trackId: TrackId;
  laps: number;
  difficulty: Difficulty;
  aiFill: boolean;
  maxRacers: number;
}

export type RoomPhase = 'lobby' | 'countdown' | 'racing' | 'results';

export interface RoomStatePayload {
  code: string;
  phase: RoomPhase;
  hostId: string;
  youId: string;
  settings: RoomSettings;
  players: LobbyPlayer[];
  bots: LobbyPlayer[];
}

export interface RaceStartPayload {
  raceId: number;
  settings: { trackId: TrackId; laps: number; mode: 'race'; difficulty: Difficulty };
  entrants: { id: string; name: string; carId: CarId; custom: CarCustomization; isBot: boolean; personality?: string }[];
  youIdx: number;
  serverTime: number;
  seed: number;
}

/** Compact remote car state: [x,y,z, qx,qy,qz,qw, v, steerVis, flags, s, d, nitro, spinAngle] */
export type CompactCar = number[];
export const FLAG = {
  GROUNDED: 1, NITRO: 2, BRAKE: 4, DRIFT: 8, CRASH: 16, SHIELD: 32, BOOST: 64, INVULN: 128, MAGNET: 256, SLOW: 512, TURBO: 1024, FINISHED: 2048,
} as const;

export interface SnapshotPayload {
  raceId: number;
  tick: number;
  time: number;
  phase: 'countdown' | 'racing' | 'finished';
  cars: CompactCar[];
  you?: CarState; // full authoritative state for the receiving player (reconciliation)
  standings?: Standing[];
  items?: { p: number[]; b: number[]; o: number[] }; // indices currently inactive
  connected?: boolean[];
}

export interface EventsPayload { raceId: number; events: SimEvent[] }
export interface ResultsPayload { raceId: number; results: RaceResults }
export interface InputPayload { raceId: number; inputs: (CarInput & { seq: number })[] }
