import { useEffect, useRef } from 'react';
import { liveMap } from '../game/core/RaceView';

/** Top-down track map with live car dots (drawn on its own rAF, no React updates). */
export function MiniMap({ size = 190 }: { size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let raf = 0;
    const c = ref.current!;
    const g = c.getContext('2d')!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = size * dpr; c.height = size * dpr;
    let cache: { track: unknown; path: Path2D; tf: (x: number, z: number) => [number, number] } | null = null;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const t = liveMap.track;
      if (!t) return;
      if (!cache || cache.track !== t) {
        const b = t.bounds;
        const span = Math.max(b.maxX - b.minX, b.maxZ - b.minZ) * 1.1;
        const s = (size * dpr) / span;
        const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
        const tf = (x: number, z: number): [number, number] => [(x - cx) * s + (size * dpr) / 2, (z - cz) * s + (size * dpr) / 2];
        const path = new Path2D();
        for (let i = 0; i <= t.n; i += 4) { const [x, y] = tf(t.P[(i % t.n) * 3], t.P[(i % t.n) * 3 + 2]); if (i) path.lineTo(x, y); else path.moveTo(x, y); }
        cache = { track: t, path, tf };
      }
      g.clearRect(0, 0, c.width, c.height);
      g.lineJoin = 'round';
      g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 9 * dpr; g.stroke(cache.path);
      g.strokeStyle = '#ff7a00'; g.lineWidth = 5 * dpr; g.stroke(cache.path);
      // start line
      const [sx, sy] = cache.tf(t.P[0], t.P[2]);
      g.fillStyle = '#fff'; g.fillRect(sx - 3 * dpr, sy - 3 * dpr, 6 * dpr, 6 * dpr);
      const dots = [...liveMap.dots].sort((a, b) => Number(a.you) - Number(b.you));
      for (const d of dots) {
        const [x, y] = cache.tf(d.x, d.z);
        g.beginPath(); g.arc(x, y, (d.you ? 6 : 4) * dpr, 0, Math.PI * 2);
        g.fillStyle = d.color; g.fill();
        g.lineWidth = (d.you ? 2.5 : 1.5) * dpr; g.strokeStyle = d.you ? '#fff' : 'rgba(0,0,0,.8)'; g.stroke();
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [size]);
  return <canvas ref={ref} style={{ width: size, height: size }} />;
}
