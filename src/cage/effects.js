// Impact sparks, dust, comic words, camera shake and hit-stop.
import * as THREE from 'three';

const MAX = 400;
const WORDS = {
  jab: ['Bap', 'Pok', 'Snort'], cross: ['Bonk', 'Thwack', 'Pow'], uppercut: ['Hamhock!', 'Oinked!', 'Kapow!'],
  kick: ['Trotter!', 'Punt!', 'Hoofed!'], bash: ['Belly bash!', 'Boing!', 'Porked!'], splash: ['Pork chop!', 'Splat!', 'Flattened!'], guarded: ['Blocked'],
};
const pick = (list) => list[Math.floor(Math.random() * list.length)];

export class Effects {
  constructor(scene, layer) {
    this.layer = layer; // DOM element that holds the floating words
    const dot = document.createElement('canvas');
    dot.width = dot.height = 32;
    const c = dot.getContext('2d'), glow = c.createRadialGradient(16, 16, 1, 16, 16, 15);
    glow.addColorStop(0, 'rgba(255,255,255,1)');
    glow.addColorStop(0.45, 'rgba(255,255,255,.85)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = glow;
    c.fillRect(0, 0, 32, 32);

    const geometry = new THREE.BufferGeometry();
    this.position = new THREE.BufferAttribute(new Float32Array(MAX * 3), 3);
    this.colour = new THREE.BufferAttribute(new Float32Array(MAX * 4), 4);
    this.size = new THREE.BufferAttribute(new Float32Array(MAX), 1);
    geometry.setAttribute('position', this.position);
    geometry.setAttribute('tint', this.colour);
    geometry.setAttribute('size', this.size);
    const material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { map: { value: new THREE.CanvasTexture(dot) }, scale: { value: 800 } },
      vertexShader: 'attribute vec4 tint; attribute float size; uniform float scale; varying vec4 vTint; void main() { vTint = tint; vec4 p = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * scale / -p.z; gl_Position = projectionMatrix * p; }',
      fragmentShader: 'uniform sampler2D map; varying vec4 vTint; void main() { gl_FragColor = vTint * texture2D(map, gl_PointCoord); }',
    });
    this.points = new THREE.Points(geometry, material);
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.bits = [];
    this.words = [];
    this.shake = 0;
    this.freeze = 0;
  }

  spray(at, count, { colour, speed, size, life, gravity = 9, up = 1.5, along = null }) {
    for (let i = 0; i < count && this.bits.length < MAX; i++) {
      const velocity = new THREE.Vector3().randomDirection().multiplyScalar(speed * (0.35 + Math.random() * 0.65));
      velocity.y += up;
      if (along) velocity.addScaledVector(along, speed * 0.6);
      this.bits.push({ at: at.clone(), velocity, colour: new THREE.Color(pick(colour)), size: size * (0.5 + Math.random()), life, age: 0, gravity });
    }
  }

  hit({ point, damage, guarded, heavy, name, by }) {
    const k = Math.min(1, damage / 14);
    this.shake = Math.max(this.shake, guarded ? 0.06 : 0.09 + k * 0.32);
    if (!guarded) this.freeze = Math.max(this.freeze, heavy ? 0.085 : 0.035);
    const along = by.forward();
    if (guarded) this.spray(point, 8, { colour: ['#c9d4ff', '#ffffff'], speed: 2.4, size: 0.035, life: 0.25 });
    else {
      this.spray(point, 10 + Math.round(k * 26), { colour: ['#fff3c4', '#ffd166', '#ff9f6b'], speed: 3 + k * 4, size: 0.05 + k * 0.05, life: 0.35, along });
      this.spray(point, 6 + Math.round(k * 10), { colour: ['#dff1ff', '#ffffff'], speed: 2.6, size: 0.028, life: 0.7, along }); // sweat
    }
    if (guarded || heavy || Math.random() < 0.45) this.say(guarded ? pick(WORDS.guarded) : pick(WORDS[name]), point, guarded ? 0.7 : 0.8 + k * 0.7);
  }

  dust(at, amount) {
    this.spray(at.clone().setY(0.05), Math.round(6 + amount * 16), { colour: ['#cdb9a4', '#e6d8c6'], speed: 1.6 + amount * 1.6, size: 0.14, life: 0.7, gravity: 1, up: 0.5 });
  }

  say(text, at, size) {
    const element = document.createElement('b');
    element.textContent = text;
    element.style.fontSize = `${Math.round(30 * size)}px`;
    element.style.rotate = `${Math.random() * 20 - 10}deg`;
    this.layer.append(element);
    this.words.push({ element, at: at.clone(), age: 0 });
  }

  update(dt, camera, width, height) {
    this.shake *= Math.exp(-7 * dt);
    this.bits = this.bits.filter((bit) => (bit.age += dt) < bit.life);
    this.bits.forEach((bit, i) => {
      bit.velocity.y -= bit.gravity * dt;
      bit.velocity.multiplyScalar(Math.exp(-2 * dt));
      bit.at.addScaledVector(bit.velocity, dt);
      if (bit.at.y < 0.02) { bit.at.y = 0.02; bit.velocity.y *= -0.3; }
      const fade = 1 - bit.age / bit.life;
      this.position.setXYZ(i, bit.at.x, bit.at.y, bit.at.z);
      this.colour.setXYZW(i, bit.colour.r, bit.colour.g, bit.colour.b, fade);
      this.size.setX(i, bit.size * (0.5 + 0.5 * fade));
    });
    this.points.geometry.setDrawRange(0, this.bits.length);
    this.position.needsUpdate = this.colour.needsUpdate = this.size.needsUpdate = true;
    this.points.material.uniforms.scale.value = height * 1.2;

    this.words = this.words.filter((word) => {
      word.age += dt;
      if (word.age > 0.75) { word.element.remove(); return false; }
      const p = word.at.clone().project(camera), pop = Math.min(1, word.age * 9);
      word.element.style.transform = `translate(${(p.x + 1) / 2 * width}px, ${(1 - p.y) / 2 * height - 60 * word.age - 30}px) translate(-50%, -50%) scale(${0.4 + pop * 0.6})`;
      word.element.style.opacity = Math.min(1, (0.75 - word.age) * 5);
      return true;
    });
  }

  clear() {
    this.words.forEach((word) => word.element.remove());
    this.words = [];
    this.bits = [];
  }
}
