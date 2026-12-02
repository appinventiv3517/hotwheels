# TURBO TRACKS

A browser-based **3D multiplayer toy-car stunt racing game**. Race miniature die-cast cars on giant
elevated orange plastic tracks — vertical loops, double corkscrews, giant spirals, jump ramps with
mid-air checkpoints, booster strips, split paths and narrow bridges — against up to seven AI
opponents or friends online.

Original game identity, cars, tracks and environments. No paid services, no external APIs.

## Features

- **Real 3D track-relative physics** — every track is a closed 3D spline with a full orientation
  frame (tangent / normal / right) per metre. Cars drive *on the surface*: their up-vector follows the
  track normal through loops, banked turns and corkscrews, with arcade "magnetic" grip. Gravity acts
  along the slope (you need speed for loops), crests can launch you, jumps are ballistic flights with
  air control, auto-levelling, barrel rolls/flips and landing grading.
- **5 tracks** built from reusable procedural segments (straight, curve, banked turn, loop, double
  loop, corkscrew, jump ramp, drop, giant spiral, booster strip, narrow bridge, split path):
  Garage Grand Prix (flagship), Bedroom Blast, Neon City Rush, Desert Canyon, Sky Track.
- **8 procedural die-cast cars** (lofted bodies, glass cabins, spinning/steering wheels, spoilers,
  head/brake lights, decals, metallic/pearl/chrome finishes) with balanced stats and full customisation.
- **Drift, nitro, boosters (standard/double/mega/jump), stunts, power-ups** (Nitro Canister, Shield,
  Turbo Blast, Shockwave, Magnet), collectible bolts, obstacles, crashes, falls and checkpoint respawns.
- **AI** with racing lines, braking model, overtaking, booster/power-up/nitro tactics, drifting,
  mistakes, recovery; 3 difficulties and 4 personalities (aggressive, technical, speed, defensive).
- **Online multiplayer** — server-authoritative Socket.IO rooms (6-char codes + invite links), lobby,
  ready states, host controls, AI fill, server-simulated bots, client-side prediction with
  reconciliation, interpolated remote cars, reconnect support, synced results and rematch.
- **Time Trial** with ghost car of your best lap; local + server leaderboards; player profile.
- Synthesized WebAudio (engine, drift, nitro, impacts, music) and bloom/shadow/particle FX.
- **Rapier 3D** is used for collision detection (cars, pickups, bolts, obstacles) on both server and
  client, and for client-side rigid-body debris, knocked-over toy blocks and tumbling crashed cars.

## Project layout

```
shared/        Code used by both client and server
  track/       Procedural track builder + Track (frames, curvature, localisation)
  sim/         Vehicle controller (car.ts), race simulation (race.ts), collision providers
  ai/          AI driver
  configs/     Cars, bots, track definitions
  types/ events/ constants/
  tests/       Headless race tests, layout plotter, jump tests
server/src/
  rooms/ networking/ racing/ physics/ ai/ validation/ utils/  leaderboard.ts  index.ts
server/tests/  End-to-end multiplayer test (spawns the server, drives socket clients)
client/src/
  game/        core (engine, controllers, input), scenes, vehicles, tracks, physics, camera, effects, audio
  pages/ components/ store/ services/ styles/
```

## Requirements

- Node.js **20+** (tested on 22), npm 10+
- A WebGL2-capable browser (Chrome, Edge, Firefox, Safari 16+)

## Setup & run (development)

```bash
npm install
npm run dev
```

This starts the game server on **http://localhost:3001** and the Vite dev client on
**http://localhost:5173** (which proxies `/api` and `/socket.io` to the server). Open
http://localhost:5173.

Single-player modes (Play Now, Quick Race, Time Trial) run entirely in the browser; the server is
only needed for multiplayer and the global leaderboard.

## Production build

```bash
npm run build      # builds client/dist and server/dist
npm start          # serves the game + multiplayer on http://localhost:3001
```

Copy `.env.example` to `.env` (or set the variables in your host) to change port/paths.

## Tests

```bash
npm test           # shared sim tests (8 AI cars x 5 tracks x 3 difficulties) + multiplayer e2e
npm run typecheck  # TypeScript across all packages
```

- `shared/tests/run-tests.ts` — every AI car must finish every track, cars must drive upside down
  through inversions with orientation matching the track normal, jumps/landings and boosters fire.
- `server/tests/multiplayer.test.ts` — 8 humans in one room, 9th rejected, mixed human+AI room,
  1 human + 7 AI room, three rooms racing simultaneously and independently, mid-race
  disconnect/reconnect, identical results for all clients, host-only rematch.

Useful dev tools: `npx tsx shared/tests/plot.ts /tmp/plot` (SVG layout + clearance check),
`npx tsx shared/tests/jumptest.ts` (landing window per launch speed), `npx tsx shared/tests/falls.ts <track>`.

Browser debug flags: `?autodrive=1` (AI drives your car), `?debugLaps=1` (1-lap races).

### Manual QA checklist

1. Play Now → race 7 AI to the finish; check results, podium, Race Again.
2. Watch the loop and corkscrews (car is upside down, camera rolls smoothly).
3. Hit the jump with and without the jump booster; drive off the narrow bridge; press **R**.
4. Two browser tabs: create a room in one, join with the code/invite link in the other, ready up,
   start, race, rematch. Close a tab mid-race and reopen the invite link to reconnect.

## Controls

| Key | Action |
| --- | --- |
| W / ↑ | Accelerate |
| S / ↓ | Brake / reverse |
| A D / ← → | Steer |
| Space | Drift (in the air: + steer = barrel roll, + W/S = flip) |
| Shift | Nitro |
| E | Use power-up |
| R | Respawn at last checkpoint |
| Esc | Pause |

Gamepad: RT/A accelerate, LT brake, stick steer, X/RB drift, B/LB nitro, Y power-up, Start pause.

## Deployment

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/appinventiv3517/hotwheels)

- **Render (one click):** the button above reads `render.yaml` (free web service, Node 22,
  `npm ci && npm run build`, `npm start`, health check `/api/health`).
- **Fly.io:** `fly launch --copy-config --now` (uses `Dockerfile` + `fly.toml`).
- **Any Docker host:** `docker build -t turbo-tracks . && docker run -p 3001:3001 turbo-tracks`.

The server is a single Node process that serves the static client and the Socket.IO endpoint, so
any Node host works (Render, Railway, Fly.io, a VPS, Docker):

```bash
npm ci && npm run build
PORT=8080 npm start
```

Notes:
- Each room runs its own 60 Hz simulation; one small instance comfortably handles many rooms.
- WebSockets must be allowed by your proxy (Socket.IO falls back to polling otherwise).
- Use sticky sessions if you run several instances behind a load balancer (room state is in memory).
- The leaderboard is a JSON file in `DATA_DIR`; mount a volume to persist it.
- To host the client separately (e.g. static CDN), build with `VITE_SERVER_URL=https://your-server`
  and set `CLIENT_ORIGIN` on the server.

## Architecture notes

- **Simulation** (`shared/sim`) runs at a fixed 60 Hz. The same code runs in the browser for
  single-player and on the server for multiplayer.
- **Multiplayer**: clients send sequenced inputs (validated + rate-limited server-side); the server
  owns positions, laps, checkpoints, power-ups, collisions, AI and results, and streams 20 Hz
  snapshots. The local car is predicted and reconciled by replaying un-acknowledged inputs; remote
  cars are rendered 100 ms in the past with interpolation.
- **Respawn** returns you to the latest safe point you passed (never in a gap, loop or right before
  a hazard) without losing completed laps or checkpoints.
