import * as THREE from 'three';
import type { CarCustomization, CarId } from '@turbo/shared';
import { buildCar, type CarRig } from './CarModel';
import { labelTexture, blobShadow, radialGlow } from '../scenes/textures';
import type { Effects } from '../effects/Particles';

export interface CarVisual {
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
  vel: THREE.Vector3;
  speed: number;
  steer: number;
  throttle: number;
  grounded: boolean;
  nitro: boolean;
  braking: boolean;
  drifting: boolean;
  driftDir: number;
  crashed: boolean;
  shield: boolean;
  boost: boolean;
  turbo: boolean;
  invuln: boolean;
  magnet: boolean;
  slow: boolean;
  spinAngle: number;
}

export const emptyVisual = (): CarVisual => ({
  pos: new THREE.Vector3(), quat: new THREE.Quaternion(), vel: new THREE.Vector3(), speed: 0, steer: 0, throttle: 0, grounded: true,
  nitro: false, braking: false, drifting: false, driftDir: 0, crashed: false, shield: false, boost: false, turbo: false, invuln: false, magnet: false, slow: false, spinAngle: 0,
});

/** Renders one racer: model, wheel spin/steer, lights, flames, shield, smoke, name tag. */
export class CarView {
  readonly root = new THREE.Group();
  readonly rig: CarRig;
  private wheelAngle = 0;
  private shieldMesh: THREE.Mesh;
  private magnetMesh: THREE.Mesh;
  private flames: THREE.Mesh[] = [];
  private label: THREE.Sprite | null = null;
  private shadow: THREE.Mesh;
  private smokeAcc = 0;
  private flameAcc = 0;
  private bob = 0;
  readonly color: string;
  ghost = false;

  constructor(carId: CarId, custom: CarCustomization, opts: { name?: string; bot?: boolean; showLabel?: boolean; ghost?: boolean; lod?: 'high' | 'low' } = {}) {
    this.color = custom.paint;
    this.rig = buildCar(carId, custom, { shadows: !opts.ghost, lod: opts.lod });
    this.root.add(this.rig.root);
    // nitro flames
    const flameGeo = new THREE.ConeGeometry(0.16, 1.4, 10, 1, true).translate(0, -0.7, 0).rotateX(-Math.PI / 2);
    const flameMat = new THREE.MeshBasicMaterial({ color: 0x66ccff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, map: radialGlow('#9fe7ff') });
    for (const e of this.rig.exhausts) { const f = new THREE.Mesh(flameGeo, flameMat); f.position.copy(e); f.visible = false; this.rig.body.add(f); this.flames.push(f); }
    // shield bubble
    this.shieldMesh = new THREE.Mesh(new THREE.SphereGeometry(3.1, 24, 16), new THREE.ShaderMaterial({
      uniforms: { t: { value: 0 }, color: { value: new THREE.Color(0x38bdf8) } },
      vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
      fragmentShader: 'uniform float t; uniform vec3 color; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - abs(dot(vN, vV)), 2.5); float hex = 0.5 + 0.5*sin(t*6.0 + vN.y*20.0); gl_FragColor = vec4(color, f*0.9 + hex*0.05); }',
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.shieldMesh.position.y = 0.9; this.shieldMesh.scale.set(0.85, 0.6, 1.2); this.shieldMesh.visible = false;
    this.root.add(this.shieldMesh);
    this.magnetMesh = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.12, 8, 40).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.magnetMesh.position.y = 0.3; this.magnetMesh.visible = false;
    this.root.add(this.magnetMesh);
    // contact shadow
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 5.2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blobShadow(), transparent: true, depthWrite: false, opacity: 0.8 }));
    this.shadow.position.y = 0.03; this.shadow.renderOrder = 1;
    this.root.add(this.shadow);
    if (opts.showLabel && opts.name) {
      this.label = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture(opts.name, opts.bot ? 'BOT' : '', this.color), depthTest: true, transparent: true }));
      this.label.scale.set(3.4, 1.27, 1);
      this.label.position.y = 3.0;
      this.root.add(this.label);
    }
    if (opts.ghost) this.makeGhost();
  }

  private makeGhost() {
    this.ghost = true;
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || o === this.shadow) return;
      const mat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.28, depthWrite: false, blending: THREE.AdditiveBlending });
      m.material = mat;
      m.castShadow = false;
    });
    this.shadow.visible = false;
  }

  private labelOn = true;
  setLabelVisible(v: boolean) { this.labelOn = v; if (this.label) this.label.visible = v; }

  update(dt: number, s: CarVisual, fx: Effects | null, time: number, near: boolean, camPos?: THREE.Vector3) {
    this.root.position.copy(s.pos);
    const camD = camPos ? camPos.distanceTo(s.pos) : 99;
    if (this.label) this.label.visible = this.labelOn && camD > 16 && camD < 140;
    this.root.quaternion.copy(s.quat);
    // wheels
    this.wheelAngle += (s.speed * dt) / this.rig.dims.wheelR;
    for (const w of this.rig.wheels) {
      w.spin.rotation.x = this.wheelAngle;
      if (w.steer) w.steer.rotation.y = -s.steer * 0.42;
    }
    // body roll / squat
    this.bob += dt;
    const rollTarget = s.grounded ? -s.steer * Math.min(1, Math.abs(s.speed) / 60) * 0.05 + (s.drifting ? -s.driftDir * 0.06 : 0) : 0;
    this.rig.body.rotation.z += (rollTarget - this.rig.body.rotation.z) * Math.min(1, dt * 8);
    const pitchTarget = s.braking ? 0.03 : s.throttle > 0.5 && s.speed < 40 ? -0.025 : 0;
    this.rig.body.rotation.x += (pitchTarget - this.rig.body.rotation.x) * Math.min(1, dt * 6);
    this.rig.body.position.y = Math.sin(this.bob * 30) * 0.008 * Math.min(1, Math.abs(s.speed) / 30);
    // lights
    this.rig.brakeMat.emissiveIntensity = s.braking ? 5 : 1.1;
    // invulnerability blink
    this.root.visible = (!(s.invuln && Math.floor(time * 12) % 2 === 0) || this.ghost) && camD > 3.2;
    this.shadow.visible = s.grounded && !this.ghost;
    // nitro flames
    const flaming = s.nitro || s.turbo || s.boost;
    for (const f of this.flames) {
      f.visible = flaming;
      if (flaming) { const k = 0.8 + Math.random() * 0.5; f.scale.set(k, k, (s.nitro || s.turbo ? 1.5 : 0.9) * k); }
    }
    this.shieldMesh.visible = s.shield;
    if (s.shield) (this.shieldMesh.material as THREE.ShaderMaterial).uniforms.t.value = time;
    this.magnetMesh.visible = s.magnet;
    if (s.magnet) { this.magnetMesh.rotation.y += dt * 4; const k = 1 + Math.sin(time * 8) * 0.1; this.magnetMesh.scale.set(k, 1, k); }
    if (this.rig.underglow) (this.rig.underglow.material as THREE.MeshBasicMaterial).opacity = 0.35 + Math.sin(time * 5) * 0.15;

    if (!fx || this.ghost || !near) return;
    // particles in world space
    const back = new THREE.Vector3(0, 0, -1).applyQuaternion(s.quat);
    if (flaming) {
      this.flameAcc += dt;
      while (this.flameAcc > 0.016) {
        this.flameAcc -= 0.016;
        for (const e of this.rig.exhausts) fx.flame(e.clone().applyQuaternion(s.quat).add(s.pos), back, s.turbo ? 0xff6a00 : s.nitro ? 0x4fd1ff : 0xff4fd8);
      }
    }
    if (s.grounded && (s.drifting || (Math.abs(s.steer) > 0.8 && Math.abs(s.speed) > 60) || s.crashed || (s.braking && s.speed > 40))) {
      this.smokeAcc += dt * (s.drifting ? 40 : 18);
      while (this.smokeAcc > 1) {
        this.smokeAcc -= 1;
        const w = this.rig.wheels[Math.floor(Math.random() * 2)];
        const p = w.spin.getWorldPosition(new THREE.Vector3());
        fx.smoke(p.addScaledVector(new THREE.Vector3(0, -1, 0).applyQuaternion(s.quat), 0.3), s.vel, 1, s.drifting && s.driftDir ? 0xf1f5f9 : 0xcbd5e1);
      }
    }
    if (s.slow && Math.random() < 0.3) fx.sparks(s.pos.clone().add(new THREE.Vector3(0, 1, 0)), 1, 0xa78bfa, 4);
  }

  dispose() {
    this.rig.dispose();
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && this.ghost) (m.material as THREE.Material).dispose();
    });
  }
}
