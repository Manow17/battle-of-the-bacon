// Computer opponent: keeps its distance, reads swings and picks its moments.
import * as THREE from 'three';

export const LEVELS = {
  easy: { label: 'Piglet', think: 0.42, nerve: 0.35, guard: 0.18, chain: 0.35 },
  normal: { label: 'Boar', think: 0.24, nerve: 0.6, guard: 0.45, chain: 0.65 },
  hard: { label: 'Hog wild', think: 0.12, nerve: 0.85, guard: 0.72, chain: 0.92 },
};
const chance = (p) => Math.random() < p;

export class Brain {
  constructor(level) {
    this.level = LEVELS[level];
    this.wait = 0.6;
    this.plan = {};
    this.orbit = 1;
    this.guard = 0;
  }

  decide(dt, me, foe) {
    const intent = { x: 0, z: 0 };
    const to = new THREE.Vector3().copy(foe.position).sub(me.position).setY(0);
    const gap = to.length();
    to.normalize();
    this.wait -= dt;
    this.guard = Math.max(0, this.guard - dt);

    // Someone is swinging at us.
    if (foe.state === 'attack' && foe.moveTime < 0.06 && gap < 1.9 && !this.saw) {
      this.saw = true;
      if (chance(this.level.guard)) this.guard = 0.45;
    }
    if (foe.state !== 'attack') this.saw = false;
    if (this.guard > 0) return { ...intent, block: true };

    if (this.wait <= 0) {
      this.wait = this.level.think * (0.7 + Math.random() * 0.8);
      this.think(gap, me, foe);
    }
    const { advance = 0, strafe = 0 } = this.plan;
    intent.x = to.x * advance + to.z * strafe;
    intent.z = to.z * advance - to.x * strafe;
    if (this.plan.act) { intent[this.plan.act] = true; this.plan.act = null; }
    if (me.comboTime > 0 && me.combo && gap < 1.5 && chance(this.level.chain * dt * 14)) intent.punch = true;
    return intent;
  }

  think(gap, me, foe) {
    const tired = me.stamina < 30, bold = chance(this.level.nerve);
    if (chance(0.25)) this.orbit *= -1;
    const plan = { advance: 0, strafe: 0 };
    if (foe.state === 'down' || foe.state === 'rise') Object.assign(plan, { advance: gap > 1.7 ? 0.7 : -0.5, strafe: this.orbit * 0.4 });
    else if (tired) Object.assign(plan, { advance: gap < 2.6 ? -0.9 : 0, strafe: this.orbit * 0.6 });
    else if (gap > 2.4) Object.assign(plan, { advance: 1, strafe: this.orbit * 0.25, act: bold && gap < 3 && chance(0.22) ? 'jump' : null });
    else if (gap > 1.45) Object.assign(plan, { advance: 0.9, act: bold && chance(0.35) ? (chance(0.55) ? 'bash' : 'kick') : null });
    else Object.assign(plan, { advance: gap < 0.95 ? -0.4 : 0.2, strafe: this.orbit * 0.5, act: bold ? (chance(0.62) ? 'punch' : chance(0.6) ? 'kick' : 'bash') : null });
    if (me.state === 'air' && gap < 2.8) plan.act = 'bash';
    this.plan = plan;
  }
}
