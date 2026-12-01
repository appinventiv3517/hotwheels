import { useEffect, useRef } from 'react';
import { useHud } from '../store/hud';

/** Radial speed streaks overlay, intensity from speed + boost. */
export function SpeedLines() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const g = c.getContext('2d')!;
    let raf = 0;
    const lines = Array.from({ length: 70 }, () => ({ a: Math.random() * Math.PI * 2, r: Math.random(), v: 0.6 + Math.random() }));
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const w = (c.width = c.clientWidth), h = (c.height = c.clientHeight);
      const hud = useHud.getState();
      const k = Math.max(0, Math.min(1, (hud.speed - 85) / 40)) * 0.6 + (hud.boost || hud.nitroActive ? 0.6 : 0);
      if (k <= 0.02 || hud.paused) return;
      g.clearRect(0, 0, w, h);
      const cx = w / 2, cy = h * 0.46, R = Math.hypot(w, h) / 2;
      for (const l of lines) {
        l.r += 0.035 * l.v * (0.5 + k);
        if (l.r > 1) { l.r = 0.25 + Math.random() * 0.2; l.a = Math.random() * Math.PI * 2; }
        const r0 = l.r * R, r1 = r0 + 60 + 140 * k;
        g.strokeStyle = `rgba(255,255,255,${0.12 * k * l.r})`;
        g.lineWidth = 1.5 + 2 * l.r;
        g.beginPath(); g.moveTo(cx + Math.cos(l.a) * r0, cy + Math.sin(l.a) * r0); g.lineTo(cx + Math.cos(l.a) * r1, cy + Math.sin(l.a) * r1); g.stroke();
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} className="absolute inset-0 w-full h-full pointer-events-none" />;
}
