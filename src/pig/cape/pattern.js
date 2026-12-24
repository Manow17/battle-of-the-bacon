// The tailor: cuts a flat-packed sheet out of a modelled cape and stitches every cape vertex onto it.
// The sheet follows the lining, the innermost layer, so velvet, fur and embroidery all lie on its outside.
import * as THREE from 'three';

const { Vector3 } = THREE;
export const COLS = 29, ROWS = 18; // threads of the simulated sheet
export const WIDE = COLS * 2 - 1, TALL = ROWS * 2 - 1; // the drawn sheet has a thread between every two
export const COLLAR = 3; // rows that make up the standing collar
const CHAINS = 7, LINKS = 4; // cape bones: chains side by side, links down
const LAYER = { 'King Lining': 0.25, 'King Cape': 0.6 }; // from the inside out
const REACH = 0.03; // what lies this close to the velvet is sewn to it
const OFFCUT = 0.05; // what is this far off the sheet, and never hung from the cape bones, stays on the chest

const a = new Vector3(), b = new Vector3(), c = new Vector3(), p = new Vector3();

/** Smooth surface through the collar and the cape bones. u: 0..1 across, evenly spaced; v: 0 on the collar to 5 at the hem; goes on straight beyond the edges. */
function surface(rest, tops) {
  const knots = Array.from({ length: CHAINS }, (_, i) => {
    const chain = Array.from({ length: LINKS }, (_, k) => rest[`Cape${i + 1}${k + 1}`].position.clone());
    return [tops[i], ...chain, chain[3].clone().multiplyScalar(2).sub(chain[2])];
  });
  const line = (points, t, out) => {
    const last = points.length - 1, i = THREE.MathUtils.clamp(Math.floor(t), 0, last - 1), f = t - i;
    if (f < 0 || f > 1) return out.copy(points[i]).lerp(points[i + 1], f);
    const p0 = points[Math.max(i - 1, 0)], p3 = points[Math.min(i + 2, last)];
    const w = [((2 - f) * f - 1) * f, (3 * f - 5) * f * f + 2, ((4 - 3 * f) * f + 1) * f, (f - 1) * f * f];
    return out.set(0, 0, 0).addScaledVector(p0, w[0] / 2).addScaledVector(points[i], w[1] / 2).addScaledVector(points[i + 1], w[2] / 2).addScaledVector(p3, w[3] / 2);
  };
  const spot = (chain, v, out) => line(knots.map((knot) => line(knot, v, new Vector3())), chain, out);
  // The chains hang at uneven distances, so measure the way across and read it backwards.
  const STEPS = 60, way = [0], from = new Vector3(), to = new Vector3();
  for (let i = 1; i <= STEPS; i++) {
    let sum = 0;
    for (let v = 0; v <= LINKS + 1; v++) sum += spot((i - 1) / STEPS * (CHAINS - 1), v, from).distanceTo(spot(i / STEPS * (CHAINS - 1), v, to));
    way.push(way[i - 1] + sum);
  }
  const chainAt = (u) => {
    const far = u * way[STEPS], i = THREE.MathUtils.clamp(way.findIndex((w) => w >= far), 1, STEPS);
    const k = far > way[STEPS] ? STEPS : i;
    return (k - 1 + (far - way[k - 1]) / (way[k] - way[k - 1])) / STEPS * (CHAINS - 1);
  };
  return (u, v, out) => spot(chainAt(u), v, out);
}

/** Twice as many threads: the new ones run smoothly between the old. */
export function refine(coarse, fine) {
  const mix = (from, i, step, n, k) => {
    const at = (j) => from[k + (Math.min(Math.max(j, 0), n - 1) - i) * step];
    return (9 * (at(i) + at(i + 1)) - at(i - 1) - at(i + 2)) / 16;
  };
  for (let r = 0; r < ROWS; r++) {
    for (let i = 0; i < COLS; i++) {
      for (let k = 0; k < 3; k++) {
        const from = (r * COLS + i) * 3 + k, to = (r * 2 * WIDE + i * 2) * 3 + k;
        fine[to] = coarse[from];
        if (i < COLS - 1) fine[to + 3] = mix(coarse, i, 3, COLS, from);
      }
    }
  }
  const row = WIDE * 3;
  for (let r = 0; r < ROWS - 1; r++) {
    for (let k = 0; k < row; k++) fine[(r * 2 + 1) * row + k] = mix(fine, r, row * 2, ROWS, r * 2 * row + k);
  }
  return fine;
}

/** Average a field with its neighbours, so what stands on the cloth does not fan out over a crease. */
const spare = new Float32Array(WIDE * TALL * 3);
function soften(field) {
  for (const [count, stride, lines, hop] of [[WIDE, 3, TALL, WIDE * 3], [TALL, WIDE * 3, WIDE, 3]]) {
    spare.set(field);
    for (let l = 0; l < lines; l++) {
      for (let i = 0; i < count; i++) {
        const n = l * hop + i * stride, before = i ? n - stride : n, after = i < count - 1 ? n + stride : n;
        for (let k = 0; k < 3; k++) field[n + k] = (spare[before + k] + 2 * spare[n + k] + spare[after + k]) / 4;
      }
    }
  }
}

/** Tangent across and outward normal of every thread crossing. */
export function drape(fine, tangents, normals) {
  for (let r = 0; r < TALL; r++) {
    for (let i = 0; i < WIDE; i++) {
      const n = (r * WIDE + i) * 3, left = i ? n - 3 : n, right = i < WIDE - 1 ? n + 3 : n, up = r ? n - WIDE * 3 : n, down = r < TALL - 1 ? n + WIDE * 3 : n;
      a.set(fine[right] - fine[left], fine[right + 1] - fine[left + 1], fine[right + 2] - fine[left + 2]).normalize();
      b.set(fine[down] - fine[up], fine[down + 1] - fine[up + 1], fine[down + 2] - fine[up + 2]);
      c.crossVectors(a, b).normalize();
      tangents[n] = a.x; tangents[n + 1] = a.y; tangents[n + 2] = a.z;
      normals[n] = c.x; normals[n + 1] = c.y; normals[n + 2] = c.z;
    }
  }
  for (let round = 0; round < 3; round++) { soften(normals); soften(tangents); }
}

/** Blend four neighbouring crossings of a field. x, y: place on the drawn sheet, in threads. */
export function weave(field, x, y, out) {
  const i = Math.min(Math.floor(x), WIDE - 2), r = Math.min(Math.floor(y), TALL - 2), f = x - i, g = y - r, n = (r * WIDE + i) * 3, m = n + WIDE * 3;
  const mix = (k) => (field[n + k] * (1 - f) + field[n + 3 + k] * f) * (1 - g) + (field[m + k] * (1 - f) + field[m + 3 + k] * f) * g;
  return out.set(mix(0), mix(1), mix(2));
}

/** Vertices that belong to the cape: velvet and lining, plus every loose piece that lies on them all over. */
function sewn(mesh, near) {
  const { index, attributes: { position } } = mesh.geometry, count = position.count;
  if (mesh.material.name in LAYER) return new Uint8Array(count).fill(1);
  const boss = Int32Array.from({ length: count }, (_, i) => i);
  const top = (i) => { while (boss[i] !== i) { boss[i] = boss[boss[i]]; i = boss[i]; } return i; };
  const twins = new Map();
  for (let i = 0; i < count; i++) {
    const key = [position.getX(i), position.getY(i), position.getZ(i)].map((v) => Math.round(v * 1e4)).join();
    if (twins.has(key)) boss[top(i)] = top(twins.get(key));
    else twins.set(key, i);
  }
  for (let t = 0; t < index.count; t += 3) {
    boss[top(index.getX(t))] = top(index.getX(t + 1));
    boss[top(index.getX(t + 2))] = top(index.getX(t + 1));
  }
  const size = new Uint32Array(count), touching = new Uint32Array(count);
  for (let i = 0; i < count; i++) {
    size[top(i)]++;
    if (near(p.fromBufferAttribute(position, i))) touching[top(i)]++;
  }
  return Uint8Array.from({ length: count }, (_, i) => touching[top(i)] > 0.8 * size[top(i)]);
}

/** Whether the cape bones had any hold on a vertex. */
function hangs({ skeleton: { bones }, geometry: { attributes: { skinIndex, skinWeight } } }, i) {
  return [0, 1, 2, 3].some((k) => skinWeight.getComponent(i, k) > 0.01 && bones[skinIndex.getComponent(i, k)].name.startsWith('Cape'));
}

/** Answers whether a point is within reach of any vertex of a mesh. */
function neighbourhood({ geometry: { attributes: { position } } }) {
  const cells = new Map(), key = (x, y, z) => (x * 1024 + y) * 1024 + z, cell = (v) => Math.floor(v / REACH);
  for (let i = 0; i < position.count; i++) {
    const spot = key(cell(position.getX(i)), cell(position.getY(i)), cell(position.getZ(i)));
    if (!cells.has(spot)) cells.set(spot, []);
    cells.get(spot).push(new Vector3().fromBufferAttribute(position, i));
  }
  const steps = [-1, 0, 1];
  return ({ x, y, z }) => steps.some((i) => steps.some((j) => steps.some((k) => cells.get(key(cell(x) + i, cell(y) + j, cell(z) + k))
    ?.some((v) => (v.x - x) ** 2 + (v.y - y) ** 2 + (v.z - z) ** 2 < REACH * REACH))));
}

/** Highest points of the collar above each chain. */
function collar(rest, { geometry: { attributes: { position } } }) {
  return Array.from({ length: CHAINS }, (_, i) => {
    const { x, z } = rest[`Cape${i + 1}1`].position, best = new Vector3(0, -1, 0);
    for (let n = 0; n < position.count; n++) {
      p.fromBufferAttribute(position, n);
      if (p.y > best.y && p.x * x + p.z * z > 0.97 * Math.hypot(p.x, p.z) * Math.hypot(x, z)) best.copy(p);
    }
    return best;
  });
}

/** Cut and stitch. Adds `stitch`, `relief` and `nap` to the geometry of everything sewn to the cape; returns the sheet. */
export function cut(model, rest) {
  if (!rest.Cape11) return null;
  const meshes = [];
  model.traverse((mesh) => { if (mesh.isSkinnedMesh) meshes.push(mesh); });
  const named = (name) => meshes.find((mesh) => mesh.material.name === name), near = neighbourhood(named('King Cape'));
  const pieces = meshes.map((mesh) => ({ mesh, loose: sewn(mesh, near), position: mesh.geometry.attributes.position })).filter(({ loose }) => loose.includes(1));
  const lining = pieces.find(({ mesh }) => mesh.material.name === 'King Lining');
  const { spot, left, right, bottom } = extent(surface(rest, collar(rest, lining.mesh)), lining);

  // Everything finds its place on the smooth surface underneath the folds, so neighbours stay neighbours.
  const smooth = new Float32Array(WIDE * TALL * 3);
  for (let r = 0; r < TALL; r++) for (let i = 0; i < WIDE; i++) spot(left + (right - left) * i / (WIDE - 1), bottom * r / (TALL - 1), a).toArray(smooth, (r * WIDE + i) * 3);
  for (const piece of pieces) {
    piece.stitch = new Float32Array(piece.position.count * 3).fill(-1);
    for (let i = 0; i < piece.position.count; i++) {
      if (!piece.loose[i]) continue;
      const { x, y } = project(smooth, p.fromBufferAttribute(piece.position, i));
      piece.stitch.set([x, y, 0], i * 3);
    }
  }

  // The sheet itself lies on the lining: every crossing takes the average of the lining around it.
  const sheet = new Float32Array(COLS * ROWS * 3), sum = new Float32Array(COLS * ROWS).fill(1e-6);
  for (let n = 0; n < sum.length; n++) for (let k = 0; k < 3; k++) sheet[n * 3 + k] = smooth[(Math.floor(n / COLS) * 2 * WIDE + n % COLS * 2) * 3 + k] * 1e-6;
  for (let i = 0; i < lining.position.count; i++) {
    const x = lining.stitch[i * 3] / 2, y = lining.stitch[i * 3 + 1] / 2;
    p.fromBufferAttribute(lining.position, i);
    for (let r = Math.max(0, Math.ceil(y - 1)); r <= Math.min(ROWS - 1, y + 1); r++) {
      for (let c = Math.max(0, Math.ceil(x - 1)); c <= Math.min(COLS - 1, x + 1); c++) {
        const n = r * COLS + c, w = Math.exp(-4 * ((x - c) ** 2 + (y - r) ** 2));
        sum[n] += w;
        sheet[n * 3] += p.x * w; sheet[n * 3 + 1] += p.y * w; sheet[n * 3 + 2] += p.z * w;
      }
    }
  }
  sheet.forEach((value, k) => { sheet[k] = value / sum[Math.floor(k / 3)]; });

  const fine = new Float32Array(WIDE * TALL * 3), tangents = fine.slice(), normals = fine.slice();
  refine(sheet, fine);
  drape(fine, tangents, normals);
  const tangent = new Vector3(), normal = new Vector3(), across = new Vector3();
  for (const { mesh, position, stitch } of pieces) {
    const relief = new Float32Array(stitch.length), nap = relief.slice(), directions = mesh.geometry.attributes.normal;
    const inGrain = (v) => [v.dot(tangent), v.dot(across), v.dot(normal)];
    for (let i = 0; i < position.count; i++) {
      const [x, y, layer] = stitch.subarray(i * 3);
      if (layer < 0) continue;
      weave(normals, x, y, normal).normalize();
      weave(tangents, x, y, tangent).addScaledVector(normal, -tangent.dot(normal)).normalize();
      across.crossVectors(normal, tangent);
      relief.set(inGrain(p.fromBufferAttribute(position, i).sub(weave(fine, x, y, a))), i * 3);
      if (Math.hypot(relief[i * 3], relief[i * 3 + 1]) > OFFCUT && !hangs(mesh, i)) { stitch[i * 3 + 2] = -1; continue; }
      nap.set(inGrain(p.fromBufferAttribute(directions, i)), i * 3);
      stitch[i * 3 + 2] = LAYER[mesh.material.name] ?? (nap[i * 3 + 2] > 0 ? 1 : 0); // trimmings lie on top, on either side
    }
    for (const [name, array] of Object.entries({ stitch, relief, nap })) mesh.geometry.setAttribute(name, new THREE.BufferAttribute(array, 3));
  }
  return sheet;
}

/** How far the lining reaches on the bone surface. */
function extent(spot, { position }) {
  const table = [], us = [], vs = [];
  for (let y = 0; y <= 42; y++) for (let x = -4; x <= 64; x++) table.push({ u: x / 60, v: y / 8, p: spot(x / 60, y / 8, new Vector3()) });
  for (let i = 0; i < position.count; i += 7) {
    p.fromBufferAttribute(position, i);
    let best = null, near = Infinity;
    for (const place of table) { const d = place.p.distanceToSquared(p); if (d < near) { near = d; best = place; } }
    us.push(best.u);
    vs.push(best.v);
  }
  const at = (list, share) => list.sort((x, y) => x - y)[Math.floor((list.length - 1) * share)];
  return { spot, left: at(us, 0.01), right: at(us, 0.99), bottom: at(vs, 0.99) };
}

/** Nearest place on a drawn sheet, in threads. */
function project(field, point) {
  let n = 0, near = Infinity;
  for (let r = 0; r < TALL; r += 2) {
    for (let i = 0; i < WIDE; i += 2) {
      const k = (r * WIDE + i) * 3, d = (field[k] - point.x) ** 2 + (field[k + 1] - point.y) ** 2 + (field[k + 2] - point.z) ** 2;
      if (d < near) { near = d; n = r * WIDE + i; }
    }
  }
  let x = n % WIDE, y = Math.floor(n / WIDE);
  for (let turn = 0; turn < 4; turn++) {
    const i = Math.min(Math.floor(x), WIDE - 2), r = Math.min(Math.floor(y), TALL - 2);
    weave(field, x, y, a).sub(point).negate();
    weave(field, i + 1, y, b).sub(weave(field, i, y, c));
    x = THREE.MathUtils.clamp(x + a.dot(b) / b.lengthSq(), 0, WIDE - 1);
    weave(field, x, y, a).sub(point).negate();
    weave(field, x, r + 1, b).sub(weave(field, x, r, c));
    y = THREE.MathUtils.clamp(y + a.dot(b) / b.lengthSq(), 0, TALL - 1);
  }
  return { x, y };
}
