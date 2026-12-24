// Keyboard for one or two players, gamepads, and a touch stick with buttons.
import { Stick } from '../touch/stick.js';

const SHARED = { KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right', Space: 'jump', ShiftLeft: 'block', KeyF: 'punch', KeyG: 'kick', KeyH: 'bash' };
const SOLO = { ...SHARED, ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyJ: 'punch', KeyK: 'kick', KeyL: 'bash', ShiftRight: 'block' };
const SECOND = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'jump', ShiftRight: 'block', Comma: 'punch', Period: 'kick', Slash: 'bash', Numpad1: 'punch', Numpad2: 'kick', Numpad3: 'bash', Numpad0: 'jump' };
const TAPS = ['punch', 'kick', 'bash', 'jump'];
const PAD = { 0: 'jump', 2: 'punch', 3: 'kick', 1: 'bash', 4: 'block', 5: 'block', 6: 'block', 7: 'block' };

export class Controls {
  constructor() {
    this.held = new Set();
    this.taps = [new Set(), new Set()];
    this.stick = new Stick(document.querySelector('#stick'));
    this.touch = new Set();
    this.padWas = [{}, {}];
    this.players = 1;
    this.enabled = false;
    addEventListener('keydown', (e) => {
      if (!this.enabled || e.ctrlKey || e.metaKey || e.altKey) return;
      this.maps.forEach((map, player) => {
        const action = map[e.code];
        if (!action) return;
        e.preventDefault();
        if (!e.repeat && TAPS.includes(action)) this.taps[player].add(action);
        this.held.add(e.code);
      });
    });
    addEventListener('keyup', (e) => this.held.delete(e.code));
    addEventListener('blur', () => this.held.clear());
    this.bindPads();
  }

  get maps() { return this.players === 2 ? [SHARED, SECOND] : [SOLO]; }

  bindPads() {
    this.pads = [...document.querySelectorAll('#pads button')];
    for (const button of this.pads) {
      const { act } = button.dataset, hold = (on) => { this.touch[on ? 'add' : 'delete'](act); button.classList.toggle('held', on); };
      button.addEventListener('pointerdown', (e) => { e.preventDefault(); hold(true); if (TAPS.includes(act)) this.taps[0].add(act); });
      button.addEventListener('contextmenu', (e) => e.preventDefault()); // a long press is just a long block
      for (const type of ['pointerup', 'pointercancel', 'pointerleave']) button.addEventListener(type, () => hold(false));
    }
  }

  /** Intent of one player in world axes; right and ahead are the camera's ground directions. */
  read(player, right, ahead) {
    const map = this.maps[player] ?? {};
    const on = (action) => [...this.held].some((code) => map[code] === action);
    let x = on('right') - on('left'), y = on('up') - on('down');
    let block = on('block');
    const taps = this.taps[player];
    if (player === 0) {
      x += this.stick.x;
      y += this.stick.y;
      block ||= this.touch.has('block');
    }
    const pad = navigator.getGamepads?.()[player];
    if (pad) {
      if (Math.hypot(pad.axes[0], pad.axes[1]) > 0.2) { x += pad.axes[0]; y -= pad.axes[1]; }
      for (const [index, action] of Object.entries(PAD)) {
        const down = pad.buttons[index]?.pressed;
        if (action === 'block') block ||= down;
        else if (down && !this.padWas[player][index]) taps.add(action);
        this.padWas[player][index] = down;
      }
    }
    const intent = { x: right.x * x + ahead.x * y, z: right.z * x + ahead.z * y, block };
    for (const tap of taps) intent[tap] = true;
    taps.clear();
    return intent;
  }

  clear() {
    this.held.clear();
    this.touch.clear();
    this.stick.release();
    this.pads.forEach((button) => button.classList.remove('held'));
    this.taps.forEach((set) => set.clear());
  }
}
