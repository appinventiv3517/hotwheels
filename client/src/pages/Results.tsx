import { useMemo } from 'react';
import { getCar, getTrackDef } from '@turbo/shared';
import { useApp } from '../store/app';
import { Btn, BotBadge, fmtTime, Panel } from '../components/ui';
import { CarPreview } from '../components/CarPreview';
import { net } from '../services/socket';

export default function Results() {
  const app = useApp();
  const res = app.results;
  const podium = useMemo(() => res?.results.entries.slice(0, 3).map((e, i) => ({ carId: e.carId, custom: e.custom, place: i + 1 })) ?? [], [res]);
  if (!res) return null;
  const r = res.results;
  const me = r.entries.find((e) => e.id === res.myId);
  const host = app.room && app.room.hostId === app.room.youId;
  const tt = r.mode === 'timetrial';
  const again = async () => {
    if (res.net) { const x = await net.rematch(); if (!x.ok) app.notify(x.error ?? 'Rematch failed', 'error'); }
    else if (app.session?.kind === 'local') app.startLocal(app.session.config);
  };
  return (
    <div className="absolute inset-0 bg-gradient-to-b from-black/30 via-black/70 to-black/95 overflow-y-auto p-6 md:p-10">
      <div className="text-center">
        <div className="text-turbo-300 tracking-[0.4em] font-bold text-sm uppercase">{getTrackDef(r.trackId).name} • {r.laps} laps</div>
        <h1 className="font-display italic text-6xl md:text-7xl text-outline anim-pop">
          {tt ? <span className="shimmer-text">TIME TRIAL</span> : me?.rank === 1 ? <span className="shimmer-text">VICTORY!</span> : <span>FINISHED P{me?.rank}</span>}
        </h1>
        {(res.newBestLap || res.newBestRace) && <div className="inline-block mt-2 rounded-full bg-volt text-black font-black px-4 py-1 anim-glow">NEW PERSONAL BEST{res.newBestLap ? ' LAP' : ''}!</div>}
      </div>
      <div className="grid lg:grid-cols-[420px_1fr] gap-5 mt-6 max-w-7xl mx-auto">
        <Panel className="p-4">
          <CarPreview cars={podium} spin={false} className="h-[300px] w-full" />
          <div className="text-center mt-2">
            <div className="text-xs uppercase tracking-widest text-slate-400 font-bold">Winner</div>
            <div className="font-display text-3xl">{r.entries[0].name}{r.entries[0].isBot && <BotBadge />}</div>
            <div className="text-slate-300">{getCar(r.entries[0].carId).name} • {fmtTime(r.entries[0].finishTime)}</div>
          </div>
        </Panel>
        <Panel className="p-5 overflow-x-auto">
          <table className="w-full text-sm min-w-[620px]">
            <thead className="text-[11px] uppercase tracking-widest text-slate-400"><tr>
              <th className="text-left py-2">Pos</th><th className="text-left">Driver</th><th className="text-right">Time</th><th className="text-right">Best lap</th><th className="text-right">Stunt</th><th className="text-right">Drift</th><th className="text-right">Boost</th><th className="text-right">Pts</th>
            </tr></thead>
            <tbody>
              {r.entries.map((e) => (
                <tr key={e.id} className={`border-t border-white/5 ${e.id === res.myId ? 'bg-turbo-500/15' : ''}`}>
                  <td className={`py-2.5 font-display text-xl ${e.rank <= 3 ? ['text-volt', 'text-slate-200', 'text-amber-600'][e.rank - 1] : ''}`}>{e.rank}</td>
                  <td><div className="flex items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ background: e.custom.paint }} /><span className="font-semibold">{e.name}</span>{e.isBot && <BotBadge />}</div><div className="text-[11px] text-slate-500 ml-5">{getCar(e.carId).name}</div></td>
                  <td className="text-right font-mono">{e.estimated ? '~' : ''}{fmtTime(e.finishTime)}</td>
                  <td className="text-right font-mono">{fmtTime(e.bestLap)}</td>
                  <td className="text-right">{e.stuntScore}</td>
                  <td className="text-right">{e.driftScore}</td>
                  <td className="text-right">{e.boostTime}s</td>
                  <td className="text-right font-display text-turbo-300">{e.points}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {me && (
            <div className="grid grid-cols-3 gap-3 mt-5">
              {[['Stunt points', me.stuntScore], ['Drift points', me.driftScore], ['Lap times', me.lapTimes.map((t) => t.toFixed(2)).join(' / ')]].map(([k, v]) => (
                <div key={k as string} className="rounded-xl bg-white/5 p-3"><div className="text-[10px] uppercase tracking-widest text-slate-400 font-bold">{k}</div><div className="font-display text-lg">{v}</div></div>
              ))}
            </div>
          )}
          <p className="text-xs text-slate-500 mt-3">Positions are decided by finishing order. Stunt and drift points are a separate bonus summary.</p>
        </Panel>
      </div>
      <div className="flex flex-wrap justify-center gap-3 mt-6">
        {(!res.net || host) && <Btn variant="turbo" className="text-xl px-8" onClick={again}>{res.net ? 'Rematch' : 'Race again'}</Btn>}
        {res.net && !host && <div className="glass-light rounded-xl px-5 py-3 text-slate-300">Waiting for the host to start a rematch…</div>}
        {!res.net && <Btn onClick={() => app.go(r.mode === 'timetrial' ? 'timetrial' : 'quick')}>Change track</Btn>}
        {res.net && host && <Btn onClick={() => { net.lobby(); app.go('lobby'); }}>Change track</Btn>}
        {res.net && <Btn onClick={() => app.go('lobby')}>Return to lobby</Btn>}
        <Btn onClick={() => { if (res.net) { net.leave(); app.setRoom(null); } app.go('menu'); }}>Main menu</Btn>
      </div>
    </div>
  );
}
