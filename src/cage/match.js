// A best-of-three bout: physics stepping, contacts, rounds, clock and slow motion.
import * as THREE from 'three';
import { Brain } from './brain.js';
import { Fighter } from './fighter.js';

const STEP = 1 / 120, ROUND = 60, TO_WIN = 2;
const START = 1.35;

/** Tiny event hub shared by both fighters. */
class Bus {
  constructor() { this.listeners = {}; }
  on(type, listener) { (this.listeners[type] ??= []).push(listener); }
  emit(type, detail) { this.listeners[type]?.forEach((listener) => listener(detail)); }
}

export class Match {
  constructor({ RAPIER, arena, effects, sound, hud, camera, pigs, level, players }) {
    Object.assign(this, { arena, effects, sound, hud, camera, pigs, players });
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = STEP;
    this.world.numSolverIterations = 8;
    this.world.integrationParameters.contact_natural_frequency = 60; // hard contacts: bodies meet, they do not merge
    this.events = new RAPIER.EventQueue(true);
    arena.addColliders(RAPIER, this.world);
    this.bus = new Bus();
    this.fighters = pigs.map((pig, index) => {
      arena.scene.add(pig.model);
      return new Fighter({ ...pig, RAPIER, world: this.world, index, bus: this.bus });
    });
    this.surroundings = this.fighters.map((_, i) => {
      const { body } = this.fighters[1 - i];
      return { floor: 0, walls: arena.planes, foe: { shell: body.shell, frames: body.frames } };
    });
    this.brains = pigs.map((_, i) => (i < players ? null : new Brain(level))); // without players there is only watching
    this.spare = 0;
    this.round = 0;
    this.listen();
    this.nextRound();
  }

  listen() {
    const { bus, effects, sound, arena, hud } = this;
    bus.on('hit', (hit) => {
      effects.hit(hit);
      sound.hit(Math.min(1, hit.damage / 14), hit.guarded);
      if (!hit.guarded && (hit.heavy || hit.snout || Math.random() < 0.35)) sound.voice(hit.heavy || hit.snout ? 'squeal' : 'grunt', hit.foe.stats, hit.heavy ? 0.6 : 0.4);
      arena.crowd.hype = Math.min(1, arena.crowd.hype + hit.damage * 0.03);
      if (hit.heavy && !hit.guarded) sound.cheer(0.4);
      hud.hit(hit.by.index);
    });
    bus.on('swing', ({ fighter, move }) => { sound.swing(move.heavy); if (move.heavy) sound.voice('grunt', fighter.stats, 0.35); });
    bus.on('tired', ({ fighter }) => hud.tired(fighter.index));
    bus.on('land', ({ fighter, speed }) => { effects.dust(fighter.position, speed * 0.06); sound.floor(Math.min(0.6, speed * 0.1)); });
    bus.on('slam', ({ fighter, speed, point }) => {
      effects.dust(point ?? fighter.position, Math.min(1, speed * 0.12));
      effects.shake = Math.max(effects.shake, Math.min(0.3, speed * 0.04));
      sound.floor(Math.min(1, speed * 0.16));
    });
    bus.on('ko', ({ fighter }) => {
      this.slow = 1.5;
      arena.crowd.hype = 1;
      sound.cheer(1);
      sound.voice('wail', fighter.stats, 0.8);
      this.finish(this.fighters[1 - fighter.index], 'K.O.');
    });
  }

  nextRound() {
    this.round++;
    this.fighters.forEach((fighter, i) => fighter.reset(new THREE.Vector3(i ? START : -START, 0, 0), i ? -Math.PI / 2 : Math.PI / 2));
    Object.assign(this, { phase: 'intro', clock: 0, left: ROUND, slow: 0, winner: null });
    this.camera.open();
    this.effects.clear();
    this.hud.round(this.round, this.fighters);
    this.hud.announce(this.round === TO_WIN * 2 - 1 ? 'Final round' : `Round ${this.round}`);
  }

  /** The winner of the round, from the moment he starts to celebrate. */
  get star() { return this.phase === 'over' && this.clock > 1.8 ? this.winner : null; }

  /** Nobody is in the middle of something worth seeing. */
  get calm() { return this.phase === 'intro' || (this.phase === 'fight' && this.slow === 0 && this.fighters.every(({ state }) => state !== 'attack' && state !== 'air')); }

  finish(winner, title) {
    if (this.phase !== 'fight') return;
    Object.assign(this, { phase: 'over', clock: 0, winner });
    this.sound.bell(3);
    if (winner) winner.wins++;
    this.hud.announce(title, winner ? `${winner.stats.name} takes the round` : 'Nobody takes the round');
    this.hud.wins(this.fighters);
  }

  /** Advance by real seconds; returns the winner once the whole bout is decided. */
  update(real, controls) {
    const { effects } = this;
    this.slow = Math.max(0, this.slow - real);
    let dt = real * (this.slow > 0 ? 0.28 : 1);
    if (effects.freeze > 0) { effects.freeze -= real; dt *= 0.04; }
    this.clock += real;

    if (this.phase === 'intro' && this.clock > 1.4) {
      this.phase = 'fight';
      this.clock = 0;
      controls.clear();
      this.sound.bell(1);
      this.sound.cheer(0.6);
      this.hud.announce('Fight!', '', 0.7);
    } else if (this.phase === 'fight') {
      this.left = Math.max(0, this.left - dt);
      if (this.left === 0) {
        const [a, b] = this.fighters;
        this.finish(Math.abs(a.health - b.health) < 0.5 ? null : a.health > b.health ? a : b, 'Time');
      }
    } else if (this.phase === 'over') {
      if (this.clock > 2) this.camera.drama = Math.min(1, this.camera.drama + real);
      if (this.clock > 1.8) this.winner?.celebrate();
      if (this.clock > 4.2) {
        const champion = this.fighters.find((f) => f.wins >= TO_WIN);
        if (champion) return champion;
        this.nextRound();
      }
    }

    this.simulate(dt, controls);
    this.hud.update(this.fighters, this.left);
    this.arena.screen.show(this.fighters, this.left, this.phase === 'over' ? 'Round over' : `Round ${this.round}`);
    return null;
  }

  simulate(dt, controls) {
    const [a, b] = this.fighters;
    this.fighters.forEach((fighter, i) => {
      const foe = i ? a : b;
      let intent = {};
      if (this.phase === 'fight') {
        intent = this.brains[i] ? this.brains[i].decide(dt, fighter, foe) : controls.read(i, this.camera.right, this.camera.ahead);
      }
      fighter.update(dt, intent, foe);
    });
    this.spare = Math.min(this.spare + dt, STEP * 8);
    const before = this.spare;
    while (this.spare >= STEP) {
      this.spare -= STEP;
      a.fixed(STEP, b);
      b.fixed(STEP, a);
      this.world.step(this.events);
      a.strike(b);
      b.strike(a);
      this.events.drainCollisionEvents((h1, h2, started) => started && this.touch(h1, h2));
      for (const { body } of this.fighters) body.read();
    }
    this.fighters.forEach((fighter, i) => fighter.render(before - this.spare, this.surroundings[i]));
  }

  /** A pig met the fence or the floor. */
  touch(h1, h2) {
    for (const fighter of this.fighters) {
      const owner = fighter.body.owner.get(h1) ?? fighter.body.owner.get(h2);
      if (!owner) continue;
      const other = fighter.body.owner.has(h1) ? h2 : h1;
      const part = fighter.body.parts[owner.name];
      const wall = this.arena.walls.get(other);
      const point = new THREE.Vector3().copy(part.body.translation());
      if (wall !== undefined) {
        const speed = part.before.dot(this.arena.panels[wall].normal);
        if (speed < 1.2) return;
        this.arena.rattle(wall, Math.min(1, speed * 0.14), point);
        this.sound.fence(Math.min(1, speed * 0.16));
        fighter.bump(speed, point);
      } else if (other === this.arena.floorHandle) {
        if (-part.before.y > 2.4) fighter.bump(-part.before.y, point);
      }
    }
  }

  dispose() {
    this.effects.clear();
    for (const { model, cape } of this.fighters) {
      this.arena.scene.remove(model);
      cape?.dispose();
    }
    this.events.free();
    this.world.free();
  }
}
