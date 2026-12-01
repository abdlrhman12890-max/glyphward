import { moveEntity } from '../engine/physics.js';

class Enemy {
  constructor(spec) { this.spec = spec; this.dead = false; this.flash = 0; this.hp = spec.hp ?? 2; this.contact = 1; }
  hurt(dmg, fromX, env) {
    this.hp -= dmg; this.flash = 0.15;
    this.kbDir = Math.sign(this.x + this.w / 2 - fromX) || 1; this.kbT = 0.15;
    env.particles.burst(this.x + this.w / 2, this.y + this.h / 2, 6, { color: '#d9c6ff', speed: 150, life: 0.4 });
    if (this.hp <= 0) {
      this.dead = true;
      env.particles.burst(this.x + this.w / 2, this.y + this.h / 2, 14, { color: '#9e7bff', speed: 200, kind: 'glyph', life: 0.9, gravity: 40 });
    }
  }
}

// Walks a ledge back and forth. Turns at walls and drop-offs.
export class Crawler extends Enemy {
  constructor(spec) {
    super({ hp: 2, ...spec });
    this.type = 'crawler'; this.w = 28; this.h = 20;
    this.x = spec.x - this.w / 2; this.y = spec.y - this.h;
    this.dir = -1; this.vx = 0; this.vy = 0; this.kbT = 0; this.kbDir = 0; this.t = Math.random() * 6;
    this.minX = spec.minX; this.maxX = spec.maxX;
    this.state = 'patrol'; this.stateT = 0; this.cool = 0; this.travel = 0;
  }
  update(dt, env) {
    this.t += dt; this.flash = Math.max(0, this.flash - dt); this.stateT -= dt; this.cool -= dt;
    const p = env.player;
    const aheadX = this.dir > 0 ? this.x + this.w + 3 : this.x - 3;
    const edge = !env.map.groundAt(aheadX, this.y + this.h + 6);
    const atEnd = (this.dir > 0 && this.x + this.w >= this.maxX) || (this.dir < 0 && this.x <= this.minX);
    if (this.kbT > 0) { this.kbT -= dt; this.vx = this.kbDir * 200; this.state = 'patrol'; this.cool = 1; }
    else if (this.state === 'patrol') {
      if (this.hitWall || edge || atEnd) this.dir *= -1;
      this.vx = this.dir * 55;
      if (p && !p.dead && this.onGround && this.cool <= 0) {          // short crouch, then a small lunge, then a rest
        const dx = p.cx - (this.x + this.w / 2), dy = (p.y + p.h) - (this.y + this.h);
        if (Math.abs(dx) < 160 && Math.abs(dy) < 44) {
          if (Math.abs(dx) > 8 && Math.sign(dx) !== this.dir) this.dir = Math.sign(dx);
          this.state = 'wind'; this.stateT = 0.3;
        }
      }
    } else if (this.state === 'wind') { this.vx = 0; if (this.stateT <= 0) { this.state = 'lunge'; this.stateT = 0.25; } }
    else if (this.state === 'lunge') {
      const blocked = this.hitWall || edge || atEnd; this.vx = blocked ? 0 : this.dir * 150;
      if (this.stateT <= 0 || blocked) { this.state = 'rest'; this.stateT = 0.6; this.vx = 0; }
    } else if (this.state === 'rest') { this.vx = 0; if (this.stateT <= 0) { this.state = 'patrol'; this.cool = 1.6; } }
    this.vy = Math.min(this.vy + 1800 * dt, 800);
    const x0 = this.x; moveEntity(this, env.map, dt); this.travel += Math.abs(this.x - x0);
  }
}

// Hovers around an anchor point on a gentle Lissajous path. When the knight comes close it
// WINDS UP in place (glow telegraph), then DARTS straight at him with speed lines, then drifts
// back to its patrol while it recovers.
export class Floater extends Enemy {
  constructor(spec) {
    super({ hp: 2, ...spec });
    this.type = 'floater'; this.w = 26; this.h = 26;
    this.ax = spec.x; this.ay = spec.y; this.x = spec.x - 13; this.y = spec.y - 13;
    this.t = Math.random() * 6; this.kbT = 0; this.kbDir = 0; this.ox = 0;
    this.state = 'patrol'; this.stateT = 0; this.cool = 0; this.dir = 1;
    this.atkx = 0; this.atky = 0; this.dtx = 0; this.dty = 0;
  }
  update(dt, env) {
    this.flash = Math.max(0, this.flash - dt); this.stateT -= dt; this.cool -= dt;
    const p = env && env.player;
    if (this.kbT > 0) { this.kbT -= dt; this.ox += this.kbDir * 160 * dt; this.state = 'patrol'; this.cool = Math.max(this.cool, 0.8); }
    this.ox *= 1 - Math.min(1, dt * 1.5);
    if (this.state === 'patrol') {
      this.t += dt;
      this.atkx *= 1 - Math.min(1, dt * 3); this.atky *= 1 - Math.min(1, dt * 3);   // drift home after a knockback
      if (p && !p.dead && this.cool <= 0) {
        const dx = p.cx - (this.x + this.w / 2), dy = (p.y + p.h / 2) - (this.y + this.h / 2);
        if (Math.abs(dx) < 170 && Math.abs(dy) < 90) {
          this.dir = dx >= 0 ? 1 : -1;
          this.state = 'wind'; this.stateT = 0.4;
        }
      }
    } else if (this.state === 'wind') {
      if (this.stateT <= 0) {
        const dx = p && !p.dead ? p.cx - (this.x + this.w / 2) : this.dir, dy = p && !p.dead ? (p.y + p.h / 2) - (this.y + this.h / 2) : 0;
        const L = Math.hypot(dx, dy) || 1;
        this.dtx = dx / L; this.dty = dy / L;                       // locked line at the knight
        this.state = 'dart'; this.stateT = 0.42;
      }
    } else if (this.state === 'dart') {
      this.atkx += this.dtx * 300 * dt; this.atky += this.dty * 300 * dt;
      if (env && env.particles) {                             // speed trail so the dart reads on a small screen
        this.dustT = (this.dustT || 0) - dt;
        if (this.dustT <= 0) { this.dustT = 0.04; env.particles.burst(this.x + this.w / 2 - this.dtx * 12, this.y + this.h / 2 - this.dty * 12, 2, { color: '#c05aff', speed: 40, life: 0.3 }); }
      }
      const D = Math.hypot(this.atkx, this.atky);
      if (this.stateT <= 0 || D > 130) { this.state = 'rest'; this.stateT = 1.0; }
    } else if (this.state === 'rest') {
      this.atkx *= 1 - Math.min(1, dt * 2.2); this.atky *= 1 - Math.min(1, dt * 2.2);
      if (this.stateT <= 0) { this.state = 'patrol'; this.cool = 2.4; this.atkx = 0; this.atky = 0; }
    }
    this.x = this.ax + Math.sin(this.t * 0.9) * 62 + this.ox + this.atkx - this.w / 2;
    this.y = this.ay + Math.sin(this.t * 1.7) * 18 + this.atky - this.h / 2;
  }
}

// Clockwork guard: small, humanoid, arms and legs. Patrols its platform, stops and raises an arm when the
// player is close on the same floor (a clear half-second telegraph), lunges a short fixed distance, then
// stands winded for a while. The blade knocks it back; knockback ignores ledges, so a guard can be shoved
// off a shaft or into the chasm. It never leaves its patrol range on its own and never chases through gaps.
export class Robot extends Enemy {
  constructor(spec) {
    super({ hp: 3, ...spec });
    this.type = 'robot'; this.w = 24; this.h = 40;
    this.x = spec.x - this.w / 2; this.y = spec.y - this.h;
    this.dir = -1; this.vx = 0; this.vy = 0; this.kbT = 0; this.kbDir = 0; this.t = Math.random() * 6;
    this.minX = spec.minX; this.maxX = spec.maxX;
    this.state = 'patrol'; this.stateT = 0; this.walk = 0; this.contact = 1;
  }
  hurt(dmg, fromX, env) {
    super.hurt(dmg, fromX, env);
    if (this.dead) { this.state = 'dying'; this.dyingT = 0; this.stateT = 0; this.vx = 0; this.kbT = 0; }
    else { this.state = 'stagger'; this.stateT = 0.45; }
  }
  update(dt, env) {
    if (this.state === 'dying') {                                  // gears seize, sparks burst, it topples like a machine
      this.dyingT = (this.dyingT || 0) + dt;
      this.flash = Math.max(0, this.flash - dt);
      this.vx = 0;
      if (!this.sparkT || this.dyingT < this.sparkT) {
        this.sparkT = this.dyingT < 0.35 ? 0 : 9;                  // one burst at the moment of death
        env.particles.burst(this.x + this.w / 2, this.y + this.h * 0.4, 9, { color: '#e9dcff', speed: 130, life: 0.45, gravity: 300, size: 1.5 });
      }
      if (this.dyingT > 0.6 && !this._landed) { this._landed = true; env.particles.burst(this.x + this.w / 2, this.y + this.h - 2, 6, { color: '#b9a68a', speed: 70, life: 0.4, gravity: 160, size: 1.5 }); }
      this.vy = Math.min(this.vy + 1800 * dt, 900);
      moveEntity(this, env.map, dt);
      return;
    }
    this.t += dt; this.flash = Math.max(0, this.flash - dt); this.stateT -= dt;
    const p = env.player;
    if (this.kbT > 0) { this.kbT -= dt; this.vx = this.kbDir * 230; }
    else if (this.state === 'stagger') { this.vx = 0; if (this.stateT <= 0) { this.state = 'patrol'; } }
    else {
      const aheadX = this.dir > 0 ? this.x + this.w + 3 : this.x - 3;
      const edge = !env.map.groundAt(aheadX, this.y + this.h + 6);
      const turn = () => { this.dir *= -1; };
      if (this.state === 'patrol') {
        if (this.hitWall || edge || (this.dir > 0 && this.x + this.w >= this.maxX) || (this.dir < 0 && this.x <= this.minX)) turn();
        this.vx = this.dir * 42;
        if (p && !p.dead && this.onGround) {
          const dx = p.cx - (this.x + this.w / 2), dy = (p.y + p.h) - (this.y + this.h);
          if (Math.abs(dx) < 220 && Math.abs(dy) < 56) {
            if (Math.abs(dx) > 8 && Math.sign(dx) !== this.dir) this.dir = Math.sign(dx);   // sees the knight: face him even from behind
            this.state = 'wind'; this.stateT = 0.52;                                    // long enough to read the raised blade
          }
        }
      } else if (this.state === 'wind') {           // telegraph: stand still, arm raised
        this.vx = 0;
        if (this.stateT <= 0) { this.state = 'lunge'; this.stateT = 0.30; }
      } else if (this.state === 'lunge') {          // short fixed dash that stops at walls, edges and its patrol range
        const blocked = this.hitWall || edge || (this.dir > 0 && this.x + this.w >= this.maxX) || (this.dir < 0 && this.x <= this.minX);
        this.vx = blocked ? 0 : this.dir * 170;
        if (this.stateT <= 0 || blocked) { this.state = 'tired'; this.stateT = 0.8; this.vx = 0; }
      } else if (this.state === 'tired') {          // vulnerable and slow to recover
        this.vx = 0; if (this.stateT <= 0) this.state = 'patrol';
      }
    }
    this.vy = Math.min(this.vy + 1800 * dt, 900);
    const x0 = this.x;
    moveEntity(this, env.map, dt);
    this.travel = (this.travel || 0) + Math.abs(this.x - x0);          // distance actually moved: the walk cycle is driven by it, so feet never slide
    this.walk = this.travel * 0.0654;                                    // legacy phase (radians) for the vector fallback
    if (this.onGround && (this.state === 'lunge' || this.kbT > 0) && Math.abs(this.x - x0) > 0.5) {   // dust kicked up by a skid
      this.dustT = (this.dustT || 0) - dt;
      if (this.dustT <= 0) { this.dustT = 0.05; env.particles.burst(this.x + this.w / 2 - Math.sign(this.x - x0) * 10, this.y + this.h - 2, 2, { color: '#b9a68a', speed: 60, life: 0.35, gravity: 120 }); }
    }
    if (this.y > env.map.heightPx + 60) this.dead = true;          // shoved into the abyss
  }
}

// Zone 2: Ember Crawler. Patrols; when the knight is near on the same floor it CURLS (0.6 s warning, glowing seams), then
// ROLLS a short fixed distance as an armored ball (blade bounces off), then lies OPEN and vulnerable for a moment.
export class EmberCrawler extends Enemy {
  constructor(spec) {
    super({ hp: 3, ...spec });
    this.type = 'ember'; this.w = 34; this.h = 24;
    this.x = spec.x - this.w / 2; this.y = spec.y - this.h;
    this.dir = -1; this.vx = 0; this.vy = 0; this.kbT = 0; this.kbDir = 0; this.t = Math.random() * 6;
    this.minX = spec.minX; this.maxX = spec.maxX; this.state = 'patrol'; this.stateT = 0; this.travel = 0;
  }
  get armored() { return this.state === 'curl' || this.state === 'roll'; }
  hurt(dmg, fromX, env) {
    if (this.armored) { env.particles.burst(this.x + this.w / 2, this.y + this.h / 2, 6, { color: '#ffd98a', speed: 200, life: 0.25, size: 2 }); env.audio && env.audio.sfx('clink'); return; }
    super.hurt(dmg, fromX, env);
    if (!this.dead) { this.state = 'patrol'; this.stateT = 0; }
  }
  update(dt, env) {
    this.t += dt; this.flash = Math.max(0, this.flash - dt); this.stateT -= dt;
    const p = env.player;
    const aheadX = this.dir > 0 ? this.x + this.w + 3 : this.x - 3;
    const edge = !env.map.groundAt(aheadX, this.y + this.h + 6);
    const atEnd = (this.dir > 0 && this.x + this.w >= this.maxX) || (this.dir < 0 && this.x <= this.minX);
    if (this.kbT > 0) { this.kbT -= dt; this.vx = this.kbDir * 200; }
    else if (this.state === 'patrol') {
      if (this.hitWall || edge || atEnd) this.dir *= -1;
      this.vx = this.dir * 50;
      if (p && !p.dead && this.onGround) {
        const dx = p.cx - (this.x + this.w / 2), dy = (p.y + p.h) - (this.y + this.h);
        if (Math.abs(dx) < 170 && Math.abs(dy) < 40) { this.dir = Math.sign(dx) || this.dir; this.state = 'curl'; this.stateT = 0.45; }
      }
    } else if (this.state === 'curl') { this.vx = 0; if (this.stateT <= 0) { this.state = 'roll'; this.stateT = 0.8; } }
    else if (this.state === 'roll') {
      const blocked = this.hitWall || edge || atEnd;
      this.vx = blocked ? 0 : this.dir * 190;
      if (this.stateT <= 0 || blocked) { this.state = 'open'; this.stateT = 1.3; this.vx = 0; }
    } else if (this.state === 'open') { this.vx = 0; if (this.stateT <= 0) this.state = 'patrol'; }
    this.vy = Math.min(this.vy + 1800 * dt, 800);
    const x0 = this.x; moveEntity(this, env.map, dt); this.travel += Math.abs(this.x - x0);
  }
}

// Zone 2: Slag Bat. Hovers on an anchor; when the knight is below and near it glows red (0.7 s warning), dives in a
// straight line at where the knight WAS, then climbs slowly back to its anchor. Always hittable; the dive is the danger.
export class SlagBat extends Enemy {
  constructor(spec) {
    super({ hp: 2, ...spec });
    this.type = 'bat'; this.w = 28; this.h = 22;
    this.ax = spec.x; this.ay = spec.y; this.x = spec.x - this.w / 2; this.y = spec.y - this.h / 2;
    this.t = Math.random() * 6; this.kbT = 0; this.kbDir = 0; this.ox = 0; this.oy = 0; this.state = 'hover'; this.stateT = 0; this.vx = 0; this.vy = 0; this.tx = 0; this.ty = 0;
  }
  update(dt, env) {
    this.t += dt; this.flash = Math.max(0, this.flash - dt); this.stateT -= dt;
    const p = env.player, cx = this.x + this.w / 2, cy = this.y + this.h / 2;
    if (this.kbT > 0) { this.kbT -= dt; this.x += this.kbDir * 170 * dt; if (this.state === 'dive') { this.state = 'return'; } return; }
    if (this.state === 'hover') {
      this.x = this.ax + Math.sin(this.t * 1.1) * 44 - this.w / 2; this.y = this.ay + Math.sin(this.t * 2.1) * 12 - this.h / 2;
      if (p && !p.dead && this.stateT <= 0) {
        const dx = p.cx - cx, dy = p.cy - cy;
        if (Math.abs(dx) < 240 && dy > 40 && dy < 300) { this.state = 'tele'; this.stateT = 0.5; }
      }
    } else if (this.state === 'tele') {
      if (this.stateT <= 0) {
        this.state = 'dive'; this.stateT = 0.6;
        const dx = p.cx - cx, dy = p.cy - cy, L = Math.hypot(dx, dy) || 1; this.vx = dx / L * 400; this.vy = dy / L * 400;
      }
    } else if (this.state === 'dive') {
      const nx = this.x + this.vx * dt, ny = this.y + this.vy * dt;
      const solid = env.map.isSolidTile(env.map.get(Math.floor((nx + this.w / 2) / 32), Math.floor((ny + this.h) / 32)));
      if (!solid) { this.x = nx; this.y = ny; }
      if (solid || this.stateT <= 0) { this.state = 'return'; this.stateT = 3; }
    } else if (this.state === 'return') {
      const dx = this.ax - cx, dy = this.ay - cy, L = Math.hypot(dx, dy);
      if (L < 8) { this.state = 'hover'; this.stateT = 1.0; }
      else { this.x += dx / L * 140 * dt; this.y += dy / L * 140 * dt; }
    }
  }
}
