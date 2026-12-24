// Animation clips do not know how round a pig is. This moves his elbows out until his arms, and whatever he carries, clear his belly and head, and keeps his soles on the plate.
import * as THREE from 'three';
import { place } from '../pig/shell.js';

const { Vector3, Quaternion } = THREE;
const STEP = 0.03, WIDEST = 0.9; // radians a joint is turned at a time, and at most
const AIR = 0.012; // room left between sleeve and belly

const p = new Vector3(), axis = new Vector3(), sideways = new Vector3(), turn = new Quaternion(), local = new Quaternion();

export class Posture {
  /** body: what trace() in shell.js returns; held: what carried() does. */
  constructor(body, bones, held) {
    this.body = body;
    const of = (pattern) => body.shell.filter(({ part }) => pattern.test(part));
    this.trunk = of(/^(Hips|Spine|Chest|Head)$/);
    this.soles = of(/^Foot/);
    this.rows = new Float32Array(this.trunk.length * 12);
    // First the arms, each from the shoulder, then what they carry, from the wrist.
    const joint = (name, away, lobes) => ({ bone: bones[name], away, lobes, pose: bones[name].quaternion.clone() });
    this.joints = [
      ...[['L', 1], ['R', -1]].map(([side, away]) => joint(`UpperArm${side}`, away, [...of(new RegExp(`^(LowerArm|Hand)${side}$`)), ...of(new RegExp(`^UpperArm${side}$`)).map((lobe) => ({ ...lobe, hull: lobe.elbow }))])),
      ...held.map((prop) => joint(prop.part, prop.part.endsWith('L') ? 1 : -1, [prop])),
    ];
  }

  /** Take last frame's corrections back; the mixer skips values it believes are unchanged. */
  relax() { for (const { bone, pose } of this.joints) bone.quaternion.copy(pose); }

  /** The hull of some lobes in the world. */
  skin(lobes) {
    return lobes.flatMap(({ part, hull, seat }) => {
      const { position, rotation } = this.body.frames[part], points = [];
      for (let k = 0; k < hull.length; k += 3) points.push(new Vector3().fromArray(hull, k).add(seat).applyQuaternion(rotation).add(position));
      return points;
    });
  }

  /** Turn every joint outwards until all it moves is clear of the trunk and the head. */
  spread() {
    const { rows, trunk, body: { frames } } = this;
    place(trunk, frames, rows);
    for (const { bone, away, lobes, pose } of this.joints) {
      pose.copy(bone.quaternion);
      const pivot = bone.getWorldPosition(new Vector3()), points = this.skin(lobes);
      sideways.set(away, 0, 0).applyQuaternion(frames.Chest.rotation);
      axis.set(0, 0, 0);
      for (const point of points) axis.add(p.copy(point).sub(pivot));
      axis.cross(sideways).normalize(); // turning about this takes it outwards, wherever it points
      let angle = 0;
      while (angle < WIDEST && !this.clear(points, pivot, turn.setFromAxisAngle(axis, angle))) angle += STEP;
      if (angle === 0) continue;
      bone.parent.getWorldQuaternion(local);
      bone.quaternion.premultiply(turn.premultiply(local.clone().invert()).multiply(local));
      bone.updateWorldMatrix(false, true);
      this.body.update();
    }
  }

  /** Whether points stay outside the trunk when turned about a pivot. */
  clear(points, pivot, turned) {
    const { rows, trunk } = this;
    return points.every((point) => {
      const { x, y, z } = p.copy(point).sub(pivot).applyQuaternion(turned).add(pivot);
      for (let k = 0; k < rows.length; k += 12) {
        const a = rows[k] * x + rows[k + 1] * y + rows[k + 2] * z + rows[k + 3], b = rows[k + 4] * x + rows[k + 5] * y + rows[k + 6] * z + rows[k + 7], c = rows[k + 8] * x + rows[k + 9] * y + rows[k + 10] * z + rows[k + 11];
        if (Math.sqrt(a * a + b * b + c * c) < 1 + AIR / trunk[k / 12].girth) return false;
      }
      return true;
    });
  }

  /** How far the lowest sole is below a height. */
  sunk(floor) { return Math.max(0, ...this.skin(this.soles).map(({ y }) => floor - y)); }
}
