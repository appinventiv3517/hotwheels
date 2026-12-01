import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { TrackId } from '@turbo/shared';
import { TrackWorld } from '../scenes/TrackWorld';
import type { Quality } from '../../store/settings';

export interface Controller {
  readonly world: TrackWorld;
  camera: THREE.PerspectiveCamera;
  frame(dt: number): void;
  resize?(w: number, h: number): void;
  dispose(): void;
}

/** Owns the WebGL renderer, post-processing and the active controller (menu demo / race). */
export class GameEngine {
  private static inst: GameEngine | null = null;
  static get(): GameEngine { return (this.inst ??= new GameEngine()); }

  readonly renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private renderPass: RenderPass;
  private bloom: UnrealBloomPass;
  private controller: Controller | null = null;
  private worlds = new Map<string, TrackWorld>();
  private container: HTMLElement | null = null;
  private last = performance.now();
  private raf = 0;
  private quality: Quality = 'high';
  private dummyScene = new THREE.Scene();
  private dummyCam = new THREE.PerspectiveCamera();
  fps = 60;
  private fpsAcc = 0; private fpsN = 0;
  onFrame: ((dt: number) => void) | null = null;

  private constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', stencil: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.tabIndex = -1;
    this.composer = new EffectComposer(this.renderer);
    this.renderPass = new RenderPass(this.dummyScene, this.dummyCam);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.55, 0.5, 0.86);
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    window.addEventListener('resize', () => this.resize());
    this.loop = this.loop.bind(this);
  }

  mount(container: HTMLElement) {
    if (this.container === container) return;
    this.container = container;
    container.appendChild(this.renderer.domElement);
    this.resize();
    if (!this.raf) { this.last = performance.now(); this.raf = requestAnimationFrame(this.loop); }
  }

  setQuality(q: Quality) {
    this.quality = q;
    const dpr = window.devicePixelRatio || 1;
    this.renderer.setPixelRatio(q === 'low' ? Math.min(1, dpr) : q === 'medium' ? Math.min(1.25, dpr) : Math.min(1.75, dpr));
    this.renderer.shadowMap.enabled = q !== 'low';
    this.bloom.enabled = q !== 'low';
    this.worlds.forEach((w) => { w.env.sun.castShadow = q !== 'low'; w.env.sun.shadow.mapSize.setScalar(q === 'high' ? 2048 : 1024); w.env.sun.shadow.map?.dispose(); w.env.sun.shadow.map = null; });
    this.resize();
  }

  world(trackId: TrackId): TrackWorld {
    let w = this.worlds.get(trackId);
    if (!w) {
      // keep at most two venues in memory
      if (this.worlds.size >= 2) {
        for (const [id, old] of this.worlds) {
          if (this.controller?.world === old) continue;
          old.dispose(); this.worlds.delete(id); break;
        }
      }
      w = new TrackWorld(trackId, this.renderer);
      w.env.sun.castShadow = this.quality !== 'low';
      this.worlds.set(trackId, w);
    }
    return w;
  }

  setController(c: Controller | null) {
    if (this.controller && this.controller !== c) this.controller.dispose();
    this.controller = c;
    if (c) {
      this.renderPass.scene = c.world.scene;
      this.renderPass.camera = c.camera;
      this.renderer.toneMappingExposure = c.world.env.exposure;
      this.resize();
    } else {
      this.renderPass.scene = this.dummyScene;
      this.renderPass.camera = this.dummyCam;
    }
  }
  get active() { return this.controller; }

  resize() {
    const el = this.container;
    if (!el) return;
    const w = el.clientWidth || window.innerWidth, h = el.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.composer.setSize(w, h);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.bloom.resolution.set(w / 2, h / 2);
    if (this.controller) {
      this.controller.camera.aspect = w / h;
      this.controller.camera.updateProjectionMatrix();
      this.controller.resize?.(w, h * this.renderer.getPixelRatio());
      this.controller.world.fx.setViewport(h * this.renderer.getPixelRatio());
    }
  }

  private loop(now: number) {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.fpsAcc += dt; this.fpsN++;
    if (this.fpsAcc > 0.5) { this.fps = Math.round(this.fpsN / this.fpsAcc); this.fpsAcc = 0; this.fpsN = 0; }
    const c = this.controller;
    if (!c) { this.renderer.clear(); return; }
    try {
      c.frame(dt);
      this.onFrame?.(dt);
      this.renderPass.camera = c.camera;
      if (this.bloom.enabled) this.composer.render(dt);
      else this.renderer.render(c.world.scene, c.camera);
    } catch (e) {
      console.error('frame error', e);
    }
  }
}
