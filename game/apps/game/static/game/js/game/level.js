import { T, TILE } from '../engine/tilemap.js';
import { Particles } from '../engine/particles.js';
import { Camera } from '../engine/camera.js';
import { Timeline } from '../engine/timeline.js';
import { Rng } from '../engine/rng.js';
import { overlap, moveEntity } from '../engine/physics.js';
import { halveCurrentHp } from '../combat/rules.js';
import { Player } from '../entities/player.js';
import { Crawler, Floater, Robot, EmberCrawler, SlagBat } from '../entities/enemies.js';
import { CipherBoss } from '../entities/cipherBoss.js';
import { RandomAbilityScheduler } from '../combat/abilities.js';
import { REGION_DEFS } from '../world/regions.js';
import { SCRIPTS } from '../world/dialogue.js';
import { Missions } from './missions.js';
import { isAr } from '../i18n.js';
import { applyOp, dialEval, letter, mod26 } from '../combat/strikeOps.js';

import { view } from '../engine/view.js';
import { url } from '../engine/paths.js';
import { fx } from '../engine/fx.js';
export const VIEW_W = 960, VIEW_H = 540;
const padRect = (r, m) => ({ x: r.x - m, y: r.y - m, w: r.w + 2 * m, h: r.h + 2 * m });

// One playable region. `host` receives everything that must leave the scene:
//   openPuzzle(id) showSign(obj) saveCheckpoint(id) startBoss() abortBoss(token)
//   reportVictory(stats) showRegionComplete()
export class Level {
  constructor({ config, progress, audio, host, seed, regionId = 'caesar' }) {
    this.config = config; this.host = host; this.audio = audio; this.rid = regionId; this.isFinal = regionId === 'final';
    this.rng = new Rng(seed);
    this.def = REGION_DEFS[regionId];
    const region = this.def.build();
    this.region = region; this.map = region.map; this.arena = region.arena; this.objects = region.objects; this.theme = region.theme;
    this.barrierCol = region.barrierCol; this.gateCols = region.gateCols || null;
    for (const o of this.objects) if (o.type === 'checkpoint' && !o.name) o.name = (config.checkpoints[o.id] || {}).name || 'Glyph-rest';
    for (const o of this.objects) if (o.type === 'puzzle') { const m = (config.puzzles || []).find((q) => q.id === o.id); if (m) { o.name = m.title; o.mandatory = m.mandatory; } }
    this.particles = new Particles(); this.camera = new Camera(VIEW_W, VIEW_H); this.timeline = new Timeline();
    this.bounds = { w: this.map.widthPx, h: this.map.heightPx };
    this.env = { map: this.map, audio, particles: this.particles, camera: this.camera };
    this.player = new Player(config.player); this.env.player = this.player;
    this.bossId = this.isFinal ? 'final' : regionId;
    this.bossCfg = config.bosses[this.bossId];
    this.boss = new CipherBoss(this.bossCfg, this.arena, this.rng);
    this.boss.env = this.env;
    this.ability = this.makeAbility();
    this.toasts = []; this.time = 0; this.fade = 0; this.prompt = null; this.deathReport = null; this.endingShown = false;
    this.gate = this.isFinal ? { openT: 1, opening: false, open: true } : { openT: 0, opening: false, open: false };
    this.rooms = region.rooms || [];
    this.hallGates = this.objects.filter((o) => o.type === 'hallgate').map((o) => { o.state = { openT: 0, opening: false, open: false }; return o; });
    this.seen = new Uint8Array(this.map.cols * this.map.rows); this.shards = 0; this.shardTotal = this.objects.filter((o) => o.type === 'shard').length;
    this.mapOpen = false; this.lockGates = [];   // visible tile gates (cellar lock/door), filled by Missions
    this.blocks = this.objects.filter((o) => o.type === 'block').map((bo) => ({
      id: bo.id, x: bo.x - (bo.w || 40) / 2, y: bo.y - 64, w: bo.w || 40, h: 64, vx: 0, vy: 0,
      homeX: bo.x - (bo.w || 40) / 2, homeY: bo.y - 64, onGround: false, portalCd: 0 }));
    this.block = this.blocks[0] || null;
    this.portals = this.objects.filter((o) => o.type === 'portal');
    this.fight = { mode: 'none', token: null, stats: null, armoredHint: false };
    this.strike = null;
    this.exitActive = false; this.bossDefeated = false; this.reachFx = 0;
    this.dialogue = null; this.seenIntro = false;
    this.portraits = {};
    for (const [who, src] of Object.entries({ ZAYD: '/static/game/sprites/portraits/zayd.png', ALDEBARAN: '/static/game/sprites/portraits/aldebaran.png', ALGOL: '/static/game/sprites/portraits/algol.png' })) {
      const im = new Image(); im.src = url(src); this.portraits[who] = im;
    }
    const cpOk = (config.checkpoints[progress.checkpoint] || {}).region === regionId;
    this.checkpointId = cpOk ? progress.checkpoint : `${regionId}_start`;
    this.spawnEnemies();
    this.applyProgress(progress, false);
    this.missions = regionId === 'caesar' ? new Missions(this) : null;
    const cp = this.objects.find((o) => o.id === this.checkpointId) || this.objects.find((o) => o.type === 'checkpoint');
    this.player.respawn(cp.x, cp.y, true);
    this.camera.snapTo(this.player.cx, this.player.cy, this.bounds);
    audio.setMood(this.rid, { delay: 1.5 });
    this.toast(`${region.name}`, 3.2, 'region');
  }

  // Each guardian lends the player ONE automatic ability for its own fight. Timing and magnitude are random,
  // and the scheduler guarantees no overlap, exact durations and a clean stop() when the fight ends.
  makeAbility() {
    const a = this.bossCfg.ability, p = this.player, self = this;
    const base = { rng: this.rng, firstDelay: a.first_delay, interval: a.interval };
    const ring = () => {};   // user: no ring effect on the player when the boss-fight ability fires (was this.particles.ring at p.cx,p.cy)
    switch (a.type) {
      case 'heal': return new RandomAbilityScheduler({ ...base, duration: a.duration, magnitude: a.amount,
        onStart: (m) => {
          const got = p.heal(Math.max(1, Math.round(m)));
          this.audio.sfx('heal'); ring('#7ff0a0', 80);
          this.particles.burst(p.cx, p.cy - 10, 10, { color: '#7ff0a0', kind: 'glyph', speed: 80, gravity: -70, life: 0.9 });
          this.toast(got > 0 ? `${a.name} \u2014 restored ${got} health` : `${a.name} \u2014 you are already at full health`, 2.2, 'ability'); },
        onEnd: () => {} });
      case 'freeze': return new RandomAbilityScheduler({ ...base, phases: a.phases,
        onStart: () => { this.audio.sfx('ability'); ring('#9fd8ff', 130); },
        onPhase: (name) => {
          if (name === 'freeze') { this.boss.freeze(); this.toast(`${a.name} \u2014 the guardian is frozen!`, 2.6, 'ability'); }
          else { this.boss.endFreeze(); this.boss.openWindow(); this.toast('ATTACK WINDOW \u2014 it moves again, but every blow lands!', 3, 'ability'); }
        },
        onEnd: () => { this.boss.endFreeze(); this.boss.closeWindow(); this.audio.sfx('abilityEnd'); } });
      case 'damage': return new RandomAbilityScheduler({ ...base, duration: a.duration, magnitude: a.bonus_damage,
        onStart: (m) => { p.swordDamageBonus = Math.max(1, Math.round(m)); this.reachFx = 1; this.audio.sfx('ability'); ring('#ff9f5a');
          this.toast(`${a.name} \u2014 your sword bites deeper!`, 2.2, 'ability'); },
        onEnd: () => { p.swordDamageBonus = 0; this.audio.sfx('abilityEnd'); } });
      case 'halve': return new RandomAbilityScheduler({ ...base, duration: a.duration,
        onStart: () => {
          const r = this.boss.halve(halveCurrentHp); if (!r) return;
          this.audio.sfx('ability'); this.camera.shake(8, 0.5); this.particles.ring(this.boss.x, this.boss.y, '#ffe9a8', 220, 0.9);
          this.particles.burst(this.boss.x, this.boss.y, 22, { color: '#ffe9a8', kind: 'glyph', speed: 260, life: 1, gravity: 40 });
          this.toast(`${a.name}: ${r.before} \u2192 ${r.after} HP`, 3, 'ability'); },
        onEnd: () => {} });
      default: return new RandomAbilityScheduler({ ...base, duration: a.duration, onStart: () => {}, onEnd: () => {} });
    }
  }

  // what the HUD shows for the current ability
  abilityHud() {
    const a = this.bossCfg.ability, ab = this.ability;
    if (ab.state === 'idle') return null;
    let label = a.name.toUpperCase(), fraction = ab.remainingFraction, on = ab.active;
    if (a.type === 'freeze' && on) { label = ab.phaseName === 'freeze' ? 'TIME LOCK \u2014 FROZEN' : 'ATTACK WINDOW'; }
    if (!on) label = `${a.name}: dormant\u2026`;
    return { label, fraction, on };
  }

  spawnEnemies() {
    this.enemies = this.region.enemies.map((s) => (s.type === 'crawler' ? new Crawler(s) : s.type === 'robot' ? new Robot(s) : s.type === 'ember' ? new EmberCrawler(s) : s.type === 'bat' ? new SlagBat(s) : new Floater(s)));
    for (const b of (this.blocks || [])) this.resetBlock(b);
  }

  // ---- hall gates (block-step puzzles): how each one opens, shown to the player
  gateParts(g) {
    const pre = g.id.replace(/_gate$/, '');
    return { button: this.objects.find((o) => o.id === pre + '_button'), block: this.objects.find((o) => o.id === pre + '_block'), handle: this.objects.find((o) => o.id === pre + '_handle') };
  }
  gateHintText(g) {
    if (g.hint) return g.hint;
    return 'Sealed. Shove the Stone Block against the ledge with your sword, climb it, and strike the High Sigil on top. The Reset Lever returns the block.';
  }
  // The nearest unopened hall gate in this part of the palace, for the HUD hint.
  hallHint() {
    const p = this.player; let best = null;
    for (const g of this.hallGates) {
      if (g.state.open || g.state.opening) continue;
      const parts = this.gateParts(g); if (!parts.button) continue;
      const d = Math.hypot(g.x - p.cx, (g.y - 120) - p.cy);
      if (d < 900 && (!best || d < best.d)) best = { d, gate: g, button: parts.button, text: parts.button.lit ? '' : (g.hudHint || 'strike the High Sigil on the ledge') };
    }
    return best;
  }
  updateGateTouch(dt) {
    this.gateMsgCd = Math.max(0, (this.gateMsgCd || 0) - dt);
    if (this.gateMsgCd > 0) return;
    const p = this.player;
    for (const g of this.hallGates) {
      if (g.state.open || g.state.opening) continue;
      const r = g.rect, x0 = r.c0 * TILE - 10, x1 = (r.c1 + 1) * TILE + 10, y0 = r.r0 * TILE, y1 = (r.r1 + 1) * TILE;
      if (p.x + p.w > x0 && p.x < x1 && p.y + p.h > y0 && p.y < y1) { this.gateMsgCd = 5; this.toast(this.gateHintText(g), 5, 'hint'); return; }
    }
  }

  toast(text, dur = 2.5, kind = 'info') { this.toasts.push({ text, t: dur, max: dur, kind }); if (this.toasts.length > 4) this.toasts.shift(); }

  // ------------------------------------------------------------------ progress
  applyProgress(progress, animate = true) {
    this.progress = progress;
    const exit = this.objects.find((o) => o.type === 'exit');
    if (this.isFinal) { this.bossDefeated = progress.final.defeated; this.sealsLeft = 0; return; }
    const reg = progress.regions[this.rid];
    for (const o of this.objects) if (o.type === 'puzzle') o.solved = !!reg.puzzles.find((p) => p.id === o.id && p.solved);
    this.sealsLeft = reg.mandatory_total - reg.mandatory_solved;
    if (reg.gate_open && !this.gate.open && !this.gate.opening) {
      if (animate) { this.gate.opening = true; this.audio.sfx('gate'); this.camera.shake(5, 1.2); this.toast('A deep grinding echoes \u2014 the gate opens.', 4, 'good'); }
      else this.finishGate();
    }
    this.bossDefeated = reg.boss_defeated;
    if (this.bossDefeated && exit) { this.exitActive = true; exit.hidden = false; }
  }
  finishGate() {
    this.gate.open = true; this.gate.opening = false; this.gate.openT = 1;
    if (this.gateCols) this.map.fill(this.gateCols[0], 2, this.gateCols[1], 13, T.AIR);
  }

  // ------------------------------------------------------------------ update
  update(dt, input, canControl) {
    if (this.agentPreUpdate) this.agentPreUpdate(dt, input);   // agent.js: bot drives the player / human drives the boss (mode 2)
    if (input.consume('map') && canControl && !this.dialogue) { this.mapOpen = !this.mapOpen; this.audio.sfx('interact'); }
    if (this.mapOpen) { if (input.consume('pause')) this.mapOpen = false; this.updateExploration(); return; }
    if (input.consume('unstick') && canControl && !this.dialogue && this.fight.mode === 'none') this.unstick();
    this.time += dt;
    this.timeline.tick(dt);
    this.updateToasts(dt);
    const p = this.player, boss = this.boss;

    if (this.gate.opening) { this.gate.openT = Math.min(1, this.gate.openT + dt / 2.6); if (this.gate.openT >= 1) this.finishGate(); }
    this.updateProps(dt);
    this.updateVents(dt);
    this.updateGateTouch(dt);
    this.updateExploration();
    if (this.missions) { this.missions.update(dt); this.missions.onInput(input); }
    if (this.reachFx > 0) this.reachFx = Math.max(0, this.reachFx - dt * 2);

    const interact = input.consume('interact');
    if (this._duck !== !!this.dialogue) { this._duck = !!this.dialogue; if (this.audio.setDuck) this.audio.setDuck(this._duck); }
    if (this.dialogue) {
      const attackPress = input.consume('attack');   // only eaten while a scene plays - outside one, the press belongs to the player
      const d = this.dialogue, line = d.lines[d.idx];
      if (input.consume('pause') || input.consume('help')) { this.dialogue = null; this.stopVoice(); this.startFight(); }
      else {
        d.chars += dt * 34;
        if ((interact || attackPress) && canControl) {
          if (d.chars < line.text.length) d.chars = line.text.length;
          else if (d.idx < d.lines.length - 1) { d.idx++; d.chars = 0; this.audio.sfx('interact'); this.playVoice(d.idx); }
          else { this.dialogue = null; this.stopVoice(); this.audio.sfx('bossRoar'); this.startFight(); }
        }
      }
      this.particles.update(dt);
      this.camera.follow(this.player.cx, this.player.cy, dt, this.bounds);
      return;
    }
    if (input.consume('help') && canControl && this.strike) this.host.openPuzzle(this.strike.puzzle.id);
    if (this.strike) for (const c of this.strike.crystals) { c.pulse = Math.max(0, c.pulse - dt * 3); c.err = Math.max(0, c.err - dt); }
    p.update(dt, input, this.env, canControl && this.fight.mode !== 'starting');
    if (!p.dead && p.y > this.bounds.h + 24) p.fellIntoPit(this.env);

    if (!p.dead) {
      if (interact && canControl) this.tryInteract();
      this.updateEnemies(dt);
      this.checkSword();
      this.updateBossFight(dt);
      this.checkBossTrigger();
    }
    boss.update(dt, p);
    this.handleBossEvents();
    this.ability.tick(dt);
    this.updateDeath(dt);
    this.updatePrompt();

    this.particles.update(dt);
    if (this.fight.mode === 'fight' || this.fight.mode === 'victory') this.camera.lockX = this.arena.x0; else this.camera.lockX = null;
    this.camera.follow(p.cx, p.cy, dt, this.bounds);
  }

  updateToasts(dt) {
    if (this.bossCard) { this.bossCard.t += dt; if (this.bossCard.t >= this.bossCard.max) this.bossCard = null; } for (const t of this.toasts) t.t -= dt; this.toasts = this.toasts.filter((t) => t.t > 0); }

  // ------------------------------------------------------------------ physics props (Zone 1 puzzle 1)
  // Steam vents (Zone 2): stepping on one launches the knight. Standing still gives about 4 tiles of height;
  // a run-up adds speed (vy = -(800 + 1.2 * |vx|), vx capped at the walk speed), so the high ledges need momentum.
  updateVents(dt) {
    const p = this.player; if (!this.vents) this.vents = this.objects.filter((o) => o.type === 'vent');
    for (const v of this.vents) {
      v.fireT = Math.max(0, (v.fireT || 0) - dt); v.cd = Math.max(0, (v.cd || 0) - dt);
      if (p.dead || v.cd > 0 || !p.onGround) continue;
      if (Math.abs(p.cx - v.x) < 30 && Math.abs((p.y + p.h) - v.y) < 10) {
        p.vy = -(800 + Math.min(Math.abs(p.vx), 250) * 1.2); p.onGround = false; p.cutDone = true; p.coyote = 0; p.airT = 0.2; p.animGround = false;
        v.cd = 0.45; v.fireT = 0.55; this.audio.sfx('gate'); this.camera.shake(2, 0.12);
        this.particles.burst(v.x, v.y - 8, 14, { color: '#e8e0d6', speed: 150, life: 0.7, gravity: -60, size: 3 });
        this.particles.burst(v.x, v.y - 8, 6, { color: '#ff9a3c', speed: 200, life: 0.4, gravity: -40, size: 2 });
      }
    }
  }

  updateProps(dt) {
    for (const o of this.hallGates) {
      const g = o.state; if (!g.opening) continue;
      g.openT = Math.min(1, g.openT + dt / 1.8);
      if (g.openT >= 1) { g.open = true; g.opening = false; const r = o.rect; this.map.fill(r.c0, r.r0, r.c1, r.r1, T.AIR); }
    }
    const p = this.player;
    p.portalCd = Math.max(0, (p.portalCd || 0) - dt);
    for (const b of this.blocks) {
      b.portalCd = Math.max(0, b.portalCd - dt);
      if (b.y > this.bounds.h + 40) this.resetBlock(b);
      b.vy = Math.min(b.vy + this.config.player.gravity * dt, 900);
      if (b.onGround) b.vx = Math.abs(b.vx) < 1 ? 0 : b.vx - Math.sign(b.vx) * Math.min(Math.abs(b.vx), 900 * dt);
      moveEntity(b, this.map, dt);
      // the player is a wall to the block (never a sandwich) - but a rider is not a sandwich:
      // feet at or above the top face mean the player is standing on it, not lodged in its side
      if (overlap(b, p) && p.y + p.h > b.y + 6) {
        if (b.vx > 0) b.x = p.x - b.w; else if (b.vx < 0) b.x = p.x + p.w;
        else {            // the block never gives way to the body: the PLAYER is pushed out instead
          if (p.cx < b.x + b.w / 2) p.x = b.x - p.w; else p.x = b.x + b.w;
        }
        b.vx = 0;
      }
      // standing on the block
      if (p.vy >= 0 && p.x + p.w > b.x + 2 && p.x < b.x + b.w - 2) {
        const feet = p.y + p.h, top = b.y;
        if (feet >= top && feet <= top + Math.max(10, p.vy * dt + 6)) { p.y = top - p.h; p.vy = 0; p.onGround = true; p.airT = 0; p.animGround = true; }   // the block resolves AFTER player.update chose its animation: keep the standing pose in step
      }
    }
    this.checkPortals(p);
    for (const b of this.blocks) this.checkPortals(b);
  }

  resetBlock(b) { b.x = b.homeX; b.y = b.homeY; b.vx = 0; b.vy = 0; b.portalCd = 0; }

  // Reveal the map around the player, collect Glyph Shards by walking into them.
  updateExploration() {
    const p = this.player, m = this.map, pc = Math.floor(p.cx / TILE), pr = Math.floor(p.cy / TILE);
    for (let r = Math.max(0, pr - 6); r <= Math.min(m.rows - 1, pr + 6); r++) for (let c = Math.max(0, pc - 9); c <= Math.min(m.cols - 1, pc + 9); c++) this.seen[r * m.cols + c] = 1;
    for (const o of this.objects) {
      if (o.type !== 'shard' || o.hidden) continue;
      if (Math.abs(p.cx - o.x) < 26 && Math.abs(p.cy - (o.y - 30)) < 44) {
        o.hidden = true; this.shards++; this.audio.sfx('checkpoint');
        this.particles.burst(o.x, o.y - 30, 18, { color: '#8fe8ff', kind: 'glyph', speed: 140, gravity: -50, life: 1 });
        this.toast(`Glyph Shard ${this.shards} / ${this.shardTotal}`, 2.6, 'good');
      }
    }
  }

  // "Stuck?" - return to the last glyph-rest for free. Props reset too, so no puzzle is ever lost.
  unstick() {
    const p = this.player, cp = this.objects.find((o) => o.id === this.checkpointId) || this.objects.find((o) => o.type === 'checkpoint');
    p.respawn(cp.x, cp.y, true); this.camera.snapTo(p.cx, p.cy, this.bounds);
    for (const b of this.blocks) this.resetBlock(b);
    this.toast('Back at the last glyph-rest.', 2.2);
  }

  // Twin rings: whatever enters one leaves its twin at the SAME speed, along the twin's face.
  checkPortals(e) {
    if (!this.portals.length || (e.portalCd || 0) > 0 || e.dead) return;
    for (const pt of this.portals) {
      if (!overlap(e, { x: pt.rx, y: pt.ry, w: pt.rw, h: pt.rh })) continue;
      const twin = this.portals.find((q) => q.id === pt.pair);
      if (!twin) return;
      const speed = Math.hypot(e.vx, e.vy);
      if (speed < 60) return;                       // stepping gently onto a ring does not fling
      const nx = twin.nx || 0, ny = twin.ny || 0;
      e.x = twin.x + nx * (twin.rw + e.w / 2 + 4) - e.w / 2;
      e.y = twin.y + ny * (twin.rh + e.h / 2 + 4) - e.h / 2;
      e.vx = nx * speed; e.vy = ny * speed;
      e.portalCd = 0.6;
      this.audio.sfx('ability');
      this.particles.ring(twin.x, twin.y, twin.hue === 'amber' ? '#f2b45a' : '#7fe0d0', 46, 0.45);
      this.particles.burst(pt.x, pt.y - 8, 8, { color: '#7fe0d0', kind: 'glyph', speed: 90, gravity: -30, life: 0.6 });
      if (e === this.player && this.missions && this.missions.portalCrossed) this.missions.portalCrossed();
      return;
    }
  }

  // The unsolved mandatory cipher gate ("the seal"), or null. Used by the HUD marker and the map.
  sealTarget() { return this.objects.find((o) => o.type === 'puzzle' && o.mandatory && !o.solved) || null; }

  updateEnemies(dt) {
    const p = this.player;
    for (const e of this.enemies) {
      if (e.dead && e.state !== 'dying') {                        // every enemy gets a short death beat, not an instant vanish
        if (e._dstarted) continue;
        e._dstarted = true; e.state = 'dying'; e.dyingT = 0; e.vx = 0; e.kbT = 0;
      }
      if (e.state === 'dying' && e.type !== 'robot') {            // robot runs its own dying branch inside update()
        e.dyingT = (e.dyingT || 0) + dt;
        e.flash = Math.max(0, e.flash - dt);
        e.vx *= 0.86;
        e.vy = Math.min((e.vy || 0) + 1800 * dt, 900);            // flyers drop out of the air
        moveEntity(e, this.map, dt);
      } else e.update(dt, this.env);
      if (!e.dead && overlap(p, e)) p.takeDamage(e.contact, e.x + e.w / 2, this.env);
    }
    this.corpses = (this.corpses || []).filter((c) => (c.t += dt) < 5.7);
    for (const e of this.enemies) if (e.dead && e.type === 'robot' && e.state === 'dying' && (e.dyingT || 0) >= 0.75 && !e._corpsed && e.y < this.bounds.h) {
      e._corpsed = true;
      this.corpses.push({ x: e.x + e.w / 2, y: e.y + e.h, dir: e.kbDir || e.dir || 1, t: 0 });
    }
    this.enemies = this.enemies.filter((e) => {
      if (!e.dead) return true;
      if (e.state !== 'dying') return false;
      return (e.dyingT || 0) < (e.type === 'robot' ? 0.75 : 0.95);
    });
  }

  checkSword() {
    const p = this.player, rect = p.swordRect();
    if (!rect) return;
    const sw = p.swing, boss = this.boss;
    for (const e of this.enemies) {
      if (!e.dead && !sw.hit.has(e) && overlap(rect, e)) {
        sw.hit.add(e); e.hurt(sw.damage, p.cx, this.env); this.audio.sfx('hit'); this.camera.shake(2, 0.1); fx.hitStop(e.dead ? 0.085 : 0.05);
      }
    }
    if (this.missions) this.missions.onSwing(rect);
    for (const b of this.blocks) {
      if (sw.hit.has(b) || !overlap(rect, b)) continue;
      sw.hit.add(b);
      const wandering = true;   // any blade can shove the Stone Block (no ability needed)
      if (wandering) {
        b.vx = p.facing * 320; this.audio.sfx('hit'); this.camera.shake(2.5, 0.12);
        this.particles.burst(b.x + b.w / 2, b.y + 20, 8, { color: '#b7a98f', speed: 160, life: 0.4, size: 2 });
      } else {
        this.audio.sfx('clink');
        if (!this.blockHintShown) { this.blockHintShown = true; this.toast('The block barely stirs \u2014 only a wandering blade could shove it.', 3.2, 'hint'); }
      }
    }
    for (const btn of this.objects) {
      if (btn.type !== 'button' || btn.lit) continue;
      const gate = this.hallGates.find((g) => g.id === btn.opens);
      const sigilBox = { x: btn.x - 14, y: btn.y - 14, w: 28, h: 28 };
      if (!gate || gate.state.open || gate.state.opening || !(overlap(rect, sigilBox) || overlap({ x: p.x, y: p.y, w: p.w, h: p.h }, sigilBox))) continue;
      btn.lit = true; gate.state.opening = true;
      this.audio.sfx('gate'); this.camera.shake(4, 0.4);
      this.particles.burst(btn.x, btn.y, 16, { color: '#8fe8ff', kind: 'glyph', speed: 120, gravity: -40, life: 0.8 });
      this.toast((btn.name || 'The Sigil') + ' flares \u2014 a gate grinds open.', 3.5, 'good');
    }
    if (this.strike) this.strikeCrystals(rect, sw);
    if (boss.alive && boss.visible && boss.state !== 'intro' && !sw.hit.has(boss) && overlap(rect, padRect(boss.rect(), 14))) {
      sw.hit.add(boss);
      const r = boss.hurt(sw.damage);
      const bx = Math.max(rect.x, Math.min(boss.x, rect.x + rect.w)), by = boss.y;
      if (r.applied > 0) {
        this.fight.stats && (this.fight.stats.hits += 1);
        this.audio.sfx('hit'); this.camera.shake(4, 0.12); fx.hitStop(0.07);
        this.particles.burst(bx, by, 10, { color: '#ffd98a', speed: 240, life: 0.45 });
      } else {
        this.audio.sfx('clink'); this.particles.burst(bx, by, 6, { color: '#cfe3ff', speed: 200, life: 0.25, size: 2 });
        if (!this.fight.armoredHint) { this.fight.armoredHint = true; this.toast('Armored! Strike when the core glows after its attack.', 3.2, 'hint'); }
      }
    }
  }

  // ------------------------------------------------------------------ interaction
  nearestObject() {
    const p = this.player;
    let best = null, bd = 1e9;
    for (const o of this.objects) {
      if (o.hidden) continue;
      if (['block', 'button', 'hallgate', 'portal', 'aportal', 'mpick', 'shard', 'vent'].includes(o.type)) continue;
      const reach = o.type === 'gate' ? 90 : 48;
      const dx = Math.abs(p.cx - o.x), dy = Math.abs((p.y + p.h) - o.y);
      if (dx < reach && dy < 70 && dx < bd) { best = o; bd = dx; }
    }
    return best;
  }

  updatePrompt() {
    if (this.strike && !this.player.dead && this.inStrikeArea()) { this.prompt = { text: 'E \u2014 Submit crystals   \u00b7   Q \u2014 clue', x: this.player.cx, y: this.player.y - 46 }; return; }
    if (this.player.dead || ['starting', 'fight', 'victory'].includes(this.fight.mode)) {
      this.prompt = this.fight.mode === 'victory' && !this.player.dead ? this.exitPrompt() : null; return;
    }
    const o = this.nearestObject();
    if (!o) { this.prompt = null; return; }
    if (o.prompt) { this.prompt = { text: `E  \u2014  ${o.prompt}`, x: o.x, y: o.y - 96 }; return; }
    const verb = { checkpoint: 'Rest at', sign: 'Read', puzzle: o.solved ? 'Revisit' : 'Examine', gate: 'Examine', exit: 'Enter', relic: 'Take', handle: 'Pull' }[o.type];
    this.prompt = { text: `E  \u2014  ${verb} ${o.name}`, x: o.x, y: o.y - (o.type === 'gate' ? 230 : 96) };
  }
  drawDialogue(ctx) {
    const d = this.dialogue; if (!d) return;
    const line = d.lines[d.idx], arOn = isAr() && !!line.ar;
    const full = arOn ? line.ar : line.text, n = Math.floor(d.chars);
    // Arabic letters change shape when cut mid-word, so reveal whole words only
    let shown = full.slice(0, n);
    if (arOn && n < full.length) { const sp = shown.lastIndexOf(' '); shown = sp > 0 ? shown.slice(0, sp + 1) : ''; }
    const wrap = (txt, maxW) => { const out = []; let row = ''; for (const wd of txt.split(' ')) { if (ctx.measureText(row + ' ' + wd).width > maxW) { out.push(row); row = wd; } else row = row ? row + ' ' + wd : wd; } out.push(row); return out; };
    ctx.save();
    ctx.font = arOn ? '17px "Noto Sans Arabic","Segoe UI",Tahoma,sans-serif' : '16px monospace';
    const rows = wrap(shown, view.w - 190);
    const H = 78 + rows.length * (arOn ? 26 : 24);
    const isZayd = line.who === 'ZAYD';
    const top = isZayd ? 540 - H : 64;             // Zayd answers from the bottom bar; every other speaker talks from the top
    ctx.fillStyle = 'rgba(8,6,18,0.86)'; ctx.fillRect(0, top, view.w, H);
    ctx.fillStyle = 'rgba(200,170,100,0.35)'; ctx.fillRect(0, isZayd ? top : top + H - 2, view.w, 2);
    const img = this.portraits && this.portraits[line.who];
    const px0 = 28, py0 = top + (H - 52) / 2;
    if (img && img.complete && img.naturalWidth) {
      ctx.save(); ctx.beginPath(); ctx.arc(px0 + 26, py0 + 26, 26, 0, 7); ctx.clip();
      ctx.drawImage(img, px0, py0, 52, 52); ctx.restore();
      ctx.strokeStyle = line.color; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(px0 + 26, py0 + 26, 26, 0, 7); ctx.stroke();
    }
    const tx = px0 + 64;
    ctx.font = 'bold 15px monospace'; ctx.textAlign = 'left';
    const chipW = ctx.measureText(line.who).width + 22;
    ctx.fillStyle = 'rgba(20,14,36,0.95)'; ctx.fillRect(tx, top + 10, chipW, 26);
    ctx.strokeStyle = line.color; ctx.lineWidth = 1.5; ctx.strokeRect(tx, top + 10, chipW, 26);
    ctx.fillStyle = line.color; ctx.fillText(line.who, tx + 11, top + 28);
    ctx.font = arOn ? '17px "Noto Sans Arabic","Segoe UI",Tahoma,sans-serif' : '16px monospace';
    ctx.fillStyle = arOn ? '#f2d28a' : '#e8e2d0'; let y = top + 62;
    if (arOn) { ctx.direction = 'rtl'; ctx.textAlign = 'right'; for (const r of rows) { ctx.fillText(r, view.w - 40, y); y += 26; } ctx.direction = 'ltr'; }
    else for (const r of rows) { ctx.fillText(r, tx, y); y += 24; }
    ctx.font = '12px monospace'; ctx.fillStyle = 'rgba(232,226,208,0.55)'; ctx.textAlign = 'right';
    ctx.fillText('E / J \u2014 next      Q / Esc \u2014 skip', 930, isZayd ? 540 - 12 : top + H - 12);
    ctx.restore();
  }

  exitPrompt() { const o = this.objects.find((x) => x.type === 'exit'); return o && Math.abs(this.player.cx - o.x) < 60 ? { text: 'E  \u2014  Enter Orrery Door', x: o.x, y: o.y - 100 } : null; }

  tryInteract() {
    if (this.strike && this.inStrikeArea()) { this.submitStrike(); return; }
    const o = this.nearestObject();
    if (!o) return;
    const p = this.player;
    switch (o.type) {
      case 'checkpoint':
        p.hp = p.maxHp; this.checkpointId = o.id; this.spawnEnemies();
        this.audio.sfx('checkpoint'); this.particles.burst(o.x, o.y - 40, 18, { color: '#f2b45a', kind: 'glyph', speed: 120, gravity: -60, life: 1.1 });
        this.toast(`Glyph-rest: ${o.name}`, 2.4, 'good'); this.host.saveCheckpoint(o.id); break;
      case 'sign': this.audio.sfx('interact'); this.host.showSign(o); break;
      case 'puzzle':
        p.interactT = 0.45; p.facing = o.x >= p.cx ? 1 : -1; this.audio.sfx('interact');
        this.particles.burst(o.x, o.y - 50, 10, { color: '#7fe0d0', kind: 'glyph', speed: 90, gravity: -40, life: 0.8 });
        this.timeline.after(0.4, () => this.host.openPuzzle(o.id)); break;
      case 'gate':
        this.audio.sfx('interact');
        if (this.gate.open || this.gate.opening) this.toast('The gate stands open.', 2.5);
        else this.toast(this.sealsLeft === 1 ? 'The gate stays sealed: one seal remains unbroken.' : `The gate stays sealed: ${this.sealsLeft} seals remain unbroken.`, 3.2, 'hint');
        break;
      case 'handle': {
        const tb = this.blocks.find((b) => b.id === o.target) || this.block;
        if (tb) {
          this.resetBlock(tb);
          this.audio.sfx('interact'); this.camera.shake(1.5, 0.1);
          this.particles.burst(o.x, o.y - 30, 8, { color: '#f2b45a', kind: 'glyph', speed: 90, gravity: -40, life: 0.7 });
          this.toast('The block grinds back to its cradle.', 2.5);
        }
        break;
      }
      case 'exit': this.host.showRegionComplete(this.rid); break;
      default: if (this.missions) this.missions.interact(o); break;
    }
  }

  // ------------------------------------------------------------------ crystal-striking puzzles
  // The player answers by striking letter crystals with the sword. Striking from the left moves a letter
  // FORWARD (+1), from the right BACKWARD (-1), wrapping Z<->A. The server still validates the answer.
  startStrike({ puzzle, stage }) {
    const obj = this.objects.find((o) => o.id === puzzle.id); if (!obj) return;
    const sk = stage.input.strike, dl = stage.input.dial, spacing = 90;
    let crystals, mode, hud, goal = null, op = { type: 'add' };
    if (dl) {                                           // key-finding by dialling numbers (multiplier a, shift b)
      mode = 'dial'; hud = dl.hud;
      const labels = dl.type === 'affine' ? ['a', 'b'] : ['a'], starts = dl.type === 'affine' ? [1, 0] : [1];
      crystals = labels.map((label, i) => ({ x: obj.x - 80 - (labels.length - 1 - i) * spacing, y: obj.y, label, start: starts[i], v: starts[i], pulse: 0, err: 0, dir: 0 }));
    } else {
      const key = stage.kind === 'number'; mode = key ? 'key' : 'word'; hud = sk.hud; op = sk.op || op;
      goal = sk.goal ? sk.goal.charCodeAt(0) - 65 : null;
      const letters = key ? [sk.start] : [...sk.start], n = letters.length;
      crystals = letters.map((ch, i) => {
        const v = ch.charCodeAt(0) - 65;
        return { x: obj.x - 80 - (n - 1 - i) * spacing, y: obj.y, start: v, v, pulse: 0, err: 0, dir: 0 };
      });
    }
    this.strike = { puzzle, stage, obj, mode, op, dial: dl || null, crystals, hud, goal, busy: false };
    this.toast('Strike the crystals with your sword, then press E.', 3.5, 'hint');
  }
  inStrikeArea() {
    const S = this.strike, xs = S.crystals.map((c) => c.x), p = this.player;
    return p.cx > Math.min(...xs) - 90 && p.cx < S.obj.x + 70 && Math.abs(p.y + p.h - S.obj.y) < 70;
  }
  strikeCrystals(rect, sw) {
    const p = this.player;
    for (const c of this.strike.crystals) {
      if (sw.hit.has(c) || !overlap(rect, { x: c.x - 17, y: c.y - 56, w: 34, h: 44 })) continue;
      sw.hit.add(c);
      const step = p.facing >= 0 ? 1 : -1, S = this.strike;
      c.v = (S.mode === 'word') ? applyOp(S.op, c.v, step) : mod26(c.v + step);   // word crystals use the puzzle's op; key/dial crystals count +-1
      c.pulse = 1; c.dir = step; c.err = 0;
      this.audio.sfx('interact'); this.camera.shake(1.5, 0.08);
      this.particles.burst(c.x, c.y - 38, 6, { color: '#7fe0d0', kind: 'glyph', speed: 90, gravity: -30, life: 0.5 });
    }
  }
  strikeAnswer() {
    const S = this.strike, cs = S.crystals;
    if (S.mode === 'dial') return S.dial.type === 'affine' ? `${cs[0].v},${cs[1].v}` : cs[0].v;
    if (S.mode === 'key') return (cs[0].v - cs[0].start + 26) % 26;
    return cs.map((c) => letter(c.v)).join('');
  }
  // lines for the on-screen helper card
  strikeLines() {
    const S = this.strike;
    if (S.mode === 'dial') {
      const [ca, cb] = S.crystals, a = ca.v, b = cb ? cb.v : 0;
      return S.dial.examples.map((e) => { const got = dialEval(S.dial.type, a, b, e.plain.charCodeAt(0) - 65), ok = letter(got) === e.cipher;
        return `${e.plain} \u2192 ${letter(got)}   (goal ${e.cipher})  ${ok ? '\u2713' : '\u2717'}`; }).concat([S.dial.type === 'affine' ? `a = ${a}, b = ${b}` : `multiplier a = ${a}`]);
    }
    return [S.mode === 'key' ? `steps so far: ${this.strikeAnswer()}` : `crystals now: ${this.strikeAnswer()}`];
  }
  submitStrike() {
    const S = this.strike; if (!S || S.busy) return;
    const answer = this.strikeAnswer();
    if (S.mode === 'key' && answer === 0) { this.toast('Strike the crystal first \u2014 it has not changed yet.', 2.5, 'hint'); return; }
    S.busy = true; this.audio.sfx('interact');
    this.host.submitStrike(S.puzzle, answer).then((res) => {
      S.busy = false;
      if (res.correct) { this.strike = null; return; }
      for (const c of S.crystals) c.err = 0.8;
      this.toast(res.feedback, 4, 'hint');
    }).catch((e) => { S.busy = false; this.toast(e.message || 'Could not reach the server.', 3.5, 'hint'); });
  }

  // ------------------------------------------------------------------ boss fight flow
  checkBossTrigger() {
    const f = this.fight;
    if (f.mode !== 'none' || this.bossDefeated || !this.gate.open) return;
    if (this.isFinal && !this.progress.final.can_challenge) return;
    if (f.retryAt && this.time < f.retryAt) return;
    if (this.player.cx > this.region.boss.triggerX) this.startFight();
  }

  playVoice(idx) {
    this.stopVoice();
    try {
      const a = new Audio(url(`/static/game/audio/vo/${this.rid}_intro_${idx}.m4a`));
      a.volume = this.audio.muted ? 0 : Math.min(1, this.audio.volume * 1.4);   // voice follows the mute button and volume slider
      a.onerror = () => {}; this._vo = a;
      const pr = a.play(); if (pr) pr.catch(() => {});
    } catch (e) {}
  }
  stopVoice() { if (this._vo) { try { this._vo.pause(); } catch (e) {} this._vo = null; } }

  startFight() {
    this.fight.mode = 'starting';
    const script = SCRIPTS[this.rid + '_intro'];
    if (script && !this.seenIntro) {
      this.seenIntro = true;
      this.audio.sfx('bossRoar'); this.camera.shake(4, 0.5);
      this.dialogue = { lines: script, idx: 0, chars: 0 };
      this.playVoice(0);
      return;
    }
    this.host.startBoss().then((token) => {
      if (this.fight.mode !== 'starting') return;
      this.fight = { mode: 'fight', token, stats: { hits: 0, time: 0 }, armoredHint: false };
      this.map.fill(this.barrierCol, 2, this.barrierCol, 13, T.BARRIER);
      this.audio.sfx('gate'); this.audio.setMood('boss:' + this.rid); this.camera.shake(6, 0.6);
      this.boss.begin();
      this.bossCard = { t: 0, max: 4.2 };
    }).catch(() => {
      this.fight = { mode: 'none', retryAt: this.time + 3 };
      this.toast('The arena would not open (connection problem). Step back and try again.', 3.5, 'hint');
      this.player.x -= 70;
    });
  }

  updateBossFight(dt) {
    if (this.fight.mode === 'fight' && this.fight.stats) this.fight.stats.time += dt;
    const b = this.boss;
    if (this.fight.mode !== 'fight' || !b.alive || !b.visible || b.state === 'intro') return;
    const p = this.player, body = b.bodyRect();
    if (!overlap(p, body)) return;
    if (b.contactActive()) p.takeDamage(b.contactDamage(), b.x, this.env);
    // The guardian's body is solid: the knight can never stand inside it. The shove is sideways only,
    // so floors and jumps stay authoritative and a pushed knight lands on his feet again.
    if (!p.dead && !(p.invuln > 0)) {   // while the knight is in his hit i-frames he slips through the body, so a corner is never a trap
      // Never pin the knight between the body and the arena wall: if the shove has no room, the guardian gives ground instead.
      const A = this.arena, minX = A.x0 + 6, maxX = A.x0 + A.width - 6;
      if (p.cx < b.x && body.x - p.w < minX + 56) { b.x += minX + 56 - (body.x - p.w); }
      else if (p.cx >= b.x && body.x + body.w + p.w > maxX - 56) { b.x -= (body.x + body.w + p.w) - (maxX - 56); }
      Object.assign(body, b.bodyRect());
      if (p.cx < b.x) { p.x = body.x - p.w; if (p.vx > 0) p.vx = 0; }
      else { p.x = body.x + body.w; if (p.vx < 0) p.vx = 0; }
    }
  }

  handleBossEvents() {
    const b = this.boss, a = this.audio;
    for (const ev of b.drainEvents()) {
      switch (ev.type) {
        case 'roar': a.sfx('bossRoar'); this.camera.shake(8, 0.9); break;
        case 'fightStart': this.ability.start(); this.toast('Strike when the core glows.', 3, 'hint'); break;
        case 'telegraph': a.sfx('telegraph'); break;
        case 'slamStart': a.sfx('bossRoar'); break;
        case 'slamEnd': a.sfx('slam'); this.camera.shake(9, 0.35);
          this.particles.burst(b.x, this.arena.floorY - 4, 16, { color: '#c8933f', speed: 200, lift: -120, life: 0.6 }); break;
        case 'geyser': a.sfx('slam'); this.camera.shake(3, 0.15); this.particles.burst(ev.cx, this.arena.floorY - 6, 8, { color: '#ff9a3e', speed: 160, lift: -220, life: 0.5 }); break;
        case 'blast': a.sfx('slam'); this.camera.shake(4, 0.15); this.particles.burst(ev.cx, this.arena.floorY - 6, 10, { color: '#ffb25a', speed: 200, lift: -140, life: 0.5 }); break;
        case 'hammerDrop': a.sfx('bossRoar'); break;
        case 'hammerLand': a.sfx('slam'); this.camera.shake(11, 0.4); this.particles.burst(b.x, this.arena.floorY - 4, 20, { color: '#ff9a3e', speed: 260, lift: -160, life: 0.6 }); break;
        case 'shock': a.sfx('telegraph'); break;
        case 'wrapOut': case 'wrapIn': this.particles.ring(b.x, b.y, '#ff4d7a', 70, 0.4); break;
        case 'orbs': a.sfx('orb'); break;
        case 'columns': a.sfx('telegraph'); break;
        case 'columnLand': if (!this.colSfxT || this.time - this.colSfxT > 0.15) { a.sfx('slam'); this.colSfxT = this.time; }
          this.camera.shake(3, 0.12); this.particles.burst(ev.cx, this.arena.floorY - 4, 5, { color: '#c8933f', speed: 120, lift: -80, life: 0.4 }); break;
        case 'phase2': a.sfx('bossRoar'); this.camera.shake(10, 1.2); this.toast(`${this.bossCfg.name.split(',')[0]} grows faster!`, 2.5, 'boss');
          this.particles.ring(b.x, b.y, '#ff4d7a', 200, 0.9); break;
        case 'escalate': a.sfx('bossRoar'); this.camera.shake(7, 0.7); this.toast(`Its wrath grows: every hit now deals ${b.attackDamage()}`, 3, 'boss'); this.particles.ring(b.x, b.y, '#ff4d7a', 160, 0.7); break;
        case 'healStart': a.sfx('telegraph'); this.toast('It is mending itself \u2014 strike it to break the channel!', 3, 'hint'); break;
        case 'heal': a.sfx('heal'); this.particles.burst(b.x, b.y, 14, { color: '#7ff0a0', kind: 'glyph', speed: 120, gravity: -80, life: 1 }); this.toast(`The guardian heals ${ev.amount} HP`, 2.4, 'boss'); break;
        case 'healBreak': a.sfx('clink'); this.camera.shake(5, 0.2); this.toast('Channel broken!', 2, 'good'); break;
        case 'freeze': this.particles.ring(b.x, b.y, '#9fd8ff', 160, 0.7); break;
        case 'thaw': this.particles.ring(b.x, b.y, '#ffffff', 120, 0.5); break;
        case 'windowOpen': this.particles.ring(b.x, b.y, '#ffe9a8', 140, 0.6); break;
        case 'halved': this.particles.burst(b.x, b.y, 10, { color: '#ffe9a8', speed: 220, life: 0.5 }); break;
        case 'dying': fx.hitStop(0.18); a.sfx('bossDefeat'); this.ability.stop(); this.fight.mode = 'victory'; this.camera.shake(6, 3); break;
        case 'dyingBurst': this.particles.burst(b.x + ev.dx, b.y + ev.dy, 9, { color: '#f2b45a', speed: 260, kind: 'glyph', life: 1, gravity: 60 }); break;
        case 'dead': this.onBossDead(); break;
        default: break;
      }
    }
  }

  onBossDead() {
    const stats = { ...this.fight.stats }; const token = this.fight.token;
    this.audio.setMood(this.rid, { delay: 6 });
    this.toast(`${this.bossCfg.ability.name} fades: it was lent to you for this fight only.`, 4.5, 'hint');
    this.player.invuln = 99;
    const attempt = (n) => this.host.reportVictory(token, { hits_landed: stats.hits, seconds: Math.round(stats.time) })
      .then((progress) => {
        this.applyProgress(progress, false);
        this.map.fill(this.barrierCol, 2, this.barrierCol, 13, T.AIR);
        this.player.invuln = 0; this.fight = { mode: 'none' };
        this.exitActive = true;
        if (this.isFinal) { this.toast('The Cipher Sovereign falls!', 5, 'good'); this.host.showEnding('victory'); }
        else this.toast(`${this.bossCfg.name.split(',')[0]} is defeated. ${this.region.name} is complete!`, 5, 'good');
      })
      .catch(() => {
        // never give up: the barrier stays shut until the victory is recorded, so stopping would soft-lock the arena
        if (n % 5 === 0) this.toast('Could not record the victory. Is the server still running? Still trying\u2026', 6, 'hint');
        else this.toast('Recording victory\u2026 retrying', 2, 'hint');
        this.timeline.after(n >= 5 ? 5 : 2.5, () => attempt(n + 1));
      });
    attempt(1);
  }

  abortFight() {
    if (this.fight.token && !this.isFinal) this.host.abortBoss(this.fight.token);   // a final-fight death is billed by finalDeath()
    this.fight = { mode: 'none', retryAt: this.time + 1 };
    this.boss.reset(); this.ability.stop(); this.player.swordDamageBonus = 0;
    this.map.fill(this.barrierCol, 2, this.barrierCol, 13, T.AIR);
    this.audio.setMood(this.rid, { delay: 3 });
  }

  // ------------------------------------------------------------------ death & respawn
  updateDeath(dt) {
    const p = this.player;
    if (p.dead) {
      this.fade = Math.min(1, Math.max(0, (p.deadT - 0.7) / 0.8));
      if (this.isFinal && this.fight.mode === 'fight' && !this.deathReport) {     // the final fight bills exactly one attempt per death
        const rep = this.deathReport = { done: false, ending: null };
        this.host.finalDeath(this.fight.token)
          .then((progress) => { rep.done = true; rep.ending = progress.ending; this.applyProgress(progress, false); })
          .catch(() => { rep.done = true; this.toast('Could not record the defeat (server unreachable).', 4, 'hint'); });
      }
      if (p.deadT >= 1.6 && (!this.deathReport || this.deathReport.done)) {
        if (this.deathReport && this.deathReport.ending === 'failure') {           // no attempts left: the failure ending
          if (!this.endingShown) { this.endingShown = true; this.host.showEnding('failure'); }
          return;
        }
        this.respawnPlayer();
      }
    } else { this.deathReport = null; if (this.fade > 0) this.fade = Math.max(0, this.fade - dt * 1.6); }
  }

  respawnPlayer() {
    if (this.fight.mode === 'fight' || this.fight.mode === 'starting') this.abortFight();
    const cp = this.objects.find((o) => o.id === this.checkpointId) || this.objects[0];
    this.spawnEnemies();
    this.player.respawn(cp.x, cp.y);
    this.camera.snapTo(this.player.cx, this.player.cy, this.bounds);
    this.audio.sfx('respawn');
    this.toast(`Returned to ${cp.name}`, 2.4);
    if (this.isFinal) this.toast(`Attempts left: ${this.progress.final.attempts_remaining}`, 3, 'hint');
  }
}
