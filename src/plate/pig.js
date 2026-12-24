// A pig on the plate: loads the model, moves it around and picks the right animation.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Cape } from '../pig/cape/cape.js';
import { cut } from '../pig/cape/pattern.js';
import { carried, measure, trace } from '../pig/shell.js';
import { Skeleton } from '../pig/skeleton.js';
import { Posture } from './posture.js';
import { PLATE } from './world.js';

const SPEED = { walk: 1.5, sprint: 5.0, crouch: 0.85 };
const LAP_TURN = { walk: 0.42, sprint: 0.95, crouch: 0.3 }; // rad/s while parading in circles
const VOID = -22, RESPAWN = 9;
const ROOM = 1.0, SLIDE = 6; // he slides this far off the edge, this fast, before he drops: nobody falls through the plate
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);

/** Physical upgrades glTF cannot carry. */
function dress(mesh) {
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false; // skinned bounds do not follow the pose
  const { material } = mesh;
  for (const key of ['map', 'normalMap', 'roughnessMap']) if (material[key]) material[key].anisotropy = 8;
  if (material.name === 'King Skin') {
    // A warm rim stands in for light scattering through the hide.
    mesh.material = new THREE.MeshPhysicalMaterial();
    THREE.MeshStandardMaterial.prototype.copy.call(mesh.material, material);
    Object.assign(mesh.material, { defines: { STANDARD: '', PHYSICAL: '' }, sheen: 0.55, sheenRoughness: 0.45, sheenColor: new THREE.Color('#d9674f'), specularIntensity: 0.7 });
  }
  if (material.name === 'King Sapphire') material.envMapIntensity = 1.6;
  if (material.name === 'King Gold') material.envMapIntensity = 1.5;
}

export class Pig {
  static async load(url, onProgress) {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const gltf = await loader.loadAsync(url, (e) => onProgress(e.loaded, e.total));
    return new Pig(gltf);
  }

  constructor({ scene, animations }) {
    this.root = new THREE.Group();
    this.root.add(this.model = scene);
    this.position = this.root.position;
    const rig = scene.getObjectByName('King_Rig');
    ({ speeds: this.clipSpeed, jump: this.leap } = rig.userData);
    scene.traverse((node) => node.isMesh && dress(node));

    this.mixer = new THREE.AnimationMixer(scene);
    this.actions = {};
    for (const clip of animations) {
      clip.tracks = clip.tracks.filter(({ name }) => name !== 'Root.position' && !name.startsWith('Cape')); // physics owns the height and the cape
      this.actions[clip.name] = this.mixer.clipAction(clip);
    }
    this.actions.Jump.setLoop(THREE.LoopOnce).clampWhenFinished = true;

    const { height, takeoff, landing } = this.leap;
    this.launch = 4 * height / (landing - takeoff);
    this.gravity = 2 * this.launch / (landing - takeoff);

    this.velocity = new THREE.Vector3();
    this.heading = 0;
    this.state = 'ground'; // ground | windup | air | fall | land
    this.current = null;
    this.play('Idle', 0);

    const skeleton = new Skeleton(scene), pattern = cut(scene, skeleton.rest);
    this.body = trace(measure(scene, skeleton.rest), skeleton);
    this.posture = new Posture(this.body, skeleton.bones, carried(scene, skeleton.rest));
    this.cape = pattern && new Cape(scene, pattern, this.body.shell, this.body.frames, 0.75);
    this.fresh = true; // the cape has yet to find its place
  }

  /** Take over the spot and pace of the pig that was here before. */
  replace(other) {
    this.position.copy(other.position);
    this.heading = other.heading;
    this.speed = other.speed;
    this.fresh = true;
    if (!this.onPlate || this.position.y !== 0) this.state = 'fall';
  }

  play(name, fade = 0.22, time = null) {
    const next = this.actions[name];
    if (this.current === name) return;
    const previous = this.actions[this.current];
    next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();
    if (time !== null) next.time = time;
    else if (previous && this.clipSpeed[name] && this.clipSpeed[this.current]) {
      next.time = previous.time / previous.getClip().duration * next.getClip().duration; // keep the feet in step
    }
    if (previous) fade ? next.crossFadeFrom(previous, fade) : previous.stop();
    this.current = name;
  }

  get onPlate() {
    const edge = PLATE / 2 + 0.15;
    return Math.abs(this.position.x) < edge && Math.abs(this.position.z) < edge;
  }

  /** Advance by dt. intent comes from Input.read(), cameraYaw makes the controls camera-relative. */
  update(dt, intent, cameraYaw) {
    const gait = intent.crouch ? 'crouch' : intent.sprint ? 'sprint' : 'walk';
    const moving = intent.moving || Boolean(intent.parade);

    this.steer(dt, intent, gait, moving, cameraYaw);
    this.fly(dt, intent);
    this.animate(gait, moving);
    this.posture.relax();
    this.mixer.update(dt);
    this.root.rotation.y = this.heading;
    this.settle();
    this.wear(dt);
    return this.activeMoves(gait, moving);
  }

  steer(dt, intent, gait, moving, cameraYaw) {
    if (intent.parade) {
      // Laps of the plate; turn back towards the middle if he strays.
      const home = Math.atan2(-this.position.x, -this.position.z) - this.heading;
      const stray = Math.hypot(this.position.x, this.position.z) > PLATE * 0.3;
      this.heading += (stray ? Math.sign(Math.sin(home)) * 1.4 : LAP_TURN[gait]) * dt;
    } else if (intent.moving) {
      const target = cameraYaw + Math.atan2(-intent.x, intent.y) + Math.PI;
      const turn = Math.atan2(Math.sin(target - this.heading), Math.cos(target - this.heading));
      this.heading += turn * ease(this.state === 'ground' ? 9 : 4, dt);
    }
    const grounded = this.state === 'ground' || this.state === 'windup' || this.state === 'land';
    const wanted = !moving ? 0 : SPEED[gait] * (this.state === 'land' ? 0.6 : 1);
    this.speed = THREE.MathUtils.lerp(this.speed ?? 0, grounded || moving ? wanted : this.speed * 0.98, ease(grounded ? 8 : 2.5, dt));
    if (this.speed < 0.02) this.speed = 0;
    this.velocity.x = Math.sin(this.heading) * this.speed;
    this.velocity.z = Math.cos(this.heading) * this.speed;
    this.position.x += this.velocity.x * dt;
    this.position.z += this.velocity.z * dt;
  }

  /** Vertical motion, kept in lockstep with the Jump clip. */
  fly(dt, { jump }) {
    const clip = this.actions.Jump;
    if (this.state === 'ground' && jump) {
      this.state = 'windup';
      this.play('Jump', 0.09, 0.14);
    }
    if (this.state === 'windup' && clip.time >= this.leap.takeoff) {
      this.state = 'air';
      this.velocity.y = this.launch;
    }
    if (this.state === 'ground' && !this.onPlate) {
      this.state = 'fall';
      this.velocity.y = 0;
    }
    if (this.state !== 'air' && this.state !== 'fall') return;

    const wasAbove = this.position.y >= 0;
    this.velocity.y -= this.gravity * dt;
    this.velocity.y = Math.max(this.velocity.y, -24);
    this.position.y += this.velocity.y * dt;
    if (this.position.y <= 0 && wasAbove && this.onPlate) {
      this.position.y = 0;
      this.velocity.y = 0;
      if (this.state === 'fall') this.play('Jump', 0.06, this.leap.landing);
      this.state = 'land';
    } else if (this.position.y < 0) {
      if (wasAbove && this.slip(dt)) this.position.y = this.velocity.y = 0;
      this.state = 'fall';
    }
    if (this.position.y < VOID) {
      this.position.set(0, RESPAWN, 0);
      this.velocity.set(0, 0, 0);
      this.speed = 0;
      this.fresh = true;
      this.state = 'fall';
    }
  }

  /** Keep clear of the slab: slide off its edge. True while some of him is still above it. */
  slip(dt) {
    const { position } = this, axis = Math.abs(position.x) > Math.abs(position.z) ? 'x' : 'z';
    if (Math.abs(position[axis]) >= PLATE / 2 + ROOM) return false;
    position[axis] += Math.sign(position[axis]) * SLIDE * dt;
    return true;
  }

  animate(gait, moving) {
    const jump = this.actions.Jump;
    if (this.state === 'fall') return this.play('Fall', 0.18);
    if (this.state === 'land' && (jump.time >= jump.getClip().duration - 0.12 || (moving && jump.time > this.leap.landing + 0.13))) this.state = 'ground';
    if (this.state !== 'ground') return;

    const name = this.speed > 0.25 ? { walk: this.speed > 2.6 ? 'Sprint' : 'Walk', sprint: this.speed > 2.2 ? 'Sprint' : 'Walk', crouch: this.speed > 2.6 ? 'Sprint' : 'CrouchWalk' }[gait]
      : gait === 'crouch' ? 'Crouch' : 'Idle';
    this.play(name, 0.2);
    const natural = this.clipSpeed[name];
    this.actions[name].timeScale = natural ? THREE.MathUtils.clamp(this.speed / natural, 0.45, 1.9) : 1;
  }

  /** Keep the clip's pose from poking through his own belly or the plate. */
  settle() {
    const { root, body, posture, model } = this;
    model.position.y = 0;
    root.updateMatrixWorld(true);
    body.update();
    posture.spread();
    if (this.position.y >= 0) model.position.y = posture.sunk(0);
    root.updateMatrixWorld(true);
    body.update();
  }

  /** Hang the cape on wherever he is now. */
  wear(dt) {
    if (!this.cape) return;
    if (this.fresh) this.cape.reset();
    this.fresh = false;
    const { x, y, z } = this.position, side = Math.abs(x) > Math.abs(z) ? [Math.sign(x), 0] : [0, Math.sign(z)];
    const slab = { x: -side[0], y: -side[1], z: -PLATE / 2 }; // its side, once he is past the edge
    this.cape.update(dt, 1, y < 0 ? { floor: -1e4, walls: [slab] } : { floor: 0, walls: [] });
  }

  activeMoves(gait, moving) {
    const active = new Set();
    if (this.state !== 'ground' && this.state !== 'land') active.add('jump');
    else if (gait === 'crouch') active.add('crouch');
    else if (moving) active.add(gait);
    return active;
  }
}
