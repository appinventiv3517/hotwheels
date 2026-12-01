import type { ReactNode, ButtonHTMLAttributes } from 'react';
import { AudioEngine } from '../game/audio/AudioEngine';
import { useApp, type Screen } from '../store/app';

const sfx = (n: string) => AudioEngine.get().play(n);

export function Btn({ variant = 'dark', className = '', children, onClick, active, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'turbo' | 'dark'; active?: boolean }) {
  return (
    <button
      {...rest}
      data-active={active ? 'true' : 'false'}
      onMouseEnter={() => sfx('hover')}
      onClick={(e) => { sfx('click'); onClick?.(e); }}
      className={`${variant === 'turbo' ? 'btn-turbo font-display' : 'btn-dark font-semibold'} rounded-xl px-5 py-2.5 uppercase tracking-wide ${className}`}
    >
      {children}
    </button>
  );
}

export function Panel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`glass rounded-2xl ${className}`}>{children}</div>;
}

export function PageHeader({ title, sub, back = 'menu' }: { title: string; sub?: string; back?: Screen }) {
  const go = useApp((s) => s.go);
  return (
    <div className="flex items-center gap-4 mb-5">
      <Btn onClick={() => go(back)} className="!px-3">◀</Btn>
      <div>
        <h1 className="font-display text-3xl md:text-4xl italic text-white text-outline leading-none">{title}</h1>
        {sub && <p className="text-turbo-300 font-semibold uppercase tracking-widest text-sm mt-1">{sub}</p>}
      </div>
    </div>
  );
}

export function Pills<T extends string | number>({ value, options, onChange, label }: { value: T; options: { v: T; label: string }[]; onChange: (v: T) => void; label?: string }) {
  return (
    <div>
      {label && <div className="text-xs uppercase tracking-widest text-slate-400 mb-1.5 font-bold">{label}</div>}
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <Btn key={String(o.v)} active={o.v === value} onClick={() => onChange(o.v)} className="!px-3.5 !py-2 text-sm">{o.label}</Btn>
        ))}
      </div>
    </div>
  );
}

export function StatBar({ label, value, max = 10, color = '#ff9a1f' }: { label: string; value: number; max?: number; color?: string }) {
  return (
    <div className="flex items-center gap-3">
      <div className="w-24 text-xs uppercase tracking-wider text-slate-300 font-bold">{label}</div>
      <div className="flex-1 flex gap-1">
        {Array.from({ length: max }, (_, i) => (
          <div key={i} className="h-2.5 flex-1 rounded-sm skew-panel" style={{ background: i < value ? color : 'rgba(255,255,255,0.08)', boxShadow: i < value ? `0 0 8px ${color}66` : undefined }} />
        ))}
      </div>
    </div>
  );
}

export const fmtTime = (t: number) => {
  if (!t || !isFinite(t)) return '--:--.---';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
};

export function BotBadge() {
  return <span className="ml-1.5 rounded bg-sky-500/90 px-1.5 py-px text-[10px] font-black tracking-wider text-sky-950">BOT</span>;
}

export function Logo({ size = 'lg' }: { size?: 'lg' | 'sm' }) {
  return (
    <div className={`font-display italic leading-none select-none ${size === 'lg' ? 'text-[44px] md:text-[52px] whitespace-nowrap' : 'text-3xl'}`}>
      <span className="shimmer-text drop-shadow-[0_6px_0_rgba(0,0,0,0.5)]">TURBO</span>
      <span className="text-white text-outline ml-3">TRACKS</span>
    </div>
  );
}
