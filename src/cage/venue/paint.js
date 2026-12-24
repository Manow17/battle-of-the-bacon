// Everything printed: the canvas, padding, boards, signs and the wire of the fence.
import * as THREE from 'three';

export const COLOURS = { hall: '#1d0a16', canvas: '#c9bba9', pork: '#cf6b7d', wine: '#7a1f3d', pad: '#a81f45', ink: '#17080f', cream: '#fbeadb', butter: '#ffce5c', red: '#b8202f', blue: '#2347a8', steel: '#aab1bb' };
export const NAME = 'BATTLE OF THE BACON';
export const SPONSORS = ['SLOP COLA', 'TROTTER & SONS', 'MUD SPA', 'TRUFFLE BANK', 'SQUEAL MOBILE', 'STY & BREAKFAST'];
const display = (size) => `${size}px "Bowlby One", Impact, sans-serif`;

export function canvas(width, height, paint) {
  const element = Object.assign(document.createElement('canvas'), { width, height });
  const context = element.getContext('2d');
  Object.assign(context, { textAlign: 'center', textBaseline: 'middle' });
  paint(context, width, height);
  const texture = new THREE.CanvasTexture(element);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

const data = (texture) => Object.assign(texture, { colorSpace: THREE.NoColorSpace });
const tiled = (texture) => Object.assign(texture, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });

function turned(c, x, y, angle, draw) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  draw();
  c.restore();
}

/** The house crest. */
export function snout(c, x, y, size, skin = COLOURS.pork, holes = COLOURS.wine) {
  const oval = (dx, rx, ry, tilt) => { c.beginPath(); c.ellipse(x + dx, y, rx, ry, tilt, 0, 7); c.fill(); };
  c.fillStyle = skin;
  oval(0, size, size * 0.77, 0);
  c.fillStyle = holes;
  for (const side of [-1, 1]) oval(side * size * 0.377, size * 0.15, size * 0.257, side * 0.12);
}

/** Printed canvas with seams, sponsors and the scuffs of earlier evenings. */
export function matTexture() {
  return canvas(2048, 2048, (c, w) => {
    const m = w / 2;
    c.fillStyle = COLOURS.canvas;
    c.fillRect(0, 0, w, w);
    c.strokeStyle = 'rgba(110,88,74,.35)';
    c.lineWidth = 3;
    for (const x of [0.2, 0.4, 0.6, 0.8]) { c.beginPath(); c.moveTo(w * x, 0); c.lineTo(w * x, w); c.stroke(); }
    c.strokeStyle = COLOURS.wine;
    for (const [radius, width] of [[0.36, 26], [0.335, 8]]) { c.lineWidth = width; c.beginPath(); c.arc(m, m, w * radius, 0, 7); c.stroke(); }
    snout(c, m, m, w * 0.175);
    c.fillStyle = COLOURS.wine;
    c.font = display(w * 0.062);
    const words = `${NAME} · `;
    [...words].forEach((letter, i) => turned(c, m, m, i / words.length * Math.PI * 2, () => c.fillText(letter, 0, -w * 0.265)));
    c.font = display(w * 0.026);
    SPONSORS.forEach((name, i) => turned(c, m, m, (i + 0.5) / SPONSORS.length * Math.PI * 2, () => c.fillText(name, 0, -w * 0.412)));
    // A red and a blue corner to start from.
    for (const [colour, side] of [[COLOURS.blue, -1], [COLOURS.red, 1]]) {
      c.strokeStyle = colour;
      c.lineWidth = 22;
      c.beginPath();
      c.arc(m, m, w * 0.445, side > 0 ? -0.34 : Math.PI - 0.34, side > 0 ? 0.34 : Math.PI + 0.34);
      c.stroke();
    }
    for (let i = 0; i < 420; i++) {
      const a = Math.random() * 7, r = Math.sqrt(Math.random()) * m;
      c.strokeStyle = `rgba(70,45,40,${0.025 + Math.random() * 0.06})`;
      c.lineWidth = 2 + Math.random() * 9;
      c.beginPath();
      c.arc(m + Math.cos(a) * r, m + Math.sin(a) * r, 20 + Math.random() * 90, a, a + 0.3 + Math.random());
      c.stroke();
    }
  });
}

/** Woven cloth, as a height map. */
export function weaveTexture() {
  const texture = data(tiled(canvas(64, 64, (c, w) => {
    c.fillStyle = '#777';
    c.fillRect(0, 0, w, w);
    for (let y = 0; y < w; y += 8) for (let x = 0; x < w; x += 8) { c.fillStyle = (x + y) / 8 % 2 ? '#fff' : '#333'; c.fillRect(x + 1, y + 1, 6, 6); }
  })));
  texture.repeat.set(150, 150);
  return texture;
}

/** One mesh of vinyl-coated wire: what it covers, and which way the round wire faces. */
export function wireTextures(across, up) {
  const size = 128, wire = 0.062, cover = document.createElement('canvas'), bend = document.createElement('canvas');
  const [a, b] = [cover, bend].map((element) => { element.width = element.height = size; return element.getContext('2d'); });
  const alpha = a.createImageData(size, size), normal = b.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size, v = (y + 0.5) / size, k = (y * size + x) * 4;
      // Two families of diagonals; the nearest wire wins, and they take turns lying on top.
      const off = [u + v, u - v].map((d) => ((d + 0.5) % 1 + 1) % 1 - 0.5), top = (Math.floor(u * 2) + Math.floor(v * 2)) % 2;
      const n = Math.abs(off[top]) < wire * 1.4 ? top : 1 - top, d = off[n] / (wire * 1.4);
      const on = Math.abs(d) < 1, tilt = on ? d * 0.7 : 0;
      alpha.data.set([255, 255, 255, on ? 255 : 0], k);
      normal.data.set([128 + tilt * 127, 128 + (n ? 1 : -1) * tilt * 127, 128 + Math.sqrt(1 - 2 * tilt * tilt) * 127, 255], k);
    }
  }
  a.putImageData(alpha, 0, 0);
  b.putImageData(normal, 0, 0);
  return [cover, bend].map((element, i) => {
    const texture = tiled(new THREE.CanvasTexture(element));
    texture.colorSpace = i ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    texture.anisotropy = 16;
    texture.repeat.set(across, up);
    return texture;
  });
}

/** Wrap for a padded rail lying on its side: the text faces the ring and the hall. */
export function railTexture(text, colour) {
  return canvas(256, 2048, (c, w, h) => {
    c.fillStyle = colour;
    c.fillRect(0, 0, w, h);
    c.fillStyle = COLOURS.cream;
    c.font = display(72);
    const print = () => c.fillText(text, 0, 4, h * 0.42);
    for (const y of [0.25, 0.75]) {
      turned(c, w / 2, h * y, -Math.PI / 2, print);
      for (const x of [0, w]) turned(c, x, h * y, Math.PI / 2, print);
    }
    c.fillStyle = 'rgba(20,5,12,.5)';
    for (const y of [0, 0.5, 1]) c.fillRect(0, h * y - 5, w, 10); // where two pads meet
  });
}

/** Wrap for an upright post: a crest and the name, on all four sides. */
export function postTexture(colour) {
  return canvas(512, 1024, (c, w, h) => {
    c.fillStyle = colour;
    c.fillRect(0, 0, w, h);
    c.fillStyle = COLOURS.cream;
    c.fillRect(0, h * 0.09, w, 12);
    c.fillRect(0, h * 0.9, w, 12);
    c.font = display(58);
    for (const x of [0.125, 0.375, 0.625, 0.875]) {
      c.fillStyle = COLOURS.cream;
      turned(c, w * x, h * 0.56, -Math.PI / 2, () => c.fillText(NAME, 0, 4, h * 0.6));
      snout(c, w * x, h * 0.18, 40, COLOURS.cream, colour);
    }
  });
}

/** A lit board that goes round and round. */
export function boardTexture(words, back, front, height = 128) {
  const font = display(height * 0.6), gap = height * 0.9, ruler = document.createElement('canvas').getContext('2d');
  ruler.font = font;
  const widths = words.map((word) => ruler.measureText(word).width + gap * 2);
  const texture = tiled(canvas(Math.min(4096, Math.ceil(widths.reduce((a, b) => a + b))), height, (c, w, h) => {
    c.fillStyle = back;
    c.fillRect(0, 0, w, h);
    c.font = font;
    let x = 0;
    words.forEach((word, i) => {
      c.fillStyle = front;
      c.fillText(word, x + widths[i] / 2, h * 0.54);
      x += widths[i];
      snout(c, x, h / 2, h * 0.24, front, back);
      if (i === words.length - 1) snout(c, 0, h / 2, h * 0.24, front, back);
    });
    c.fillStyle = 'rgba(0,0,0,.28)'; // lamps
    for (let y = 0; y < h; y += 4) c.fillRect(0, y, w, 1);
    for (let i = 0; i < w; i += 4) c.fillRect(i, 0, 1, h);
  }));
  texture.userData.shape = texture.image.width / texture.image.height;
  return texture;
}

/** Home-made cardboard signs, two by four. */
export const SIGNS = ['OINK LOUDER', 'HAM SLAM!', '#TEAMPORK', 'GO HOG WILD', 'HI MUM', 'SNOUT OUT!', 'I ♥ MUD', 'PIG DEAL'];
export function signTexture() {
  return canvas(1024, 1024, (c, w, h) => {
    SIGNS.forEach((text, i) => {
      const x = i % 2 * w / 2, y = Math.floor(i / 2) * h / 4;
      c.fillStyle = ['#f4ead8', '#ffd86b', '#f7b3c0', '#cfe3f5'][(i + Math.floor(i / 2)) % 4];
      c.fillRect(x, y, w / 2, h / 4);
      c.fillStyle = ['#7a1f3d', '#1d2f66', '#17080f'][i % 3];
      c.font = display(74);
      turned(c, x + w / 4, y + h / 8, (i % 3 - 1) * 0.04, () => c.fillText(text, 0, 0, w / 2 - 50));
    });
  });
}
