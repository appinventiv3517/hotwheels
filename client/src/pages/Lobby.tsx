import { TRACK_LIST, getCar, type Difficulty, PERSONALITY_LABEL, type Personality } from '@turbo/shared';
import { useApp } from '../store/app';
import { PageHeader, Panel, Pills, Btn, BotBadge } from '../components/ui';
import { net, inviteUrl } from '../services/socket';
import { TrackThumb } from './Tracks';
import { AudioEngine } from '../game/audio/AudioEngine';

export default function Lobby() {
  const app = useApp();
  const room = app.room;
  if (!room) return <div className="absolute inset-0 grid place-items-center bg-black/70"><div className="font-display text-2xl animate-pulse">Connecting to room…</div></div>;
  const me = room.players.find((p) => p.id === room.youId);
  const host = room.hostId === room.youId;
  const s = room.settings;
  const copy = (t: string) => { void navigator.clipboard?.writeText(t); app.notify('Copied to clipboard'); };
  const start = async () => { AudioEngine.get().unlock(); const r = await net.start(); if (!r.ok) app.notify(r.error ?? 'Cannot start', 'error'); };
  const leave = () => { net.leave(); app.setRoom(null); app.go('multiplayer'); };
  const allReady = room.players.every((p) => p.ready || !p.connected);
  const slots = s.maxRacers;
  return (
    <div className="absolute inset-0 bg-black/70 overflow-y-auto p-6 md:p-10">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeader title="Race Lobby" sub={room.phase === 'lobby' ? 'Waiting for racers' : room.phase === 'results' ? 'Race finished' : 'Race in progress'} back="multiplayer" />
        <Panel className="px-5 py-3 flex items-center gap-4">
          <div>
            <div className="text-[10px] uppercase tracking-widest text-slate-400 font-bold">Room code</div>
            <div className="font-display text-4xl tracking-[0.25em] text-turbo-300">{room.code}</div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Btn className="!py-1.5 text-xs" onClick={() => copy(room.code)}>Copy code</Btn>
            <Btn className="!py-1.5 text-xs" onClick={() => copy(inviteUrl(room.code))}>Copy invite link</Btn>
          </div>
        </Panel>
      </div>
      <div className="grid xl:grid-cols-[1fr_400px] gap-5">
        <Panel className="p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="font-display text-xl">Grid ({room.players.length + room.bots.length}/{slots})</div>
            <div className="text-sm text-slate-400">{room.players.length} human • {room.bots.length} AI</div>
          </div>
          <div className="grid sm:grid-cols-2 gap-2">
            {room.players.map((p) => (
              <div key={p.id} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 ${p.id === room.youId ? 'bg-turbo-500/15 ring-1 ring-turbo-400/60' : 'bg-white/5'}`}>
                <span className="h-9 w-2 rounded-full" style={{ background: p.custom.paint }} />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold truncate">{p.name} {p.isHost && <span className="text-volt text-xs">★ HOST</span>} {!p.connected && <span className="text-red-400 text-xs">offline</span>}</div>
                  <div className="text-xs text-slate-400">{getCar(p.carId).name}</div>
                </div>
                <span className={`text-xs font-black rounded px-2 py-1 ${p.ready ? 'bg-emerald-500 text-emerald-950' : 'bg-white/10 text-slate-300'}`}>{p.ready ? 'READY' : 'NOT READY'}</span>
                {host && p.id !== room.youId && <button onClick={() => net.kick(p.id)} className="text-slate-500 hover:text-red-400 text-sm" title="Remove">✕</button>}
              </div>
            ))}
            {room.bots.map((b) => (
              <div key={b.id} className="flex items-center gap-3 rounded-xl px-3 py-2.5 bg-sky-500/5 border border-sky-400/10">
                <span className="h-9 w-2 rounded-full" style={{ background: b.custom.paint }} />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold truncate">{b.name}<BotBadge /></div>
                  <div className="text-xs text-slate-400">{getCar(b.carId).name} • {PERSONALITY_LABEL[b.personality as Personality]} • {b.difficulty}</div>
                </div>
              </div>
            ))}
            {Array.from({ length: Math.max(0, slots - room.players.length - room.bots.length) }, (_, i) => (
              <div key={i} className="rounded-xl px-3 py-4 border border-dashed border-white/10 text-slate-500 text-sm text-center">Open slot</div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2 mt-5">
            {!host && <Btn variant={me?.ready ? 'dark' : 'turbo'} onClick={() => net.ready(!me?.ready)}>{me?.ready ? 'Cancel ready' : "I'm ready"}</Btn>}
            <Btn onClick={() => app.go('garage')}>Change car</Btn>
            <Btn onClick={leave}>Leave room</Btn>
          </div>
        </Panel>
        <Panel className="p-5 space-y-4">
          <div className="font-display text-xl">Race settings {!host && <span className="text-xs text-slate-400 font-body">(host controls)</span>}</div>
          <TrackThumb id={s.trackId} className="h-32 rounded-xl" />
          <fieldset disabled={!host} className={`space-y-4 ${host ? '' : 'opacity-70 pointer-events-none'}`}>
            <Pills label="Track" value={s.trackId} onChange={(v) => net.settings({ trackId: v })} options={TRACK_LIST.map((t) => ({ v: t.id, label: t.name }))} />
            <Pills label="Laps" value={s.laps} onChange={(v) => net.settings({ laps: v })} options={[{ v: 3, label: '3' }, { v: 5, label: '5' }]} />
            <Pills label="Fill empty slots with AI" value={s.aiFill ? 1 : 0} onChange={(v) => net.settings({ aiFill: !!v })} options={[{ v: 1, label: 'On' }, { v: 0, label: 'Off' }]} />
            {s.aiFill && <Pills label="Grid size" value={s.maxRacers} onChange={(v) => net.settings({ maxRacers: v })} options={[2, 3, 4, 5, 6, 7, 8].filter((n) => n >= room.players.length).map((n) => ({ v: n, label: String(n) }))} />}
            <Pills<Difficulty> label="AI difficulty" value={s.difficulty} onChange={(v) => net.settings({ difficulty: v })} options={[{ v: 'easy', label: 'Easy' }, { v: 'medium', label: 'Medium' }, { v: 'hard', label: 'Hard' }]} />
          </fieldset>
          {host && <Btn variant="turbo" className="w-full text-xl py-3.5" onClick={start} disabled={!allReady}>{allReady ? 'Start race ▶' : 'Waiting for ready…'}</Btn>}
        </Panel>
      </div>
    </div>
  );
}
