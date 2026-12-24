// The fighters. Stats are multipliers around 1.
import { PHONE } from './stage.js';

export const ROSTER = [
  { id: 'sapphire', name: 'King Hamlet', line: 'To beat, or not to beat', file: 'assets/pig_king.glb', colour: '#3f63d8', power: 1.05, speed: 1.04, weight: 1.04 },
  { id: 'crimson', name: 'Emperor Trotter', line: 'Heavy is the ham', file: 'assets/fighters/crimson.glb', colour: '#c0263a', power: 1.12, speed: 0.86, weight: 1.22 },
  { id: 'golden', name: 'Goldbacon', line: 'Rich, crispy, undefeated', file: 'assets/fighters/golden.glb', colour: '#d9a02c', power: 1.05, speed: 1.02, weight: 0.94 },
  { id: 'knight', name: 'Sir Loin', line: 'Can’t hear you, slaying', file: 'assets/fighters/knight.glb', colour: '#8d99a8', power: 1.16, speed: 0.98, weight: 1.22 },
  { id: 'hoodie', name: 'Miss Streaky', line: 'Cute until the bell', file: 'assets/fighters/hoodie.glb', colour: '#f07fae', power: 0.9, speed: 1.17, weight: 0.86 },
  { id: 'peacekeeper', name: 'Officer Chop', line: 'Resisting is delicious', file: 'assets/fighters/peacekeeper.glb', colour: '#cfd6dd', power: 0.99, speed: 1.03, weight: 1.0 },
];
/** The model to load: phones get one with fewer triangles and smaller textures. */
export const model = ({ id, file }) => (PHONE ? `assets/light/${id}.glb` : file);
export const portrait = (id) => `assets/fighters/${id}.webp`;
export const find = (id) => ROSTER.find((pig) => pig.id === id);
