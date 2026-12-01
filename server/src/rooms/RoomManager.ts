import type { Server } from 'socket.io';
import { Room } from './Room';
import { roomCode } from '../utils/ids';
import { log } from '../utils/log';

/** Independent rooms, each with its own race session and tick loop. */
export class RoomManager {
  readonly rooms = new Map<string, Room>();
  readonly bySocket = new Map<string, string>(); // socketId -> room code

  constructor(private io: Server) {
    setInterval(() => this.sweep(), 5000).unref();
  }

  create(): Room {
    const code = roomCode((c) => this.rooms.has(c));
    const room = new Room(code, this.io);
    this.rooms.set(code, room);
    log.info(`Room ${code} created (${this.rooms.size} active)`);
    return room;
  }

  get(code: string) { return this.rooms.get(code); }

  private sweep() {
    const now = Date.now();
    for (const [code, room] of this.rooms) {
      if (room.sweep(now)) {
        room.destroy();
        this.rooms.delete(code);
        log.info(`Room ${code} closed (empty)`);
      }
    }
  }

  stats() {
    let racing = 0, players = 0;
    for (const r of this.rooms.values()) { if (r.race) racing++; players += r.connectedHumans().length; }
    return { rooms: this.rooms.size, racing, players };
  }
}
