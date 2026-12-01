import { useMemo } from 'react';
import { TRACK_LIST, getTrack, getTrackDef, type TrackId } from '@turbo/shared';
import { useApp } from '../store/app';
import { PageHeader, Panel, Btn } from '../components/ui';
import { useProfile } from '../store/profile';

const THEME_BG: Record<string, string> = {
  garage: 'from-zinc-700 to-zinc-900', bedroom: 'from-indigo-500 to-purple-800', neon: 'from-fuchsia-700 to-slate-950', desert: 'from-amber-500 to-orange-800', sky: 'from-sky-400 to-blue-700',
};

/** Top-down SVG outline of a track, coloured by height. */
export function TrackThumb({ id, className = 'h-28' }: { id: TrackId; className?: string }) {
  const def = getTrackDef(id);
  const { path, w, h } = useMemo(() => {
    const t = getTrack(def);
    const b = t.bounds;
    const pad = 30;
    const sx = 1;
    let d = '';
    for (let i = 0; i <= t.n; i += 6) { const p = t.p(i % t.n); d += `${i ? 'L' : 'M'}${(p.x - b.minX + pad) * sx},${(p.z - b.minZ + pad) * sx}`; }
    return { path: d, w: b.maxX - b.minX + pad * 2, h: b.maxZ - b.minZ + pad * 2 };
  }, [def]);
  return (
    <div className={`bg-gradient-to-br ${THEME_BG[def.theme]} ${className} grid place-items-center`}>
      <svg viewBox={`0 0 ${w} ${h}`} className="h-[85%] w-[90%]" preserveAspectRatio="xMidYMid meet">
        <path d={path} fill="none" stroke="rgba(0,0,0,.45)" strokeWidth={30} strokeLinejoin="round" />
        <path d={path} fill="none" stroke="#ff7a00" strokeWidth={16} strokeLinejoin="round" />
        <path d={path} fill="none" stroke="#ffd29a" strokeWidth={3} strokeDasharray="20 20" />
      </svg>
    </div>
  );
}

export default function Tracks() {
  const app = useApp();
  const rec = useProfile((s) => s.records);
  return (
    <div className="absolute inset-0 bg-black/60 overflow-y-auto p-6 md:p-10">
      <PageHeader title="Track Selection" sub="Choose your stunt venue" />
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-5 max-w-7xl">
        {TRACK_LIST.map((t) => {
          const tr = getTrack(t);
          const feats = [...new Set(tr.sections.map((s) => s.kind))].filter((k) => !['straight', 'close', 'curve'].includes(k));
          const sel = app.quick.trackId === t.id;
          return (
            <Panel key={t.id} className={`overflow-hidden ${sel ? 'ring-2 ring-turbo-400' : ''}`}>
              <TrackThumb id={t.id} className="h-44" />
              <div className="p-5">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-2xl italic">{t.name}</h3>
                  <span className="text-volt">{'★'.repeat(t.difficulty)}<span className="text-white/20">{'★'.repeat(3 - t.difficulty)}</span></span>
                </div>
                <p className="text-slate-300 text-sm mt-1">{t.tagline}</p>
                <div className="flex flex-wrap gap-1.5 mt-3">
                  {feats.map((f) => <span key={f} className="text-[11px] uppercase font-bold tracking-wider bg-turbo-500/15 text-turbo-300 rounded px-2 py-0.5">{f}</span>)}
                </div>
                <div className="flex items-center justify-between mt-4 text-sm text-slate-400">
                  <span>{(tr.length / 100).toFixed(1)} m of track • {tr.checkpoints.length} checkpoints</span>
                  <span>{rec.bestLap[t.id] ? `Best ${rec.bestLap[t.id].toFixed(2)}s` : ''}</span>
                </div>
                <div className="flex gap-2 mt-4">
                  <Btn variant="turbo" className="flex-1" onClick={() => { app.setQuick({ trackId: t.id }); app.setTrial({ trackId: t.id }); app.go('quick'); }}>Race here</Btn>
                  <Btn onClick={() => { app.setTrial({ trackId: t.id }); app.go('timetrial'); }}>Time trial</Btn>
                </div>
              </div>
            </Panel>
          );
        })}
      </div>
    </div>
  );
}
