// Everything on top of the canvas during a bout.
import { portrait } from '../roster.js';

const $ = (selector, root = document) => root.querySelector(selector);

export class Hud {
  constructor() {
    this.root = $('#hud');
    this.corners = [...document.querySelectorAll('.corner')].map((root) => ({
      root, name: $('.name', root), face: $('img', root), life: $('.life i', root), ghost: $('.life s', root), wind: $('.wind i', root), pips: $('.pips', root), combo: $('.combo', root), count: 0, timer: 0,
    }));
    this.clock = $('#clock');
    this.banner = $('#banner');
  }

  round(number, fighters) {
    fighters.forEach(({ stats }, i) => {
      const corner = this.corners[i];
      corner.name.textContent = stats.name;
      corner.face.src = portrait(stats.id);
      corner.root.style.setProperty('--pig', stats.colour);
      corner.count = 0;
      corner.combo.textContent = '';
    });
    this.wins(fighters);
  }

  wins(fighters) {
    fighters.forEach(({ wins }, i) => { this.corners[i].pips.dataset.wins = wins; });
  }

  update(fighters, left) {
    fighters.forEach(({ health, ghost, stamina }, i) => {
      const { life, ghost: trail, wind } = this.corners[i];
      life.style.scale = `${health / 100} 1`;
      trail.style.scale = `${ghost / 100} 1`;
      wind.style.scale = `${stamina / 100} 1`;
    });
    const text = String(Math.ceil(left));
    if (this.clock.textContent !== text) this.clock.textContent = text;
    this.clock.classList.toggle('late', left <= 10);
  }

  hit(index) {
    const corner = this.corners[index];
    corner.count++;
    clearTimeout(corner.timer);
    corner.combo.textContent = corner.count > 1 ? `${corner.count} hits` : '';
    corner.timer = setTimeout(() => { corner.count = 0; corner.combo.textContent = ''; }, 1300);
  }

  tired(index) {
    const { wind } = this.corners[index];
    wind.parentElement.getAnimations().forEach((a) => a.cancel());
    wind.parentElement.animate([{ translate: '-5px' }, { translate: '5px' }, { translate: 0 }], { duration: 90, iterations: 3 });
  }

  announce(title, line = '', seconds = 1.4) {
    this.banner.replaceChildren(Object.assign(document.createElement('strong'), { textContent: title }));
    if (line) this.banner.append(Object.assign(document.createElement('span'), { textContent: line }));
    this.banner.classList.remove('on');
    void this.banner.offsetWidth; // restart the entrance
    this.banner.style.setProperty('--hold', `${line ? 3 : seconds}s`);
    this.banner.classList.add('on');
  }
}
