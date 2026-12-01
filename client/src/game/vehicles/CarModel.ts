import * as THREE from 'three';
import { getCar, type BodyShape, type CarCustomization, type CarId, type WheelStyle } from '@turbo/shared';
import { canvasTex, shade } from '../scenes/textures';

/** One profile control point: z (-1 rear .. 1 front), half width, bottom y, top y */
type P = [number, number, number, number];

interface ShapeDef {
  length: number;
  body: P[];
  cabin: P[];
  roof: [number, number]; // z range of painted roof
  bodyN: number;
  cabinN: number;
  wheelR: number;
  wheelW: number;
  wheelZ: [number, number]; // rear, front (normalised)
  wheelX: number;
  lift: number;
  spoilerZ: number;
}

const SHAPES: Record<BodyShape, ShapeDef> = {
  wedge: {
    length: 4.4, bodyN: 3.4, cabinN: 2.4, wheelR: 0.42, wheelW: 0.36, wheelZ: [-0.64, 0.66], wheelX: 0.93, lift: 0, spoilerZ: -0.9,
    body: [[-1, 0.84, 0.3, 0.66], [-0.86, 1.0, 0.25, 0.76], [-0.5, 1.02, 0.22, 0.78], [-0.05, 1.0, 0.22, 0.7], [0.45, 0.96, 0.22, 0.56], [0.82, 0.84, 0.24, 0.42], [1, 0.5, 0.3, 0.34]],
    cabin: [[-0.62, 0.5, 0.68, 0.7], [-0.4, 0.66, 0.68, 1.02], [-0.1, 0.68, 0.66, 1.08], [0.2, 0.62, 0.6, 0.94], [0.42, 0.5, 0.54, 0.6]],
    roof: [-0.42, -0.02],
  },
  muscle: {
    length: 4.5, bodyN: 4.2, cabinN: 3, wheelR: 0.44, wheelW: 0.42, wheelZ: [-0.62, 0.62], wheelX: 0.95, lift: 0.04, spoilerZ: -0.9,
    body: [[-1, 0.96, 0.32, 0.76], [-0.85, 1.04, 0.26, 0.82], [-0.3, 1.04, 0.24, 0.82], [0.2, 1.02, 0.24, 0.8], [0.8, 1.0, 0.26, 0.74], [1, 0.92, 0.3, 0.62]],
    cabin: [[-0.55, 0.6, 0.78, 0.8], [-0.4, 0.74, 0.78, 1.2], [0.05, 0.76, 0.78, 1.24], [0.22, 0.72, 0.76, 1.08], [0.35, 0.62, 0.76, 0.8]],
    roof: [-0.4, 0.12],
  },
  hatch: {
    length: 3.9, bodyN: 3.6, cabinN: 3.2, wheelR: 0.42, wheelW: 0.38, wheelZ: [-0.66, 0.64], wheelX: 0.92, lift: 0.04, spoilerZ: -0.84,
    body: [[-1, 0.92, 0.32, 0.86], [-0.9, 1.0, 0.27, 0.88], [-0.2, 1.0, 0.25, 0.84], [0.4, 0.98, 0.25, 0.78], [0.86, 0.92, 0.28, 0.66], [1, 0.76, 0.32, 0.56]],
    cabin: [[-0.92, 0.72, 0.84, 1.32], [-0.6, 0.78, 0.84, 1.42], [-0.1, 0.78, 0.82, 1.44], [0.18, 0.74, 0.8, 1.3], [0.4, 0.66, 0.76, 0.84]],
    roof: [-0.9, 0.12],
  },
  aero: {
    length: 4.6, bodyN: 3.0, cabinN: 2.2, wheelR: 0.42, wheelW: 0.36, wheelZ: [-0.66, 0.68], wheelX: 0.95, lift: 0, spoilerZ: -0.92,
    body: [[-1, 0.9, 0.3, 0.6], [-0.8, 1.04, 0.24, 0.72], [-0.4, 0.9, 0.22, 0.66], [0.1, 0.84, 0.22, 0.58], [0.55, 0.98, 0.22, 0.5], [0.85, 0.9, 0.22, 0.36], [1, 0.4, 0.26, 0.3]],
    cabin: [[-0.5, 0.36, 0.6, 0.64], [-0.25, 0.5, 0.56, 1.0], [0.1, 0.52, 0.52, 1.04], [0.38, 0.44, 0.46, 0.76], [0.55, 0.3, 0.44, 0.5]],
    roof: [-0.2, -0.2],
  },
  monster: {
    length: 4.0, bodyN: 4.5, cabinN: 3.4, wheelR: 0.7, wheelW: 0.56, wheelZ: [-0.62, 0.62], wheelX: 1.02, lift: 0.55, spoilerZ: -0.85,
    body: [[-1, 0.92, 0.32, 0.8], [-0.85, 0.98, 0.28, 0.86], [-0.2, 0.98, 0.26, 0.86], [0.4, 0.96, 0.26, 0.82], [0.85, 0.92, 0.28, 0.72], [1, 0.82, 0.34, 0.6]],
    cabin: [[-0.6, 0.72, 0.84, 0.88], [-0.45, 0.8, 0.84, 1.36], [0.05, 0.8, 0.84, 1.38], [0.25, 0.76, 0.82, 1.2], [0.42, 0.66, 0.8, 0.86]],
    roof: [-0.45, 0.12],
  },
  cyber: {
    length: 4.4, bodyN: 5.5, cabinN: 4, wheelR: 0.43, wheelW: 0.38, wheelZ: [-0.64, 0.64], wheelX: 0.94, lift: 0.02, spoilerZ: -0.9,
    body: [[-1, 0.95, 0.3, 0.72], [-0.85, 1.0, 0.25, 0.76], [-0.3, 1.0, 0.23, 0.74], [0.3, 0.98, 0.23, 0.64], [0.85, 0.9, 0.24, 0.46], [1, 0.7, 0.28, 0.38]],
    cabin: [[-0.7, 0.6, 0.72, 0.74], [-0.45, 0.7, 0.7, 1.04], [-0.05, 0.72, 0.66, 1.06], [0.25, 0.64, 0.62, 0.86], [0.45, 0.5, 0.58, 0.6]],
    roof: [-0.45, 0.0],
  },
  gt: {
    length: 4.6, bodyN: 3.4, cabinN: 2.6, wheelR: 0.43, wheelW: 0.4, wheelZ: [-0.64, 0.62], wheelX: 0.95, lift: 0.02, spoilerZ: -0.9,
    body: [[-1, 0.9, 0.32, 0.72], [-0.85, 1.04, 0.25, 0.8], [-0.4, 1.0, 0.23, 0.78], [0.1, 0.98, 0.23, 0.7], [0.6, 1.0, 0.24, 0.62], [0.9, 0.9, 0.26, 0.5], [1, 0.62, 0.3, 0.42]],
    cabin: [[-0.7, 0.56, 0.74, 0.76], [-0.45, 0.68, 0.72, 1.1], [-0.15, 0.7, 0.7, 1.12], [0.1, 0.64, 0.66, 0.96], [0.25, 0.5, 0.62, 0.66]],
    roof: [-0.45, -0.08],
  },
  phantom: {
    length: 4.5, bodyN: 3.0, cabinN: 2.2, wheelR: 0.43, wheelW: 0.38, wheelZ: [-0.64, 0.66], wheelX: 0.95, lift: 0, spoilerZ: -0.92,
    body: [[-1, 0.92, 0.3, 0.62], [-0.85, 1.06, 0.24, 0.74], [-0.45, 1.0, 0.22, 0.76], [0.0, 0.92, 0.22, 0.66], [0.5, 0.98, 0.22, 0.52], [0.86, 0.86, 0.23, 0.38], [1, 0.44, 0.28, 0.3]],
    cabin: [[-0.55, 0.44, 0.64, 0.68], [-0.3, 0.6, 0.62, 1.0], [0.0, 0.62, 0.6, 1.04], [0.3, 0.5, 0.54, 0.78], [0.48, 0.34, 0.5, 0.52]],
    roof: [-0.3, -0.05],
  },
};

const catmull = (pts: P[], z: number, k: number): number => {
  let i = 0;
  while (i < pts.length - 2 && pts[i + 1][0] < z) i++;
  const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
  const t = Math.min(1, Math.max(0, (z - p1[0]) / (p2[0] - p1[0] || 1)));
  const a = p0[k], b = p1[k], c = p2[k], d = p3[k];
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
};
const spow = (x: number, e: number) => Math.sign(x) * Math.pow(Math.abs(x), e);

/** Loft a smooth closed body from cross-sections (superellipses). UV: u along length, v around (0 = bottom). */
function loft(pts: P[], halfLen: number, n: number, zFrom: number, zTo: number, nz = 40, nt = 36, lift = 0, capEnds = true): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const e = 2 / n;
  for (let i = 0; i <= nz; i++) {
    const zt = zFrom + ((zTo - zFrom) * i) / nz;
    let hw = Math.max(0.001, catmull(pts, zt, 1));
    const yb = catmull(pts, zt, 2) + lift, yt = catmull(pts, zt, 3) + lift;
    if (capEnds && (i === 0 || i === nz)) hw *= 0.6;
    const mid = (yb + yt) / 2, hh = Math.max(0.001, (yt - yb) / 2) * (capEnds && (i === 0 || i === nz) ? 0.6 : 1);
    for (let j = 0; j <= nt; j++) {
      const v = j / nt;
      const th = -Math.PI / 2 + v * Math.PI * 2;
      pos.push(hw * spow(Math.cos(th), e), mid + hh * spow(Math.sin(th), e), zt * halfLen);
      uv.push((zt - zFrom) / (zTo - zFrom), v);
    }
  }
  for (let i = 0; i < nz; i++) for (let j = 0; j < nt; j++) {
    const a = i * (nt + 1) + j, b = a + nt + 1;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  // end caps (fan)
  if (capEnds) {
    for (const [ring, flip] of [[0, true], [nz, false]] as [number, boolean][]) {
      const c = pos.length / 3;
      let cx = 0, cy = 0, cz = 0;
      for (let j = 0; j <= nt; j++) { const k = (ring * (nt + 1) + j) * 3; cx += pos[k]; cy += pos[k + 1]; cz += pos[k + 2]; }
      pos.push(cx / (nt + 1), cy / (nt + 1), cz / (nt + 1)); uv.push(ring ? 1 : 0, 0.5);
      for (let j = 0; j < nt; j++) {
        const a = ring * (nt + 1) + j;
        if (flip) idx.push(c, a, a + 1); else idx.push(c, a + 1, a);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ---------------- textures ----------------
function bodyTexture(c: CarCustomization, shape: ShapeDef): THREE.CanvasTexture {
  const key = `body-${JSON.stringify(c)}-${shape.length}`;
  return canvasTex(key, 1024, 512, (g, W, H) => {
    const paint = c.paint, accent = c.accent;
    // canvas y = (1 - v) * H ; v: 0 bottom, .25 left side (+X), .5 top, .75 right side
    const Y = (v: number) => (1 - v) * H;
    g.fillStyle = paint; g.fillRect(0, 0, W, H);
    // subtle body shading
    const grd = g.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0, 'rgba(0,0,0,0.35)'); grd.addColorStop(0.15, 'rgba(0,0,0,0.0)'); grd.addColorStop(0.5, 'rgba(255,255,255,0.08)');
    grd.addColorStop(0.85, 'rgba(0,0,0,0)'); grd.addColorStop(1, 'rgba(0,0,0,0.35)');
    g.fillStyle = grd; g.fillRect(0, 0, W, H);
    // underside + skirts
    g.fillStyle = '#16181d'; g.fillRect(0, Y(0.1), W, Y(0) - Y(0.1)); g.fillRect(0, 0, W, Y(0.9));
    g.fillStyle = shade(paint, -60); g.fillRect(0, Y(0.16), W, Y(0.1) - Y(0.16)); g.fillRect(0, Y(0.9), W, Y(0.84) - Y(0.9));
    // wheel arches (dark) on both sides
    const u = (z: number) => ((z + 1) / 2) * W;
    for (const wz of shape.wheelZ) for (const side of [0.25, 0.75]) {
      g.fillStyle = '#0b0c10';
      g.beginPath(); g.ellipse(u(wz), Y(side < 0.5 ? 0.12 : 0.88), 62, 120, 0, 0, Math.PI * 2); g.fill();
    }
    // shoulder pinstripe
    g.fillStyle = accent; g.globalAlpha = 0.9;
    g.fillRect(u(-0.95), Y(0.33), u(0.9) - u(-0.95), 5); g.fillRect(u(-0.95), Y(0.67) - 5, u(0.9) - u(-0.95), 5);
    g.globalAlpha = 1;
    const side = (fn: () => void, which: 'L' | 'R') => {
      g.save();
      // mirror so text reads correctly on each side
      if (which === 'L') { g.translate(W, Y(0.25)); g.scale(-1, 1); }
      else { g.translate(0, Y(0.75)); g.scale(1, -1); }
      fn(); g.restore();
    };
    switch (c.decal) {
      case 'stripes':
        g.fillStyle = accent;
        g.fillRect(0, Y(0.5) - 46, W, 28); g.fillRect(0, Y(0.5) + 18, W, 28);
        break;
      case 'checker':
        for (let x = u(-0.2); x < u(0.95); x += 24) for (let k = -3; k < 3; k++) {
          if (((x / 24) | 0) % 2 === (k + 3) % 2) { g.fillStyle = k % 2 ? accent : '#fff'; g.fillRect(x, Y(0.5) + k * 18, 24, 18); }
        }
        break;
      case 'flames':
        for (const s of ['L', 'R'] as const) side(() => {
          for (let k = 0; k < 6; k++) {
            g.fillStyle = k % 2 ? '#ffd400' : accent;
            g.beginPath(); const y0 = -30 + k * 10;
            g.moveTo(u(1) - W + W * 0.02, y0);
            g.quadraticCurveTo(W * 0.35, y0 - 60 + k * 8, W * (0.32 + k * 0.05), y0 + 20 - k * 4);
            g.quadraticCurveTo(W * 0.25, y0 + 30, W * 0.02, y0 + 40);
            g.fill();
          }
        }, s);
        break;
      case 'lightning':
        for (const s of ['L', 'R'] as const) side(() => {
          g.fillStyle = accent; g.strokeStyle = '#fff'; g.lineWidth = 4;
          g.beginPath(); g.moveTo(W * 0.15, -20); g.lineTo(W * 0.45, -40); g.lineTo(W * 0.42, -8); g.lineTo(W * 0.78, -30); g.lineTo(W * 0.5, 30); g.lineTo(W * 0.53, 0); g.lineTo(W * 0.2, 25); g.closePath();
          g.fill(); g.stroke();
        }, s);
        break;
      case 'number':
        g.fillStyle = accent; g.fillRect(0, Y(0.5) - 12, W, 24);
        break;
    }
    if (c.decal !== 'none') {
      for (const s of ['L', 'R'] as const) side(() => {
        g.fillStyle = '#fff'; g.beginPath(); g.arc(W * 0.47, 0, 56, 0, Math.PI * 2); g.fill();
        g.lineWidth = 8; g.strokeStyle = accent; g.stroke();
        g.fillStyle = '#111'; g.font = 'italic 900 64px "Russo One", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.save(); g.scale(1, -1); g.fillText(String(c.number), W * 0.47, 4); g.restore();
      }, s);
    }
    // brand script on the doors' lower edge
    for (const s of ['L', 'R'] as const) side(() => {
      g.save(); g.scale(1, -1);
      g.fillStyle = 'rgba(255,255,255,0.85)'; g.font = 'italic 700 30px Rajdhani, Arial'; g.textAlign = 'center';
      g.fillText('TURBO', W * 0.64, 62);
      g.restore();
    }, s);
    // front grille + rear panel
    g.fillStyle = '#0d0f14'; g.fillRect(W - 14, Y(0.4), 14, Y(0.1) - Y(0.4)); g.fillRect(W - 14, Y(0.9), 14, Y(0.6) - Y(0.9));
    g.fillStyle = '#111'; g.fillRect(0, Y(0.42), 10, Y(0.08) - Y(0.42));
  });
}

function rimTexture(style: WheelStyle, accent: string) {
  return canvasTex(`rim-${style}-${accent}`, 256, 256, (g, w) => {
    const c = w / 2;
    g.fillStyle = '#1b1d22'; g.fillRect(0, 0, w, w);
    const metal = g.createRadialGradient(c * 0.8, c * 0.7, 10, c, c, c);
    metal.addColorStop(0, '#f4f6fa'); metal.addColorStop(0.6, '#aab0bb'); metal.addColorStop(1, '#5b616c');
    g.fillStyle = metal; g.beginPath(); g.arc(c, c, c * 0.98, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#121318';
    const holes = (n: number, r0: number, r1: number, width: number) => {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        g.save(); g.translate(c, c); g.rotate(a);
        g.beginPath(); g.moveTo(r0, -width * r0); g.lineTo(r1, -width * r1 * 0.6); g.lineTo(r1, width * r1 * 0.6); g.lineTo(r0, width * r0); g.closePath(); g.fill();
        g.restore();
      }
    };
    switch (style) {
      case 'spoke5': holes(5, 40, 112, 0.42); break;
      case 'turbine': for (let i = 0; i < 14; i++) { g.save(); g.translate(c, c); g.rotate((i / 14) * Math.PI * 2); g.beginPath(); g.ellipse(70, 0, 40, 9, 0.7, 0, Math.PI * 2); g.fill(); g.restore(); } break;
      case 'mesh': for (let r = 50; r < 115; r += 16) for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2 + r * 0.05; g.beginPath(); g.arc(c + Math.cos(a) * r, c + Math.sin(a) * r, 5, 0, Math.PI * 2); g.fill(); } break;
      case 'classic': g.lineWidth = 6; g.strokeStyle = '#2a2d35'; for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; g.beginPath(); g.moveTo(c + Math.cos(a) * 34, c + Math.sin(a) * 34); g.lineTo(c + Math.cos(a) * 112, c + Math.sin(a) * 112); g.stroke(); } break;
      case 'offroad': holes(8, 46, 100, 0.24); g.fillStyle = '#2b2b2b'; g.beginPath(); g.arc(c, c, 34, 0, Math.PI * 2); g.fill(); break;
    }
    g.fillStyle = accent; g.beginPath(); g.arc(c, c, 26, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#e8e8e8'; for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; g.beginPath(); g.arc(c + Math.cos(a) * 14, c + Math.sin(a) * 14, 3.5, 0, Math.PI * 2); g.fill(); }
    g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 3; g.beginPath(); g.arc(c, c, c * 0.96, 0, Math.PI * 2); g.stroke();
  }, { repeat: false });
}

function tireTexture() {
  return canvasTex('tire', 64, 256, (g, w, h) => {
    g.fillStyle = '#18191c'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 12) { g.fillStyle = '#0c0c0e'; g.fillRect(6, y, w - 12, 5); g.fillStyle = '#26272b'; g.fillRect(6, y + 5, w - 12, 1); }
  });
}

// ---------------- materials ----------------
export function paintMaterial(c: CarCustomization, tex?: THREE.Texture): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ color: tex ? 0xffffff : c.paint, map: tex ?? null });
  switch (c.finish) {
    case 'metallic': Object.assign(m, { metalness: 0.6, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.06 }); break;
    case 'gloss': Object.assign(m, { metalness: 0.1, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.03 }); break;
    case 'matte': Object.assign(m, { metalness: 0.15, roughness: 0.72, clearcoat: 0 }); break;
    case 'chrome': Object.assign(m, { metalness: 0.95, roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.02 }); break;
    case 'pearl': Object.assign(m, { metalness: 0.45, roughness: 0.25, clearcoat: 1, iridescence: 0.7, iridescenceIOR: 1.6, sheen: 0.4, sheenColor: new THREE.Color('#ffffff') }); break;
  }
  return m;
}

export interface CarRig {
  root: THREE.Group;
  body: THREE.Group; // receives suspension bob / spin offset
  wheels: { spin: THREE.Object3D; steer: THREE.Object3D | null; radius: number }[];
  brakeMat: THREE.MeshStandardMaterial;
  headMat: THREE.MeshStandardMaterial;
  exhausts: THREE.Vector3[];
  underglow: THREE.Mesh | null;
  dims: { length: number; width: number; height: number; wheelR: number };
  dispose(): void;
}

const geoCache = new Map<string, THREE.BufferGeometry>();
const cachedGeo = (key: string, make: () => THREE.BufferGeometry) => {
  let g = geoCache.get(key);
  if (!g) { g = make(); geoCache.set(key, g); }
  return g;
};

/** Build a detailed procedural die-cast toy car. Faces +Z, sits on y=0. */
export function buildCar(carId: CarId, c: CarCustomization, opts: { shadows?: boolean; lod?: 'high' | 'low' } = {}): CarRig {
  const spec = getCar(carId);
  const S = SHAPES[spec.shape];
  const hl = S.length / 2;
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const lo = opts.lod === 'low';
  const disposables: THREE.Material[] = [];

  const bodyTex = bodyTexture(c, S);
  const paint = paintMaterial(c, bodyTex);
  const accentPaint = paintMaterial({ ...c, paint: c.accent, decal: 'none' });
  accentPaint.map = null; accentPaint.color.set(c.accent);
  const roofPaint = paintMaterial(c); roofPaint.color.set(c.decal === 'stripes' || c.decal === 'checker' ? c.accent : c.paint);
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x0b1320, metalness: 0.2, roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.88, envMapIntensity: 1.6 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x111216, roughness: 0.6, metalness: 0.3 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xe8ecf2, roughness: 0.12, metalness: 1 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xdfeeff, emissiveIntensity: 1.3, roughness: 0.1 });
  const brakeMat = new THREE.MeshStandardMaterial({ color: 0x550000, emissive: 0xff1a1a, emissiveIntensity: 1.0, roughness: 0.3 });
  disposables.push(paint, accentPaint, roofPaint, glass, dark, chrome, headMat, brakeMat);
  const cast = opts.shadows !== false;
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D = body) => {
    const x = new THREE.Mesh(g, m); x.castShadow = cast; x.receiveShadow = false; parent.add(x); return x;
  };

  const nz = lo ? 18 : 40, nt = lo ? 18 : 36;
  mesh(cachedGeo(`body-${spec.shape}-${nz}`, () => loft(S.body, hl, S.bodyN, -1, 1, nz, nt, S.lift)), paint);
  const zc0 = S.cabin[0][0], zc1 = S.cabin[S.cabin.length - 1][0];
  mesh(cachedGeo(`cabin-${spec.shape}-${nz}`, () => loft(S.cabin, hl, S.cabinN, zc0, zc1, Math.round(nz * 0.6), nt, S.lift)), glass);
  if (S.roof[1] > S.roof[0]) {
    const roofPts: P[] = S.cabin.map(([z, w, , t]) => [z, w * 0.96, t - 0.06, t + 0.018]);
    mesh(cachedGeo(`roof-${spec.shape}`, () => loft(roofPts, hl, S.cabinN + 0.6, S.roof[0], S.roof[1], 14, nt, S.lift)), roofPaint);
  }
  // underbody tray
  const tray = mesh(cachedGeo(`tray-${spec.shape}`, () => new THREE.BoxGeometry(1.7, 0.12, S.length * 0.86)), dark);
  tray.position.y = 0.26 + S.lift;

  // ---- lights ----
  const frontZ = hl * 0.94, rearZ = -hl * 0.985;
  const yAt = (zt: number, k: 2 | 3) => catmull(S.body, zt, k) + S.lift;
  const headGeo = cachedGeo('head', () => new THREE.SphereGeometry(0.16, 16, 10));
  for (const sx of [-1, 1]) {
    const h = mesh(headGeo, headMat);
    const hy = (yAt(0.9, 2) + yAt(0.9, 3)) / 2 + 0.04;
    h.position.set(sx * catmull(S.body, 0.9, 1) * 0.62, hy, frontZ);
    h.scale.set(1.4, 0.55, 0.6);
    const t = mesh(cachedGeo('tail', () => new THREE.BoxGeometry(0.5, 0.1, 0.06)), brakeMat);
    t.position.set(sx * catmull(S.body, -0.98, 1) * 0.6, yAt(-0.98, 3) - 0.1, rearZ);
  }
  // grille
  const grille = mesh(cachedGeo('grille', () => new THREE.BoxGeometry(1.0, 0.14, 0.05)), dark);
  grille.position.set(0, yAt(0.97, 2) + 0.08, hl * 0.97);

  // ---- exhausts ----
  const exhausts: THREE.Vector3[] = [];
  const exGeo = cachedGeo('exhaust', () => new THREE.CylinderGeometry(0.07, 0.08, 0.3, 12).rotateX(Math.PI / 2));
  for (const sx of [-0.35, 0.35]) {
    const e = mesh(exGeo, chrome);
    e.position.set(sx, 0.3 + S.lift, -hl * 0.98);
    exhausts.push(new THREE.Vector3(sx, 0.3 + S.lift, -hl * 1.05));
  }
  // mirrors
  if (!lo) {
    const mg = cachedGeo('mirror', () => new THREE.BoxGeometry(0.22, 0.09, 0.12));
    for (const sx of [-1, 1]) {
      const zc = 0.3;
      const m = mesh(mg, paint);
      m.position.set(sx * (catmull(S.cabin, Math.min(zc, zc1), 1) + 0.15), catmull(S.cabin, Math.min(zc, zc1), 2) + 0.12 + S.lift, zc * hl);
    }
  }

  // ---- spoilers ----
  const topRear = yAt(S.spoilerZ, 3);
  const zS = S.spoilerZ * hl;
  if (c.spoiler === 'wing' || c.spoiler === 'gt') {
    const big = c.spoiler === 'gt';
    const foil = new THREE.Shape();
    foil.moveTo(0, 0); foil.bezierCurveTo(0.1, 0.09, 0.4, 0.08, 0.55, 0.01); foil.lineTo(0.55, -0.01); foil.bezierCurveTo(0.3, 0.0, 0.1, -0.03, 0, 0);
    const wingGeo = cachedGeo(`wing-${big}`, () => {
      const g = new THREE.ExtrudeGeometry(foil, { depth: big ? 2.0 : 1.7, bevelEnabled: false });
      g.translate(0, 0, -(big ? 2.0 : 1.7) / 2); g.rotateY(-Math.PI / 2); g.scale(1, 1, big ? 1.25 : 1); return g;
    });
    const wing = mesh(wingGeo, accentPaint);
    const wy = topRear + (big ? 0.42 : 0.28);
    wing.position.set(0, wy, zS + 0.1);
    wing.rotation.x = -0.08;
    const strutGeo = cachedGeo(`strut-${big}`, () => new THREE.BoxGeometry(0.06, big ? 0.44 : 0.3, 0.22));
    for (const sx of [-0.5, 0.5]) { const s2 = mesh(strutGeo, dark); s2.position.set(sx, wy - (big ? 0.22 : 0.15), zS + 0.12); }
    if (big) {
      const ep = cachedGeo('endplate', () => new THREE.BoxGeometry(0.04, 0.26, 0.6));
      for (const sx of [-1.0, 1.0]) { const p = mesh(ep, dark); p.position.set(sx, wy, zS - 0.15); }
    }
  } else if (c.spoiler === 'lip') {
    const lip = mesh(cachedGeo('lip', () => new THREE.BoxGeometry(1.6, 0.05, 0.3)), accentPaint);
    lip.position.set(0, topRear + 0.03, zS - 0.05); lip.rotation.x = 0.35;
  }

  // ---- shape-specific details ----
  if (spec.shape === 'muscle') {
    const scoop = mesh(cachedGeo('scoop', () => new THREE.BoxGeometry(0.5, 0.14, 0.7)), dark);
    scoop.position.set(0, yAt(0.55, 3) + 0.05, 0.55 * hl);
  }
  if (spec.shape === 'monster') {
    const bar = mesh(cachedGeo('rollbar', () => new THREE.TorusGeometry(0.62, 0.05, 8, 24, Math.PI)), chrome);
    bar.position.set(0, catmull(S.cabin, -0.5, 3) + S.lift - 0.08, -0.62 * hl);
    const lightbar = mesh(cachedGeo('lightbar', () => new THREE.BoxGeometry(1.1, 0.1, 0.12)), headMat);
    lightbar.position.set(0, catmull(S.cabin, 0, 3) + S.lift + 0.08, 0.02);
    // chunky suspension arms
    const arm = cachedGeo('arm', () => new THREE.BoxGeometry(0.5, 0.08, 0.08));
    for (const wz of S.wheelZ) for (const sx of [-1, 1]) { const a = mesh(arm, dark); a.position.set(sx * 0.7, S.wheelR + 0.05, wz * hl); }
  }
  if (spec.shape === 'phantom' || spec.shape === 'aero') {
    const fin = mesh(cachedGeo(`fin-${spec.shape}`, () => { const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(0.9, 0); s.lineTo(0.9, 0.35); s.closePath(); const g = new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: false }); g.rotateY(Math.PI / 2); return g; }), paint);
    fin.position.set(0, yAt(-0.6, 3) - 0.02, -0.55 * hl);
  }
  let underglow: THREE.Mesh | null = null;
  if (spec.shape === 'cyber' || spec.shape === 'phantom') {
    const glowMat = new THREE.MeshBasicMaterial({ color: c.accent, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
    disposables.push(glowMat);
    underglow = new THREE.Mesh(cachedGeo('glow', () => new THREE.PlaneGeometry(2.3, S.length * 0.95).rotateX(-Math.PI / 2)), glowMat);
    underglow.position.y = 0.04;
    body.add(underglow);
    const strip = mesh(cachedGeo('strip', () => new THREE.BoxGeometry(1.5, 0.04, 0.04)), new THREE.MeshBasicMaterial({ color: c.accent }));
    strip.position.set(0, yAt(0.95, 3) - 0.04, hl * 0.95);
  }

  // ---- wheels ----
  const wheels: CarRig['wheels'] = [];
  const r = S.wheelR, ww = S.wheelW;
  const tireGeo = cachedGeo(`tire-${r}-${ww}`, () => {
    const pts: THREE.Vector2[] = [];
    const rr = 0.07;
    const prof = [[r * 0.66, -ww / 2], [r - rr, -ww / 2], [r, -ww / 2 + rr], [r, ww / 2 - rr], [r - rr, ww / 2], [r * 0.66, ww / 2]];
    for (let i = 0; i < prof.length - 1; i++) for (let k = 0; k < 4; k++) {
      const t = k / 4;
      pts.push(new THREE.Vector2(prof[i][0] + (prof[i + 1][0] - prof[i][0]) * t, prof[i][1] + (prof[i + 1][1] - prof[i][1]) * t));
    }
    pts.push(new THREE.Vector2(prof[prof.length - 1][0], prof[prof.length - 1][1]));
    const g = new THREE.LatheGeometry(pts, lo ? 14 : 28);
    g.rotateZ(Math.PI / 2);
    return g;
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1c1d21, roughness: 0.85, map: tireTexture() });
  const rimTex = rimTexture(c.wheels, c.accent);
  const rimFace = new THREE.MeshStandardMaterial({ map: rimTex, metalness: 0.85, roughness: 0.25 });
  const rimSide = new THREE.MeshStandardMaterial({ color: 0x9aa1ad, metalness: 0.9, roughness: 0.2 });
  disposables.push(tireMat, rimFace, rimSide);
  const rimGeo = cachedGeo(`rim-${r}-${ww}`, () => new THREE.CylinderGeometry(r * 0.68, r * 0.68, ww * 0.82, lo ? 12 : 24).rotateZ(Math.PI / 2));
  for (const wz of S.wheelZ) for (const sx of [-1, 1]) {
    const front = wz > 0;
    const steer = new THREE.Group();
    steer.position.set(sx * S.wheelX, r, wz * hl);
    const spin = new THREE.Group();
    steer.add(spin);
    const tire = new THREE.Mesh(tireGeo, tireMat); tire.castShadow = cast; spin.add(tire);
    const rim = new THREE.Mesh(rimGeo, [rimSide, rimFace, rimFace]); spin.add(rim);
    // brake disc + caliper (doesn't spin)
    if (!lo) {
      const cal = new THREE.Mesh(cachedGeo('caliper', () => new THREE.BoxGeometry(0.08, 0.16, 0.22)), accentPaint);
      cal.position.set(-sx * 0.05, 0.12, 0); steer.add(cal);
    }
    root.add(steer);
    wheels.push({ spin, steer: front ? steer : null, radius: r });
  }

  return {
    root, body, wheels, brakeMat, headMat, exhausts, underglow,
    dims: { length: S.length, width: 2.05, height: catmull(S.cabin, 0, 3) + S.lift, wheelR: r },
    dispose() { disposables.forEach((m) => m.dispose()); },
  };
}
