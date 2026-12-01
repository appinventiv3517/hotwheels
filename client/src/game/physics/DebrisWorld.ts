import * as THREE from 'three';
import type { Track } from '@turbo/shared';
import { RAPIER_MODULE as R, rapierReady } from './rapier';

interface Piece { body: InstanceType<typeof R.RigidBody>; life: number; slot: number; scale: number }
interface Block { body: InstanceType<typeof R.RigidBody>; mesh: THREE.Object3D; life: number }

/**
 * Client-side Rapier rigid-body world for cosmetic physics: crash debris, knocked-over toy blocks
 * and tumbling crashed cars. Collides with the floor, environment props and the real track surface.
 */
export class DebrisWorld {
  private world: InstanceType<typeof R.World> | null = null;
  private pieces: Piece[] = [];
  private blocks: Block[] = [];
  private cars = new Map<number, InstanceType<typeof R.RigidBody>>();
  readonly mesh: THREE.InstancedMesh;
  private free: number[] = [];
  private m4 = new THREE.Matrix4();
  readonly group = new THREE.Group();
  private colors = [0xff7a00, 0xffd400, 0xe5e7eb, 0x1d4ed8, 0x111111];

  constructor(track: Track, statics: { pos: THREE.Vector3; half: THREE.Vector3 }[]) {
    const cap = 160;
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.3 }), cap);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    for (let i = 0; i < cap; i++) { this.free.push(i); this.mesh.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0)); this.mesh.setColorAt(i, new THREE.Color(0xffffff)); }
    this.group.add(this.mesh);
    if (!rapierReady()) return;
    const w = new R.World({ x: 0, y: -32, z: 0 });
    this.world = w;
    w.createCollider(R.ColliderDesc.cuboid(5000, 1, 5000).setTranslation(0, -1, 0).setFriction(0.8).setRestitution(0.2));
    for (const s of statics) w.createCollider(R.ColliderDesc.cuboid(s.half.x, s.half.y, s.half.z).setTranslation(s.pos.x, s.pos.y, s.pos.z));
    // track surface as a triangle mesh so debris can bounce along the road
    const verts: number[] = [], idx: number[] = [];
    const step = 2;
    let row = 0;
    for (let i = 0; i <= track.n; i += step) {
      const k = i % track.n;
      const p = track.p(k), r = track.r(k), half = track.width[k] / 2 + 0.5;
      verts.push(p.x - r.x * half, p.y - r.y * half, p.z - r.z * half, p.x + r.x * half, p.y + r.y * half, p.z + r.z * half);
      if (row > 0 && !track.gap[k] && !track.gap[(k - step + track.n) % track.n]) {
        const a = (row - 1) * 2, b = row * 2;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
      row++;
    }
    w.createCollider(R.ColliderDesc.trimesh(new Float32Array(verts), new Uint32Array(idx)).setFriction(0.6));
  }

  /** Burst of plastic shards. */
  shatter(p: THREE.Vector3, vel: THREE.Vector3, n = 10) {
    if (!this.world) return;
    for (let k = 0; k < n; k++) {
      let slot = this.free.pop();
      if (slot === undefined) { const old = this.pieces.shift(); if (!old) return; this.world.removeRigidBody(old.body); slot = old.slot; }
      const sc = 0.25 + Math.random() * 0.45;
      const body = this.world.createRigidBody(R.RigidBodyDesc.dynamic()
        .setTranslation(p.x + (Math.random() - 0.5) * 2, p.y + 1 + Math.random(), p.z + (Math.random() - 0.5) * 2)
        .setLinvel(vel.x * 0.5 + (Math.random() - 0.5) * 16, Math.abs(vel.y) * 0.3 + 6 + Math.random() * 10, vel.z * 0.5 + (Math.random() - 0.5) * 16)
        .setAngvel({ x: Math.random() * 20 - 10, y: Math.random() * 20 - 10, z: Math.random() * 20 - 10 }));
      this.world.createCollider(R.ColliderDesc.cuboid(sc / 2, sc / 2, sc / 2).setRestitution(0.4).setDensity(0.5), body);
      this.mesh.setColorAt(slot, new THREE.Color(this.colors[k % this.colors.length]));
      this.pieces.push({ body, life: 4 + Math.random() * 2, slot, scale: sc });
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  /** Knock a toy-block obstacle flying (a visual clone is simulated). */
  knock(source: THREE.Object3D, carVel: THREE.Vector3) {
    if (!this.world) return;
    const mesh = source.clone();
    mesh.visible = true;
    this.group.add(mesh);
    const p = source.getWorldPosition(new THREE.Vector3());
    const body = this.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(p.x, p.y + 0.5, p.z)
      .setLinvel(carVel.x * 0.9, 10 + Math.abs(carVel.length()) * 0.15, carVel.z * 0.9)
      .setAngvel({ x: Math.random() * 12 - 6, y: Math.random() * 12 - 6, z: Math.random() * 12 - 6 }));
    this.world.createCollider(R.ColliderDesc.cuboid(1.1, 1.1, 1.1).setRestitution(0.35).setDensity(0.3), body);
    this.blocks.push({ body, mesh, life: 7 });
  }

  /** A crashed car becomes a tumbling rigid body until it respawns. */
  carCrash(idx: number, pos: THREE.Vector3, quat: THREE.Quaternion, vel: THREE.Vector3) {
    if (!this.world || this.cars.has(idx)) return;
    const body = this.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(pos.x, pos.y + 0.6, pos.z).setRotation(quat)
      .setLinvel(vel.x, vel.y, vel.z).setAngvel({ x: (Math.random() - 0.5) * 8, y: (Math.random() - 0.5) * 6, z: (Math.random() - 0.5) * 8 }));
    this.world.createCollider(R.ColliderDesc.cuboid(1.0, 0.55, 2.1).setTranslation(0, 0.55, 0).setRestitution(0.3).setFriction(0.7).setDensity(1), body);
    this.cars.set(idx, body);
  }
  carPose(idx: number, outPos: THREE.Vector3, outQuat: THREE.Quaternion): boolean {
    const b = this.cars.get(idx);
    if (!b) return false;
    const t = b.translation(), r = b.rotation();
    outPos.set(t.x, t.y, t.z); outQuat.set(r.x, r.y, r.z, r.w);
    return true;
  }
  carRelease(idx: number) {
    const b = this.cars.get(idx);
    if (b && this.world) this.world.removeRigidBody(b);
    this.cars.delete(idx);
  }

  update(dt: number) {
    if (!this.world) return;
    this.world.timestep = Math.min(1 / 30, dt);
    this.world.step();
    for (let i = this.pieces.length - 1; i >= 0; i--) {
      const pc = this.pieces[i];
      pc.life -= dt;
      if (pc.life <= 0) {
        this.world.removeRigidBody(pc.body);
        this.mesh.setMatrixAt(pc.slot, this.m4.makeScale(0, 0, 0));
        this.free.push(pc.slot);
        this.pieces.splice(i, 1);
        continue;
      }
      const t = pc.body.translation(), r = pc.body.rotation();
      const s = pc.scale * Math.min(1, pc.life);
      this.m4.compose(new THREE.Vector3(t.x, t.y, t.z), new THREE.Quaternion(r.x, r.y, r.z, r.w), new THREE.Vector3(s, s, s));
      this.mesh.setMatrixAt(pc.slot, this.m4);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    for (let i = this.blocks.length - 1; i >= 0; i--) {
      const b = this.blocks[i];
      b.life -= dt;
      const t = b.body.translation(), r = b.body.rotation();
      b.mesh.position.set(t.x, t.y, t.z); b.mesh.quaternion.set(r.x, r.y, r.z, r.w);
      if (b.life < 1) b.mesh.scale.setScalar(Math.max(0.01, b.life));
      if (b.life <= 0) { this.world.removeRigidBody(b.body); this.group.remove(b.mesh); this.blocks.splice(i, 1); }
    }
  }

  dispose() {
    this.world?.free();
    this.world = null;
    this.blocks.forEach((b) => this.group.remove(b.mesh));
    this.mesh.dispose();
  }
}
