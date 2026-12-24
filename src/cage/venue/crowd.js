// The audience: pigs in everyday clothes. One model in two levels of detail; the graphics card dresses and moves every one of them.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PHONE } from '../../stage.js';
import { SIGNS, signTexture } from './paint.js';

export const ROWS = 6, FRONT = 8.5, PITCH = 1.2, STEP = 0.44, FLOOR = -0.9; // rings of spectators: first radius, distance and rise from one to the next
const ELBOWROOM = 1.26, NEAR = PHONE ? 1 : 2; // metres of bench per pig; rows close enough for the detailed model
const SECTORS = 8; // so that whatever is out of sight costs nothing
const AISLES = [[0, 1.25], [Math.PI, 1.25], [Math.PI / 2, 0.75], [-Math.PI / 2, 0.75]]; // direction and half width

const TOPS = ['#8c2946', '#3b4a86', '#c98a3a', '#5a3566', '#a3563f', '#2f6d62', '#cbbfae', '#222831', '#b84a5e', '#4d7fa6', '#6b7f3a', '#d3a4ad'];
const BOTTOMS = ['#26385e', '#1d2740', '#46587c', '#2a2a2e', '#7a6a52', '#5b5f66', '#38452f'];
const HATS = ['#b8202f', '#1f3f86', '#222327', '#d9a02c', '#2f6d62', '#e9dfd0', '#c2587c'];
const pick = (list) => list[Math.floor(Math.random() * list.length)];

// What the vertices of the model belong to, as numbered by scripts/pigking/crowd.py.
const KIT = `
  #define SKIN 0
  #define TOP 1
  #define HOOD 2
  #define POCKET 3
  #define TROUSERS 4
  #define SHOE 5
  #define SOLE 6
  #define CAP 7
  #define BEANIE 8
  #define GLASSES 9
  #define SCARF 10
  #define EAR 11
  // outfits
  #define HOODIE 0
  #define TEE 1
  #define STRIPES 2
  #define FLANNEL 3
  #define JACKET 4
  #define JERSEY 5`;
const OUTFITS = 6;

const MOTION = `
  attribute vec4 style; // outfit, hat (0 none, 1 cap, 2 beanie), extras (1 glasses, 2 scarf, 4 sign), seed
  uniform float time, hype;
  uniform vec2 eye;
  float hop() { return abs(sin(time * (3.2 + hype * 4.0) + style.w * 7.0)) * hype * 0.24 * (0.5 + fract(style.w * 5.3)); }
  /** Whoever stands behind the camera, or in front of its lens, steps aside. */
  bool aside() { return length(eye) > 7.4 && dot(eye / length(eye), instanceMatrix[3].xz) > 3.0; }`;

const BODY = `
  attribute vec3 _kit, _limbs, top, bottom, hat; // _kit: part, how far down the arm; _limbs: arm (left +, right -), forearm, head
  varying vec3 vRest, vTop, vBottom, vHat;
  varying vec2 vKit;
  varying vec4 vStyle;
  vec3 acted;
  void pitch(inout vec3 p, inout vec3 n, vec3 pivot, float angle) {
    float c = cos(angle), s = sin(angle);
    mat2 turn = mat2(c, s, -s, c);
    p.yz = pivot.yz + turn * (p.yz - pivot.yz);
    n.yz = turn * n.yz;
  }
  bool worn(int part, int outfit) {
    int extras = int(style.z);
    if (part == HOOD || part == POCKET) return outfit == HOODIE;
    if (part == CAP || part == BEANIE) return int(style.y) == part - CAP + 1;
    if (part == GLASSES) return (extras & 1) > 0;
    return part != SCARF || (extras & 2) > 0;
  }
  void act(inout vec3 n) {
    int part = int(_kit.x + 0.5), outfit = int(style.x);
    vRest = position; vTop = top; vBottom = bottom; vHat = hat; vKit = _kit.xy; vStyle = style;
    acted = position;
    if (aside() || !worn(part, outfit)) { acted = vec3(0.0, 0.9, 0.0); return; }
    float side = sign(_limbs.x), arm = abs(_limbs.x) * smoothstep(0.16, 0.36, abs(position.x)), seed = fract(style.w * (side > 0.0 ? 13.7 : 29.3));
    vec3 shoulder = vec3(side * 0.34, 1.15, -0.04), elbow = vec3(side * 0.5, 0.87, -0.06), wrist = vec3(side * 0.545, 0.64, 0.04);
    if (part == TOP && _kit.y > 0.5 && (outfit == TEE || outfit == JERSEY)) { // short sleeves: a bare forearm is thinner
      vec3 bone = wrist - elbow;
      vec3 core = elbow + bone * clamp(dot(acted - elbow, bone) / dot(bone, bone), -0.2, 1.0);
      acted = mix(acted, mix(core, acted, 0.62), smoothstep(0.5, 0.56, _kit.y));
    }
    bool sign_ = (int(style.z) & 4) > 0;
    float beat = sin(time * (6.0 + 3.0 * seed) + seed * 40.0);
    float cheer = sign_ ? 1.0 : smoothstep(seed * 0.75, seed * 0.75 + 0.25, hype);
    // The chest stays down when an arm goes up, or the shirt would cover the snout.
    float lift = mix(0.22 + 0.05 * sin(time * 1.1 + seed * 30.0), 2.55 + (sign_ ? 0.1 : 0.22 * beat), cheer);
    float fold = mix(0.35 + 0.9 * step(0.6, seed) + 0.06 * beat, sign_ ? 0.15 : 0.55 - 0.25 * beat, cheer) + 1.7 * sin(cheer * 3.14159);
    pitch(acted, n, elbow, -fold * _limbs.y);
    pitch(acted, n, shoulder, -lift * arm);
    float look = 0.22 * sin(time * 0.7 + style.w * 50.0) * _limbs.z, c = cos(look), s = sin(look);
    acted.xz = mat2(c, s, -s, c) * acted.xz;
    n.xz = mat2(c, s, -s, c) * n.xz;
    pitch(acted, n, vec3(0.0, 1.3, 0.0), (0.05 * sin(time * 1.3 + style.w * 90.0) - 0.12 * cheer) * _limbs.z);
    float sway = 0.03 * sin(time * 1.7 + style.w * 60.0);
    acted.x += sway * acted.y;
    acted.y += hop();
  }`;

const CLOTH = `
  varying vec3 vRest, vTop, vBottom, vHat;
  varying vec2 vKit;
  varying vec4 vStyle;
  uniform vec3 bare;
  vec3 dress(vec3 shade) {
    int part = int(vKit.x + 0.5), outfit = int(vStyle.x + 0.5);
    float seed = vStyle.w;
    vec3 cream = vec3(0.80, 0.72, 0.62), p = vRest, skin = mix(vec3(0.98, 0.84, 0.80), vec3(0.95, 0.66, 0.60), fract(seed * 3.7));
    if (fract(seed * 17.0) > 0.8) skin *= mix(1.0, 0.32, smoothstep(0.25, 0.4, sin(p.x * 11.0 + seed * 9.0) * sin(p.y * 9.0 + seed * 40.0) * sin(p.z * 10.0 + 2.0))); // a spotted one
    if (part == SKIN || part == EAR) return shade * skin;
    bool front = p.z > 0.0, sleeve = vKit.y > 0.01;
    if (part == TOP || part == HOOD || part == POCKET) {
      vec3 cloth = vTop;
      if ((outfit == TEE || outfit == JERSEY) && vKit.y > 0.52) return shade * bare * skin;
      if (outfit == HOODIE && p.y < 0.67) cloth *= 0.7;
      if (outfit == TEE && front && !sleeve) {
        vec2 q = p.xy - vec2(0.0, 0.98), h = vec2(abs(q.x) - 0.05, q.y);
        if (length(q * vec2(1.0, 1.3)) < 0.15) cloth = length(h * vec2(1.6, 1.0)) < 0.045 ? vTop : cream;
      }
      if (outfit == STRIPES && fract(p.y * 8.0) > 0.55) cloth = cream;
      if (outfit == FLANNEL) {
        vec2 grid = abs(fract(vec2(atan(p.x, p.z) * 3.2, p.y * 8.0)) - 0.5) * 2.0;
        cloth *= (grid.x > 0.55 ? 0.45 : 1.0) * (grid.y > 0.55 ? 0.45 : 1.0);
        if (min(grid.x, grid.y) < 0.09) cloth = cream * 0.8;
        if (front && !sleeve && abs(p.x) < 0.022) cloth = vTop * 0.35;
      }
      if (outfit == JACKET && front && !sleeve) {
        float gap = 0.05 + max(0.0, p.y - 0.75) * 0.22;
        if (abs(p.x) < gap) cloth = vHat; else if (abs(p.x) < gap + 0.018) cloth = cream * 0.5;
      }
      if (outfit == JACKET && p.y < 0.68) cloth *= 0.6;
      if (outfit == JERSEY && sleeve) cloth = vHat;
      return shade * cloth;
    }
    if (part == TROUSERS) return fract(seed * 7.3) > 0.8 && p.y < 0.36 ? shade * bare * skin : shade * vBottom * (0.85 + 0.4 * smoothstep(0.25, 0.0, abs(p.y - 0.45)));
    if (part == SHOE) return shade * (fract(seed * 5.1) > 0.5 ? cream : vHat);
    if (part == SOLE) return cream * 0.8;
    if (part == GLASSES) return vec3(0.02);
    if (part == SCARF) return fract(atan(p.x, p.z) * 4.0 + p.y * 7.0) > 0.5 ? vHat : cream;
    return shade * vHat;
  }`;

const dressed = (uniforms, parts) => (shader) => {
  Object.assign(shader.uniforms, uniforms);
  for (const [stage, from, to] of parts) shader[stage] = shader[stage].replace(from, to);
};

/** Load the model once; `far` and `near` are its two levels of detail. */
export async function fetchCrowd() {
  const { scene } = await new GLTFLoader().loadAsync('assets/crowd.glb'), levels = {};
  scene.traverse((node) => { if (node.isMesh) levels[node.name.toLowerCase()] = node.geometry; });
  return levels;
}

/** Average colour of the hands, for forearms that come out of short sleeves. */
function skinTone({ attributes: { color, _kit, _limbs } }) {
  const sum = new THREE.Vector3(), c = new THREE.Vector3();
  let count = 0;
  for (let i = 0; i < color.count; i++) {
    if (_kit.getX(i) > 0.5 || Math.abs(_limbs.getX(i)) < 0.9) continue;
    sum.add(c.fromBufferAttribute(color, i));
    count++;
  }
  return sum.divideScalar(Math.max(1, count));
}

export class Crowd {
  constructor(levels) {
    this.group = new THREE.Group();
    this.hype = 0.15;
    this.uniforms = { time: { value: 0 }, hype: { value: 0.15 }, eye: { value: new THREE.Vector2() }, bare: { value: skinTone(levels.near) } };
    const seats = this.seat();
    const material = new THREE.MeshLambertMaterial({ vertexColors: true });
    material.onBeforeCompile = dressed(this.uniforms, [
      ['vertexShader', '#include <common>', `#include <common>${KIT}${MOTION}${BODY}`],
      ['vertexShader', '#include <beginnormal_vertex>', 'vec3 objectNormal = normal; act(objectNormal);'],
      ['vertexShader', '#include <begin_vertex>', 'vec3 transformed = acted;'],
      ['fragmentShader', '#include <common>', `#include <common>${KIT}${CLOTH}`],
      ['fragmentShader', '#include <color_fragment>', 'diffuseColor.rgb = dress(vColor.rgb);'],
      ['fragmentShader', '#include <emissivemap_fragment>', 'totalEmissiveRadiance = diffuseColor.rgb * vec3(0.4, 0.3, 0.3);'], // the glow of the hall
    ]);
    for (const [level, wanted] of [['near', (row) => row < NEAR], ['far', (row) => row >= NEAR]]) {
      for (let s = 0; s < SECTORS; s++) {
        const here = seats.filter((seat) => wanted(seat.row) && seat.sector === s);
        this.fill(levels[level], material, here, { top: 3, bottom: 3, hat: 3, style: 4 });
      }
    }
    this.fill(this.sign(), this.signs(), seats.filter((seat) => seat.style[2] & 4), { style: 4, page: 1 });
    this.flashes = this.cameras(seats);
  }

  /** Everybody gets a seat and something to wear. */
  seat() {
    const seats = [];
    for (let row = 0; row < ROWS; row++) {
      const radius = FRONT + row * PITCH, count = Math.floor(Math.PI * 2 * radius / ELBOWROOM);
      for (let i = 0; i < count; i++) {
        const angle = (i + row / 2) / count * Math.PI * 2, x = Math.sin(angle) * radius, z = Math.cos(angle) * radius;
        const inAisle = AISLES.some(([way, half]) => x * Math.sin(way) + z * Math.cos(way) > 0 && Math.abs(x * Math.cos(way) - z * Math.sin(way)) < half + 0.62);
        if (inAisle) continue;
        const outfit = Math.floor(Math.random() * OUTFITS), scarf = outfit !== 0 && Math.random() < 0.22, sign = row > 0 && Math.random() < 0.06;
        seats.push({
          row, x, z, y: FLOOR + row * STEP, turn: angle + Math.PI, size: 0.86 + Math.random() * 0.14, sector: Math.floor(angle / (Math.PI * 2) * SECTORS) % SECTORS,
          style: [outfit, Math.random() < 0.55 ? 0 : 1 + Math.floor(Math.random() * 2), (Math.random() < 0.25) + scarf * 2 + sign * 4, Math.random()],
          top: new THREE.Color(pick(TOPS)).toArray(), bottom: new THREE.Color(pick(BOTTOMS)).toArray(), hat: new THREE.Color(pick(HATS)).toArray(), page: [Math.floor(Math.random() * SIGNS.length)],
        });
      }
    }
    return seats;
  }

  fill(model, material, seats, attributes) {
    if (!seats.length) return;
    const geometry = model.clone(), mesh = new THREE.InstancedMesh(geometry, material, seats.length), dummy = new THREE.Object3D();
    for (const [name, size] of Object.entries(attributes)) geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(seats.flatMap((seat) => seat[name])), size));
    seats.forEach(({ x, y, z, turn, size }, i) => {
      dummy.position.set(x, y, z);
      dummy.rotation.y = turn;
      dummy.scale.setScalar(size);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.computeBoundingSphere();
    mesh.boundingSphere.radius += 1; // raised arms
    this.group.add(mesh);
  }

  /** Cardboard on two sticks, held up with both hands. */
  sign() {
    const stick = (side) => new THREE.BoxGeometry(0.03, 0.62, 0.02).translate(side * 0.5, 1.92, 0.12), board = new THREE.PlaneGeometry(1.2, 0.5).translate(0, 2.3, 0.14);
    const paint = (geometry, page) => geometry.setAttribute('board', new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count).fill(page), 1));
    return mergeGeometries([paint(stick(-1), 0), paint(stick(1), 0), paint(board, 1)]);
  }

  signs() {
    const material = new THREE.MeshLambertMaterial({ map: signTexture(), side: THREE.DoubleSide });
    material.onBeforeCompile = dressed(this.uniforms, [
      ['vertexShader', '#include <common>', `#include <common>${MOTION}\nattribute float page, board; varying float vBoard;`],
      ['vertexShader', '#include <uv_vertex>', '#include <uv_vertex>\nvBoard = board; vMapUv = vec2((uv.x + mod(page, 2.0)) / 2.0, 1.0 - (1.0 - uv.y + floor(page / 2.0)) / 4.0);'],
      ['vertexShader', '#include <begin_vertex>', 'vec3 transformed = aside() ? vec3(0.0) : position + vec3(0.03 * sin(time * 1.7 + style.w * 60.0) * position.y, hop(), 0.0);'],
      ['fragmentShader', '#include <common>', '#include <common>\nvarying float vBoard;'],
      ['fragmentShader', '#include <map_fragment>', 'diffuseColor.rgb = vBoard > 0.5 ? texture2D(map, vMapUv).rgb : vec3(0.25, 0.16, 0.09);'],
    ]);
    return material;
  }

  /** Flashes of cameras, more of them the wilder it gets. */
  cameras(seats) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(seats.flatMap(({ x, y, z, size }) => [x * 0.95, y + 1.7 * size, z * 0.95]), 3));
    geometry.setAttribute('seed', new THREE.Float32BufferAttribute(seats.map(() => Math.random()), 1));
    const points = new THREE.Points(geometry, new THREE.ShaderMaterial({
      uniforms: { ...this.uniforms }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute float seed; uniform float time, hype; uniform vec2 eye; varying float vGlow;
        void main() {
          float beat = floor(time * 9.0 + seed * 31.0), lucky = fract(sin(beat * 12.9898 + seed * 78.233) * 43758.5453);
          vGlow = lucky > 1.0 - 0.004 - 0.03 * hype * hype && dot(eye, position.xz) < 0.0 ? 1.0 - fract(time * 9.0 + seed * 31.0) : 0.0;
          vec4 p = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * p;
          gl_PointSize = vGlow > 0.0 ? 900.0 / -p.z : 0.0;
        }`,
      fragmentShader: 'varying float vGlow; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(0.95, 0.97, 1.0), vGlow * pow(max(0.0, 1.0 - d), 3.0)); }',
    }));
    points.frustumCulled = false;
    this.group.add(points);
    return points;
  }

  update(time, dt, camera) {
    this.hype = Math.max(0.12, this.hype - dt * 0.35);
    this.uniforms.time.value = time;
    this.uniforms.hype.value = THREE.MathUtils.damp(this.uniforms.hype.value, this.hype, 7, dt);
    this.uniforms.eye.value.set(camera.position.x, camera.position.z);
  }
}
