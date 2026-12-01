import * as THREE from 'three';
import type { CameraMode } from '@turbo/shared';
import { FLOOR_Y } from '@turbo/shared';

const PRESETS: Record<CameraMode, { dist: number; height: number; fov: number; look: number }> = {
  close: { dist: 7.5, height: 2.4, fov: 68, look: 1.4 },
  standard: { dist: 10.5, height: 3.4, fov: 66, look: 1.6 },
  wide: { dist: 15, height: 5.2, fov: 64, look: 2.0 },
};

/**
 * Third-person chase camera. Follows the car's (smoothed) orientation so it rolls with
 * loops and corkscrews, but eases toward world-up when airborne so stunts don't spin the view.
 */
export class ChaseCamera {
  readonly camera: THREE.PerspectiveCamera;
  mode: CameraMode = 'standard';
  shakeEnabled = true;
  private pos = new THREE.Vector3();
  private fwd = new THREE.Vector3(0, 0, 1);
  private up = new THREE.Vector3(0, 1, 0);
  private shake = 0;
  private initialized = false;
  private dist = 10;
  private fovKick = 0;
  private tmp = new THREE.Vector3();
  private lookTarget = new THREE.Vector3();

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(66, aspect, 0.3, 6000);
  }

  addShake(amount: number) { if (this.shakeEnabled) this.shake = Math.min(1.6, this.shake + amount); }
  reset() { this.initialized = false; }

  update(dt: number, target: { pos: THREE.Vector3; quat: THREE.Quaternion; vel: THREE.Vector3; speed: number; grounded: boolean; boosting: boolean; spinning: boolean }) {
    const p = PRESETS[this.mode];
    const carFwd = this.tmp.set(0, 0, 1).applyQuaternion(target.quat).clone();
    const carUp = new THREE.Vector3(0, 1, 0).applyQuaternion(target.quat);
    // when airborne / spinning, follow the velocity direction and lean toward world up
    let desiredFwd = carFwd;
    let desiredUp = carUp;
    if (!target.grounded || target.spinning) {
      const hv = target.vel.clone();
      if (hv.lengthSq() > 25) desiredFwd = hv.normalize();
      desiredUp = carUp.clone().lerp(new THREE.Vector3(0, 1, 0), target.grounded ? 0.4 : 0.85).normalize();
    }
    if (!this.initialized) {
      this.fwd.copy(desiredFwd); this.up.copy(desiredUp); this.dist = p.dist;
      this.pos.copy(target.pos).addScaledVector(this.fwd, -p.dist).addScaledVector(this.up, p.height);
      this.initialized = true;
    }
    const kF = 1 - Math.exp(-dt * (target.grounded ? 7 : 3));
    const kU = 1 - Math.exp(-dt * (target.grounded ? 5 : 2.2));
    this.fwd.lerp(desiredFwd, kF).normalize();
    this.up.lerp(desiredUp, kU).normalize();
    // re-orthogonalise
    this.up.addScaledVector(this.fwd, -this.up.dot(this.fwd)).normalize();

    const speedK = Math.min(1, Math.abs(target.speed) / 110);
    const wantDist = p.dist * (1 + speedK * 0.32) + (target.boosting ? 1.5 : 0);
    this.dist += (wantDist - this.dist) * (1 - Math.exp(-dt * 3));
    const desired = target.pos.clone().addScaledVector(this.fwd, -this.dist).addScaledVector(this.up, p.height + speedK * 0.6);
    // stiff along the track, softer laterally for a sense of speed
    this.pos.lerp(desired, 1 - Math.exp(-dt * 14));
    if (this.pos.y < FLOOR_Y + 1.2) this.pos.y = FLOOR_Y + 1.2;

    this.lookTarget.copy(target.pos).addScaledVector(this.up, p.look).addScaledVector(this.fwd, 6 + speedK * 6);
    const cam = this.camera;
    cam.position.copy(this.pos);
    if (this.shake > 0) {
      const s = this.shake * 0.35;
      cam.position.add(new THREE.Vector3((Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s));
      this.shake = Math.max(0, this.shake - dt * 2.5);
    }
    cam.up.copy(this.up);
    cam.lookAt(this.lookTarget);
    this.fovKick += ((target.boosting ? 9 : 0) - this.fovKick) * (1 - Math.exp(-dt * 4));
    const fov = p.fov + speedK * 10 + this.fovKick;
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov = fov; cam.updateProjectionMatrix(); }
  }
}

/** Slow cinematic orbit/fly-by camera used in menus and the results screen. */
export class CinematicCamera {
  readonly camera: THREE.PerspectiveCamera;
  private t = 0;
  private shot = 0;
  private shotT = 0;
  private pos = new THREE.Vector3();
  private look = new THREE.Vector3();
  constructor(aspect: number) { this.camera = new THREE.PerspectiveCamera(50, aspect, 0.5, 6000); }
  update(dt: number, target: { pos: THREE.Vector3; quat: THREE.Quaternion }) {
    this.t += dt; this.shotT += dt;
    if (this.shotT > 7) { this.shotT = 0; this.shot = (this.shot + 1) % 4; }
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(target.quat);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(target.quat);
    const right = fwd.clone().cross(up).normalize();
    let desired: THREE.Vector3;
    switch (this.shot) {
      case 0: desired = target.pos.clone().addScaledVector(right, 9).addScaledVector(up, 2.2).addScaledVector(fwd, 3); break; // side tracking
      case 1: desired = target.pos.clone().addScaledVector(fwd, 14).addScaledVector(up, 2).addScaledVector(right, -4); break; // front
      case 2: desired = target.pos.clone().add(new THREE.Vector3(Math.cos(this.t * 0.2) * 40, 30, Math.sin(this.t * 0.2) * 40)); break; // high orbit
      default: desired = target.pos.clone().addScaledVector(fwd, -12).addScaledVector(up, 4); break; // chase
    }
    if (desired.y < 2) desired.y = 2;
    const k = this.shotT < 0.05 ? 1 : 1 - Math.exp(-dt * 3);
    this.pos.lerp(desired, k);
    this.look.lerp(target.pos, this.shotT < 0.05 ? 1 : 1 - Math.exp(-dt * 6));
    this.camera.position.copy(this.pos);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.look);
  }
}
