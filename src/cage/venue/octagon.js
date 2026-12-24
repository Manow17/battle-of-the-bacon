// The cage: printed canvas, padded frame, chain-link that rattles, a gate and an apron with lit boards.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { COLOURS, NAME, SPONSORS, boardTexture, matTexture, postTexture, railTexture, weaveTexture, wireTextures } from './paint.js';

const { Mesh, MeshStandardMaterial, MeshBasicMaterial, Vector3 } = THREE;
export const SIDES = 8, APOTHEM = 4.4; // centre to fence
export const CORNER = APOTHEM / Math.cos(Math.PI / SIDES);
export const SIDE = 2 * APOTHEM * Math.tan(Math.PI / SIDES), HEIGHT = 2.3;
export const DEPTH = 0.9; // the ring stands this high above the hall
export const GATE = 4; // the side that opens, towards the walkway
const APRON = 1.0; // walkway outside the fence
const POST = 0.13, RAIL = 0.085, KERB = 0.09, TUBE = 0.022; // radii of the frame
const MESH = 0.13; // width of a diamond in the fence

/** The way side i faces. */
export const facing = (i) => new Vector3(Math.sin(i * Math.PI / 4), 0, Math.cos(i * Math.PI / 4));

const tube = (from, to, radius, sides = 8) => {
  const way = to.clone().sub(from), geometry = new THREE.CylinderGeometry(radius, radius, way.length(), sides);
  geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), way.normalize()));
  return geometry.translate(...from.clone().add(to).multiplyScalar(0.5).toArray());
};
const bar = (x0, y0, x1, y1, z, radius) => tube(new Vector3(x0, y0, z), new Vector3(x1, y1, z), radius);
const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

export class Octagon {
  constructor() {
    this.group = new THREE.Group();
    this.steel = new MeshStandardMaterial({ color: COLOURS.steel, metalness: 0.95, roughness: 0.32 });
    this.rubber = new MeshStandardMaterial({ color: '#1a1518', roughness: 0.9 });
    this.panels = Array.from({ length: SIDES }, (_, i) => this.side(i));
    this.floor();
    this.apron();
  }

  floor() {
    const mat = new Mesh(new THREE.CircleGeometry(CORNER, SIDES, Math.PI / SIDES), new MeshStandardMaterial({ map: matTexture(), bumpMap: weaveTexture(), bumpScale: 0.6, roughness: 0.86 }));
    mat.rotation.x = -Math.PI / 2;
    mat.receiveShadow = true;
    this.group.add(mat);
  }

  /** One side: mesh, frame and pads, all just outside the fence plane, which is exactly where the pigs stop. */
  side(i) {
    const normal = facing(i), panel = new THREE.Group(), corner = (i + 0.5) * Math.PI / 4, half = SIDE / 2;
    panel.position.copy(normal).multiplyScalar(APOTHEM);
    panel.rotation.y = i * Math.PI / 4;
    const [cover, bend] = wireTextures(SIDE / MESH, HEIGHT / MESH);
    const mesh = new Mesh(new THREE.PlaneGeometry(SIDE, HEIGHT, 12, 6).translate(0, HEIGHT / 2, 0),
      new MeshStandardMaterial({ map: cover, normalMap: bend, color: '#2a2c33', transparent: true, alphaTest: 0.03, side: THREE.DoubleSide, metalness: 0.55, roughness: 0.34, depthWrite: false }));
    const pad = new MeshStandardMaterial({ map: railTexture(i === GATE ? NAME : SPONSORS[i % SPONSORS.length], i % 2 ? COLOURS.ink : COLOURS.pad), roughness: 0.42, transparent: true });
    const rail = new Mesh(new THREE.CylinderGeometry(RAIL, RAIL, SIDE - 0.06, 18, 1).rotateZ(Math.PI / 2).translate(0, HEIGHT, RAIL), pad);
    const kerb = new Mesh(new THREE.CapsuleGeometry(KERB, SIDE - 0.1, 4, 12).rotateZ(Math.PI / 2).translate(0, 0.06, KERB), new MeshStandardMaterial({ color: COLOURS.ink, roughness: 0.45 }));
    const back = TUBE + 0.12; // the fence swings outwards when somebody flies into it
    const frame = new Mesh(mergeGeometries([bar(-half, HEIGHT * 0.5, half, HEIGHT * 0.5, back + 0.05, TUBE), ...i === GATE ? this.gate(back) : []]), Object.assign(this.steel.clone(), { transparent: true }));
    panel.add(mesh, rail, kerb, frame);

    const own = Math.round(Math.sin(corner)); // red corner on one side, blue on the other
    const post = new Mesh(new THREE.CylinderGeometry(POST, POST, HEIGHT + 0.16, 20).translate(0, HEIGHT / 2 + 0.08, 0),
      new MeshStandardMaterial({ map: postTexture(Math.abs(Math.sin(corner)) < 0.6 ? COLOURS.ink : own > 0 ? COLOURS.red : COLOURS.blue), roughness: 0.42, transparent: true }));
    post.position.set(Math.sin(corner), 0, Math.cos(corner)).multiplyScalar(CORNER + POST / Math.cos(Math.PI / SIDES));
    post.rotation.y = corner;
    post.castShadow = true;
    const cap = new Mesh(new THREE.SphereGeometry(POST * 0.98, 18, 8, 0, 7, 0, Math.PI / 2).scale(1, 0.55, 1).translate(0, HEIGHT + 0.16, 0), new MeshStandardMaterial({ color: COLOURS.butter, metalness: 0.9, roughness: 0.28, transparent: true }));
    const brace = new Mesh(mergeGeometries([tube(new Vector3(0, HEIGHT * 0.8, POST), new Vector3(0, 0, APRON * 0.86), TUBE * 1.4), box(0.2, 0.02, 0.2, 0, 0.01, APRON * 0.86)]), frame.material.clone());
    post.add(cap, brace);
    this.group.add(panel, post);
    const rest = mesh.geometry.attributes.position.array.slice();
    return { normal, mesh, rail, post, postNormal: post.position.clone().normalize(), rest, shake: 0, at: new THREE.Vector2(), fade: 1, thin: [mesh.material, frame.material], thick: [rail.material], upright: [post.material, cap.material, brace.material] };
  }

  /** Door frame, hinges and a latch. */
  gate(back) {
    const wide = 0.62, high = 1.98, hinge = (y) => box(0.05, 0.16, 0.05, -wide - 0.05, y, back);
    return [
      bar(-wide, 0.1, -wide, high, back, TUBE * 1.3), bar(wide, 0.1, wide, high, back, TUBE * 1.3), bar(-wide, high, wide, high, back, TUBE * 1.3),
      bar(-wide - 0.1, 0.1, -wide - 0.1, HEIGHT, back, TUBE * 1.5), bar(wide + 0.1, 0.1, wide + 0.1, HEIGHT, back, TUBE * 1.5),
      hinge(0.4), hinge(1.05), hinge(1.7), box(0.24, 0.07, 0.05, wide + 0.04, 1.12, back + 0.04), box(0.03, 0.03, 0.12, wide - 0.05, 1.12, back + 0.1),
    ];
  }

  /** Walkway round the fence, its skirt of lit boards, and the steps up to the gate. */
  apron() {
    const outer = (APOTHEM + APRON) / Math.cos(Math.PI / SIDES);
    const top = new Mesh(new THREE.RingGeometry(CORNER, outer, SIDES, 1, Math.PI / SIDES).rotateX(-Math.PI / 2).translate(0, -0.004, 0), this.rubber);
    top.receiveShadow = true;
    this.board = boardTexture([NAME, ...SPONSORS], '#2b0a1a', '#ff9db0');
    const wide = outer * 2 * Math.sin(Math.PI / SIDES), high = 0.5, lit = new MeshBasicMaterial({ map: this.board, color: '#d8c4c8' }), skirt = [], strip = [], base = [];
    for (let i = 0; i < SIDES; i++) {
      const turn = (geometry) => geometry.rotateY(i * Math.PI / 4), out = APOTHEM + APRON;
      const sheet = new THREE.PlaneGeometry(wide, high), { uv } = sheet.attributes, share = wide / (high * this.board.userData.shape);
      for (let k = 0; k < uv.count; k++) uv.setX(k, (uv.getX(k) + i) * share); // the text runs on round the corners
      skirt.push(turn(sheet.translate(0, -0.33, out + 0.012)));
      strip.push(turn(box(wide, 0.03, 0.03, 0, -0.03, out)));
      base.push(turn(box(wide, DEPTH - 0.02, 0.02, 0, -DEPTH / 2, out)));
    }
    const glow = new Mesh(mergeGeometries(strip), new MeshBasicMaterial({ color: '#ff6f8d' }));
    const steps = [0, 1, 2].map((k) => box(1.7, 0.24, 0.34, 0, -0.12 - (k + 1) * DEPTH / 4, 0.17 + k * 0.32));
    const stairs = new Mesh(mergeGeometries([...steps, box(0.05, 0.9, 1.05, -0.9, -0.42, 0.52), box(0.05, 0.9, 1.05, 0.9, -0.42, 0.52)]), this.rubber);
    stairs.position.copy(facing(GATE)).multiplyScalar(APOTHEM + APRON);
    stairs.rotation.y = GATE * Math.PI / 4;
    this.group.add(top, new Mesh(mergeGeometries(base), this.rubber), new Mesh(mergeGeometries(skirt), lit), glow, stairs);
  }

  rattle(index, strength, point) {
    const panel = this.panels[index], local = panel.mesh.worldToLocal(point.clone());
    panel.shake = Math.min(1, panel.shake + strength);
    panel.at.set(local.x, local.y);
  }

  update(time, dt, camera) {
    this.board.offset.x = time * 0.02;
    const blocking = (normal, limit) => camera.position.dot(normal) > limit;
    for (const panel of this.panels) {
      // Panels between the camera and the pigs step out of the way.
      panel.fade = THREE.MathUtils.damp(panel.fade, blocking(panel.normal, APOTHEM - 0.4) ? 0 : 1, 9, dt);
      const upright = blocking(panel.postNormal, CORNER - 0.6) ? Math.max(0.1, panel.fade) : 1;
      for (const material of panel.thin) { material.opacity = panel.fade; material.visible = panel.fade > 0.01; }
      for (const material of panel.thick) material.opacity = Math.max(0.12, panel.fade);
      for (const material of panel.upright) material.opacity = upright;
      if (panel.shake < 0.004) continue;
      panel.shake *= Math.exp(-3.4 * dt);
      const { position } = panel.mesh.geometry.attributes, { rest } = panel;
      for (let i = 0; i < rest.length; i += 3) {
        const d = Math.hypot(rest[i] - panel.at.x, rest[i + 1] - panel.at.y);
        const loose = Math.cos(rest[i] / SIDE * Math.PI) * Math.sin(rest[i + 1] / HEIGHT * Math.PI);
        position.array[i + 2] = (1 + Math.cos(time * 34 - d * 5)) * Math.exp(-d * 0.7) * panel.shake * 0.08 * Math.max(0, loose); // outwards only, away from the pigs
      }
      position.needsUpdate = true;
    }
  }
}
