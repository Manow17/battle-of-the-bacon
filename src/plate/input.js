// Keyboard, touch stick and on-screen buttons, merged into one intent object.
import { Stick } from '../touch/stick.js';

const KEYS = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  ShiftLeft: 'sprint', ShiftRight: 'sprint', KeyC: 'crouch', Space: 'jump',
};

export class Input {
  constructor() {
    this.held = new Set();
    const zone = document.querySelector('#stick');
    this.stick = new Stick(zone);
    this.parade = null; // gait picked with a button: he then walks laps on his own
    this.jumpQueued = false;
    this.buttons = [...document.querySelectorAll('#moves button')];
    this.bindKeys();
    this.bindButtons();
    zone.addEventListener('pointerdown', () => { if (this.parade !== 'crouch') this.parade = null; });
  }

  bindKeys() {
    addEventListener('keydown', (e) => {
      const action = KEYS[e.code];
      if (!action || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      if (e.repeat) return;
      if (action === 'jump') this.jumpQueued = true;
      this.held.add(e.code);
      if (['up', 'down', 'left', 'right'].includes(action)) this.parade = null;
    });
    addEventListener('keyup', (e) => this.held.delete(e.code));
    addEventListener('blur', () => this.held.clear());
  }

  bindButtons() {
    for (const button of this.buttons) {
      button.addEventListener('click', () => {
        const { move } = button.dataset;
        if (move === 'jump') this.jumpQueued = true;
        else this.parade = this.parade === move ? null : move;
        button.blur();
      });
    }
  }

  isHeld(action) {
    for (const code of this.held) if (KEYS[code] === action) return true;
    return false;
  }

  /** Direction in camera space (x right, y away) plus the wanted gait. */
  read() {
    let x = this.isHeld('right') - this.isHeld('left') + this.stick.x;
    let y = this.isHeld('up') - this.isHeld('down') + this.stick.y;
    const length = Math.hypot(x, y);
    const moving = length > 0.15;
    if (moving) { x /= length; y /= length; }
    const crouch = this.isHeld('crouch') || this.parade === 'crouch';
    const sprint = !crouch && (this.isHeld('sprint') || this.parade === 'sprint' || Math.hypot(this.stick.x, this.stick.y) > 0.92);
    const jump = this.jumpQueued;
    this.jumpQueued = false;
    return { x, y, moving, crouch, sprint, jump, parade: !moving && this.parade };
  }

  /** Light up the buttons that match what he is doing. */
  show(active) {
    for (const button of this.buttons) button.setAttribute('aria-pressed', active.has(button.dataset.move));
  }
}
