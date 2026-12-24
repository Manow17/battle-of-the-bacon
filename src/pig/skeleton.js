// Bridge between the glTF skeleton and the physics bodies.
// A "delta" is a bone's rotation away from its rest pose, expressed in model axes: +X the pig's left, +Y up, +Z forward.
import * as THREE from 'three';

const ORDER = ['Root', 'Hips', 'Spine', 'Chest', 'Neck', 'Head', 'Belly', ...['L', 'R'].flatMap((s) =>
  ['UpperArm', 'LowerArm', 'Hand', 'UpperLeg', 'LowerLeg', 'Foot', 'Toe'].map((n) => n + s))];
const TORSO = new Set(['Hips', 'Spine', 'Chest', 'Neck', 'Head']); // overlays add to these and replace the limbs
// Bones without a body of their own ride along with one that has.
const CARRIER = { Spine: 'Chest', Belly: 'Chest', Neck: 'Chest', HandL: 'LowerArmL', HandR: 'LowerArmR', ToeL: 'FootL', ToeR: 'FootR' };
const RAD = Math.PI / 180;

const euler = new THREE.Euler();
const turn = new THREE.Quaternion();
const goal = new THREE.Quaternion();

/** Quaternion of [pitch, yaw, roll] in degrees. */
export function twist([x, y = 0, z = 0], out = turn) {
  return out.setFromEuler(euler.set(x * RAD, y * RAD, z * RAD, 'YZX'));
}

export class Skeleton {
  constructor(model) {
    this.model = model;
    this.bones = {};
    this.rest = {}; // model-space rest transforms
    model.traverse((node) => {
      if (!node.isSkinnedMesh) return;
      node.skeleton.bones.forEach((bone, i) => {
        if (this.bones[bone.name]) return;
        const position = new THREE.Vector3(), quaternion = new THREE.Quaternion();
        node.skeleton.boneInverses[i].clone().invert().decompose(position, quaternion, new THREE.Vector3());
        this.bones[bone.name] = bone;
        this.rest[bone.name] = { position, quaternion, inverse: quaternion.clone().invert() };
      });
    });
    this.names = ORDER.filter((name) => this.bones[name]);
    this.parent = Object.fromEntries(this.names.map((name) => [name, name === 'Root' ? null : this.bones[name].parent.name]));
    this.anim = Object.fromEntries(this.names.map((name) => [name, this.bones[name].quaternion.clone()]));
    this.delta = Object.fromEntries(this.names.map((name) => [name, new THREE.Quaternion()]));
    this.world = Object.fromEntries(this.names.map((name) => [name, new THREE.Quaternion()]));
    this.spot = Object.fromEntries(this.names.map((name) => [name, new THREE.Vector3()]));
    this.hipsLocal = this.bones.Hips.position.clone();
    this.hipsHeight = this.rest.Hips.position.y;
  }

  /** Put the clip's pose back before the mixer runs; it skips values it believes are unchanged. */
  restore() {
    for (const name of this.names) this.bones[name].quaternion.copy(this.anim[name]);
    this.bones.Hips.position.copy(this.hipsLocal);
  }

  /** Remember what the mixer produced. */
  capture() {
    for (const name of this.names) this.anim[name].copy(this.bones[name].quaternion);
    this.hipsLocal.copy(this.bones.Hips.position);
    const root = this.rest.Root;
    this.hipsHeight = this.hipsLocal.clone().applyQuaternion(root.quaternion).add(root.position).y;
  }

  /** Model-space deltas of the clip pose with an overlay {bone: [pitch, yaw, roll]} on top. */
  solve(overlay, weight = 1) {
    for (const name of this.names) {
      const { inverse } = this.rest[name];
      const parent = this.parent[name];
      const out = this.delta[name];
      if (!parent) { out.identity(); continue; }
      out.copy(this.rest[parent].quaternion).multiply(this.anim[name]).multiply(inverse);
      const extra = overlay?.[name];
      if (extra) {
        twist(extra, goal);
        if (TORSO.has(name)) goal.multiply(out);
        out.slerp(goal, weight);
      }
      out.premultiply(this.delta[parent]);
    }
    return this.delta;
  }

  /** Put every visible bone exactly where the physics has its body part. frames: part -> { position, rotation, origin }. */
  show(frames) {
    const { bones, rest, world, spot, parent } = this;
    bones.Root.quaternion.copy(rest.Root.quaternion);
    world.Root.copy(rest.Root.quaternion);
    spot.Root.copy(rest.Root.position);
    for (const name of this.names) {
      if (name === 'Root') continue;
      const { position, rotation, origin } = frames[CARRIER[name] ?? name];
      spot[name].copy(rest[name].position).sub(origin).applyQuaternion(rotation).add(position);
      goal.copy(rotation);
      if (name === 'Neck') goal.slerp(frames.Head.rotation, 0.5); // a soft neck between two solid ends
      world[name].copy(goal).multiply(rest[name].quaternion);
      turn.copy(world[parent[name]]).invert();
      bones[name].quaternion.copy(turn).multiply(world[name]);
      bones[name].position.copy(spot[name]).sub(spot[parent[name]]).applyQuaternion(turn);
    }
  }
}
