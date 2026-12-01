import { getCar, getTrackDef } from '@turbo/shared';
import { useApp, type Screen } from '../store/app';
import { useProfile } from '../store/profile';
import { Logo, fmtTime, Btn } from '../components/ui';
import { AudioEngine } from '../game/audio/AudioEngine';

const ITEMS: { label: string; sub: string; screen: Screen | 'play'; accent?: boolean }[] = [
  { label: 'Play Now', sub: 'Instant race vs 7 AI', screen: 'play', accent: true },
  { label: 'Quick Race', sub: 'Pick track, laps, rivals', screen: 'quick' },
  { label: 'Play With Friends', sub: 'Private online rooms', screen: 'multiplayer' },
  { label: 'Time Trial', sub: 'Beat your ghost', screen: 'timetrial' },
  { label: 'Track Selection', sub: 'Five stunt venues', screen: 'tracks' },
  { label: 'Car Garage', sub: 'Paint, wheels, spoilers', screen: 'garage' },
  { label: 'Leaderboard', sub: 'Fastest laps', screen: 'leaderboard' },
  { label: 'Player Profile', sub: 'Stats & history', screen: 'profile' },
  { label: 'Settings', sub: 'Audio, camera, graphics', screen: 'settings' },
];

export default function MainMenu() {
  const { go, startLocal, quick } = useApp();
  const p = useProfile();
  const car = getCar(p.carId);
  const bestLap = Object.values(p.records.bestLap).sort((a, b) => a - b)[0];
  const bestRace = Object.values(p.records.bestRace).sort((a, b) => a - b)[0];
  const act = (s: Screen | 'play') => {
    AudioEngine.get().unlock();
    if (s === 'play') startLocal({ ...quick, mode: 'race', opponents: 7 });
    else go(s);
  };
  return (
    <div className="absolute inset-0 flex flex-col md:flex-row">
      <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/40 to-transparent pointer-events-none" />
      <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-black/70 to-transparent pointer-events-none" />
      <div className="relative z-10 flex flex-col justify-center px-8 md:px-14 py-8 md:w-[540px] overflow-y-auto">
        <Logo />
        <div className="mt-2 mb-7 flex items-center gap-3">
          <div className="track-stripe h-2 w-24 rounded-full" />
          <span className="text-slate-300 tracking-[0.35em] text-xs font-bold uppercase">Miniature Stunt Racing</span>
        </div>
        <nav className="flex flex-col gap-1.5">
          {ITEMS.map((it, i) => (
            <button
              key={it.label}
              onMouseEnter={() => AudioEngine.get().play('hover')}
              onClick={() => { AudioEngine.get().unlock(); AudioEngine.get().play('click'); act(it.screen); }}
              className={`menu-item anim-slide group text-left rounded-xl px-5 py-2.5 flex items-center justify-between ${it.accent ? 'btn-turbo !text-[#1a0d00] py-3.5 mb-2' : 'hover:bg-white/10'}`}
              style={{ animationDelay: `${i * 40}ms` }}
            >
              <span className={`font-display italic uppercase ${it.accent ? 'text-2xl' : 'text-xl text-white group-hover:text-turbo-300'}`}>{it.label}</span>
              <span className={`text-xs uppercase tracking-wider font-bold ${it.accent ? 'text-black/60' : 'text-slate-500 group-hover:text-slate-300'}`}>{it.sub}</span>
            </button>
          ))}
        </nav>
      </div>
      <div className="relative z-10 mt-auto md:ml-auto p-6 md:p-10 flex flex-col items-end gap-3">
        <div className="glass rounded-2xl p-5 w-[320px] anim-pop">
          <div className="flex items-center gap-3">
            <div className="h-14 w-14 rounded-xl bg-gradient-to-br from-turbo-400 to-turbo-600 grid place-items-center text-3xl shadow-lg">{p.avatar}</div>
            <div className="min-w-0">
              <div className="font-display text-xl truncate">{p.name}</div>
              <div className="text-xs text-turbo-300 uppercase tracking-wider font-bold">Driving: {car.name}</div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 mt-4 text-center">
            {[['Races', p.races], ['Wins', p.wins], ['Best Lap', bestLap ? fmtTime(bestLap) : '—'], ['Best Race', bestRace ? fmtTime(bestRace) : '—']].map(([k, v]) => (
              <div key={k as string} className="rounded-lg bg-white/5 py-2">
                <div className="text-[10px] uppercase tracking-widest text-slate-400 font-bold">{k}</div>
                <div className="font-display text-lg">{v}</div>
              </div>
            ))}
          </div>
          <Btn className="w-full mt-3 text-sm" onClick={() => go('garage')}>Open Garage</Btn>
        </div>
        <div className="text-[11px] text-slate-400 uppercase tracking-widest">Now showing: {getTrackDef('garage-gp').name}</div>
      </div>
    </div>
  );
}
