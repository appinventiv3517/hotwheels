import * as THREE from 'three';
import type { Track, ThemeId } from '@turbo/shared';
import {
  concreteTexture, woodTexture, brickWallTexture, cardboardTexture, bannerTexture, paintCanTexture, canvasTex, shade, radialGlow,
} from './textures';

export interface Environment {
  group: THREE.Group;
  sun: THREE.DirectionalLight;
  background: THREE.Color;
  fog: THREE.Fog;
  exposure: number;
  update(dt: number, time: number): void;
  /** static boxes for the client-side Rapier debris world */
  colliders: { pos: THREE.Vector3; half: THREE.Vector3 }[];
}

type Placer = (radius: number, prefer: number[], side?: number, extra?: number) => THREE.Vector3 | null;

function makePlacer(track: Track, taken: { x: number; z: number; r: number }[]): Placer {
  const clear = (x: number, z: number, r: number) => {
    for (let i = 0; i < track.n; i += 3) {
      const dx = track.P[i * 3] - x, dz = track.P[i * 3 + 2] - z;
      const lim = r + track.width[i] / 2 + 6;
      if (dx * dx + dz * dz < lim * lim) return false;
    }
    for (const t of taken) if ((t.x - x) ** 2 + (t.z - z) ** 2 < (t.r + r + 4) ** 2) return false;
    return true;
  };
  return (radius, prefer, side = 1, extra = 10) => {
    for (const s of prefer) {
      const f = track.frame(s);
      const flat = new THREE.Vector3(f.r.x, 0, f.r.z).normalize();
      for (let push = 0; push < 12; push++) {
        for (const sd of [side, -side]) {
          const off = track.width[track.indexAt(s)] / 2 + radius + extra + push * 14;
          const x = f.p.x + flat.x * off * sd, z = f.p.z + flat.z * off * sd;
          if (clear(x, z, radius)) { taken.push({ x, z, r: radius }); return new THREE.Vector3(x, 0, z); }
        }
      }
    }
    return null;
  };
}

const std = (color: string | number, rough = 0.6, metal = 0) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
const shadowed = <T extends THREE.Object3D>(o: T): T => { o.traverse((c) => { if ((c as THREE.Mesh).isMesh) { c.castShadow = true; c.receiveShadow = true; } }); return o; };

export function buildEnvironment(theme: ThemeId, track: Track): Environment {
  switch (theme) {
    case 'bedroom': return bedroom(track);
    case 'neon': return neon(track);
    case 'desert': return desert(track);
    case 'sky': return sky(track);
    default: return garage(track);
  }
}

function roomBounds(track: Track, margin: number) {
  const b = track.bounds;
  return { minX: b.minX - margin, maxX: b.maxX + margin, minZ: b.minZ - margin, maxZ: b.maxZ + margin, cx: (b.minX + b.maxX) / 2, cz: (b.minZ + b.maxZ) / 2 };
}

function baseLights(group: THREE.Group, sky: number, ground: number, hemi: number, sunColor: number, sunInt: number, sunDir: THREE.Vector3) {
  group.add(new THREE.HemisphereLight(sky, ground, hemi));
  const sun = new THREE.DirectionalLight(sunColor, sunInt);
  sun.position.copy(sunDir).multiplyScalar(300);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const cam = sun.shadow.camera;
  cam.left = -110; cam.right = 110; cam.top = 110; cam.bottom = -110; cam.near = 10; cam.far = 900;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.6;
  group.add(sun, sun.target);
  return sun;
}

// =====================================================================
// GARAGE
// =====================================================================
function garage(track: Track): Environment {
  const group = new THREE.Group();
  const colliders: Environment['colliders'] = [];
  const rb = roomBounds(track, 240);
  const W = rb.maxX - rb.minX, D = rb.maxZ - rb.minZ, H = 300;

  // floor
  const ct = concreteTexture().clone(); ct.needsUpdate = true; ct.repeat.set(W / 220, D / 220);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ map: ct, roughness: 0.82, metalness: 0.05 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(rb.cx, 0, rb.cz); floor.receiveShadow = true;
  group.add(floor);
  // painted parking lines + safety stripe
  const lineMat = new THREE.MeshStandardMaterial({ color: 0xf2c200, roughness: 0.7 });
  for (let k = -2; k <= 2; k++) {
    const l = new THREE.Mesh(new THREE.PlaneGeometry(6, D * 0.8), lineMat);
    l.rotation.x = -Math.PI / 2; l.position.set(rb.cx + k * W * 0.2, 0.05, rb.cz); l.receiveShadow = true; group.add(l);
  }
  // walls
  const wt = brickWallTexture('#cfc8b8').clone(); wt.needsUpdate = true;
  const wallMat = (len: number) => { const t = wt.clone(); t.needsUpdate = true; t.repeat.set(len / 160, H / 160); return new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 }); };
  const walls: [number, number, number, number, number][] = [
    [rb.cx, rb.minZ, W, 0, 0], [rb.cx, rb.maxZ, W, Math.PI, 0], [rb.minX, rb.cz, D, Math.PI / 2, 1], [rb.maxX, rb.cz, D, -Math.PI / 2, 1],
  ];
  for (const [x, z, len, ry] of walls) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(len, H), wallMat(len));
    w.position.set(x, H / 2, z); w.rotation.y = ry; w.receiveShadow = true; group.add(w);
    // skirting stripe
    const sk = new THREE.Mesh(new THREE.PlaneGeometry(len, 16), new THREE.MeshStandardMaterial({ color: 0x2b2f38, roughness: 0.7 }));
    sk.position.set(x, 8, z); sk.rotation.y = ry; sk.translateZ(0.5); group.add(sk);
  }
  // garage door on the far wall
  const doorTex = canvasTex('garage-door', 512, 512, (g, w, h) => {
    g.fillStyle = '#d9dde3'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 64) { g.fillStyle = '#b8bec8'; g.fillRect(0, y + 56, w, 8); g.fillStyle = '#eef1f5'; g.fillRect(0, y, w, 4); }
    g.fillStyle = 'rgba(120,180,255,0.6)'; for (let x = 40; x < w - 40; x += 110) g.fillRect(x, 80, 80, 40);
  });
  const door = new THREE.Mesh(new THREE.PlaneGeometry(420, 260), new THREE.MeshStandardMaterial({ map: doorTex, roughness: 0.5, metalness: 0.3 }));
  door.position.set(rb.cx, 130, rb.minZ + 1); group.add(door);
  // ceiling + fluorescent fixtures
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), std(0x3a3f48, 0.9));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(rb.cx, H, rb.cz); group.add(ceil);
  const tubeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xf4f8ff, emissiveIntensity: 3 });
  const housing = std(0xb8bec8, 0.4, 0.6);
  for (let x = rb.minX + 150; x < rb.maxX - 100; x += 260) {
    for (let z = rb.minZ + 150; z < rb.maxZ - 100; z += 300) {
      const fx = new THREE.Group();
      const hbox = new THREE.Mesh(new THREE.BoxGeometry(14, 4, 120), housing); fx.add(hbox);
      for (const sx of [-3.5, 3.5]) { const t = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 112, 8).rotateX(Math.PI / 2), tubeMat); t.position.set(sx, -2.5, 0); fx.add(t); }
      for (const sz of [-50, 50]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 40, 4), housing); c.position.set(0, 20, sz); fx.add(c); }
      fx.position.set(x, H - 40, z);
      group.add(fx);
      const pl = new THREE.PointLight(0xf0f4ff, 2600, 420, 1.6);
      pl.position.set(x, H - 50, z);
      group.add(pl);
    }
  }
  const sun = baseLights(group, 0xdfe8ff, 0x6b5e4e, 1.0, 0xfff1dc, 2.6, new THREE.Vector3(-0.45, 1, 0.35).normalize());

  // ---------------- oversized props ----------------
  const taken: { x: number; z: number; r: number }[] = [];
  const place = makePlacer(track, taken);
  const L = track.length;
  const at = (f: number) => [f * L, (f + 0.13) * L, (f + 0.27) * L, (f + 0.41) * L].map((x) => x % L);
  const addCollider = (o: THREE.Object3D, half: THREE.Vector3, yOff = 0) => colliders.push({ pos: new THREE.Vector3(o.position.x, half.y + yOff, o.position.z), half });

  // giant workbench
  const wb = place(70, at(0.08), 1, 30);
  if (wb) {
    const bench = new THREE.Group();
    const wood = woodTexture().clone(); wood.needsUpdate = true; wood.repeat.set(2, 1);
    const top = new THREE.Mesh(new THREE.BoxGeometry(140, 5, 56), new THREE.MeshStandardMaterial({ map: wood, roughness: 0.55 }));
    top.position.y = 58; bench.add(top);
    const legMat = std(0x3b4252, 0.5, 0.6);
    for (const sx of [-64, 64]) for (const sz of [-24, 24]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(5, 56, 5), legMat); leg.position.set(sx, 28, sz); bench.add(leg); }
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(130, 2.5, 50), new THREE.MeshStandardMaterial({ map: wood })); shelf.position.y = 14; bench.add(shelf);
    // drawers
    for (let k = 0; k < 3; k++) { const d = new THREE.Mesh(new THREE.BoxGeometry(36, 9, 3), std(0xc2410c, 0.4, 0.3)); d.position.set(40, 48 - k * 10.5, 28.5); bench.add(d); const h2 = new THREE.Mesh(new THREE.BoxGeometry(10, 1.4, 1.4), std(0xdddddd, 0.2, 1)); h2.position.set(40, 48 - k * 10.5, 30.5); bench.add(h2); }
    // vise + hammer + screwdriver on the bench
    const vise = new THREE.Mesh(new THREE.BoxGeometry(10, 9, 16), std(0x1d4ed8, 0.4, 0.5)); vise.position.set(-55, 65, 10); bench.add(vise);
    const hammerHead = new THREE.Mesh(new THREE.BoxGeometry(14, 4.5, 4.5), std(0x52525b, 0.3, 0.9)); hammerHead.position.set(-15, 63, -8); bench.add(hammerHead);
    const hammerHandle = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.5, 26, 10).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ map: wood })); hammerHandle.position.set(-15, 62.5, 5); bench.add(hammerHandle);
    const sdH = new THREE.Mesh(new THREE.CylinderGeometry(2, 2.2, 10, 8).rotateZ(Math.PI / 2), std(0xfacc15, 0.4)); sdH.position.set(15, 62, 12); bench.add(sdH);
    const sdS = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 14, 6).rotateZ(Math.PI / 2), std(0xd4d4d8, 0.2, 1)); sdS.position.set(27, 62, 12); bench.add(sdS);
    for (let k = 0; k < 4; k++) { const can = paintCan(['#ef4444', '#3b82f6', '#22c55e', '#f59e0b'][k], ['RED', 'BLUE', 'GREEN', 'GOLD'][k]); can.position.set(-35 + k * 9, 60.5, -16); can.scale.setScalar(0.65); bench.add(can); }
    // pegboard wall
    const peg = new THREE.Mesh(new THREE.BoxGeometry(140, 60, 2), new THREE.MeshStandardMaterial({ map: pegboardTex() }));
    peg.position.set(0, 100, -28); bench.add(peg);
    bench.position.copy(wb);
    bench.lookAt(new THREE.Vector3(rb.cx, 0, rb.cz));
    group.add(shadowed(bench));
    addCollider(bench, new THREE.Vector3(70, 30, 30));
  }
  // red rolling tool chests
  for (const f of [0.22, 0.6]) {
    const p = place(30, at(f), -1, 18);
    if (!p) continue;
    const chest = new THREE.Group();
    const red = new THREE.MeshPhysicalMaterial({ color: 0xc81e1e, roughness: 0.25, metalness: 0.5, clearcoat: 0.8 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(48, 60, 30), red); body.position.y = 34; chest.add(body);
    const topBox = new THREE.Mesh(new THREE.BoxGeometry(46, 22, 28), red); topBox.position.y = 76; chest.add(topBox);
    for (let k = 0; k < 7; k++) {
      const dr = new THREE.Mesh(new THREE.BoxGeometry(44, 6.5, 1), std(0x9b1414, 0.35, 0.5)); dr.position.set(0, 10 + k * 8.2, 15.3); chest.add(dr);
      const hd = new THREE.Mesh(new THREE.BoxGeometry(30, 1.2, 1.6), std(0xe5e7eb, 0.15, 1)); hd.position.set(0, 12 + k * 8.2, 16); chest.add(hd);
    }
    for (const sx of [-20, 20]) for (const sz of [-11, 11]) { const wh = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 3, 12).rotateZ(Math.PI / 2), std(0x111111, 0.8)); wh.position.set(sx, 3, sz); chest.add(wh); }
    chest.position.copy(p); chest.rotation.y = f * 9;
    group.add(shadowed(chest));
    addCollider(chest, new THREE.Vector3(25, 45, 16));
  }
  // metal shelving with paint cans & boxes
  for (const f of [0.35, 0.78]) {
    const p = place(50, at(f), 1, 24);
    if (!p) continue;
    const sh = new THREE.Group();
    const steel = std(0x64748b, 0.4, 0.8);
    for (const sx of [-48, 48]) for (const sz of [-16, 16]) { const post = new THREE.Mesh(new THREE.BoxGeometry(2.5, 120, 2.5), steel); post.position.set(sx, 60, sz); sh.add(post); }
    for (let k = 0; k < 4; k++) {
      const board = new THREE.Mesh(new THREE.BoxGeometry(100, 2, 34), steel); board.position.y = 8 + k * 36; sh.add(board);
      for (let c = 0; c < 4; c++) {
        if ((k + c) % 3 === 0) { const bx = cardboardBox(18 + (c % 2) * 6); bx.position.set(-36 + c * 24, 9 + k * 36, 0); sh.add(bx); }
        else { const can = paintCan(['#0ea5e9', '#e11d48', '#84cc16', '#f97316', '#a855f7'][(k + c) % 5], ['SKY', 'ROSE', 'LIME', 'ORNG', 'PURP'][(k + c) % 5]); can.position.set(-36 + c * 24, 9 + k * 36, 0); sh.add(can); }
      }
    }
    sh.position.copy(p); sh.lookAt(new THREE.Vector3(rb.cx, 0, rb.cz));
    group.add(shadowed(sh));
    addCollider(sh, new THREE.Vector3(50, 60, 18));
  }
  // stacks of giant tires
  for (const f of [0.15, 0.5, 0.88]) {
    const p = place(24, at(f), -1, 12);
    if (!p) continue;
    const stack = new THREE.Group();
    const n = 2 + Math.floor(f * 4) % 3;
    for (let k = 0; k < n; k++) { const t = giantTire(); t.rotation.x = Math.PI / 2; t.position.y = 7 + k * 13.5; t.rotation.z = k; stack.add(t); }
    stack.position.copy(p);
    group.add(shadowed(stack));
    addCollider(stack, new THREE.Vector3(21, n * 7, 21));
  }
  // leaning tire
  { const p = place(24, at(0.68), 1, 14); if (p) { const t = giantTire(); t.position.copy(p).setY(20); t.rotation.set(0.2, 1, 0); group.add(shadowed(t)); } }
  // cardboard boxes stacks
  for (const f of [0.05, 0.3, 0.45, 0.72, 0.95]) {
    const p = place(22, at(f), f > 0.5 ? 1 : -1, 8);
    if (!p) continue;
    const st = new THREE.Group();
    const b1 = cardboardBox(30); b1.position.y = 0; st.add(b1);
    const b2 = cardboardBox(22); b2.position.set(3, 30, -2); b2.rotation.y = 0.4; st.add(b2);
    if (f > 0.4) { const b3 = cardboardBox(18); b3.position.set(26, 0, 6); b3.rotation.y = -0.3; st.add(b3); }
    st.position.copy(p); st.rotation.y = f * 13;
    group.add(shadowed(st));
    addCollider(st, new THREE.Vector3(16, 26, 16));
  }
  // oil drums
  for (const f of [0.25, 0.83]) {
    const p = place(16, at(f), 1, 6);
    if (!p) continue;
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(14, 14, 44, 24), new THREE.MeshPhysicalMaterial({ color: 0x2563eb, roughness: 0.35, metalness: 0.6, clearcoat: 0.5 }));
    drum.position.copy(p).setY(22);
    for (const y of [-12, 12]) { const ring = new THREE.Mesh(new THREE.TorusGeometry(14.2, 0.8, 6, 24).rotateX(Math.PI / 2), std(0x1e3a8a, 0.4, 0.6)); ring.position.y = y; drum.add(ring); }
    group.add(shadowed(drum));
    addCollider(drum, new THREE.Vector3(14, 22, 14));
  }
  // traffic cones
  for (const f of [0.1, 0.4, 0.57, 0.9]) {
    const p = place(8, at(f), -1, 4);
    if (!p) continue;
    const cone = trafficCone(); cone.position.copy(p); group.add(shadowed(cone));
  }
  // giant wrench on the floor
  { const p = place(26, at(0.62), -1, 10); if (p) { const w = wrench(); w.position.copy(p).setY(1.2); w.rotation.y = 1.2; group.add(shadowed(w)); } }

  // racing banners on the walls
  const banners: [string, string][] = [['TURBO TRACKS', 'GARAGE GRAND PRIX'], ['FULL THROTTLE', 'SPEED • STUNTS • GLORY'], ['NITRO', 'BOOST RESPONSIBLY'], ['GARAGE GP', 'OFFICIAL RACE VENUE']];
  walls.forEach(([x, z, len, ry], i) => {
    const [t, s] = banners[i % banners.length];
    const b = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(len * 0.45, 260), 65), new THREE.MeshStandardMaterial({ map: bannerTexture(t, s, i % 2 ? '#7f1d1d' : '#111827', i % 2 ? '#ffd400' : '#ff9a1f'), roughness: 0.8, side: THREE.DoubleSide }));
    b.position.set(x, 190, z); b.rotation.y = ry; b.translateZ(2);
    group.add(b);
    // pennant string
    const flags = new THREE.Group();
    for (let k = 0; k < 18; k++) {
      const fl = new THREE.Mesh(new THREE.ConeGeometry(4, 10, 3), std(['#ef4444', '#facc15', '#3b82f6', '#22c55e'][k % 4], 0.8));
      fl.rotation.x = Math.PI; fl.position.set(-len * 0.4 + (k / 17) * len * 0.8, 250 - Math.sin((k / 17) * Math.PI) * 18, 0);
      flags.add(fl);
    }
    flags.position.set(x, 0, z); flags.rotation.y = ry; flags.translateZ(6);
    group.add(flags);
  });
  // a window with daylight
  const win = new THREE.Mesh(new THREE.PlaneGeometry(160, 90), new THREE.MeshBasicMaterial({ color: 0xcfe8ff }));
  win.position.set(rb.minX + 1, 170, rb.cz - D * 0.2); win.rotation.y = Math.PI / 2; group.add(win);
  const winGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialGlow('#cfe8ff'), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
  winGlow.scale.set(300, 200, 1); winGlow.position.copy(win.position).add(new THREE.Vector3(5, 0, 0)); group.add(winGlow);

  // floating dust motes in the light
  const dust = dustMotes(rb, H);
  group.add(dust);

  return {
    group, sun, colliders, background: new THREE.Color(0x1a1c22), fog: new THREE.Fog(0x2a2a2e, 500, 2200), exposure: 1.0,
    update(dt) { dust.rotation.y += dt * 0.004; dust.position.y = Math.sin(performance.now() * 0.0002) * 3; },
  };
}

function dustMotes(rb: ReturnType<typeof roomBounds>, H: number) {
  const n = 1500;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { pos[i * 3] = rb.minX + Math.random() * (rb.maxX - rb.minX); pos[i * 3 + 1] = Math.random() * H; pos[i * 3 + 2] = rb.minZ + Math.random() * (rb.maxZ - rb.minZ); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  return new THREE.Points(g, new THREE.PointsMaterial({ color: 0xfff3d6, size: 0.9, transparent: true, opacity: 0.35, depthWrite: false, map: radialGlow('#ffffff'), blending: THREE.AdditiveBlending }));
}

function pegboardTex() {
  return canvasTex('pegboard', 512, 256, (g, w, h) => {
    g.fillStyle = '#a07a4f'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#5a4128'; for (let x = 8; x < w; x += 16) for (let y = 8; y < h; y += 16) { g.beginPath(); g.arc(x, y, 2.2, 0, Math.PI * 2); g.fill(); }
    // tool silhouettes
    g.fillStyle = '#3f3f46'; g.fillRect(40, 40, 12, 120); g.fillRect(28, 30, 36, 20);
    g.fillStyle = '#dc2626'; g.fillRect(110, 50, 10, 110); g.fillStyle = '#9ca3af'; g.fillRect(112, 20, 6, 40);
    g.fillStyle = '#9ca3af'; g.beginPath(); g.arc(220, 70, 26, 0, Math.PI * 2); g.fill(); g.fillStyle = '#a07a4f'; g.beginPath(); g.arc(220, 70, 14, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#9ca3af'; g.fillRect(214, 90, 12, 90);
    g.fillStyle = '#2563eb'; g.fillRect(300, 40, 70, 40); g.fillStyle = '#facc15'; g.fillRect(420, 60, 20, 110);
  }, { repeat: false });
}

function paintCan(color: string, label: string) {
  const can = new THREE.Group();
  const side = new THREE.MeshStandardMaterial({ map: paintCanTexture(color, label), roughness: 0.35, metalness: 0.5 });
  const lid = std(0xbfc3ca, 0.25, 0.9);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 13, 24), [side, lid, lid]); body.position.y = 6.5; can.add(body);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(5.6, 0.4, 6, 24).rotateX(Math.PI / 2), lid); rim.position.y = 13; can.add(rim);
  return can;
}

function cardboardBox(size: number) {
  const tex = cardboardTexture();
  const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 });
  const b = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), m);
  b.position.y = size / 2;
  const g = new THREE.Group(); g.add(b);
  b.position.y = size / 2;
  return g;
}

function giantTire() {
  const g = new THREE.Group();
  const rubber = new THREE.MeshStandardMaterial({ color: 0x1a1a1d, roughness: 0.88, map: canvasTex('tread-big', 64, 512, (c, w, h) => { c.fillStyle = '#1d1d20'; c.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 16) { c.fillStyle = '#0d0d0f'; c.beginPath(); c.moveTo(0, y); c.lineTo(w / 2, y + 8); c.lineTo(w, y); c.lineTo(w, y + 5); c.lineTo(w / 2, y + 13); c.lineTo(0, y + 5); c.fill(); } }) });
  rubber.map!.repeat.set(1, 3);
  const tire = new THREE.Mesh(new THREE.TorusGeometry(15, 6.5, 18, 48), rubber);
  g.add(tire);
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 9.5, 8, 32).rotateX(Math.PI / 2), std(0x9ca3af, 0.25, 0.95));
  g.add(rim);
  return g;
}

function trafficCone() {
  const g = new THREE.Group();
  const orange = std(0xff5a00, 0.45);
  const white = std(0xf8fafc, 0.4);
  const base = new THREE.Mesh(new THREE.BoxGeometry(18, 1.6, 18), orange); base.position.y = 0.8; g.add(base);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(7, 26, 24, 1, true), orange); cone.position.y = 14.6; g.add(cone);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 5.2, 4, 24, 1, true), white); band.position.y = 14; g.add(band);
  return g;
}

function wrench() {
  const g = new THREE.Group();
  const steel = std(0xd4d4d8, 0.18, 1);
  const handle = new THREE.Mesh(new THREE.BoxGeometry(5, 1.6, 34), steel); g.add(handle);
  const head = new THREE.Mesh(new THREE.TorusGeometry(5, 2, 8, 20, Math.PI * 1.4).rotateX(Math.PI / 2), steel); head.position.z = 19; head.rotation.y = 0.9; g.add(head);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(3.8, 1.5, 8, 20).rotateX(Math.PI / 2), steel); ring.position.z = -19; g.add(ring);
  return g;
}

// =====================================================================
// Other themed worlds
// =====================================================================
function genericWorld(track: Track, cfg: {
  floorTex: THREE.Texture; floorColor?: number; bg: number; fog: [number, number, number]; hemi: [number, number, number]; sun: [number, number]; exposure: number;
  props: (place: Placer, group: THREE.Group, colliders: Environment['colliders'], at: (f: number) => number[]) => void;
  walls?: { color: string; height: number };
  extra?: (group: THREE.Group, rb: ReturnType<typeof roomBounds>) => (dt: number, t: number) => void;
}): Environment {
  const group = new THREE.Group();
  const colliders: Environment['colliders'] = [];
  const rb = roomBounds(track, 400);
  const W = rb.maxX - rb.minX, D = rb.maxZ - rb.minZ;
  const ft = cfg.floorTex; ft.repeat.set(W / 200, D / 200);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W * 3, D * 3), new THREE.MeshStandardMaterial({ map: ft, color: cfg.floorColor ?? 0xffffff, roughness: 0.9 }));
  (floor.material as THREE.MeshStandardMaterial).map!.repeat.set((W * 3) / 200, (D * 3) / 200);
  floor.rotation.x = -Math.PI / 2; floor.position.set(rb.cx, 0, rb.cz); floor.receiveShadow = true;
  group.add(floor);
  if (cfg.walls) {
    const H = cfg.walls.height;
    for (const [x, z, len, ry] of [[rb.cx, rb.minZ, W, 0], [rb.cx, rb.maxZ, W, Math.PI], [rb.minX, rb.cz, D, Math.PI / 2], [rb.maxX, rb.cz, D, -Math.PI / 2]] as [number, number, number, number][]) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(len, H), new THREE.MeshStandardMaterial({ map: wallpaper(cfg.walls.color), roughness: 0.9 }));
      (w.material as THREE.MeshStandardMaterial).map!.repeat.set(len / 120, H / 120);
      w.position.set(x, H / 2, z); w.rotation.y = ry; group.add(w);
    }
  }
  const sun = baseLights(group, cfg.hemi[0], cfg.hemi[1], cfg.hemi[2], cfg.sun[0], cfg.sun[1], new THREE.Vector3(-0.5, 1, 0.3).normalize());
  const taken: { x: number; z: number; r: number }[] = [];
  const place = makePlacer(track, taken);
  const L = track.length;
  const at = (f: number) => [f * L, (f + 0.13) * L, (f + 0.27) * L, (f + 0.41) * L].map((x) => x % L);
  cfg.props(place, group, colliders, at);
  const upd = cfg.extra?.(group, rb);
  return {
    group, sun, colliders, background: new THREE.Color(cfg.bg), fog: new THREE.Fog(cfg.fog[0], cfg.fog[1], cfg.fog[2]), exposure: cfg.exposure,
    update(dt, t) { upd?.(dt, t); },
  };
}

function wallpaper(color: string) {
  return canvasTex(`wallpaper-${color}`, 256, 256, (g, w, h) => {
    g.fillStyle = color; g.fillRect(0, 0, w, h);
    g.fillStyle = shade(color, 18);
    for (let x = 0; x < w; x += 64) for (let y = 0; y < h; y += 64) { g.beginPath(); g.arc(x + 32, y + 32, 10, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = shade(color, -12); for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 3, h);
  });
}

function bedroom(track: Track): Environment {
  const carpet = canvasTex('carpet', 512, 512, (g, w, h) => {
    g.fillStyle = '#5b6cc7'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 40000; i++) { g.fillStyle = `rgba(${Math.random() > 0.5 ? 255 : 0},${Math.random() > 0.5 ? 255 : 0},255,${Math.random() * 0.08})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
  }).clone();
  carpet.needsUpdate = true;
  return genericWorld(track, {
    floorTex: carpet, bg: 0x2b2440, fog: [0x3b3356, 600, 2400], hemi: [0xfff1e0, 0x4b3a6b, 1.1], sun: [0xffe2b8, 2.4], exposure: 1.05,
    walls: { color: '#8fb7d9', height: 420 },
    props(place, group, colliders, at) {
      const blockCols = ['#ef4444', '#3b82f6', '#22c55e', '#eab308', '#a855f7', '#f97316'];
      for (let k = 0; k < 14; k++) {
        const p = place(14, at((k * 0.071) % 1), k % 2 ? 1 : -1, 6);
        if (!p) continue;
        const s = 14 + (k % 3) * 6;
        const b = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), std(blockCols[k % 6], 0.55));
        b.position.copy(p).setY(s / 2); b.rotation.y = k; group.add(shadowed(b));
        colliders.push({ pos: b.position.clone(), half: new THREE.Vector3(s / 2, s / 2, s / 2) });
        if (k % 3 === 0) { const t = new THREE.Mesh(new THREE.BoxGeometry(s * 0.8, s * 0.8, s * 0.8), std(blockCols[(k + 2) % 6], 0.55)); t.position.copy(p).setY(s + s * 0.4); t.rotation.y = k + 0.6; group.add(shadowed(t)); }
      }
      // giant bed
      const bp = place(140, at(0.3), 1, 40);
      if (bp) {
        const bed = new THREE.Group();
        const frame = new THREE.Mesh(new THREE.BoxGeometry(260, 40, 170), std(0x7c4a2d, 0.6)); frame.position.y = 20; bed.add(frame);
        const mat = new THREE.Mesh(new THREE.BoxGeometry(250, 30, 160), std(0xf1f5f9, 0.9)); mat.position.y = 55; bed.add(mat);
        const blanket = new THREE.Mesh(new THREE.BoxGeometry(170, 34, 166), std(0xdb2777, 0.85)); blanket.position.set(-40, 58, 0); bed.add(blanket);
        const pillow = new THREE.Mesh(new THREE.CapsuleGeometry(18, 60, 6, 12).rotateX(Math.PI / 2), std(0xffffff, 0.9)); pillow.position.set(95, 80, 0); bed.add(pillow);
        const head = new THREE.Mesh(new THREE.BoxGeometry(10, 120, 170), std(0x7c4a2d, 0.6)); head.position.set(130, 60, 0); bed.add(head);
        bed.position.copy(bp); group.add(shadowed(bed));
        colliders.push({ pos: new THREE.Vector3(bp.x, 35, bp.z), half: new THREE.Vector3(130, 35, 85) });
      }
      // books stacks & a soccer ball
      for (const f of [0.12, 0.55, 0.8]) {
        const p = place(30, at(f), -1, 10);
        if (!p) continue;
        const st = new THREE.Group();
        for (let k = 0; k < 5; k++) { const b = new THREE.Mesh(new THREE.BoxGeometry(50 - k * 3, 7, 36), std(['#1e3a8a', '#b91c1c', '#15803d', '#ca8a04', '#6d28d9'][k], 0.7)); b.position.y = 3.5 + k * 7; b.rotation.y = k * 0.15; st.add(b); }
        st.position.copy(p); group.add(shadowed(st));
      }
      const bp2 = place(22, at(0.66), 1, 10);
      if (bp2) { const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(22, 2), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, flatShading: true })); ball.position.copy(bp2).setY(22); group.add(shadowed(ball)); }
    },
  });
}

function neon(track: Track): Environment {
  const grid = canvasTex('neon-grid', 256, 256, (g, w, h) => {
    g.fillStyle = '#07040f'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#7c3aed'; g.lineWidth = 3; g.strokeRect(0, 0, w, h);
    g.strokeStyle = 'rgba(34,211,238,0.5)'; g.lineWidth = 1; g.strokeRect(w / 2, 0, 0, h); g.strokeRect(0, h / 2, w, 0);
  }).clone();
  grid.needsUpdate = true;
  return genericWorld(track, {
    floorTex: grid, bg: 0x05020c, fog: [0x12062a, 300, 1800], hemi: [0x7c3aed, 0x0ea5e9, 0.6], sun: [0xa5b4fc, 1.2], exposure: 1.15,
    props(place, group, _c, at) {
      for (let k = 0; k < 26; k++) {
        const p = place(30, at((k * 0.038) % 1), k % 2 ? 1 : -1, 30 + (k % 4) * 30);
        if (!p) continue;
        const h = 80 + ((k * 37) % 160);
        const tex = canvasTex(`windows-${k % 4}`, 128, 256, (g, w, hh) => {
          g.fillStyle = '#0b0b18'; g.fillRect(0, 0, w, hh);
          for (let x = 6; x < w; x += 16) for (let y = 6; y < hh; y += 14) if (Math.random() > 0.45) { g.fillStyle = ['#22d3ee', '#f0abfc', '#fde047', '#a78bfa'][(x + y + k) % 4]; g.fillRect(x, y, 9, 7); }
        });
        const m = new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 1.2, roughness: 0.4, metalness: 0.5 });
        const b = new THREE.Mesh(new THREE.BoxGeometry(50, h, 50), m);
        b.position.copy(p).setY(h / 2); group.add(b);
        const trim = new THREE.Mesh(new THREE.BoxGeometry(52, 2, 52), new THREE.MeshBasicMaterial({ color: k % 2 ? 0xf0abfc : 0x22d3ee }));
        trim.position.copy(p).setY(h); group.add(trim);
      }
    },
    extra(group, rb) {
      const lights: THREE.PointLight[] = [];
      for (let k = 0; k < 6; k++) {
        const l = new THREE.PointLight(k % 2 ? 0xff2bd6 : 0x22d3ee, 9000, 600, 1.5);
        l.position.set(rb.minX + ((k + 0.5) / 6) * (rb.maxX - rb.minX), 120, rb.cz + Math.sin(k) * 200);
        group.add(l); lights.push(l);
      }
      return (_dt, t) => lights.forEach((l, i) => (l.intensity = 7000 + Math.sin(t * 2 + i) * 2500));
    },
  });
}

function desert(track: Track): Environment {
  const sand = canvasTex('sand', 512, 512, (g, w, h) => {
    g.fillStyle = '#d9a066'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 6) { g.fillStyle = `rgba(150,90,40,${0.05 + Math.sin(y * 0.1) * 0.04})`; g.fillRect(0, y, w, 3); }
    for (let i = 0; i < 30000; i++) { g.fillStyle = `rgba(90,50,20,${Math.random() * 0.1})`; g.fillRect(Math.random() * w, Math.random() * h, 1, 1); }
  }).clone();
  sand.needsUpdate = true;
  return genericWorld(track, {
    floorTex: sand, bg: 0xf4b27a, fog: [0xf2c094, 500, 2600], hemi: [0xffe7c2, 0x9a5b2e, 1.2], sun: [0xffd6a0, 3.2], exposure: 1.0,
    props(place, group, colliders, at) {
      const rock = std(0xb45f2b, 0.9);
      for (let k = 0; k < 12; k++) {
        const p = place(50, at((k * 0.083) % 1), k % 2 ? 1 : -1, 40 + (k % 3) * 40);
        if (!p) continue;
        const h = 60 + (k % 4) * 40;
        const mesa = new THREE.Mesh(new THREE.CylinderGeometry(35 + (k % 3) * 10, 55 + (k % 3) * 10, h, 9, 3), rock);
        mesa.position.copy(p).setY(h / 2); mesa.rotation.y = k; group.add(shadowed(mesa));
        colliders.push({ pos: mesa.position.clone(), half: new THREE.Vector3(40, h / 2, 40) });
      }
      const green = std(0x2f7d32, 0.7);
      for (let k = 0; k < 18; k++) {
        const p = place(8, at((k * 0.057 + 0.02) % 1), k % 2 ? -1 : 1, 8);
        if (!p) continue;
        const c = new THREE.Group();
        const trunk = new THREE.Mesh(new THREE.CapsuleGeometry(3, 26, 4, 8), green); trunk.position.y = 16; c.add(trunk);
        for (const s of [-1, 1]) { const arm = new THREE.Mesh(new THREE.CapsuleGeometry(2, 10, 4, 8), green); arm.position.set(s * 6, 18 + s * 3, 0); c.add(arm); const el = new THREE.Mesh(new THREE.CapsuleGeometry(2, 4, 4, 8), green); el.rotation.z = Math.PI / 2; el.position.set(s * 3.5, 12 + s * 3, 0); c.add(el); }
        c.position.copy(p); group.add(shadowed(c));
      }
    },
  });
}

function sky(track: Track): Environment {
  const cloudTex = canvasTex('cloud-floor', 512, 512, (g, w, h) => {
    g.fillStyle = '#dbeafe'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 200; i++) { const x = Math.random() * w, y = Math.random() * h, r = 20 + Math.random() * 60; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,0.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
  }).clone();
  cloudTex.needsUpdate = true;
  return genericWorld(track, {
    floorTex: cloudTex, bg: 0x7fb8f0, fog: [0xa9cff5, 400, 2400], hemi: [0xffffff, 0x8fb3e6, 1.3], sun: [0xfff6e0, 3.0], exposure: 1.0,
    props(place, group, _c, at) {
      const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 });
      for (let k = 0; k < 30; k++) {
        const p = place(40, at((k * 0.033) % 1), k % 2 ? 1 : -1, 30 + (k % 5) * 30);
        if (!p) continue;
        const cl = new THREE.Group();
        for (let j = 0; j < 5; j++) { const s = new THREE.Mesh(new THREE.SphereGeometry(14 + (j % 3) * 6, 12, 10), white); s.position.set(j * 12 - 24, Math.sin(j) * 5, Math.cos(j * 2) * 8); cl.add(s); }
        cl.position.copy(p).setY(10 + (k % 6) * 25);
        group.add(cl);
      }
    },
    extra(group) {
      const balloons: THREE.Object3D[] = [];
      for (let k = 0; k < 6; k++) {
        const b = new THREE.Group();
        const env = new THREE.Mesh(new THREE.SphereGeometry(18, 16, 14), std(['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7', '#ec4899'][k], 0.6)); env.scale.y = 1.2; b.add(env);
        const basket = new THREE.Mesh(new THREE.BoxGeometry(6, 5, 6), std(0x92400e, 0.8)); basket.position.y = -28; b.add(basket);
        b.position.set(Math.cos(k) * 500, 120 + k * 20, Math.sin(k) * 500);
        group.add(b); balloons.push(b);
      }
      return (_dt, t) => balloons.forEach((b, i) => (b.position.y = 120 + i * 20 + Math.sin(t * 0.4 + i) * 8));
    },
  });
}
