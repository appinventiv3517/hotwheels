import express from 'express';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { TRACK_LIST } from '@turbo/shared';
import { RoomManager } from './rooms/RoomManager';
import { registerHandlers } from './networking/handlers';
import { initPhysics } from './physics/collision';
import { getBoard, recordResults } from './leaderboard';
import { log } from './utils/log';
import { validRoomCode } from './validation';

const PORT = Number(process.env.PORT ?? 3001);
const ORIGIN = process.env.CLIENT_ORIGIN ?? '*';
const here = dirname(fileURLToPath(import.meta.url));
const CLIENT_DIST = resolve(process.env.CLIENT_DIST ?? join(here, '../../client/dist'));

async function main() {
  await initPhysics();
  const app = express();
  app.use(express.json({ limit: '32kb' }));
  const http = createServer(app);
  const io = new Server(http, { cors: { origin: ORIGIN }, perMessageDeflate: { threshold: 1024 }, pingInterval: 5000, pingTimeout: 8000 });
  const rooms = new RoomManager(io);
  registerHandlers(io, rooms);

  app.get('/api/health', (_req, res) => res.json({ ok: true, ...rooms.stats(), tracks: TRACK_LIST.length }));
  app.get('/api/rooms/:code', (req, res) => {
    const code = validRoomCode(req.params.code);
    const r = code ? rooms.get(code) : undefined;
    if (!r) return res.status(404).json({ ok: false });
    res.json({ ok: true, code: r.code, phase: r.phase, players: r.players.length, trackId: r.settings.trackId });
  });
  app.get('/api/leaderboard/:track', (req, res) => res.json(getBoard(String(req.params.track))));
  app.post('/api/leaderboard', (req, res) => {
    // single-player results submitted by clients are stored but flagged unverified
    const b = req.body;
    if (!b || typeof b !== 'object' || !TRACK_LIST.some((t) => t.id === b.trackId) || !Array.isArray(b.entries)) return res.status(400).json({ ok: false });
    const entries = b.entries.filter((e: { isBot?: boolean }) => e && !e.isBot).slice(0, 1).map((e: Record<string, unknown>) => ({
      ...e, name: String(e.name ?? 'Racer').slice(0, 16), bestLap: Number(e.bestLap) || 0, finishTime: Number(e.finishTime) || 0, isBot: false,
    }));
    recordResults({ ...b, entries }, false);
    res.json({ ok: true });
  });

  if (existsSync(CLIENT_DIST)) {
    app.use(express.static(CLIENT_DIST, { maxAge: '1h', index: false }));
    app.get(/^\/(?!api|socket\.io).*/, (_req, res) => res.sendFile(join(CLIENT_DIST, 'index.html')));
    log.info(`Serving client build from ${CLIENT_DIST}`);
  }
  http.listen(PORT, () => log.info(`TURBO TRACKS server listening on http://localhost:${PORT}`));
}

main().catch((e) => { log.error(e); process.exit(1); });
