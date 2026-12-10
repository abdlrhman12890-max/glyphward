// Agent modes (approved by the user, 2026-12-02):
//   mode 1 "smart boss":  the human plays Zayd; the guardian's brain reads the player's
//                         habits (range, dodge success) and counters them instead of
//                         picking attacks at random. It never repeats the same attack.
//   mode 2 "bot plays":   the agent plays Zayd through the level and the boss fight.
//                         During the boss fight the HUMAN drives the guardian: move it
//                         left/right and choose its attacks with the on-screen buttons.
// Death memory (user, 2026-12-02): the bot remembers every death of the current run
// (where + what killed it) and adjusts on the retry so it never dies the same way twice.
// Everything here is rule-based and runs inside the game loop: no network, no API cost.
//
// installAgent(level, mode, game) is called from game.begin() once the level exists.

// ---------------------------------------------------------------- shared key plumbing
// The bot writes into the same Input object the touch UI uses, exactly like a finger.
const hold = (inp, a, on) => { if (on) inp.hold(a); else inp.release(a); };
const tap = (inp, a) => inp.press(a);

// Strip the human's gameplay keys so mode 2 never double-drives the player.
// Menu keys (pause/mute/help/map) stay live for the human in every mode.
function clearHumanGameplay(inp) {
  for (const a of ['left', 'right', 'jump', 'attack', 'interact', 'aimUp', 'aimDown', 'reflect']) {
    inp.release(a); inp.consume(a);
  }
}

// ===================================================================== SmartBossBrain (mode 1)
// Wraps a CipherBoss: adaptive attack selection. Watches where the player stands and
// whether each attack actually landed, then weights its choices toward what works and
// toward whatever counters the player's current habit. Fairness rules stay: it never
// repeats the last attack, and it eases off right after landing a hit (no bullying).
export class SmartBossBrain {
  constructor(boss) {
    this.boss = boss;
    this.stats = {};                       // kind -> { uses, hits }
    this.dist = { near: 0, mid: 0, far: 0 };   // where the player likes to stand
    this.airK = 0;                         // how airborne the player is (0..1)
    this._hpAtStart = null; this._kindNow = null;
    this._cool = 0;                        // short mercy window after a landed hit
  }
  // called from CipherBoss.update every tick with the live player
  frame(dt, player) {
    const b = this.boss, s = b.state;
    if (this._cool > 0) this._cool -= dt;
    if (s === 'idle') {   // sample habits only while stalking
      const d = Math.abs(player.cx - b.x) / b.arena.width;
      const k = d < 0.22 ? 'near' : d < 0.45 ? 'mid' : 'far';
      for (const key of ['near', 'mid', 'far']) this.dist[key] *= (1 - dt * 0.25);
      this.dist[k] += dt * 0.9;
      this.airK = Math.max(0, Math.min(1, this.airK + (player.onGround ? -dt * 0.8 : dt * 0.8)));
    }
    const kindNow = s === 'telegraph' || s === 'attack' ? (b.attack && b.attack.kind) : null;
    if (kindNow && this._kindNow !== kindNow) { this._kindNow = kindNow; this._hpAtStart = player.hp; }
    if (!kindNow && this._kindNow) {
      const st = this.stats[this._kindNow] || (this.stats[this._kindNow] = { uses: 0, hits: 0 });
      st.uses++;
      if (player.hp < this._hpAtStart) { st.hits++; this._cool = 2.2; }
      this._kindNow = null;
    }
  }
  pick(kinds, player, arena) {
    // counter profile: what punishes the habits observed so far
    const top = ['near', 'mid', 'far'].sort((a, b) => this.dist[b] - this.dist[a])[0];
    const counter = (kind) => {
      let s = 0;
      if (top === 'near' && (kind === 'slam' || kind === 'pillars' || kind === 'hammer')) s += 1.4;
      if (top === 'mid' && (kind === 'cascade' || kind === 'dual' || kind === 'pairs')) s += 1.2;
      if (top === 'far' && (kind === 'volley' || kind === 'lob' || kind === 'spiral')) s += 1.4;
      if (this.airK > 0.45 && (kind === 'geysers' || kind === 'cascade')) s += 1.1;   // punish jumpers
      const st = this.stats[kind];
      if (st && st.uses >= 2) s += (st.hits / st.uses) * 1.6;                        // favor what lands
      if (st && st.uses >= 2 && st.hits === 0) s -= 1.2;                             // stop what never lands
      return s;
    };
    let pool = kinds.map((k) => ({ k, w: 1 + counter(k) }));
    if (this._cool > 0) pool = pool.map((e) => ({ ...e, w: e.w * 0.55 }));           // breathe after a hit
    let total = 0; for (const e of pool) total += Math.max(0.05, e.w);
    let r = Math.random() * total;
    for (const e of pool) { r -= Math.max(0.05, e.w); if (r <= 0) return e.k; }
    return pool[pool.length - 1].k;
  }
}

// ===================================================================== BossController (mode 2)
// The human drives the guardian during the fight. Movement = left/right buttons;
// attacks = Strike / Jump / Use mapped onto the boss's configured attack list, shown
// as a hint line. The boss only attacks on command: no command, it stalks the player.
export class BossController {
  constructor(boss, level) {
    this.boss = boss; this.level = level;
    this.kinds = boss.cfg.attacks || ['slam', 'volley', 'cascade'];
    this.keys = ['attack', 'jump', 'interact'];        // Strike, Jump, Use
    this.queued = null;
    this.axis = 0;
    this.hintShown = false;
  }
  // pull the human's commands out of the shared input (bot re-adds its own after)
  readHuman(inp) {
    this.axis = (inp.isDown('right') ? 1 : 0) - (inp.isDown('left') ? 1 : 0);
    for (let i = 0; i < this.keys.length && i < this.kinds.length; i++) {
      if (inp.consume(this.keys[i])) this.queued = this.kinds[i];
    }
    clearHumanGameplay(inp);
    if (!this.hintShown) {
      this.hintShown = true;
      const names = this.kinds.slice(0, 3).map((k, i) => `${['Strike', 'Jump', 'Use'][i]}: ${k}`).join('   ');
      this.level.toast(`YOU ARE THE GUARDIAN \u2014 move with \u25c0 \u25b6`, 4.2, 'hint');
      this.level.toast(names, 5.5, 'hint');
    }
  }
  consumeCommand() { const c = this.queued; this.queued = null; return c; }
}

// ===================================================================== BotPlayer (mode 2)
// A small task runner: each task drives the input for a while and reports when done.
// Movement tasks automatically pause to fight any guard that comes close, and every
// task consults the death memory so a spot that killed the bot once is handled
// differently the next time.
export class BotPlayer {
  constructor(level) {
    this.L = level;
    this.mem = { deaths: [] };             // { x, seg, cause }
    this.tasks = []; this.cur = null;
    this.busy = null;                      // an interrupt (fight) borrowed from the route
    this.fullJump = 0;                     // seconds left to keep the jump button held
    this.lastHp = level.player.hp; this.lastCtx = null;
    this.done = false;
    // intent, patience and recovery: the bot says what it is doing, notices when the
    // body stops moving, and takes another way round instead of standing still.
    this.clock = 0; this.said = null; this.saidAt = -9;
    this.stuckKey = null; this.stuckT = 0; this.recover = null; this.dropReq = 0; this.dropPressed = false;
    this.fails = {}; this.replans = 0;
    this.buildRoute();
  }

  // ------------------------------------------------------------- death memory
  noteDamage() {
    const p = this.L.player;
    if (p.hp < this.lastHp) {
      const b = this.L.boss, f = this.L.fight;
      let cause = 'enemy';
      if (f && f.mode === 'fight' && b) cause = 'boss:' + ((b.attack && b.attack.kind) || (b.form === 'roll' && 'slam') || b.state);
      else if (p.y + p.h > 940) cause = 'cistern';
      this.lastCtx = { cause, x: p.cx };
    }
    this.lastHp = p.hp;
  }
  onDeath() {
    const p = this.L.player;
    const ctx = this.lastCtx || { cause: 'unknown', x: p.cx };
    this.mem.deaths.push({ x: ctx.x, seg: this.tasks.indexOf(this.cur), cause: ctx.cause });
    this.lastCtx = null; this.lastHp = 100;
    // re-plan from the top: checkpoints mean earlier route steps are already satisfied
    this.buildRoute();
  }
  deathsNear(x, r = 70) { return this.mem.deaths.filter((d) => Math.abs(d.x - x) < r); }
  killedBy(kind) { return this.mem.deaths.some((d) => d.cause === 'boss:' + kind); }

  // ------------------------------------------------------------- intent + recovery
  // What the bot is trying to do right now, in words, so the player can see it has a
  // plan (and so a stall is obvious instead of mysterious).
  intentOf(name) {
    const n = String(name || '');
    if (!n) return null;
    if (/^clear cellar/.test(n)) return 'clearing the cellar guards';
    if (/^fightBoss/.test(n)) return 'fighting Aldebaran';
    if (/^fight/.test(n)) return 'fighting a guard';
    if (/^shove/.test(n)) return 'shoving the stone block';
    if (/^sigil/.test(n)) return 'striking the High Sigil';
    if (/^sluice/.test(n)) return 'opening the sluice gate';
    if (/^grand gate/.test(n)) return 'opening the Grand Gate seal';
    if (/^climb/.test(n)) return 'climbing the shaft';
    if (/^drop/.test(n)) return 'dropping into the undercroft';
    if (/^mount|^onBlock/.test(n)) return 'climbing onto the block';
    if (/^exit/.test(n)) return 'leaving through the Orrery Door';
    if (/^rested/.test(n)) return 'resting at the glyph-rest';
    if (/^dialog/.test(n)) return 'reading';
    if (/^interact/.test(n)) return 'using what is in front of it';
    if (/^reach|^walk/.test(n)) return 'walking the route';
    if (/^wait/.test(n)) return 'watching for the way to open';
    return null;
  }
  announce(label) {
    if (!label || label === this.said || this.clock - this.saidAt < 4.5) return;
    this.said = label; this.saidAt = this.clock;
    this.L.toast('Bot: ' + label, 3, 'hint');
  }
  targetX(name) {
    const m = /(?:walk|reach)\s+(-?\d+)/.exec(String(name || ''));
    return m ? Number(m[1]) : null;
  }
  // Drop through the one-way ledge under the feet (down + jump, exactly what the
  // player presses). Queued here and pressed by the driver at the end of the step.
  dropThrough() { this.dropReq = 0.22; this.dropPressed = false; }
  // A movement task that has stopped moving gets three attempts, then the task is
  // given up and the route is re-planned from where the bot stands.
  beginRecovery(name) {
    this.recover = { name, step: 0, t: 0 };
    this.releaseAll();
  }
  tickRecovery(dt) {
    const r = this.recover;
    if (!r) return true;
    r.t += dt;
    if (r.step === 0) {                                  // 1: hop in place (a step or a block may be one hop away)
      if (r.t < 0.05) this.jump(0.32);
      if (r.t > 0.5) { r.step = 1; r.t = 0; }
    } else if (r.step === 1) {                            // 2: drop through the ledge under the feet
      if (r.t < 0.05) this.dropThrough();
      if (r.t > 0.5) { r.step = 2; r.t = 0; }
    } else if (r.step === 2) {                            // 3: walk toward the task's own target
      const x = this.targetX(r.name);
      if (x !== null && Math.abs(this.L.player.cx - x) > 12) this.key(this.L.player.cx < x ? 'right' : 'left', true);
      if (r.t > 1.0) { this.releaseAll(); r.step = 3; r.t = 0; }
    } else {                                              // 4: give the task up
      const n = (this.fails[r.name] = (this.fails[r.name] || 0) + 1);
      this.cur = null; this.busy = null; this.releaseAll();
      this.L.toast(n > 1 ? 'Bot: that spot keeps beating me, going round it' : 'Bot: blocked there, going round it', 2.4, 'hint');
      if (n >= 2 && this.replans < 4) { this.replans++; this.buildRoute(); }
      this.recover = null;
      return true;
    }
    return false;
  }

  // ------------------------------------------------------------- input micro-ops
  key(a, on) { hold(this.inp, a, on); }
  press(a) { tap(this.inp, a); }
  // press the jump edge EVERY time: a single edge used to be swallowed while the bot stood on a
  // one-way ledge, so it held jump for seconds and never left the ground
  jump(secs) { this.press('jump'); this.fullJump = Math.max(this.fullJump || 0, secs); this.key('jump', true); this.stuckT = 0; }
  // Is there a surface a step ahead at this height? A lip worth hopping onto, or open air.
  // Jumping with nothing ahead is what made the guardian bounce on shaft mouths and gaps.
  surfaceAt(dx, y) {
    const L = this.L, p = L.player;
    return !!L.map.get(Math.floor((p.cx + dx) / 32), Math.floor(y / 32));
  }
  surfaceAhead(dir, y) { return this.surfaceAt((dir || 1) * 18, y); }
  // Worth jumping at all? A lip to hop onto, or a hole with a landing on the far side.
  // A wall or an open shaft mouth is neither, so the guardian stops bouncing off them.
  canHop(dir, feet) {
    return this.lipAhead(dir, feet) || (!this.surfaceAt(dir * 18, feet + 4) && this.surfaceAt(dir * 96, feet + 4));
  }
  // A lip: something to land on a step ahead, with air above it. A shaft wall has no air
  // above it, so the guardian stops jumping into walls and shaft mouths.
  lipAhead(dir, feet) {
    return this.surfaceAhead(dir, feet - 40) && !this.surfaceAhead(dir, feet - 72);
  }
  // Which way is the nearest lip the bot could hop onto? Used when the target is above but
  // the bot already stands at the target x on the wrong floor: jumping straight up there
  // only bounces it in place, so walk to the lip and climb.
  lipDir(feet) {
    const dx = this.lipSpot(feet);
    return dx === null ? 0 : Math.sign(dx);
  }
  lipSpot(feet) {                        // signed px to the nearest lip the bot can hop onto
    for (let d = 1; d <= 6; d++) {
      for (const sgn of [-1, 1]) { if (this.lipAheadAt(sgn * d * 16, feet)) return sgn * d * 16; }
    }
    return null;
  }
  // A step is any surface within 64 px above the feet with air above it: a 32 px stair tread,
  // a 64 px ledge, or a lip. (Checking only one height missed the 32 px treads of the cellar stair.)
  lipAheadAt(dx, feet) {
    for (const h of [16, 32, 48, 64]) { if (this.surfaceAt(dx, feet - h) && !this.surfaceAt(dx, feet - h - 32)) return true; }
    return false;
  }
  // Which way is the nearest place to walk off this ledge? Used when the target is on a
  // lower floor and the bot is already standing at the target x: drop through, or walk
  // to the edge - never stand still and press jump into a solid block.
  edgeDir(feet) {
    const L = this.L, p = L.player;
    for (let d = 1; d <= 7; d++) {
      for (const sgn of [-1, 1]) {
        const c = Math.floor((p.cx + sgn * d * 16) / 32), r = Math.floor((feet + 4) / 32);
        if (!L.map.get(c, r)) return sgn;
      }
    }
    return 0;
  }
  // p.onGround lies while standing on props (they resolve before the player moves): small |vy| is the honest signal
  grounded() { const p = this.L.player; return p.onGround || Math.abs(p.vy) < 40; }
  releaseAll() { for (const a of ['left', 'right', 'jump', 'attack', 'interact', 'aimUp', 'aimDown']) hold(this.inp, a, false); }

  // ------------------------------------------------------------- tasks
  // Every task: { update(b, dt) -> true when finished, name }
  walkTo(x, tol = 10, expectedFeet = 0) {
    return {
      name: `walk ${x}`, t: 0, lastCx: 0, lastProg: 0, lastJump: -9, startFeet: null, fellLogged: false,
      update(b, dt) {
        this.t += dt; const p = b.L.player, feet = p.y + p.h;
        if (this.startFeet === null) this.startFeet = feet;
        // mistake memory: falling into a hole is a lesson too, not only dying (remember the floor it fell FROM)
        if (!this.fellLogged && feet > this.startFeet + 70) {
          this.fellLogged = true;
          b.mem.deaths.push({ x: p.cx, feet: this.startFeet, seg: b.tasks.indexOf(this), cause: 'fell' });
        }
        if (Math.abs(p.cx - x) <= tol) { b.releaseAll(); return true; }
        if (this.t > 14) { b.releaseAll(); return true; }              // give up rather than grind a wall
        // wrong floor entirely (a failed climb): don't wander the wrong room, bail fast and quiet
        if (expectedFeet && Math.abs(feet - expectedFeet) > 120 && this.t > 2) { b.releaseAll(); return true; }
        // a sealed hall gate ahead: don't grind it, the sigil work comes first
        const gate = b.L.objects.find((o) => o.type === 'hallgate' && !(o.state && o.state.open) && Math.abs(o.x - p.cx) < 80 && Math.sign(x - p.cx) === Math.sign(o.x - p.cx));
        if (gate && this.t > 2.5) { b.releaseAll(); return true; }
        if (Math.abs(p.cx - this.lastCx) > 4) { this.lastCx = p.cx; this.lastProg = this.t; }
        const stuck = this.t - this.lastProg > 0.45;
        // the target floor is BELOW the feet: this is a descent, so drop through the ledge
        // under the bot or walk off the edge - jumping here is what made it bounce on a
        // shaft mouth forever
        if (expectedFeet && expectedFeet > feet + 48) {
          const dd = p.cx < x - 7 ? 1 : p.cx > x + 7 ? -1 : b.edgeDir(feet);
          if (dd) { b.key(dd > 0 ? 'right' : 'left', true); b.key(dd > 0 ? 'left' : 'right', false); }
          if (b.grounded() && this.t - this.lastJump > 0.55 && Math.abs(p.cx - x) < 120) { this.lastJump = this.t; b.dropThrough(); }
          return false;
        }
        // mistake memory: died or fell near here ON THIS LEVEL before -> jump early, don't walk into it again
        const memJump = b.deathsNear(p.cx + Math.sign(x - p.cx) * 40).some((d) => (d.feet === undefined || Math.abs(feet - d.feet) < 50) && (d.cause === 'cistern' || d.cause === 'unknown' || d.cause === 'fell'));
        const hdir = Math.sign(x - p.cx) || 1;
        if (b.grounded() && this.t - this.lastJump > 0.75 && (stuck || memJump) && b.canHop(hdir, feet)) {
          this.lastJump = this.t; this.lastProg = this.t; b.jump(0.42);
        }
        b.key(p.cx < x ? 'right' : 'left', true); b.key(p.cx < x ? 'left' : 'right', false);
        return false;
      },
    };
  }
  reach(x, yBottom, tol = 13) {
    return {
      name: `reach ${x},${yBottom}`, t: 0, lastCx: 0, lastFeet: 0, lastProg: 0, lastJump: -9, startFeet: null, fellLogged: false,
      update(b, dt) {
        this.t += dt; const p = b.L.player, feet = p.y + p.h;
        if (this.startFeet === null) this.startFeet = feet;
        if (!this.fellLogged && feet > this.startFeet + 70 && feet > yBottom + 70) {
          this.fellLogged = true;
          b.mem.deaths.push({ x: p.cx, feet: this.startFeet, seg: b.tasks.indexOf(this), cause: 'fell' });
        }
        if (Math.abs(p.cx - x) < tol && Math.abs(feet - yBottom) < 12 && b.grounded()) { b.releaseAll(); return true; }
        if (this.t > 14) { b.releaseAll(); return true; }
        if (Math.abs(p.cx - this.lastCx) > 4 || Math.abs(feet - this.lastFeet) > 6) { this.lastCx = p.cx; this.lastFeet = feet; this.lastProg = this.t; }
        const dir0 = p.cx < x - 7 ? 'right' : p.cx > x + 7 ? 'left' : null;
        if (yBottom > feet + 48) {                        // descending: drop through, never hop up at it
          const dd = dir0 ? (dir0 === 'right' ? 1 : -1) : b.edgeDir(feet);
          if (dd) { b.key(dd > 0 ? 'right' : 'left', true); b.key(dd > 0 ? 'left' : 'right', false); }
          if (b.grounded() && this.t - this.lastJump > 0.55 && Math.abs(p.cx - x) < 120) { this.lastJump = this.t; b.dropThrough(); }
          return false;
        }
        const hdir2 = Math.sign(x - p.cx) || 1;
        if (b.grounded() && this.t - this.lastJump > 0.75 && (feet > yBottom + 12 || this.t - this.lastProg > 0.45) && b.canHop(hdir2, feet)) {
          this.lastJump = this.t; this.lastProg = this.t; b.jump(0.42);
        }
        let dir = p.cx < x - 7 ? 'right' : p.cx > x + 7 ? 'left' : null;
        if (feet > yBottom + 40) {          // target above: climb the nearest lip, not the target column
          const ldx = b.lipSpot(feet);
          if (ldx !== null) {
            const lipX = p.cx + ldx;
            if (Math.abs(p.cx - lipX) > 8) { dir = ldx > 0 ? 'right' : 'left'; }
            else {
              dir = null;
              if (b.grounded() && this.t - this.lastJump > 0.55) { this.lastJump = this.t; b.jump(0.45); }
            }
          }
        }
        b.key('left', dir === 'left'); b.key('right', dir === 'right');
        return false;
      },
    };
  }
  // mount a stone block from its left face: approach, hop on, settle on top (never grind the face)
  mountBlock(id, topFeet) {
    return {
      name: 'mount ' + id, t: 0, lastJump: -9,
      update(b, dt) {
        this.t += dt; const blk = b.L.blocks.find((bb) => bb.id === id);
        if (!blk) { b.releaseAll(); return true; }
        const p = b.L.player, feet = p.y + p.h;
        if (Math.abs(feet - topFeet) < 16 && p.cx > blk.x - 8 && p.cx < blk.x + blk.w + 8 && b.grounded()) { b.releaseAll(); return true; }
        if (this.t > 12) { b.releaseAll(); return true; }
        if (feet > topFeet + 20) {                       // still below: press the face and hop up
          if (p.cx > blk.x - 16 && b.grounded() && this.t - this.lastJump > 0.6) { this.lastJump = this.t; b.jump(0.45); }
          b.key('right', true); b.key('left', false);
        } else {                                         // up at top height: center on the block
          const tx = blk.x + blk.w / 2;
          b.key(p.cx < tx ? 'right' : 'left', true); b.key(p.cx < tx ? 'left' : 'right', false);
        }
        return false;
      },
    };
  }
  // the full block-step puzzle: shove -> mount -> hop the lip -> strike the sigil, with retries
  sluice(prefix, blockTargetRight, ledgeX, ledgeTopY, floorY) {
    return {
      name: 'sluice ' + prefix, t: 0, phase: 'shove', pt: 0, tries: 0, lastJump: -9, struck: -9,
      update(b, dt) {
        this.t += dt; this.pt += dt;
        const blk = b.L.blocks.find((bb) => bb.id === prefix + '_block');
        const btn = b.obj(prefix + '_button');
        if (!blk || !btn || btn.lit) { b.releaseAll(); return true; }
        if (this.t > 90) { b.releaseAll(); return true; }
        const p = b.L.player, feet = p.y + p.h, topY = floorY - 64;   // the block is 2 tiles tall
        if (Math.abs(feet - floorY) > 120 && Math.abs(feet - topY) > 120 && this.phase === 'shove') { b.releaseAll(); return true; }   // wrong floor
        switch (this.phase) {
          case 'shove': {
            if (blk.x + blk.w >= blockTargetRight - 4) { this.phase = 'mount'; this.pt = 0; break; }
            if (p.cx > blk.x + blk.w + 2) {   // ended up east of the block (e.g. after a fight): cross back over its top
              b.key('left', true); b.key('right', false);
              if (b.grounded() && this.pt - this.lastJump > 0.55) { this.lastJump = this.pt; b.jump(0.45); }
              break;
            }
            if (Math.abs(p.cx - (blk.x - 36)) > 9) { b.key(p.cx < blk.x - 36 ? 'right' : 'left', true); b.key(p.cx < blk.x - 36 ? 'left' : 'right', false); }
            else { b.key('right', true); b.key('left', false); if (this.pt - this.struck > 1.1) { this.struck = this.pt; b.press('attack'); } }
            break;
          }
          case 'mount': {
            if (Math.abs(feet - topY) < 16 && p.cx > blk.x - 8 && p.cx < blk.x + blk.w + 8 && b.grounded()) { this.phase = 'hop'; this.pt = 0; break; }
            if (this.pt > 10) { this.phase = 'shove'; this.pt = 0; break; }   // block drifted: re-seat it first
            if (feet > topY + 20) {
              if (p.cx > blk.x - 16 && b.grounded() && this.pt - this.lastJump > 0.6) { this.lastJump = this.pt; b.jump(0.45); }
              b.key('right', true); b.key('left', false);
            } else { const tx = blk.x + blk.w / 2; b.key(p.cx < tx ? 'right' : 'left', true); b.key(p.cx < tx ? 'left' : 'right', false); }
            break;
          }
          case 'hop': {   // from the block top over the ledge lip: commit to the jump, hold toward the ledge
            if (feet <= ledgeTopY + 6 && p.cx >= ledgeX - 44 && b.grounded()) { this.phase = 'strike'; this.pt = 0; this.struck = -9; break; }
            if (this.pt > 3.5) { this.tries++; this.phase = this.tries % 3 === 0 ? 'shove' : 'mount'; this.pt = 0; break; }
            b.key(ledgeX > p.cx ? 'right' : 'left', true); b.key(ledgeX > p.cx ? 'left' : 'right', false);
            if (b.grounded() && this.pt - this.lastJump > 0.55) { this.lastJump = this.pt; b.jump(0.45); }
            break;
          }
          case 'strike': {   // on the ledge the sigil hangs 20px above: a plain standing strike reaches it
            if (this.pt > 12) { this.tries++; this.phase = 'mount'; this.pt = 0; break; }
            const d = btn.x - p.cx, tw = d > 0 ? 'right' : 'left';
            if (Math.abs(d) > 40) { b.key(tw, true); b.key(tw === 'left' ? 'right' : 'left', false); break; }
            b.key('left', false); b.key('right', false);   // in range: stand still, face the sigil, strike
            if (this.pt - this.struck > 0.5) { this.struck = this.pt; b.key(tw, true); b.press('attack'); }
            break;
          }
        }
        return false;
      },
    };
  }
  interact() { return { name: 'interact', t: 0, update(b, dt) { this.t += dt; if (this.t < 0.05) b.press('interact'); return this.t > 0.45; } }; }
  waitDialog(secs) {
    return {
      name: 'dialog', t: 0, opened: false,
      update(b, dt) {
        this.t += dt; const g = b.L.host;
        if (b.game.mode === 'dialog') { this.opened = true; return this.t > 20 ? (b.press('interact'), true) : false; }
        if (this.opened) { b.press('interact'); return true; }          // dialog closed already
        return this.t > secs;                                           // nothing opened: move on
      },
    };
  }
  visitRead(id, secs, stop = 30) {
    const o = this.obj(id);
    return o ? [this.walkTo(o.x - stop, 10, o.y), this.interact(), this.waitDialog(secs)] : [];
  }
  restAt(id) {
    const o = this.obj(id);
    return o ? [this.walkTo(o.x - 20, 10, o.y), this.interact(), { name: 'rested', t: 0, update(b, dt) { this.t += dt; return this.t > 1.4; } }] : [];
  }
  obj(id) { return this.L.objects.find((oo) => oo.id === id); }

  dropShaft(centerX) {
    return {
      name: 'drop', update(b) {
        const p = b.L.player;
        if (p.y + p.h >= 955) { b.releaseAll(); return true; }
        const d = p.cx < centerX - 4 ? 'right' : 'left';
        b.key(d, true); b.key(d === 'right' ? 'left' : 'right', false);
        return false;
      },
    };
  }
  climbShaft(cLeft, cRight) {   // one attempt; the route pairs it with a waitFor and a retry
    return {
      name: 'climb', row: 28, t: 0,
      update(b, dt) {
        this.t += dt; const p = b.L.player, feet = p.y + p.h;
        if ((feet <= 460 && b.grounded()) || this.t > 25) { b.releaseAll(); return true; }   // done = standing on the hall floor
        // the next ledge above is chosen only while standing on a tile surface: |vy|<40 is also true
        // at a jump's apex, and re-choosing the ledge there flips the target side mid-hop
        if (b.grounded() && feet % 32 <= 6) this.row = Math.max(16, 2 * Math.floor((feet - 4) / 64));
        let x = ((28 - this.row) / 2) % 2 === 0 ? cRight : cLeft;
        if (this.row <= 16) x += (((28 - this.row) / 2) % 2 === 0 ? 1 : -1) * 44;   // top ledge: hop out of the shaft mouth onto the floor
        // steer toward the next ledge always; hop the moment we're standing (the ledge is one tile,
        // walking to alignment first steps off the edge)
        b.key(p.cx < x ? 'right' : 'left', true); b.key(p.cx < x ? 'left' : 'right', false);
        if (b.grounded() && this.t - (this.lastJump || -9) > 0.5) { this.lastJump = this.t; b.jump(0.42); }
        return false;
      },
    };
  }
  climbOut(cLeft, cRight) {   // climb, check, climb again if the first try failed
    return [this.climbShaft(cLeft, cRight), this.waitFor((b) => b.L.player.y + b.L.player.h <= 460, 2),
      this.climbShaft(cLeft, cRight), this.waitFor((b) => b.L.player.y + b.L.player.h <= 460, 2)];
  }
  shoveBlock(id, targetRightX) {
    return {
      name: 'shove ' + id, t: 0, phase: 0,
      update(b, dt) {
        this.t += dt; const blk = b.L.blocks.find((bb) => bb.id === id);
        if (!blk || blk.x + blk.w >= targetRightX - 4) { b.releaseAll(); return true; }
        if (this.t > 40) { b.releaseAll(); return true; }
        const p = b.L.player;
        if (p.y + p.h > blk.y + blk.h + 30) {                          // the block sits on a ledge above: climb to its level first
          if (!this.up) this.up = b.reach(blk.x - 26, blk.y + blk.h);
          if (this.up.update(b, dt)) this.up = null;
          return false;
        }
        this.up = null;
        if (this.phase === 0) {                                        // get to the block's left face (close: the ledge sliver is narrow)
          if (Math.abs(p.cx - (blk.x - 26)) > 9) { b.key(p.cx < blk.x - 26 ? 'right' : 'left', true); b.key(p.cx < blk.x - 26 ? 'left' : 'right', false); }
          else { b.releaseAll(); this.phase = 1; this.pt = 0; }
        } else {                                                        // face right, strike, wait for the slide
          this.pt += dt;
          if (this.pt < 0.1) { b.key('right', true); }                  // face only: holding right walks the bot off the ledge
          else b.key('right', false);
          if (this.pt > 0.15 && this.pt < 0.25) b.press('attack');
          if (this.pt > 1.1 && Math.abs(blk.vx) < 1) { this.phase = 0; }
        }
        return false;
      },
    };
  }
  strikeSigil(btnId) {
    return {
      name: 'sigil ' + btnId, t: 0, tries: 0, pt: 0,
      update(b, dt) {
        this.t += dt; const btn = b.obj(btnId);
        if (!btn || btn.lit) { b.releaseAll(); return true; }
        if (this.tries >= 6 || this.t > 25) { b.releaseAll(); return true; }
        this.pt += dt; const p = b.L.player, d = btn.x - p.cx, tw = d > 0 ? 'right' : 'left';
        if (Math.abs(d) > 40) { b.key(tw, true); b.key(tw === 'left' ? 'right' : 'left', false); this.pt = 0; return false; }
        b.key(tw, true);
        if (this.pt > 0.12 && this.pt < 0.2 && p.y + p.h - btn.y > 40) b.jump(0.3);
        if (this.pt > 0.3) { b.press('attack'); this.tries++; this.pt = 0; }
        return false;
      },
    };
  }
  waitFor(cond, timeout = 12) {
    return { name: 'wait', t: 0, update(b, dt) { this.t += dt; return !!cond(b) || this.t > timeout; } };
  }
  visitRead(id, secs, stop = 30) {
    const o = this.obj(id);
    return o ? [this.walkTo(o.x - stop), this.interact(), this.waitDialog(secs)] : [];
  }

  // Guards: spacing fight. Death memory widens the spacing where a guard killed the bot.
  fightNear(untilFn = null, maxT = 30, name = 'fight') {
    return {
      name, t: 0, swing: -9, engaged: false,
      update(b, dt) {
        this.t += dt; const p = b.L.player;
        if (this.t > maxT) { b.releaseAll(); return true; }
        if (untilFn && untilFn(b.L)) { b.releaseAll(); return true; }
        const alive = b.L.enemies.filter((en) => !en.dead);
        const e = alive.find((en) => Math.abs(en.x - p.x) < 320 && Math.abs(en.y - p.y) < 80);
        if (!e) {
          if (!untilFn) { b.releaseAll(); return true; }
          // the condition is not met yet but nothing is in reach: go and find the fight
          // instead of standing in the dark waiting for a hundred seconds
          const tgt = alive.slice().sort((a, c) => Math.abs(a.x - p.x) - Math.abs(c.x - p.x))[0];
          if (tgt) {
            const dx = (tgt.x + tgt.w / 2) - p.cx;
            if (Math.abs(dx) > 30) {
              b.key(dx > 0 ? 'right' : 'left', true); b.key(dx > 0 ? 'left' : 'right', false);
              if (tgt.y < p.y - 40 && b.grounded() && this.t - this.swing > 0.7) { this.swing = this.t; b.jump(0.42); }
            } else b.releaseAll();
          } else b.releaseAll();
          return false;
        }
        this.engaged = true;
        const extra = b.deathsNear(p.cx, 200).some((d) => d.cause === 'enemy') ? 30 : 0;   // died here: fight more carefully
        const ecx = e.x + e.w / 2, dx = ecx - p.cx, adx = Math.abs(dx);
        const toward = dx > 0 ? 'right' : 'left', away = dx > 0 ? 'left' : 'right';
        if (e.state === 'wind' || e.state === 'lunge') {
          if (adx < 115 + extra) { b.key(away, true); b.key(toward, false); } else b.releaseAll();
        } else if (e.state === 'tired' || e.state === 'stagger') {
          if (adx > 70) { b.key(toward, true); b.key(away, false); }
          else if (adx < 52) { b.key(away, true); b.key(toward, false); }
          else { b.releaseAll(); if (this.t - this.swing > 0.38) { this.swing = this.t; b.key(toward, true); b.press('attack'); } }
        } else {
          if (adx < 90 + extra) { b.key(away, true); b.key(toward, false); }
          else if (adx > 150 + extra) { b.key(toward, true); b.key(away, false); }
          else b.releaseAll();
        }
        return false;
      },
    };
  }

  // The grand gate: answer the seal puzzle through the same overlay a player uses.
  solveGrandGate() {
    return {
      name: 'grand gate', t: 0, phase: 0,
      update(b, dt) {
        this.t += dt;
        if (b.L.gate.open) return true;
        if (this.t > 40) { b.game.ui.closePuzzle(); return true; }
        const pzl = document.getElementById('puzzle');
        if (this.phase === 0) {                                          // stand at the gate, open the puzzle
          const g = b.obj('grand_gate');
          if (g && Math.abs(b.L.player.cx - (g.x - 44)) > 10) { b.key(b.L.player.cx < g.x - 44 ? 'right' : 'left', true); return false; }
          b.releaseAll(); b.press('interact'); this.phase = 1; this.pt = 0;
        } else if (this.phase === 1) {
          if (pzl && !pzl.hidden) { this.phase = 2; this.pt = 0; } else if (this.t > 8) this.phase = 0;
        } else if (this.phase === 2) {
          this.pt = (this.pt || 0) + dt;
          const inp = pzl.querySelector('input.answer');
          if (inp && this.pt > 0.6 && !this._typed) {                    // type the answer like a person would
            this._typed = true;
            const ans = 'THE KEY IS THREE'; let i = 0;
            const tick = () => { if (i < ans.length) { inp.value += ans[i++]; inp.dispatchEvent(new Event('input', { bubbles: true })); setTimeout(tick, 90); } };
            tick();
          }
          if (this._typed && this.pt > 3) {
            const sub = pzl.querySelector('button.primary'); if (sub) sub.click();
            this.phase = 3; this.pt = 0;
          }
          // ring gate variant: turn the rings through the overlay's own buttons
          if (!inp && pzl.querySelector('.ring-stage-tag') && !this._ringBusy) {
            this._ringBusy = true;
            (async () => {
              try {
                const d = await b.game.api.openPuzzle('grand_gate');
                const st = d.ring.stage, pos = d.ring.positions.slice();
                const btns = [...pzl.querySelectorAll('button')];
                const ccw = btns.find((x) => x.textContent.includes('\u25C0'));
                const pull = btns.find((x) => x.textContent.includes('PULL THE LOCK'));
                for (const r of st.active) {
                  const k = (st.targets[r] - pos[r] + 26) % 26;
                  for (let n = 0; n < k; n++) { if (ccw) ccw.click(); await new Promise((res) => setTimeout(res, 110)); }
                }
                await new Promise((res) => setTimeout(res, 700));
                if (pull) pull.click();
              } catch (e) { /* fall through to the timeout */ }
              this._clicked = true;
            })();
          }
          if (this._clicked && this.pt > 8) { this.phase = 3; this.pt = 0; }
        } else if (this.phase === 3) {
          this.pt += dt;
          if (this.pt > 2.6) { b.game.ui.closePuzzle(); b.press('interact'); this.phase = 4; }
        } else if (this.phase === 4) { /* waiting on gate.open at the top */ }
        return false;
      },
    };
  }

  // The boss fight, played for real. Death memory raises the priority of whatever
  // attack killed the bot last time.
  fightBoss() {
    return {
      name: 'boss', t: 0, jumpCd: -9,
      update(b, dt) {
        this.t += dt; const L = b.L, p = L.player, bs = L.boss, A = L.arena;
        if (!(L.fight && L.fight.mode === 'fight') || !bs.alive || this.t > 300) { b.releaseAll(); return true; }
        const feet = p.y + p.h, grounded = b.grounded();
        // 1) punish window: the core is exposed
        if (bs.vulnerable && bs.state !== 'dying') {
          const tx = bs.x + (p.cx < bs.x ? -122 : 122);
          if (Math.abs(p.cx - tx) > 12) { b.key(p.cx < tx ? 'right' : 'left', true); b.key(p.cx < tx ? 'left' : 'right', false); }
          else { b.releaseAll(); b.key(bs.x > p.cx ? 'right' : 'left', true); b.press('attack'); }
          return false;
        }
        // 2) the slam roll bears down: hop over it (earlier if a slam killed the bot before)
        const slamFear = b.killedBy('slam') ? 235 : 185;
        if (bs.form === 'roll' && bs.visible && Math.abs(bs.x - p.cx) < slamFear && Math.abs(bs.x - p.cx) > 70 && feet >= A.floorY - 2 && grounded && this.t > this.jumpCd) {
          this.jumpCd = this.t + 0.8;
          const dirKey = bs.x > p.cx ? 'right' : 'left';                 // hop OVER the roll
          b.key(dirKey, true); b.key(dirKey === 'left' ? 'right' : 'left', false);
          b.jump(0.43); return false;
        }
        // 3) falling columns: stand in the safe gap (earlier if a cascade killed it before)
        if (bs.attack && bs.attack.kind === 'cascade' && (bs.attack.spawned > 0 || b.killedBy('cascade'))) {          const at = bs.attack, g = (at.g0 || 0) + (at.dir || 1) * Math.max(0, (at.spawned || 1) - 1);
          const tx = A.x0 + g * 96 + (at.gap || 2) * 96 / 2;
          if (Math.abs(p.cx - tx) > 14) { b.key(p.cx < tx ? 'right' : 'left', true); b.key(p.cx < tx ? 'left' : 'right', false); }
          else b.releaseAll();
          return false;
        }
        if (bs.columns && bs.columns.length) {
          const N = Math.floor(A.width / 96), busy = new Set(bs.columns.map((c) => c.col));
          let bestCol = -1, bestD = 1e9;
          for (let c = 0; c < N; c++) if (!busy.has(c)) { const d = Math.abs(A.x0 + c * 96 + 48 - p.cx); if (d < bestD) { bestD = d; bestCol = c; } }
          if (bestCol >= 0) {
            const tx = A.x0 + bestCol * 96 + 48;
            if (Math.abs(p.cx - tx) > 18) { b.key(p.cx < tx ? 'right' : 'left', true); b.key(p.cx < tx ? 'left' : 'right', false); } else b.releaseAll();
            return false;
          }
        }
        // 4) orb volleys: keep distance, sidestep anything coming close
        const orbFear = b.killedBy('volley') ? 90 : 60;
        const danger = (bs.orbs || []).find((o) => !o.friendly && Math.abs(o.x - p.cx) < orbFear && Math.abs(o.y - p.cy) < 70);
        if (danger) {
          b.key(danger.x > p.cx ? 'left' : 'right', true); b.key(danger.x > p.cx ? 'right' : 'left', false);
          if (grounded && Math.abs(danger.y - p.cy) < 36 && this.t > this.jumpCd) { this.jumpCd = this.t + 0.7; b.jump(0.38); }
          return false;
        }
        // 5) never get cornered: wall at the bot's back and the boss pressing in -> hop over it to the open side
        const dxB = bs.x - p.cx, adxB = Math.abs(dxB);
        const roomL = p.cx - A.x0, roomR = A.x0 + A.width - p.cx;
        const bossBetween = (roomL < 170 && dxB > 0) || (roomR < 170 && dxB < 0);
        const idleFear = b.killedBy('idle') ? 48 : 0;   // died to the boss's body before: keep a wider berth
        if ((adxB < 112 + idleFear || (bossBetween && adxB < 210)) && !bs.vulnerable) {
          if (bossBetween && grounded && this.t > this.jumpCd) {
            this.jumpCd = this.t + 1.2;
            const over = dxB > 0 ? 'right' : 'left';
            b.key(over, true); b.key(over === 'left' ? 'right' : 'left', false);
            b.jump(0.55); return false;
          }
          b.key(dxB > 0 ? 'left' : 'right', true); b.key(dxB > 0 ? 'right' : 'left', false); return false;
        }
        // 6) a passive boss: feint in close and back out - provoke an attack worth punishing
        if (bs.attack || bs.vulnerable) { this.feint = null; this.calm = 0; }
        else {
          this.calm = (this.calm || 0) + dt;
          if (this.calm > 3.5 && !this.feint) this.feint = 'in';
          if (this.feint === 'in') {
            if (adxB > 150) { b.key(dxB > 0 ? 'right' : 'left', true); b.key(dxB > 0 ? 'left' : 'right', false); return false; }
            this.feint = 'out'; this.calm = 0;
          }
          if (this.feint === 'out') {
            if (adxB < 290) { b.key(dxB > 0 ? 'left' : 'right', true); b.key(dxB > 0 ? 'right' : 'left', false); return false; }
            this.feint = null;
          }
        }
        const tx = (p.cx < bs.x && roomL < 380) ? p.cx : bs.x + (p.cx < bs.x ? -300 : 300);
        const cl = Math.max(A.x0 + 80, Math.min(A.x0 + A.width - 80, tx));
        if (Math.abs(p.cx - cl) > 40) { b.key(p.cx < cl ? 'right' : 'left', true); b.key(p.cx < cl ? 'left' : 'right', false); }
        else b.releaseAll();
        return false;
      },
    };
  }

  // ------------------------------------------------------------- the route (critical path, caesar)
  buildRoute() {
    const L = this.L, T = [];
    const push = (...t) => { for (const x of t.flat()) T.push(x); };
    // NOTE: there is no First Reach relic object in this level (verified in the object list); the
    // strike range is enough for every sigil without it. Route starts at the loft letter.
    // On a rebuild after death, finished segments drop out: the bot resumes, it does not re-tour.
    const got = (id) => { const z = this.obj(id); return !z || z.hidden || z.read || z.lit || z.opened || z.fixed; };
    if (!got('m2_a')) {
      push(this.reach(384, 320), this.reach(272, 256));                     // the loft
      push(this.visitRead('m2_a', 3.5, 8));
      push(this.reach(660, 448));                                           // back to the hall
    }
    const westDone = got('m1_a') && got('m1_b') && got('m4_key') && got('m2_c') && got('puz3_button') && got('m4_bot');
    if (!westDone) {
      push(this.walkTo(500), this.dropShaft(560), this.fightNear());        // west cistern
      push(this.reach(656, 960), this.fightNear());                         // the valve key first: the robot is useless without it
      if (!got('m4_bot')) {
        // the cellar, the intended way: drop through the open hatch, clear the guard room,
        // bring the robot its valve key, and climb back up the ledge-stair
        push(this.walkTo(230, 8, 960));
        push({ name: 'drop hatch', t: 0, update(b, dt) {
          this.t += dt; const p = b.L.player, feet = p.y + p.h;
          if (feet >= 1110 || this.t > 6) { b.releaseAll(); return true; }
          b.key('left', true); b.key('right', false); return false;
        } });
        push(this.walkTo(560, 24, 1120), this.fightNear((L) => L.missions && L.missions.s && L.missions.s.m1 && L.missions.s.m1.wave === 2, 60, 'clear cellar'));   // walk into the cellar (the wave only starts there), then six guards; the door opens when the last one falls
        push(this.reach(1050, 1120));
        push(this.visitRead('m4_bot', 4, 40));
        push(this.reach(272, 1056), this.reach(208, 992), this.reach(150, 960));
      } else {
        // robot fixed already: drop through the hatch and take the ledge-stair back (96px is too wide to jump)
        push(this.walkTo(230, 8, 960));
        push({ name: 'drop hatch', t: 0, update(b, dt) {
          this.t += dt; const p = b.L.player, feet = p.y + p.h;
          if (feet >= 1110 || this.t > 6) { b.releaseAll(); return true; }
          b.key('left', true); b.key('right', false); return false;
        } });
        push(this.reach(272, 1056), this.reach(208, 992), this.reach(150, 960));
      }
      push(this.reach(144, 960), this.reach(912, 960));
      // the Cistern Sluice (block step: shove, climb, strike the High Sigil)
      push(this.sluice('puz3', 1054, 1088, 832, 960));
      push(this.waitFor((b) => { const g = b.obj('puz3_gate'); return g && g.state && g.state.open; }));
      push(this.walkTo(1136, 8), this.waitFor((b) => b.L.player.y + b.L.player.h >= 950, 5));   // past the ledge edge so the bot drops into the vault
      push(this.visitRead('m2_c', 3.5, 26), this.reach(1232, 960));
      push(this.reach(1216, 896), this.reach(1088, 832), this.walkTo(560, 10), ...this.climbOut(528, 592));   // back over the sluice ledge via the return stair, then west shaft
    }
    // Gate of the First Turning (same block-step lesson, in the hall)
    push(this.sluice('puz1', 1022, 1056, 320, 448));
    push(this.waitFor((b) => { const g = b.obj('puz1_gate'); return g && g.state && g.state.open; }));
    push(this.walkTo(1120), this.waitFor((b) => b.L.player.y + b.L.player.h >= 440, 5));
    push(...this.restAt('caesar_mid'));
    if (!got('m1_c')) {
      push(this.walkTo(1400), this.dropShaft(1456), this.fightNear());      // east cistern
      push(this.reach(1680, 960));                                          // the last relic wakes six guards...
      push(this.fightNear(), this.fightNear());                             // ...and they must ALL fall before the climb (they knock the bot off the shaft)
      push(this.walkTo(1456, 10, 960), ...this.climbOut(1424, 1488));
    } else {
      // cistern done: the 96px mouth is too wide to jump, so ride it the designed way
      push(this.walkTo(1430, 10, 448), this.dropShaft(1456), ...this.climbOut(1424, 1488));
    }
    push(this.walkTo(1600), this.fightNear());                              // vestibule
    push(this.reach(1600, 384), this.reach(1712, 320));
    push(this.visitRead('m2_b', 3.5, 26));
    push(this.reach(1808, 448));
    push(this.visitRead('sign_gate', 3, 26));
    push(this.solveGrandGate());                                            // the Grand Gate seal
    push(this.waitFor((b) => b.L.gate.open, 15));
    push(...this.restAt('caesar_threshold'));
    // the portal gauntlet: shove the high block through the rings, then follow
    push(this.shoveBlock('puz2_block', 2186));   // climb the pit ledge and shove until the block's mass clears it and drops into the Low Ring
    push(this.waitFor((b) => { const b2 = b.L.blocks.find((bb) => bb.id === 'puz2_block'); return b2 && Math.abs(b2.vx) < 1 && Math.abs(b2.vy) < 1 && b2.onGround; }, 8));
    push(this.reach(1990, 448), this.walkTo(2140));
    push(this.waitFor((b) => b.L.player.x > 2240 || b.L.player.y + b.L.player.h > 500, 6));
    push(this.waitFor((b) => b.grounded(), 6));
    push(this.reach(2320, 480), this.reach(2352, 448));
    push({ name: 'onBlock2', sub: null, update(b, dt) { const b2 = b.L.blocks.find((bb) => bb.id === 'puz2_block'); if (!b2) return true; if (!this.sub) this.sub = b.reach(Math.min(b2.x + b2.w / 2, 2410), b2.y); return this.sub.update(b, dt); } });
    push(this.reach(2436, 320));
    push(this.visitRead('m3_archive', 5, 20));
    push(this.reach(2560, 448), this.walkTo(2630));                          // to the arena
    push(this.waitFor((b) => b.L.dialogue || (b.L.fight && b.L.fight.mode === 'fight'), 12));
    push({ name: 'intro', t: 0, update(b, dt) { this.t += dt; if (b.L.dialogue) { if (this.t > 1.9) { this.t = 0; b.press('interact'); } return false; } return true; } });
    push(this.waitFor((b) => b.L.fight && b.L.fight.mode === 'fight', 15));
    push(this.fightBoss());
    push(this.waitFor((b) => b.L.fight && (b.L.fight.mode === 'none' || b.L.fight.mode === 'victory'), 60));
    push({ name: 'exit', t: 0, update(b, dt) {                            // the Orrery Door
      this.t += dt; const ex = b.obj('caesar_exit');
      if (!ex || ex.hidden) return this.t > 30;
      if (Math.abs(b.L.player.cx - (ex.x - 26)) > 10) { b.key(b.L.player.cx < ex.x - 26 ? 'right' : 'left', true); return false; }
      b.releaseAll(); b.press('interact'); return b.game.mode === 'ending';
    } });
    this.tasks = T; this.cur = null; this.busy = null;
  }

  // ------------------------------------------------------------- per-step driver
  update(dt, inp, game) {
    this.inp = inp; this.game = game;
    this.clock += dt;
    this.noteDamage();
    const p = this.L.player;
    // a dialog can open mid-task (a letter, a sign, the arena intro): stop, turn its pages at a
    // reading pace, then resume the same task - never let movement tasks burn out against a textbox
    if (this.L.dialogue || game.mode === 'dialog') {   // game.mode: some overlays don't set L.dialogue
      this.releaseAll();
      if (this.fullJump > 0) { this.fullJump = 0; this.key('jump', false); }
      this.dlgT = (this.dlgT || 0) + dt;
      if (this.dlgT > 1.9) { this.dlgT = 0; this.press('interact'); }
      return;
    }
    this.dlgT = 0;
    // combat interrupt: a guard right on top of the bot during any movement task
    if (!this.busy && !(this.cur && /fight|boss/.test(this.cur.name))) {
      const e = this.L.enemies.find((en) => !en.dead && Math.abs(en.x - p.x) < 60 && Math.abs(en.y - p.y) < 70);
      if (e && this.cur && !/sigil|shove|gate|dialog|sluice|climb/.test(this.cur.name)) this.busy = this.fightNear();
    }
    // a recovery in progress owns the input until it finishes
    if (this.recover) { this.tickRecovery(dt); this.tail(dt); return; }
    let task = this.busy || this.cur;
    if (!task) { this.cur = task = this.tasks.shift() || null; if (!task) { this.done = true; this.releaseAll(); return; } }
    this.announce(this.intentOf(task.name));
    // stall watchdog: a movement task that stops moving gets a recovery instead of
    // another ten seconds of standing still
    const sig = Math.round(p.cx / 6) + ',' + Math.round((p.y + p.h) / 6);
    // a bot in the air is not stuck: hopping in place to climb a stair was being read as a stall,
    // and the recovery then fought the task for the input
    if (sig !== this.stuckKey || !this.grounded()) { this.stuckKey = sig; this.stuckT = 0; }
    else this.stuckT += dt;
    const stillOk = /^(wait|dialog|rested|intro|fight|fightBoss|clear cellar|grand gate)$/.test(String(task.name))
      || /^(sluice|mount|strike|shove)/.test(String(task.name));   // standing still to strike is not being stuck
    if (this.stuckT > 1.4 && !stillOk) { this.beginRecovery(task.name); this.tickRecovery(0); this.tail(dt); return; }
    if (task.update(this, dt)) {
      if (this.busy) this.busy = null;
      else { this.cur = null; }
      this.releaseAll();
    }
    this.tail(dt);
  }
  // held keys that must land after the task's own input: the jump hold, and the
  // down+jump that drops the bot through a one-way ledge
  tail(dt) {
    if (this.fullJump > 0) { this.fullJump -= dt; this.key('jump', true); if (this.fullJump <= 0) this.key('jump', false); }
    if (this.dropReq > 0) {
      this.dropReq -= dt; this.key('aimDown', true);
      if (!this.dropPressed) { this.dropPressed = true; this.press('jump'); }
      if (this.dropReq <= 0) { this.key('aimDown', false); this.dropPressed = false; }
    }
  }
}

// ===================================================================== install
export function installAgent(level, mode, game) {
  level.agentMode = mode;
  if (mode === 1) {
    level.boss.brain = new SmartBossBrain(level.boss);   // CipherBoss.update calls brain.frame itself
    level.toast('Guardian Mind: the guardian studies how you fight.', 4, 'hint');
  } else if (mode === 2) {
    level.bot = new BotPlayer(level);
    level.boss.controller = new BossController(level.boss, level);
    level.agentPreUpdate = (dt, input) => {
      if (level.fight && level.fight.mode === 'fight') level.boss.controller.readHuman(input);
      else clearHumanGameplay(input);
      level.bot.update(dt, input, game);
    };
    const rp = level.respawnPlayer.bind(level);
    level.respawnPlayer = () => { level.bot.onDeath(); rp(); };
    level.toast('The agent plays Zayd. When the guardian wakes, it answers to you.', 4.5, 'hint');
  }
}
