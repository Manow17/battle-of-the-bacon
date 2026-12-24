// Boot, menus and the frame loop.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { Controls } from './controls.js';
import { Director } from './director.js';
import { Effects } from './effects.js';
import { Hud } from './hud.js';
import { Match } from './match.js';
import { Menu } from './menu.js';
import { Sound } from './sound.js';
import { fetchPig, makeRoom } from './stable.js';
import { Arena } from './venue/arena.js';
import { fetchCrowd } from './venue/crowd.js';
import { PHONE, Stage } from '../stage.js';

const $ = (selector) => document.querySelector(selector);

const stage = new Stage($('#stage'), THREE.ACESFilmicToneMapping, 1.05);
const { renderer } = stage;

// The signs are painted once, so their letters come first. A font that takes too long is not worth waiting for.
const letters = Promise.race([document.fonts.load('40px "Bowlby One"', 'BACON'), new Promise((done) => setTimeout(done, 4000))]);
const [spectators] = await Promise.all([fetchCrowd(), RAPIER.init(), letters.catch(() => {})]);

const game = {
  arena: new Arena(renderer, spectators), camera: new Director($('#stage')), controls: new Controls(), sound: new Sound(), hud: new Hud(),
  match: null, paused: false, time: 0,
};
game.effects = new Effects(game.arena.scene, $('#words'));

const menu = new Menu({
  onStart: (choice) => { fillScreen(); start(choice); },
  onResume: () => pause(false),
  onQuit: quit,
  onMute: () => game.sound.toggle(),
  onWake: () => game.sound.wake(),
});

async function start(choice) {
  menu.load(0);
  try {
    const done = [0, 0], away = choice.pigs[0] === choice.pigs[1];
    await makeRoom(choice.pigs.map(({ id }) => id));
    const pigs = await Promise.all(choice.pigs.map(async (stats, i) => {
      const pig = await fetchPig(stats, i === 1 && away, (share) => { done[i] = share; menu.load((done[0] + done[1]) / 2); });
      return { ...pig, stats };
    }));
    game.match?.dispose();
    game.controls.players = choice.players;
    game.controls.enabled = choice.players > 0;
    game.camera.watching = choice.players === 0;
    game.camera.release();
    game.match = new Match({ RAPIER, ...game, pigs, level: choice.level, players: choice.players });
    renderer.compile(game.arena.scene, game.camera.lens);
    pause(false);
  } catch (error) {
    console.error(error);
    menu.fail('That pig would not load. Check the connection and try again.');
  }
}

function pause(on) {
  game.paused = on;
  game.controls.clear();
  menu.show(on ? 'pause-menu' : null);
  stayAwake(!on);
}

/** Nobody touches the screen while watching, and it should not go dark then. */
let awake = null;
async function stayAwake(on) {
  awake?.release();
  awake = null;
  if (on) awake = await navigator.wakeLock?.request('screen').catch(() => null);
}

/** A phone needs every pixel. An iPhone only does this from the home screen. */
function fillScreen() {
  if (PHONE && !document.fullscreenElement) document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
}

function quit() {
  game.match?.dispose();
  game.match = null;
  game.controls.enabled = false;
  game.camera.watching = false;
  game.paused = false;
  game.arena.screen.idle();
  menu.show('select');
  stayAwake(false);
}

addEventListener('keydown', (event) => {
  if (event.code === 'Escape' && game.match) pause(!game.paused);
  if (event.code === 'KeyM') menu.mute();
});
document.addEventListener('visibilitychange', () => document.hidden && game.match && menu.screen === null && pause(true));
$('#pause').addEventListener('click', () => pause(true));

function tick(dt) {
  if (game.paused) return;
  game.time += dt;
  const { match, camera, effects, arena } = game;
  if (match) {
    const champion = match.update(dt, game.controls);
    camera.follow(dt, match.fighters[0].position, match.fighters[1].position, effects.shake, match.calm, match.star);
    if (champion) {
      game.paused = true;
      game.controls.enabled = false;
      game.sound.ovation();
      menu.champion(champion.stats);
    }
  } else camera.tour(game.time);
  camera.lens.updateMatrixWorld();
  effects.update(dt, camera.lens, innerWidth, innerHeight);
  arena.update(game.time, dt, camera.lens);
}

stage.fit(game.camera);
stage.run(game.arena.scene, tick);

menu.show('select');
window.bacon = { ...game, game, stage, renderer, tick, menu, start }; // handy in the console
