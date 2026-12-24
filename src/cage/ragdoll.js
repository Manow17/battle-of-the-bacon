// Thirteen rigid bodies per pig, shaped like the pig you see. Muscles steer every body towards the animated pose, so any hit bends the pose for real.
import * as THREE from 'three';
import { bend, seated } from '../pig/shell.js';

const { Vector3, Quaternion } = THREE;
const G = 9.81;
const SKIN = 0.004; // hair's breadth kept between solid things
const FORESIGHT = 0.12; // contacts are prepared this far ahead, so nothing fast can skip through

const LIMBS = {
  UpperArm: { parent: 'Chest', mass: 3.5, group: 'arm' },
  LowerArm: { parent: 'UpperArm', mass: 4, group: 'fore' },
  UpperLeg: { parent: 'Hips', mass: 8, group: 'thigh' },
  LowerLeg: { parent: 'UpperLeg', mass: 4, group: 'shin' },
  Foot: { parent: 'LowerLeg', mass: 2, group: 'shin' },
};
const PARTS = {
  Hips: { mass: 24, group: 'core' },
  Chest: { parent: 'Hips', mass: 34, group: 'core' },
  Head: { parent: 'Chest', mass: 10, group: 'core' },
};
for (const [name, part] of Object.entries(LIMBS)) {
  for (const side of ['L', 'R']) PARTS[name + side] = { ...part, parent: LIMBS[part.parent] ? part.parent + side : part.parent };
}
export const PART_NAMES = Object.keys(PARTS);

// What bumps into what. Parts that share a joint never touch each other, except elbows and trunk; the rest of the body does.
const GROUPS = ['core', 'arm', 'fore', 'thigh', 'shin'];
const OWN = { core: ['fore', 'thigh', 'shin'], arm: ['fore'], fore: GROUPS, thigh: ['core', 'fore', 'shin'], shin: ['core', 'fore', 'thigh', 'shin'] };
const ALL = (1 << GROUPS.length) - 1;
const bits = (groups, index) => groups.reduce((sum, group) => sum | 1 << GROUPS.indexOf(group), 0) << (1 + index * GROUPS.length);
export const WORLD_GROUPS = (1 << 16) | 0xffff;
const groupsOf = (group, index) => (bits([group], index) << 16) | 1 | bits(OWN[group], index) | ALL << (1 + (1 - index) * GROUPS.length);

const v = (p) => new Vector3(p.x, p.y, p.z);
const q1 = new Quaternion(), q2 = new Quaternion(), v1 = new Vector3(), v2 = new Vector3();

export class Ragdoll {
  constructor(RAPIER, world, index, shell, weight = 1) {
    Object.assign(this, { RAPIER, world, index, shell, weight });
    this.parts = {};
    this.owner = new Map(); // collider handle -> {name, role}
    this.mass = 0;
    for (const name of PART_NAMES) this.addPart(name, PARTS[name]);
    this.frames = seated(this.parts); // what the capes hang on and keep clear of
    this.tone = 1; // muscle strength
    this.balance = 1; // how hard he is held upright
    this.grounded = true;
    this.setGrip(false);
  }

  addPart(name, spec) {
    const { RAPIER, world } = this;
    const lobes = this.shell.filter((lobe) => lobe.part === name), { origin } = lobes[0];
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(...origin.toArray())
      .setLinearDamping(0.05).setAngularDamping(0.6).setCanSleep(false).setSoftCcdPrediction(FORESIGHT).setCcdEnabled(true));
    const mass = spec.mass * this.weight;
    const solids = lobes.flatMap((lobe) => [{ ...lobe, group: spec.group }, ...lobe.elbow ? [{ ...lobe, hull: lobe.elbow, group: 'fore' }] : []]);
    const colliders = solids.map((lobe) => {
      const collider = world.createCollider(RAPIER.ColliderDesc.convexHull(lobe.hull).setContactSkin(SKIN).setRestitution(0.25)
        .setCollisionGroups(groupsOf(lobe.group, this.index)).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS), body);
      this.owner.set(collider.handle, { name, role: lobe.role });
      return Object.assign(collider, { role: lobe.role, centre: lobe.centre });
    });
    const volume = colliders.reduce((sum, collider) => sum + collider.volume(), 0);
    for (const collider of colliders) collider.setMass(mass * collider.volume() / volume);
    this.mass += mass;
    const part = { name, spec, body, colliders, origin, parent: this.parts[spec.parent] ?? null, before: new Vector3(), position: new Vector3(), rotation: new Quaternion(), spin: new Vector3() };
    this.parts[name] = part;
    if (part.parent) {
      const anchor = origin.clone().sub(part.parent.origin);
      world.createImpulseJoint(RAPIER.JointData.spherical(anchor, { x: 0, y: 0, z: 0 }), part.parent.body, body, true).setContactsEnabled(spec.group === 'arm');
    }
  }

  /** Standing legs are carried by the balance controller and glide over the mat; fallen ones grip it. */
  setGrip(on) {
    if (this.grip === on) return;
    this.grip = on;
    const { Min, Average } = this.RAPIER.CoefficientCombineRule;
    for (const { spec, colliders } of Object.values(this.parts)) {
      const slick = !on && /thigh|shin/.test(spec.group);
      for (const collider of colliders) {
        collider.setFriction(slick ? 0 : 0.7);
        collider.setFrictionCombineRule(slick ? Min : Average);
      }
    }
  }

  place(position, heading) {
    const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), heading);
    for (const { body, origin } of Object.values(this.parts)) {
      body.setTranslation(origin.clone().applyQuaternion(turn).add(position), true);
      body.setRotation(turn, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
    Object.assign(this, { tone: 1, balance: 1, grounded: true });
    this.setGrip(false);
    this.read();
  }

  /** Cache positions, rotations and velocities; `before` is what impacts are measured with. */
  read() {
    this.velocity ??= new Vector3();
    this.velocity.set(0, 0, 0);
    for (const part of Object.values(this.parts)) {
      part.position.copy(part.body.translation());
      part.rotation.copy(part.body.rotation());
      part.before.copy(part.body.linvel());
      part.spin.copy(part.body.angvel());
      this.velocity.addScaledVector(part.before, part.spec.mass * this.weight / this.mass);
    }
    bend(this.frames);
    this.hips = this.parts.Hips.position;
  }

  /** Change the velocity of the whole pig, as if pushed at the centre of mass. */
  push(delta) {
    for (const part of Object.values(this.parts)) {
      part.body.setLinvel(v1.copy(part.body.linvel()).add(delta), true);
    }
  }

  /** One physics step of muscle work. deltas: target pose, heading: which way he faces, rush: per-part extra gain. */
  drive(dt, deltas, heading, rush = {}) {
    q1.setFromAxisAngle(v1.set(0, 1, 0), heading);
    const heading_ = q1.clone();
    for (const name of PART_NAMES) {
      const { parent, body, rotation, spin } = this.parts[name];
      const goal = q2.copy(heading_).multiply(deltas[name]);
      let strength = this.tone;
      const carry = v2.set(0, 0, 0);
      if (parent) {
        // Limbs aim relative to the body part that carries them.
        const relative = deltas[parent.name].clone().invert().multiply(deltas[name]).premultiply(parent.rotation);
        const upright = name === 'Chest' ? this.balance : 0;
        if (upright < 1) goal.copy(relative.slerp(goal, upright));
        carry.copy(parent.spin).multiplyScalar(1 - upright);
      } else strength *= this.balance;

      const error = goal.multiply(rotation.clone().invert());
      if (error.w < 0) error.set(-error.x, -error.y, -error.z, -error.w);
      const angle = 2 * Math.acos(Math.min(1, error.w)), size = Math.hypot(error.x, error.y, error.z);
      const speed = size > 1e-5 ? Math.min(angle * 20 * (rush[name] ?? 1), 30) / size : 0;
      const blend = 1 - Math.exp(-(6 + 55 * strength) * strength * dt * (rush[name] ?? 1));
      carry.add(v1.set(error.x, error.y, error.z).multiplyScalar(speed));
      body.setAngvel(spin.lerp(carry, blend), true);
    }
  }

  /** Hold the pelvis at height and walk it at the wanted ground velocity. */
  support(dt, height, wanted) {
    const grip = this.balance * Math.min(1, 0.25 + this.tone);
    const delta = new Vector3();
    if (this.grounded) {
      const lift = THREE.MathUtils.clamp((height - this.hips.y) * 14, -4, 4);
      delta.y = G * dt * this.balance + (lift - this.velocity.y) * (1 - Math.exp(-28 * this.balance * dt));
      const blend = 1 - Math.exp(-9 * grip * dt);
      delta.x = (wanted.x - this.velocity.x) * blend;
      delta.z = (wanted.z - this.velocity.z) * blend;
    }
    this.push(delta);
  }

  /** World position of a bump such as a fist or the snout. */
  locate(name, role) {
    const { colliders, body } = this.parts[name];
    const { centre } = colliders.find((c) => c.role === role) ?? colliders[0];
    return centre.clone().applyQuaternion(q1.copy(body.rotation())).add(body.translation());
  }
}
