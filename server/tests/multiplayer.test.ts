/**
 * End-to-end multiplayer test. Spawns the real server and connects socket.io clients.
 * Each "human" client drives with the shared AI using its authoritative server state,
 * so the full input -> server sim -> snapshot pipeline is exercised.
 *
 * Covers: 8 humans in one room, mixed human+AI rooms, independent simultaneous rooms,
 * synchronized results, disconnect/reconnect mid-race, and host rematch.
 */
import { spawn } from 'node:child_process';
import { io, type Socket } from 'socket.io-client';
import {
  EV, AIDriver, getCar, CARS, type RoomStatePayload, type RaceStartPayload, type SnapshotPayload, type ResultsPayload, type CarState,
} from '@turbo/shared';

const PORT = 3900 + Math.floor(Math.random() * 90);
const URL = `http://localhost:${PORT}`;
let failures = 0;
const check = (c: boolean, m: string) => { console.log(`${c ? '  PASS' : '  FAIL'} ${m}`); if (!c) failures++; };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

class TestClient {
  sock: Socket;
  state: RoomStatePayload | null = null;
  start: RaceStartPayload | null = null;
  results: ResultsPayload | null = null;
  starts = 0;
  you: CarState | null = null;
  snaps = 0;
  seq = 0;
  ai = new AIDriver('hard', 'technical', Math.floor(Math.random() * 1e6));
  timer: NodeJS.Timeout | null = null;
  constructor(public name: string, public token = `tok_${name}_${Math.random().toString(36).slice(2)}`) {
    this.sock = this.connect();
  }
  connect() {
    const s = io(URL, { transports: ['websocket'], forceNew: true });
    s.on(EV.ROOM_STATE, (st: RoomStatePayload) => (this.state = st));
    s.on(EV.RACE_START, (st: RaceStartPayload) => { this.start = st; this.results = null; this.starts++; this.drive(); });
    s.on(EV.SNAPSHOT, (sn: SnapshotPayload) => { if (sn.you) this.you = sn.you; this.snaps++; });
    s.on(EV.RACE_RESULTS, (r: ResultsPayload) => { this.results = r; this.stopDriving(); });
    return s;
  }
  profile(carIdx = 0) { const c = CARS[carIdx % CARS.length]; return { token: this.token, name: this.name, carId: c.id, custom: c.defaults }; }
  emit<T>(ev: string, payload?: unknown): Promise<T> { return new Promise((res) => this.sock.emit(ev, payload, res)); }
  drive() {
    this.stopDriving();
    this.timer = setInterval(() => {
      if (!this.start || !this.you) return;
      const start = this.start;
      const me = this.you;
      const inp = this.ai.decide(me, getCar(start.entrants[start.youIdx].carId), {
        track: trackFor(start), cars: [me], pickupActive: [], obstacleActive: [], time: 10, leadOverHumans: 0,
      });
      const batch = [{ ...inp, seq: ++this.seq }, { ...inp, usePowerup: false, respawn: false, seq: ++this.seq }];
      this.sock.emit(EV.INPUT, { raceId: start.raceId, inputs: batch });
    }, 1000 / 30);
  }
  stopDriving() { if (this.timer) clearInterval(this.timer); this.timer = null; }
  close() { this.stopDriving(); this.sock.close(); }
}

import { getTrack, getTrackDef } from '@turbo/shared';
const trackFor = (s: RaceStartPayload) => getTrack(getTrackDef(s.settings.trackId));

async function waitFor(cond: () => boolean, ms: number, label: string) {
  const t0 = Date.now();
  while (!cond()) { if (Date.now() - t0 > ms) { console.log(`  timeout waiting for ${label}`); return false; } await sleep(100); }
  return true;
}

async function main() {
  const server = spawn('npx', ['tsx', 'src/index.ts'], { env: { ...process.env, PORT: String(PORT), TT_ALLOW_SHORT: '1', DATA_DIR: '/tmp/tt-test-data' }, stdio: ['ignore', 'pipe', 'pipe'] });
  server.stdout.on('data', (d) => process.env.VERBOSE && process.stdout.write(`[srv] ${d}`));
  server.stderr.on('data', (d) => process.stdout.write(`[srv-err] ${d}`));
  try {
    for (let i = 0; i < 60; i++) { try { const r = await fetch(`${URL}/api/health`); if (r.ok) break; } catch { /* starting */ } await sleep(250); }
    check(true, `server started on ${PORT}`);

    // ---- Room A: 8 humans ----
    const A = Array.from({ length: 8 }, (_, i) => new TestClient(`Human${i + 1}`));
    const created = await A[0].emit<{ ok: boolean; code: string }>(EV.CREATE_ROOM, { profile: A[0].profile(0), settings: { laps: 1, aiFill: false } });
    check(created.ok && /^[A-Z2-9]{6}$/.test(created.code), `room A created with 6-char code ${created.code}`);
    for (let i = 1; i < 8; i++) {
      const r = await A[i].emit<{ ok: boolean }>(EV.JOIN_ROOM, { code: created.code.toLowerCase(), profile: A[i].profile(i) });
      if (!r.ok) check(false, `client ${i} joined`);
      A[i].sock.emit(EV.SET_READY, true);
    }
    const ninth = new TestClient('Late');
    const full = await ninth.emit<{ ok: boolean; error?: string }>(EV.JOIN_ROOM, { code: created.code, profile: ninth.profile() });
    check(!full.ok, `9th player rejected: ${full.error}`);
    ninth.close();
    await waitFor(() => A.every((c) => c.state?.players.length === 8), 3000, 'lobby sync');
    check(A.every((c) => c.state?.players.length === 8 && c.state.bots.length === 0), 'all 8 clients see an 8-player lobby with no bots');

    // ---- Room B: 2 humans + 6 AI (mixed) ----
    const B = [new TestClient('MixA'), new TestClient('MixB')];
    const cb = await B[0].emit<{ ok: boolean; code: string }>(EV.CREATE_ROOM, { profile: B[0].profile(2), settings: { laps: 1, aiFill: true, difficulty: 'easy' } });
    await B[1].emit(EV.JOIN_ROOM, { code: cb.code, profile: B[1].profile(3) });
    await waitFor(() => B[1].state?.players.length === 2, 3000, 'room B lobby');
    check(B[1].state?.bots.length === 6, `room B shows 6 AI bots in lobby (${B[1].state?.bots.length})`);
    const notReady = await B[0].emit<{ ok: boolean; error?: string }>(EV.START_RACE);
    check(!notReady.ok, `host cannot start before everyone is ready: "${notReady.error}"`);
    B[1].sock.emit(EV.SET_READY, true);
    await sleep(200);

    // ---- Room C: 1 human + 7 AI ----
    const C = [new TestClient('Solo')];
    await C[0].emit(EV.CREATE_ROOM, { profile: C[0].profile(4), settings: { laps: 1, aiFill: true, difficulty: 'hard' } });
    await waitFor(() => !!C[0].state, 2000, 'room C');
    check(C[0].state?.bots.length === 7, 'room C: 1 human + 7 AI');

    // start all three races simultaneously
    const [sa, sb, sc] = await Promise.all([A[0].emit<{ ok: boolean; error?: string }>(EV.START_RACE), B[0].emit<{ ok: boolean }>(EV.START_RACE), C[0].emit<{ ok: boolean }>(EV.START_RACE)]);
    check(sa.ok && sb.ok && sc.ok, `three rooms started racing simultaneously ${JSON.stringify([sa, sb, sc])}`);
    await waitFor(() => [...A, ...B, ...C].every((c) => c.start), 3000, 'race start');
    check(A.every((c) => c.start?.entrants.length === 8 && c.start.entrants.every((e) => !e.isBot)), 'room A race has 8 human entrants');
    check(B[0].start?.entrants.filter((e) => e.isBot).length === 6, 'room B race has 6 server-simulated AI');
    check(new Set([A[0].start!.raceId, B[0].start!.raceId, C[0].start!.raceId]).size === 3, 'rooms have independent race sessions');

    // disconnect + reconnect a player in room B mid-race
    await sleep(8000);
    const posBefore = B[1].you?.s;
    B[1].stopDriving();
    B[1].sock.close();
    await sleep(2500);
    const lobbyView = B[0].state?.players.find((p) => p.name === 'MixB');
    check(lobbyView?.connected === false, 'disconnect detected by room');
    B[1].start = null;
    B[1].sock = B[1].connect();
    const rj = await B[1].emit<{ ok: boolean }>(EV.JOIN_ROOM, { code: cb.code, profile: B[1].profile(3) });
    await waitFor(() => !!B[1].start, 3000, 'race resume');
    await waitFor(() => !!B[1].you, 3000, 'snapshot after reconnect');
    check(rj.ok && !!B[1].start && B[1].you?.s !== posBefore, `reconnected mid-race and resumed control (car kept racing on autopilot)`);

    // wait for all results
    const allClients = [...A, ...B, ...C];
    const ok = await waitFor(() => allClients.every((c) => c.results), 150_000, 'results');
    check(ok, 'all three races finished');
    const same = (cs: TestClient[]) => cs.every((c) => JSON.stringify(c.results?.results) === JSON.stringify(cs[0].results?.results));
    check(same(A), 'room A: all 8 clients received identical results');
    check(same(B), 'room B: both clients received identical results');
    const ra = A[0].results!.results.entries;
    check(ra.length === 8 && ra.every((e) => !e.estimated), `room A: all 8 human-driven cars finished (${ra.map((e) => e.finishTime.toFixed(1)).join(', ')})`);
    const rb = B[0].results!.results.entries;
    check(rb.length === 8 && rb.filter((e) => e.isBot).length === 6, `room B: mixed results, winner ${rb[0].name}${rb[0].isBot ? ' [BOT]' : ''}`);
    console.log('   snapshots received by A[0]:', A[0].snaps);

    // rematch without refreshing
    const startsBefore = B[0].starts;
    const rm = await B[0].emit<{ ok: boolean; error?: string }>(EV.REMATCH);
    await waitFor(() => B.every((c) => c.starts > (c === B[0] ? startsBefore : 1)), 3000, 'rematch start');
    check(rm.ok && B[0].starts === startsBefore + 1 && !!B[0].start, `host rematch started a new race (${rm.error ?? 'ok'})`);
    const nonHost = await B[1].emit<{ ok: boolean }>(EV.REMATCH);
    check(!nonHost.ok, 'non-host cannot trigger rematch');

    allClients.forEach((c) => c.close());
  } finally {
    server.kill();
  }
  console.log(failures ? `\n${failures} FAILURES` : '\nALL MULTIPLAYER TESTS PASSED');
  process.exit(failures ? 1 : 0);
}
main();
