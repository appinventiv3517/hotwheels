import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { CarCustomization, CarId } from '@turbo/shared';
import { buildCar, type CarRig } from '../game/vehicles/CarModel';

/** Turntable showroom for a single car (garage / lobby / profile). */
export function CarPreview({ carId, custom, className = '', spin = true, cars }: { carId?: CarId; custom?: CarCustomization; className?: string; spin?: boolean; cars?: { carId: CarId; custom: CarCustomization; place: number }[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const state = useRef<{ renderer: THREE.WebGLRenderer; scene: THREE.Scene; cam: THREE.PerspectiveCamera; holder: THREE.Group; rigs: CarRig[] } | null>(null);

  useEffect(() => {
    const el = ref.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    const cam = new THREE.PerspectiveCamera(32, 1, 0.1, 200);
    cam.position.set(6.2, 2.7, 7.2);
    cam.lookAt(0, 0.6, 0);
    const key = new THREE.DirectionalLight(0xffffff, 2.5); key.position.set(5, 10, 6); key.castShadow = true; scene.add(key);
    scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x332211, 0.8));
    const rim = new THREE.DirectionalLight(0xff9a1f, 2); rim.position.set(-6, 3, -6); scene.add(rim);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(6, 64), new THREE.MeshStandardMaterial({ color: 0x15171d, roughness: 0.3, metalness: 0.6 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
    const ring = new THREE.Mesh(new THREE.RingGeometry(5.6, 6, 64), new THREE.MeshBasicMaterial({ color: 0xff7a00 }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.01; scene.add(ring);
    const holder = new THREE.Group(); scene.add(holder);
    state.current = { renderer, scene, cam, holder, rigs: [] };
    let raf = 0, last = performance.now();
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      const dt = (t - last) / 1000; last = t;
      const w = el.clientWidth, h = el.clientHeight;
      if (renderer.domElement.width !== Math.floor(w * renderer.getPixelRatio())) { renderer.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); }
      if (spin) holder.rotation.y += dt * 0.45;
      renderer.render(scene, cam);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); state.current?.rigs.forEach((r) => r.dispose()); renderer.dispose(); el.removeChild(renderer.domElement); state.current = null; };
  }, [spin]);

  useEffect(() => {
    const st = state.current;
    if (!st) return;
    st.rigs.forEach((r) => { st.holder.remove(r.root); r.dispose(); });
    st.rigs = [];
    if (cars) {
      // podium mode
      const offsets = [[0, 1.6, 0], [-3.2, 1.0, 0.6], [3.2, 0.5, 0.6]];
      cars.slice(0, 3).forEach((c) => {
        const rig = buildCar(c.carId, c.custom);
        const o = offsets[c.place - 1] ?? [0, 0, 0];
        rig.root.position.set(o[0], o[1], o[2]);
        rig.root.rotation.y = 0.5;
        const block = new THREE.Mesh(new THREE.BoxGeometry(2.8, o[1], 4.8), new THREE.MeshStandardMaterial({ color: ['#ffd400', '#cbd5e1', '#d97706'][c.place - 1], metalness: 0.6, roughness: 0.3 }));
        block.position.set(o[0], o[1] / 2, o[2]); block.receiveShadow = true;
        st.holder.add(block);
        st.holder.add(rig.root); st.rigs.push(rig);
      });
      st.cam.position.set(0, 5, 14); st.cam.lookAt(0, 1.4, 0);
    } else if (carId && custom) {
      const rig = buildCar(carId, custom);
      rig.root.traverse((o) => { o.castShadow = true; });
      st.holder.add(rig.root); st.rigs.push(rig);
    }
  }, [carId, custom, cars]);

  return <div ref={ref} className={className} />;
}
