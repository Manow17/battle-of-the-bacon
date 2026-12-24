// Fighter select, pause and champion screens.
import { LEVELS } from './brain.js';
import { ROSTER, find, portrait } from '../roster.js';

const $ = (selector) => document.querySelector(selector);
const OWNERS = [['Computer 1', 'Computer 2'], ['You', 'Computer'], ['Player 1', 'Player 2']]; // by number of players
const STATS = [['power', 'Power', 0.85, 1.2], ['speed', 'Speed', 0.8, 1.25], ['weight', 'Weight', 0.8, 1.25]];

export class Menu {
  constructor({ onStart, onResume, onQuit, onMute, onWake }) {
    this.onMute = onMute;
    this.choice = { players: 1, level: 'normal', pigs: ['sapphire', 'crimson'] };
    this.turn = 0; // whose pig the next click picks
    this.start = () => onStart({ ...this.choice, pigs: this.choice.pigs.map(find) });
    this.build();
    $('#go').addEventListener('click', () => { onWake(); this.start(); });
    $('#resume').addEventListener('click', onResume);
    $('#rematch').addEventListener('click', () => this.start());
    for (const button of document.querySelectorAll('[data-quit]')) button.addEventListener('click', onQuit);
    for (const button of document.querySelectorAll('[data-mute]')) button.addEventListener('click', () => this.mute());
    for (const type of ['pointerup', 'keydown']) addEventListener(type, onWake); // every time: a phone call silences the page
  }

  build() {
    $('#pigs').append(...ROSTER.map((pig) => {
      const button = Object.assign(document.createElement('button'), { type: 'button', className: 'pig' });
      button.dataset.id = pig.id;
      button.style.setProperty('--pig', pig.colour);
      const face = Object.assign(new Image(), { src: portrait(pig.id), alt: '' });
      const name = Object.assign(document.createElement('span'), { textContent: pig.name });
      button.append(face, name);
      button.addEventListener('click', () => this.pick(pig.id));
      return button;
    }));
    for (const [selector, key, parse] of [['#players', 'players', Number], ['#levels', 'level', String]]) {
      $(selector).addEventListener('change', (event) => {
        this.choice[key] = parse(event.target.value);
        this.refresh();
      });
    }
    $('#levels').append(...Object.entries(LEVELS).map(([id, { label }]) => {
      const wrap = document.createElement('label');
      wrap.append(Object.assign(document.createElement('input'), { type: 'radio', name: 'level', value: id, checked: id === this.choice.level }), Object.assign(document.createElement('span'), { textContent: label }));
      return wrap;
    }));
    [...document.querySelectorAll('.tale')].forEach((card, i) => card.addEventListener('click', () => { this.turn = i; this.refresh(); }));
    this.refresh();
  }

  pick(id) {
    this.choice.pigs[this.turn] = id;
    this.turn = 1 - this.turn;
    this.refresh();
  }

  refresh() {
    const { players, pigs } = this.choice;
    const owners = OWNERS[players];
    document.querySelectorAll('.tale').forEach((card, i) => {
      const pig = find(pigs[i]);
      card.style.setProperty('--pig', pig.colour);
      card.setAttribute('aria-pressed', this.turn === i);
      card.querySelector('.owner').textContent = this.turn === i ? `${owners[i]}: choose a pig` : owners[i];
      card.querySelector('img').src = portrait(pig.id);
      card.querySelector('h2').textContent = pig.name;
      card.querySelector('p').textContent = pig.line;
      card.querySelector('dl').replaceChildren(...STATS.flatMap(([key, label, low, high]) => {
        const bar = document.createElement('i');
        bar.style.setProperty('--fill', 0.2 + 0.8 * (pig[key] - low) / (high - low));
        const value = document.createElement('dd');
        value.append(bar);
        return [Object.assign(document.createElement('dt'), { textContent: label }), value];
      }));
    });
    for (const button of document.querySelectorAll('.pig')) {
      button.dataset.picked = pigs.flatMap((id, i) => (id === button.dataset.id ? [i + 1] : [])).join('');
    }
    document.body.dataset.players = players;
    $('#levels').hidden = players === 2;
    $('#levels legend').textContent = players ? 'Computer' : 'Computers';
    $('#go').textContent = players ? 'Fight' : 'Watch';
  }

  show(screen) {
    this.screen = screen;
    document.body.dataset.screen = screen ?? 'fight';
    for (const element of document.querySelectorAll('.screen')) element.hidden = element.id !== screen;
    $('#oops').textContent = '';
    document.querySelector(`#${screen} [autofocus]`)?.focus({ preventScroll: true });
  }

  /** share: how much of the pigs is here, 0..1. */
  load(share) {
    if (this.screen !== 'loading') this.show('loading');
    $('#loading progress').value = share;
  }

  fail(message) {
    this.show('select');
    $('#oops').textContent = message;
  }

  champion(pig) {
    this.show('champion');
    $('#champion').style.setProperty('--pig', pig.colour);
    $('#champion img').src = portrait(pig.id);
    $('#champion h2').textContent = pig.name;
  }

  mute() {
    const muted = this.onMute();
    for (const button of document.querySelectorAll('[data-mute]')) button.textContent = muted ? 'Sound off' : 'Sound on';
  }
}
