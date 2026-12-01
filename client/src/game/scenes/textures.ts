import * as THREE from 'three';

const cache = new Map<string, THREE.Texture>();
export function canvasTex(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, opts: { repeat?: boolean; srgb?: boolean; aniso?: number } = {}): THREE.CanvasTexture {
  const hit = cache.get(key);
  if (hit) return hit as THREE.CanvasTexture;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (opts.repeat !== false) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  if (opts.srgb !== false) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = opts.aniso ?? 8;
  t.needsUpdate = true;
  cache.set(key, t);
  return t;
}

const rnd = (() => { let s = 1234567; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();

function noise(g: CanvasRenderingContext2D, w: number, h: number, n: number, alpha: number, light = false) {
  for (let i = 0; i < n; i++) {
    const v = light ? 255 : 0;
    g.fillStyle = `rgba(${v},${v},${v},${alpha * rnd()})`;
    g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2);
  }
}

/** Orange plastic road: lane grooves, edge lines, connector seam. One tile = one 16-unit track piece. */
export function roadTexture(color = '#ff7a00') {
  return canvasTex(`road-${color}`, 512, 1024, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, w, 0);
    grd.addColorStop(0, shade(color, -18)); grd.addColorStop(0.08, color); grd.addColorStop(0.5, shade(color, 8)); grd.addColorStop(0.92, color); grd.addColorStop(1, shade(color, -18));
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    // twin lane grooves
    for (const x of [w * 0.3, w * 0.7]) {
      g.fillStyle = shade(color, -28); g.fillRect(x - 14, 0, 28, h);
      g.fillStyle = shade(color, 22); g.fillRect(x - 14, 0, 4, h);
      g.fillStyle = shade(color, -45); g.fillRect(x + 8, 0, 6, h);
    }
    // centre dashes
    g.fillStyle = 'rgba(255,255,255,0.55)';
    for (let y = 40; y < h; y += 256) g.fillRect(w / 2 - 5, y, 10, 120);
    // edge stripes
    g.fillStyle = 'rgba(255,240,200,0.65)'; g.fillRect(18, 0, 8, h); g.fillRect(w - 26, 0, 8, h);
    // connector seam + bolts at the tile join
    g.fillStyle = shade(color, -55); g.fillRect(0, 0, w, 10);
    g.fillStyle = shade(color, 30); g.fillRect(0, 10, w, 3);
    for (const x of [60, w / 2, w - 60]) { g.fillStyle = shade(color, -40); g.beginPath(); g.arc(x, 30, 9, 0, Math.PI * 2); g.fill(); g.fillStyle = shade(color, 25); g.beginPath(); g.arc(x - 2, 28, 4, 0, Math.PI * 2); g.fill(); }
    // moulded micro texture
    noise(g, w, h, 9000, 0.06);
    noise(g, w, h, 4000, 0.05, true);
  });
}

/** Height map for the same road pattern (bump). */
export function roadBump() {
  return canvasTex('road-bump', 256, 512, (g, w, h) => {
    g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
    for (const x of [w * 0.3, w * 0.7]) { g.fillStyle = '#404040'; g.fillRect(x - 7, 0, 14, h); }
    g.fillStyle = '#303030'; g.fillRect(0, 0, w, 6);
    g.fillStyle = '#b0b0b0'; g.fillRect(8, 0, 6, h); g.fillRect(w - 14, 0, 6, h);
    noise(g, w, h, 6000, 0.25);
  }, { srgb: false });
}

export function railTexture(color = '#ff7a00') {
  return canvasTex(`rail-${color}`, 256, 256, (g, w, h) => {
    g.fillStyle = shade(color, -10); g.fillRect(0, 0, w, h);
    g.fillStyle = shade(color, 18); g.fillRect(0, 0, w, h * 0.12);
    g.fillStyle = shade(color, -35); g.fillRect(0, h * 0.88, w, h * 0.12);
    g.fillStyle = shade(color, -50); g.fillRect(0, 0, 6, h);
    for (let y = 30; y < h; y += 64) { g.fillStyle = shade(color, -25); g.fillRect(40, y, w - 80, 10); }
    noise(g, w, h, 1500, 0.08);
  });
}

export function concreteTexture() {
  return canvasTex('concrete', 1024, 1024, (g, w, h) => {
    g.fillStyle = '#8d8a84'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {
      const x = rnd() * w, y = rnd() * h, r = 30 + rnd() * 160;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      const dark = rnd() > 0.5;
      gr.addColorStop(0, dark ? 'rgba(40,38,34,0.14)' : 'rgba(255,255,250,0.08)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    noise(g, w, h, 60000, 0.12);
    noise(g, w, h, 30000, 0.08, true);
    // oil stains
    for (let i = 0; i < 4; i++) {
      const x = rnd() * w, y = rnd() * h, r = 20 + rnd() * 60;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(20,18,15,0.35)'); gr.addColorStop(1, 'rgba(20,18,15,0)');
      g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, r, r * 0.7, rnd() * 3, 0, Math.PI * 2); g.fill();
    }
    // expansion joints
    g.strokeStyle = 'rgba(30,30,30,0.6)'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(0, 2); g.lineTo(w, 2); g.moveTo(2, 0); g.lineTo(2, h); g.stroke();
  });
}

export function woodTexture() {
  return canvasTex('wood', 512, 512, (g, w, h) => {
    g.fillStyle = '#b07a45'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2) {
      const v = Math.sin(y * 0.08 + Math.sin(y * 0.013) * 4) * 0.5 + 0.5;
      g.fillStyle = `rgba(90,50,20,${0.05 + v * 0.12})`; g.fillRect(0, y, w, 2);
    }
    for (let x = 0; x < w; x += 128) { g.fillStyle = 'rgba(60,35,15,0.5)'; g.fillRect(x, 0, 2, h); }
    noise(g, w, h, 5000, 0.08);
  });
}

export function brickWallTexture(base = '#c9c3b6') {
  return canvasTex(`wall-${base}`, 512, 512, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    const bh = 64, bw = 128;
    for (let row = 0; row < h / bh; row++) {
      for (let col = -1; col < w / bw + 1; col++) {
        const x = col * bw + (row % 2) * (bw / 2), y = row * bh;
        g.fillStyle = shade(base, (rnd() - 0.5) * 14); g.fillRect(x + 3, y + 3, bw - 6, bh - 6);
      }
    }
    noise(g, w, h, 12000, 0.07);
  });
}

export function cardboardTexture() {
  return canvasTex('cardboard', 512, 512, (g, w, h) => {
    g.fillStyle = '#c49a64'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 6) { g.fillStyle = 'rgba(120,80,40,0.08)'; g.fillRect(x, 0, 3, h); }
    g.fillStyle = 'rgba(210,190,150,0.85)'; g.fillRect(0, h * 0.45, w, h * 0.1); // tape
    g.fillStyle = 'rgba(40,30,20,0.7)'; g.font = 'bold 44px Arial'; g.fillText('THIS SIDE UP ↑', 40, 110);
    g.strokeStyle = 'rgba(40,30,20,0.6)'; g.lineWidth = 4; g.strokeRect(330, 330, 130, 130);
    g.font = 'bold 30px Arial'; g.fillText('FRAGILE', 340, 405);
    noise(g, w, h, 6000, 0.08);
  });
}

export function bannerTexture(title: string, sub: string, bg = '#111827', fg = '#ff9a1f') {
  return canvasTex(`banner-${title}-${sub}-${bg}`, 1024, 256, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 32) { g.fillStyle = (x / 32) % 2 ? '#fff' : '#000'; g.fillRect(x, 0, 32, 16); g.fillStyle = (x / 32) % 2 ? '#000' : '#fff'; g.fillRect(x, h - 16, 32, 16); }
    g.fillStyle = fg; g.font = 'italic 900 110px "Russo One", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = 'rgba(0,0,0,0.6)'; g.shadowBlur = 12; g.fillText(title, w / 2, h / 2 - 14);
    g.shadowBlur = 0; g.fillStyle = '#fff'; g.font = '600 34px Rajdhani, Arial'; g.fillText(sub, w / 2, h / 2 + 62);
  }, { repeat: false });
}

export function checkerTexture() {
  return canvasTex('checker', 256, 64, (g, w, h) => {
    const s = 32;
    for (let y = 0; y < h; y += s) for (let x = 0; x < w; x += s) { g.fillStyle = ((x + y) / s) % 2 ? '#111' : '#f5f5f5'; g.fillRect(x, y, s, s); }
  });
}

export function chevronTexture(color: string) {
  return canvasTex(`chev-${color}`, 128, 256, (g, w, h) => {
    g.fillStyle = 'rgba(0,0,0,0)'; g.clearRect(0, 0, w, h);
    const grd = g.createLinearGradient(0, 0, w, 0);
    grd.addColorStop(0, 'rgba(255,255,255,0.0)'); grd.addColorStop(0.5, 'rgba(255,255,255,0.25)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    g.fillStyle = color; g.strokeStyle = '#fff'; g.lineWidth = 6;
    for (let k = 0; k < 2; k++) {
      const y = k * 128 + 20;
      g.beginPath(); g.moveTo(10, y + 70); g.lineTo(w / 2, y); g.lineTo(w - 10, y + 70); g.lineTo(w - 10, y + 100); g.lineTo(w / 2, y + 30); g.lineTo(10, y + 100); g.closePath();
      g.fill(); g.globalAlpha = 0.7; g.stroke(); g.globalAlpha = 1;
    }
  });
}

export function radialGlow(color = '#ffffff') {
  return canvasTex(`glow-${color}`, 128, 128, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gr.addColorStop(0, color); gr.addColorStop(0.35, color + 'aa'); gr.addColorStop(1, color + '00');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }, { repeat: false });
}

export function blobShadow() {
  return canvasTex('blob', 128, 128, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2);
    gr.addColorStop(0, 'rgba(0,0,0,0.75)'); gr.addColorStop(0.6, 'rgba(0,0,0,0.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }, { repeat: false });
}

export function labelTexture(text: string, sub: string, color: string) {
  return canvasTex(`label-${text}-${sub}-${color}`, 256, 96, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgba(8,10,16,0.75)';
    roundRect(g, 4, 18, w - 8, 56, 14); g.fill();
    g.fillStyle = color; g.fillRect(14, 30, 6, 32);
    g.fillStyle = '#fff'; g.font = '700 30px Rajdhani, Arial'; g.textBaseline = 'middle'; g.fillText(text, 30, 47);
    if (sub) {
      const tw = g.measureText(text).width;
      g.fillStyle = '#ff9a1f'; roundRect(g, 36 + tw, 32, 48, 30, 6); g.fill();
      g.fillStyle = '#1a0d00'; g.font = '800 20px Rajdhani, Arial'; g.fillText(sub, 42 + tw, 48);
    }
  }, { repeat: false });
}

export function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

export function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, (n >> 16) + amt)), gg = Math.max(0, Math.min(255, ((n >> 8) & 255) + amt)), b = Math.max(0, Math.min(255, (n & 255) + amt));
  return `#${((r << 16) | (gg << 8) | b).toString(16).padStart(6, '0')}`;
}

export function paintCanTexture(color: string, label: string) {
  return canvasTex(`can-${color}-${label}`, 512, 256, (g, w, h) => {
    g.fillStyle = '#d7d7d7'; g.fillRect(0, 0, w, h);
    g.fillStyle = color; g.fillRect(0, h * 0.22, w, h * 0.6);
    g.fillStyle = 'rgba(255,255,255,0.9)'; g.fillRect(w * 0.1, h * 0.35, w * 0.35, h * 0.34);
    g.fillStyle = '#111'; g.font = 'bold 34px Arial'; g.fillText(label, w * 0.12, h * 0.55);
    g.font = '18px Arial'; g.fillText('PREMIUM ENAMEL', w * 0.12, h * 0.64);
    g.fillStyle = color; g.globalAlpha = 0.8;
    for (let i = 0; i < 5; i++) g.fillRect(w * (0.55 + i * 0.07), 0, 14, h * 0.2 + rnd() * 30);
    g.globalAlpha = 1;
  });
}
