// The hall round the cage: stands, walkways, barrier, big screens, lamps and beams.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { find, portrait } from '../../roster.js';
import { SHADOWS } from '../../stage.js';
import { FLOOR, FRONT, PITCH, ROWS, STEP } from './crowd.js';
import { COLOURS, NAME, SPONSORS, boardTexture, canvas, snout } from './paint.js';

const { Mesh, MeshBasicMaterial, MeshStandardMaterial, Vector3 } = THREE;
const BACK = FRONT + ROWS * PITCH; // where the stands end
const WALL = BACK + 2.4;
const BARRIER = 7.5; // radius of the padded boards in front of the first row
const RING = 7.6; // height of the lamps
const LAMPS = 8;
const display = (size) => `${size}px "Bowlby One", Impact, sans-serif`;

const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const round = (radius, height, y, start = 0, length = Math.PI * 2) => new THREE.CylinderGeometry(radius, radius, height, 96, 1, true, start, length).translate(0, y, 0);

/** Cut a straight corridor through a ring of loose triangles, along z. */
function passage(geometry, half) {
  const from = geometry.attributes.position.array, to = [];
  for (let t = 0; t < from.length; t += 9) {
    const middle = (from[t] + from[t + 3] + from[t + 6]) / 3;
    if (Math.abs(middle) < half) continue;
    for (let k = t; k < t + 9; k += 3) to.push(middle > 0 ? Math.max(half, from[k]) : Math.min(-half, from[k]), from[k + 1], from[k + 2]);
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(to, 3));
}

/** Live scoreboard shared by all screens. */
class Screen {
  constructor() {
    this.faces = new Map();
    this.texture = canvas(1024, 448, (c) => { this.c = c; });
    this.idle();
  }

  face(id) {
    if (!this.faces.has(id)) this.faces.set(id, Object.assign(new Image(), { src: portrait(id) }));
    return this.faces.get(id);
  }

  paint(draw) {
    const { c } = this, { width: w, height: h } = c.canvas;
    c.fillStyle = COLOURS.ink;
    c.fillRect(0, 0, w, h);
    draw(c, w, h);
    c.fillStyle = 'rgba(0,0,0,.2)';
    for (let y = 0; y < h; y += 4) c.fillRect(0, y, w, 1);
    this.texture.needsUpdate = true;
  }

  idle() {
    this.last = null;
    this.paint((c, w, h) => {
      snout(c, w / 2, h * 0.2, 74);
      c.fillStyle = COLOURS.cream;
      c.font = display(62);
      c.fillText('BATTLE OF THE', w / 2, h * 0.5);
      c.fillStyle = COLOURS.pork;
      c.font = display(176);
      c.fillText('BACON', w / 2, h * 0.78);
    });
  }

  /** Fighters, what is left of them, and the clock; only repainted when something changed. */
  show(fighters, left, title) {
    const now = [title, Math.ceil(left), ...fighters.flatMap(({ stats, health, wins }) => [stats.id, Math.round(health), wins, this.face(stats.id).complete])].join();
    if (now === this.last) return;
    this.last = now;
    this.paint((c, w, h) => {
      fighters.forEach(({ stats, health, wins }, i) => {
        const x = i ? w - 300 : 0, face = this.face(stats.id);
        c.fillStyle = find(stats.id).colour;
        c.fillRect(x, 0, 300, h);
        if (face.complete && face.naturalWidth) c.drawImage(face, x, h - 330, 300, 300);
        c.fillStyle = COLOURS.ink;
        c.fillRect(x, 0, 300, 58);
        c.fillStyle = COLOURS.cream;
        c.font = display(28);
        c.fillText(stats.name, x + 150, 31, 280);
        c.fillStyle = 'rgba(23,8,15,.85)';
        c.fillRect(x + 14, h - 46, 272, 32);
        c.fillStyle = health > 30 ? COLOURS.pork : COLOURS.butter;
        c.fillRect(x + 18 + (i ? 264 * (1 - health / 100) : 0), h - 42, 264 * health / 100, 24);
        c.fillStyle = COLOURS.butter;
        for (let k = 0; k < wins; k++) { c.beginPath(); c.arc(w / 2 + (i ? 1 : -1) * (40 + k * 46), h - 40, 16, 0, 7); c.fill(); }
      });
      c.fillStyle = COLOURS.butter;
      c.font = display(title.length > 6 ? 58 : 84);
      c.fillText(title, w / 2, h * 0.24, 400);
      c.fillStyle = COLOURS.cream;
      c.font = display(170);
      c.fillText(Math.ceil(left), w / 2, h * 0.58);
    });
  }
}

export class Hall {
  constructor(scene) {
    this.group = new THREE.Group();
    this.screen = new Screen();
    this.dark = new MeshStandardMaterial({ color: '#2a1420', roughness: 0.92, side: THREE.DoubleSide });
    this.neon = new MeshBasicMaterial({ color: '#ff6f8d' });
    this.stands();
    this.barrier();
    this.walkways();
    this.wall();
    this.rig();
    this.lights(scene);
  }

  /** Steps for the crowd to stand on. */
  stands() {
    const profile = [new THREE.Vector2(FRONT + PITCH / 2, FLOOR)];
    for (let row = 1; row < ROWS; row++) {
      const near = FRONT + (row - 0.5) * PITCH, y = FLOOR + row * STEP;
      profile.push(new THREE.Vector2(near, y - 0.02), new THREE.Vector2(near + PITCH, y - 0.02));
    }
    const steps = passage(new THREE.LatheGeometry(profile, 96).toNonIndexed(), 1.32);
    steps.computeVertexNormals();
    const floor = new Mesh(new THREE.CircleGeometry(WALL, 64).rotateX(-Math.PI / 2).translate(0, FLOOR - 0.005, 0), new MeshStandardMaterial({ color: '#24111b', roughness: 0.55, metalness: 0.1 }));
    floor.receiveShadow = true;
    this.group.add(new Mesh(steps, this.dark), floor);
  }

  /** Padded boards between the first row and the cage, open where the walkways are. */
  barrier() {
    this.ticker = boardTexture(['OINK LOUDER', ...SPONSORS.slice().reverse()], '#7a1f3d', '#fbeadb');
    const gap = 1.75 / BARRIER, half = Math.PI - gap * 2, share = half * BARRIER / (0.62 * this.ticker.userData.shape), sides = [], backs = [], rims = [];
    for (const start of [gap, Math.PI + gap]) {
      const side = round(BARRIER, 0.62, FLOOR + 0.52, start, half), { uv } = side.attributes;
      for (let i = 0; i < uv.count; i++) uv.setX(i, (1 - uv.getX(i)) * share);
      sides.push(side);
      backs.push(round(BARRIER + 0.09, 0.84, FLOOR + 0.42, start, half));
      rims.push(new THREE.TorusGeometry(BARRIER, 0.055, 8, 72, half).rotateZ(Math.PI / 2 - start - half).rotateX(-Math.PI / 2).translate(0, FLOOR + 0.86, 0));
    }
    this.group.add(new Mesh(mergeGeometries(sides), new MeshStandardMaterial({ map: this.ticker, roughness: 0.6, side: THREE.BackSide })));
    this.group.add(new Mesh(mergeGeometries(backs), this.dark), new Mesh(mergeGeometries(rims), new MeshStandardMaterial({ color: COLOURS.ink, roughness: 0.4 })));
  }

  /** Carpets from both tunnels to the cage, lit along the edges, and stairs through the stands on the other two sides. */
  walkways() {
    const carpet = [], edges = [], stairs = [], from = 5.9, long = BACK + 1.4 - from;
    for (const turn of [0, Math.PI]) {
      carpet.push(box(1.9, 0.02, long, 0, FLOOR + 0.01, from + long / 2).rotateY(turn));
      for (const x of [-1, 1]) edges.push(box(0.05, 0.03, long, x, FLOOR + 0.015, from + long / 2).rotateY(turn));
      // The stands stop at a side wall, so nobody walks through a step.
      for (const x of [-1.32, 1.32]) for (let row = 1; row < ROWS; row++) stairs.push(box(0.1, row * STEP + 0.5, PITCH, x, FLOOR + (row * STEP + 0.5) / 2, FRONT + row * PITCH).rotateY(turn));
    }
    for (const turn of [Math.PI / 2, -Math.PI / 2]) for (let row = 1; row < ROWS; row++) edges.push(box(1.3, 0.025, 0.03, 0, FLOOR + row * STEP - 0.01, FRONT + (row - 0.5) * PITCH - 0.02).rotateY(turn));
    this.group.add(new Mesh(mergeGeometries(carpet), new MeshStandardMaterial({ color: '#7d1c38', roughness: 0.95 })), new Mesh(mergeGeometries(edges), this.neon), new Mesh(mergeGeometries(stairs), this.dark));
  }

  /** Back wall with two tunnels, a running ribbon and four screens. */
  wall() {
    this.ribbon = boardTexture([NAME, 'NO MUD NO GLORY', 'LIVE FROM THE STY'], '#1c0712', '#ff8fa6');
    const top = FLOOR + ROWS * STEP, high = 9.5, band = round(WALL - 0.05, 0.42, top + 1.15), { uv } = band.attributes, share = Math.round(Math.PI * 2 * WALL / (0.42 * this.ribbon.userData.shape));
    for (let i = 0; i < uv.count; i++) uv.setX(i, (1 - uv.getX(i)) * share);
    const back = new Mesh(round(WALL, high, FLOOR + high / 2), new MeshStandardMaterial({ color: '#1d0c16', roughness: 1, side: THREE.BackSide }));
    this.group.add(back, new Mesh(band, new MeshBasicMaterial({ map: this.ribbon, side: THREE.BackSide, color: '#c9b3b8' })));

    const lit = new MeshBasicMaterial({ map: this.screen.texture, toneMapped: false, color: '#e6e6e6', fog: false }), casing = new MeshStandardMaterial({ color: '#0f0a0d', roughness: 0.5 }), hole = [], arch = [];
    for (let k = 0; k < 4; k++) {
      const turn = k * Math.PI / 2, sheet = new Mesh(new THREE.PlaneGeometry(5.6, 2.45), lit);
      sheet.add(new Mesh(box(5.8, 2.65, 0.12, 0, 0, -0.07), casing));
      sheet.position.set(Math.sin(turn), 0, Math.cos(turn)).multiplyScalar(WALL - 0.75).setY(top + 5.1); // above the health bars, also when the camera is low
      sheet.rotation.set(0.1, turn + Math.PI, 0, 'YXZ'); // leaning over the stands a little
      this.group.add(sheet);
      if (k % 2) continue;
      hole.push(box(2.5, 2.9, 0.05, 0, FLOOR + 1.45, WALL - 0.3).rotateY(turn));
      for (const x of [-1.32, 1.32]) arch.push(box(0.09, 2.95, 0.09, x, FLOOR + 1.47, WALL - 0.34).rotateY(turn));
      arch.push(box(2.73, 0.09, 0.09, 0, FLOOR + 2.98, WALL - 0.34).rotateY(turn));
    }
    this.group.add(new Mesh(mergeGeometries(hole), new MeshBasicMaterial({ color: '#08030a' })), new Mesh(mergeGeometries(arch), this.neon));
  }

  /** Truss with lamps; their beams wander, faster when the hall goes wild. */
  rig() {
    const pipe = (a, b, radius) => {
      const way = b.clone().sub(a), geometry = new THREE.CylinderGeometry(radius, radius, way.length(), 6);
      geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), way.normalize()));
      return geometry.translate(...a.clone().add(b).multiplyScalar(0.5).toArray());
    };
    const at = (k, radius, y) => new Vector3(Math.sin((k + 0.5) * Math.PI / 4) * radius, y, Math.cos((k + 0.5) * Math.PI / 4) * radius), parts = [];
    for (let k = 0; k < LAMPS; k++) {
      for (const [radius, y] of [[4.2, RING], [4.7, RING], [4.45, RING + 0.45]]) parts.push(pipe(at(k, radius, y), at(k + 1, radius, y), 0.035));
      for (let s = 0; s < 6; s++) {
        const low = at(k, s % 2 ? 4.2 : 4.7, RING).lerp(at(k + 1, s % 2 ? 4.2 : 4.7, RING), s / 6), high = at(k, 4.45, RING + 0.45).lerp(at(k + 1, 4.45, RING + 0.45), (s + 0.5) / 6);
        parts.push(pipe(low, high, 0.018));
      }
    }
    this.group.add(new Mesh(mergeGeometries(parts), new MeshStandardMaterial({ color: '#8b8f98', metalness: 0.9, roughness: 0.4 })));

    const fade = canvas(4, 128, (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#fff'); g.addColorStop(0.35, '#555'); g.addColorStop(1, '#000'); c.fillStyle = g; c.fillRect(0, 0, w, h); });
    const cone = new THREE.CylinderGeometry(0.09, 1.25, 9, 28, 1, true).translate(0, -4.5, 0), head = mergeGeometries([new THREE.CylinderGeometry(0.13, 0.17, 0.34, 14).translate(0, 0.08, 0), box(0.4, 0.06, 0.1, 0, 0.3, 0)]);
    const black = new MeshStandardMaterial({ color: '#141014', roughness: 0.5 }), bulb = new MeshBasicMaterial({ color: '#fff4e2', fog: false });
    this.lamps = Array.from({ length: LAMPS }, (_, k) => {
      const lamp = new THREE.Group(), tint = ['#ffd9b8', '#ff8fa6', '#ffd9b8', '#9fb0ff'][k % 4];
      lamp.position.copy(at(k, 4.45, RING - 0.25));
      const beam = new Mesh(cone, new MeshBasicMaterial({ color: tint, map: fade, transparent: true, opacity: 0.075, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      lamp.add(new Mesh(head, black), beam, new Mesh(new THREE.CircleGeometry(0.14, 14).rotateX(Math.PI / 2).translate(0, -0.1, 0), bulb));
      this.group.add(lamp);
      return lamp;
    });
    this.sweep = 0;
  }

  lights(scene) {
    const key = new THREE.SpotLight('#fff0dc', 118, 22, 0.62, 0.5, 1.7);
    key.position.set(2.2, 9.5, 3.4);
    key.castShadow = true;
    key.shadow.mapSize.set(SHADOWS, SHADOWS);
    key.shadow.bias = -0.0003;
    key.shadow.normalBias = 0.02;
    key.shadow.camera.near = 4;
    key.shadow.camera.far = 16;
    scene.add(key, key.target, new THREE.HemisphereLight('#ffd9d4', '#5b2a3c', 0.7));
    for (const [colour, x, z] of [['#ff7f96', -7, -4], ['#ffb46a', 7, -4], ['#9f86ff', 0, 8]]) {
      const rim = new THREE.PointLight(colour, 46, 20, 1.8);
      rim.position.set(x, 4.4, z);
      scene.add(rim);
    }
  }

  update(time, dt, hype) {
    this.ticker.offset.x = time * 0.012;
    this.ribbon.offset.x = time * 0.03;
    this.sweep += dt * (0.35 + hype * 2.2);
    this.lamps.forEach((lamp, k) => {
      const inward = Math.atan2(-lamp.position.x, -lamp.position.z), wander = Math.sin(this.sweep + k * 0.8) * (0.25 + hype * 0.35);
      lamp.rotation.set(-0.28 + 0.2 * Math.sin(this.sweep * 0.7 + k * 1.9), inward, wander, 'YXZ');
    });
  }
}
