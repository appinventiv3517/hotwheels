import { CARS, getCar, PAINT_COLORS, WHEEL_STYLES, SPOILER_STYLES, DECAL_STYLES, FINISH_STYLES } from '@turbo/shared';
import { useProfile } from '../store/profile';
import { PageHeader, Panel, Pills, StatBar, Btn } from '../components/ui';
import { CarPreview } from '../components/CarPreview';
import { net } from '../services/socket';
import { useApp } from '../store/app';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export default function Garage() {
  const p = useProfile();
  const room = useApp((s) => s.room);
  const car = getCar(p.carId);
  const c = p.custom(p.carId);
  const set = (x: Partial<typeof c>) => { p.setCustom(p.carId, x); if (room) setTimeout(() => net.updatePlayer(), 0); };
  const pick = (id: typeof p.carId) => { p.set({ carId: id }); if (room) setTimeout(() => net.updatePlayer(), 0); };
  return (
    <div className="absolute inset-0 bg-gradient-to-b from-black/80 to-black/95 overflow-y-auto p-6 md:p-10">
      <PageHeader title="Car Garage" sub="Select and customise your die-cast racer" back={room ? 'lobby' : 'menu'} />
      <div className="grid xl:grid-cols-[260px_1fr_380px] gap-5">
        <Panel className="p-3 space-y-1.5 max-h-[72vh] overflow-y-auto">
          {CARS.map((x) => (
            <button key={x.id} onClick={() => pick(x.id)} className={`w-full text-left rounded-xl px-3 py-2.5 transition ${x.id === p.carId ? 'bg-turbo-500/20 ring-1 ring-turbo-400' : 'hover:bg-white/5'}`}>
              <div className="flex items-center gap-2">
                <span className="h-4 w-4 rounded-full" style={{ background: p.custom(x.id).paint, boxShadow: `0 0 10px ${p.custom(x.id).paint}` }} />
                <span className="font-display">{x.name}</span>
              </div>
              <div className="text-xs text-slate-400 ml-6">{x.tagline}</div>
            </button>
          ))}
        </Panel>
        <Panel className="p-4 flex flex-col">
          <CarPreview carId={p.carId} custom={c} className="h-[42vh] min-h-[280px] w-full" />
          <div className="font-display text-4xl italic mt-2" style={{ color: c.paint }}>{car.name}</div>
          <div className="text-slate-300">{car.tagline}</div>
          <div className="space-y-2 mt-4">
            <StatBar label="Top speed" value={car.rating.speed} />
            <StatBar label="Accel" value={car.rating.accel} color="#facc15" />
            <StatBar label="Handling" value={car.rating.handling} color="#22d3ee" />
            <StatBar label="Stability" value={car.rating.stability} color="#4ade80" />
            <StatBar label="Boost tank" value={car.rating.boost} color="#e879f9" />
          </div>
        </Panel>
        <Panel className="p-5 space-y-5">
          <div>
            <div className="text-xs uppercase tracking-widest text-slate-400 mb-1.5 font-bold">Paint</div>
            <div className="grid grid-cols-8 gap-2">
              {PAINT_COLORS.map((col) => <button key={col} onClick={() => set({ paint: col })} className={`h-8 rounded-lg border-2 ${c.paint === col ? 'border-white scale-110' : 'border-transparent'}`} style={{ background: col }} />)}
            </div>
          </div>
          <div>
            <div className="text-xs uppercase tracking-widest text-slate-400 mb-1.5 font-bold">Accent</div>
            <div className="grid grid-cols-8 gap-2">
              {PAINT_COLORS.map((col) => <button key={col} onClick={() => set({ accent: col })} className={`h-6 rounded-md border-2 ${c.accent === col ? 'border-white scale-110' : 'border-transparent'}`} style={{ background: col }} />)}
            </div>
          </div>
          <Pills label="Finish" value={c.finish} onChange={(v) => set({ finish: v })} options={FINISH_STYLES.map((v) => ({ v, label: cap(v) }))} />
          <Pills label="Wheels" value={c.wheels} onChange={(v) => set({ wheels: v })} options={WHEEL_STYLES.map((v) => ({ v, label: v === 'spoke5' ? '5-Spoke' : cap(v) }))} />
          <Pills label="Spoiler" value={c.spoiler} onChange={(v) => set({ spoiler: v })} options={SPOILER_STYLES.map((v) => ({ v, label: v === 'gt' ? 'GT Wing' : cap(v) }))} />
          <Pills label="Decals" value={c.decal} onChange={(v) => set({ decal: v })} options={DECAL_STYLES.map((v) => ({ v, label: cap(v) }))} />
          <div>
            <div className="text-xs uppercase tracking-widest text-slate-400 mb-1.5 font-bold">Race number</div>
            <input type="range" min={0} max={99} value={c.number} onChange={(e) => set({ number: Number(e.target.value) })} className="w-full" />
            <div className="font-display text-2xl">#{c.number}</div>
          </div>
          <Btn onClick={() => p.setCustom(p.carId, car.defaults)}>Reset to factory</Btn>
        </Panel>
      </div>
    </div>
  );
}
