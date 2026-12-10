import { approach } from '../engine/physics.js';
import { clamp } from '../combat/rules.js';

const DEG = Math.PI / 180;

// One class for all five guardians; behaviour is chosen by the server-supplied config (cfg.attacks, escalation, heal,
// multiplier/shift keys). States: dormant -> intro -> idle -> [heal] -> telegraph -> attack -> recover(VULNERABLE)
// -> idle ... -> dying -> dead.  Extra powers used by the player abilities: freeze(), openWindow(), halve().
const COL_KINDS = ['cascade', 'pillars', 'dual', 'pairs'];
const mod = (n, m) => ((n % m) + m) % m;

export class CipherBoss {
  constructor(cfg, arena, rng) {
    this.cfg = cfg; this.arena = arena; this.rng = rng;
    this.maxHp = cfg.max_hp;
    this.reset();
  }

  reset() {
    const a = this.arena;
    this.hp = this.maxHp; this.state = 'dormant'; this.stateT = 0; this.t = 0;
    this.x = a.x0 + a.width / 2; this.y = -140; this.targetY = this.hoverY;
    this.form = 'hover'; this.phase = 1; this.phase2Pending = false;
    this.attack = null; this.lastAttack = null; this.vulnerable = false; this.visible = true;
    this.orbs = []; this.columns = []; this.geysers = []; this.blasts = []; this.waves = []; this.events = []; this.rays = null;
    this.flash = 0; this.open = 0; this.ring = 0; this.spin = 0.6; this.deathBurstT = 0; this.dir = 1;
    // encounter keys (rolled once in begin(), then fixed for the whole fight) and mechanics state
    this.a = null; this.b = null; this.fightTime = 0; this.damageLevel = 0;
    this.healsLeft = this.cfg.heal ? this.cfg.heal.budget : 0; this.healCd = this.cfg.heal ? this.cfg.heal.cooldown * 0.5 : 0;
    this.frozenT = 0; this.windowT = 0; this.forceVulnerable = false; this.N = Math.floor(this.arena.width / this.cfg.notch_width);
  }

  get hoverY() { return this.arena.floorY - 140; }
  hoverTarget() { return (this.forceVulnerable || this.frozenT > 0) ? this.arena.floorY - 70 : this.hoverY; }
  get frozen() { return this.frozenT > 0; }
  attackDamage() { return this.cfg.projectile_damage + this.damageLevel; }
  contactDamage() { return this.cfg.contact_damage + this.damageLevel; }
  get active() { return !['dormant', 'dead'].includes(this.state); }
  get alive() { return this.active && this.state !== 'dying'; }
  get scale() { return this.cfg.telegraph_scale[this.phase - 1]; }

  begin() {
    this.reset();
    const c = this.cfg;       // keys are rolled ONCE here and never change during the encounter
    if (c.multiplier) this.a = c.multiplier.choices[this.rng.int(0, c.multiplier.choices.length - 1)];
    if (c.shift) this.b = this.rng.int(c.shift.range[0], c.shift.range[1]);
    this.state = 'intro'; this.stateT = 0; this.emit('roar');
  }
  emit(type, extra = {}) { this.events.push({ type, x: this.x, y: this.y, ...extra }); }
  drainEvents() { const e = this.events; this.events = []; return e; }

  rect() {
    return this.form === 'roll' ? { x: this.x - 45, y: this.y - 32, w: 90, h: 64 }
      : { x: this.x - 44, y: this.y - 44, w: 88, h: 88 };
  }
  // The body the knight can touch. The procedural ring guardians float, so their body is the ring itself.
  // The painted golems (the Warden, Algol) stand on the arena floor with legs under them: their body
  // reaches the floor, so the knight can neither walk through the legs nor stand inside the sprite.
  // (Algol's Anvil Drop lifts him off the floor: then his body is just his airborne self.)
  bodyRect() {
    if (this.form === 'roll') return this.rect();
    const grounded = this.cfg.look === 'caesar' || this.cfg.look === 'multiplicative';
    if (!grounded || (this.attack && this.attack.kind === 'hammer')) return this.rect();
    const top = this.y - 110;                   // hood spike / head top
    return { x: this.x - 44, y: top, w: 88, h: Math.max(88, this.arena.floorY - top) };
  }
  contactActive() {
    if (!this.visible || this.frozen) return false;
    switch (this.state) {
      case 'idle': case 'heal': return !this.frozen;
      case 'telegraph': return this.attack && this.attack.kind !== 'slam';
      case 'attack': return true;
      default: return false;
    }
  }

  // Sword hits. Damage only lands while the core is exposed (grounded recovery).
  hurt(dmg) {
    if (!this.alive) return { applied: 0, armored: false };
    if (!this.vulnerable) return { applied: 0, armored: true };
    const applied = Math.min(dmg, this.hp);
    this.hp -= applied; this.flash = 0.14;
    if (this.state === 'heal' && applied > 0) { this.state = 'recover'; this.stateT = 0; this.setForm('ground'); this.emit('healBreak'); }
    if (this.hp <= this.maxHp * this.cfg.phase2_threshold && this.phase === 1) this.phase2Pending = true;
    if (this.hp <= 0) { this.hp = 0; this.startDying(); }
    return { applied, armored: false };
  }

  // Damage handed back by the Portal Redirect skill: lands even while armored (it is the boss's own attack).
  hurtRedirect(dmg) {
    if (!this.alive || this.state === 'intro' || this.state === 'dying') return { applied: 0 };
    const applied = Math.min(dmg, this.hp);
    this.hp -= applied; this.flash = 0.14;
    if (this.hp <= this.maxHp * this.cfg.phase2_threshold && this.phase === 1) this.phase2Pending = true;
    if (this.hp <= 0) { this.hp = 0; this.startDying(); }
    return { applied };
  }

  // ---- powers used by the player's automatic abilities (Level wires them) ----
  freeze() {                                  // Time Lock, phase 1: nothing moves or attacks until endFreeze()
    if (!this.alive || this.state === 'intro') return;
    this.frozenT = 999; this.forceVulnerable = true;
    if (this.form === 'hover') { this.form = 'low'; this.targetY = this.arena.floorY - 70; this.y = Math.max(this.y, this.targetY); }
    this.emit('freeze');
  }
  endFreeze() { if (this.frozenT > 0) { this.frozenT = 0; this.emit('thaw'); } }
  openWindow() { if (this.alive) { this.forceVulnerable = true; this.windowT = 999; this.emit('windowOpen'); } }
  closeWindow() { this.forceVulnerable = false; this.windowT = 0; }
  halve(fn) {                                 // Halving Strike: half of the CURRENT health (rule supplied by the caller)
    if (!this.alive || this.state === 'intro') return null;
    const before = this.hp; this.hp = Math.max(0, Math.min(before, fn(before)));
    if (this.hp <= this.maxHp * this.cfg.phase2_threshold && this.phase === 1) this.phase2Pending = true;
    this.flash = 0.3; this.emit('halved', { before, after: this.hp });
    if (this.hp <= 0) this.startDying();
    return { before, after: this.hp };
  }

  startDying() {
    this.state = 'dying'; this.stateT = 0; this.vulnerable = false; this.orbs = []; this.columns = []; this.geysers = []; this.blasts = []; this.waves = [];
    this.attack = null; this.rays = null; this.visible = true; this.form = 'ground'; this.deathBurstT = 0;
    this.emit('dying');
  }

  update(dt, player) {
    if (!this.active) return;
    if (player) this.faceX = player.cx;   // sprites use it to face the player
    this.flash = Math.max(0, this.flash - dt);
    if (this.frozenT > 0) {                   // time is stopped: no movement, no attacks, projectiles hang in the air
      this.frozenT -= dt; this.vulnerable = true; this.open += (1 - this.open) * Math.min(1, dt * 10);
      if (this.frozenT <= 0) { this.frozenT = 0; this.emit('thaw'); }
      return;
    }
    this.t += dt; this.stateT += dt;
    if (!['intro', 'dormant', 'dying', 'dead'].includes(this.state)) {
      this.fightTime += dt; this.healCd -= dt;
      const e = this.cfg.escalation;
      if (e) {                                // damage grows over the fight, in capped steps (never runaway)
        const lvl = Math.min(e.max_level, Math.floor(this.fightTime / e.every));
        if (lvl > this.damageLevel) { this.damageLevel = lvl; this.emit('escalate', { level: lvl }); }
      }
    }
    if (this.brain) this.brain.frame(dt, player);   // agent.js mode 1: the adaptive mind watches the fight
    this.ring += dt * this.spin;
    if (this.form === 'hover') this.targetY = this.hoverTarget();
    this.updateOrbs(dt, player);
    this.updateColumns(dt, player);
    this.updateHazards(dt, player);
    switch (this.state) {
      case 'intro': this.doIntro(dt); break;
      case 'idle': this.doIdle(dt, player); break;
      case 'telegraph': this.doTelegraph(dt, player); break;
      case 'attack': this.doAttack(dt, player); break;
      case 'recover': this.doRecover(dt); break;
      case 'heal': this.doHeal(); break;
      case 'transition': this.doTransition(); break;
      case 'dying': this.doDying(dt); break;
      default: break;
    }
    // vertical motion toward the form's target height
    if (this.state !== 'intro') this.y = approach(this.y, this.targetY, (this.state === 'attack' && this.attack && this.attack.kind === 'hammer' ? 1500 : 520) * dt);
    const settled = Math.abs(this.y - this.targetY) < 6;
    this.vulnerable = (this.state === 'recover' && settled) || this.state === 'heal' ||
      (this.forceVulnerable && ['idle', 'telegraph', 'attack', 'recover', 'heal'].includes(this.state));
    this.open += ((this.vulnerable ? 1 : 0) - this.open) * Math.min(1, dt * 10);
  }

  setForm(form) {
    this.form = form;
    this.targetY = form === 'hover' ? this.hoverTarget() : form === 'low' ? this.arena.floorY - 70 : form === 'roll' ? this.arena.floorY - 32 : this.arena.floorY - 44;
  }

  // ----------------------------------------------------------------- states
  doIntro() {
    const k = clamp(this.stateT / 1.7, 0, 1);
    this.y = -140 + (this.hoverY + 0 + 140) * (1 - Math.pow(1 - k, 3));
    this.targetY = this.hoverY;
    if (this.stateT >= 2.2) { this.state = 'idle'; this.stateT = 0; this.emit('fightStart'); }
  }

  doIdle(dt, player) {
    this.setForm('hover'); this.spin = 0.6; this.rays = null; if (!this.cfg.walk) this.walkK = 0;
    if (this.controller) {   // agent.js mode 2: a human drives the guardian
      const sp = (this.cfg.walk ? this.cfg.walk.speed[this.phase - 1] : 120);
      const dir = this.controller.axis || Math.sign(player.cx - this.x || 1) * 0.35;   // stalk slowly when untouched
      this.x = clamp(this.x + dir * sp * dt, this.arena.x0 + 60, this.arena.x0 + this.arena.width - 60);
      this.walkK = this.controller.axis ? 1 : 0.3;
      if (this.phase2Pending && this.stateT >= this.cfg.idle_time[this.phase - 1]) { this.startTransition(); return; }
      if (this.controller.queued) this.chooseAttack(player);   // attacks only on the human's command
      return;
    }
    const w = this.cfg.walk;      // Algol strides: closes to a mid-range band around the player, retreats if crowded, never stands still
    let dx;
    if (w) {
      const d = player.cx - this.x, ad = Math.abs(d), sp = w.speed[this.phase - 1];
      const dir = ad > w.band[1] ? Math.sign(d) : ad < w.band[0] ? -Math.sign(d || 1) : (Math.floor(this.t / 1.6) % 2 ? 1 : -1) * 0.55 * Math.sign(d || 1);
      dx = dir * sp * dt;
      this.walkK = Math.min(1, Math.abs(dx) / (sp * dt) + 0.2);
    } else dx = clamp(player.cx - this.x, -1, 1) * (this.phase === 1 ? 70 : 105) * dt;
    this.x = clamp(this.x + dx, this.arena.x0 + 60, this.arena.x0 + this.arena.width - 60);
    if (this.stateT >= this.cfg.idle_time[this.phase - 1]) {
      if (this.phase2Pending) { this.startTransition(); return; }
      if (this.canHeal()) { this.startHeal(); return; }
      this.chooseAttack(player);
    }
  }

  canHeal() {
    const h = this.cfg.heal;
    return !!h && this.healsLeft > 0 && this.healCd <= 0 && this.hp <= this.maxHp - h.amount && this.rng.next() < 0.6;
  }
  startHeal() {                               // Matrix Mend: a visible, interruptible channel; the number of heals is capped
    this.healsLeft--; this.healCd = this.cfg.heal.cooldown;
    this.state = 'heal'; this.stateT = 0; this.setForm('low'); this.spin = 1.4; this.emit('healStart');
  }
  doHeal() {
    if (this.stateT >= this.cfg.heal.channel) {
      const gain = Math.max(0, Math.min(this.cfg.heal.amount, this.maxHp - this.hp)); this.hp += gain;
      this.emit('heal', { amount: gain }); this.state = 'idle'; this.stateT = 0; this.setForm('hover');
    }
  }

  startTransition() { this.state = 'transition'; this.stateT = 0; this.spin = 3; this.emit('phase2'); }
  doTransition() {
    if (this.stateT >= 1.5) { this.phase = 2; this.phase2Pending = false; this.state = 'idle'; this.stateT = 0; }
  }

  chooseAttack(player) {
    const kinds = (this.cfg.attacks || ['slam', 'volley', 'cascade']).filter((k) => k !== this.lastAttack);
    let kind;
    if (this.controller) {                       // agent.js mode 2: the human picks the move
      const cmd = this.controller.consumeCommand();
      kind = cmd && kinds.includes(cmd) ? cmd : null;
      if (!kind) return;                         // unknown or just-used move: hold position instead of attacking
    } else if (this.brain) {                     // agent.js mode 1: the adaptive mind picks the move
      kind = this.brain.pick(kinds, player, this.arena);
    } else kind = this.rng.pick(kinds);
    this.lastAttack = kind;
    const a = this.arena, c = this.cfg;
    this.state = 'telegraph'; this.stateT = 0; this.emit('telegraph');
    if (kind === 'slam') {
      const dir = player.cx >= this.x ? 1 : -1;
      // Every landing spot is a whole number of notches away (shift by N, wrapping at the edge).
      // Prefer the ones that end a short walk from the player, so the exposed core is actually reachable.
      const spots = [];
      for (let n = c.slam.notches[0]; n <= c.slam.notches[1]; n++) {
        const r = ((this.x + dir * n * c.notch_width - a.x0) % a.width + a.width) % a.width;
        const endX = clamp(a.x0 + r, a.x0 + 48, a.x0 + a.width - 48);
        spots.push({ n, endX, d: Math.abs(endX - player.cx) });
      }
      const [lo, hi] = c.slam.land_near;
      const good = spots.filter((s2) => s2.d >= lo && s2.d <= hi);
      const pick = good.length ? good[this.rng.int(0, good.length - 1)] : spots.slice().sort((x, y) => Math.abs(x.d - (lo + hi) / 2) - Math.abs(y.d - (lo + hi) / 2))[0];
      this.attack = { kind, dir, notches: pick.n, dist: pick.n * c.notch_width, startX: this.x, endX: pick.endX, travelled: 0, wrapT: 0, tele: c.slam.telegraph * this.scale };
      this.setForm('roll'); this.spin = 4;
    } else if (kind === 'volley') {
      const waves = c.volley.waves[this.phase - 1];
      this.attack = { kind, waves, wave: 0, offset: this.rng.range(0, 45), tele: c.volley.telegraph * this.scale, timer: 0, fired: 0 };
      this.setForm('hover'); this.spin = 2;
      this.rays = { angle: this.attack.offset, alpha: 1 };
    } else if (kind === 'cascade') {
      const waves = c.cascade.waves[this.phase - 1];
      const N = Math.floor(a.width / c.notch_width), gap = c.cascade.gap_columns;
      let dir = this.rng.sign(), g0;
      const maxG = N - gap;
      // The guardian's body is solid and hurts: never open a safe gap in a column its body occupies, in any wave,
      // otherwise the only safe spot would be inside the guardian.
      const bc0 = Math.floor((this.x - 44 - a.x0) / c.notch_width), bc1 = Math.floor((this.x + 44 - a.x0) / c.notch_width);
      // ...and always on the knight's own side of the body, near enough to reach before the first column lands.
      const onLeft = player ? player.cx < this.x : true;
      let best = null;
      for (let tries = 0; tries < 80; tries++) {
        const d2 = this.rng.sign();
        const g2 = d2 === 1 ? this.rng.int(0, maxG - (waves - 1)) : this.rng.int(waves - 1, maxG);
        let bad = 0;
        for (let i = 0; i < waves; i++) {
          const gs = g2 + d2 * i;
          const nearSide = onLeft ? gs + gap - 1 < bc0 : gs > bc1;
          if (!nearSide) bad++;
        }
        const cx0 = a.x0 + g2 * c.notch_width + gap * c.notch_width / 2;
        const dist = player ? Math.abs(cx0 - player.cx) : 0;
        const score = bad * 1000 + (dist > 190 ? 500 : 0) + dist;
        if (!best || score < best.score) best = { score, d2, g2 };
      }
      dir = best.d2; g0 = best.g2;
      this.attack = { kind, waves, dir, g0, gap, N, spawned: 0, clock: 0, tele: c.cascade.warn * this.scale };
      this.setForm('hover'); this.spin = 1.5;
      this.spawnColumnWave(0);
    } else if (kind === 'geysers') {           // Furnace vents: floor lanes at (a x k) mod N erupt, a fresh set each wave
      const g = c.geysers, waves = g.waves[this.phase - 1];
      this.attack = { kind, waves, spawned: 0, clock: 0, tele: g.warn * this.scale, k0: this.rng.int(1, 6) };
      this.setForm('hover'); this.spin = 2; this.spawnGeysers(0);
    } else if (kind === 'lob') {                // Forged Shells: lobbed fireballs land at the player's spot, then at multiples of a notch away
      const l = c.lob, n = l.shots[this.phase - 1], W = c.notch_width, targets = [];
      for (let i = 0; i < n; i++) {
        const off = (i === 0 ? 0 : (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 2 * W);
        targets.push(clamp(player.cx + off, a.x0 + 60, a.x0 + a.width - 60));
      }
      this.attack = { kind, targets, shot: 0, timer: 0, tele: l.telegraph * this.scale };
      this.setForm('hover'); this.spin = 2;
    } else if (kind === 'spiral') {             // Ember Spiral: one continuous rotating arm of sparks
      const s2 = c.spiral;
      this.attack = { kind, tele: s2.telegraph * this.scale, ang: this.rng.range(0, 360), dir: this.rng.sign(), arms: this.phase === 2 ? 2 : 1, left: s2.duration[this.phase - 1], timer: 0 };
      this.setForm('hover'); this.spin = 3; this.rays = { angle: this.attack.ang, alpha: 1, arms: this.attack.arms };
    } else if (kind === 'hammer') {             // Anvil Drop: Algol rises, tracks the player, drops, shockwaves run along the floor
      const h = c.hammer;
      this.attack = { kind, tele: h.telegraph * this.scale, lockX: this.x, locked: false, dropped: false, hold: 0, wavesLeft: h.waves[this.phase - 1], waveT: 0, landed: false };
      this.setForm('hover'); this.spin = 2; this.targetY = this.arena.ceilY + 70;
    } else {                                   // pillars (a x k) | dual (a x k + b, plus a ring of orbs) | pairs (grid columns)
      const ck = c[kind], waves = ck.waves[this.phase - 1], A = this.rng.int(0, 4);
      this.attack = { kind, waves, spawned: 0, clock: 0, tele: ck.warn * this.scale, pa: A, pb: (A + this.rng.int(1, 4)) % 5, offset: this.rng.range(0, 45) };
      this.setForm('hover'); this.spin = 2;
      this.spawnColumnWave(0);
    }
  }

  doTelegraph(dt, player) {
    const at = this.attack;
    if (COL_KINDS.includes(at.kind)) { at.clock += dt; this.cascadeClock(dt); }
    if (at.kind === 'geysers') { at.clock += dt; this.geyserClock(dt); }
    if (at.kind === 'spiral' && this.rays) this.rays.angle += at.dir * 40 * dt;
    if (at.kind === 'hammer') {
      this.targetY = this.arena.ceilY + 70;
      if (this.stateT < at.tele - 0.7) { this.x = clamp(this.x + clamp(player.cx - this.x, -1, 1) * 330 * dt, this.arena.x0 + 60, this.arena.x0 + this.arena.width - 60); at.lockX = this.x; }
      else at.locked = true;
    }
    if (this.stateT >= at.tele) {
      this.state = 'attack'; this.stateT = 0;
      if (at.kind === 'volley') { this.fireWave(at.offset + at.wave * this.cfg.volley.shift_deg); at.fired = 1; at.timer = this.cfg.volley.wave_gap; }
      if (at.kind === 'slam') this.emit('slamStart');
      if (at.kind === 'hammer') { this.x = at.lockX; this.setForm('ground'); this.emit('hammerDrop'); }
      if (at.kind === 'spiral') this.rays = null;
    }
  }

  doAttack(dt, player) {
    const at = this.attack, c = this.cfg;
    if (at.kind === 'slam') {
      if (at.wrapT > 0) {
        at.wrapT -= dt; this.visible = false; this.fadeA = 0;
        if (at.wrapT <= 0) { this.visible = true; this.x = at.dir > 0 ? this.arena.x0 : this.arena.x0 + this.arena.width; this.emit('wrapIn'); }
        return;
      }
      this.dir = at.dir;
      const step = c.slam.speed * (this.phase === 2 ? 1.25 : 1) * dt;
      const remain = at.dist - at.travelled;
      const move = Math.min(step, remain);
      this.x += at.dir * move; at.travelled += move;
      if (this.x > this.arena.x0 + this.arena.width || this.x < this.arena.x0) {
        at.wrapT = c.slam.wrap_pause; this.emit('wrapOut');
        this.x = clamp(this.x, this.arena.x0, this.arena.x0 + this.arena.width);
      }
      { const e = Math.min(this.x - this.arena.x0, this.arena.x0 + this.arena.width - this.x); this.fadeA = Math.max(0, Math.min(1, e / 70)); }   // melts into the edge, forms out of the other one
      if (at.travelled >= at.dist - 0.001) { this.x = at.endX; this.visible = true; this.fadeA = 1; this.finishAttack(true); }
    } else if (at.kind === 'geysers') {
      at.clock += dt; this.geyserClock(dt);
      if (at.spawned >= at.waves && this.geysers.length === 0) this.finishAttack(false);
    } else if (at.kind === 'lob') {
      at.timer -= dt;
      if (at.timer <= 0) {
        if (at.shot < at.targets.length) { this.launchLob(at.targets[at.shot]); at.shot++; at.timer = c.lob.gap; }
        else if (!this.orbs.some((o) => o.lob) && this.blasts.length === 0) this.finishAttack(false);
      }
    } else if (at.kind === 'spiral') {
      const sp = c.spiral; at.left -= dt; at.timer -= dt; at.ang += at.dir * sp.spin * dt;
      if (at.timer <= 0 && at.left > 0) {
        at.timer = sp.rate;
        for (let i = 0; i < at.arms; i++) this.fireOne(at.ang + (360 / at.arms) * i, sp.speed);
        this.emit('orbs');
      }
      if (at.left <= -1.4) this.finishAttack(false);
    } else if (at.kind === 'hammer') {
      if (!at.landed && Math.abs(this.y - this.targetY) < 6) { at.landed = true; this.emit('hammerLand'); }
      if (at.landed) {
        at.waveT -= dt;
        if (at.wavesLeft > 0 && at.waveT <= 0) {
          const h = c.hammer; at.wavesLeft--; at.waveT = h.wave_gap;
          this.waves.push({ x: this.x - 20, dir: -1, speed: h.speed }, { x: this.x + 20, dir: 1, speed: h.speed }); this.emit('shock');
        }
        if (at.wavesLeft <= 0 && this.waves.length === 0) this.finishAttack(false);
      }
    } else if (at.kind === 'volley') {
      at.timer -= dt;
      if (this.rays) {   // rays slide by one "shift" toward the next wave's angle
        const next = at.offset + (at.wave + 1) * c.volley.shift_deg;
        const cur = at.offset + at.wave * c.volley.shift_deg;
        const k = clamp(1 - at.timer / c.volley.wave_gap, 0, 1);
        this.rays.angle = cur + (next - cur) * k; this.rays.alpha = at.wave + 1 < at.waves ? 1 : 0;
      }
      if (at.timer <= 0) {
        if (at.wave + 1 < at.waves) {
          at.wave++; this.fireWave(at.offset + at.wave * c.volley.shift_deg); at.timer = c.volley.wave_gap;
        } else if (!at.done) { at.done = true; at.timer = 0.9; this.rays = null; }
        else this.finishAttack(false);
      }
    } else {
      at.clock += dt; this.cascadeClock(dt);
      if (at.spawned >= at.waves && this.columns.length === 0) this.finishAttack(false);
    }
  }

  finishAttack(rolled) {
    this.attack = null; this.rays = null; this.visible = true; this.fadeA = 1; this.state = 'recover'; this.stateT = 0;
    this.setForm('ground'); this.spin = 0.3;
    if (rolled) this.emit('slamEnd');
  }

  doRecover() {
    if (this.stateT >= this.cfg.recover_time[this.phase - 1]) { this.state = 'idle'; this.stateT = 0; this.setForm('hover'); this.emit('recoverEnd'); }
  }

  doDying(dt) {
    this.deathBurstT -= dt;
    if (this.deathBurstT <= 0) { this.deathBurstT = 0.12; this.emit('dyingBurst', { dx: this.rng.range(-50, 50), dy: this.rng.range(-50, 50) }); }
    this.spin = 1 + this.stateT * 6;
    if (this.stateT >= 3.2) { this.state = 'dead'; this.emit('dead'); }
  }

  // ----------------------------------------------------------------- volley
  fireWave(angleDeg, count = this.cfg.volley.orbs, speed = this.cfg.volley.orb_speed) {
    for (let i = 0; i < count; i++) {
      const a = (angleDeg + (360 / count) * i) * DEG;
      this.orbs.push({ x: this.x + Math.cos(a) * 50, y: this.y + Math.sin(a) * 50,
                       vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, life: 5 });
    }
    this.emit('orbs');
  }
  updateOrbs(dt, player) {
    const a = this.arena;
    for (const o of this.orbs) {
      if (o.g) o.vy += o.g * dt;
      o.x += o.vx * dt; o.y += o.vy * dt; o.life -= dt;
      if (o.lob && o.y >= a.floorY - 6) { o.dead = true; this.blasts.push({ x: o.x, t: 0.35 }); this.emit('blast', { cx: o.x }); continue; }
      if (o.y >= a.floorY || o.y <= a.ceilY || o.x < a.x0 || o.x > a.x0 + a.width || o.life <= 0) { o.dead = true; continue; }
      if (!o.friendly && player && !player.dead && Math.abs(o.x - player.cx) < 8 + player.w / 2 && Math.abs(o.y - player.cy) < 8 + player.h / 2) {
        if (player.takeDamage(this.attackDamage(), o.x, this.env)) o.dead = true;
      }
    }
    this.orbs = this.orbs.filter((o) => !o.dead);
  }

  // ----------------------------------------------------------------- furnace hazards (Algol)
  fireOne(angleDeg, speed, extra = {}) {
    const a = angleDeg * DEG;
    this.orbs.push({ x: this.x + Math.cos(a) * 50, y: this.y + Math.sin(a) * 50, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, life: 5, ...extra });
  }
  launchLob(tx) {
    const T = this.cfg.lob.flight, g = this.cfg.lob.gravity, y0 = this.y, fy = this.arena.floorY;
    const vx = (tx - this.x) / T, vy = (fy - y0) / T - 0.5 * g * T;
    this.orbs.push({ x: this.x, y: y0, vx, vy, g, life: 4, lob: true, tx });
    this.emit('orbs');
  }
  spawnGeysers(i) {
    const at = this.attack, ck = this.cfg.geysers, a = this.a || 3, seen = new Set();
    for (let k = at.k0 + i * 3; k < at.k0 + i * 3 + ck.lanes; k++) {
      const col = mod(a * k, this.N); if (seen.has(col)) continue; seen.add(col);
      this.geysers.push({ col, warn: ck.warn * this.scale, t: 0, erupting: false, label: `${a}\u00d7${k}` });
    }
    at.spawned = i + 1; this.emit('columns');
  }
  geyserClock() {
    const at = this.attack, gap = this.cfg.geysers.wave_gap;
    while (at.spawned < at.waves && at.clock >= at.spawned * gap) this.spawnGeysers(at.spawned);
  }
  updateHazards(dt, player) {
    const a = this.arena, c = this.cfg, W = c.notch_width, hit = (r) => player && !player.dead && r.x < player.x + player.w && r.x + r.w > player.x && r.y < player.y + player.h && r.y + r.h > player.y;
    for (const g of this.geysers) {
      if (!g.erupting) { g.warn -= dt; if (g.warn <= 0) { g.erupting = true; g.t = c.geysers.duration; this.emit('geyser', { cx: a.x0 + g.col * W + W / 2 }); } continue; }
      g.t -= dt;
      const r = { x: a.x0 + g.col * W + 12, y: a.floorY - c.geysers.height, w: W - 24, h: c.geysers.height };
      if (!g.hit && hit(r) && player.takeDamage(this.attackDamage(), r.x + r.w / 2, this.env)) g.hit = true;
      if (g.t <= 0) g.dead = true;
    }
    this.geysers = this.geysers.filter((g) => !g.dead);
    for (const b of this.blasts) {
      b.t -= dt;
      const r = { x: b.x - 52, y: a.floorY - 80, w: 104, h: 80 };
      if (!b.hit && hit(r) && player.takeDamage(this.attackDamage(), b.x, this.env)) b.hit = true;
    }
    this.blasts = this.blasts.filter((b) => b.t > 0);
    for (const w of this.waves) {
      w.x += w.dir * w.speed * dt;
      const r = { x: w.x - 16, y: a.floorY - c.hammer.height, w: 32, h: c.hammer.height };
      if (!w.hit && hit(r) && player.takeDamage(this.attackDamage(), w.x, this.env)) w.hit = true;
      if (w.x < a.x0 || w.x > a.x0 + a.width) w.dead = true;
    }
    this.waves = this.waves.filter((w) => !w.dead);
  }

  // ----------------------------------------------------------------- cascade
  cascadeClock() {
    const at = this.attack, gap = this.cfg[at.kind].wave_gap;
    while (at.spawned < at.waves && at.clock >= at.spawned * gap) this.spawnColumnWave(at.spawned);
  }
  spawnColumnWave(i) {
    const at = this.attack, c = this.cfg, ck = c[at.kind], warn = ck.warn * this.scale;
    if (i < at.spawned) return;
    const push = (col, extra) => this.columns.push({ col, warn, y: this.arena.ceilY, falling: false, speed: ck.fall_speed,
                                                   letter: String.fromCharCode(65 + ((col + i * 3) % 26)), ...extra });
    if (at.kind === 'cascade') {
      const gStart = at.g0 + at.dir * i;
      for (let col = 0; col < at.N; col++) {
        if (col >= gStart && col < gStart + at.gap) continue;     // the safe gap, shifted one notch per wave
        push(col);
      }
    } else if (at.kind === 'pairs') {                              // two of the five grid columns (2 notches each), moving per wave
      const sets = [[at.pa, at.pb], [(at.pa + 1) % 5, (at.pb + 1) % 5], [at.pa, (at.pb + 2) % 5]];
      const gcols = [...new Set(sets[i % 3])], per = Math.floor(this.N / 5);
      for (const g of gcols) for (let k = 0; k < per; k++) push(g * per + k, { label: 'ABCDEFGHIKLMNOPQRSTUVWXYZ'[(g * 5 + at.pa) % 25] + '\u2022' });
    } else {                                                       // pillars / dual: columns (a*k [+ b]) mod N, k = 4i+1 .. 4i+4
      const a = this.a || 3, b = at.kind === 'dual' ? (this.b || 0) : 0, seen = new Set();
      for (let k = i * 4 + 1; k <= i * 4 + 4; k++) {
        const col = mod(a * k + b, this.N);
        if (seen.has(col)) continue; seen.add(col);
        push(col, { label: at.kind === 'dual' ? `${a}\u00b7${k}+${b}` : `${a}\u00d7${k}` });
      }
      if (at.kind === 'dual') this.fireWave(at.offset + i * 22.5, c.dual.orbs, c.dual.orb_speed);
    }
    at.spawned = i + 1; this.emit('columns');
  }
  updateColumns(dt, player) {
    const a = this.arena, c = this.cfg, W = c.notch_width;
    for (const k of this.columns) {
      if (!k.falling) { k.warn -= dt; if (k.warn <= 0) k.falling = true; continue; }
      k.y += k.speed * dt;
      const r = { x: a.x0 + k.col * W + 8, y: k.y, w: W - 16, h: 56 };
      if (player && !player.dead && !k.hit && r.x < player.x + player.w && r.x + r.w > player.x && r.y < player.y + player.h && r.y + r.h > player.y) {
        if (player.takeDamage(this.attackDamage(), r.x + r.w / 2, this.env)) k.hit = true;
      }
      if (k.y + 56 >= a.floorY) { k.dead = true; this.emit('columnLand', { cx: r.x + r.w / 2 }); }
    }
    this.columns = this.columns.filter((k) => !k.dead);
  }
}

