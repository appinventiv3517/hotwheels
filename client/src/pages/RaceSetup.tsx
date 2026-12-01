import { TRACK_LIST, getCar, type Difficulty } from '@turbo/shared';
import { useApp } from '../store/app';
import { useProfile } from '../store/profile';
import { PageHeader, Panel, Pills, Btn, fmtTime } from '../components/ui';
import { AudioEngine } from '../game/audio/AudioEngine';
import { TrackThumb } from './Tracks';

export default function RaceSetup({ mode }: { mode: 'race' | 'timetrial' }) {
  const app = useApp();
  const cfg = mode === 'race' ? app.quick : app.trial;
  const set = mode === 'race' ? app.setQuick : app.setTrial;
  const p = useProfile();
  const car = getCar(p.carId);
  return (
    <div className="absolute inset-0 bg-black/55 overflow-y-auto p-6 md:p-10">
      <PageHeader title={mode === 'race' ? 'Quick Race' : 'Time Trial'} sub={mode === 'race' ? 'Race against computer opponents' : 'Solo laps • ghost of your best lap'} />
      <div className="grid lg:grid-cols-[1fr_380px] gap-5 max-w-6xl">
        <Panel className="p-6 space-y-6">
          <div>
            <div className="text-xs uppercase tracking-widest text-slate-400 mb-2 font-bold">Track</div>
            <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
              {TRACK_LIST.map((t) => (
                <button key={t.id} onClick={() => set({ trackId: t.id })} className={`rounded-xl overflow-hidden text-left border-2 transition ${cfg.trackId === t.id ? 'border-turbo-400 shadow-[0_0_24px_rgba(255,154,31,.35)]' : 'border-transparent hover:border-white/20'}`}>
                  <TrackThumb id={t.id} />
                  <div className="p-2 bg-black/50">
                    <div className="font-display text-sm">{t.name}</div>
                    <div className="text-[11px] text-slate-400">Best lap {fmtTime(p.records.bestLap[t.id])}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
          <Pills label="Laps" value={cfg.laps} onChange={(v) => set({ laps: v })} options={[{ v: 3, label: '3 Laps' }, { v: 5, label: '5 Laps' }]} />
          {mode === 'race' && (
            <>
              <Pills label="Total racers" value={cfg.opponents + 1} onChange={(v) => set({ opponents: v - 1 })} options={[2, 3, 4, 5, 6, 7, 8].map((n) => ({ v: n, label: String(n) }))} />
              <Pills<Difficulty> label="AI difficulty" value={cfg.difficulty} onChange={(v) => set({ difficulty: v })} options={[{ v: 'easy', label: 'Easy' }, { v: 'medium', label: 'Medium' }, { v: 'hard', label: 'Hard' }]} />
            </>
          )}
        </Panel>
        <Panel className="p-6 flex flex-col gap-4">
          <div className="text-xs uppercase tracking-widest text-slate-400 font-bold">Your car</div>
          <div className="font-display text-2xl" style={{ color: p.custom().paint }}>{car.name}</div>
          <p className="text-slate-300 text-sm">{car.tagline}</p>
          <Btn onClick={() => app.go('garage')}>Change car</Btn>
          <div className="flex-1" />
          <Btn variant="turbo" className="text-2xl py-4" onClick={() => { AudioEngine.get().unlock(); app.startLocal({ ...cfg, mode }); }}>
            Start {mode === 'race' ? 'Race' : 'Trial'} ▶
          </Btn>
        </Panel>
      </div>
    </div>
  );
}
