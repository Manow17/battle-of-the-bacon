// Every attack as data: key poses, the body parts that hit, and how hard.
// Poses are [pitch, yaw, roll] degrees per bone. "s" is the attacking side, "o" the other one.
// Positive pitch leans forward or swings a hanging limb back; yaw and roll are written for the left side.

export const GUARD = {
  Hips: [6, 0, 0], Spine: [3, 0, 0], Chest: [2, 0, 0], Head: [-8, 0, 0],
  UpperArms: [-46, -8, 8], LowerArms: [-98, 0, 0], Hands: [-14, 0, 0],
  UpperArmo: [-40, -10, 6], LowerArmo: [-102, 0, 0], Hando: [-14, 0, 0],
};
export const BLOCK = {
  Hips: [10, 0, 0], Spine: [6, 0, 0], Chest: [6, 0, 0], Head: [10, 0, 0],
  UpperArms: [-74, -30, 0], LowerArms: [-112, 0, 0], Hands: [-10, 0, 0],
  UpperArmo: [-74, -30, 0], LowerArmo: [-112, 0, 0], Hando: [-10, 0, 0],
};
export const AIRBORNE = {
  Hips: [6, 0, 0], UpperArms: [-28, 0, 62], LowerArms: [-28, 0, 0], UpperArmo: [-28, 0, 62], LowerArmo: [-28, 0, 0],
  UpperLegs: [-62, 0, 8], LowerLegs: [80, 0, 0], UpperLego: [-20, 0, 8], LowerLego: [62, 0, 0],
};
export const CHEER = {
  Hips: [-4, 0, 0], Chest: [-6, 0, 0], Head: [-16, 0, 0],
  UpperArms: [-150, 0, 34], LowerArms: [-28, 0, 0], UpperArmo: [-150, 0, 34], LowerArmo: [-28, 0, 0],
};

const jab = (reach) => [
  { t: 0, p: {} },
  { t: 0.07, p: { Chest: [2, 16, 0], UpperArms: [-14, 12, 14], LowerArms: [-122, 0, 0] } },
  { t: 0.16, p: { Hips: [9, -8, 0], Chest: [6, -26, 0], UpperArms: [-86, -12, 0], LowerArms: [-reach, 0, 0], Hands: [0, 0, 0] } },
  { t: 0.24, p: { Hips: [9, -8, 0], Chest: [6, -26, 0], UpperArms: [-86, -12, 0], LowerArms: [-reach, 0, 0], Hands: [0, 0, 0] } },
];

export const MOVES = {
  jab: {
    time: 0.32, hit: [0.09, 0.24], parts: ['LowerArm'], role: 'fist', speed: 8.5, aim: 'head',
    damage: 5, knock: 1.3, lift: 0.2, poise: 14, cost: 7, lunge: 2.6, keys: jab(8), next: 'cross',
  },
  cross: {
    time: 0.36, hit: [0.09, 0.26], parts: ['LowerArm'], role: 'fist', speed: 9.5, aim: 'head',
    damage: 7, knock: 1.8, lift: 0.3, poise: 20, cost: 9, lunge: 3.0, keys: jab(4), next: 'uppercut',
  },
  uppercut: {
    time: 0.62, hit: [0.17, 0.44], parts: ['LowerArm'], role: 'fist', speed: 11, aim: 'head', rise: 0.4,
    damage: 12, knock: 2.6, lift: 3.1, poise: 46, cost: 14, lunge: 4.4, heavy: true,
    keys: [
      { t: 0, p: {} },
      { t: 0.15, p: { Hips: [20, 14, 0], Chest: [12, 24, 0], Head: [-20, 0, 0], UpperArms: [34, 0, 12], LowerArms: [-84, 0, 0] } },
      { t: 0.28, p: { Hips: [-6, -12, 0], Chest: [-12, -30, 0], UpperArms: [-138, -10, 0], LowerArms: [-46, 0, 0] } },
      { t: 0.46, p: { Hips: [-6, -12, 0], Chest: [-12, -30, 0], UpperArms: [-146, -10, 0], LowerArms: [-40, 0, 0] } },
    ],
  },
  kick: {
    time: 0.58, hit: [0.17, 0.36], parts: ['LowerLeg', 'Foot'], role: 'foot', speed: 9.5, aim: 'belly',
    damage: 9, knock: 4.4, lift: 0.8, poise: 32, cost: 15, lunge: 2.2, heavy: true,
    keys: [
      { t: 0, p: {} },
      { t: 0.15, p: { Hips: [-6, 0, 0], Spine: [-4, 0, 0], UpperLegs: [-78, 0, 4], LowerLegs: [104, 0, 0], UpperArms: [-20, 0, 34], UpperArmo: [-50, 0, 26] } },
      { t: 0.27, p: { Hips: [-16, 0, 0], Spine: [-10, 0, 0], Head: [12, 0, 0], UpperLegs: [-88, 0, 2], LowerLegs: [4, 0, 0], Foots: [-14, 0, 0], UpperArms: [10, 0, 44], UpperArmo: [-40, 0, 40] } },
      { t: 0.38, p: { Hips: [-16, 0, 0], Spine: [-10, 0, 0], Head: [12, 0, 0], UpperLegs: [-86, 0, 2], LowerLegs: [8, 0, 0], UpperArms: [10, 0, 44], UpperArmo: [-40, 0, 40] } },
    ],
  },
  bash: {
    time: 0.78, hit: [0.24, 0.52], parts: ['Chest'], role: 'belly', speed: 0, aim: 'belly',
    damage: 13, knock: 6.2, lift: 2.0, poise: 70, cost: 28, lunge: 7.2, heavy: true, recoil: 2.4,
    keys: [
      { t: 0, p: {} },
      { t: 0.22, p: { Hips: [16, 0, 0], Spine: [10, 0, 0], Head: [-16, 0, 0], UpperArms: [40, 0, 26], LowerArms: [-40, 0, 0], UpperArmo: [40, 0, 26], LowerArmo: [-40, 0, 0] } },
      { t: 0.34, p: { Hips: [-14, 0, 0], Spine: [-12, 0, 0], Chest: [-8, 0, 0], Head: [6, 0, 0], UpperArms: [24, 0, 62], LowerArms: [-16, 0, 0], UpperArmo: [24, 0, 62], LowerArmo: [-16, 0, 0] } },
      { t: 0.54, p: { Hips: [-14, 0, 0], Spine: [-12, 0, 0], Chest: [-8, 0, 0], Head: [6, 0, 0], UpperArms: [24, 0, 62], LowerArms: [-16, 0, 0], UpperArmo: [24, 0, 62], LowerArmo: [-16, 0, 0] } },
    ],
  },
  splash: {
    time: 1.4, hit: [0.05, 1.3], parts: ['Chest', 'Hips', 'Head'], role: 'belly', speed: 0, aim: 'belly', airborne: true,
    damage: 17, knock: 4.6, lift: 0.4, poise: 135, cost: 24, lunge: 5.2, heavy: true,
    keys: [
      { t: 0, p: AIRBORNE },
      { t: 0.22, p: { Hips: [68, 0, 0], Spine: [6, 0, 0], Head: [-40, 0, 0], UpperArms: [-120, 0, 60], LowerArms: [-10, 0, 0], UpperArmo: [-120, 0, 60], LowerArmo: [-10, 0, 0], UpperLegs: [14, 0, 16], LowerLegs: [20, 0, 0], UpperLego: [14, 0, 16], LowerLego: [20, 0, 0] } },
    ],
  },
};

const ease = (t) => t * t * (3 - 2 * t);

/** Swap the s/o suffixes for real sides; the right side mirrors yaw and roll. */
export function sided(pose, side) {
  const out = {};
  for (const [name, [x, y, z]] of Object.entries(pose)) {
    const limb = name.match(/^(\w+)([so])$/);
    if (limb && /Arm|Leg|Hand|Foot/.test(limb[1])) {
      const left = (limb[2] === 's') === (side === 'L');
      out[limb[1] + (left ? 'L' : 'R')] = left ? [x, y, z] : [x, -y, -z];
    } else out[name] = side === 'L' ? [x, y, z] : [x, -y, -z];
  }
  return out;
}

export function blend(from, to, k) {
  const out = {};
  for (const name of new Set([...Object.keys(from), ...Object.keys(to)])) {
    const a = from[name] ?? [0, 0, 0], b = to[name] ?? [0, 0, 0];
    out[name] = a.map((value, i) => value + (b[i] - value) * k);
  }
  return out;
}

/** Pose of a move at time t, falling back to the guard outside its keys. */
export function sample(move, t) {
  const keys = [...move.keys, { t: move.time, p: {} }].map((key) => ({ t: key.t, p: { ...GUARD, ...key.p } }));
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1].t) i++;
  return blend(keys[i].p, keys[i + 1].p, ease(Math.min(1, Math.max(0, (t - keys[i].t) / (keys[i + 1].t - keys[i].t)))));
}
