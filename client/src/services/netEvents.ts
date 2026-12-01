import { EV, type RoomStatePayload, type RaceStartPayload } from '@turbo/shared';
import { getSocket, net } from './socket';
import { useApp } from '../store/app';

let attached = false;
/** Global room / race-start listeners (idempotent). */
export function initNetListeners() {
  if (attached) return;
  attached = true;
  const s = getSocket();
  s.on(EV.ROOM_STATE, (st: RoomStatePayload) => {
    const app = useApp.getState();
    app.setRoom(st);
    if (app.screen === 'multiplayer' || (app.screen === 'menu' && app.inviteCode)) { app.setInvite(null); app.go('lobby'); }
  });
  s.on(EV.RACE_START, (p: RaceStartPayload) => useApp.getState().startNet(p));
  s.on(EV.ROOM_ERROR, (p: { error: string; kicked?: boolean }) => {
    const app = useApp.getState();
    app.notify(p.error, 'error');
    if (p.kicked) { app.setRoom(null); app.go('multiplayer'); }
  });
  s.on('connect', async () => {
    // automatic reconnection: rejoin our room with the same identity token
    const room = useApp.getState().room;
    if (room) {
      const r = await net.join(room.code);
      if (!r.ok) { useApp.getState().notify(r.error ?? 'Lost the room', 'error'); useApp.getState().setRoom(null); useApp.getState().go('multiplayer'); }
    }
  });
}
