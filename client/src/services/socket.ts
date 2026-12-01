import { io, type Socket } from 'socket.io-client';
import { EV, getCar, type PlayerProfilePayload, type RoomStatePayload, type RoomSettings } from '@turbo/shared';
import { useProfile } from '../store/profile';

const SERVER_URL = (import.meta.env.VITE_SERVER_URL as string | undefined) || undefined; // same origin by default
let socket: Socket | null = null;

export function getSocket(): Socket {
  if (!socket) {
    socket = io(SERVER_URL ?? '/', { transports: ['websocket', 'polling'], reconnection: true, reconnectionDelay: 500, reconnectionDelayMax: 3000, autoConnect: true });
  }
  return socket;
}

export function myProfile(): PlayerProfilePayload {
  const p = useProfile.getState();
  return { token: p.token, name: p.name, carId: p.carId, custom: p.custom(p.carId) };
}

type Ack = { ok: boolean; error?: string; code?: string };
export function emitAck(ev: string, payload?: unknown, timeout = 15000): Promise<Ack> {
  const s = getSocket();
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve({ ok: false, error: 'Server did not respond. Is the multiplayer server running?' }), timeout);
    s.emit(ev, payload, (res: Ack) => { clearTimeout(t); resolve(res ?? { ok: false }); });
  });
}

export const net = {
  create: (settings?: Partial<RoomSettings>) => emitAck(EV.CREATE_ROOM, { profile: myProfile(), settings }),
  join: (code: string) => emitAck(EV.JOIN_ROOM, { code, profile: myProfile() }),
  leave: () => getSocket().emit(EV.LEAVE_ROOM),
  ready: (r: boolean) => getSocket().emit(EV.SET_READY, r),
  settings: (s: Partial<RoomSettings>) => getSocket().emit(EV.UPDATE_SETTINGS, s),
  updatePlayer: () => getSocket().emit(EV.UPDATE_PLAYER, myProfile()),
  start: () => emitAck(EV.START_RACE),
  rematch: () => emitAck(EV.REMATCH),
  lobby: () => getSocket().emit(EV.BACK_TO_LOBBY),
  kick: (id: string) => getSocket().emit(EV.KICK, id),
};

export const inviteUrl = (code: string) => `${location.origin}${location.pathname}?room=${code}`;
export type { RoomStatePayload };
void getCar;
