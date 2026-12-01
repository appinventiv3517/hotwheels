/** Fully synthesized WebAudio sound: engines, drifting, nitro, one-shots and a procedural music loop. */
export class AudioEngine {
  private static inst: AudioEngine | null = null;
  static get(): AudioEngine { return (this.inst ??= new AudioEngine()); }

  ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private engineBus!: GainNode;
  private musicBus!: GainNode;
  private noiseBuf!: AudioBuffer;
  private eng: { o1: OscillatorNode; o2: OscillatorNode; f: BiquadFilterNode; g: GainNode } | null = null;
  private opp: { o1: OscillatorNode; f: BiquadFilterNode; g: GainNode } | null = null;
  private drift: { g: GainNode; f: BiquadFilterNode } | null = null;
  private nitro: { g: GainNode } | null = null;
  private wind: { g: GainNode; f: BiquadFilterNode } | null = null;
  private vols = { master: 0.8, sfx: 0.9, music: 0.45, engine: 0.7 };
  private musicOn = false;
  private musicTimer: number | null = null;
  private nextBeat = 0;
  private beat = 0;
  private musicMode: 'menu' | 'race' = 'menu';

  /** Must be called from a user gesture (autoplay policy). */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      this.ctx = ctx;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.ratio.value = 4;
      this.master = ctx.createGain(); this.master.connect(comp); comp.connect(ctx.destination);
      this.sfx = ctx.createGain(); this.sfx.connect(this.master);
      this.engineBus = ctx.createGain(); this.engineBus.connect(this.master);
      this.musicBus = ctx.createGain(); this.musicBus.connect(this.master);
      this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.applyVolumes();
      if (this.musicOn) this.startMusicLoop();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setVolumes(v: Partial<typeof this.vols>) { Object.assign(this.vols, v); this.applyVolumes(); }
  private applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.vols.master, t, 0.05);
    this.sfx.gain.setTargetAtTime(this.vols.sfx, t, 0.05);
    this.engineBus.gain.setTargetAtTime(this.vols.engine * 0.5, t, 0.05);
    this.musicBus.gain.setTargetAtTime(this.vols.music * 0.32, t, 0.05);
  }

  private noise(loop = true) { const s = this.ctx!.createBufferSource(); s.buffer = this.noiseBuf; s.loop = loop; return s; }

  // ---------------- continuous voices ----------------
  startEngine() {
    if (!this.ctx || this.eng) return;
    const c = this.ctx;
    const o1 = c.createOscillator(); o1.type = 'sawtooth';
    const o2 = c.createOscillator(); o2.type = 'square';
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 3;
    const g = c.createGain(); g.gain.value = 0;
    const g2 = c.createGain(); g2.gain.value = 0.35;
    o1.connect(f); o2.connect(g2); g2.connect(f); f.connect(g); g.connect(this.engineBus);
    o1.start(); o2.start();
    this.eng = { o1, o2, f, g };
    const oo = c.createOscillator(); oo.type = 'sawtooth';
    const of = c.createBiquadFilter(); of.type = 'lowpass'; of.frequency.value = 700;
    const og = c.createGain(); og.gain.value = 0;
    oo.connect(of); of.connect(og); og.connect(this.engineBus); oo.start();
    this.opp = { o1: oo, f: of, g: og };
    // drift screech
    const dn = this.noise(); const df = c.createBiquadFilter(); df.type = 'bandpass'; df.frequency.value = 2400; df.Q.value = 8;
    const dg = c.createGain(); dg.gain.value = 0; dn.connect(df); df.connect(dg); dg.connect(this.sfx); dn.start();
    this.drift = { g: dg, f: df };
    // nitro roar
    const nn = this.noise(); const nf = c.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 900; nf.Q.value = 0.7;
    const ng = c.createGain(); ng.gain.value = 0; nn.connect(nf); nf.connect(ng); ng.connect(this.sfx); nn.start();
    this.nitro = { g: ng };
    // wind
    const wn = this.noise(); const wf = c.createBiquadFilter(); wf.type = 'lowpass'; wf.frequency.value = 400;
    const wg = c.createGain(); wg.gain.value = 0; wn.connect(wf); wf.connect(wg); wg.connect(this.sfx); wn.start();
    this.wind = { g: wg, f: wf };
  }

  stopEngine() {
    if (!this.ctx) return;
    for (const v of [this.eng?.g, this.opp?.g, this.drift?.g, this.nitro?.g, this.wind?.g]) v?.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    const old = [this.eng?.o1, this.eng?.o2, this.opp?.o1];
    setTimeout(() => old.forEach((o) => { try { o?.stop(); } catch { /* */ } }), 300);
    this.eng = null; this.opp = null; this.drift = null; this.nitro = null; this.wind = null;
  }

  updateEngine(o: { speed: number; throttle: number; drifting: number; nitro: boolean; airborne: boolean; oppDist: number; oppSpeed: number }) {
    if (!this.ctx || !this.eng) return;
    const t = this.ctx.currentTime;
    const sp = Math.min(1.4, Math.abs(o.speed) / 100);
    // fake gearbox: 5 gears
    const gear = Math.min(4, Math.floor(sp * 4.2));
    const inGear = sp * 4.2 - gear;
    const rpm = 0.25 + inGear * 0.75 * 0.8 + gear * 0.04 + o.throttle * 0.08 + (o.airborne ? o.throttle * 0.3 : 0);
    const base = 55 + rpm * 150;
    this.eng.o1.frequency.setTargetAtTime(base, t, 0.04);
    this.eng.o2.frequency.setTargetAtTime(base * 0.5, t, 0.04);
    this.eng.f.frequency.setTargetAtTime(500 + rpm * 2200 + o.throttle * 600, t, 0.05);
    this.eng.g.gain.setTargetAtTime(0.14 + o.throttle * 0.12, t, 0.05);
    this.drift!.g.gain.setTargetAtTime(o.drifting * 0.22, t, 0.04);
    this.drift!.f.frequency.setTargetAtTime(2000 + sp * 800, t, 0.1);
    this.nitro!.g.gain.setTargetAtTime(o.nitro ? 0.22 : 0, t, 0.05);
    this.wind!.g.gain.setTargetAtTime(sp * sp * 0.12, t, 0.1);
    this.wind!.f.frequency.setTargetAtTime(300 + sp * 900, t, 0.1);
    const near = Math.max(0, 1 - o.oppDist / 40);
    this.opp!.o1.frequency.setTargetAtTime(60 + Math.min(1.3, o.oppSpeed / 100) * 160, t, 0.05);
    this.opp!.g.gain.setTargetAtTime(near * near * 0.12, t, 0.08);
  }

  // ---------------- one-shots ----------------
  private tone(freq: number, dur: number, type: OscillatorType = 'sine', vol = 0.3, slideTo?: number, delay = 0) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + delay;
    const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.sfx); o.start(t); o.stop(t + dur + 0.05);
  }
  private burst(dur: number, freq: number, vol = 0.4, type: BiquadFilterType = 'lowpass', sweepTo?: number) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const n = this.noise(false);
    const f = c.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    n.connect(f); f.connect(g); g.connect(this.sfx); n.start(t); n.stop(t + dur + 0.05);
  }

  play(name: string, intensity = 1) {
    if (!this.ctx) return;
    switch (name) {
      case 'boost': this.burst(0.7, 400, 0.45, 'bandpass', 3500); this.tone(220, 0.5, 'sawtooth', 0.12, 880); break;
      case 'nitro': this.burst(0.4, 300, 0.35, 'bandpass', 2000); break;
      case 'hit': this.burst(0.25, 1800, Math.min(0.6, 0.15 + intensity * 0.012)); this.tone(90, 0.2, 'sine', 0.35, 40); break;
      case 'wall': this.burst(0.18, 2500, Math.min(0.4, 0.1 + intensity * 0.01), 'highpass'); break;
      case 'jump': this.burst(0.5, 300, 0.25, 'bandpass', 1500); break;
      case 'land': this.tone(110, 0.25, 'sine', Math.min(0.6, 0.2 + intensity * 0.02), 45); this.burst(0.2, 600, 0.25); break;
      case 'crash': this.burst(0.7, 1200, 0.6, 'lowpass', 200); this.tone(70, 0.5, 'square', 0.25, 30); break;
      case 'respawn': this.tone(440, 0.15, 'triangle', 0.2, 880); this.tone(880, 0.2, 'triangle', 0.18, 1320, 0.12); break;
      case 'count': this.tone(520, 0.25, 'square', 0.18); break;
      case 'go': this.tone(1040, 0.6, 'square', 0.22); this.tone(1560, 0.6, 'sine', 0.12); break;
      case 'checkpoint': this.tone(988, 0.12, 'triangle', 0.2); this.tone(1318, 0.2, 'triangle', 0.2, undefined, 0.08); break;
      case 'lap': [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.25, 'triangle', 0.22, undefined, i * 0.09)); break;
      case 'finish': [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.35, i % 2 ? 'square' : 'triangle', 0.18, undefined, i * 0.12)); break;
      case 'pickup': [880, 1175, 1568].forEach((f, i) => this.tone(f, 0.15, 'sine', 0.2, undefined, i * 0.05)); break;
      case 'bolt': this.tone(1760, 0.12, 'sine', 0.15); this.tone(2637, 0.15, 'sine', 0.1, undefined, 0.04); break;
      case 'use': this.tone(330, 0.3, 'sawtooth', 0.15, 990); break;
      case 'shockwave': this.tone(80, 0.8, 'sine', 0.6, 30); this.burst(0.8, 800, 0.5, 'lowpass', 100); break;
      case 'shield': this.tone(660, 0.4, 'sine', 0.2, 1320); break;
      case 'stunt': [784, 988, 1318].forEach((f, i) => this.tone(f, 0.18, 'square', 0.12, undefined, i * 0.07)); break;
      case 'drift': this.tone(600, 0.25, 'sawtooth', 0.12, 1200); break;
      case 'overtake': this.tone(660, 0.12, 'triangle', 0.14); this.tone(990, 0.16, 'triangle', 0.14, undefined, 0.08); break;
      case 'click': this.tone(900, 0.05, 'square', 0.08); break;
      case 'hover': this.tone(1400, 0.03, 'sine', 0.04); break;
      case 'obstacle': this.tone(300, 0.15, 'square', 0.2, 120); this.burst(0.2, 900, 0.3); break;
    }
  }

  // ---------------- procedural music ----------------
  music(on: boolean, mode: 'menu' | 'race' = 'menu') {
    this.musicOn = on;
    this.musicMode = mode;
    if (on && this.ctx) this.startMusicLoop();
    if (!on && this.musicTimer) { clearInterval(this.musicTimer); this.musicTimer = null; }
  }
  private startMusicLoop() {
    if (this.musicTimer || !this.ctx) return;
    this.nextBeat = this.ctx.currentTime + 0.1;
    this.musicTimer = window.setInterval(() => this.schedule(), 50);
  }
  private schedule() {
    const c = this.ctx!;
    const bpm = this.musicMode === 'race' ? 132 : 112;
    const step = 60 / bpm / 2; // eighth notes
    const roots = [45, 45, 41, 43]; // A, A, F, G (midi)
    while (this.nextBeat < c.currentTime + 0.2) {
      const t = this.nextBeat, b = this.beat;
      const bar = Math.floor(b / 8) % 4;
      const root = roots[bar];
      const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
      // bass
      if (b % 2 === 0) this.note(hz(root - 12 + (b % 8 === 6 ? 12 : 0)), step * 1.6, 'sawtooth', 0.22, t, 500);
      // arpeggio
      const arp = [0, 7, 12, 15, 12, 7, 3, 7];
      if (this.musicMode === 'race' || bar % 2 === 1) this.note(hz(root + 12 + arp[b % 8]), step * 0.9, 'square', 0.06, t, 2200);
      // drums
      if (b % 4 === 0) this.kick(t);
      if (b % 4 === 2) this.snare(t);
      this.hat(t, b % 2 ? 0.03 : 0.05);
      this.nextBeat += step;
      this.beat++;
    }
  }
  private note(f: number, dur: number, type: OscillatorType, vol: number, t: number, cutoff: number) {
    const c = this.ctx!;
    const o = c.createOscillator(); o.type = type; o.frequency.value = f;
    const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = cutoff;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(fl); fl.connect(g); g.connect(this.musicBus); o.start(t); o.stop(t + dur + 0.05);
  }
  private kick(t: number) {
    const c = this.ctx!; const o = c.createOscillator(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.15);
    const g = c.createGain(); g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    o.connect(g); g.connect(this.musicBus); o.start(t); o.stop(t + 0.25);
  }
  private snare(t: number) {
    const c = this.ctx!; const n = this.noise(false); const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1500;
    const g = c.createGain(); g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    n.connect(f); f.connect(g); g.connect(this.musicBus); n.start(t); n.stop(t + 0.2);
  }
  private hat(t: number, vol: number) {
    const c = this.ctx!; const n = this.noise(false); const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000;
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    n.connect(f); f.connect(g); g.connect(this.musicBus); n.start(t); n.stop(t + 0.08);
  }
}
