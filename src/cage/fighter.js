// One pig: turns intentions into motion, attacks and reactions on top of the ragdoll.
import * as THREE from 'three';
import { Cape } from '../pig/cape/cape.js';
import { WOBBLE } from '../pig/shell.js';
import { Skeleton } from '../pig/skeleton.js';
import { AIRBORNE, BLOCK, CHEER, GUARD, MOVES, blend, sample, sided } from './moves.js';
import { Ragdoll } from './ragdoll.js';

const { Vector3, MathUtils: { clamp, damp } } = THREE;
const WALK = 2.5, RETREAT = 2.0, GUARDED = 1.0, JUMP = 4.4;
const BUFFER = 0.24; // seconds a button press stays wanted
const ACTIONS = ['jump', 'bash', 'kick', 'punch'];
const REACH = 1.45; // how far a fist will home in on its target
const TOUCH = 0.012; // contacts are known before they happen; this close counts as a hit
const tmp = new Vector3();

export class Fighter {
  constructor({ RAPIER, world, index, model, clips, shell, pattern, stats, bus }) {
    Object.assign(this, { index, model, stats, bus, world });
    this.skeleton = new Skeleton(model);
    this.body = new Ragdoll(RAPIER, world, index, shell, stats.weight);
    this.body.read();
    this.cape = pattern && new Cape(model, pattern, shell, this.body.frames);
    this.mixer = new THREE.AnimationMixer(model);
    this.actions = {};
    for (const clip of clips) {
      const own = clip.clone();
      own.tracks = own.tracks.filter((track) => track.name !== 'Root.position' && !track.name.startsWith('Cape'));
      this.actions[own.name] = this.mixer.clipAction(own);
    }
    const speeds = model.getObjectByName('King_Rig')?.userData.speeds;
    this.stride = speeds?.Walk ?? 1.24;
    this.wins = 0;
    this.jiggle = { angle: 0, speed: 0 };
    this.reset(new Vector3(), 0);
  }

  reset(position, heading) {
    Object.assign(this, {
      health: 100, ghost: 100, stamina: 100, poise: 100, state: 'stand', clock: 0, heading, side: 'L',
      move: null, moveTime: 0, landed: false, combo: null, comboTime: 0, wish: null, wishTime: 0, blocking: false, wanted: new Vector3(), stun: 0, floored: 0,
    });
    this.body.place(position, heading);
    this.cape?.reset();
    this.pose = sided(GUARD, 'L');
    this.play('Idle');
  }

  play(name, rate = 1) {
    const next = this.actions[name];
    if (this.clip !== name) {
      next.reset().play();
      if (this.clip) next.crossFadeFrom(this.actions[this.clip], 0.16);
      this.clip = name;
    }
    next.timeScale = rate;
  }

  get position() { return this.body.hips; }
  get upright() { return this.state === 'stand' || this.state === 'attack' || this.state === 'air'; }
  get out() { return this.state === 'ko'; }

  // ---------------------------------------------------------------- per frame
  /** Decide what to do this frame. intent: {x, z, block, punch, kick, bash, jump} in world axes. */
  update(dt, intent, foe) {
    this.clock += dt;
    this.stun = Math.max(0, this.stun - dt);
    this.comboTime = Math.max(0, this.comboTime - dt);
    this.wishTime -= dt;
    this.poise = Math.min(100, this.poise + 20 * dt);
    this.stamina = Math.min(100, this.stamina + (this.blocking ? 6 : this.state === 'attack' ? 0 : 24) * dt);
    this.ghost = this.ghost > this.health ? Math.max(this.health, this.ghost - 38 * dt) : this.health;

    this.recover(dt);
    this.face(dt, foe);
    this.act(intent, foe);
    this.walk(intent);
    this.strikePose(dt);

    this.skeleton.restore();
    this.mixer.update(dt);
    this.skeleton.capture();
    this.skeleton.solve(this.state === 'down' || this.state === 'ko' ? null : this.pose);
  }

  recover(dt) {
    const { body } = this;
    if (this.state === 'down') {
      const still = body.velocity.length() < 0.9;
      this.floored += dt;
      if (this.floored > 0.7 && (still || this.floored > 2.2)) { this.state = 'rise'; this.clock = 0; body.grounded = true; }
    } else if (this.state === 'rise') {
      const k = clamp(this.clock / 0.75, 0, 1);
      body.balance = k * k;
      body.tone = 0.15 + 0.85 * k;
      if (k > 0.35) body.setGrip(false);
      if (k >= 1) { this.state = 'stand'; this.poise = 100; body.grounded = true; }
    } else if (this.state !== 'ko') {
      body.tone = Math.min(1, body.tone + dt * 2.6);
      body.balance = Math.min(1, body.balance + dt * 2.6);
    }
  }

  face(dt, foe) {
    if (!foe || this.state === 'down' || this.state === 'ko') {
      // Lying down, the heading follows the hips so he gets up where he fell.
      const forward = tmp.set(0, 0, 1).applyQuaternion(this.body.parts.Hips.rotation);
      if (Math.hypot(forward.x, forward.z) > 0.3) this.heading = Math.atan2(forward.x, forward.z);
      return;
    }
    const to = tmp.copy(foe.position).sub(this.position);
    const want = Math.atan2(to.x, to.z);
    const gap = Math.atan2(Math.sin(want - this.heading), Math.cos(want - this.heading));
    const rate = this.state === 'attack' ? 3 : 8;
    this.heading += gap * (1 - Math.exp(-rate * dt));
  }

  act(intent, foe) {
    this.blocking = this.state === 'stand' && Boolean(intent.block) && this.stamina > 4 && this.stun === 0;
    const pressed = ACTIONS.find((action) => intent[action]);
    if (pressed) Object.assign(this, { wish: pressed, wishTime: BUFFER });
    if (this.stun > 0 || this.wishTime <= 0) return;
    const { wish } = this;
    if (this.state === 'air') {
      if (wish === 'bash') this.begin('splash', foe);
      return;
    }
    if (this.state !== 'stand' || this.blocking) return;
    this.wishTime = 0;
    if (wish === 'jump') {
      if (this.stamina < 10) return;
      this.stamina -= 8;
      this.state = 'air';
      this.clock = 0;
      this.body.grounded = false;
      this.body.push(new Vector3(0, JUMP, 0));
      this.bus.emit('jump', { fighter: this });
    } else if (wish === 'punch') this.begin(this.comboTime > 0 && this.combo ? this.combo : 'jab');
    else this.begin(wish);
  }

  begin(name, foe) {
    const move = MOVES[name];
    this.wishTime = 0;
    if (this.stamina < move.cost) {
      this.bus.emit('tired', { fighter: this });
      return;
    }
    this.stamina -= move.cost;
    this.side = this.side === 'L' ? 'R' : 'L';
    Object.assign(this, { state: 'attack', move, moveName: name, moveTime: 0, landed: false });
    if (move.airborne) this.dive(foe);
    this.bus.emit('swing', { fighter: this, move });
  }

  /** Throw himself so that he comes down on the foe. */
  dive(foe) {
    const drop = Math.max(0.1, this.position.y - foe.position.y - 0.35);
    const rise = 1.2, airtime = (rise + Math.sqrt(rise * rise + 2 * 9.81 * drop)) / 9.81;
    const reach = Math.hypot(foe.position.x - this.position.x, foe.position.z - this.position.z);
    const speed = clamp(reach / airtime, 2, this.move.lunge * this.stats.speed);
    this.body.push(this.forward().multiplyScalar(speed).setY(rise).sub(this.body.velocity));
  }

  forward() { return new Vector3(Math.sin(this.heading), 0, Math.cos(this.heading)); }

  walk(intent) {
    this.wanted.set(0, 0, 0);
    if (this.state === 'stand' && this.stun === 0) {
      this.wanted.set(intent.x ?? 0, 0, intent.z ?? 0).clampLength(0, 1);
      const ahead = this.wanted.dot(this.forward());
      const pace = this.blocking ? GUARDED : THREE.MathUtils.lerp(RETREAT, WALK, (ahead + 1) / 2);
      this.wanted.multiplyScalar(pace * this.stats.speed);
      const speed = this.wanted.length();
      // Legs step towards the direction of travel while the chest stays square to the foe.
      const local = Math.atan2(this.wanted.x, this.wanted.z) - this.heading;
      const backwards = Math.cos(local) < -0.2;
      const yaw = speed > 0.2 ? Math.atan2(Math.sin(local + (backwards ? Math.PI : 0)), Math.cos(local + (backwards ? Math.PI : 0))) : 0;
      this.stepYaw = damp(this.stepYaw ?? 0, clamp(yaw, -0.9, 0.9) * 57.3, 12, 1 / 60);
      if (speed > 0.2) this.play('Walk', clamp(speed / this.stride, 0.6, 2.2) * (backwards ? -1 : 1));
      else this.play('Idle', 1.6);
    } else if (this.state === 'attack' && !this.move.airborne) {
      const [from, to] = this.move.hit;
      const k = this.moveTime > from * 0.5 && this.moveTime < to ? 1 : 0;
      if (!this.landed) this.wanted.copy(this.forward()).multiplyScalar(this.move.lunge * this.stats.speed * k);
      this.play('Idle', 1);
      this.stepYaw = damp(this.stepYaw ?? 0, 0, 12, 1 / 60);
    } else this.play('Idle', 1);
  }

  strikePose(dt) {
    let goal;
    if (this.state === 'attack') {
      this.moveTime += dt * (0.85 + 0.15 * this.stats.speed);
      this.pose = sided(sample(this.move, this.moveTime), this.side);
      if (this.move.airborne) {
        if (this.body.grounded || this.moveTime > this.move.time) this.fall(0.9);
      } else if (this.moveTime >= this.move.time) {
        this.state = 'stand';
        this.combo = this.landed ? this.move.next : null;
        this.comboTime = 0.55;
      }
      return;
    }
    if (this.state === 'air') goal = sided(AIRBORNE, this.side);
    else if (this.state === 'win') goal = sided(CHEER, 'L');
    else goal = sided(this.blocking ? BLOCK : GUARD, 'L');
    goal.Hips = [goal.Hips?.[0] ?? 0, this.stepYaw ?? 0, 0];
    goal.Spine = [goal.Spine?.[0] ?? 0, -(this.stepYaw ?? 0), 0];
    this.pose = blend(this.pose, goal, 1 - Math.exp(-(this.blocking ? 24 : 14) * dt));
  }

  // ---------------------------------------------------------------- per physics step
  fixed(dt, foe) {
    const { body } = this;
    body.read();
    const floor = this.skeleton.hipsHeight + (this.state === 'attack' || this.blocking ? -0.03 : 0);
    if (!body.grounded && body.velocity.y <= 0 && body.hips.y <= floor + 0.03 && this.upright) this.touchDown();
    if (this.state !== 'down' && this.state !== 'ko') body.support(dt, this.state === 'rise' ? Math.max(0.3, floor * body.balance) : floor, this.wanted);

    const rush = {};
    if (this.striking) {
      for (const name of this.limbs) rush[name] = 2.2;
      const upper = this.limbs[0].replace('Lower', 'Upper');
      if (upper !== this.limbs[0]) rush[upper] = 1.8;
    }
    body.drive(dt, this.skeleton.delta, this.heading, rush);
    if (this.striking && this.move.speed) this.throwLimb(dt, foe);
    this.wobble(dt);
  }

  get striking() {
    return this.state === 'attack' && this.moveTime >= this.move.hit[0] && this.moveTime <= this.move.hit[1];
  }

  /** The body parts that do the hitting, the one that is aimed first. */
  get limbs() { return this.move.parts.map((name) => (/Arm|Leg|Foot/.test(name) ? name + this.side : name)); }

  /** Fling the fist or foot at the foe; it is a real body, so what it meets decides the hit. */
  throwLimb(dt, foe) {
    const from = this.body.locate(this.limbs.at(-1), this.move.role);
    const target = foe.body.locate(this.move.aim === 'head' ? 'Head' : 'Chest', this.move.aim === 'belly' ? 'belly' : undefined);
    const aim = target.sub(from);
    if (aim.length() > REACH || this.landed) aim.copy(this.forward());
    aim.normalize();
    if (this.move.rise) aim.y += this.move.rise;
    aim.normalize().multiplyScalar(this.move.speed * this.stats.speed * (this.landed ? 0.2 : 1));
    for (const name of this.limbs) {
      const { body, before } = this.body.parts[name];
      before.copy(body.linvel()).lerp(aim, 1 - Math.exp(-34 * this.body.tone * dt));
      body.setLinvel(before, true);
    }
  }

  touchDown() {
    this.body.grounded = true;
    if (this.state === 'air') {
      this.state = 'stand';
      this.bus.emit('land', { fighter: this, speed: -this.body.velocity.y });
    }
  }

  /** After the solver ran: did the active limb touch the foe? */
  strike(foe) {
    if (!this.striking || this.landed || foe.out) return;
    const mine = this.limbs.flatMap((name) => this.body.parts[name].colliders);
    for (const collider of mine) {
      for (const part of Object.values(foe.body.parts)) {
        for (const other of part.colliders) {
          let point = null;
          this.world.contactPair(collider, other, (manifold) => {
            if (manifold.numSolverContacts() && manifold.contactDist(0) < TOUCH) point ??= new Vector3().copy(manifold.solverContactPoint(0));
          });
          if (point) return this.connect(foe, part, other.role, point);
        }
      }
    }
  }

  connect(foe, part, role, point) {
    this.landed = true;
    const { move } = this;
    const speed = this.body.parts[this.limbs[0]].before.distanceTo(part.before);
    const force = clamp(speed / (move.speed || move.lunge), 0.45, 1.5) * this.stats.power;
    const direction = tmp.copy(foe.position).sub(this.position).setY(0).normalize().clone();
    const guarded = foe.blocking && direction.dot(foe.forward()) < -0.3;
    const head = part.name === 'Head';
    const damage = move.damage * force * (head ? 1.25 : /Arm|Leg/.test(part.name) ? 0.75 : 1) * (guarded ? 0.2 : 1);

    part.body.applyImpulseAtPoint(direction.clone().multiplyScalar(move.damage * force * (guarded ? 0.6 : 2.4)), point, true);
    foe.take({ damage, direction, move, force, guarded, part: part.name });
    if (move.recoil) this.body.push(direction.clone().multiplyScalar(-move.recoil));
    this.bus.emit('hit', { by: this, foe, damage, point, guarded, heavy: Boolean(move.heavy), head, snout: role === 'snout', name: this.moveName });
  }

  take({ damage, direction, move, force, guarded }) {
    const heft = 1 / this.stats.weight;
    this.health = Math.max(0, this.health - damage);
    const shove = direction.clone().multiplyScalar(move.knock * force * heft * (guarded ? 0.45 : 1));
    if (!guarded) shove.y = move.lift * force * heft * 0.6;
    if (guarded) {
      this.stamina = Math.max(0, this.stamina - 8 - move.damage);
      this.body.tone = Math.min(this.body.tone, 0.6);
      if (this.stamina === 0) this.poise = 0; // guard broken
    } else {
      this.poise -= move.poise * force * heft;
      this.stun = move.heavy ? 0.36 : 0.2;
      this.body.tone = Math.min(this.body.tone, move.heavy ? 0.12 : 0.28);
      this.body.balance = Math.min(this.body.balance, move.heavy ? 0.5 : 0.75);
      if (this.state === 'attack' && !this.move.airborne) this.state = 'stand';
    }
    this.body.push(shove);
    if (this.health <= 0) this.knockOut(direction);
    else if (this.poise <= 0) {
      this.body.push(new Vector3(0, 1.4 * heft, 0));
      this.fall();
    }
  }

  /** Damage from being thrown into things. */
  bump(speed, point) {
    if (this.state !== 'down' && this.state !== 'ko') return;
    const damage = clamp((speed - 3) * 1.3, 0, 9);
    if (damage <= 0.5 || (this.lastBump ?? -1) > performance.now() - 350) return;
    this.lastBump = performance.now();
    if (!this.out) {
      this.health = Math.max(1, this.health - damage);
    }
    this.bus.emit('slam', { fighter: this, speed, point });
  }

  fall(least = 0) {
    if (this.state === 'ko') return;
    Object.assign(this, { state: 'down', floored: -least * 0.4, move: null, blocking: false, poise: 100 });
    Object.assign(this.body, { tone: 0.09, balance: 0, grounded: false });
    this.body.setGrip(true);
    this.bus.emit('down', { fighter: this });
  }

  knockOut(direction) {
    this.fall();
    this.state = 'ko';
    this.body.tone = 0.05;
    this.body.push(direction.clone().multiplyScalar(2.4).add(new Vector3(0, 3.4, 0)));
    this.bus.emit('ko', { fighter: this });
  }

  celebrate() {
    if (this.upright) this.state = 'win';
  }

  /** The royal paunch: a spring driven by whatever the chest just went through. */
  wobble(dt) {
    const now = this.body.parts.Chest.before;
    this.lastChest ??= now.clone();
    const jolt = (now.y - this.lastChest.y) + 0.6 * tmp.copy(now).sub(this.lastChest).dot(this.forward());
    this.lastChest.copy(now);
    const j = this.jiggle;
    j.speed += (-420 * j.angle - 11 * j.speed) * dt + jolt * 2.2;
    j.angle = clamp(j.angle + j.speed * dt, -WOBBLE, WOBBLE);
  }

  // ---------------------------------------------------------------- drawing
  /** Dress the bodies as the physics left them; dt is how long it ran. */
  render(dt, surroundings) {
    this.skeleton.show(this.body.parts);
    this.skeleton.bones.Belly.rotateX(this.jiggle.angle);
    this.cape?.update(dt, this.body.balance, surroundings);
  }
}
