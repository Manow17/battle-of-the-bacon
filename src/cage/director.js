// Television director for bouts between two computers: wide shots, close shots, and a new angle every few seconds.
import * as THREE from 'three';
import { gestures } from '../touch/gestures.js';
import { RingCamera } from './camera.js';
import { APOTHEM } from './venue/octagon.js';

const { clamp, damp } = THREE.MathUtils;
const UP = new THREE.Vector3(0, 1, 0);
const LAMPS = 7; // no camera goes higher: the truss hangs just above
const WIRE = APOTHEM + 0.12, ROOM = 0.45; // where the fence is for a camera, and how far a low one stays off it

// turn: away from side-on, in radians; far: distance per metre between the pigs, plus a fixed part; drift: radians per second.
const SHOTS = [
  { name: 'wide', turn: 0, far: [1, 3.1], lift: 0.22, seconds: 7, drift: 0.05, chance: 3 },
  { name: 'cageside', turn: 0.35, far: [0.8, 2.5], lift: 0.02, seconds: 4.5, drift: -0.12, chance: 2 },
  { name: 'shoulder', turn: 0.8, far: [0.9, 2.6], lift: 0.24, seconds: 4, drift: 0.08, chance: 2 },
  { name: 'crane', turn: 0.6, far: [0.7, 4.6], lift: 0.85, seconds: 5, drift: 0.2, chance: 1 },
];
const HERO = { name: 'hero', turn: 0.5, far: [0, 3.9], lift: 0.04, seconds: 9, drift: -0.12, chance: 0 }; // the winner, from the front

export class Director extends RingCamera {
  constructor(element) {
    super();
    this.shot = SHOTS[0];
    this.since = 0;
    this.held = null; // angle and lift chosen by whoever is watching
    this.zoom = 1;
    this.inside = true;
    this.listen(element);
  }

  /** Dragging takes over the camera, pinching or scrolling zooms, and a double tap hands it back. */
  listen(element) {
    this.watching = false;
    gestures(element, {
      drag: (x, y) => {
        if (!this.watching) return;
        this.held ??= { angle: this.angle, lift: this.lift };
        this.held.angle -= x * 0.006;
        this.held.lift = clamp(this.held.lift + y * 0.004, -0.05, 1.3);
      },
      zoom: (factor) => { if (this.watching) this.zoom = clamp(this.zoom * factor, 0.6, 1.7); },
      twice: () => { if (this.watching) this.release(); },
    });
  }

  release() {
    this.held = null;
    this.zoom = 1;
    this.since = Infinity;
  }

  /** Start of a round. */
  open() {
    super.open();
    if (!this.held) this.cut(SHOTS[0]);
  }

  /** Always from the same side of the fight, so the pig on the left has the health bar on the left. */
  cut(shot) {
    Object.assign(this, { shot, since: 0, fresh: true, turn: shot.turn * (Math.random() < 0.5 ? -1 : 1), way: Math.random() < 0.5 ? -1 : 1 });
  }

  next() {
    const others = SHOTS.filter((shot) => shot !== this.shot), total = others.reduce((sum, { chance }) => sum + chance, 0);
    let pick = Math.random() * total;
    this.cut(others.find(({ chance }) => (pick -= chance) < 0) ?? others[0]);
  }

  /** calm: nothing is happening that a cut would spoil. star: whoever just won, once there is something to celebrate. */
  follow(dt, a, b, shake, calm = true, star = null) {
    if (!this.watching) return super.follow(dt, a, b, shake);
    this.since += dt;
    if (star && !this.held && this.shot !== HERO) this.cut(HERO);
    if (!this.held && !star && this.since > this.shot.seconds && (calm || this.since > this.shot.seconds * 1.6)) this.next();
    const along = b.clone().sub(a).setY(0), gap = along.length(), { shot, held } = this;
    if (shot === HERO && star) this.facing = Math.atan2(star.forward().x, star.forward().z);
    else if (gap > 0.35 || this.fresh) this.facing = Math.atan2(-along.z, along.x);
    const wanted = held ? held.angle : this.facing + this.turn + this.way * shot.drift * this.since;
    const far = clamp(Math.max(gap, Math.abs(a.y - b.y) * 2.4) * shot.far[0] + shot.far[1], 3.4, 8) * this.narrow * this.zoom;
    const centre = star && !held ? star.position.clone() : a.clone().add(b).multiplyScalar(0.5);
    centre.y = Math.max(0.75, centre.y * 0.5 + (star ? 0.76 : 0.62)); // room for a crown under the clock
    const lift = Math.min(held ? held.lift : shot.lift, Math.asin(clamp((LAMPS - centre.y) / far, 0, 1)));
    if (this.fresh) {
      Object.assign(this, { angle: wanted, lift, distance: far });
      this.focus.copy(centre);
    }
    const turn = Math.atan2(Math.sin(wanted - this.angle), Math.cos(wanted - this.angle));
    this.angle += turn * (1 - Math.exp(-(held ? 14 : 1.6) * dt));
    this.lift = damp(this.lift, lift, held ? 14 : 3, dt);
    this.distance = damp(this.distance, far, 3.2, dt);
    this.focus.lerp(centre, 1 - Math.exp(-6 * dt));
    this.aim(shake);
    this.fresh = false;
  }

  /** A low camera is inside the fence or well outside it, never in the wire. It only changes sides when it has to. */
  aim(shake) {
    super.aim(shake);
    const { position } = this.lens, radius = Math.hypot(position.x, position.z);
    if (!this.watching || position.y > 2.7) return;
    if (this.fresh || radius < WIRE - ROOM * 2 || radius > WIRE + ROOM * 2) this.inside = radius < WIRE + ROOM;
    const to = this.inside ? Math.min(radius, WIRE - ROOM) : Math.max(radius, WIRE + ROOM);
    if (to === radius) return;
    position.x *= to / radius;
    position.z *= to / radius;
    this.lens.up.copy(UP);
    this.lens.lookAt(this.focus);
  }
}
