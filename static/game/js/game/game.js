import { Level } from './level.js';
import { WorldRenderer } from '../render/world.js';
import { Hud } from '../render/hud.js';
import { view } from '../engine/view.js';
import { fx } from '../engine/fx.js';
import { Lighting } from '../render/lighting.js';
import { HeroJuice } from '../render/juice.js';
import { drawKnight } from '../render/knight.js';
import { drawBoss, drawBossTelegraphs } from '../render/boss.js';
import { glow, C } from '../render/palette.js';
import { REGION_ORDER } from '../world/regions.js';
import { installAgent } from './agent.js';
import { KEY as MISSIONS_KEY } from './missions.js';

const STEP = 1 / 60;

// Orchestrates modes (title / play / puzzle / dialog / paused / ending), the fixed-timestep loop,
// and the bridge between the Level scene and the Django backend.
export class Game {
  constructor({ canvas, config, api, ui, audio, input, createCanvas, seed, sprites = null, wardenSprites = null, algolSprites = null }) {
    Object.assign(this, { canvas, config, api, ui, audio, input, createCanvas, seed, sprites, wardenSprites, algolSprites });
    this.ctx = canvas.getContext('2d');
    this.mode = 'title'; this.level = null; this.progress = null; this.pendingProgress = null;
    this.agentMode = 0;   // 0 = human plays, 1 = smart boss, 2 = bot plays / human is the boss (agent.js)
    this.acc = 0; this.last = null; this.hud = new Hud();
    this.host = {
      openPuzzle: (id) => this.openPuzzle(id),
      submitStrike: (puzzle, answer) => this.submitStrike(puzzle, answer),
      showSign: (o) => this.showSign(o),
      saveCheckpoint: (id) => this.saveCheckpoint(id),
      startBoss: () => this.startBoss(),
      abortBoss: (token) => { this.api.bossAbort(this.level.bossId, token).catch(() => {}); },
      reportVictory: (token, stats) => this.reportVictory(token, stats),
      finalDeath: (token) => this.api.finalDeath(token).then((r) => { this.progress = r.progress; return r.progress; }),
      showRegionComplete: (rid) => this.showRegionComplete(rid),
      showEnding: (kind) => this.showEnding(kind),
      rebuildWorld: (c0, c1) => { if (this.world) this.world.rebuildCols(c0, c1); },   // map tiles changed (cellar tunnel): repaint only those chunks
    };
  }

  // ---------------------------------------------------------------- lifecycle
  // Wait (max 6 s) for the knight sprites so the first frame already shows the right knight.
  async spritesReady() {
    const loads = [this.sprites, this.wardenSprites].filter(Boolean).map((s) => s.load());
    loads.push(WorldRenderer.preload()); loads.push(WorldRenderer.preloadRobot()); loads.push(WorldRenderer.preloadClips());
    if (!loads.length) return;
    await Promise.race([Promise.all(loads), new Promise((r) => setTimeout(r, 6000))]);
  }
  async newGame(agentMode = 0) {
    if (this._starting) return;                                     // double-tap on New Game must not start two runs
    this._starting = true; this.agentMode = agentMode;
    try { await this.spritesReady(); try { globalThis.localStorage.removeItem(MISSIONS_KEY); } catch (e) { /* private mode */ } const r = await this.api.newGame(); this.begin(r.progress); }
    finally { this._starting = false; }
  }
  async continueGame() {
    if (this._starting) return;
    this._starting = true; this.agentMode = 0;
    try {
      await this.spritesReady();
      const s = await this.api.state();
      if (!s.exists) { const r = await this.api.newGame(); this.begin(r.progress); }
      else this.begin(s.progress);
    } finally { this._starting = false; }
  }
  regionOf(progress) { const cp = this.config.checkpoints[progress.checkpoint]; return cp ? cp.region : 'caesar'; }
  begin(progress, regionId, waited = false) {
    regionId = regionId || this.regionOf(progress);
    if (!waited && !WorldRenderer.artLoaded(regionId)) {                 // painted art for this zone is not downloaded yet: wait once (max 12 s), then start anyway
      if (this._artWait) return;                                          // a second tap while waiting must not start a second level
      this._artWait = true; this.ui.setBusy(true);
      const loads = [WorldRenderer.preload(regionId), WorldRenderer.preloadClips()]; if (regionId === 'multiplicative') { loads.push(WorldRenderer.preloadEmber()); if (this.algolSprites) loads.push(this.algolSprites.load()); }
      Promise.race([Promise.all(loads), new Promise((r) => setTimeout(r, 12000))]).then(() => { this._artWait = false; this.ui.setBusy(false); this.begin(progress, regionId, true); });
      return;
    }
    this.progress = progress;
    this.level = new Level({ config: this.config, progress, audio: this.audio, host: this.host, seed: this.seed, regionId });
    if (this.agentMode) installAgent(this.level, this.agentMode, this);   // agent.js: bot player / smart boss / human boss
    this.world = new WorldRenderer(this.level, this.createCanvas);
    this.lighting = new Lighting(this.world); this.juice = new HeroJuice(); fx.reset();
    this.hud = new Hud();
    this.setMode('play'); this.ui.hideAll();
    if (regionId === 'final' && progress.ending) this.showEnding(progress.ending);
    if (this.sprites && this.sprites.failed) this.level.toast('Knight sprites failed to load \u2014 showing the fallback knight (check the console).', 6, 'hint');
  }
  setMode(m) { this.mode = m; this.input.clearAll(); this.input.preventDefaults = m === 'play'; }
  quitToTitle() { fx.reset(); this.level = null; this.agentMode = 0; this.audio.setMood('none'); this.setMode('title'); this.ui.showTitle(); }

  pause() { this.setMode('paused'); this.ui.showPause(this.level.progress); }
  resume() { this.ui.hidePause(); this.setMode('play'); }

  // ---------------------------------------------------------------- host actions
  saveCheckpoint(id) {
    this.api.checkpoint(id).then((r) => { this.progress = r.progress; this.level.progress = r.progress; })
      .catch(() => this.level.toast('Could not save your checkpoint (server unreachable).', 3, 'hint'));
  }
  showSign(o) { this.setMode('dialog'); this.ui.showDialog(o.name, o.text, () => { this.ui.hideDialog(); this.setMode('play'); }); }
  // Hopeful music once after a puzzle is solved (never during a boss fight); audio.js brings the zone track back afterwards.
  hopeCue() {
    const L = this.level; if (!L || (L.fight && L.fight.mode !== 'none')) return;
    this.audio.playCue('hope');
  }
  puzzleHooks() {
    return {
      onResult: (res) => {
        if (res.correct && !res.already_solved) this.audio.sfx(res.puzzle_complete ? 'solved' : 'ok');
        if (res.correct && !res.already_solved && res.puzzle_complete) this.hopeCue();
        else if (!res.correct) this.audio.sfx('bad');
        if (res.progress) this.pendingProgress = res.progress;
      },
      onClose: () => {
        this.setMode('play');
        if (this.pendingProgress) { this.progress = this.pendingProgress; this.level.applyProgress(this.pendingProgress, true); this.pendingProgress = null; }
      },
      // the overlay hands the player back to the world to strike crystals
      onStrike: (info) => { this.setMode('play'); this.level.startStrike(info); },
    };
  }
  openPuzzle(id) {
    this.setMode('puzzle'); this.pendingProgress = null;
    this.ui.openPuzzle(id, this.api, this.puzzleHooks());
  }
  // Answer sent from the world (crystals). Correct answers show the usual explanation screen.
  submitStrike(puzzle, answer) {
    return this.api.answer(puzzle.id, answer).then((res) => {
      const hooks = this.puzzleHooks(); hooks.onResult(res);
      if (res.correct) { this.setMode('puzzle'); this.ui.showPuzzleResult(puzzle, res, this.api, hooks); }
      return res;
    });
  }
  startBoss() {
    const L = this.level;
    if (L.isFinal) return this.api.finalStart().then((r) => { L.progress.final.attempts_remaining = r.attempts_remaining; return r.token; });
    return this.api.bossStart(L.bossId).then((r) => r.token);
  }
  reportVictory(token, stats) {
    const L = this.level, call = L.isFinal ? this.api.finalVictory(token, stats) : this.api.bossVictory(L.bossId, token, stats);
    return call.then((r) => { this.progress = r.progress; return r.progress; });
  }

  // Region exit: offer the next region (or the final court after the fourth guardian).
  showRegionComplete(rid) {
    const i = REGION_ORDER.indexOf(rid), next = i >= 0 && i < REGION_ORDER.length - 1 ? REGION_ORDER[i + 1] : 'final';
    const nextName = next === 'final' ? (this.config.final_region || {}).name || 'The Final Trial' : this.config.regions[next].name;
    const unlocked = next === 'final' ? this.level.progress.final.unlocked : this.level.progress.regions[next].unlocked;
    this.setMode('ending');
    this.ui.showEnding(this.level.progress, {
      kind: 'region', title: `${this.config.regions[rid].name} \u2014 complete`,
      text: next === 'final' ? 'All four guardians have fallen. The Sovereign\u2019s Court is open, and every seal you broke gave you one attempt.' : 'The way onward opens.',
      nextLabel: unlocked ? `Continue to ${nextName}` : null, onNext: () => this.travel(next),
      onBack: () => this.setMode('play'), onTitle: () => this.quitToTitle(),
    });
  }
  async travel(next) {
    try {
      const r = await this.api.checkpoint(next === 'final' ? 'final_start' : `${next}_start`);
      this.begin(r.progress, next);
    } catch (e) { this.setMode('play'); this.ui.hideAll(); this.ui.showError(e.message || 'The way is still sealed.'); }
  }
  showEnding(kind) {
    const p = this.level.progress; this.setMode('ending');
    const victory = kind === 'victory';
    this.ui.showEnding(p, {
      kind, title: victory ? 'The Cipher Sovereign Falls' : 'The Sovereign Endures',
      text: victory ? 'Shift, product, twin gears and grid \u2014 you read them all. The cipher is broken, and the halls fall silent. 100% complete.'
        : `Every attempt is spent. You mastered four guardians but the Sovereign stands. Completion: ${p.completion_percent}%.`,
      nextLabel: null, onBack: victory ? () => this.setMode('play') : null, onTitle: () => this.quitToTitle(),
    });
  }

  // ---------------------------------------------------------------- loop
  step(dt) {
    const inp = this.input;
    if (inp.consume('mute')) this.ui.setMuted(this.audio.toggleMute());
    switch (this.mode) {
      case 'play':
        if (this.level.dialogue) { this.level.update(dt, inp, true); break; }   // an active scene owns the keys (Esc skips)
        if (this.level.mapOpen) { this.level.update(dt, inp, true); break; }
        if (inp.consume('pause')) { this.pause(); break; }
        if (fx.frozen(dt)) break;                                              // hit-stop: a few frames of stillness after an impact
        this.level.update(dt, inp, true);
        break;
      case 'paused': if (inp.consume('pause')) this.resume(); break;
      case 'puzzle':
        if (inp.consume('pause')) this.ui.closePuzzle();
        if (this.agentMode === 2 && this.level && this.level.bot) this.level.bot.update(dt, inp, this);   // the bot answers the gate puzzle itself
        break;
      case 'dialog':
        if (inp.consume('pause') || inp.consume('interact')) this.ui.closeDialog();
        if (this.agentMode === 2 && this.level && this.level.bot) this.level.bot.update(dt, inp, this);   // the bot reads and closes dialogs
        break;
      default: inp.clearAll(); break;
    }
    this.audio.update();
  }

  frame(tsMs) {
    const now = tsMs / 1000;
    const dt = this.last === null ? STEP : Math.min(0.1, now - this.last);
    this.last = now; this.acc += dt;
    let n = 0;
    while (this.acc >= STEP && n < 5) { this.step(STEP); this.acc -= STEP; n++; }
    if (n === 5) this.acc = 0;
    this.draw(dt);
  }

  // Called by main.js whenever the screen changes: w = logical view width, s = render scale (backing pixels per game px).
  applyView(w, s) {
    if (view.w === w && view.s === s && this.canvas.width === Math.round(w * s)) return;
    view.w = w; view.s = s;
    this.canvas.width = Math.round(w * s); this.canvas.height = Math.round(540 * s);
    if (this.world) this.world.rebuild();
    if (this.level) this.level.camera.clamp(this.level.bounds);
  }

  // ---------------------------------------------------------------- drawing
  draw(dt = STEP) {
    const ctx = this.ctx, L = this.level;
    const sc = view.s;
    ctx.setTransform(sc, 0, 0, sc, 0, 0); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = view.q;
    if (!L) { ctx.fillStyle = C.ink; ctx.fillRect(0, 0, view.w, 540); return; }
    const cam = L.camera.offset(), t = L.time, p = L.player;
    this.world.drawBackground(ctx, cam, t);
    this.world.drawMidground(ctx, cam);
    this.lighting.drawFog(ctx, cam, t, false);
    for (const ch of this.world.layer.chunks) {
      const a = Math.max(cam.x, ch.x0), b = Math.min(cam.x + view.w, ch.x0 + ch.w);
      if (b > a) ctx.drawImage(ch.cv, (a - ch.x0) * sc, cam.y * sc, (b - a) * sc, 540 * sc, a - cam.x, 0, b - a, 540);
    }
    ctx.save(); ctx.translate(-cam.x, -cam.y);
    this.world.drawDecor(ctx, t);
    this.world.drawObjects(ctx, t);
    this.world.drawStrike(ctx, L.strike, t);
    this.lighting.drawShadows(ctx, L);
    this.world.drawEnemies(ctx, t);
    drawBossTelegraphs(ctx, L.boss, t);
    drawBoss(ctx, L.boss, t, L.boss.cfg.look === 'multiplicative' ? this.algolSprites : this.wardenSprites);
    this.juice.update(p, this.config.player.sword, dt); this.juice.dust(L, p);
    ctx.save(); this.juice.apply(ctx, p);                                  // squash and stretch around his feet
    if (this.sprites && this.sprites.ready) this.sprites.draw(ctx, p, this.config.player.sword);
    else drawKnight(ctx, p, this.config.player.sword);
    ctx.restore();
    L.particles.draw(ctx);
    ctx.restore();
    this.world.drawForeground(ctx, cam);
    this.lighting.drawFog(ctx, cam, t, true);
    this.lighting.draw(ctx, L, cam, t);
    ctx.drawImage(this.world.vignette, 0, 0, view.w, 540);
    this.hud.draw(ctx, L, cam, dt);
    L.drawDialogue(ctx);
    if (L.missions && !L.mapOpen) L.missions.draw(ctx);
  }
}
