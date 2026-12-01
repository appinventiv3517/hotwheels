import { DEFAULT_TRACK_WIDTH, GRAVITY, RAIL_HEIGHT } from '../constants';
import {
  type Vec3, v3, vadd, vsub, vscale, vaddScaled, vdot, vcross, vnorm, vlen, vrotate, vorthoNorm, clamp,
  smoothstep, smootherstep,
} from '../math/vec';
import type { TrackDef, SegmentDef, Booster, Checkpoint, TrackItem, Section, SectionKind } from './types';

export const DS = 1.0; // resample spacing (world units)

interface RawPt { p: Vec3; up: Vec3; bank: number; seg: number }

export interface Frame {
  p: Vec3; t: Vec3; n: Vec3; r: Vec3;
  width: number; split: number; rails: number;
  gap: boolean; inverted: boolean; kLat: number; kN: number; bank: number;
}

const fwdOf = (h: number): Vec3 => v3(Math.sin(h), 0, Math.cos(h));
const leftOf = (h: number): Vec3 => v3(Math.cos(h), 0, -Math.sin(h));

/** Track = closed 3D centreline with a full orientation frame at every sample. */
export class Track {
  readonly def: TrackDef;
  readonly n: number;
  readonly length: number;
  readonly P: Float64Array; readonly T: Float64Array; readonly N: Float64Array; readonly R: Float64Array;
  readonly width: Float64Array; readonly split: Float64Array; readonly rails: Float64Array;
  readonly bank: Float64Array; readonly kLat: Float64Array; readonly kN: Float64Array;
  readonly gap: Uint8Array; readonly inverted: Uint8Array; readonly safe: Uint8Array;
  readonly transparent: Uint8Array; readonly segIdx: Int16Array;
  readonly boosters: Booster[] = [];
  readonly checkpoints: Checkpoint[] = [];
  readonly pickups: TrackItem[] = [];
  readonly bolts: TrackItem[] = [];
  readonly obstacles: TrackItem[] = [];
  readonly sections: Section[] = [];
  /** AI helpers */
  readonly speedLimit: Float64Array;
  readonly racingLine: Float64Array;
  readonly bounds = { minX: 0, maxX: 0, minY: 0, maxY: 0, minZ: 0, maxZ: 0 };

  constructor(def: TrackDef) {
    this.def = def;
    const built = buildRaw(def);
    // ---- resample uniformly ----
    const raw = built.pts;
    const cum: number[] = [0];
    for (let i = 1; i < raw.length; i++) cum.push(cum[i - 1] + vlen(vsub(raw[i].p, raw[i - 1].p)));
    const closing = vlen(vsub(raw[0].p, raw[raw.length - 1].p));
    const total = cum[cum.length - 1] + closing;
    const n = Math.round(total / DS);
    this.n = n;
    this.length = n * DS;
    const scale = total / this.length;
    const rot = Math.round(def.finishAt / DS); // sample index that becomes s = 0
    this.P = new Float64Array(n * 3); this.T = new Float64Array(n * 3);
    this.N = new Float64Array(n * 3); this.R = new Float64Array(n * 3);
    this.width = new Float64Array(n); this.split = new Float64Array(n); this.rails = new Float64Array(n);
    this.bank = new Float64Array(n); this.kLat = new Float64Array(n); this.kN = new Float64Array(n);
    this.gap = new Uint8Array(n); this.inverted = new Uint8Array(n); this.safe = new Uint8Array(n);
    this.transparent = new Uint8Array(n); this.segIdx = new Int16Array(n);
    this.speedLimit = new Float64Array(n); this.racingLine = new Float64Array(n);

    const ups: Vec3[] = new Array(n);
    const rawW = new Float64Array(n), rawSplit = new Float64Array(n);
    let j = 0;
    for (let k = 0; k < n; k++) {
      const i = (k - rot + n) % n; // destination index
      const target = k * DS * scale;
      while (j < raw.length - 1 && cum[j + 1] < target) j++;
      const a = raw[j];
      const b = j + 1 < raw.length ? raw[j + 1] : raw[0];
      const segLen = (j + 1 < raw.length ? cum[j + 1] : total) - cum[j];
      const f = segLen > 1e-9 ? clamp((target - cum[j]) / segLen, 0, 1) : 0;
      const p = vaddScaled(a.p, vsub(b.p, a.p), f);
      this.P[i * 3] = p.x; this.P[i * 3 + 1] = p.y; this.P[i * 3 + 2] = p.z;
      ups[i] = vnorm(vaddScaled(a.up, vsub(b.up, a.up), f));
      this.bank[i] = a.bank + (b.bank - a.bank) * f;
      const seg = f < 0.5 ? a.seg : b.seg;
      this.segIdx[i] = seg;
    }
    const sOfBuild = (b: number) => ((b / scale - rot * DS) % this.length + this.length) % this.length;
    this.buildFeatures(def, built, sOfBuild, scale);
    for (let i = 0; i < n; i++) {
      const sg = this.segIdx[i];
      const segDef = sg >= 0 ? def.segments[sg] : undefined;
      const baseW = segDef?.width ?? def.width ?? DEFAULT_TRACK_WIDTH;
      let splitHalf = 0;
      if (segDef?.split) {
        const sBuild = ((i + rot) % n) * DS * scale; // build-order distance
        const t = (sBuild - built.segStart[sg]) / Math.max(1, built.segEnd[sg] - built.segStart[sg]);
        splitHalf = segDef.split * smoothstep(t / 0.18) * smoothstep((1 - t) / 0.18);
      }
      rawSplit[i] = splitHalf;
      rawW[i] = baseW + splitHalf * 2;
      const rails = segDef?.rails ?? 'normal';
      this.rails[i] = rails === 'none' ? 0 : rails === 'low' ? 0.55 : RAIL_HEIGHT;
      this.transparent[i] = segDef?.transparent ? 1 : 0;
      this.gap[i] = built.gapFlags.has(sg) && this.inGap(built, sg, i, rot, scale) ? 1 : 0;
      this.inverted[i] = segDef && (segDef.type === 'loop' || segDef.type === 'corkscrew') ? 1 : 0;
    }
    // smooth width & split (circular moving average)
    const smooth = (src: Float64Array, dst: Float64Array, rad: number) => {
      for (let i = 0; i < n; i++) {
        let acc = 0;
        for (let k = -rad; k <= rad; k++) acc += src[(i + k + n) % n];
        dst[i] = acc / (rad * 2 + 1);
      }
    };
    smooth(rawW, this.width, 12);
    smooth(rawSplit, this.split, 4);
    for (let i = 0; i < n; i++) if (rawSplit[i] === 0) this.split[i] = 0;
    // ---- frames ----
    for (let i = 0; i < n; i++) {
      const a = this.p(i - 1), b = this.p(i + 1);
      const t = vnorm(vsub(b, a));
      let nn = vorthoNorm(ups[i], t);
      nn = vrotate(nn, t, this.bank[i]);
      const r = vcross(t, nn);
      this.T.set([t.x, t.y, t.z], i * 3);
      this.N.set([nn.x, nn.y, nn.z], i * 3);
      this.R.set([r.x, r.y, r.z], i * 3);
    }
    for (let i = 0; i < n; i++) {
      const ta = this.t(i - 1), tb = this.t(i + 1);
      const dt = vscale(vsub(tb, ta), 1 / (2 * DS));
      this.kLat[i] = vdot(dt, this.r(i));
      this.kN[i] = vdot(dt, this.nrm(i));
    }
    // ---- safety (respawn) flags ----
    const unsafe = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      if (this.gap[i] || this.inverted[i] || this.N[i * 3 + 1] < 0.88 || this.width[i] < 9 || this.split[i] > 0.5) unsafe[i] = 1;
    }
    for (let i = 0; i < n; i++) {
      let ok = !unsafe[i];
      if (ok) for (let k = 1; k <= 55 && ok; k++) if (unsafe[(i + k) % n]) ok = false; // too close before a hazard
      if (ok) for (let k = 1; k <= 12 && ok; k++) if (unsafe[(i - k + n) % n]) ok = false;
      this.safe[i] = ok ? 1 : 0;
    }
    // bounds
    const bb = this.bounds;
    bb.minX = bb.minY = bb.minZ = Infinity; bb.maxX = bb.maxY = bb.maxZ = -Infinity;
    for (let i = 0; i < n; i++) {
      const x = this.P[i * 3], y = this.P[i * 3 + 1], z = this.P[i * 3 + 2];
      bb.minX = Math.min(bb.minX, x); bb.maxX = Math.max(bb.maxX, x);
      bb.minY = Math.min(bb.minY, y); bb.maxY = Math.max(bb.maxY, y);
      bb.minZ = Math.min(bb.minZ, z); bb.maxZ = Math.max(bb.maxZ, z);
    }
    this.computeAi();
  }

  private inGap(built: RawBuild, sg: number, i: number, rot: number, scale: number): boolean {
    const sBuild = ((i + rot) % this.n) * DS * scale;
    const g = built.gaps.find((x) => x.seg === sg);
    return !!g && sBuild >= g.b0 && sBuild <= g.b1;
  }

  private buildFeatures(def: TrackDef, built: RawBuild, sOf: (b: number) => number, _scale: number) {
    const L = this.length;
    this.checkpoints.push({ s: 0, kind: 'finish' });
    def.segments.forEach((seg, sg) => {
      const b0 = built.segStart[sg], b1 = built.segEnd[sg];
      const len = b1 - b0;
      const at = (f: number) => sOf(b0 + len * f);
      const w = seg.width ?? def.width;
      if (seg.checkpoint) this.checkpoints.push({ s: at(0), kind: 'normal' });
      if (seg.type === 'jump' && seg.midCheckpoint) {
        const g = built.gaps.find((x) => x.seg === sg)!;
        this.checkpoints.push({ s: sOf((g.b0 + g.b1) / 2), kind: 'air' });
      }
      for (const b of seg.boosters ?? []) {
        const s0 = at(b.at);
        const bl = b.length ?? (b.type === 'mega' ? 26 : b.type === 'double' ? 20 : 14);
        this.boosters.push({ s0, s1: (s0 + bl) % L, d: b.d ?? 0, half: (b.width ?? (b.type === 'mega' || b.type === 'jump' ? w - 2 : 6)) / 2, type: b.type });
      }
      for (const f of seg.items ?? []) {
        const s = at(f);
        for (let k = 0; k < 5; k++) this.pickups.push({ s, d: (k - 2) * (w - 4) / 4.5 });
      }
      for (const bl of seg.bolts ?? []) {
        for (let k = 0; k < bl.count; k++) {
          const f = bl.from + (bl.to - bl.from) * (bl.count === 1 ? 0.5 : k / (bl.count - 1));
          this.bolts.push({ s: at(f), d: bl.d ?? 0 });
        }
      }
      for (const o of seg.obstacles ?? []) this.obstacles.push({ s: at(o.at), d: o.d });
      const kind: SectionKind = seg.kind ?? (seg.type === 'curve' ? ((seg.bank ?? 0) > 8 ? 'banked' : 'curve') : seg.split ? 'split' : seg.type);
      this.sections.push({ s0: at(0), s1: at(1), kind, label: seg.label ?? kind });
    });
    this.sections.push({ s0: sOf(built.closeStart), s1: sOf(built.total), kind: 'close', label: 'Final stretch' });
    this.checkpoints.sort((a, b) => a.s - b.s);
    // drop checkpoints too close to each other
    for (let i = this.checkpoints.length - 1; i > 0; i--) {
      if (this.checkpoints[i].s - this.checkpoints[i - 1].s < 20) this.checkpoints.splice(i, 1);
    }
    if (L - this.checkpoints[this.checkpoints.length - 1].s < 20 && this.checkpoints.length > 1) this.checkpoints.pop();
  }

  /** Precompute AI racing line & comfortable speed per sample. */
  private computeAi() {
    const n = this.n;
    const raw = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      // look at curvature in a window ahead/behind to bias to inside of corners
      let k = 0;
      for (let o = -25; o <= 25; o += 5) k += this.kLat[(i + o + n) % n];
      k /= 11;
      const half = this.width[i] / 2 - 2.6;
      raw[i] = clamp(-Math.sign(k) * Math.min(1, Math.abs(k) * 60) * half, -half, half);
      if (this.split[i] > 0.5) raw[i] = (this.split[i] + (this.width[i] / 2 - this.split[i]) / 2) * (raw[i] >= 0 ? 1 : -1);
    }
    for (let i = 0; i < n; i++) {
      let acc = 0;
      for (let o = -15; o <= 15; o++) acc += raw[(i + o + n) % n];
      this.racingLine[i] = acc / 31;
      if (this.split[i] > 0.5) this.racingLine[i] = raw[i];
    }
    for (let i = 0; i < n; i++) {
      const k = Math.abs(this.kLat[i]);
      const bank = Math.abs(this.bank[i]);
      // car turning capability (see sim/car.ts steerRate), solve k*v <= w(v)
      let lim = 140;
      if (k > 1e-4) {
        for (let v = 20; v <= 140; v += 2) {
          const w = steerCapability(v, 1) * (1 + 0.8 * Math.sin(bank));
          if (k * v > w) { lim = v - 2; break; }
        }
      }
      this.speedLimit[i] = Math.max(24, lim);
    }
  }

  // ---------- accessors ----------
  wrapIndex(i: number): number { return ((i % this.n) + this.n) % this.n; }
  wrapS(s: number): number { return ((s % this.length) + this.length) % this.length; }
  /** Signed shortest distance from a to b along the loop. */
  deltaS(a: number, b: number): number {
    let d = (b - a) % this.length;
    if (d > this.length / 2) d -= this.length;
    if (d < -this.length / 2) d += this.length;
    return d;
  }
  p(i: number): Vec3 { i = this.wrapIndex(i) * 3; return v3(this.P[i], this.P[i + 1], this.P[i + 2]); }
  t(i: number): Vec3 { i = this.wrapIndex(i) * 3; return v3(this.T[i], this.T[i + 1], this.T[i + 2]); }
  nrm(i: number): Vec3 { i = this.wrapIndex(i) * 3; return v3(this.N[i], this.N[i + 1], this.N[i + 2]); }
  r(i: number): Vec3 { i = this.wrapIndex(i) * 3; return v3(this.R[i], this.R[i + 1], this.R[i + 2]); }
  indexAt(s: number): number { return this.wrapIndex(Math.round(s / DS)); }

  /** Interpolated frame at arc-length s. */
  frame(s: number): Frame {
    s = this.wrapS(s);
    const f = s / DS;
    const i0 = Math.floor(f) % this.n, i1 = (i0 + 1) % this.n;
    const u = f - Math.floor(f);
    const lerp3 = (A: Float64Array) => v3(
      A[i0 * 3] + (A[i1 * 3] - A[i0 * 3]) * u,
      A[i0 * 3 + 1] + (A[i1 * 3 + 1] - A[i0 * 3 + 1]) * u,
      A[i0 * 3 + 2] + (A[i1 * 3 + 2] - A[i0 * 3 + 2]) * u,
    );
    const t = vnorm(lerp3(this.T));
    const nn = vorthoNorm(lerp3(this.N), t);
    const ic = u < 0.5 ? i0 : i1;
    return {
      p: lerp3(this.P), t, n: nn, r: vcross(t, nn),
      width: this.width[i0] + (this.width[i1] - this.width[i0]) * u,
      split: this.split[i0] + (this.split[i1] - this.split[i0]) * u,
      rails: Math.min(this.rails[i0], this.rails[i1]),
      gap: !!this.gap[ic], inverted: !!this.inverted[ic],
      kLat: this.kLat[i0] + (this.kLat[i1] - this.kLat[i0]) * u,
      kN: this.kN[i0] + (this.kN[i1] - this.kN[i0]) * u,
      bank: this.bank[ic],
    };
  }

  worldPos(s: number, d: number, h = 0): Vec3 {
    const f = this.frame(s);
    return vaddScaled(vaddScaled(f.p, f.r, d), f.n, h);
  }

  /** Project a world position onto the track near sGuess. */
  localize(pos: Vec3, sGuess: number): { s: number; lat: number; h: number } {
    let s = sGuess;
    for (let it = 0; it < 5; it++) {
      const f = this.frame(s);
      const along = vdot(vsub(pos, f.p), f.t);
      s += clamp(along, -25, 25);
      if (Math.abs(along) < 0.01) break;
    }
    s = this.wrapS(s);
    const f = this.frame(s);
    const rel = vsub(pos, f.p);
    return { s, lat: vdot(rel, f.r), h: vdot(rel, f.n) };
  }

  sectionAt(s: number): Section | undefined {
    s = this.wrapS(s);
    return this.sections.find((x) => (x.s0 <= x.s1 ? s >= x.s0 && s < x.s1 : s >= x.s0 || s < x.s1));
  }
}

export const steerCapability = (v: number, handling: number): number =>
  handling * (2.5 - 1.15 * clamp(Math.abs(v) / 85, 0, 1));

// =====================================================================
// Raw procedural construction (turtle + parametric segment generators)
// =====================================================================
interface RawBuild {
  pts: RawPt[];
  segStart: number[]; // build-order arc distance
  segEnd: number[];
  gaps: { seg: number; b0: number; b1: number }[];
  gapFlags: Set<number>;
  closeStart: number;
  total: number;
}

function buildRaw(def: TrackDef): RawBuild {
  const pts: RawPt[] = [];
  const segStart: number[] = [], segEnd: number[] = [];
  const gaps: { seg: number; b0: number; b1: number }[] = [];
  let P = v3(def.start.x, def.start.y, def.start.z);
  let h = def.start.heading;
  let dist = 0;
  const STEP = 0.5;
  const UP = v3(0, 1, 0);
  const push = (p: Vec3, up: Vec3, bank: number, seg: number) => {
    if (pts.length) dist += vlen(vsub(p, pts[pts.length - 1].p));
    pts.push({ p, up, bank, seg });
  };

  def.segments.forEach((seg, sg) => {
    segStart.push(dist);
    const first = pts.length === 0;
    const startK = first ? 0 : 1; // avoid duplicating the joint point
    switch (seg.type) {
      case 'straight': {
        const nSteps = Math.max(2, Math.ceil(seg.length / STEP));
        const f = fwdOf(h);
        const climb = seg.climb ?? 0;
        for (let k = startK; k <= nSteps; k++) {
          const t = k / nSteps;
          const p = vadd(vaddScaled(P, f, seg.length * t), v3(0, climb * smootherstep(t), 0));
          push(p, UP, 0, sg);
        }
        P = pts[pts.length - 1].p;
        break;
      }
      case 'curve':
      case 'spiral': {
        const angleDeg = seg.type === 'curve' ? seg.angle : 360 * seg.turns * (seg.dir ?? 1);
        const A = (angleDeg * Math.PI) / 180;
        const L = seg.radius * Math.abs(A);
        const nSteps = Math.max(4, Math.ceil(L / (STEP * 0.5)));
        const climb = seg.climb ?? 0;
        const bankMax = ((seg.bank ?? 0) * Math.PI) / 180;
        // curvature profile with eased entry/exit
        const prof = (t: number) => smoothstep(t / 0.2) * smoothstep((1 - t) / 0.2);
        let norm = 0;
        for (let k = 0; k < nSteps; k++) norm += prof((k + 0.5) / nSteps);
        let head = h;
        let cur = { x: P.x, z: P.z };
        const y0 = P.y;
        for (let k = 0; k <= nSteps; k++) {
          const t = k / nSteps;
          if (k > 0) {
            const w = prof((k - 0.5) / nSteps) / norm;
            const hm = head + (A * w) / 2;
            cur = { x: cur.x + Math.sin(hm) * (L / nSteps), z: cur.z + Math.cos(hm) * (L / nSteps) };
            head += A * w;
          }
          if (k < startK) continue;
          const bank = -Math.sign(A) * bankMax * prof(t);
          if (k % 2 === 0 || k === nSteps) push(v3(cur.x, y0 + climb * smootherstep(t), cur.z), UP, bank, sg);
        }
        h = h + A;
        P = pts[pts.length - 1].p;
        break;
      }
      case 'loop': {
        const r = seg.radius, shift = seg.shift ?? 19;
        const F = fwdOf(h), Rt = vscale(leftOf(h), -1);
        const L = 2 * Math.PI * r;
        const nSteps = Math.ceil(L / STEP);
        for (let k = startK; k <= nSteps; k++) {
          const t = k / nSteps;
          const th = 2 * Math.PI * t;
          const p = vadd(P, vadd(vadd(vscale(F, r * Math.sin(th)), vscale(UP, r * (1 - Math.cos(th)))), vscale(Rt, shift * smootherstep(t))));
          const up = vadd(vscale(UP, Math.cos(th)), vscale(F, -Math.sin(th)));
          push(p, up, 0, sg);
        }
        P = pts[pts.length - 1].p;
        break;
      }
      case 'corkscrew': {
        const r = seg.radius, L = seg.length, dir = seg.dir ?? 1;
        const F = fwdOf(h), Rt = vscale(leftOf(h), -1);
        const nSteps = Math.ceil((L + seg.turns * 2 * Math.PI * r) / STEP);
        for (let k = startK; k <= nSteps; k++) {
          const t = k / nSteps;
          const th = 2 * Math.PI * seg.turns * smootherstep(t);
          const off = vadd(vscale(UP, (1 - Math.cos(th)) * r), vscale(Rt, dir * Math.sin(th) * r));
          const p = vadd(vaddScaled(P, F, L * t), off);
          const up = vsub(vscale(UP, Math.cos(th)), vscale(Rt, dir * Math.sin(th)));
          push(p, up, 0, sg);
        }
        P = pts[pts.length - 1].p;
        break;
      }
      case 'jump': {
        const F = fwdOf(h);
        const ta = Math.tan((seg.rampAngle * Math.PI) / 180);
        const ca = Math.cos((seg.rampAngle * Math.PI) / 180);
        const Lr = seg.rampLength;
        const hr = (Lr * ta) / 2;
        const v0 = seg.designSpeed;
        const nR = Math.ceil(Lr / STEP);
        for (let k = startK; k <= nR; k++) {
          const x = (Lr * k) / nR;
          push(vadd(vaddScaled(P, F, x), v3(0, (x * x * ta) / (2 * Lr), 0)), UP, 0, sg);
        }
        const gStartDist = dist;
        const G = seg.gap;
        const nG = Math.ceil(G / STEP);
        const yAt = (x: number) => hr + x * ta - (GRAVITY * x * x) / (2 * v0 * v0 * ca * ca);
        for (let k = 1; k <= nG; k++) {
          const x = (G * k) / nG;
          push(vadd(vaddScaled(P, F, Lr + x), v3(0, yAt(x), 0)), UP, 0, sg);
        }
        gaps.push({ seg: sg, b0: gStartDist + 0.5, b1: dist - 0.5 });
        const m0 = ta - (GRAVITY * G) / (v0 * v0 * ca * ca);
        const yG = yAt(G);
        const Ll = seg.landingLength;
        const nL = Math.ceil(Ll / STEP);
        for (let k = 1; k <= nL; k++) {
          const x = (Ll * k) / nL;
          const y = yG + m0 * x - (m0 * x * x) / (2 * Ll);
          push(vadd(vaddScaled(P, F, Lr + G + x), v3(0, y, 0)), UP, 0, sg);
        }
        P = pts[pts.length - 1].p;
        break;
      }
    }
    segEnd.push(dist);
  });

  // ---- automatic closing segment (cubic Hermite back to the start) ----
  const closeStart = dist;
  const S = v3(def.start.x, def.start.y, def.start.z);
  const f0 = fwdOf(h), f1 = fwdOf(def.start.heading);
  const chord = vlen(vsub(S, P));
  const m = chord * 1.1;
  const steps = Math.max(8, Math.ceil((chord * 1.3) / STEP));
  for (let k = 1; k < steps; k++) {
    const t = k / steps;
    const t2 = t * t, t3 = t2 * t;
    const h00 = 2 * t3 - 3 * t2 + 1, h10 = t3 - 2 * t2 + t, h01 = -2 * t3 + 3 * t2, h11 = t3 - t2;
    const p = v3(
      h00 * P.x + h10 * m * f0.x + h01 * S.x + h11 * m * f1.x,
      P.y + (S.y - P.y) * smootherstep(t),
      h00 * P.z + h10 * m * f0.z + h01 * S.z + h11 * m * f1.z,
    );
    push(p, UP, 0, -1);
  }
  const total = dist + vlen(vsub(S, pts[pts.length - 1].p));
  // auto-bank the closing section from its curvature
  const cs = pts.findIndex((q) => q.seg === -1);
  if (cs >= 0) {
    for (let k = cs; k < pts.length; k++) {
      const a = pts[Math.max(cs, k - 6)].p, b = pts[k].p, c = pts[Math.min(pts.length - 1, k + 6)].p;
      const d1 = vnorm(vsub(b, a)), d2 = vnorm(vsub(c, b));
      const turn = vcross(d1, d2).y; // + = left
      const fade = Math.min(1, (k - cs) / 30, (pts.length - 1 - k) / 30);
      pts[k].bank = clamp(-turn * 6, -0.35, 0.35) * Math.max(0, fade);
    }
  }
  return { pts, segStart, segEnd, gaps, gapFlags: new Set(gaps.map((g) => g.seg)), closeStart, total };
}

/** Cache built tracks (construction is deterministic). */
const cache = new Map<string, Track>();
export function getTrack(def: TrackDef): Track {
  let t = cache.get(def.id);
  if (!t) { t = new Track(def); cache.set(def.id, t); }
  return t;
}
