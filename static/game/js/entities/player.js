import { fx } from '../engine/fx.js';
import { moveEntity, approach } from '../engine/physics.js';
import { clampHealth, swordDamage, swordHitbox } from '../combat/rules.js';

export class Player {
  constructor(cfg) {
    this.cfg = cfg;
    this.w = 20; this.h = 36;
    this.maxHp = cfg.max_hp;
        this.swordDamageBonus = 0;
    this.swingId = 0;
    this.respawn(0, 0, true);
  }
  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }
  get dead() { return this.state === 'dead'; }

  respawn(x, yBottom, silent = false) {
    this.x = x - this.w / 2; this.y = yBottom - this.h;
    this.vx = 0; this.vy = 0; this.facing = 1; this.onGround = false; this.airT = 0; this.animGround = true; this.hitWall = 0;
    this.hp = this.maxHp; this.state = 'alive';
    this.invuln = silent ? 0 : 1.6; this.hurtT = 0; this.landT = 0; this.interactT = 0;
    this.spawnT = silent ? 0 : 0.8; this.deadT = 0; this.animT = 0;
    this.coyote = 0; this.jumpBuf = 0; this.cutDone = true;
    this.swing = null; this.cooldown = 0;
    this.swordDamageBonus = 0;
    this.safe = { x, y: yBottom }; this.safeT = 0;
    this.stepT = 0; this.hitAnimT = 0; this.walkPhase = 0;
  }

  heal(n) { const before = this.hp; this.hp = clampHealth(this.hp + n, this.maxHp); return this.hp - before; }

  takeDamage(amount, fromX, env) {
    if (this.dead || this.invuln > 0 || this.spawnT > 0) return false;
    this.hp = clampHealth(this.hp - amount, this.maxHp);
    this.invuln = this.cfg.iframes; this.hurtT = 0.28; this.hitAnimT = 0.46;
    const dir = Math.sign(this.cx - fromX) || -this.facing;
    this.vx = dir * this.cfg.knockback; this.vy = -260; this.swing = null;
    env.audio.sfx('hurt'); env.camera.shake(7, 0.25); fx.hitStop(0.09);
    env.particles.burst(this.cx, this.cy, 10, { color: '#e8dcc0', speed: 200, life: 0.5 });
    if (this.hp <= 0) this.die(env);
    return true;
  }

  die(env) {
    this.state = 'dead'; this.deadT = 0; this.swing = null; this.vx = 0;
    this.deathY = this.y;                 // the corpse may slump a little, never plummet (pit deaths must stay on screen)
    env.audio.sfx('death');
    env.particles.burst(this.cx, this.cy, 26, { color: '#7fe0d0', speed: 220, kind: 'glyph', life: 1.1, gravity: -40 });
  }

  swordRect() {
    if (!this.swing) return null;
    const s = this.cfg.sword;
    return (this.swing.t >= s.windup && this.swing.t < s.windup + s.active)
      ? swordHitbox(this, this.swing.range, s.height, this.swing.dir) : null;
  }

  update(dt, input, env, canControl = true) {
    const c = this.cfg;
    this.animT += dt;
    if (this.dead) {
      this.deadT += dt; this.vx = 0; this.vy = Math.min(this.vy + c.gravity * dt, 900);
      const restY = (this.deathY ?? this.y) + 90;         // a corpse collapses in place; it never falls out of the world
      if (this.y >= restY && this.vy > 0) this.vy = 0;
      moveEntity(this, env.map, dt);
      if (this.y > restY) { this.y = restY; this.vy = 0; }
      return;
    }
    this.invuln = Math.max(0, this.invuln - dt); this.hurtT = Math.max(0, this.hurtT - dt);
    this.landT = Math.max(0, this.landT - dt); this.interactT = Math.max(0, this.interactT - dt);
    this.spawnT = Math.max(0, this.spawnT - dt); this.cooldown = Math.max(0, this.cooldown - dt);
    this.hitAnimT = Math.max(0, this.hitAnimT - dt);
    if (this.onGround && Math.abs(this.vx) > 30) this.walkPhase += dt * 48 * Math.max(0.55, Math.min(1.1, Math.abs(this.vx) / 250));
    const locked = !canControl || this.hurtT > 0 || this.interactT > 0 || this.spawnT > 0;

    let wantsJump = input.consume('jump');
    this.dropT = Math.max(0, (this.dropT || 0) - dt);
    // Down + jump while standing on a one-way ledge drops through it (multi-floor shafts).
    if (wantsJump && this.onGround && !locked && input.isDown('aimDown') && env.map.get(Math.floor(this.cx / 32), Math.floor((this.y + this.h + 2) / 32)) === 2) {
      this.dropT = 0.28; this.y += 2; this.onGround = false; wantsJump = false;
    }
    const wantsAttack = input.consume('attack');
    const dir = locked ? 0 : input.axis();
    if (dir && !(this.swing && this.swing.t > c.sword.windup)) this.facing = dir;

    if (this.hurtT <= 0) {
      const speed = c.move_speed * (this.swing ? 0.55 : 1);
      const accel = dir === 0 ? (this.onGround ? 3400 : 1400) : (this.onGround ? 2800 : 1900);
      this.vx = approach(this.vx, dir * speed, accel * dt);
    }

    if (wantsJump && !locked) this.jumpBuf = c.jump_buffer;
    this.jumpBuf = Math.max(0, this.jumpBuf - dt);
    this.coyote = this.onGround ? c.coyote_time : Math.max(0, this.coyote - dt);
    if (this.jumpBuf > 0 && this.coyote > 0 && !locked) {
      this.vy = -c.jump_velocity; this.jumpBuf = 0; this.coyote = 0; this.cutDone = false;
      env.audio.sfx('jump'); env.particles.burst(this.cx, this.y + this.h, 5, { color: '#8a97ad', speed: 70, life: 0.3, gravity: 80 });
    }
    if (!this.cutDone && !input.isDown('jump') && this.vy < -280) { this.vy *= 0.45; this.cutDone = true; }
    if (this.vy >= 0) this.cutDone = true;

    this.vy = Math.min(this.vy + c.gravity * dt, 1100);
    const wasGround = this.onGround, preVy = this.vy;
    moveEntity(this, env.map, dt);
    // animation-only grounded flag: tolerate <=0.09 s of 'air' at ledge edges (rounding / one-frame probe misses); a real jump (vy<-120) breaks it at once
    if (this.onGround) this.airT = 0; else this.airT += dt;
    this.animGround = this.onGround || (this.airT < 0.09 && this.vy > -120);
    if (!wasGround && this.onGround && preVy > 380) {
      this.landT = 0.14; env.audio.sfx('land');
      env.particles.burst(this.cx, this.y + this.h, 7, { color: '#8a97ad', speed: 110, life: 0.35, gravity: 120 });
    }

    if (wantsAttack && !locked && !this.swing && this.cooldown <= 0) this.startSwing(env, input);
    if (this.swing) {
      this.swing.t += dt;
      const s = c.sword;
      if (this.swing.t >= s.windup + s.active + s.recovery) { this.swing = null; }
    }

    // Remember the last safe footing for pit recovery.
    this.safeT -= dt;
    if (this.onGround && this.safeT <= 0 && this.hurtT <= 0 &&
        env.map.groundAt(this.x + 2, this.y + this.h + 4) && env.map.groundAt(this.x + this.w - 2, this.y + this.h + 4)) {
      this.safe = { x: this.cx, y: this.y + this.h }; this.safeT = 0.2;
    }
  }

  startSwing(env, input) {
    const s = this.cfg.sword;
    this.swingId++;
    const dir = !this.cfg.sword.four_way ? 'h' : input && input.isDown('aimUp') ? 'up'
      : (input && input.isDown('aimDown') && !this.onGround ? 'down' : 'h');
    this.swing = { t: 0, id: this.swingId, range: s.base_range, dir,
                   damage: swordDamage(s.damage, this.swordDamageBonus), hit: new Set() };
    this.cooldown = s.windup + s.active + s.recovery;
    env.audio.sfx('swing');
  }

  fellIntoPit(env) {
    this.hp = clampHealth(this.hp - 1, this.maxHp);
    env.audio.sfx('hurt'); env.camera.shake(5, 0.2);
    if (this.hp <= 0) { this.die(env); return; }
    this.x = this.safe.x - this.w / 2; this.y = this.safe.y - this.h; this.vx = 0; this.vy = 0;
    this.invuln = this.cfg.iframes; this.hurtT = 0.2; this.hitAnimT = 0.46;
  }
}
