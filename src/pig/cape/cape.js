// A royal cape: one sheet of simulated cloth, pinned round the collar.
// It is solid: neither the threads nor anything sewn on them ends up inside a pig, a wall or the floor.
import * as THREE from 'three';
import { place } from '../shell.js';
import { COLLAR, COLS, ROWS, TALL, WIDE, drape, refine } from './pattern.js';
import { PLANES, UNDER, sew } from './seams.js';

const { Vector3 } = THREE;
const COUNT = COLS * ROWS, FINE = WIDE * TALL;
const ROUNDS = 8; // times per step the cloth is pulled straight and pushed out
const GAP = 0.016; // threads stay this far off anything solid, so the weave between them does too
const SWEPT = 0.62; // thrown back over the shoulders: share of the way round the pig that is still covered
const THROW = 8; // rows it takes to get there, once past the collar
const FAR = 99;
const PATCH = 5; // threads along one side of a patch: what is nowhere near a patch need not be looked at thread by thread
const TUCKED = 0.78, EDGE = 3; // cloth modelled this deep inside him, within so many threads of the front edges, stays there
const SLACK = 4; // threads it takes from a tuck until the cloth is free to go over a limb
const RIDGE = { top: 1.1, slope: 0.5, wide: 2.2 }; // the tent cloth makes over a limb, in limb radii
const SLIP = 1e-6; // what rounding may add up to
const STARCH = 900, MANTLE = 9; // how stiffly the collar stands up, and the row where that ends

/** What surrounds a cape. walls: (x, z, limit) planes; foe: { shell, frames } of another pig. */
export const OPEN = { floor: -1e4, walls: [], foe: null };

const LIMB = /Arm|Hand|Leg|Foot/;
const p = new Vector3(), goal = new Vector3(), way = new Vector3(), inner = new Vector3(), ray = new Vector3();

export class Cape {
  /** frames: the pig's own body parts, part -> { position, rotation, origin }, kept up to date by whoever moves him. */
  constructor(model, sheet, shell, frames, swept = SWEPT) {
    Object.assign(this, { shell, frames, rest: sheet });
    this.pinned = this.pin();
    this.free = this.freedom();
    this.coarse = this.grid(COLS, ROWS);
    this.close = this.grid(WIDE, TALL);
    this.hang = this.sweep(swept);
    this.now = new Float32Array(COUNT * 3);
    this.old = new Float32Array(COUNT * 3);
    this.fine = new Float32Array(FINE * 3);
    this.across = new Float32Array(FINE * 3);
    this.outward = new Float32Array(FINE * 3);
    this.threads = this.warp();
    this.drops = this.lengths();
    this.solids = [];
    this.surroundings = OPEN;
    this.texture = new THREE.DataTexture(new Float32Array(WIDE * 3 * (TALL + 2) * 4), WIDE * 3, TALL + 2, THREE.RGBAFormat, THREE.FloatType);
    this.snug = this.fit();
    this.uniforms = { sheet: { value: this.texture }, snug: { value: this.snugness() }, solids: { value: 0 }, planes: { value: Array.from({ length: PLANES }, () => new THREE.Vector4(0, 0, 0, 1)) } };
    sew(model, this.uniforms);
    this.reset();
  }

  /** The shape it likes to hang in: the modelled one, thrown back. What goes round the pig cannot go down. */
  sweep(share) {
    const { rest, free } = this, out = rest.slice();
    for (let n = COLS; n < COUNT; n++) {
      const k = n * 3, up = k - COLS * 3, x = rest[k], z = rest[k + 2], wide = Math.hypot(x, z);
      const row = Math.floor(n / COLS), thrown = THREE.MathUtils.clamp((row - COLLAR) / THROW, 0, 1) * free[(row * WIDE + n % COLS) * 2];
      const turn = Math.atan2(x, -z) * (1 - (1 - share) * thrown);
      out[k] = Math.sin(turn) * wide;
      out[k + 2] = -Math.cos(turn) * wide;
      const length = Math.hypot(x - rest[up], rest[k + 1] - rest[up + 1], z - rest[up + 2]), aside = Math.hypot(out[k] - out[up], out[k + 2] - out[up + 2]);
      out[k + 1] = out[up + 1] - Math.sqrt(Math.max(0, length * length - aside * aside));
    }
    return out;
  }

  /** Held by the pig himself: the top of the collar, its front corners by the brooch, and what is tucked under his armour. */
  pin() {
    const lobes = this.still();
    return Uint8Array.from({ length: COUNT }, (_, n) => {
      const row = Math.floor(n / COLS), edge = Math.min(n % COLS, COLS - 1 - n % COLS);
      if (row === 0 || (row <= COLLAR && edge === 0)) return 1;
      if (row > COLLAR * 2 || edge >= EDGE) return 0;
      goal.fromArray(this.rest, n * 3);
      return lobes.some((at) => within(at, goal).length() < TUCKED) ? 1 : 0;
    });
  }

  /** How free every fine crossing is to change sides of a limb. Next to a pin it is not: the cloth would tear. */
  freedom() {
    const pins = [];
    this.pinned.forEach((held, n) => { if (held && n >= COLS) pins.push([n % COLS, Math.floor(n / COLS)]); });
    return Float32Array.from({ length: FINE }, (_, n) => {
      const near = Math.min(...pins.map(([column, row]) => Math.hypot(column - n % WIDE / 2, row - Math.floor(n / WIDE) / 2)));
      return THREE.MathUtils.clamp((near - 1) / SLACK, 0, 1);
    });
  }

  /** His lobes the way he was modelled. */
  still() {
    const frames = Object.fromEntries(this.shell.map(({ part, origin }) => [part, { position: origin, rotation: new THREE.Quaternion() }])), rows = place(this.shell, frames);
    return this.shell.map((_, i) => rows.subarray(i * 12, i * 12 + 12));
  }

  /** Pairs of crossings and the distances allowed between them: [a, b, least, most, how much a gives, how much b gives]. */
  warp() {
    const pairs = [];
    const tie = (a, b, least, most) => {
      const length = Math.hypot(...[0, 1, 2].map((k) => this.rest[a * 3 + k] - this.rest[b * 3 + k]));
      const give = [a, b].map((n) => 1 - this.pinned[n]), sum = give[0] + give[1];
      if (sum) pairs.push(a, b, length * least, length * most, give[0] / sum, give[1] / sum);
    };
    for (let r = 1; r < ROWS; r++) {
      for (let i = 0; i < COLS; i++) {
        const n = r * COLS + i;
        tie(n, n - COLS, 0.92, 1.01);
        if (i) tie(n, n - 1, 0.5, 1.02);
        if (i) tie(n, n - COLS - 1, 0.7, 1.05);
        if (i < COLS - 1) tie(n, n - COLS + 1, 0.7, 1.05);
        if (r > 1) tie(n, n - 2 * COLS, 0.75, 1.02); // these two keep creases round
        if (i > 1) tie(n, n - 2, 0.5, 1.02);
      }
    }
    return new Float32Array(pairs);
  }

  /** The pin every crossing hangs from, and how far it can get from there. */
  lengths() {
    const pin = new Uint16Array(COUNT), reach = new Float32Array(COUNT);
    for (let n = 0; n < COUNT; n++) {
      if (this.pinned[n]) { pin[n] = n; continue; }
      const up = n - COLS;
      pin[n] = pin[up];
      reach[n] = reach[up] + Math.hypot(...[0, 1, 2].map((k) => this.rest[n * 3 + k] - this.rest[up * 3 + k])) * 1.02;
    }
    return { pin, reach };
  }

  /** Where every fine crossing was modelled, as each of his own lobes sees it: a cowl tucked under a shoulder plate may stay there. */
  fit() {
    const rest = refine(this.rest, new Float32Array(FINE * 3));
    const held = (row, column) => this.pinned[(row >> 1) * COLS + (column >> 1)] && this.pinned[((row + 1) >> 1) * COLS + ((column + 1) >> 1)];
    return this.still().map((at) => {
      const out = new Float32Array(FINE * 3).fill(FAR); // below the collar both he and the cloth move too much for this
      for (let n = 0; n < FINE; n++) {
        const row = Math.floor(n / WIDE);
        if (row <= COLLAR * 2 || held(row, n % WIDE)) within(at, goal.fromArray(rest, n * 3)).toArray(out, n * 3);
      }
      return out;
    });
  }

  /** The same for the graphics card, lobe under lobe. */
  snugness() {
    const data = new Uint16Array(FINE * this.snug.length * 4);
    this.snug.forEach((lobe, i) => {
      for (let n = 0; n < FINE; n++) for (let axis = 0; axis < 3; axis++) data[(i * FINE + n) * 4 + axis] = THREE.DataUtils.toHalfFloat(lobe[n * 3 + axis]);
    });
    const texture = new THREE.DataTexture(data, WIDE, TALL * this.snug.length, THREE.RGBAFormat, THREE.HalfFloatType);
    texture.minFilter = texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    return texture;
  }

  reset() {
    this.carry(this.hang, this.now);
    this.old.set(this.now);
    this.pace = 1 / 60;
  }

  /** Rest-shape points carried rigidly by the chest. */
  carry(from, out, count = COUNT) {
    const { origin, rotation, position } = this.frames.Chest;
    for (let k = 0; k < count * 3; k += 3) p.fromArray(from, k).sub(origin).applyQuaternion(rotation).add(position).toArray(out, k);
  }

  /** Move on by dt and hand the sheet to the graphics card. stiffness: 1 hangs in shape, 0 is a loose rag. */
  update(dt, stiffness, surroundings = OPEN) {
    this.surroundings = surroundings;
    this.survey();
    if (dt > 0) this.step(dt, stiffness);
    this.show();
  }

  step(dt, stiffness) {
    const { now, old, hang } = this, { origin, rotation, position } = this.frames.Chest;
    const spring = (2 + 40 * stiffness) * dt * dt, fall = 9.81 * (1 - 0.5 * stiffness) * dt * dt, keep = Math.exp(-2.4 * dt) * dt / this.pace;
    this.pace = dt;
    this.carry(this.rest, now, COLS);
    for (let k = COLS * 3; k < COUNT * 3; k += 3) {
      if (this.pinned[k / 3]) { goal.fromArray(this.rest, k).sub(origin).applyQuaternion(rotation).add(position).toArray(now, k); continue; }
      const hold = spring + Math.max(0, 1 - k / (COLS * 3 * MANTLE)) ** 2 * STARCH * dt * dt;
      goal.fromArray(hang, k).sub(origin).applyQuaternion(rotation).add(position);
      for (let axis = 0; axis < 3; axis++) {
        const at = now[k + axis], next = at + (at - old[k + axis]) * keep + (goal.getComponent(axis) - at) * hold;
        old[k + axis] = at;
        now[k + axis] = axis === 1 ? next - fall : next;
      }
    }
    for (let round = 0; round < ROUNDS; round++) {
      this.pull();
      if (round % 2) this.push(now, this.coarse, old);
    }
  }

  /** Cloth keeps its lengths, thread by thread and from pin to hem. */
  pull() {
    const { now, threads, drops } = this;
    for (let t = 0; t < threads.length; t += 6) {
      const a = threads[t] * 3, b = threads[t + 1] * 3;
      const x = now[b] - now[a], y = now[b + 1] - now[a + 1], z = now[b + 2] - now[a + 2], length = Math.sqrt(x * x + y * y + z * z) + 1e-9;
      const wanted = length < threads[t + 2] ? threads[t + 2] : length > threads[t + 3] ? threads[t + 3] : length;
      if (wanted === length) continue;
      const k = 1 - wanted / length, i = k * threads[t + 4], j = k * threads[t + 5];
      now[a] += x * i; now[a + 1] += y * i; now[a + 2] += z * i;
      now[b] -= x * j; now[b + 1] -= y * j; now[b + 2] -= z * j;
    }
    for (let n = COLS; n < COUNT; n++) {
      const k = n * 3, pin = drops.pin[n] * 3, x = now[k] - now[pin], y = now[k + 1] - now[pin + 1], z = now[k + 2] - now[pin + 2];
      const over = drops.reach[n] / (Math.sqrt(x * x + y * y + z * z) + 1e-9);
      if (over < 1) { now[k] = now[pin] + x * over; now[k + 1] = now[pin + 1] + y * over; now[k + 2] = now[pin + 2] + z * over; }
    }
  }

  /** List everything solid near the cape, limbs with the side the cloth belongs on. */
  survey() {
    const { now, frames, surroundings: { foe } } = this;
    let low = Infinity, high = -Infinity, left = Infinity, right = -Infinity, near = Infinity, far = -Infinity;
    for (let k = 0; k < now.length; k += 3) {
      left = Math.min(left, now[k]); right = Math.max(right, now[k]);
      low = Math.min(low, now[k + 1]); high = Math.max(high, now[k + 1]);
      near = Math.min(near, now[k + 2]); far = Math.max(far, now[k + 2]);
    }
    // Cloth lies on one side of a limb, square to it: behind a leg, over the back of an arm, between the shoulder and a raised hand,
    // and near the collar on top of the shoulder. What lies on the belly just gets out of the way of a knee.
    const { rotation } = frames.Chest, upright = rotation.clone().invert();
    const sides = ({ part, centre }) => {
      if (!LIMB.test(part)) return null;
      const bone = goal.copy(centre).normalize().applyQuaternion(frames[part].rotation).applyQuaternion(upright);
      const square = (x, y, z) => { const off = new Vector3(x, y, z); return off.addScaledVector(bone, -off.dot(bone)).normalize().applyQuaternion(rotation); };
      if (/Leg|Foot/.test(part)) return bone.z > 0.5 ? null : { over: square(0, 0, -1), above: null }; // one lifted forward is not in the way of anything behind it
      const out = part.endsWith('L') ? 1 : -1, upper = part.startsWith('Upper'), raised = upper ? 0 : Math.max(0, bone.y);
      const over = square(out * (0.4 - 1.4 * raised), 0.7, 0.4 * raised - 1);
      return { over, above: upper ? square(out * 0.4, 1, 0) : over };
    };
    const list = (shell, rows, own) => shell.flatMap((lobe, i) => {
      const at = rows.subarray(i * 12, i * 12 + 12), { reach, girth } = lobe, { x, y, z } = lobe.heart;
      if (x + reach < left - 0.2 || x - reach > right + 0.2 || y + reach < low - 0.2 || y - reach > high + 0.2 || z + reach < near - 0.2 || z - reach > far + 0.2) return [];
      const size = (own ? frames : foe.frames)[lobe.part].size ?? 1;
      const side = own ? sides(lobe) : null, lean = side && along(at, side.over).clone().normalize(); // that side, as the ellipsoid sees it
      return [{ at, girth, heart: lobe.heart, reach: (lobe.long * size) ** 2 * 1.01, skin: (1 + GAP / girth) ** 2, ...side, lean, number: own ? i + 1 : 0, design: own ? this.snug[i] : null }];
    });
    const locate = (shell, bodies) => shell.map((lobe) => ({ ...lobe, heart: lobe.centre.clone().applyQuaternion(bodies[lobe.part].rotation).add(bodies[lobe.part].position) }));
    this.solids = [
      ...foe ? list(locate(foe.shell, foe.frames), place(foe.shell, foe.frames), false) : [],
      ...list(locate(this.shell, frames), place(this.shell, frames), true).reverse(), // legs and arms first, the torso has the last word
    ];
  }

  /** What push() has to know about every crossing of a sheet, coarse or fine. */
  grid(columns, rows) {
    const count = columns * rows, every = WIDE / columns > 1 ? 2 : 1;
    const patches = new Map(), grid = { hit: new Uint8Array(count), spot: new Uint32Array(count), loose: new Float32Array(count), free: new Float32Array(count), span: new Float32Array(count), from: new Float32Array(count * 3) };
    for (let n = 0; n < count; n++) {
      const row = Math.floor(n / columns), spot = (row * WIDE + n % columns) * every;
      grid.spot[n] = spot * 3; // its place in the design
      grid.loose[n] = THREE.MathUtils.clamp((row * ROWS / rows - COLLAR) / 6, 0, 1); // the lower, the freer to change sides
      grid.free[n] = this.free[spot];
      grid.span[n] = RIDGE.wide + (1 + (UNDER - 1) * grid.loose[n] * grid.free[n]) ** 2; // no limb reaches further than this, squared
      const side = PATCH * every, home = Math.floor(row * 2 / TALL * ROWS / side) * COLS + Math.floor(n % columns / side);
      if (!patches.has(home)) patches.set(home, { all: [], span: 0, box: new Float64Array(6) });
      const patch = patches.get(home);
      patch.all.push(n);
      patch.span = Math.max(patch.span, grid.span[n]);
    }
    return { ...grid, patches: [...patches.values()] };
  }

  /** Move the threads out of everything solid. `old`, if given, moves along, so being pushed is not being thrown. */
  push(points, grid, old = null) {
    const { solids, surroundings: { floor, walls } } = this, { patches, from, hit } = grid;
    from.set(points);
    for (const patch of patches) surround(patch, points);
    for (let turn = 0, busy = patches; turn < 4 && busy.length; turn++) { // stepping off one may be stepping into the next
      hit.fill(0);
      for (const solid of solids) for (const patch of busy) if (meets(solid, patch)) expel(solid, points, grid, patch);
      for (const patch of busy) patch.list = patch.list.filter((n) => hit[n]);
      busy = busy.filter(({ list }) => list.length);
    }
    for (const { all, box } of patches) {
      if (box[1] < floor + GAP) for (const n of all) points[n * 3 + 1] = Math.max(points[n * 3 + 1], floor + GAP);
      for (const wall of walls) {
        if ((wall.x > 0 ? box[3] : box[0]) * wall.x + (wall.y > 0 ? box[5] : box[2]) * wall.y - wall.z + GAP <= 0) continue; // the whole patch is inside
        for (const n of all) {
          const k = n * 3, over = points[k] * wall.x + points[k + 2] * wall.y - wall.z + GAP;
          if (over > 0) { points[k] -= wall.x * over; points[k + 2] -= wall.y * over; }
        }
      }
    }
    if (old) for (let k = 0; k < points.length; k++) old[k] += (points[k] - from[k]) * 0.9;
  }

  show() {
    const { now, fine, free, across, outward, texture: { image: { data } } } = this;
    refine(now, fine);
    this.push(fine, this.close);
    drape(fine, across, outward);
    for (let n = 0; n < FINE; n++) {
      const k = n * 3, row = Math.floor(n / WIDE), at = (row * WIDE * 3 + n % WIDE) * 4;
      for (let axis = 0; axis < 3; axis++) {
        data[at + axis] = fine[k + axis];
        data[at + WIDE * 4 + axis] = across[k + axis];
        data[at + WIDE * 8 + axis] = outward[k + axis];
      }
      data[at + 3] = free[n];
    }
    this.solids.forEach(({ at, girth, over, above, number }, i) => {
      const k = (WIDE * 3 * TALL + i * 4) * 4;
      data.set(at, k);
      data.set([over?.x ?? 0, over?.y ?? 0, over?.z ?? 0, girth + number], k + 12);
      data.set([above?.x ?? 0, above?.y ?? 0, above?.z ?? 0], (WIDE * 3 * (TALL + 1) + i) * 4);
    });
    this.uniforms.solids.value = this.solids.length;
    const { floor, walls } = this.surroundings, [ground, ...sides] = this.uniforms.planes.value;
    ground.set(0, -1, 0, -floor);
    sides.forEach((side, i) => (walls[i] ? side.set(walls[i].x, 0, walls[i].y, walls[i].z) : side.set(0, 0, 0, 1)));
    this.texture.needsUpdate = true;
  }

  dispose() {
    this.texture.dispose();
    this.uniforms.snug.value.dispose();
  }
}

/** A point as an ellipsoid (rows of shell.js) sees it: inside when it is shorter than 1. */
function within(at, { x, y, z }, out = inner) {
  return out.set(at[0] * x + at[1] * y + at[2] * z + at[3], at[4] * x + at[5] * y + at[6] * z + at[7], at[8] * x + at[9] * y + at[10] * z + at[11]);
}

/** A direction, seen the same way. */
function along(at, { x, y, z }) {
  return ray.set(at[0] * x + at[1] * y + at[2] * z, at[4] * x + at[5] * y + at[6] * z, at[8] * x + at[9] * y + at[10] * z);
}

/** How far out of an ellipsoid a thread has to stay: no further than it was modelled. */
function reach({ girth, design }, k) {
  const limit = 1 + GAP / girth;
  return design ? Math.min(limit, Math.sqrt(design[k] ** 2 + design[k + 1] ** 2 + design[k + 2] ** 2)) : limit;
}

/** The shortest way out of an ellipsoid. */
function off(at, { x, y, z }, out) {
  return out.set(at[0] * x + at[4] * y + at[8] * z, at[1] * x + at[5] * y + at[9] * z, at[2] * x + at[6] * y + at[10] * z).normalize();
}

/** Start on a patch with all its threads, and a box round them: least x, y, z, then most. */
function surround(patch, points) {
  patch.list = patch.all;
  patch.box.fill(Infinity, 0, 3).fill(-Infinity, 3);
  for (const n of patch.all) widen(patch.box, points, n * 3);
}

function widen(box, points, k) {
  for (let axis = 0; axis < 3; axis++) {
    const at = points[k + axis];
    if (at < box[axis]) box[axis] = at;
    if (at > box[axis + 3]) box[axis + 3] = at;
  }
}

/** Whether a solid, tent and all, could touch a patch. */
function meets({ heart: { x, y, z }, reach, over, skin }, { box, span }) {
  const u = Math.max(box[0] - x, 0, x - box[3]), v = Math.max(box[1] - y, 0, y - box[4]), w = Math.max(box[2] - z, 0, z - box[5]);
  return u * u + v * v + w * w <= reach * (over ? Math.max(span, skin) : skin);
}

/** Move the listed threads of a patch out of one solid, and note which ones had to. Most are nowhere near, so finding that out is done in plain numbers. */
function expel(solid, points, { spot, loose, free, span, hit }, { list, box }) {
  const { at, over, above, lean, skin } = solid;
  const a = at[0], b = at[1], c = at[2], d = at[3], e = at[4], f = at[5], g = at[6], h = at[7], i = at[8], j = at[9], l = at[10], m = at[11]; // unpacking an array is slow
  for (let t = 0; t < list.length; t++) {
    const n = list[t], k = n * 3, x = points[k], y = points[k + 1], z = points[k + 2];
    const u = a * x + b * y + c * z + d, v = e * x + f * y + g * z + h, w = i * x + j * y + l * z + m;
    const sided = over && free[n] > 0 && (above || loose[n] === 1), square = u * u + v * v + w * w;
    if (square > (sided ? span[n] : skin)) continue;
    if (sided && loose[n] === 1 && free[n] === 1) { // most of the cloth: beside the limb, or too far under it to be taken along
      const height = u * lean.x + v * lean.y + w * lean.z;
      if (height < -UNDER - SLIP || square - height * height > RIDGE.wide + SLIP) continue;
    }
    p.set(x, y, z);
    if (!(sided ? cross(solid, p, spot[n], loose[n], free[n]) : leave(solid, p, spot[n]))) continue;
    points[k] = p.x;
    points[k + 1] = p.y;
    points[k + 2] = p.z;
    hit[n] = 1;
    widen(box, points, k);
  }
}

/** Take a thread out of an ellipsoid the shortest way. True if it was inside. k: its place in the design. */
function leave(solid, point, k) {
  const { at } = solid, q = within(at, point), limit = reach(solid, k), depth = q.lengthSq() - limit * limit;
  if (depth >= 0) return false;
  off(at, q, way);
  const v = along(at, way), size = v.lengthSq(), height = q.dot(v);
  point.addScaledVector(way, (Math.sqrt(height * height - size * depth) - height) / size + 1e-5);
  return true;
}

/** Take a thread to the right side of a limb, as far as it is free to: onto its skin near the collar, further down onto the tent the cloth makes over it. True if it had to move. */
function cross(solid, point, k, loose, free) {
  const { at, girth, over, above } = solid, q = within(at, point), square = q.lengthSq(), limit = reach(solid, k);
  if (limit < 1) return leave(solid, point, k); // modelled inside: tucked under a shoulder plate, say
  const tent = loose * free, under = 1 + (UNDER - 1) * tent, wide = limit * limit + (RIDGE.wide - limit * limit) * tent;
  if (square > wide + under * under) return false;
  way.lerpVectors(above ?? over, over, loose).normalize();
  if (free < 1) way.lerp(off(at, q, goal), 1 - free).normalize();
  const v = along(at, way), size = v.length(), height = q.dot(v) / size, aside = square - height * height;
  if (aside > wide || height < -under) return false;
  const skin = Math.sqrt(Math.max(0, limit * limit - aside)), ridge = skin + (RIDGE.top - RIDGE.slope * aside + GAP / girth - skin) * tent;
  if (height > ridge - 1e-4) return false;
  point.addScaledVector(way, (ridge - height) / size);
  return true;
}
