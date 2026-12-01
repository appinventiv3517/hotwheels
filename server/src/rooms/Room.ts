import {
  EV, MAX_RACERS, RECONNECT_GRACE_MS, getCar, type LobbyPlayer, type RoomSettings, type RoomPhase, type RoomStatePayload,
  type PlayerProfilePayload, type RaceStartPayload, type Entrant, type RaceResults, type Personality, type ResultsPayload,
} from '@turbo/shared';
import type { Server } from 'socket.io';
import { RaceSession } from '../racing/RaceSession';
import { makeBots } from '../ai/bots';
import { shortId } from '../utils/ids';
import { log } from '../utils/log';
import { recordResults } from '../leaderboard';

export interface HumanSlot {
  id: string;
  token: string;
  socketId: string | null;
  name: string;
  carId: PlayerProfilePayload['carId'];
  custom: PlayerProfilePayload['custom'];
  ready: boolean;
  connected: boolean;
  disconnectedAt: number;
  joinedAt: number;
}

let raceCounter = 1;

export class Room {
  readonly code: string;
  hostId = '';
  phase: RoomPhase = 'lobby';
  settings: RoomSettings = { trackId: 'garage-gp', laps: 3, difficulty: 'medium', aiFill: true, maxRacers: MAX_RACERS };
  players: HumanSlot[] = [];
  race: RaceSession | null = null;
  raceEntrantIds: string[] = [];
  lastResults: RaceResults | null = null;
  lastStart: RaceStartPayload | null = null;
  readonly createdAt = Date.now();
  emptySince = 0;

  constructor(code: string, private io: Server) { this.code = code; }

  get channel() { return `room:${this.code}`; }
  humans() { return this.players; }
  connectedHumans() { return this.players.filter((p) => p.connected); }

  bots(): LobbyPlayer[] {
    if (!this.settings.aiFill) return [];
    const n = Math.max(0, this.settings.maxRacers - this.players.length);
    return makeBots(n, this.settings.difficulty, this.code + this.settings.difficulty, this.players.map((p) => p.name));
  }

  addOrReconnect(profile: PlayerProfilePayload, socketId: string): { slot: HumanSlot; reconnected: boolean } | { error: string } {
    const existing = this.players.find((p) => p.token === profile.token);
    if (existing) {
      existing.socketId = socketId;
      existing.connected = true;
      existing.disconnectedAt = 0;
      if (this.phase === 'lobby') { existing.name = profile.name; existing.carId = profile.carId; existing.custom = profile.custom; }
      const idx = this.raceEntrantIds.indexOf(existing.id);
      if (this.race && idx >= 0) this.race.setConnected(idx, true);
      if (!this.players.some((p) => p.id === this.hostId && p.connected)) this.hostId = existing.id;
      return { slot: existing, reconnected: true };
    }
    if (this.phase !== 'lobby' && this.phase !== 'results') return { error: 'A race is in progress in this room. Try again when it finishes.' };
    if (this.players.length >= MAX_RACERS) return { error: 'This room is full (8 racers).' };
    let name = profile.name;
    let k = 2;
    while (this.players.some((p) => p.name === name)) name = `${profile.name.slice(0, 13)} ${k++}`;
    const slot: HumanSlot = {
      id: shortId('p'), token: profile.token, socketId, name, carId: profile.carId, custom: profile.custom,
      ready: false, connected: true, disconnectedAt: 0, joinedAt: Date.now(),
    };
    this.players.push(slot);
    if (!this.hostId) this.hostId = slot.id;
    if (this.players.length > this.settings.maxRacers) this.settings.maxRacers = this.players.length;
    return { slot, reconnected: false };
  }

  remove(id: string) {
    this.players = this.players.filter((p) => p.id !== id);
    if (this.hostId === id) this.migrateHost();
    const idx = this.raceEntrantIds.indexOf(id);
    if (this.race && idx >= 0) this.race.setConnected(idx, false);
  }

  migrateHost() {
    const next = this.players.filter((p) => p.connected).sort((a, b) => a.joinedAt - b.joinedAt)[0] ?? this.players[0];
    this.hostId = next?.id ?? '';
  }

  disconnect(socketId: string) {
    const p = this.players.find((x) => x.socketId === socketId);
    if (!p) return;
    p.connected = false;
    p.socketId = null;
    p.disconnectedAt = Date.now();
    const idx = this.raceEntrantIds.indexOf(p.id);
    if (this.race && idx >= 0) this.race.setConnected(idx, false); // autopilot keeps their car racing
    if (this.hostId === p.id) this.migrateHost();
    this.broadcastState();
  }

  /** Periodic housekeeping; returns true when the room should be deleted. */
  sweep(now: number): boolean {
    const stale = this.players.filter((p) => !p.connected && now - p.disconnectedAt > (this.phase === 'lobby' ? 20_000 : RECONNECT_GRACE_MS));
    if (stale.length && this.phase !== 'racing' && this.phase !== 'countdown') {
      stale.forEach((p) => this.remove(p.id));
      this.broadcastState();
    }
    if (this.connectedHumans().length === 0) {
      if (!this.emptySince) this.emptySince = now;
      return now - this.emptySince > RECONNECT_GRACE_MS;
    }
    this.emptySince = 0;
    return false;
  }

  stateFor(youId: string): RoomStatePayload {
    return {
      code: this.code, phase: this.phase, hostId: this.hostId, youId, settings: this.settings,
      players: this.players.map((p) => ({
        id: p.id, name: p.name, carId: p.carId, custom: p.custom, ready: p.ready || p.id === this.hostId,
        isHost: p.id === this.hostId, isBot: false, connected: p.connected,
      })),
      bots: this.bots(),
    };
  }

  broadcastState() {
    for (const p of this.players) if (p.socketId) this.io.to(p.socketId).emit(EV.ROOM_STATE, this.stateFor(p.id));
  }

  canStart(): string | null {
    if (this.phase !== 'lobby' && this.phase !== 'results') return 'Race already running';
    const notReady = this.players.filter((p) => p.connected && !p.ready && p.id !== this.hostId);
    if (notReady.length) return `Waiting for ${notReady.map((p) => p.name).join(', ')} to be ready`;
    const total = this.connectedHumans().length + this.bots().length;
    if (total < 2 && !this.settings.aiFill) return 'Need at least 2 racers (enable AI fill or invite a friend)';
    return null;
  }

  startRace() {
    const humans = this.connectedHumans();
    const bots = this.bots();
    const entrants: Entrant[] = [
      ...bots.map((b) => ({ id: b.id, name: b.name, carId: b.carId, custom: b.custom, isBot: true, difficulty: this.settings.difficulty, personality: b.personality as Personality })),
      ...humans.map((h) => ({ id: h.id, name: h.name, carId: h.carId, custom: h.custom, isBot: false })),
    ];
    if (entrants.length < 1) return;
    const raceId = raceCounter++;
    const seed = (Date.now() & 0xffffff) ^ raceId;
    this.race?.stop();
    this.raceEntrantIds = entrants.map((e) => e.id);
    this.phase = 'countdown';
    this.race = new RaceSession(raceId, { trackId: this.settings.trackId, laps: this.settings.laps, difficulty: this.settings.difficulty, entrants, seed }, {
      sendSnapshot: (idx, snap) => {
        const p = this.players.find((x) => x.id === this.raceEntrantIds[idx]);
        if (p?.socketId) this.io.to(p.socketId).volatile.emit(EV.SNAPSHOT, snap);
        if (snap.phase === 'racing' && this.phase === 'countdown') this.phase = 'racing';
      },
      broadcastEvents: (events) => this.io.to(this.channel).emit(EV.RACE_EVENTS, { raceId, events }),
      finished: (results) => this.onFinished(raceId, results),
    });
    const base = {
      raceId, seed, serverTime: Date.now(),
      settings: { trackId: this.settings.trackId, laps: this.settings.laps, mode: 'race' as const, difficulty: this.settings.difficulty },
      entrants: entrants.map((e) => ({ id: e.id, name: e.name, carId: e.carId, custom: e.custom, isBot: e.isBot, personality: e.personality })),
    };
    this.lastStart = { ...base, youIdx: -1 };
    for (const h of humans) {
      if (h.socketId) this.io.to(h.socketId).emit(EV.RACE_START, { ...base, youIdx: this.raceEntrantIds.indexOf(h.id) } satisfies RaceStartPayload);
    }
    this.race.start();
    this.broadcastState();
    log.info(`Room ${this.code}: race ${raceId} started (${humans.length} humans, ${bots.length} AI) on ${this.settings.trackId}`);
    void getCar;
  }

  /** Resend race start to a reconnecting player. */
  resumeFor(slot: HumanSlot) {
    if (!this.race || !this.lastStart || !slot.socketId) return;
    const idx = this.raceEntrantIds.indexOf(slot.id);
    if (idx < 0) return;
    this.io.to(slot.socketId).emit(EV.RACE_START, { ...this.lastStart, youIdx: idx });
  }

  private onFinished(raceId: number, results: RaceResults) {
    this.phase = 'results';
    this.lastResults = results;
    this.players.forEach((p) => (p.ready = false));
    this.io.to(this.channel).emit(EV.RACE_RESULTS, { raceId, results } satisfies ResultsPayload);
    recordResults(results, true);
    this.broadcastState();
    log.info(`Room ${this.code}: race ${raceId} finished, winner ${results.entries[0]?.name}`);
    setTimeout(() => { if (this.race?.raceId === raceId) { this.race = null; } }, 2000);
  }

  backToLobby() {
    this.race?.stop();
    this.race = null;
    this.phase = 'lobby';
    this.players.forEach((p) => (p.ready = false));
    this.broadcastState();
  }

  destroy() { this.race?.stop(); this.race = null; }
}
