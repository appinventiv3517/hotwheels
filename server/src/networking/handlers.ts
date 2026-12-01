import type { Server, Socket } from 'socket.io';
import { EV, getTrackDef, type InputPayload } from '@turbo/shared';
import type { RoomManager } from '../rooms/RoomManager';
import type { Room } from '../rooms/Room';
import { validateInput, validateProfile, validateSettings, validRoomCode, cleanName } from '../validation';
import { log } from '../utils/log';

type Ack = (res: { ok: boolean; error?: string; code?: string }) => void;
const safeAck = (a: unknown): Ack => (typeof a === 'function' ? (a as Ack) : () => {});

export function registerHandlers(io: Server, rooms: RoomManager) {
  io.on('connection', (socket: Socket) => {
    let room: Room | null = null;
    let playerId = '';
    let inputBudget = 0;
    let budgetReset = Date.now();

    const joinRoom = (r: Room, profileRaw: unknown, ack: Ack) => {
      const profile = validateProfile(profileRaw);
      if (!profile) return ack({ ok: false, error: 'Invalid player profile' });
      if (room && room !== r) leave();
      const res = r.addOrReconnect(profile, socket.id);
      if ('error' in res) return ack({ ok: false, error: res.error });
      room = r;
      playerId = res.slot.id;
      rooms.bySocket.set(socket.id, r.code);
      socket.join(r.channel);
      ack({ ok: true, code: r.code });
      r.broadcastState();
      if (res.reconnected && r.race && !r.race.done) r.resumeFor(res.slot);
      else if (res.reconnected && r.phase === 'results' && r.lastResults) socket.emit(EV.RACE_RESULTS, { raceId: 0, results: r.lastResults });
      log.info(`${res.slot.name} ${res.reconnected ? 'reconnected to' : 'joined'} room ${r.code}`);
    };

    const leave = () => {
      if (!room) return;
      socket.leave(room.channel);
      room.remove(playerId);
      room.broadcastState();
      rooms.bySocket.delete(socket.id);
      room = null;
      playerId = '';
    };

    const isHost = () => !!room && room.hostId === playerId;

    socket.on(EV.CREATE_ROOM, (payload: unknown, ackRaw: unknown) => {
      const ack = safeAck(ackRaw);
      const r = rooms.create();
      const p = (payload ?? {}) as { profile?: unknown; settings?: unknown };
      r.settings = validateSettings(p.settings, r.settings);
      joinRoom(r, p.profile, ack);
    });

    socket.on(EV.JOIN_ROOM, (payload: unknown, ackRaw: unknown) => {
      const ack = safeAck(ackRaw);
      const p = (payload ?? {}) as { code?: unknown; profile?: unknown };
      const code = validRoomCode(p.code);
      const r = code ? rooms.get(code) : undefined;
      if (!r) return ack({ ok: false, error: 'Room not found. Check the code and try again.' });
      joinRoom(r, p.profile, ack);
    });

    socket.on(EV.LEAVE_ROOM, () => leave());

    socket.on(EV.UPDATE_PLAYER, (payload: unknown) => {
      if (!room || (room.phase !== 'lobby' && room.phase !== 'results')) return;
      const slot = room.players.find((x) => x.id === playerId);
      const profile = validateProfile({ ...(payload as object), token: slot?.token });
      if (!slot || !profile) return;
      slot.name = cleanName(profile.name);
      slot.carId = profile.carId;
      slot.custom = profile.custom;
      room.broadcastState();
    });

    socket.on(EV.SET_READY, (ready: unknown) => {
      if (!room) return;
      const slot = room.players.find((x) => x.id === playerId);
      if (slot) { slot.ready = ready === true; room.broadcastState(); }
    });

    socket.on(EV.UPDATE_SETTINGS, (s: unknown) => {
      if (!room || !isHost() || (room.phase !== 'lobby' && room.phase !== 'results')) return;
      room.settings = validateSettings(s, room.settings);
      room.settings.maxRacers = Math.max(room.settings.maxRacers, room.players.length);
      getTrackDef(room.settings.trackId);
      room.broadcastState();
    });

    socket.on(EV.START_RACE, (_: unknown, ackRaw: unknown) => {
      const ack = safeAck(ackRaw);
      if (!room || !isHost()) return ack({ ok: false, error: 'Only the host can start the race' });
      const err = room.canStart();
      if (err) return ack({ ok: false, error: err });
      room.startRace();
      ack({ ok: true });
    });

    socket.on(EV.REMATCH, (_: unknown, ackRaw: unknown) => {
      const ack = safeAck(ackRaw);
      if (!room || !isHost()) return ack({ ok: false, error: 'Only the host can start a rematch' });
      if (room.phase !== 'results' && room.phase !== 'lobby') return ack({ ok: false, error: 'Race still running' });
      room.players.forEach((p) => (p.ready = true));
      room.startRace();
      ack({ ok: true });
    });

    socket.on(EV.BACK_TO_LOBBY, () => { if (room && isHost()) room.backToLobby(); });

    socket.on(EV.KICK, (id: unknown) => {
      if (!room || !isHost() || typeof id !== 'string' || id === playerId) return;
      const target = room.players.find((p) => p.id === id);
      if (!target) return;
      if (target.socketId) io.to(target.socketId).emit(EV.ROOM_ERROR, { error: 'You were removed from the room by the host.', kicked: true });
      room.remove(id);
      room.broadcastState();
    });

    socket.on(EV.INPUT, (payload: unknown) => {
      if (!room?.race) return;
      // rate limit: ~ 2x tick rate worth of inputs per second
      const now = Date.now();
      if (now - budgetReset > 1000) { budgetReset = now; inputBudget = 0; }
      const p = payload as InputPayload;
      if (!p || typeof p !== 'object' || p.raceId !== room.race.raceId || !Array.isArray(p.inputs)) return;
      inputBudget += p.inputs.length;
      if (inputBudget > 150) return;
      const idx = room.raceEntrantIds.indexOf(playerId);
      if (idx < 0) return;
      const valid = p.inputs.slice(0, 10).map(validateInput).filter((x): x is NonNullable<typeof x> => !!x);
      room.race.pushInputs(idx, valid);
    });

    socket.on(EV.PING, (t: unknown, ackRaw: unknown) => safeAck(ackRaw)({ ok: true, code: String(typeof t === 'number' ? t : 0) }));

    socket.on('disconnect', () => {
      if (room) room.disconnect(socket.id);
      rooms.bySocket.delete(socket.id);
    });
  });
}
