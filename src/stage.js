// What both pages are drawn on: easy on phones, and willing to give up some sharpness when a device cannot keep up.
import * as THREE from 'three';

export const PHONE = matchMedia('(pointer: coarse)').matches; // tablets too: little memory for a lot of pig
export const SHADOWS = PHONE ? 1024 : 2048; // size of a shadow map
const FINEST = PHONE ? 1.6 : 2; // pixels drawn per point of the screen; more is hard to see and hard work

const SLOW = 1 / 40; // seconds per frame that ask for action
const SAMPLE = 45, PATIENCE = 60; // frames per verdict, and verdicts to wait after sharpness turned out not to matter
const LESS = 0.8, LEAST = 0.5; // how much sharpness goes at a time, and what always stays

export class Stage {
  constructor(canvas, toneMapping, exposure = 1) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    Object.assign(this.renderer, { toneMapping, toneMappingExposure: exposure });
    Object.assign(this.renderer.shadowMap, { enabled: true, type: THREE.PCFSoftShadowMap });
    this.canvas = canvas;
    this.sharpness = 1;
    this.frames = this.took = this.before = this.rest = 0;
  }

  /** Fill the canvas, now and whenever it changes shape. */
  fit(camera) {
    this.camera = camera;
    this.resize();
    new ResizeObserver(() => this.resize()).observe(this.canvas);
  }

  resize() {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    if (!width || !height) return;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, FINEST) * this.sharpness);
    this.renderer.setSize(width, height, false);
    this.camera.resize(width, height);
  }

  /** Call tick(seconds) before every frame. */
  run(scene, tick) {
    const clock = new THREE.Clock();
    this.renderer.setAnimationLoop(() => {
      const dt = clock.getDelta();
      this.judge(dt);
      tick(THREE.MathUtils.clamp(dt, 0.001, 0.05));
      this.renderer.render(scene, this.camera.lens);
    });
  }

  /** Slow for a while: draw fewer pixels. If that does not help it was not the pixels, so they come back. */
  judge(dt) {
    if (dt > 0.25) return; // was loading, or out of sight
    this.took += dt;
    if (++this.frames < SAMPLE) return;
    const pace = this.took / this.frames, { before } = this;
    this.frames = this.took = this.before = 0;
    if (before && pace > before * 0.94) {
      this.sharpness /= LESS;
      this.rest = PATIENCE;
    } else if (this.rest > 0 || pace < SLOW || this.sharpness * LESS < LEAST) {
      this.rest--;
      return;
    } else {
      this.sharpness *= LESS;
      this.before = pace;
    }
    this.resize();
  }
}

/** Hand the memory of a model back to the graphics card. */
export function discard(model) {
  model.traverse(({ geometry, material }) => {
    if (!material) return;
    geometry.dispose();
    for (const value of Object.values(material)) if (value?.isTexture) { value.dispose(); value.image?.close?.(); }
    material.dispose();
  });
}
