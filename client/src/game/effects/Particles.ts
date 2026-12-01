import * as THREE from 'three';

/** GPU point-sprite particle pool (one per blending mode). */
export class ParticlePool {
  readonly points: THREE.Points;
  private cap: number;
  private pos: Float32Array; private col: Float32Array; private size: Float32Array; private alpha: Float32Array;
  private vel: Float32Array; private life: Float32Array; private max: Float32Array;
  private s0: Float32Array; private s1: Float32Array; private grav: Float32Array; private drag: Float32Array;
  private c0: Float32Array; private c1: Float32Array; private a0: Float32Array;
  private next = 0;
  private geo: THREE.BufferGeometry;

  constructor(cap: number, additive: boolean) {
    this.cap = cap;
    this.pos = new Float32Array(cap * 3); this.col = new Float32Array(cap * 3);
    this.size = new Float32Array(cap); this.alpha = new Float32Array(cap);
    this.vel = new Float32Array(cap * 3); this.life = new Float32Array(cap); this.max = new Float32Array(cap);
    this.s0 = new Float32Array(cap); this.s1 = new Float32Array(cap); this.grav = new Float32Array(cap); this.drag = new Float32Array(cap);
    this.c0 = new Float32Array(cap * 3); this.c1 = new Float32Array(cap * 3); this.a0 = new Float32Array(cap);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo = g;
    const mat = new THREE.ShaderMaterial({
      uniforms: { scale: { value: 600 } },
      vertexShader: `
        attribute float size; attribute float alpha; attribute vec3 color;
        varying float vA; varying vec3 vC; uniform float scale;
        void main() {
          vA = alpha; vC = color;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = min(size * scale / max(0.1, -mv.z), 160.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying float vA; varying vec3 vC;
        void main() {
          vec2 p = gl_PointCoord - 0.5; float d = length(p);
          if (d > 0.5) discard;
          float a = smoothstep(0.5, 0.0, d) * vA;
          gl_FragColor = vec4(vC, a);
        }`,
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 5 : 4;
  }

  setScale(viewportHeight: number) { (this.points.material as THREE.ShaderMaterial).uniforms.scale.value = viewportHeight * 0.55; }

  emit(p: THREE.Vector3, v: THREE.Vector3, o: { life: number; size: [number, number]; color: [THREE.Color, THREE.Color]; alpha?: number; gravity?: number; drag?: number }) {
    const i = this.next; this.next = (this.next + 1) % this.cap;
    this.pos.set([p.x, p.y, p.z], i * 3); this.vel.set([v.x, v.y, v.z], i * 3);
    this.life[i] = o.life; this.max[i] = o.life;
    this.s0[i] = o.size[0]; this.s1[i] = o.size[1];
    this.c0.set([o.color[0].r, o.color[0].g, o.color[0].b], i * 3); this.c1.set([o.color[1].r, o.color[1].g, o.color[1].b], i * 3);
    this.a0[i] = o.alpha ?? 1; this.grav[i] = o.gravity ?? 0; this.drag[i] = o.drag ?? 0;
  }

  update(dt: number) {
    for (let i = 0; i < this.cap; i++) {
      if (this.life[i] <= 0) { if (this.alpha[i] !== 0) { this.alpha[i] = 0; this.size[i] = 0; } continue; }
      this.life[i] -= dt;
      const t = 1 - Math.max(0, this.life[i]) / this.max[i];
      const k = i * 3;
      const dr = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[k] *= dr; this.vel[k + 1] = this.vel[k + 1] * dr - this.grav[i] * dt; this.vel[k + 2] *= dr;
      this.pos[k] += this.vel[k] * dt; this.pos[k + 1] += this.vel[k + 1] * dt; this.pos[k + 2] += this.vel[k + 2] * dt;
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * t;
      this.alpha[i] = this.a0[i] * (t < 0.1 ? t / 0.1 : 1 - (t - 0.1) / 0.9);
      for (let c = 0; c < 3; c++) this.col[k + c] = this.c0[k + c] + (this.c1[k + c] - this.c0[k + c]) * t;
    }
    const a = this.geo.attributes;
    a.position.needsUpdate = true; a.color.needsUpdate = true; (a.size as THREE.BufferAttribute).needsUpdate = true; (a.alpha as THREE.BufferAttribute).needsUpdate = true;
  }
}

const C = (h: string | number) => new THREE.Color(h);
const rv = (s: number) => (Math.random() - 0.5) * s;

/** High-level effects used by the race scene. */
export class Effects {
  readonly add = new ParticlePool(2500, true);
  readonly norm = new ParticlePool(2500, false);
  readonly group = new THREE.Group();
  private tmp = new THREE.Vector3();
  constructor() { this.group.add(this.norm.points, this.add.points); }

  update(dt: number) { this.add.update(dt); this.norm.update(dt); }
  setViewport(h: number) { this.add.setScale(h); this.norm.setScale(h); }

  smoke(p: THREE.Vector3, vel: THREE.Vector3, amount = 1, color = 0xdddddd) {
    for (let k = 0; k < amount; k++) {
      this.norm.emit(this.tmp.copy(p).add(new THREE.Vector3(rv(0.8), rv(0.3), rv(0.8))), vel.clone().multiplyScalar(0.25).add(new THREE.Vector3(rv(2), 1.5 + Math.random() * 2, rv(2))), {
        life: 0.9 + Math.random() * 0.6, size: [0.9, 4.2], color: [C(color), C(0x888888)], alpha: 0.45, drag: 1.4, gravity: -1.2,
      });
    }
  }
  flame(p: THREE.Vector3, back: THREE.Vector3, color = 0x4fd1ff) {
    this.add.emit(p, back.clone().multiplyScalar(8 + Math.random() * 6).add(new THREE.Vector3(rv(1), rv(1), rv(1))), {
      life: 0.18 + Math.random() * 0.12, size: [1.1, 0.2], color: [C(0xffffff), C(color)], alpha: 0.95, drag: 2,
    });
  }
  sparks(p: THREE.Vector3, n = 20, color = 0xffc24a, speed = 18) {
    for (let k = 0; k < n; k++) {
      this.add.emit(p, new THREE.Vector3(rv(speed), Math.random() * speed * 0.7, rv(speed)), {
        life: 0.3 + Math.random() * 0.4, size: [0.45, 0.05], color: [C(0xffffff), C(color)], gravity: 30, drag: 0.5,
      });
    }
  }
  burst(p: THREE.Vector3, color: number, n = 40, speed = 14, size = 1.2) {
    for (let k = 0; k < n; k++) {
      const d = new THREE.Vector3(rv(2), rv(2), rv(2)).normalize().multiplyScalar(speed * (0.5 + Math.random() * 0.5));
      this.add.emit(p, d, { life: 0.5 + Math.random() * 0.4, size: [size, 0.1], color: [C(0xffffff), C(color)], drag: 2.5 });
    }
  }
  dust(p: THREE.Vector3, n = 14) {
    for (let k = 0; k < n; k++) {
      this.norm.emit(p.clone().add(new THREE.Vector3(rv(3), 0, rv(3))), new THREE.Vector3(rv(10), 2 + Math.random() * 5, rv(10)), {
        life: 0.8 + Math.random() * 0.6, size: [1.2, 5], color: [C(0xcbb89a), C(0x8f846f)], alpha: 0.5, drag: 2, gravity: 2,
      });
    }
  }
  ring(p: THREE.Vector3, normal: THREE.Vector3, color: number, radius: number) {
    const a = new THREE.Vector3(1, 0, 0);
    if (Math.abs(normal.dot(a)) > 0.9) a.set(0, 0, 1);
    const u = a.cross(normal).normalize(), w = normal.clone().cross(u);
    for (let k = 0; k < 90; k++) {
      const t = (k / 90) * Math.PI * 2;
      const d = u.clone().multiplyScalar(Math.cos(t)).addScaledVector(w, Math.sin(t));
      this.add.emit(p.clone().addScaledVector(d, 1), d.multiplyScalar(radius * 1.6), { life: 0.6, size: [2.2, 0.4], color: [C(0xffffff), C(color)], drag: 1.2 });
    }
  }
}
