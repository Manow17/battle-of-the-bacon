// Broadcast camera: side-on to the fight, never crossing the line, closer when they are.
import * as THREE from 'three';

const { damp, degToRad } = THREE.MathUtils;
const LENS = { wide: 38, tall: 58 }; // up-and-down angle of view, on a screen lying down or standing up
const STAGE = 1.35 * Math.tan(degToRad(LENS.wide / 2)); // how much has to fit from side to side

export class RingCamera {
  constructor() {
    this.lens = new THREE.PerspectiveCamera(LENS.wide, 1, 0.1, 60);
    this.focus = new THREE.Vector3(0, 1, 0);
    this.angle = 0; // direction from the fight to the camera, around +Y
    this.distance = 7;
    this.lift = 0.2;
    this.right = new THREE.Vector3(1, 0, 0);
    this.ahead = new THREE.Vector3(0, 0, -1);
    this.drama = 0; // 0 broadcast, 1 low and close
  }

  resize(width, height) {
    this.lens.aspect = width / height;
    this.lens.fov = width < height ? LENS.tall : LENS.wide;
    this.lens.updateProjectionMatrix();
    this.narrow = Math.max(1, STAGE / (this.lens.aspect * Math.tan(degToRad(this.lens.fov / 2)))); // how much further back that takes
  }

  /** Start of a round. */
  open() {
    this.angle = 0;
    this.drama = 0;
  }

  /** Slow turn around the empty cage behind the menu. */
  tour(time) {
    const a = time * 0.09;
    this.lens.position.set(Math.sin(a) * 7.2, 2.5, Math.cos(a) * 7.2);
    this.lens.lookAt(0, 1.0, 0);
    this.angle = 0;
    this.distance = 7;
  }

  follow(dt, a, b, shake) {
    const along = b.clone().sub(a).setY(0);
    const gap = along.length();
    if (gap > 0.35) {
      // Two directions are side-on; take the one nearest to where the camera already is.
      const side = Math.atan2(-along.z, along.x);
      let turn = Math.atan2(Math.sin(side - this.angle), Math.cos(side - this.angle));
      if (turn > Math.PI / 2) turn -= Math.PI;
      if (turn < -Math.PI / 2) turn += Math.PI;
      this.angle += turn * (1 - Math.exp(-2.2 * dt));
    }
    const spread = Math.max(gap, Math.abs(a.y - b.y) * 2.4);
    const goal = (THREE.MathUtils.clamp(spread * 1.0 + 3.0, 4.35, 7.8) - this.drama * 1.3) * this.narrow;
    this.distance = damp(this.distance, goal, 3.2, dt);
    this.lift = damp(this.lift, 0.2 - this.drama * 0.1, 3, dt);
    const centre = a.clone().add(b).multiplyScalar(0.5);
    centre.y = Math.max(0.75, centre.y * 0.5 + 0.62);
    this.focus.lerp(centre, 1 - Math.exp(-6 * dt));
    this.aim(shake);
  }

  /** Put the lens where angle, lift and distance say. */
  aim(shake) {
    const out = new THREE.Vector3(Math.sin(this.angle), 0, Math.cos(this.angle));
    this.lens.position.copy(this.focus).addScaledVector(out, this.distance * Math.cos(this.lift));
    this.lens.position.y += this.distance * Math.sin(this.lift);
    this.right.set(out.z, 0, -out.x);
    this.ahead.copy(out).negate();
    if (shake > 0.001) this.lens.position.add(new THREE.Vector3().randomDirection().multiplyScalar(shake * 0.22));
    this.lens.lookAt(this.focus);
    this.lens.rotateZ((Math.random() - 0.5) * shake * 0.09);
  }
}
