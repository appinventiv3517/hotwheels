import { useEffect } from 'react';
import { useSettings, type Quality } from '../store/settings';
import { useProfile } from '../store/profile';
import { PageHeader, Panel, Pills, Btn } from '../components/ui';
import { AudioEngine } from '../game/audio/AudioEngine';
import { GameEngine } from '../game/core/Engine';
import type { CameraMode } from '@turbo/shared';

function Slider({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="block">
      <div className="flex justify-between text-xs uppercase tracking-widest text-slate-400 font-bold mb-1"><span>{label}</span><span>{Math.round(value * 100)}%</span></div>
      <input type="range" min={0} max={1} step={0.05} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full" />
    </label>
  );
}

export default function Settings() {
  const s = useSettings();
  useEffect(() => { AudioEngine.get().setVolumes({ master: s.master, sfx: s.sfx, music: s.music, engine: s.engine }); }, [s.master, s.sfx, s.music, s.engine]);
  return (
    <div className="absolute inset-0 bg-black/70 overflow-y-auto p-6 md:p-10">
      <PageHeader title="Settings" sub="Tune your experience" />
      <div className="grid lg:grid-cols-3 gap-5 max-w-6xl">
        <Panel className="p-6 space-y-4">
          <div className="font-display text-lg">Audio</div>
          <Slider label="Master" value={s.master} onChange={(v) => s.set({ master: v })} />
          <Slider label="Effects" value={s.sfx} onChange={(v) => s.set({ sfx: v })} />
          <Slider label="Engine" value={s.engine} onChange={(v) => s.set({ engine: v })} />
          <Slider label="Music" value={s.music} onChange={(v) => s.set({ music: v })} />
          <Btn onClick={() => { AudioEngine.get().unlock(); AudioEngine.get().play('boost'); }}>Test sound</Btn>
        </Panel>
        <Panel className="p-6 space-y-5">
          <div className="font-display text-lg">Camera</div>
          <Pills<CameraMode> label="Chase distance" value={s.camera} onChange={(v) => s.set({ camera: v })} options={[{ v: 'close', label: 'Close' }, { v: 'standard', label: 'Standard' }, { v: 'wide', label: 'Wide' }]} />
          <Pills label="Camera shake" value={s.shake ? 1 : 0} onChange={(v) => s.set({ shake: !!v })} options={[{ v: 1, label: 'On' }, { v: 0, label: 'Off' }]} />
          <Pills label="Speed lines" value={s.speedLines ? 1 : 0} onChange={(v) => s.set({ speedLines: !!v })} options={[{ v: 1, label: 'On' }, { v: 0, label: 'Off' }]} />
          <Pills label="Mini-map" value={s.minimap ? 1 : 0} onChange={(v) => s.set({ minimap: !!v })} options={[{ v: 1, label: 'On' }, { v: 0, label: 'Off' }]} />
        </Panel>
        <Panel className="p-6 space-y-5">
          <div className="font-display text-lg">Graphics</div>
          <Pills<Quality> label="Quality" value={s.quality} onChange={(v) => { s.set({ quality: v }); GameEngine.get().setQuality(v); }} options={[{ v: 'low', label: 'Low' }, { v: 'medium', label: 'Medium' }, { v: 'high', label: 'High' }]} />
          <p className="text-sm text-slate-400">Low disables shadows and bloom for older hardware.</p>
          <Pills label="FPS counter" value={s.showFps ? 1 : 0} onChange={(v) => s.set({ showFps: !!v })} options={[{ v: 1, label: 'On' }, { v: 0, label: 'Off' }]} />
          <Btn onClick={() => useProfile.getState().set({ seenControls: false })}>Show controls guide again</Btn>
        </Panel>
      </div>
    </div>
  );
}
