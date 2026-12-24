// Third-person orbit camera: drag to look, wheel or pinch to zoom.
import * as THREE from 'three';
import { gestures } from '../touch/gestures.js';

const { clamp, damp } = THREE.MathUtils;

export class ChaseCamera {
  constructor(canvas) {
    this.lens = new THREE.PerspectiveCamera(38, 1, 0.1, 900);
    this.yaw = 0.55;
    this.pitch = 0.16;
    this.distance = this.zoom = 5.4;
    this.focus = new THREE.Vector3(0, 1.05, 0);
    canvas.addEventListener('pointerdown', () => canvas.focus());
    gestures(canvas, { drag: (x, y) => this.drag(x, y), zoom: (factor) => this.scale(factor) });
  }

  drag(x, y) {
    this.yaw -= x * 0.006;
    this.pitch = clamp(this.pitch + y * 0.005, -0.12, 1.35);
  }

  scale(factor) {
    this.zoom = clamp(this.zoom * factor, 1.8, 26);
  }

  update(dt, king) {
    const height = king.position.y < 0 ? king.position.y * 0.5 : king.position.y * 0.55;
    this.focus.x = damp(this.focus.x, king.position.x, 9, dt);
    this.focus.z = damp(this.focus.z, king.position.z, 9, dt);
    this.focus.y = damp(this.focus.y, 1.05 + height, 6, dt);
    this.distance = damp(this.distance, this.zoom, 10, dt);
    const { yaw, pitch, distance, lens, focus } = this;
    lens.position.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(distance).add(focus);
    if (king.position.y >= 0) lens.position.y = Math.max(lens.position.y, 0.12);
    lens.lookAt(focus);
  }

  resize(width, height) {
    this.lens.aspect = width / height;
    this.lens.fov = width < height ? 52 : 38; // keep all of him on a phone
    this.lens.updateProjectionMatrix();
  }
}
