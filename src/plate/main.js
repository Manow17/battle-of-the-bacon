import * as THREE from 'three';
import { ROSTER, find, model, portrait } from '../roster.js';
import { PHONE, Stage, discard } from '../stage.js';
import { ChaseCamera } from './camera.js';
import { Input } from './input.js';
import { Pig } from './pig.js';
import { buildWorld } from './world.js';

const canvas = document.querySelector('#stage');
const loading = document.querySelector('#loading');
const bar = loading.querySelector('progress');

const stage = new Stage(canvas, THREE.NeutralToneMapping);
const { renderer } = stage;
const { scene, follow } = buildWorld(renderer);
const camera = new ChaseCamera(canvas);
const input = new Input();

stage.fit(camera);

const MODEL_BYTES = 13e6; // used when the server sends no length
const title = document.querySelector('h1');
const picker = document.querySelector('#pigs');
const stable = new Map();
let pig = null;

/** Put another pig on the plate, right where the last one stood. */
async function choose(id) {
  const next = find(id);
  bar.value = 0;
  loading.classList.toggle('done', stable.has(id));
  if (!stable.has(id)) stable.set(id, await Pig.load(model(next), (loaded, total) => { bar.value = Math.min(loaded / (total || MODEL_BYTES), 1); }));
  const last = pig;
  pig = stable.get(id);
  if (last && last !== pig) {
    pig.replace(last);
    scene.remove(last.root);
    if (PHONE) for (const [other, { root }] of stable) if (other !== id && stable.delete(other)) discard(root); // memory for one at a time
  }
  scene.add(pig.root);
  title.textContent = next.name;
  for (const button of picker.children) button.setAttribute('aria-pressed', button.dataset.id === id);
  loading.classList.add('done');
}

picker.append(...ROSTER.map(({ id, name, colour }) => {
  const button = Object.assign(document.createElement('button'), { type: 'button', title: name });
  button.dataset.id = id;
  button.style.background = colour;
  button.append(Object.assign(new Image(), { src: portrait(id), alt: name }));
  button.addEventListener('click', () => { button.blur(); choose(id).catch(fail); });
  return button;
}));

function fail(error) {
  console.error(error);
  loading.classList.remove('done');
  loading.querySelector('p').textContent = 'This pig could not be loaded. Serve the folder over http and reload.';
  bar.remove();
}

function tick(dt) {
  input.show(pig.update(dt, input.read(), camera.yaw));
  camera.update(dt, pig);
  follow(pig.position);
}

choose('sapphire').then(() => stage.run(scene, tick)).catch(fail);

window.plate = { get pig() { return pig; }, choose, camera, input, scene, stage, renderer, tick }; // handy in the console
