// The whole venue: cage, hall and a very invested crowd.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { WORLD_GROUPS } from '../ragdoll.js';
import { Crowd } from './crowd.js';
import { Hall } from './hall.js';
import { APOTHEM, Octagon, SIDE } from './octagon.js';
import { COLOURS } from './paint.js';

export class Arena {
  /** spectators: what fetchCrowd() returns. */
  constructor(renderer, spectators) {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(COLOURS.hall);
    this.scene.fog = new THREE.Fog(COLOURS.hall, 13, 34);
    this.scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.36;
    this.octagon = new Octagon();
    this.crowd = new Crowd(spectators);
    this.hall = new Hall(this.scene);
    this.scene.add(this.octagon.group, this.crowd.group, this.hall.group);
    this.panels = this.octagon.panels;
    this.planes = this.panels.map(({ normal }) => new THREE.Vector3(normal.x, normal.z, APOTHEM));
  }

  get screen() { return this.hall.screen; }

  /** Static colliders: floor and eight fence walls. */
  addColliders(RAPIER, world) {
    const add = (desc) => world.createCollider(desc.setCollisionGroups(WORLD_GROUPS).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS));
    this.floorHandle = add(RAPIER.ColliderDesc.cuboid(8, 0.5, 8).setTranslation(0, -0.5, 0).setFriction(0.9).setRestitution(0.2)).handle;
    this.walls = new Map();
    this.panels.forEach(({ normal }, i) => {
      const rotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), i * Math.PI / 4), at = normal.clone().multiplyScalar(APOTHEM + 0.3);
      const collider = add(RAPIER.ColliderDesc.cuboid(SIDE, 4, 0.3).setTranslation(at.x, 4, at.z).setRotation(rotation).setFriction(0.3).setRestitution(0.65));
      this.walls.set(collider.handle, i);
    });
  }

  rattle(index, strength, point) { this.octagon.rattle(index, strength, point); }

  update(time, dt, camera) {
    const away = Math.max(0, Math.hypot(camera.position.x, camera.position.z) - 8); // seen from further back, the haze starts later
    this.scene.fog.near = 13 + away;
    this.scene.fog.far = 34 + away;
    this.crowd.update(time, dt, camera);
    this.hall.update(time, dt, this.crowd.uniforms.hype.value);
    this.octagon.update(time, dt, camera);
  }
}
