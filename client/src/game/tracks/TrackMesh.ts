import * as THREE from 'three';
import { TRACK_THICKNESS, FLOOR_Y, type Track } from '@turbo/shared';
import { roadTexture, roadBump, railTexture, chevronTexture, checkerTexture, bannerTexture, canvasTex, radialGlow } from '../scenes/textures';

const RAIL_T = 0.55;
const TILE = 16; // one plastic track piece

const BOOST_COLORS: Record<string, string> = { standard: '#22d3ee', double: '#e879f9', mega: '#ffd400', jump: '#4ade80' };

export interface TrackVisual {
  group: THREE.Group;
  update(dt: number, time: number, items: { pickups: boolean[]; bolts: boolean[]; obstacles: boolean[] }, magnetTargets?: THREE.Vector3[]): void;
  boostMats: THREE.MeshBasicMaterial[];
  pickupObjs: THREE.Object3D[];
  boltObjs: THREE.Object3D[];
  obstacleObjs: THREE.Object3D[];
  dispose(): void;
}

const v = (a: { x: number; y: number; z: number }) => new THREE.Vector3(a.x, a.y, a.z);

/** Build the complete plastic track model from the shared track definition. */
export function buildTrackMesh(track: Track, opts: { color?: string; pillarColor?: string; quality?: 'low' | 'medium' | 'high' } = {}): TrackVisual {
  const color = opts.color ?? track.def.trackColor ?? '#ff7a00';
  const pillarColor = opts.pillarColor ?? track.def.pillarColor ?? '#1d4ed8';
  const group = new THREE.Group();
  group.name = 'track';
  const n = track.n;

  // ---------------- materials ----------------
  const roadMap = roadTexture(color);
  const roadMat = new THREE.MeshPhysicalMaterial({
    map: roadMap, bumpMap: roadBump(), bumpScale: 0.6, roughness: 0.32, metalness: 0.0, clearcoat: 0.7, clearcoatRoughness: 0.18,
  });
  const roadGlass = new THREE.MeshPhysicalMaterial({
    map: roadMap, color: 0xffd0a0, roughness: 0.1, metalness: 0, transparent: true, opacity: 0.55, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false,
  });
  const sideMat = new THREE.MeshPhysicalMaterial({ map: railTexture(color), roughness: 0.38, clearcoat: 0.5, clearcoatRoughness: 0.25, side: THREE.DoubleSide });
  const sideGlass = new THREE.MeshPhysicalMaterial({ color: 0xff9a3c, roughness: 0.1, transparent: true, opacity: 0.45, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false });

  // ---------------- road surface + body ----------------
  const P: THREE.Vector3[] = [], N: THREE.Vector3[] = [], R: THREE.Vector3[] = [];
  for (let i = 0; i < n; i++) { P.push(v(track.p(i))); N.push(v(track.nrm(i))); R.push(v(track.r(i))); }
  const skip = (i: number) => track.gap[i % n] || track.gap[(i + 1) % n];
  const glassAt = (i: number) => !!track.transparent[i % n];

  // road top: 6 columns
  {
    const cols = 7;
    const pos: number[] = [], nor: number[] = [], uv: number[] = [];
    const idxO: number[] = [], idxT: number[] = [];
    for (let i = 0; i <= n; i++) {
      const k = i % n, w = track.width[k] / 2;
      for (let c = 0; c < cols; c++) {
        const t = c / (cols - 1);
        const x = -w + 2 * w * t;
        const p = P[k].clone().addScaledVector(R[k], x).addScaledVector(N[k], 0.02);
        pos.push(p.x, p.y, p.z); nor.push(N[k].x, N[k].y, N[k].z); uv.push(t, (i * 1.0) / TILE);
      }
    }
    for (let i = 0; i < n; i++) {
      if (skip(i)) continue;
      const list = glassAt(i) ? idxT : idxO;
      for (let c = 0; c < cols - 1; c++) {
        const a = i * cols + c, b = a + cols;
        list.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex([...idxO, ...idxT]);
    g.addGroup(0, idxO.length, 0); g.addGroup(idxO.length, idxT.length, 1);
    const m = new THREE.Mesh(g, [roadMat, roadGlass]);
    m.receiveShadow = true; m.castShadow = false;
    group.add(m);
  }
  // body: rails, outer walls, underside (hard-edged strips)
  {
    const pos: number[] = [], uv: number[] = [];
    const idxO: number[] = [], idxT: number[] = [];
    const profile = (k: number): [number, number][] => {
      const w = track.width[k] / 2, rh = Math.max(0.12, track.rails[k]), th = TRACK_THICKNESS;
      return [[w, 0], [w, rh], [w + RAIL_T, rh], [w + RAIL_T, -th], [-(w + RAIL_T), -th], [-(w + RAIL_T), rh], [-w, rh], [-w, 0]];
    };
    let vbase = 0;
    for (let seg = 0; seg < 7; seg++) {
      vbase = pos.length / 3;
      for (let i = 0; i <= n; i++) {
        const k = i % n;
        const pr = profile(k);
        for (const e of [seg, seg + 1]) {
          const [x, y] = pr[e];
          const p = P[k].clone().addScaledVector(R[k], x).addScaledVector(N[k], y);
          pos.push(p.x, p.y, p.z);
          uv.push(e === seg ? 0 : 1, i / TILE);
        }
      }
      for (let i = 0; i < n; i++) {
        if (skip(i)) continue;
        const a = vbase + i * 2, b = a + 2;
        const list = glassAt(i) ? idxT : idxO;
        list.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex([...idxO, ...idxT]);
    g.addGroup(0, idxO.length, 0); g.addGroup(idxO.length, idxT.length, 1);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, [sideMat, sideGlass]);
    m.castShadow = true; m.receiveShadow = true;
    group.add(m);
  }
  // split-path median island
  {
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i < n; i++) {
      if (track.split[i] < 0.4 || track.split[(i + 1) % n] < 0.4) continue;
      const quad = (x0: number, y0: number, x1: number, y1: number) => {
        const base = pos.length / 3;
        for (const k of [i, (i + 1) % n]) {
          const s = track.split[k];
          for (const [x, y] of [[x0 * s, y0], [x1 * s, y1]]) {
            const p = P[k].clone().addScaledVector(R[k], x).addScaledVector(N[k], y);
            pos.push(p.x, p.y, p.z);
          }
        }
        idx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
      };
      quad(-1, 0, -1, 1.6); quad(-1, 1.6, 1, 1.6); quad(1, 1.6, 1, 0);
    }
    if (pos.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx); g.computeVertexNormals();
      const m = new THREE.Mesh(g, new THREE.MeshPhysicalMaterial({ color: 0x1e3a8a, roughness: 0.35, clearcoat: 0.6, side: THREE.DoubleSide }));
      m.castShadow = true; m.receiveShadow = true;
      group.add(m);
    }
  }

  // ---------------- connector clips at every track piece joint ----------------
  {
    const clipGeo = new THREE.BoxGeometry(RAIL_T + 0.35, 1, 0.7);
    const clipMat = new THREE.MeshStandardMaterial({ color: 0x1e40af, roughness: 0.35, metalness: 0.2 });
    const count = Math.floor(n / TILE) * 2;
    const inst = new THREE.InstancedMesh(clipGeo, clipMat, count);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), basis = new THREE.Matrix4();
    let c = 0;
    for (let i = 0; i < n; i += TILE) {
      if (track.gap[i] || c >= count) continue;
      const k = i;
      const w = track.width[k] / 2, rh = Math.max(0.12, track.rails[k]);
      const T = v(track.t(k));
      basis.makeBasis(R[k], N[k], T); q.setFromRotationMatrix(basis);
      for (const side of [-1, 1]) {
        const p = P[k].clone().addScaledVector(R[k], side * (w + RAIL_T / 2)).addScaledVector(N[k], (rh - TRACK_THICKNESS) / 2);
        m4.compose(p, q, new THREE.Vector3(1, rh + TRACK_THICKNESS + 0.2, 1));
        inst.setMatrixAt(c++, m4);
      }
    }
    inst.count = c;
    inst.castShadow = true;
    group.add(inst);
  }

  // ---------------- support pillars ----------------
  {
    const spots: { top: THREE.Vector3; h: number; q: THREE.Quaternion }[] = [];
    const occupied = (x: number, z: number, yTop: number, self: number) => {
      // is any other part of the track directly under this point?
      for (let j = 0; j < n; j += 2) {
        if (Math.abs(j - self) < 30 || Math.abs(j - self) > n - 30) continue;
        const pj = P[j];
        if (pj.y > yTop - 1 || pj.y < FLOOR_Y) continue;
        const dx = pj.x - x, dz = pj.z - z;
        if (dx * dx + dz * dz < (track.width[j] / 2 + 2.5) ** 2) return true;
      }
      return false;
    };
    for (let i = 0; i < n; i += 26) {
      if (track.gap[i] || N[i].y < 0.75) continue;
      const bottom = P[i].clone().addScaledVector(N[i], -TRACK_THICKNESS);
      const h = bottom.y - FLOOR_Y;
      if (h < 2.5) continue;
      if (occupied(bottom.x, bottom.z, bottom.y, i)) continue;
      const yaw = Math.atan2(track.T[i * 3], track.T[i * 3 + 2]);
      spots.push({ top: bottom, h, q: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw) });
    }
    const pilMat = new THREE.MeshStandardMaterial({ color: pillarColor, roughness: 0.35, metalness: 0.25 });
    const capMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5, metalness: 0.4 });
    const pilGeo = new THREE.CylinderGeometry(0.75, 0.9, 1, 14).translate(0, -0.5, 0);
    const cradleGeo = new THREE.BoxGeometry(5, 0.7, 2).translate(0, -0.35, 0);
    const baseGeo = new THREE.CylinderGeometry(2.4, 2.8, 0.6, 18).translate(0, 0.3, 0);
    const pil = new THREE.InstancedMesh(pilGeo, pilMat, spots.length);
    const cradle = new THREE.InstancedMesh(cradleGeo, capMat, spots.length);
    const base = new THREE.InstancedMesh(baseGeo, capMat, spots.length);
    const m4 = new THREE.Matrix4();
    spots.forEach((s, i) => {
      pil.setMatrixAt(i, m4.compose(s.top, s.q, new THREE.Vector3(1, s.h, 1)));
      cradle.setMatrixAt(i, m4.compose(s.top, s.q, new THREE.Vector3(1, 1, 1)));
      base.setMatrixAt(i, m4.compose(new THREE.Vector3(s.top.x, FLOOR_Y, s.top.z), s.q, new THREE.Vector3(1, 1, 1)));
    });
    for (const m of [pil, cradle, base]) { m.castShadow = true; m.receiveShadow = true; group.add(m); }
  }

  // ---------------- loop / corkscrew support frames ----------------
  {
    const frameMat = new THREE.MeshStandardMaterial({ color: pillarColor, roughness: 0.4, metalness: 0.3 });
    for (const sec of track.sections) {
      if (sec.kind !== 'loop' && sec.kind !== 'corkscrew') continue;
      const len = track.deltaS(sec.s0, sec.s1);
      const steps = sec.kind === 'loop' ? 8 : 10;
      for (let k = 1; k < steps; k++) {
        const s = sec.s0 + (len * k) / steps;
        const f = track.frame(s);
        // strut from the outside of the track (opposite the normal) down to the floor if the piece is high & inverted-ish
        const outer = v(f.p).addScaledVector(v(f.n), -TRACK_THICKNESS);
        if (f.n.y > 0.3) continue;
        const foot = new THREE.Vector3(outer.x, FLOOR_Y, outer.z);
        const lenS = outer.distanceTo(foot);
        if (lenS < 3) continue;
        const g = new THREE.CylinderGeometry(0.35, 0.5, lenS, 10);
        const m = new THREE.Mesh(g, frameMat);
        m.position.copy(outer).add(foot).multiplyScalar(0.5);
        m.castShadow = true;
        group.add(m);
      }
    }
  }

  // ---------------- boosters ----------------
  const boostMats: THREE.MeshBasicMaterial[] = [];
  for (const b of track.boosters) {
    const len = track.deltaS(b.s0, b.s1);
    const steps = Math.max(2, Math.ceil(len));
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let k = 0; k <= steps; k++) {
      const f = track.frame(b.s0 + (len * k) / steps);
      for (const [x, u] of [[b.d - b.half, 0], [b.d + b.half, 1]] as [number, number][]) {
        const p = v(f.p).addScaledVector(v(f.r), x).addScaledVector(v(f.n), 0.07);
        pos.push(p.x, p.y, p.z); uv.push(u, (k / steps) * (len / (b.half * 2)) * 1.0);
      }
      if (k < steps) { const a = k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    const col = BOOST_COLORS[b.type];
    const mat = new THREE.MeshBasicMaterial({ map: chevronTexture(col).clone(), color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    mat.map!.wrapS = mat.map!.wrapT = THREE.RepeatWrapping;
    mat.map!.needsUpdate = true;
    boostMats.push(mat);
    const m = new THREE.Mesh(g, mat);
    m.renderOrder = 2;
    group.add(m);
    // glowing base plate
    const base = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.35, depthWrite: false }));
    base.renderOrder = 1;
    group.add(base);
  }

  // ---------------- checkpoints + start/finish ----------------
  for (const cp of track.checkpoints) {
    const f = track.frame(cp.s);
    const T = v(f.t), Nn = v(f.n), Rr = v(f.r);
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(Rr, Nn, T));
    const w = f.width / 2 + RAIL_T + 0.6;
    const gate = new THREE.Group();
    gate.position.copy(v(f.p)); gate.quaternion.copy(q);
    if (cp.kind === 'air') {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(11, 0.55, 12, 48), new THREE.MeshStandardMaterial({ color: 0xffd400, emissive: 0xffaa00, emissiveIntensity: 1.6 }));
      ring.position.y = 5;
      gate.add(ring);
      const inner = new THREE.Mesh(new THREE.CircleGeometry(10.5, 48), new THREE.MeshBasicMaterial({ color: 0xffd400, transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false }));
      inner.position.y = 5; gate.add(inner);
    } else {
      const finish = cp.kind === 'finish';
      const postMat = new THREE.MeshStandardMaterial({ color: finish ? 0x111827 : 0x1e3a8a, roughness: 0.4, metalness: 0.4 });
      const H = finish ? 11 : 8;
      for (const sx of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(1.1, H, 1.1), postMat);
        post.position.set(sx * w, H / 2, 0); post.castShadow = true; gate.add(post);
      }
      const beamMat = finish
        ? new THREE.MeshStandardMaterial({ map: bannerTexture('FINISH', 'TURBO TRACKS', '#0b0d12', '#ff9a1f'), emissive: 0xffffff, emissiveMap: bannerTexture('FINISH', 'TURBO TRACKS', '#0b0d12', '#ff9a1f'), emissiveIntensity: 0.55 })
        : new THREE.MeshStandardMaterial({ map: cpSign(), emissive: 0xffffff, emissiveMap: cpSign(), emissiveIntensity: 0.6 });
      const beam = new THREE.Mesh(new THREE.BoxGeometry(w * 2 + 1.1, finish ? 3.2 : 1.6, 0.8), [postMat, postMat, postMat, postMat, beamMat, beamMat]);
      beam.position.y = H - (finish ? 1.6 : 0.8);
      beam.castShadow = true;
      gate.add(beam);
      if (finish) {
        const line = new THREE.Mesh(new THREE.PlaneGeometry(f.width, 2.4), new THREE.MeshStandardMaterial({ map: checkerTexture(), roughness: 0.5 }));
        (line.material as THREE.MeshStandardMaterial).map!.repeat.set(f.width / 4, 1);
        line.rotation.x = -Math.PI / 2; line.position.y = 0.05; gate.add(line);
        // start lights
        for (let k = 0; k < 5; k++) {
          const l = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 8), new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0xff2200, emissiveIntensity: 0 }));
          l.position.set(-3.2 + k * 1.6, H - 4.0, 0.1); l.name = `startLight${k}`; gate.add(l);
        }
      }
    }
    gate.name = `cp-${cp.kind}`;
    group.add(gate);
  }

  // ---------------- collectibles ----------------
  const pickupObjs: THREE.Object3D[] = [];
  const cellGeo = new THREE.OctahedronGeometry(0.9, 0);
  const shellGeo = new THREE.IcosahedronGeometry(1.6, 1);
  const glowTex = radialGlow('#ffd400');
  for (const p of track.pickups) {
    const f = track.frame(p.s);
    const obj = new THREE.Group();
    obj.position.copy(v(track.worldPos(p.s, p.d, 1.6)));
    obj.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(v(f.r), v(f.n), v(f.t)));
    const core = new THREE.Mesh(cellGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xff6a00, emissiveIntensity: 1.5, metalness: 0.3, roughness: 0.2 }));
    const shell = new THREE.Mesh(shellGeo, new THREE.MeshPhysicalMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.32, roughness: 0.05, clearcoat: 1, depthWrite: false }));
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffa040, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.scale.setScalar(5);
    core.name = 'core';
    obj.add(core, shell, glow);
    group.add(obj);
    pickupObjs.push(obj);
  }
  const boltObjs: THREE.Object3D[] = [];
  const nutGeo = new THREE.CylinderGeometry(0.75, 0.75, 0.45, 6).rotateX(Math.PI / 2);
  const boltMat = new THREE.MeshStandardMaterial({ color: 0xffc83d, metalness: 1, roughness: 0.22, emissive: 0x6b4500, emissiveIntensity: 0.6 });
  for (const p of track.bolts) {
    const obj = new THREE.Mesh(nutGeo, boltMat);
    obj.position.copy(v(track.worldPos(p.s, p.d, 1.5)));
    obj.castShadow = true;
    group.add(obj);
    boltObjs.push(obj);
  }
  const obstacleObjs: THREE.Object3D[] = [];
  for (const [i, p] of track.obstacles.entries()) {
    const f = track.frame(p.s);
    const block = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.2, 2.2), toyBlockMaterials(i));
    block.position.copy(v(track.worldPos(p.s, p.d, 1.1)));
    block.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(v(f.r), v(f.n), v(f.t)));
    block.rotateY(0.4 * i);
    block.castShadow = true; block.receiveShadow = true;
    group.add(block);
    obstacleObjs.push(block);
  }

  const startLights = group.getObjectByName('cp-finish');
  const tmp = new THREE.Vector3();
  return {
    group, boostMats, pickupObjs, boltObjs, obstacleObjs,
    update(dt, time, items, magnetTargets) {
      for (const m of boostMats) m.map!.offset.y -= dt * 2.6;
      pickupObjs.forEach((o, i) => {
        o.visible = items.pickups[i] ?? true;
        const core = o.getObjectByName('core')!;
        core.rotation.y += dt * 2.2; core.rotation.x += dt * 1.1;
        const s = 1 + Math.sin(time * 4 + i) * 0.08;
        core.scale.setScalar(s);
        ((core as THREE.Mesh).material as THREE.MeshStandardMaterial).emissive.setHSL((time * 0.15 + i * 0.07) % 1, 1, 0.5);
      });
      boltObjs.forEach((o, i) => {
        const active = items.bolts[i] ?? true;
        o.visible = active;
        o.rotation.y += dt * 3;
        if (active && magnetTargets?.length) {
          // magnet: bolts drift toward nearby magnet users
          const base = v(track.worldPos(track.bolts[i].s, track.bolts[i].d, 1.5));
          let pulled = false;
          for (const t of magnetTargets) {
            const d = t.distanceTo(base);
            if (d < 20) { tmp.copy(t).sub(base).multiplyScalar(Math.max(0, 1 - d / 20) * 0.8); o.position.copy(base).add(tmp); pulled = true; break; }
          }
          if (!pulled) o.position.copy(base);
        }
      });
      obstacleObjs.forEach((o, i) => { o.visible = items.obstacles[i] ?? true; });
      void startLights;
    },
    dispose() {
      group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
        mats.forEach((x) => x.dispose());
      });
    },
  };
}

/** Light up the start lights (0..5 lit, 6 = all green). */
export function setStartLights(group: THREE.Group, lit: number) {
  const g = group.getObjectByName('cp-finish');
  if (!g) return;
  for (let k = 0; k < 5; k++) {
    const l = g.getObjectByName(`startLight${k}`) as THREE.Mesh | undefined;
    if (!l) continue;
    const m = l.material as THREE.MeshStandardMaterial;
    if (lit >= 6) { m.emissive.set(0x22ff44); m.emissiveIntensity = 3; }
    else { m.emissive.set(0xff2200); m.emissiveIntensity = k < lit ? 3 : 0; }
  }
}

function cpSign() {
  return canvasTex('cp-sign', 512, 64, (g, w, h) => {
    g.fillStyle = '#1e3a8a'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffd400';
    for (let x = -40; x < w; x += 40) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 20, 0); g.lineTo(x + 34, 0); g.lineTo(x + 14, h); g.fill(); }
    g.fillStyle = '#0b0d12'; g.fillRect(w * 0.25, 6, w * 0.5, h - 12);
    g.fillStyle = '#ffd400'; g.font = 'italic 900 36px "Russo One", Impact'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('CHECKPOINT', w / 2, h / 2 + 2);
  }, { repeat: false });
}

const BLOCK_COLORS = ['#ef4444', '#3b82f6', '#22c55e', '#eab308', '#a855f7'];
function toyBlockMaterials(i: number) {
  const letters = 'TURBOTRACKS';
  return Array.from({ length: 6 }, (_, f) => {
    const col = BLOCK_COLORS[(i + f) % BLOCK_COLORS.length];
    const ch = letters[(i * 3 + f) % letters.length];
    const tex = canvasTex(`block-${col}-${ch}`, 128, 128, (g, w, h) => {
      g.fillStyle = '#f3e3c3'; g.fillRect(0, 0, w, h);
      g.fillStyle = col; g.fillRect(10, 10, w - 20, h - 20);
      g.fillStyle = '#fff'; g.font = '900 80px "Russo One", Impact'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, w / 2, h / 2 + 4);
    }, { repeat: false });
    return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 });
  });
}
