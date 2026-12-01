import { useHud } from '../store/hud';
import { useSettings } from '../store/settings';
import { MiniMap } from './MiniMap';
import { SpeedLines } from './SpeedLines';
import { fmtTime, BotBadge } from './ui';
import { GameEngine } from '../game/core/Engine';
import type { PowerupType } from '@turbo/shared';

const PU_ICON: Record<PowerupType, { icon: string; color: string; name: string }> = {
  nitro: { icon: '🧪', color: '#22d3ee', name: 'Nitro' },
  shield: { icon: '🛡️', color: '#38bdf8', name: 'Shield' },
  turbo: { icon: '🚀', color: '#ff6a00', name: 'Turbo' },
  shockwave: { icon: '💥', color: '#a78bfa', name: 'Shockwave' },
  magnet: { icon: '🧲', color: '#f43f5e', name: 'Magnet' },
};
const ord = (n: number) => (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th');

function Speedo({ speed, nitro, nitroMax, nitroActive }: { speed: number; nitro: number; nitroMax: number; nitroActive: boolean }) {
  const kmh = Math.round(speed * 3.2);
  const frac = Math.min(1, speed / 135);
  const R = 70, C = Math.PI * R * 1.5;
  return (
    <div className="relative w-[190px] h-[150px]">
      <svg viewBox="0 0 190 170" className="absolute inset-0">
        <circle cx="95" cy="95" r={R} fill="none" stroke="rgba(255,255,255,.1)" strokeWidth="12" strokeDasharray={`${C} 999`} transform="rotate(135 95 95)" strokeLinecap="round" />
        <circle cx="95" cy="95" r={R} fill="none" stroke="url(#sg)" strokeWidth="12" strokeDasharray={`${C * frac} 999`} transform="rotate(135 95 95)" strokeLinecap="round" />
        <circle cx="95" cy="95" r={R - 16} fill="none" stroke="rgba(255,255,255,.08)" strokeWidth="6" strokeDasharray={`${C * 0.77} 999`} transform="rotate(135 95 95)" />
        <circle cx="95" cy="95" r={R - 16} fill="none" stroke={nitroActive ? '#7dd3fc' : '#22d3ee'} strokeWidth="6" strokeDasharray={`${C * 0.77 * Math.min(1, nitro / nitroMax)} 999`} transform="rotate(135 95 95)" style={{ filter: nitroActive ? 'drop-shadow(0 0 6px #22d3ee)' : undefined }} />
        <defs><linearGradient id="sg"><stop offset="0" stopColor="#ffd400" /><stop offset="1" stopColor="#ff3d00" /></linearGradient></defs>
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center pt-2">
        <div className="font-display text-5xl italic leading-none text-outline">{kmh}</div>
        <div className="text-[11px] tracking-[0.3em] text-slate-300 font-bold">KM/H</div>
        <div className={`text-[10px] tracking-widest font-black mt-1 ${nitroActive ? 'text-sky-300 animate-pulse' : 'text-cyan-400/80'}`}>NITRO {Math.round((nitro / nitroMax) * 100)}%</div>
      </div>
    </div>
  );
}

export function Hud({ onPauseMenu }: { onPauseMenu?: React.ReactNode }) {
  const h = useHud();
  const st = useSettings();
  if (!h.active) return null;
  const countdownNum = Math.ceil(h.countdown);
  return (
    <div className="absolute inset-0 pointer-events-none select-none">
      {st.speedLines && <SpeedLines />}
      {(h.boost > 0 || h.nitroActive) && <div className="absolute inset-0 vignette opacity-60" />}
      {/* top bar */}
      <div className="absolute top-4 left-1/2 -translate-x-1/2 flex items-stretch gap-2">
        {h.mode === 'race' && (
          <div className="glass-light rounded-xl px-5 py-1.5 text-center skew-panel">
            <div><div className="text-[10px] tracking-widest text-slate-400 font-bold">POS</div>
              <div className="font-display text-4xl italic leading-none"><span className="text-turbo-300">{h.rank}</span><span className="text-xl text-slate-400">/{h.total}</span></div></div>
          </div>
        )}
        <div className="glass-light rounded-xl px-5 py-1.5 text-center skew-panel">
          <div><div className="text-[10px] tracking-widest text-slate-400 font-bold">LAP</div>
            <div className="font-display text-4xl italic leading-none">{h.lap}<span className="text-xl text-slate-400">/{h.laps}</span></div></div>
        </div>
        <div className="glass-light rounded-xl px-5 py-1.5 skew-panel min-w-[200px]">
          <div><div className="text-[10px] tracking-widest text-slate-400 font-bold flex justify-between"><span>TIME</span><span>LAP {fmtTime(h.lapTime)}</span></div>
            <div className="font-display text-3xl italic leading-none font-mono">{fmtTime(h.time)}</div>
            <div className="text-[10px] tracking-wider text-slate-400 font-bold flex justify-between gap-3"><span>BEST {fmtTime(h.bestLap)}</span>{h.mode === 'timetrial' && <span className="text-volt">REC {fmtTime(h.trackRecord)}</span>}</div></div>
        </div>
      </div>
      {/* left: minimap + progress */}
      {st.minimap && (
        <div className="absolute top-4 left-4 glass-light rounded-2xl p-2">
          <MiniMap size={180} />
          <div className="h-1.5 bg-white/10 rounded-full mt-1 overflow-hidden"><div className="h-full track-stripe" style={{ width: `${h.progress * 100}%` }} /></div>
        </div>
      )}
      {/* right: leaderboard */}
      {h.mode === 'race' && (
        <div className="absolute top-4 right-4 w-[230px] space-y-1">
          {h.rows.map((r) => (
            <div key={r.id} className={`flex items-center gap-2 rounded-lg px-2 py-1 text-sm ${r.isYou ? 'bg-turbo-500/80 text-black font-bold' : 'glass-light'}`}>
              <span className="font-display w-5 text-right">{r.rank}</span>
              <span className="h-3 w-1.5 rounded" style={{ background: r.carColor }} />
              <span className="flex-1 truncate">{r.isYou ? 'YOU' : r.name}{r.isBot && <BotBadge />}{!r.connected && <span className="text-red-400 text-[10px] ml-1">AUTO</span>}</span>
              <span className={`text-[11px] font-mono ${r.isYou ? '' : 'text-slate-300'}`}>{r.finished ? '🏁' : ''}{r.gap}</span>
            </div>
          ))}
        </div>
      )}
      {/* countdown */}
      {h.phase === 'countdown' && h.countdown > 0 && countdownNum <= 3 && (
        <div key={countdownNum} className="absolute inset-0 grid place-items-center">
          <div className="font-display text-[160px] italic text-volt text-outline anim-count drop-shadow-[0_8px_0_rgba(0,0,0,.5)]">{countdownNum}</div>
        </div>
      )}
      {/* notifications */}
      <div className="absolute top-[22%] left-1/2 -translate-x-1/2 flex flex-col items-center gap-1">
        {h.notes.map((n) => (
          <div key={n.id} className="anim-float text-center">
            <div className={`font-display italic text-outline whitespace-nowrap ${n.kind === 'big' ? 'text-7xl text-volt' : n.kind === 'stunt' ? 'text-4xl text-volt' : n.kind === 'warn' ? 'text-3xl text-red-400' : n.kind === 'boost' ? 'text-3xl text-cyan-300' : n.kind === 'drift' ? 'text-3xl text-fuchsia-300' : n.kind === 'lap' ? 'text-5xl text-white' : 'text-2xl text-white'}`}>{n.text}</div>
            {n.sub && <div className="font-display text-xl text-white/90 text-outline">{n.sub}</div>}
          </div>
        ))}
      </div>
      {h.wrongWay && h.phase === 'racing' && <div className="absolute top-[40%] left-1/2 -translate-x-1/2 font-display text-5xl text-red-500 text-outline animate-pulse">WRONG WAY!</div>}
      {h.crashed && <div className="absolute top-[55%] left-1/2 -translate-x-1/2 font-display text-2xl text-white/90 text-outline animate-pulse">Respawning at checkpoint…</div>}
      {/* bottom-left: drift */}
      <div className="absolute bottom-5 left-5 w-[200px] glass-light rounded-xl p-3">
        <div className="text-[10px] tracking-widest font-black text-fuchsia-300 mb-1 flex justify-between"><span>DRIFT</span>{h.drifting && <span>x{h.driftMult}</span>}</div>
        <div className="h-2.5 rounded-full bg-white/10 overflow-hidden"><div className="h-full bg-gradient-to-r from-fuchsia-500 to-pink-300 transition-[width] duration-100" style={{ width: `${Math.min(100, (h.drift / 3) * 100)}%` }} /></div>
        <div className="text-[10px] text-slate-400 mt-1 tracking-wider">SPACE + STEER • RELEASE = BOOST</div>
        <div className="text-[10px] tracking-widest font-black text-cyan-300 mt-2 mb-1">NITRO (SHIFT)</div>
        <div className="h-2.5 rounded-full bg-white/10 overflow-hidden"><div className={`h-full bg-gradient-to-r from-cyan-500 to-sky-200 ${h.nitroActive ? 'animate-pulse' : ''}`} style={{ width: `${Math.min(100, (h.nitro / h.nitroMax) * 100)}%` }} /></div>
      </div>
      {/* bottom-right: speedo + power-up */}
      <div className="absolute bottom-2 right-4 flex items-end gap-3">
        <div className="mb-4 flex flex-col items-center">
          <div className={`h-20 w-20 rounded-2xl grid place-items-center text-4xl ${h.powerup ? 'anim-glow' : ''}`} style={{ background: h.powerup ? `radial-gradient(circle, ${PU_ICON[h.powerup].color}66, rgba(0,0,0,.6))` : 'rgba(0,0,0,.45)', border: `2px solid ${h.powerup ? PU_ICON[h.powerup].color : 'rgba(255,255,255,.12)'}` }}>
            {h.powerup ? PU_ICON[h.powerup].icon : <span className="text-slate-600 text-base font-bold">EMPTY</span>}
          </div>
          <div className="text-[10px] tracking-widest font-black text-slate-300 mt-1">{h.powerup ? `${PU_ICON[h.powerup].name.toUpperCase()} • E` : 'POWER-UP'}</div>
          {(h.shield > 0 || h.magnet > 0) && <div className="text-[10px] text-sky-300 font-bold">{h.shield > 0 ? `SHIELD ${h.shield.toFixed(1)}s` : `MAGNET ${h.magnet.toFixed(1)}s`}</div>}
        </div>
        <Speedo speed={h.speed} nitro={h.nitro} nitroMax={h.nitroMax} nitroActive={h.nitroActive} />
      </div>
      {(st.showFps || h.net) && <div className="absolute top-[218px] left-5 text-[11px] text-slate-400 font-mono">{st.showFps ? `${GameEngine.get().fps} FPS ` : ''}{h.net ? `• ${h.ping}ms` : ''}</div>}
      {h.paused && onPauseMenu}
    </div>
  );
}

export function ControlsGuide({ onClose }: { onClose: () => void }) {
  const rows: [string, string][] = [
    ['W / ↑', 'Accelerate'], ['S / ↓', 'Brake / reverse'], ['A D / ← →', 'Steer'], ['SPACE', 'Drift (hold while steering)'],
    ['SHIFT', 'Nitro boost'], ['E', 'Use power-up'], ['R', 'Respawn at checkpoint'], ['ESC', 'Pause'],
  ];
  return (
    <div className="absolute inset-0 z-40 grid place-items-center bg-black/70 pointer-events-auto" onClick={onClose}>
      <div className="glass rounded-3xl p-8 max-w-2xl w-[92%] anim-pop" onClick={(e) => e.stopPropagation()}>
        <div className="font-display text-3xl italic mb-1">How to drive</div>
        <p className="text-slate-300 mb-5">Gamepads work too: RT/A accelerate, LT brake, X/RB drift, B/LB nitro, Y power-up.</p>
        <div className="grid sm:grid-cols-2 gap-2">
          {rows.map(([k, v]) => (
            <div key={k} className="flex items-center gap-3 bg-white/5 rounded-xl px-3 py-2">
              <kbd className="font-display min-w-[92px] text-center rounded-lg bg-black/60 border border-white/15 px-2 py-1 text-turbo-300">{k}</kbd>
              <span className="font-semibold">{v}</span>
            </div>
          ))}
        </div>
        <div className="mt-5 text-sm text-slate-300 space-y-1">
          <p>🔁 <b>In the air:</b> hold SPACE + steer to barrel roll, SPACE + W/S to flip. Land flat for bonus points and nitro.</p>
          <p>⚡ Booster strips, drifting and stunts all refill nitro. Keep speed up for loops and the big jump!</p>
        </div>
        <button className="btn-turbo font-display rounded-xl px-6 py-3 mt-6 w-full text-xl" onClick={onClose}>Let's race!</button>
      </div>
    </div>
  );
}
