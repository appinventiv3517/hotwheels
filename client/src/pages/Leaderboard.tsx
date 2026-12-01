import { useEffect, useState } from 'react';
import { TRACK_LIST, getCar, type TrackId } from '@turbo/shared';
import { PageHeader, Panel, Pills, fmtTime } from '../components/ui';
import { useProfile } from '../store/profile';

interface Entry { name: string; carId: string; time: number; date: number; verified: boolean }

export default function Leaderboard() {
  const [track, setTrack] = useState<TrackId>('garage-gp');
  const [data, setData] = useState<{ bestLaps: Entry[]; bestRaces: Record<string, Entry[]> } | null>(null);
  const [err, setErr] = useState(false);
  const p = useProfile();
  useEffect(() => {
    setData(null); setErr(false);
    fetch(`/api/leaderboard/${track}`).then((r) => r.json()).then(setData).catch(() => setErr(true));
  }, [track]);
  const Table = ({ rows, title }: { rows: Entry[]; title: string }) => (
    <Panel className="p-5">
      <div className="font-display text-lg mb-3">{title}</div>
      {rows.length === 0 && <div className="text-slate-500 text-sm">No times recorded yet.</div>}
      {rows.map((r, i) => (
        <div key={i} className={`flex items-center gap-3 py-2 border-t border-white/5 ${r.name === p.name ? 'text-turbo-300' : ''}`}>
          <span className={`font-display w-8 text-lg ${i < 3 ? ['text-volt', 'text-slate-200', 'text-amber-600'][i] : 'text-slate-500'}`}>{i + 1}</span>
          <span className="flex-1 font-semibold">{r.name}{r.verified && <span title="Server-verified multiplayer time" className="ml-2 text-[10px] bg-emerald-500/20 text-emerald-300 rounded px-1.5">ONLINE</span>}</span>
          <span className="text-xs text-slate-400 hidden sm:block">{getCar(r.carId).name}</span>
          <span className="font-mono w-24 text-right">{fmtTime(r.time)}</span>
        </div>
      ))}
    </Panel>
  );
  return (
    <div className="absolute inset-0 bg-black/70 overflow-y-auto p-6 md:p-10">
      <PageHeader title="Leaderboard" sub="Fastest drivers on each track" />
      <div className="max-w-5xl space-y-5">
        <Pills value={track} onChange={setTrack} options={TRACK_LIST.map((t) => ({ v: t.id, label: t.name }))} />
        <Panel className="p-5 flex flex-wrap gap-6">
          <div><div className="text-xs uppercase tracking-widest text-slate-400 font-bold">Your best lap</div><div className="font-display text-2xl text-turbo-300">{fmtTime(p.records.bestLap[track])}</div></div>
          <div><div className="text-xs uppercase tracking-widest text-slate-400 font-bold">Your best 3-lap race</div><div className="font-display text-2xl">{fmtTime(p.records.bestRace[`${track}:3`])}</div></div>
          <div><div className="text-xs uppercase tracking-widest text-slate-400 font-bold">Your best 5-lap race</div><div className="font-display text-2xl">{fmtTime(p.records.bestRace[`${track}:5`])}</div></div>
        </Panel>
        {err && <Panel className="p-5 text-slate-400">Global leaderboard unavailable (server offline). Personal records are shown above.</Panel>}
        {data && (
          <div className="grid md:grid-cols-2 gap-5">
            <Table rows={data.bestLaps} title="Best laps" />
            <Table rows={data.bestRaces['3'] ?? []} title="Best 3-lap races" />
          </div>
        )}
      </div>
    </div>
  );
}
