// Sky, light and the studded baseplate.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SHADOWS } from '../stage.js';

export const PLATE = 64; // metres along one side
const THICKNESS = 1.6;
const STUDS = 4; // studs along one texture tile
const TILE = 2; // metres per tile

const SKY = { top: '#5f9fd6', horizon: '#d8e9f3', sun: '#fff1d6' };

/** Height of the stud tile at (x, y) in 0..1. */
function studHeight(x, y) {
  const u = (x * STUDS) % 1 - 0.5, v = (y * STUDS) % 1 - 0.5;
  const r = Math.hypot(u, v);
  return THREE.MathUtils.smoothstep(0.33 - r, 0, 0.045);
}

function canvasTexture(size, paint, colour) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const [r, g, b] = paint(x / size, y / size, 1 / size);
    image.data.set([r, g, b, 255], (y * size + x) * 4);
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 16;
  if (colour) texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function studMaterial(repeatX, repeatY) {
  const normal = canvasTexture(512, (x, y, e) => {
    const n = new THREE.Vector3(studHeight(x - e + 1, y) - studHeight(x + e, y), studHeight(x, y + e) - studHeight(x, y - e + 1), 0.30).normalize();
    return [n.x * 127 + 128, n.y * 127 + 128, n.z * 127 + 128];
  });
  const colour = canvasTexture(512, (x, y) => {
    const u = (x * STUDS) % 1 - 0.5, v = (y * STUDS) % 1 - 0.5;
    const r = Math.hypot(u, v);
    const contact = r < 0.31 ? 1.05 : 1 - 0.30 * Math.exp(-(((r - 0.345) / 0.05) ** 2)); // soft shade around each stud
    const seam = Math.min(x, y, 1 - x, 1 - y) < 0.003 ? 0.82 : 1;
    const k = contact * seam;
    return [112 * k, 115 * k, 122 * k];
  }, true);
  for (const t of [normal, colour]) t.repeat.set(repeatX, repeatY);
  return new THREE.MeshStandardMaterial({ map: colour, normalMap: normal, roughness: 0.68, metalness: 0 });
}

function buildPlate() {
  const plate = new THREE.Group();
  const top = new THREE.Mesh(new THREE.PlaneGeometry(PLATE, PLATE), studMaterial(PLATE / TILE, PLATE / TILE));
  top.rotation.x = -Math.PI / 2;
  top.receiveShadow = true;
  const slab = new THREE.Mesh(
    new THREE.BoxGeometry(PLATE, THICKNESS, PLATE),
    new THREE.MeshStandardMaterial({ color: '#62656c', roughness: 0.5 }),
  );
  slab.position.y = -THICKNESS / 2 - 0.005;
  plate.add(top, slab);
  return plate;
}

function buildSky() {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(SKY.top) }, horizon: { value: new THREE.Color(SKY.horizon) } },
    vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 top, horizon; varying vec3 d;
      void main() { float h = normalize(d).y; gl_FragColor = vec4(mix(horizon, top, smoothstep(-0.05, 0.65, h)), 1.0); 
      #include <colorspace_fragment>
      }`,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), material);
}

export function buildWorld(renderer) {
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(SKY.horizon, 45, 130);
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.03).texture;
  scene.environmentIntensity = 0.55;

  const sun = new THREE.DirectionalLight(SKY.sun, 3.1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(SHADOWS, SHADOWS);
  Object.assign(sun.shadow.camera, { left: -3.2, right: 3.2, top: 3.2, bottom: -3.2, near: 1, far: 30 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 5;
  const sky = buildSky();
  scene.add(sky, buildPlate(), new THREE.HemisphereLight('#cfe4f5', '#b9aca0', 0.9), sun, sun.target);

  const offset = new THREE.Vector3(6, 11, 7);
  /** Keep the shadow frustum and the sky dome centred on the king. */
  function follow(position) {
    sun.target.position.copy(position);
    sun.position.copy(position).add(offset);
    sky.position.set(position.x, 0, position.z);
  }
  return { scene, follow };
}
