// The solid shape of a pig, measured off the visible mesh: convex hulls for the physics, snug ellipsoids for the cloth.
import * as THREE from 'three';

const { Vector3, Matrix3, Quaternion } = THREE;
const DIRECTIONS = 96; // hull corners are the furthest skin in this many directions
export const WOBBLE = 0.2; // how far the belly may swing, in radians
const LINING = 0.03; // room kept for a cape behind the torso and around the shoulders
const SHOULDERS = 1.05; // height from which a cape goes all the way round
const ELBOWS = 1.0; // height up to which an upper arm counts as elbow
const SHARED = 0.15; // skin that hip and thigh both carry for at least this much belongs to the seat
const SWELL = 0.36; // how much a seat grows when the thigh is lifted square to the hip

// Every bump of the pig: the body part that carries it, the bones whose skin it covers, and what it counts as in a fight.
const LOBES = [
  { part: 'Hips', bones: ['Hips'] },
  { part: 'Chest', role: 'belly', bones: ['Spine', 'Belly'] },
  { part: 'Chest', bones: ['Chest'], where: (p) => p.y < 1.3 },
  { part: 'Chest', bones: ['Chest', 'Neck'], where: (p) => p.y >= 1.3 },
  { part: 'Head', bones: ['Head'], where: (p) => p.y < 1.75 && p.z <= 0.24 },
  { part: 'Head', role: 'snout', bones: ['Head'], where: (p) => p.y < 1.75 && p.z > 0.24 },
  { part: 'Head', bones: ['Head'], where: (p) => p.y >= 1.75 },
  ...['L', 'R'].flatMap((side) => [
    { part: 'UpperArm', bones: ['UpperArm'] },
    { part: 'LowerArm', bones: ['LowerArm'] },
    { part: 'LowerArm', role: 'fist', bones: ['Hand'] },
    { part: 'UpperLeg', bones: ['UpperLeg'] },
    { part: 'Seat', bones: ['Seat'] }, // no body part: the breeches between hip and thigh, for the cape only
    { part: 'LowerLeg', bones: ['LowerLeg'] },
    { part: 'Foot', role: 'foot', bones: ['Foot', 'Toe'] },
  ].map((lobe) => ({ ...lobe, part: lobe.part + side, bones: lobe.bones.map((bone) => bone + side) }))),
];

// Where each part pivots, if not at the bone of the same name.
const PIVOT = { Chest: 'Spine', SeatL: 'UpperLegL', SeatR: 'UpperLegR' };

/** Evenly spread directions on a sphere. */
const compass = Array.from({ length: DIRECTIONS }, (_, i) => {
  const y = 1 - 2 * (i + 0.5) / DIRECTIONS, r = Math.sqrt(1 - y * y), turn = i * Math.PI * (3 - Math.sqrt(5));
  return new Vector3(Math.cos(turn) * r, y, Math.sin(turn) * r);
});

/** Rest-pose skin of every bone, without capes and carried props. */
function skinByBone(model, rest) {
  const skin = {};
  const point = new Vector3();
  model.traverse((mesh) => {
    if (!mesh.isSkinnedMesh || mesh.parent.name === 'Prop') return;
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
    const names = mesh.skeleton.bones.map((bone) => bone.name);
    for (let i = 0; i < position.count; i++) {
      let heaviest = 0, owner = null, cape = false;
      const share = {};
      for (let k = 0; k < 4; k++) {
        const weight = skinWeight.getComponent(i, k), name = names[skinIndex.getComponent(i, k)];
        cape ||= weight > 0.01 && name.startsWith('Cape');
        share[name] = weight;
        if (weight > heaviest) { heaviest = weight; owner = name; }
      }
      if (cape) continue;
      point.fromBufferAttribute(position, i).applyMatrix4(mesh.bindMatrix);
      (skin[owner] ??= []).push(point.clone());
      for (const side of ['L', 'R']) if (Math.min(share.Hips ?? 0, share[`UpperLeg${side}`] ?? 0) > SHARED) (skin[`Seat${side}`] ??= []).push(point.clone());
    }
  });
  // The belly swings, so its shape has to cover both ends of the swing.
  const pivot = rest.Belly.position, swing = new Vector3(1, 0, 0);
  skin.Belly = [-WOBBLE, 0, WOBBLE].flatMap((angle) => skin.Belly.map((p) => p.clone().sub(pivot).applyAxisAngle(swing, angle).add(pivot)));
  return skin;
}

/** The outermost points, one per compass direction. */
function corners(points) {
  const found = new Set();
  for (const direction of compass) {
    let best = points[0], reach = -Infinity;
    for (const point of points) {
      const along = point.dot(direction);
      if (along > reach) { reach = along; best = point; }
    }
    found.add(best);
  }
  return [...found];
}

/** Smallest ellipsoid around the points (Khachiyan): |shape * (p - centre)| <= 1 holds for every point. */
function ellipsoid(points) {
  const n = points.length, weights = new Array(n).fill(1 / n);
  const spread = (centre) => {
    const m = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    points.forEach((p, i) => {
      const d = [p.x - centre.x, p.y - centre.y, p.z - centre.z];
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) m[r * 3 + c] += weights[i] * d[r] * d[c];
    });
    return new Matrix3().set(...m);
  };
  const middle = () => points.reduce((sum, p, i) => sum.addScaledVector(p, weights[i]), new Vector3());
  for (let round = 0; round < 60; round++) {
    const centre = middle(), inverse = spread(centre).invert();
    let worst = 0, far = -Infinity;
    points.forEach((p, i) => {
      const d = p.clone().sub(centre), distance = d.dot(d.clone().applyMatrix3(inverse)) + 1;
      if (distance > far) { far = distance; worst = i; }
    });
    const step = (far - 4) / (4 * (far - 1));
    if (step < 1e-3) break;
    weights.forEach((w, i) => { weights[i] = w * (1 - step) + (i === worst ? step : 0); });
  }
  const centre = middle(), inverse = spread(centre).invert();
  const reach = Math.max(...points.map((p) => { const d = p.clone().sub(centre); return d.dot(d.clone().applyMatrix3(inverse)); }));
  return { centre, shape: root(inverse.multiplyScalar(1 / reach)) };
}

/** Upper triangular U with UᵀU = m, so |U d|² = d·m·d. */
function root(m) {
  const [a, , , b, d, , c, e, f] = m.elements;
  const x = Math.sqrt(a), y = b / x, z = c / x, u = Math.sqrt(d - y * y), v = (e - y * z) / u;
  return new Matrix3().set(x, y, z, 0, u, v, 0, 0, Math.sqrt(f - z * z - v * v));
}

/** Half the longest axis of an ellipsoid with that shape. */
function longest(shape) {
  const out = shape.clone().invert(), both = out.clone().transpose().multiply(out), axis = new Vector3(1, 1, 1);
  for (let round = 0; round < 100; round++) axis.applyMatrix3(both).normalize(); // turns towards the longest one
  return axis.applyMatrix3(out).length();
}

/** Measure a pig in its rest pose. `rest` holds the model-space rest transform of every bone. Upper arms also get the hull of their `elbow`: shoulders grow out of the trunk, elbows must not. */
export function measure(model, rest) {
  const skin = skinByBone(model, rest), caped = Boolean(rest.Cape11);
  return LOBES.map(({ part, role, bones, where }) => {
    const name = part.replace(/[LR]$/, '');
    const origin = rest[PIVOT[part] ?? part].position;
    const points = corners(bones.flatMap((bone) => skin[bone] ?? []).filter((p) => !where || where(p)));
    const bubble = ellipsoid(points);
    const hull = points.map((p) => {
      const out = p.clone().sub(origin);
      if (caped && (name === 'Hips' || name === 'Chest') && (p.z < 0 || p.y > SHOULDERS)) out.add(p.clone().sub(bubble.centre).setY(0).setLength(LINING));
      return out;
    });
    const elbow = name === 'UpperArm' ? new Float32Array(corners(points.filter((p) => p.y < ELBOWS)).flatMap((p) => p.clone().sub(origin).toArray())) : null;
    const reach = Math.max(...points.map((p) => p.distanceTo(bubble.centre))), girth = 1 / Math.cbrt(bubble.shape.determinant()), long = longest(bubble.shape);
    return { part, role, origin, hull: new Float32Array(hull.flatMap((p) => p.toArray())), centre: bubble.centre.sub(origin), shape: bubble.shape, reach, girth, long, elbow };
  });
}

/** Hulls of what he holds in his hands. */
export function carried(model, rest) {
  const skin = {}, isProp = (mesh) => mesh.isSkinnedMesh && mesh.parent.name === 'Prop';
  model.traverse((mesh) => {
    if (!isProp(mesh)) return;
    const { position, skinIndex } = mesh.geometry.attributes;
    for (let i = 0; i < position.count; i++) (skin[mesh.skeleton.bones[skinIndex.getX(i)].name] ??= []).push(new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.bindMatrix));
  });
  return Object.entries(skin).map(([part, points]) => ({ part, hull: new Float32Array(corners(points).flatMap((p) => p.sub(rest[part].position).toArray())), seat: new Vector3() }));
}

/** Adds the two seats to the frames of a pig's body parts. They sit on the hip joint and turn half as far as the thigh, once bend() is told to. */
export function seated(frames) {
  const seat = (side) => ({ origin: frames[`UpperLeg${side}`].origin, position: frames[`UpperLeg${side}`].position, rotation: new Quaternion(), size: 1 });
  return { ...frames, SeatL: seat('L'), SeatR: seat('R') };
}

export function bend(frames) {
  for (const side of ['L', 'R']) {
    const seat = frames[`Seat${side}`], from = frames.Hips.rotation, to = frames[`UpperLeg${side}`].rotation;
    seat.rotation.slerpQuaternions(from, to, 0.5);
    seat.size = 1 + SWELL * (1 - Math.cos(from.angleTo(to)));
  }
}

/** The same shape carried by an animated skeleton instead of physics: every lobe rides on a bone. Call update() once the bones are posed. */
export function trace(shell, { bones, rest }) {
  const riding = {}, own = { belly: () => 'Spine', fist: (part) => part.replace('LowerArm', 'Hand') };
  const lobes = shell.map((lobe) => {
    const part = own[lobe.role]?.(lobe.part) ?? lobe.part, origin = (rest[part] ?? rest[PIVOT[part]]).position;
    if (rest[part]) riding[part] ??= { origin, position: new Vector3(), rotation: new Quaternion() };
    const seat = lobe.origin.clone().sub(origin); // where the lobe sits on that bone
    return { ...lobe, part, origin, seat, centre: lobe.centre.clone().add(seat) };
  });
  const frames = seated(riding);
  const update = () => {
    for (const [name, { position, rotation }] of Object.entries(riding)) {
      bones[name].getWorldPosition(position);
      bones[name].getWorldQuaternion(rotation).multiply(rest[name].inverse);
    }
    bend(frames);
  };
  return { shell: lobes, frames, update };
}

const world = new Matrix3(), turn = new THREE.Matrix4(), back = new Quaternion(), centre = new Vector3();

/** Ellipsoids in world space, three rows each: q = rows * (p, 1) is inside when |q| < 1. frames: part -> { position, rotation }. */
export function place(shell, frames, rows = new Float32Array(shell.length * 12)) {
  shell.forEach((lobe, i) => {
    const { position, rotation, size = 1 } = frames[lobe.part];
    world.setFromMatrix4(turn.makeRotationFromQuaternion(back.copy(rotation).invert())).premultiply(lobe.shape).multiplyScalar(1 / size);
    centre.copy(lobe.centre).applyQuaternion(rotation).add(position);
    const m = world.elements;
    for (let r = 0; r < 3; r++) rows.set([m[r], m[r + 3], m[r + 6], -(m[r] * centre.x + m[r + 3] * centre.y + m[r + 6] * centre.z)], i * 12 + r * 4);
  });
  return rows;
}
