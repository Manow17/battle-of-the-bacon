// Loads pigs once and hands out fresh copies.
import { Color } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { cut } from '../pig/cape/pattern.js';
import { measure } from '../pig/shell.js';
import { Skeleton } from '../pig/skeleton.js';
import { model as fileOf } from '../roster.js';
import { PHONE, discard } from '../stage.js';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const cache = new Map();
const AWAY = new Color('#7f8fa8');

async function load(file, onProgress) {
  const { scene, animations } = await loader.loadAsync(file, ({ loaded, total }) => onProgress(total ? loaded / total : 0));
  const { rest } = new Skeleton(scene);
  return { scene, animations, shell: measure(scene, rest), pattern: cut(scene, rest) };
}

/** Phones have no memory to spare: let go of every pig that is not about to fight. */
export async function makeRoom(ids) {
  if (!PHONE) return;
  for (const [id, pig] of cache) {
    if (ids.includes(id)) continue;
    cache.delete(id);
    discard((await pig).scene);
  }
}

/** `away` gives a darker second kit, for when both players pick the same pig. onProgress gets 0..1. */
export async function fetchPig(pig, away, onProgress) {
  const { id } = pig;
  if (!cache.has(id)) cache.set(id, load(fileOf(pig), onProgress).catch((error) => { cache.delete(id); throw error; }));
  const { scene, animations, shell, pattern } = await cache.get(id);
  onProgress(1);
  const model = clone(scene);
  model.traverse((node) => {
    if (node.isMesh) {
      node.castShadow = node.receiveShadow = true;
      node.frustumCulled = false; // bones are posed in world space, far from the bind-pose bounds
    }
    if (away && node.isMesh && !node.material.name.includes('Skin')) {
      node.material = node.material.clone();
      node.material.color.multiply(AWAY);
    }
    if (node.name === 'Prop') node.visible = false; // no weapons in the cage
  });
  return { model, clips: animations, shell, pattern };
}
