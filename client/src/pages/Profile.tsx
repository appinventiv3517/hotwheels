import { getCar, getTrackDef } from '@turbo/shared';
import { useProfile, AVATARS } from '../store/profile';
import { PageHeader, Panel, fmtTime } from '../components/ui';
import { CarPreview } from '../components/CarPreview';

export default function Profile() {
  const p = useProfile();
  return (
    <div className="absolute inset-0 bg-black/75 overflow-y-auto p-6 md:p-10">
      <PageHeader title="Player Profile" sub="Your racing career" />
      <div className="grid lg:grid-cols-[380px_1fr] gap-5 max-w-6xl">
        <Panel className="p-6 space-y-4">
          <div className="text-xs uppercase tracking-widest text-slate-400 font-bold">Driver name</div>
          <input value={p.name} maxLength={16} onChange={(e) => p.set({ name: e.target.value.replace(/[^\p{L}\p{N} _\-.!?]/gu, '') })} className="w-full rounded-xl bg-black/40 border border-white/10 px-4 py-3 font-display text-xl outline-none focus:border-turbo-400" />
          <div className="text-xs uppercase tracking-widest text-slate-400 font-bold">Avatar</div>
          <div className="grid grid-cols-6 gap-2">
            {AVATARS.map((a) => <button key={a} onClick={() => p.set({ avatar: a })} className={`text-3xl rounded-xl py-2 ${p.avatar === a ? 'bg-turbo-500/30 ring-2 ring-turbo-400' : 'bg-white/5 hover:bg-white/10'}`}>{a}</button>)}
          </div>
          <CarPreview carId={p.carId} custom={p.custom()} className="h-48 w-full" />
          <div className="text-center font-display">{getCar(p.carId).name}</div>
        </Panel>
        <div className="space-y-5">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {[['Races', p.races], ['Wins', p.wins], ['Podiums', p.podiums], ['Stunt pts', p.stuntTotal]].map(([k, v]) => (
              <Panel key={k as string} className="p-4 text-center"><div className="text-xs uppercase tracking-widest text-slate-400 font-bold">{k}</div><div className="font-display text-3xl text-turbo-300">{v}</div></Panel>
            ))}
          </div>
          <Panel className="p-5">
            <div className="font-display text-lg mb-3">Personal records</div>
            <table className="w-full text-sm">
              <thead className="text-slate-400 text-xs uppercase"><tr><th className="text-left py-1">Track</th><th className="text-right">Best lap</th><th className="text-right">Best 3 laps</th><th className="text-right">Best 5 laps</th></tr></thead>
              <tbody>
                {Object.keys({ ...p.records.bestLap }).length === 0 && <tr><td colSpan={4} className="py-4 text-slate-500">No records yet — go race!</td></tr>}
                {Object.keys(p.records.bestLap).map((t) => (
                  <tr key={t} className="border-t border-white/5"><td className="py-2 font-semibold">{getTrackDef(t).name}</td><td className="text-right font-mono">{fmtTime(p.records.bestLap[t])}</td><td className="text-right font-mono">{fmtTime(p.records.bestRace[`${t}:3`])}</td><td className="text-right font-mono">{fmtTime(p.records.bestRace[`${t}:5`])}</td></tr>
                ))}
              </tbody>
            </table>
          </Panel>
          <Panel className="p-5">
            <div className="font-display text-lg mb-3">Recent races</div>
            <div className="space-y-1.5 max-h-72 overflow-y-auto">
              {p.history.length === 0 && <div className="text-slate-500 text-sm">Nothing here yet.</div>}
              {p.history.map((h, i) => (
                <div key={i} className="flex items-center gap-3 rounded-lg bg-white/5 px-3 py-2 text-sm">
                  <span className={`font-display text-lg w-12 ${h.rank === 1 ? 'text-volt' : ''}`}>{h.mode === 'timetrial' ? 'TT' : `P${h.rank}`}</span>
                  <span className="flex-1">{getTrackDef(h.trackId).name}{h.mode !== 'timetrial' && <span className="text-slate-500"> / {h.of} racers</span>}</span>
                  <span className="font-mono">{fmtTime(h.time)}</span>
                  <span className="text-slate-500 text-xs">{new Date(h.date).toLocaleDateString()}</span>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
