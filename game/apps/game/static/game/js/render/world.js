import { TILE, T } from '../engine/tilemap.js';
import { C, FONT, glow, hash } from './palette.js';
import { FLOOR_Y, GROUND_ROW } from '../world/region1.js';
import { THEMES } from './themes.js';
import { view } from '../engine/view.js';
import { url } from '../engine/paths.js';
import { zoneOf } from './lighting.js';
import { ease, clamp01 } from '../engine/fx.js';

const TAU = Math.PI * 2;
// Hit flash: instead of ctx.filter (slow on phones, and it hitches exactly when you land a blow), brighten with additive redraws.
function drawFlash(ctx, flash, ...a) {
  ctx.drawImage(...a);
  if (!flash) return;
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(...a); ctx.globalAlpha *= 0.6; ctx.drawImage(...a); ctx.restore();
}
const VIEW_H = 540;

const ART_DIRS = { caesar: url('/static/game/art/z1/'), multiplicative: url('/static/game/art/z2/') };
const ART_EXTRA = { multiplicative: ['vent.png', 'tile.jpg'] };
const PAINTED = ['caesar', 'multiplicative'];
const ART_FILES = ['far.jpg', 'arena_far.jpg', 'mid.png', 'mid_b.png', 'mid_c.png', 'floor.png', 'fore.png', 'brazier.png', 'banner.png', 'obelisk.png', 'rubble.png', 'gate_door.png', 'sign.png', 'ring_dial.png', 'tablet.png'];

export class WorldRenderer {
  constructor(level, createCanvas) {
    this.level = level; this.createCanvas = createCanvas; this.th = THEMES[level.theme] || THEMES.caesar;
    this.layer = this.buildStatic();
    this.vignette = this.buildVignette();
    this.art = null;
    if (PAINTED.includes(level.theme) && typeof Image !== 'undefined') this.loadArt();
  }

  // Painted environment layers (Zone 1 rotunda). The images are preloaded before the first
  // frame (WorldRenderer.preload, awaited by Game), so the painted art is there from frame one.
  // Procedural rendering stays only as the fallback if an image fails to load.
  static preload(theme = 'caesar') {
    const dir = ART_DIRS[theme] || ART_DIRS.caesar;
    WorldRenderer._arts = WorldRenderer._arts || {}; WorldRenderer._artsDone = WorldRenderer._artsDone || {};
    if (WorldRenderer._arts[theme]) return WorldRenderer._arts[theme];
    if (typeof Image === 'undefined') return (WorldRenderer._arts[theme] = Promise.resolve(null));
    WorldRenderer._arts[theme] = Promise.all(ART_FILES.concat(ART_EXTRA[theme] || []).map((f) => new Promise((res, rej) => {
      const im = new Image(); im.onload = () => res([f.split('.')[0], im]); im.onerror = () => rej(new Error(f)); im.src = dir + f + (window.__BUILD ? '?v=' + window.__BUILD : '');
    }))).then((e) => { const o = Object.fromEntries(e); WorldRenderer._artsDone[theme] = o; return o; }).catch(() => null);
    return WorldRenderer._arts[theme];
  }
  static artLoaded(theme) { return !PAINTED.includes(theme) || typeof Image === 'undefined' || !!(WorldRenderer._artsDone && WorldRenderer._artsDone[theme]); }

  // Zone 2 enemy frames (sprites/ember): Ember Crawler (cr_*) and Slag Bat (bat_*).
  static preloadEmber() {
    if (WorldRenderer._ember) return WorldRenderer._ember;
    if (typeof Image === 'undefined') return (WorldRenderer._ember = Promise.resolve(null));
    const base = url('/static/game/sprites/ember/');
    WorldRenderer._ember = fetch(base + 'ember.json' + (window.__BUILD ? '?v=' + window.__BUILD : '')).then((r) => r.json()).then((man) => Promise.all(Object.keys(man.frames).map((k) => new Promise((res, rej) => {
      const im = new Image(); im.onload = () => res([k, im]); im.onerror = () => rej(new Error(k)); im.src = base + k + '.webp' + (window.__BUILD ? '?v=' + window.__BUILD : '');
    }))).then((e) => { WorldRenderer._emberDone = { man, img: Object.fromEntries(e) }; return WorldRenderer._emberDone; })).catch(() => null);
    return WorldRenderer._ember;
  }

  // Video-derived enemy clips (sprites/clips): one keyed strip per clip, frames side by side, all facing right.
  static preloadClips() {
    if (WorldRenderer._clips) return WorldRenderer._clips;
    if (typeof Image === 'undefined') return (WorldRenderer._clips = Promise.resolve(null));
    const base = url('/static/game/sprites/clips/'), v = window.__BUILD ? '?v=' + window.__BUILD : '';
    WorldRenderer._clips = fetch(base + 'clips.json' + v).then((r) => r.json()).then((man) => Promise.all(Object.keys(man).map((k) => new Promise((res) => {
      const im = new Image(); im.onload = () => res([k, im]); im.onerror = () => res([k, null]); im.src = base + k + '.webp' + v;
    }))).then((e) => { WorldRenderer._clipsDone = { man, img: Object.fromEntries(e) }; return WorldRenderer._clipsDone; })).catch(() => null);
    return WorldRenderer._clips;
  }
  // frame index i of clip `id`, drawn with the feet (or centre) on the origin and scale S; art faces right.
  drawClip(ctx, id, i, S, flash) {
    const C = WorldRenderer._clipsDone; if (!C || !C.img[id]) return false;
    const m = C.man[id], k = Math.max(0, Math.min(m.n - 1, Math.floor(i)));
    drawFlash(ctx, flash, C.img[id], k * m.w, 0, m.w, m.h, -m.w * S / 2, m.pin === 'feet' ? -m.h * S : -m.h * S / 2, m.w * S, m.h * S);
    return true;
  }
  // Picks the clip frame for an enemy from its state. Returns false when clips are not loaded (caller falls back).
  drawEnemyClip(ctx, e) {
    if (!WorldRenderer._clips) WorldRenderer.preloadClips();
    const C = WorldRenderer._clipsDone; if (!C) return false;
    const st = e.state, fl = e.flash > 0, d = e.dir || 1, n = (id) => C.man[id] ? C.man[id].n : 1;
    const prog = (t0) => Math.max(0, Math.min(0.999, 1 - Math.max(0, e.stateT) / t0));
    const lerpI = (a, b, u) => a + (b - a + 1) * u;
    const time = (this._t = (this._t || 0)), now = performance.now() / 1000;
    ctx.save();
    let ok = false;
    if (e.type === 'robot') {
      ctx.translate(0, e.h / 2); ctx.scale(d, 1);
      const moving = st === 'patrol' && Math.abs(e.vx || 0) > 5;
      const RS = 0.40;                                                   // bigger than before: the blade has to read on a phone
      if (st === 'dying') {                                              // real generated death: the core dies, the legs buckle, it falls flat on its back
        const m = C.man.robot_death;
        if (!m) { ctx.restore(); return false; }
        const t = e.dyingT || 0;
        ctx.globalAlpha = 0.38; ctx.fillStyle = '#08041a';               // dark bed under the wreck: a flat dark corpse on a dark floor reads as nothing on a phone
        ctx.beginPath(); ctx.ellipse(0, -3, 52, 9, 0, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
        ok = this.drawClip(ctx, 'robot_death', Math.min(m.n - 1, Math.floor(Math.min(1, t / 0.70) * (m.n - 1) + 0.0001)), RS * 1.35, fl);   // drawn bigger than the walker so the wreck reads at phone size
      }
      else if (st === 'wind') ok = this.drawClip(ctx, 'robot_attack', lerpI(0, 5, Math.min(1, prog(0.52) * 1.9)), RS, fl);   // generated clip: sword rises overhead, frames 0-5
      else if (st === 'lunge') ok = this.drawClip(ctx, 'robot_attack', lerpI(6, 10, Math.min(1, prog(0.30) * 1.6)), RS, fl);   // frames 6-10 carry the white slash streak
      else if (st === 'tired') ok = this.drawClip(ctx, 'robot_attack', lerpI(11, 13, Math.min(1, prog(1.1) * 2)), RS, fl);
      else if (st === 'stagger') ok = this.drawClip(ctx, 'robot_walk', 0, RS, true);
      else ok = this.drawClip(ctx, 'robot_walk', moving ? ((e.travel || 0) / 40 * n('robot_walk')) % n('robot_walk') : 0, RS, fl);
    } else if (e.type === 'crawler') {
      ctx.translate(0, e.h / 2); ctx.scale(d, 1);
      if (st === 'dying') {                                             // real generated death: the shell cracks, it flips onto its back
        const m = C.man.crawler_death;
        if (!m) { ctx.restore(); return false; }
        const t = e.dyingT || 0;
        ctx.globalAlpha = Math.max(0, 1 - Math.max(0, t - 1.35) / 0.6);
        ok = this.drawClip(ctx, 'crawler_death', Math.min(m.n - 1, Math.floor(Math.min(1, t / 0.90) * (m.n - 1) + 0.0001)), 0.24, fl);
      }
      else if (st === 'wind') ok = this.drawClip(ctx, 'crawler_attack', lerpI(0, 5, prog(0.4)), 0.24, fl);
      else if (st === 'lunge') ok = this.drawClip(ctx, 'crawler_attack', lerpI(6, 9, prog(0.25)), 0.24, fl);
      else if (st === 'rest') ok = this.drawClip(ctx, 'crawler_attack', lerpI(10, 11, prog(0.6)), 0.24, fl);
      else ok = this.drawClip(ctx, 'crawler_walk', ((e.travel || 0) / 30 * n('crawler_walk')) % n('crawler_walk'), 0.24, fl);
    } else if (e.type === 'ember') {
      ctx.translate(0, e.h / 2); ctx.scale(d, 1);
      if (st === 'dying') {                                             // real generated death: the veins flare, the shell cracks, the glow dies to an ember
        const m = C.man.ember_death;
        if (!m) { ctx.restore(); return false; }
        const t = e.dyingT || 0;
        ctx.globalAlpha = Math.max(0, 1 - Math.max(0, t - 1.35) / 0.6);
        ok = this.drawClip(ctx, 'ember_death', Math.min(m.n - 1, Math.floor(Math.min(1, t / 0.90) * (m.n - 1) + 0.0001)), 0.38, fl);
      }
      else if (st === 'curl') { ok = this.drawClip(ctx, 'ember_attack', lerpI(1, 4, prog(0.6)), 0.27, fl); glow(ctx, 0, -14, 30, '#ff5a2a', 0.3 + 0.25 * Math.sin(now * 30)); }
      else if (st === 'roll') { ok = this.drawClip(ctx, 'ember_attack', 5 + Math.floor(now * 14) % 3, 0.27, fl); }
      else if (st === 'open') ok = this.drawClip(ctx, 'ember_attack', lerpI(11, 15, prog(1.3)), 0.27, fl);
      else ok = this.drawClip(ctx, 'ember_walk', ((e.travel || 0) / 60 * n('ember_walk')) % n('ember_walk'), 0.27, fl);
    } else if (e.type === 'bat') {
      const mv = e.x - (e._px ?? e.x); e._px = e.x; if (Math.abs(mv) > 0.05) e._fd = mv > 0 ? 1 : -1; let dd = e._fd || 1; if (st === 'dive') dd = e.vx >= 0 ? 1 : -1;
      ctx.scale(dd, 1);
      if (st === 'dying') {                                             // real generated death: the wings tear, it folds up and drops as a bundle
        const m = C.man.bat_death;
        if (!m) { ctx.restore(); return false; }
        const t = e.dyingT || 0;
        ctx.globalAlpha = Math.max(0, 1 - Math.max(0, t - 1.35) / 0.6);
        ok = this.drawClip(ctx, 'bat_death', Math.min(m.n - 1, Math.floor(Math.min(1, t / 0.90) * (m.n - 1) + 0.0001)), 0.34, fl);
      }
      else if (st === 'tele') { glow(ctx, 0, 0, 40, '#ff3a2a', 0.4 + 0.3 * Math.sin(now * 28)); ok = this.drawClip(ctx, 'bat_swoop', lerpI(0, 3, prog(0.7)), 0.3, fl); }
      else if (st === 'dive') ok = this.drawClip(ctx, 'bat_swoop', lerpI(4, 8, prog(0.6)), 0.3, fl);
      else if (st === 'return') ok = this.drawClip(ctx, 'bat_swoop', 9 + Math.floor(now * 6) % 3, 0.3, fl);
      else ok = this.drawClip(ctx, 'bat_hover', (now * 9 + e.x * 0.01) % n('bat_hover'), 0.3, fl);
    } else if (e.type === 'floater') {
      ctx.scale(e.dir || 1, 1);
      if (st === 'dying') {                                             // real generated death: the eye goes dark, the crystal cracks and drops in shards
        const m = C.man.floater_death;
        if (!m) { ctx.restore(); return false; }
        const t = e.dyingT || 0;
        ctx.globalAlpha = Math.max(0, 1 - Math.max(0, t - 1.35) / 0.6);
        ok = this.drawClip(ctx, 'floater_death', Math.min(m.n - 1, Math.floor(Math.min(1, t / 0.90) * (m.n - 1) + 0.0001)), 0.30, fl);
      }
      else if (st === 'wind') { glow(ctx, 0, 0, 46, '#c05aff', 0.4 + 0.35 * Math.sin(now * 26)); ok = this.drawClip(ctx, 'floater_attack', lerpI(0, 2, prog(0.4)), 0.3, fl); }
      else if (st === 'dart') { glow(ctx, 0, 0, 38, '#c05aff', 0.35); ok = this.drawClip(ctx, 'floater_attack', lerpI(3, 8, prog(0.42)), 0.3, fl); }
      else if (st === 'rest') ok = this.drawClip(ctx, 'floater_attack', lerpI(9, 11, prog(1.0)), 0.3, fl);
      else { glow(ctx, 0, 0, 30, '#9e7bff', 0.25); ok = this.drawClip(ctx, 'floater_hover', (now * 8 + e.x * 0.02) % n('floater_hover'), 0.32, fl); }
    }
    ctx.restore();
    return ok;
  }

  // A dark, desaturated copy of an image, made once (the wrecked robot is drawn every frame).
  dimmed(im) {
    if (this._dim && this._dim.src === im) return this._dim.cv;
    const cv = this.createCanvas(im.width, im.height), g = cv.getContext('2d');
    if ('filter' in g) { g.filter = 'brightness(0.42) saturate(0.35)'; g.drawImage(im, 0, 0); g.filter = 'none'; }
    else { g.drawImage(im, 0, 0); g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(12,10,22,0.62)'; g.fillRect(0, 0, im.width, im.height); }
    this._dim = { src: im, cv }; return cv;
  }

  // Painted robot enemy frames (sprites/robot). Falls back to the procedural drawing if they fail.
  static preloadRobot() {
    if (WorldRenderer._robot) return WorldRenderer._robot;
    if (typeof Image === 'undefined') return (WorldRenderer._robot = Promise.resolve(null));
    const base = url('/static/game/sprites/robot/');
    WorldRenderer._robot = fetch(base + 'robot.json').then((r) => r.json()).then((man) => Promise.all(Object.keys(man.frames).map((k) => new Promise((res, rej) => {
      const im = new Image(); im.onload = () => res([k, im]); im.onerror = () => rej(new Error(k)); im.src = base + k + '.webp' + (window.__BUILD ? '?v=' + window.__BUILD : '');
    }))).then((e) => { WorldRenderer._robotDone = { man, img: Object.fromEntries(e) }; return WorldRenderer._robotDone; })).catch(() => null);
    return WorldRenderer._robot;
  }

  // Called when the render scale or view width changes (resize, rotate): rebuild the pre-rendered layers at the new scale.
  rebuild() { this.layer = this.buildStatic(); this.vignette = this.buildVignette(); }

  loadArt() {
    const th = this.level.theme, done = WorldRenderer._artsDone && WorldRenderer._artsDone[th];
    if (done) { this.art = done; this.layer = this.buildStatic(); return; }
    WorldRenderer.preload(th).then((o) => { if (o) { this.art = o; this.layer = this.buildStatic(); } });
  }

  buildVignette() {
    const sc = view.s, cv = this.createCanvas(Math.round(view.w * sc), Math.round(VIEW_H * sc)), g = cv.getContext('2d');
    if (sc !== 1) g.scale(sc, sc);
    const rg = g.createRadialGradient(view.w / 2, VIEW_H / 2, 200, view.w / 2, VIEW_H / 2, 620);
    const vc = zoneOf(this.level.theme).vig;                              // each zone's vignette is tinted with its own darkest colour
    rg.addColorStop(0, `rgba(${vc},0)`); rg.addColorStop(1, `rgba(${vc},0.74)`);
    g.fillStyle = rg; g.fillRect(0, 0, view.w, VIEW_H);
    return cv;
  }

  // Tiles never change shape (gate/barrier are drawn dynamically), so render them once.
  // The pre-rendered level is split into 1024-px wide chunks: one canvas covering the whole level (about 7000 x 2300 backing pixels
  // at scale 2) is larger than the max texture size on many phone GPUs and then draws nothing at all.
  buildChunk(x0) {
    const m = this.level.map, sc = view.s, w = Math.min(1024, m.widthPx - x0);
    const cv = this.createCanvas(Math.round(w * sc), Math.round(m.heightPx * sc)), g = cv.getContext('2d');
    if (sc !== 1) g.scale(sc, sc);
    g.translate(-x0, 0);
    this.paintStatic(g, m);
    return { x0, w, cv };
  }
  buildStatic() {
    const m = this.level.map, chunks = [];
    for (let x0 = 0; x0 < m.widthPx; x0 += 1024) chunks.push(this.buildChunk(x0));
    return { chunks, sc: view.s };
  }
  // A rare map change (tunnel opened) repaints only the chunks that cover those tile columns.
  rebuildCols(c0, c1) {
    const a = c0 * TILE, b = (c1 + 1) * TILE, ch = this.layer.chunks;
    for (let i = 0; i < ch.length; i++) if (ch[i].x0 < b && ch[i].x0 + ch[i].w > a) ch[i] = this.buildChunk(ch[i].x0);
  }

  paintStatic(g, m) {
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if ((this.level.rooms || []).length) this.paintRooms(g);
    for (let r = 0; r < m.rows; r++) for (let c = 0; c < m.cols; c++) {
      const t = m.data[r * m.cols + c];
      const x = c * TILE, y = r * TILE;
      if (t === T.SOLID && !(this.art && r >= GROUND_ROW && r < GROUND_ROW + 3 && m.get(c, GROUND_ROW) === T.SOLID)) {
        const deep = r > GROUND_ROW + 2 ? Math.min(0.55, (r - GROUND_ROW) * 0.03) : 0;
        const h = hash(c, r);
        const tex = this.art && this.art.tile;
        if (tex) { const sx = ((c * 5 + r * 3) % 8) * 28, sy = ((c * 3 + r * 7) % 8) * 28; g.drawImage(tex, sx, sy, 32, 32, x, y, TILE, TILE); g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, TILE - 1, TILE - 1); }
        else { g.fillStyle = h > 0.5 ? this.th.stone : this.th.stone2; g.fillRect(x, y, TILE, TILE);
        g.strokeStyle = this.th.edge; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, TILE - 1, TILE - 1);
        g.fillStyle = 'rgba(255,255,255,0.035)'; g.fillRect(x + 1, y + 1, TILE - 2, 3); }
        if (!tex && h > 0.72) { g.fillStyle = 'rgba(154,180,200,0.14)'; g.font = `18px ${FONT}`; g.fillText(this.th.glyph(c * 7 + r * 3), x + 16, y + 17); }
        if (deep) { g.fillStyle = `rgba(3,2,10,${deep})`; g.fillRect(x, y, TILE, TILE); }
        const above = m.get(c, r - 1);
        if (above === T.AIR || above === T.ONEWAY || above === T.GATE || above === T.BARRIER) {          // exposed top: bronze inlay
          g.fillStyle = this.th.trimDark; g.fillRect(x, y, TILE, 5); g.fillStyle = this.th.trim; g.fillRect(x, y, TILE, 2);
          if (r === 14) { g.fillStyle = this.th.tick.replace('0.7', '0.5'); g.font = `bold 14px ${FONT}`; g.fillText(this.th.floor(c), x + 16, y + 17); }
        }
      } else if (t === T.ONEWAY) {
        g.fillStyle = this.th.trimDark; g.fillRect(x, y, TILE, 8); g.fillStyle = this.th.trim; g.fillRect(x, y, TILE, 3);
        g.fillStyle = 'rgba(255,233,168,0.65)'; g.fillRect(x, y, TILE, 1.2);     // bright top edge: thin ledges read clearly
        g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(x + 14, y + 4, 4, 3);
      }
    }
    // arena floor: ten numbered notches (0-9), each 96 px = one "step" of the Warden's shift
    this.paintPits(g, m);
    if (this.art) this.paintArtFloor(g, m);
    // arena floor: ten numbered notches (0-9), each 96 px = one "step" of the Warden's shift
    const a = this.level.arena;
    g.strokeStyle = this.th.tick; g.fillStyle = this.th.tick; g.lineWidth = 2; g.font = `bold 15px ${FONT}`;
    for (let k = 0; k <= 10; k++) { g.beginPath(); g.moveTo(a.x0 + k * 96, FLOOR_Y); g.lineTo(a.x0 + k * 96, FLOOR_Y + 22); g.stroke(); if (k < 10) g.fillText(String(k), a.x0 + k * 96 + 48, FLOOR_Y + 22); }
  }

  // Undercroft rooms and shafts get an opaque back wall: dark brick, faint glyphs, a teal damp-glow near the floor.
  paintRooms(g) {
    for (const rm of (this.level.rooms || [])) {
      const x = rm.c0 * TILE, y = rm.r0 * TILE, w = (rm.c1 - rm.c0 + 1) * TILE, h = (rm.r1 - rm.r0 + 1) * TILE;
      const gr = g.createLinearGradient(0, y, 0, y + h); const rc = this.th.room || {}; gr.addColorStop(0, rc.a || '#0b0a18'); gr.addColorStop(1, rc.b || '#13162a');
      g.fillStyle = gr; g.fillRect(x, y, w, h);
      g.strokeStyle = rc.line || 'rgba(70,80,120,0.22)'; g.lineWidth = 1;
      for (let r = rm.r0; r <= rm.r1 + 1; r++) { g.beginPath(); g.moveTo(x, r * TILE + 0.5); g.lineTo(x + w, r * TILE + 0.5); g.stroke(); }
      for (let r = rm.r0; r <= rm.r1; r++) for (let c = rm.c0; c <= rm.c1 + 1; c += 1) {
        if ((c + r) % 2) continue; g.beginPath(); g.moveTo(c * TILE + 0.5 + (r % 2) * 16, r * TILE); g.lineTo(c * TILE + 0.5 + (r % 2) * 16, r * TILE + TILE); g.stroke();
      }
      g.fillStyle = rc.glyph || 'rgba(127,224,208,0.07)'; g.font = `16px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (let i = 0; i < w / 96; i++) for (let j = 0; j < h / 128; j++) if (hash(i + rm.c0, j + rm.r0) > 0.55) g.fillText(this.th.glyph(i * 3 + j * 7 + rm.c0), x + i * 96 + 48, y + j * 128 + 64);
      const sg = g.createLinearGradient(0, y + h - 90, 0, y + h); sg.addColorStop(0, 'rgba(79,214,200,0)'); sg.addColorStop(1, rc.glow || 'rgba(79,214,200,0.14)');
      g.fillStyle = sg; g.fillRect(x, y + h - 90, w, 90);
    }
  }

  // Pits and shafts read as brickwork with real depth in every theme: courses with staggered joints, a shadowed
  // near wall and a warm lip where the floor breaks. Ledge, rung, gate and wall tiles are left to the tile pass so
  // nothing the knight stands on is painted over.
  paintPits(g, m) {
    const rc0 = this.th.room || {};
    const line = rc0.line || 'rgba(70,80,120,0.34)';
    const runs = [];
    for (let c = 0; c < m.cols; c++) {
      if (m.get(c, GROUND_ROW) === T.SOLID) continue;
      const start = c;
      while (c < m.cols && m.get(c, GROUND_ROW) !== T.SOLID) c++;
      runs.push([start, c - 1]);
    }
    for (const run of runs) {
      const c0 = run[0], c1 = run[1], x0 = c0 * TILE, x1 = (c1 + 1) * TILE, w = x1 - x0;
      let depth = 1;
      for (let r = 0; r < 12; r++) {
        let any = false;
        for (let cc = c0; cc <= c1; cc++) if (m.get(cc, GROUND_ROW + r) !== T.SOLID) { any = true; break; }
        if (!any) break;
        depth = r + 1;
      }
      const dh = depth * TILE;
      g.save();
      g.beginPath();
      for (let cc = c0; cc <= c1; cc++) for (let r = 0; r < depth; r++) if (m.get(cc, GROUND_ROW + r) === T.AIR) g.rect(cc * TILE, FLOOR_Y + r * TILE, TILE, TILE);
      g.clip();
      const dg = g.createLinearGradient(0, FLOOR_Y, 0, FLOOR_Y + dh);
      dg.addColorStop(0, rc0.a || '#0b0a18'); dg.addColorStop(0.5, rc0.b || '#13162a'); dg.addColorStop(1, rc0.a || '#0b0a18');
      g.fillStyle = dg; g.fillRect(x0, FLOOR_Y, w, dh);
      const tex = this.art && this.art.tile;
      if (tex) {
        // the region's own masonry, darkened course by course, so a shaft reads as the same stone going down
        for (let y = FLOOR_Y, r = 0; y < FLOOR_Y + dh; y += TILE, r++) {
          for (let x = x0 - (r % 2) * 16; x < x1; x += TILE) {
            const dx = Math.max(x0, x), dw = Math.min(x + TILE, x1) - dx;
            const dhh = Math.min(TILE, FLOOR_Y + dh - y);
            if (dw <= 0 || dhh <= 0) continue;
            const sx2 = ((r * 5 + Math.round(x / TILE) * 3) % 8) * 28, sy2 = ((r * 3 + Math.round(x / TILE) * 7) % 8) * 28;
            g.globalAlpha = Math.max(0.62, 1 - r * 0.1);
            g.drawImage(tex, sx2, sy2, 28, 28, dx, y, dw, dhh);
          }
        }
        g.globalAlpha = 1;
        // a mortar course over every texture seam, so the 32 px slices read as laid stone instead of a pasted strip
        for (let y = FLOOR_Y + TILE, r = 1; y < FLOOR_Y + dh; y += TILE, r++) {
          g.globalAlpha = Math.max(0.3, 0.85 - r * 0.1);
          g.strokeStyle = line; g.lineWidth = 1;
          g.beginPath(); g.moveTo(x0, y + 0.5); g.lineTo(x1, y + 0.5); g.stroke();
          g.strokeStyle = 'rgba(0,0,0,0.4)';
          g.beginPath(); g.moveTo(x0, y + 1.5); g.lineTo(x1, y + 1.5); g.stroke();
          g.globalAlpha = 1;
        }
      } else {
        // brick courses: 16 px high, joints staggered half a brick each course, fading only a little with depth
        const BR = 16, BW = 32;
        for (let y = FLOOR_Y, r = 0; y < FLOOR_Y + dh; y += BR, r++) {
          for (let x = x0 - (r % 2) * (BW / 2); x < x1; x += BW) {
            const bx = Math.max(x, x0), bw = Math.min(x + BW, x1) - bx;
            if (bw <= 0) continue;
            g.globalAlpha = Math.max(0.55, 1 - r * 0.06);
            g.fillStyle = hash(r * 3 + 1, Math.round(bx / 8)) > 0.5 ? (rc0.b || '#13162a') : (rc0.a || '#0b0a18');
            g.fillRect(bx, y, bw, BR);
            g.globalAlpha = 1;
            g.strokeStyle = line; g.lineWidth = 1;
            const jx = Math.min(x1, Math.max(x0, x)) + 0.5;
            g.beginPath(); g.moveTo(jx, y + 1); g.lineTo(jx, y + BR); g.stroke();
          }
          g.strokeStyle = line; g.lineWidth = 1;
          g.beginPath(); g.moveTo(x0, y + 0.5); g.lineTo(x1, y + 0.5); g.stroke();
          g.strokeStyle = 'rgba(0,0,0,0.5)';
          g.beginPath(); g.moveTo(x0, y + 1.5); g.lineTo(x1, y + 1.5); g.stroke();
        }
      }
      const vg = g.createLinearGradient(x0, 0, x1, 0);
      vg.addColorStop(0, 'rgba(0,0,0,0.5)'); vg.addColorStop(0.16, 'rgba(0,0,0,0.08)');
      vg.addColorStop(0.84, 'rgba(0,0,0,0.08)'); vg.addColorStop(1, 'rgba(0,0,0,0.5)');
      g.fillStyle = vg; g.fillRect(x0, FLOOR_Y, w, dh);
      // the shaft falls away into darkness: a bottom fade plus shadowed side walls so it reads as an opening, not a panel
      const fg = g.createLinearGradient(0, FLOOR_Y, 0, FLOOR_Y + dh);
      fg.addColorStop(0, 'rgba(0,0,0,0.18)'); fg.addColorStop(0.5, 'rgba(0,0,0,0.34)'); fg.addColorStop(1, 'rgba(0,0,0,0.64)');
      g.fillStyle = fg; g.fillRect(x0, FLOOR_Y, w, dh);
      g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(x0, FLOOR_Y, 5, dh); g.fillRect(x1 - 5, FLOOR_Y, 5, dh);
      const lg = g.createLinearGradient(0, FLOOR_Y, 0, FLOOR_Y + 30);
      lg.addColorStop(0, rc0.glow || 'rgba(79,214,200,0.16)'); lg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = lg; g.fillRect(x0, FLOOR_Y, w, 30);
      g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(x0, FLOOR_Y + 3, w, 4);
      g.globalAlpha = 0.6; g.fillStyle = this.th.trim; g.fillRect(x0, FLOOR_Y, w, 2); g.globalAlpha = 1;
      g.restore();
      // the tile under the shaft kept its bronze inlay, which reads as a bright bar inside a pit: darken it
      for (let cc = c0; cc <= c1; cc++) {
        let last = GROUND_ROW - 1;
        for (let r = 0; r < depth; r++) if (m.get(cc, GROUND_ROW + r) === T.AIR) last = GROUND_ROW + r;
        if (last >= GROUND_ROW && m.get(cc, last + 1) === T.SOLID) { g.fillStyle = '#05040a'; g.fillRect(cc * TILE, (last + 1) * TILE, TILE, 5); }
      }
    }
  }

  // Painted flagstone strip replaces the procedural ground rows.
  paintArtFloor(g, m) {
    const fl = this.art.floor, h = TILE * 3;
    g.fillStyle = '#0b0817'; for (let c = 0; c < m.cols; c++) if (m.get(c, GROUND_ROW) === T.SOLID) g.fillRect(c * TILE, FLOOR_Y, TILE, h);
    const nSlices = Math.max(1, Math.round(fl.width / (TILE * fl.height / h)));
    const sliceW = fl.width / nSlices;
    for (let c = 0; c < m.cols; c++) {
      if (m.get(c, GROUND_ROW) !== T.SOLID) continue;
      const sx = (c % nSlices) * sliceW;
      g.drawImage(fl, sx, 0, sliceW, fl.height, c * TILE, FLOOR_Y, TILE, h);
    }
  }

  // ---------------------------------------------------------------- painted layers
  drawArtBackground(ctx, cam, time) {
    const th = this.th, maxCam = Math.max(1, this.level.map.widthPx - view.w), p = cam.x / maxCam;
    const cover = (im, alpha) => {
      const dh = VIEW_H * 1.16, dw = im.width * dh / im.height;
      ctx.globalAlpha = alpha;
      ctx.drawImage(im, -p * (dw - view.w), -VIEW_H * 0.08 - cam.y * 0.05, dw, dh);
      ctx.globalAlpha = 1;
    };
    const a = this.level.arena, arenaMix = Math.min(1, Math.max(0, (cam.x - (a.x0 - 360)) / 200));
    // dip toward the arena backdrop, but never to pure black (a black rectangle reads as a rendering bug on phones):
    // the hall painting stays dimly visible underneath while the arena painting fades in on top.
    cover(this.art.far, Math.max(0.16, 1 - arenaMix * 2));
    if (arenaMix > 0.5) cover(this.art.arena_far, arenaMix * 2 - 1);
    // light shafts + drifting glyph motes stay procedural (animated atmosphere)
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < (this.level.theme === 'multiplicative' ? 0 : 4); i++) {
      const x = ((i * 520 - cam.x * 0.5) % 2080 + 2080) % 2080 - 160, sg = ctx.createLinearGradient(x, 0, x + 140, 500);
      sg.addColorStop(0, `rgba(${th.shaft},0.07)`); sg.addColorStop(1, `rgba(${th.shaft},0)`);
      ctx.fillStyle = sg; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 70, 0); ctx.lineTo(x + 230, 500); ctx.lineTo(x + 90, 500); ctx.fill();
    }
    ctx.restore();
    ctx.font = `14px ${FONT}`; ctx.textAlign = 'center';
    for (let i = 0; i < 38; i++) {
      const sx = hash(i, 1) * 2400, sy = hash(i, 2) * 440 + 40, sp = 6 + hash(i, 3) * 14;
      const x = (((sx - cam.x * 0.7 + time * sp) % 1100) + 1100) % 1100 - 70, y = sy + Math.sin(time * 0.6 + i) * 14;
      ctx.fillStyle = hash(i, 4) > 0.5 ? th.moteA : th.moteB;
      ctx.fillText(th.motes[(i * 5) % th.motes.length], x, y);
    }
  }

  // mid-distance pillars + banners, slower than the world; fades out inside the arena.
  // Three variation strips cycle so the colonnade never visibly repeats.
  drawMidground(ctx, cam) {
    if (!this.art) return;
    const a = this.level.arena, arenaMix = Math.min(1, Math.max(0, (cam.x - (a.x0 - 360)) / 200));
    if (arenaMix >= 0.4) return;
    const h = 430, seq = [this.art.mid, this.art.mid_b, this.art.mid_c];
    const ws = seq.map((im) => im.width * h / im.height), P = ws.reduce((s, w) => s + w, 0);
    let x = -((cam.x * 0.45) % P) - P;
    ctx.save(); ctx.globalAlpha = Math.max(0, 1 - arenaMix * 2.5);
    let k = 0;
    while (x < view.w + P) {
      for (let i = 0; i < 3; i++) { ctx.drawImage(seq[i], x, FLOOR_Y - cam.y - h + 6, ws[i], h); x += ws[i]; }
      k++;
    }
    ctx.restore();
  }

  // world-anchored props (braziers, banners, obelisks, rubble)
  // World-anchored decor placements. Static for the whole level, so it is built once and also feeds the lighting pass.
  decorList() {
    if (this._decor) return this._decor;
    const items = [
      ['obelisk', 6, 190], ['banner', 21, 205], ['brazier', 26, 110], ['rubble', 37, 70],
      ['brazier', 47, 110], ['banner', 53, 205], ['obelisk', 70, 190], ['brazier', 76, 110],
      ['banner', 86, 205], ['rubble', 93, 70], ['brazier', 101, 110], ['banner', 110, 205],
    ];
    if (this.level.theme === 'caesar') items.push(['brazier', 12, 110, 30], ['brazier', 27, 110, 30], ['obelisk', 20, 150, 30], ['brazier', 52, 110, 30], ['brazier', 60, 110, 30], ['rubble', 47, 70, 30], ['rubble', 8, 70, 30]);
    if (this.level.theme === 'multiplicative') {
      items.length = 0;
      items.push(['obelisk', 6, 190], ['brazier', 3, 110], ['banner', 24, 205], ['rubble', 36, 60], ['brazier', 38, 110], ['obelisk', 46, 190], ['banner', 53, 205], ['brazier', 60, 110],
        ['obelisk', 68, 190], ['brazier', 73, 110], ['banner', 78, 205], ['brazier', 11, 110, 30], ['banner', 28, 170, 30], ['obelisk', 41, 150, 30], ['brazier', 52, 110, 30], ['rubble', 58, 60, 30]);
    }
    const a = this.level.arena;
    items.push(['brazier', Math.floor((a.x0 - 90) / TILE), 115], ['brazier', Math.floor((a.x0 + a.width + 60) / TILE), 115]);
    return (this._decor = items);
  }
  brazierLights() {
    if (!this.art) return [];
    if (!this._braz) this._braz = this.decorList().filter((d) => d[0] === 'brazier').map(([, col, h, frow]) => ({ x: col * TILE + 16, y: (frow || GROUND_ROW) * TILE - h * 0.72, r: 150 }));
    return this._braz;
  }
  drawDecor(ctx, time) {
    if (!this.art) return;
    const items = this.decorList();
    for (const [name, col, h, frow] of items) {
      const im = this.art[name], w = im.width * h / im.height, x = col * TILE + 16, fy = (frow || GROUND_ROW) * TILE;
      if (name === 'brazier') glow(ctx, x, fy - h * 0.72, 46 + Math.sin(time * 5 + col) * 6, this.level.theme === 'multiplicative' ? '#ff9a3c' : C.teal, 0.4);
      ctx.drawImage(im, x - w / 2, fy + 2 - h, w, h);
    }
  }

  // near silhouettes, faster than the world
  drawForeground(ctx, cam) {
    if (!this.art) return;
    const im = this.art.fore, h = VIEW_H, w = im.width * h / im.height * 1.6, off = -((cam.x * 1.22) % w);
    // edges only, feathered: nothing see-through across the middle, and no hard-edged haze box where the strip ends
    const vw = Math.ceil(view.w);
    if (!this._foreCv || this._foreCv.width !== vw) { this._foreCv = document.createElement('canvas'); this._foreCv.width = vw; this._foreCv.height = VIEW_H; }
    const f = this._foreCv.getContext('2d'); f.globalCompositeOperation = 'source-over'; f.clearRect(0, 0, vw, VIEW_H);
    for (let x = off - w; x < vw + w; x += w) f.drawImage(im, x, -cam.y, w, h);
    const g = f.createLinearGradient(0, 0, vw, 0);
    g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.1, 'rgba(0,0,0,0.8)'); g.addColorStop(0.2, 'rgba(0,0,0,0)');
    g.addColorStop(0.8, 'rgba(0,0,0,0)'); g.addColorStop(0.9, 'rgba(0,0,0,0.8)'); g.addColorStop(1, 'rgba(0,0,0,1)');
    f.globalCompositeOperation = 'destination-in'; f.fillStyle = g; f.fillRect(0, 0, vw, VIEW_H);
    ctx.save(); ctx.globalAlpha = 0.55; ctx.drawImage(this._foreCv, 0, 0); ctx.restore();
  }

  // ---------------------------------------------------------------- background
  drawBackground(ctx, cam, time) {
    const th = this.th, g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    g.addColorStop(0, th.sky[0]); g.addColorStop(0.55, th.sky[1]); g.addColorStop(1, th.sky[2]);
    ctx.fillStyle = g; ctx.fillRect(0, 0, view.w, VIEW_H);
    if (this.art) { this.drawArtBackground(ctx, cam, time); return; }
    if (th.bg === 'rings' || th.bg === 'mixed') this.bgRings(ctx, cam, time, th);
    if (th.bg === 'gears' || th.bg === 'twin') this.bgGears(ctx, cam, time, th, th.bg === 'twin');
    if (th.bg === 'grid' || th.bg === 'mixed') this.bgGrid(ctx, cam, time, th);
    // distant colonnade
    ctx.fillStyle = th.colonnade;
    for (let i = -1; i < 8; i++) {
      const x = ((i * 300 - cam.x * 0.35) % 2100 + 2100) % 2100 - 200;
      ctx.fillRect(x, 70, 54, 480); ctx.beginPath(); ctx.arc(x + 177, 150, 123, Math.PI, 0); ctx.lineTo(x + 177 + 123 - 54, 150); ctx.arc(x + 177, 150, 69, 0, Math.PI, true); ctx.fill();
    }
    // light shafts
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 4; i++) {
      const x = ((i * 520 - cam.x * 0.5) % 2080 + 2080) % 2080 - 160, sg = ctx.createLinearGradient(x, 0, x + 140, 500);
      sg.addColorStop(0, `rgba(${th.shaft},0.07)`); sg.addColorStop(1, `rgba(${th.shaft},0)`);
      ctx.fillStyle = sg; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 70, 0); ctx.lineTo(x + 230, 500); ctx.lineTo(x + 90, 500); ctx.fill();
    }
    ctx.restore();
    // drifting glyph motes
    ctx.font = `14px ${FONT}`; ctx.textAlign = 'center';
    for (let i = 0; i < 38; i++) {
      const sx = hash(i, 1) * 2400, sy = hash(i, 2) * 440 + 40, sp = 6 + hash(i, 3) * 14;
      const x = (((sx - cam.x * 0.7 + time * sp) % 1100) + 1100) % 1100 - 70, y = sy + Math.sin(time * 0.6 + i) * 14;
      ctx.fillStyle = hash(i, 4) > 0.5 ? th.moteA : th.moteB;
      ctx.fillText(th.motes[(i * 5) % th.motes.length], x, y);
    }
  }

  bgRings(ctx, cam, time, th) {                  // slow orreries of lettered rings
    for (let i = 0; i < 6; i++) {
      const cx = i * 780 + 300 - cam.x * 0.12, cy = 190 + (i % 2) * 40 - cam.y * 0.05;
      if (cx < -320 || cx > view.w + 320) continue;
      ctx.save(); ctx.translate(cx, cy);
      ctx.strokeStyle = th.ringStroke; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(0, 0, 250, 0, TAU); ctx.stroke();
      ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 200, 0, TAU); ctx.stroke();
      ctx.rotate(time * 0.035 * (i % 2 ? 1 : -1)); ctx.fillStyle = th.ringText; ctx.font = `bold 20px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (let k = 0; k < 26; k++) { ctx.save(); ctx.rotate((k / 26) * TAU); ctx.translate(0, -225); ctx.fillText(th.glyph(k), 0, 0); ctx.restore(); }
      ctx.rotate(-time * 0.07 * (i % 2 ? 1 : -1)); ctx.strokeStyle = th.ringInner; ctx.setLineDash([16, 12]); ctx.beginPath(); ctx.arc(0, 0, 150, 0, TAU); ctx.stroke();
      ctx.restore();
    }
  }

  bgGears(ctx, cam, time, th, twin) {            // toothed wheels; "twin" draws two that mesh and turn opposite ways
    const gear = (r, teeth, rot, num) => {
      ctx.save(); ctx.rotate(rot); ctx.strokeStyle = th.ringStroke; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke();
      ctx.lineWidth = 9;
      for (let k = 0; k < teeth; k++) { const a = (k / teeth) * TAU; ctx.beginPath(); ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r); ctx.lineTo(Math.cos(a) * (r + 16), Math.sin(a) * (r + 16)); ctx.stroke(); }
      ctx.fillStyle = th.ringText; ctx.font = `bold 18px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (let k = 0; k < num; k++) { ctx.save(); ctx.rotate((k / num) * TAU); ctx.translate(0, -r * 0.78); ctx.fillText(th.glyph(k), 0, 0); ctx.restore(); }
      ctx.setLineDash([12, 10]); ctx.strokeStyle = th.ringInner; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, r * 0.5, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      ctx.restore();
    };
    for (let i = 0; i < 5; i++) {
      const cx = i * 820 + 260 - cam.x * 0.12, cy = 200 + (i % 2) * 50 - cam.y * 0.05;
      if (cx < -420 || cx > view.w + 420) continue;
      ctx.save(); ctx.translate(cx, cy);
      gear(190, 22, time * 0.06 * (i % 2 ? 1 : -1), 10);
      if (twin) { ctx.translate(318, 40); gear(130, 15, -time * 0.06 * 22 / 15 * (i % 2 ? 1 : -1) + 0.2, 6); }
      ctx.restore();
    }
  }

  bgGrid(ctx, cam, time, th) {                   // giant 5x5 key squares; two cells pulse like a Playfair pair
    const S = 84;
    for (let i = 0; i < 4; i++) {
      const ox = i * 900 + 120 - cam.x * 0.14, oy = 60 - cam.y * 0.04;
      if (ox < -5 * S - 20 || ox > view.w + 20) continue;
      ctx.save(); ctx.translate(ox, oy); ctx.lineWidth = 2; ctx.font = `bold 26px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const pa = Math.floor(time * 0.5 + i * 3) % 25, pb = (pa * 7 + 3) % 25;
      for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) {
        const k = r * 5 + c, hot = k === pa || k === pb;
        ctx.strokeStyle = th.ringStroke; ctx.strokeRect(c * S, r * S, S, S);
        if (hot) { ctx.fillStyle = th.ringInner.replace('0.12', '0.35').replace('0.14', '0.35'); ctx.fillRect(c * S + 2, r * S + 2, S - 4, S - 4); }
        ctx.fillStyle = hot ? th.tick : th.ringText; ctx.fillText(th.glyph(k + i * 4), c * S + S / 2, r * S + S / 2);
      }
      ctx.restore();
    }
  }

  // ---------------------------------------------------------------- objects
  // Light link from each High Sigil to the red gate it opens, so the trigger and the target read as one thing.
  drawGateLinks(ctx, time) {
    const L = this.level;
    for (const g of L.hallGates) {
      if (g.state.open) continue;
      const b = L.gateParts(g).button; if (!b) continue;
      const gy = g.y - 70, lit = b.lit || g.state.opening, pu = 0.5 + 0.5 * Math.sin(time * 4);
      ctx.save(); ctx.lineCap = 'round';
      ctx.setLineDash(lit ? [] : [10, 8]); ctx.lineDashOffset = -time * 38;
      ctx.strokeStyle = lit ? 'rgba(143,232,255,0.9)' : `rgba(255,226,140,${0.75 + 0.25 * pu})`; ctx.lineWidth = lit ? 4 : 3.5;
      ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.quadraticCurveTo((b.x + g.x) / 2, (b.y + gy) / 2 - 40, g.x, gy); ctx.stroke(); ctx.setLineDash([]);
      if (!lit) {
        glow(ctx, b.x, b.y, 38 + pu * 14, C.amber, 0.45);
        ctx.font = `bold 12px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(7,11,24,0.85)'; ctx.fillRect(g.x - 40, gy + 18, 80, 22); ctx.strokeStyle = '#d4566e'; ctx.strokeRect(g.x - 40, gy + 18, 80, 22);
        ctx.fillStyle = '#ff9bb0'; ctx.fillText('SEALED', g.x, gy + 29);
      }
      ctx.restore();
    }
  }

  drawObjects(ctx, time) {
    const L = this.level;
    for (const o of L.objects) {
      if (o.hidden) continue;
      ctx.save(); ctx.translate(o.x, o.y);
      switch (o.type) {
        case 'checkpoint': this.drawCheckpoint(ctx, o, time, L.checkpointId === o.id); break;
        case 'sign': this.drawSign(ctx); break;
        case 'puzzle': this.drawPuzzle(ctx, o, time); break;
        case 'gate': this.drawGate(ctx, time); break;
        case 'relic': this.drawRelic(ctx, o, time); break;
        case 'block': this.drawBlock(ctx, o, time); break;
        case 'portal': this.drawPortal(ctx, o, time); break;
        case 'handle': this.drawHandle(ctx, o, time); break;
        case 'button': this.drawButton(ctx, o, time); break;
        case 'hallgate': this.drawHallGate(ctx, o, time); break;
        case 'shard': this.drawShard(ctx, o, time); break;
        case 'exit': this.drawExit(ctx, time); break;
        case 'mpick': this.drawMissionPick(ctx, o, time); break;
        case 'letter': this.drawLetter(ctx, o, time); break;
        case 'archive': this.drawArchive(ctx, o, time); break;
        case 'mbot': this.drawMissionBot(ctx, o, time); break;
        case 'aportal': this.drawArenaPortal(ctx, o, time); break;
        case 'vent': this.drawVent(ctx, o, time); break;
        default: break;
      }
      ctx.restore();
    }
    this.drawGateLinks(ctx, time);
    this.drawLockGates(ctx, time);
    this.drawBarrier(ctx, time);
  }

  // Tile gates that are not part of a puzzle (the cellar lock and the cellar door). They block movement, so they must be visible.
  drawLockGates(ctx, time) {
    for (const g of (this.level.lockGates || [])) {
      const x = g.c0 * TILE, y = g.r0 * TILE, w = (g.c1 - g.c0 + 1) * TILE, h = (g.r1 - g.r0 + 1) * TILE;
      ctx.fillStyle = '#120d1a'; ctx.fillRect(x, y, w, h);
      ctx.fillStyle = this.th.trimDark;
      for (let bx = x + 4; bx < x + w - 2; bx += 12) ctx.fillRect(bx, y, 5, h);                 // iron bars
      ctx.fillStyle = this.th.trim; ctx.fillRect(x, y, w, 3); ctx.fillRect(x, y + h - 3, w, 3);
      ctx.fillStyle = `rgba(255,77,122,${0.25 + 0.1 * Math.sin(time * 6)})`; ctx.fillRect(x, y + h / 2 - 1, w, 2);
    }
  }

  drawCheckpoint(ctx, o, time, active) {
    if (this.art) {
      const im = this.art.obelisk, h = 100, w = im.width * h / im.height;
      glow(ctx, 0, -h * 0.55, active ? 90 : 55, active ? C.amber : C.tealDark, active ? 0.55 : 0.3);
      ctx.drawImage(im, -w / 2, -h, w, h);
      ctx.save(); ctx.translate(0, -h - 12 + Math.sin(time * 2 + o.x) * 3); ctx.rotate(time * (active ? 1.2 : 0.4));
      ctx.strokeStyle = active ? C.amber : C.teal; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 13, 0, TAU); ctx.stroke();
      ctx.fillStyle = active ? C.amber : C.teal; for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; ctx.fillRect(Math.cos(a) * 13 - 2, Math.sin(a) * 13 - 2, 4, 4); }
      ctx.restore();
      return;
    }
    glow(ctx, 0, -50, active ? 90 : 55, active ? C.amber : C.tealDark, active ? 0.55 : 0.3);
    ctx.fillStyle = C.stone2; ctx.fillRect(-14, -14, 28, 14); ctx.strokeStyle = C.bronze; ctx.lineWidth = 2; ctx.strokeRect(-14, -14, 28, 14);
    ctx.fillStyle = C.stone; ctx.fillRect(-8, -62, 16, 50); ctx.strokeRect(-8, -62, 16, 50);
    ctx.save(); ctx.translate(0, -78 + Math.sin(time * 2 + o.x) * 3); ctx.rotate(time * (active ? 1.2 : 0.4));
    ctx.strokeStyle = active ? C.amber : C.teal; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 13, 0, TAU); ctx.stroke();
    ctx.fillStyle = active ? C.amber : C.teal; for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; ctx.fillRect(Math.cos(a) * 13 - 2, Math.sin(a) * 13 - 2, 4, 4); }
    ctx.restore();
  }
  drawSign(ctx) {
    if (this.art) {
      const im = this.art.sign, h = 78, w = im.width * h / im.height;
      ctx.drawImage(im, -w / 2, -h, w, h);
      const mark = { caesar: 'A\u2192D', multiplicative: '\u00d7', affine: 'ax+b', playfair: '\u25a6', final: '\u2736' }[this.level.theme] || 'A\u2192D';
      ctx.fillStyle = 'rgba(120,240,220,0.85)'; ctx.font = `bold ${mark.length > 3 ? 10 : 13}px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText(mark, 0, -h * 0.62);
      return;
    }
    ctx.fillStyle = '#3a2f20'; ctx.fillRect(-3, -34, 6, 34);
    ctx.fillStyle = '#5a4a2e'; ctx.fillRect(-18, -58, 36, 28); ctx.strokeStyle = C.bronze; ctx.lineWidth = 2; ctx.strokeRect(-18, -58, 36, 28);
    const mark = { caesar: 'A\u2192D', multiplicative: '\u00d7', affine: 'ax+b', playfair: '\u25a6', final: '\u2736' }[this.level.theme] || 'A\u2192D';
    ctx.fillStyle = 'rgba(242,180,90,0.75)'; ctx.font = `bold ${mark.length > 3 ? 12 : 15}px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText(mark, 0, -39);
  }
  drawPuzzle(ctx, o, time) {
    const solved = o.solved, col = solved ? C.amber : (o.mandatory ? C.teal : C.violet);
    glow(ctx, 0, -50, 80, col, solved ? 0.5 : 0.35 + 0.15 * Math.sin(time * 3));
    if (this.art) {
      if (o.id === 'bronze_tablet' || o.id === 'furnace_gate') {
        const im = this.art.tablet, h = 96, w = im.width * h / im.height;
        ctx.drawImage(im, -w / 2, -h, w, h);
        ctx.fillStyle = col; ctx.font = `bold 12px ${FONT}`; ctx.textAlign = 'center';
        (o.id === 'furnace_gate' ? ['BED', 'DMJ', solved ? 'FIRE' : '????'] : ['KHOOR', 'ZRUOG', solved ? 'HELLO' : '?????']).forEach((s, i) => ctx.fillText(s, 0, -h * 0.62 + i * h * 0.2));
      } else {
        const im = this.art.ring_dial, h = 104, w = im.width * h / im.height;
        ctx.save(); ctx.translate(0, -h / 2); ctx.rotate(solved ? 0.4 : time * 0.25 * (o.mandatory ? 1 : -1));
        ctx.drawImage(im, -w / 2, -h / 2, w, h);
        ctx.restore();
        ctx.strokeStyle = col; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(0, -h / 2, h * 0.42, 0, TAU); ctx.stroke();
        if (!o.mandatory && !solved) { ctx.fillStyle = C.violet; ctx.font = `10px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText('optional', 0, -h - 8); }
      }
      if (solved) { ctx.fillStyle = C.amber; ctx.font = `bold 18px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText('\u2713', 0, -104); }
      return;
    }
    if (o.id === 'bronze_tablet') {
      ctx.fillStyle = '#2b3350'; ctx.fillRect(-26, -78, 52, 78); ctx.strokeStyle = C.bronze; ctx.lineWidth = 3; ctx.strokeRect(-26, -78, 52, 78);
      ctx.fillStyle = col; ctx.font = `bold 15px ${FONT}`; ctx.textAlign = 'center';
      ['KHOOR', 'ZRUOG', solved ? 'HELLO' : '?????'].forEach((s, i) => ctx.fillText(s, 0, -56 + i * 22));
    } else {
      ctx.fillStyle = C.stone2; ctx.fillRect(-18, -16, 36, 16); ctx.strokeStyle = C.bronze; ctx.lineWidth = 2; ctx.strokeRect(-18, -16, 36, 16);
      ctx.save(); ctx.translate(0, -52); ctx.rotate(solved ? 0.4 : time * 0.5 * (o.mandatory ? 1 : -1.4));
      ctx.strokeStyle = col; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(0, 0, 30, 0, TAU); ctx.stroke();
      ctx.fillStyle = col; ctx.font = `bold 11px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (let k = 0; k < 13; k++) { ctx.save(); ctx.rotate((k / 13) * TAU); ctx.translate(0, -22); ctx.fillText(String.fromCharCode(65 + k * 2 % 26), 0, 0); ctx.restore(); }
      ctx.restore();
      if (!o.mandatory && !solved) { ctx.fillStyle = C.violet; ctx.font = `10px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText('optional', 0, -92); }
    }
    if (solved) { ctx.fillStyle = C.amber; ctx.font = `bold 18px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText('\u2713', 0, -92); }
  }

  drawGate(ctx, time) {
    const g = this.level.gate, open = g.openT, h = FLOOR_Y - 64;
    ctx.save(); ctx.translate(0, 0);
    if (this.art) {
      const im = this.art.gate_door, dw = im.width * h / im.height;
      if (open < 1) {
        const slide = open * (dw / 2 + 30);
        for (const s of [-1, 1]) {
          const hw = im.width / 2;
          const sx = s < 0 ? 0 : hw;
          ctx.drawImage(im, sx, 0, hw, im.height, s < 0 ? -dw / 2 - slide : slide, -h, dw / 2, h);
        }
        // sealing ring: rotates while sealed, flares when opening
        ctx.save(); ctx.translate(0, -h / 2); ctx.rotate(time * (0.4 + open * 7));
        const col = open > 0 ? C.amber : C.danger;
        glow(ctx, 0, 0, 110, col, 0.3 + open * 0.4);
        ctx.strokeStyle = col; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.arc(0, 0, h * 0.21, 0, TAU); ctx.stroke();
        ctx.restore();
      } else {
        // open passage: no painted void at all — the hall backdrop continues through the doorway (a dark slab read as a bug on phones)
        glow(ctx, 0, -h * 0.22, 130, C.amber, 0.22);
        glow(ctx, 0, -h / 2, 150, C.amber, 0.14);
        ctx.drawImage(im, 0, 0, im.width, 26, -dw / 2, -h, dw, 26 * h / im.height);
      }
      ctx.restore();
      return;
    }
    // doorway frame
    if (open < 1) {
      const slide = open * 62;
      for (const s of [-1, 1]) {
        ctx.save(); ctx.translate(s * (32 + slide), 0);
        ctx.fillStyle = C.stone2; ctx.fillRect(-32, -h, 64, h); ctx.strokeStyle = C.bronze; ctx.lineWidth = 3; ctx.strokeRect(-31, -h + 1, 62, h - 2);
        ctx.fillStyle = 'rgba(242,180,90,0.25)'; ctx.font = `bold 22px ${FONT}`; ctx.textAlign = 'center';
        for (let i = 0; i < 9; i++) ctx.fillText(String.fromCharCode(65 + ((i * 3 + (s > 0 ? 13 : 0)) % 26)), 0, -h + 40 + i * 40);
        ctx.restore();
      }
      // sealing ring: rotates while sealed, flares when opening
      ctx.save(); ctx.translate(0, -h / 2); ctx.rotate(time * (0.5 + open * 8));
      const col = open > 0 ? C.amber : C.danger;
      glow(ctx, 0, 0, 120, col, 0.35 + open * 0.4);
      ctx.strokeStyle = col; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(0, 0, 46, 0, TAU); ctx.stroke();
      ctx.fillStyle = col; ctx.font = `bold 16px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (let k = 0; k < 26; k++) { ctx.save(); ctx.rotate((k / 26) * TAU); ctx.translate(0, -60); ctx.fillText(String.fromCharCode(65 + k), 0, 0); ctx.restore(); }
      ctx.restore();
    } else {
      glow(ctx, 0, -h / 2, 150, C.amber, 0.14);
      ctx.fillStyle = C.bronzeDark; ctx.fillRect(-72, -h, 10, h); ctx.fillRect(62, -h, 10, h); ctx.fillRect(-72, -h, 144, 12);
      ctx.fillStyle = C.bronze; ctx.fillRect(-72, -h, 144, 4);
    }
    ctx.restore();
  }

  // ---- Zone 1 physics-puzzle props: painted to match the rotunda art (violet stone, gilt trim, teal glyph-light) ----
  stoneFace(ctx, x, y, w, h, lit) {
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, lit ? '#4a4378' : '#3d3764'); g.addColorStop(0.5, '#2c2749'); g.addColorStop(1, '#1b1733');
    ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = 'rgba(255,255,255,0.10)'; ctx.fillRect(x, y, w, 2);          // top bevel
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(x, y + h - 2, w, 2); ctx.fillRect(x + w - 2, y, 2, h);
  }
  gilt(ctx, x, y, w, h, lw = 2) {
    ctx.strokeStyle = '#7a5a2a'; ctx.lineWidth = lw + 1.5; ctx.strokeRect(x, y, w, h);
    ctx.strokeStyle = '#d9a64a'; ctx.lineWidth = lw; ctx.strokeRect(x, y, w, h);
  }
  drawRelic(ctx, o, time) {
    const bob = Math.sin(time * 2.1) * 3;
    this.stoneFace(ctx, -13, -24, 26, 24); this.gilt(ctx, -13, -24, 26, 24, 1.5);
    this.stoneFace(ctx, -17, -30, 34, 7, true); this.gilt(ctx, -17, -30, 34, 7, 1.5);
    glow(ctx, 0, -50 + bob, 46, C.teal, 0.55);
    ctx.save(); ctx.translate(0, -50 + bob); ctx.rotate(time * 0.6);
    ctx.fillStyle = '#e8fffb'; ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(7, 0); ctx.lineTo(0, 11); ctx.lineTo(-7, 0); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = C.teal; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
  }
  drawShard(ctx, o, time) {
    const bob = Math.sin(time * 2.3 + o.x) * 4;
    glow(ctx, 0, -34 + bob, 40, '#8fe8ff', 0.5);
    ctx.save(); ctx.translate(0, -34 + bob);
    ctx.fillStyle = '#c9f6ff'; ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(8, -2); ctx.lineTo(4, 12); ctx.lineTo(-5, 10); ctx.lineTo(-8, -3); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(3, -2); ctx.lineTo(-2, 8); ctx.lineTo(-8, -3); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#d9a64a'; ctx.lineWidth = 1.5; ctx.stroke(); ctx.restore();
  }
  drawBlock(ctx, o, time) {
    const b = (this.level.blocks || []).find((q) => q.id === o.id) || this.level.block; if (!b) return;
    const dx = b.x - o.x, dy = (b.y + b.h) - o.y;                              // block bottom relative to object anchor
    ctx.save(); ctx.translate(dx + b.w / 2, dy);
    const x = -b.w / 2, y = -b.h, w = b.w, h = b.h;
    this.stoneFace(ctx, x, y, w, h, true);
    // chiselled panel + gilt corner caps
    ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 2; ctx.strokeRect(x + 7, y + 9, w - 14, h - 18);
    ctx.strokeStyle = 'rgba(217,166,74,0.55)'; ctx.lineWidth = 1; ctx.strokeRect(x + 8, y + 10, w - 14, h - 18);
    ctx.fillStyle = '#d9a64a';
    for (const [cx, cy] of [[x, y], [x + w - 7, y], [x, y + h - 7], [x + w - 7, y + h - 7]]) ctx.fillRect(cx, cy, 7, 7);
    ctx.fillStyle = '#7a5a2a'; for (const [cx, cy] of [[x, y], [x + w - 7, y], [x, y + h - 7], [x + w - 7, y + h - 7]]) ctx.fillRect(cx + 2, cy + 2, 3, 3);
    glow(ctx, 0, -h / 2, 22, C.teal, 0.25);
    ctx.save(); ctx.translate(0, -h / 2); ctx.rotate(Math.PI / 4);              // carved diamond sigil, teal-filled
    ctx.strokeStyle = 'rgba(127,224,208,0.9)'; ctx.lineWidth = 2; ctx.strokeRect(-7, -7, 14, 14);
    ctx.fillStyle = 'rgba(127,224,208,0.25)'; ctx.fillRect(-7, -7, 14, 14); ctx.restore();
    ctx.restore();
  }
  drawHandle(ctx, o, time) {
    this.stoneFace(ctx, -12, -14, 24, 14); this.gilt(ctx, -12, -14, 24, 14, 1.5);
    ctx.fillStyle = '#05030c'; ctx.fillRect(-3, -14, 6, 4);                    // slot
    ctx.save(); ctx.translate(0, -12); ctx.rotate(-0.7 + Math.sin(time * 1.3) * 0.03);
    ctx.strokeStyle = '#7a5a2a'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -26); ctx.stroke();
    ctx.strokeStyle = '#d9a64a'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -26); ctx.stroke();
    glow(ctx, 0, -28, 14, C.teal, 0.5);
    ctx.fillStyle = '#7fe0d0'; ctx.beginPath(); ctx.arc(0, -28, 4.5, 0, TAU); ctx.fill(); ctx.strokeStyle = '#d9a64a'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.restore();
  }
  drawButton(ctx, o, time) {
    const lit = !!o.lit;
    glow(ctx, 0, 0, lit ? 56 : 34, lit ? C.amber : C.teal, lit ? 0.6 + Math.sin(time * 5) * 0.15 : 0.28 + Math.sin(time * 2.4) * 0.08);
    this.stoneFace(ctx, -14, -14, 28, 28, lit); this.gilt(ctx, -14, -14, 28, 28, 2);
    ctx.save(); ctx.rotate(Math.PI / 4);
    ctx.fillStyle = lit ? '#ffe9a8' : '#2a6f68'; ctx.fillRect(-6.5, -6.5, 13, 13);
    ctx.strokeStyle = lit ? '#fff7d6' : C.teal; ctx.lineWidth = 1.5; ctx.strokeRect(-6.5, -6.5, 13, 13); ctx.restore();
    ctx.strokeStyle = 'rgba(217,166,74,0.5)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(-8, 14); ctx.lineTo(-8, 22); ctx.moveTo(8, 14); ctx.lineTo(8, 22); ctx.stroke();
  }
  // Portcullis gate in the palace's own stone and gilt: slides up into the lintel when its sigil is struck.
  drawHallGate(ctx, o, time) {
    const g = o.state, r = o.rect; if (!g) return;
    const w = (r.c1 - r.c0 + 1) * TILE, x0 = -w / 2;                         // anchor is the gate's centre
    const top = (r.r0 * TILE) - o.y, h = -top, slide = g.openT * (h + 16);
    if (g.openT >= 1) { glow(ctx, 0, top / 2, 90, C.amber, 0.10); return; }
    ctx.save(); ctx.beginPath(); ctx.rect(x0 - 6, top, w + 12, h); ctx.clip();
    ctx.translate(0, -slide);
    const gr = ctx.createLinearGradient(x0, 0, x0 + w, 0); gr.addColorStop(0, '#171229'); gr.addColorStop(0.5, '#241d3f'); gr.addColorStop(1, '#171229');
    ctx.fillStyle = gr; ctx.fillRect(x0, top, w, h);
    ctx.strokeStyle = '#7a5a2a'; ctx.lineWidth = 5;
    for (let i = 0; i <= 4; i++) { const x = x0 + 8 + i * (w - 16) / 4; ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, 0); ctx.stroke(); }
    ctx.strokeStyle = '#d9a64a'; ctx.lineWidth = 2.5;
    for (let i = 0; i <= 4; i++) { const x = x0 + 8 + i * (w - 16) / 4; ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, 0); ctx.stroke(); }
    for (let y = top + 14; y < 0; y += 72) { ctx.fillStyle = '#7a5a2a'; ctx.fillRect(x0, y, w, 6); ctx.fillStyle = '#d9a64a'; ctx.fillRect(x0, y, w, 2.5); }
    ctx.save(); ctx.translate(x0 + w / 2, top + Math.min(h / 2, 120)); ctx.rotate(time * 0.5);
    const col = g.openT > 0 ? C.amber : C.teal; glow(ctx, 0, 0, 48, col, 0.4);
    ctx.fillStyle = 'rgba(10,7,20,0.8)'; ctx.beginPath(); ctx.arc(0, 0, 22, 0, TAU); ctx.fill();
    ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 22, 0, TAU); ctx.stroke();
    ctx.fillStyle = col; for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; ctx.fillRect(Math.cos(a) * 22 - 2, Math.sin(a) * 22 - 2, 4, 4); }
    ctx.restore(); ctx.restore();
  }

  drawPortal(ctx, o, time) {
    const col = o.hue === 'amber' ? '#f2b45a' : '#7fe0d0';
    const spin = time * 2.4;
    glow(ctx, 0, o.flat ? -4 : 0, 40, col, 0.4 + Math.sin(time * 3) * 0.1);
    ctx.save();
    if (o.flat) {                                           // floor ring: squashed ellipse on the ground
      ctx.translate(0, -3); ctx.scale(1, 0.32);
      ctx.strokeStyle = col; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(0, 0, 22, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(0, 0, 15, spin, spin + Math.PI * 1.4); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, 15, spin + Math.PI, spin + Math.PI * 2.4); ctx.stroke();
    } else {                                                // wall ring: full ellipse on the pillar face
      ctx.strokeStyle = col; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.ellipse(0, 0, 13, 26, 0, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.ellipse(0, 0, 8, 19, 0, spin, spin + Math.PI * 1.4); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(0, 0, 8, 19, 0, spin + Math.PI, spin + Math.PI * 2.4); ctx.stroke();
    }
    ctx.restore();
  }

  // ---- Zone 1 side-mission props
  drawMissionPick(ctx, o, time) {
    const key = o.mission === 'm4', col = key ? '#cfd8e8' : '#f2b45a', bob = Math.sin(time * 2.4 + o.x) * 4;
    glow(ctx, 0, -30 + bob, 34, col, 0.45);
    ctx.save(); ctx.translate(0, -30 + bob); ctx.rotate(Math.sin(time * 1.2) * 0.15);
    ctx.fillStyle = key ? '#aeb8c8' : '#d9a64a'; ctx.strokeStyle = '#fff3cf'; ctx.lineWidth = 1.5;
    if (key) { ctx.beginPath(); ctx.arc(0, -4, 7, 0, TAU); ctx.fill(); ctx.stroke(); ctx.fillRect(-2, 2, 4, 16); ctx.fillRect(2, 11, 6, 3); ctx.fillRect(2, 6, 5, 3); }
    else { ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(10, -3); ctx.lineTo(6, 12); ctx.lineTo(-6, 12); ctx.lineTo(-10, -3); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = 'rgba(122,70,20,0.7)'; ctx.fillRect(-3, -4, 6, 10); }
    ctx.restore();
  }
  drawLetter(ctx, o, time) {
    if (!o.read) glow(ctx, 0, -18, 26, '#f2d28a', 0.3 + Math.sin(time * 3) * 0.1);
    ctx.fillStyle = o.read ? '#9a8a68' : '#e8d8a8'; ctx.strokeStyle = '#6b5530'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.roundRect(-14, -26, 28, 22, 3); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 1; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(-9, -21 + i * 6); ctx.lineTo(9, -21 + i * 6); ctx.stroke(); }
  }
  drawArchive(ctx, o, time) {
    const open = o.opened;
    if (!open) glow(ctx, 0, -22, 40, '#7fe0d0', 0.3 + Math.sin(time * 2.4) * 0.1);
    ctx.fillStyle = '#4a3a2a'; ctx.strokeStyle = '#d9a64a'; ctx.lineWidth = 2;
    ctx.fillRect(-20, -26, 40, 26); ctx.strokeRect(-20, -26, 40, 26);
    ctx.fillStyle = '#5a4630'; ctx.beginPath(); if (open) { ctx.moveTo(-20, -26); ctx.lineTo(-16, -44); ctx.lineTo(20, -44); ctx.lineTo(20, -26); } else { ctx.moveTo(-20, -26); ctx.quadraticCurveTo(0, -42, 20, -26); } ctx.fill(); ctx.stroke();
    ctx.fillStyle = open ? '#7fe0d0' : '#d9a64a'; ctx.fillRect(-3, -22, 6, 8);
  }
  drawMissionBot(ctx, o, time) {
    const on = o.fixed;
    ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(0, 2, 20, 5, 0, 0, TAU); ctx.fill();
    if (!WorldRenderer._robot) WorldRenderer.preloadRobot();
    const R = WorldRenderer._robotDone;
    if (R) {
      // same painted robot the enemies use, so the broken robot reads as one of theirs
      const fr = R.man.frames.idle, im = R.img.idle, S = 0.24;
      ctx.save();
      if (on) {
        ctx.drawImage(im, -fr.px * S, -fr.py * S, fr.w * S, fr.h * S);
        glow(ctx, 0, -18, 26, '#7fe0d0', 0.22 + 0.12 * Math.sin(time * 5));   // fixed: soft teal heartbeat
      } else {
        ctx.translate(8, -8); ctx.rotate(-1.52);                                // broken: flat on its back on the floor
        ctx.drawImage(this.dimmed(im), -fr.px * S, -fr.py * S, fr.w * S, fr.h * S);   // powered down (cached, dimmed once)
        ctx.restore();
        const sx = 8 + Math.sin(time * 7) * 2;                                  // loose spark off the shell
        if (Math.sin(time * 3.7) > 0.35) glow(ctx, sx + 4, -16, 18, '#ffd98a', 0.7);
        ctx.strokeStyle = '#ffd98a'; ctx.lineWidth = 2; ctx.beginPath();
        ctx.moveTo(sx, -10); ctx.lineTo(sx + 6, -16); ctx.lineTo(sx + 2, -23); ctx.stroke();
        // scattered debris around the wreck so it reads as destroyed, not decor
        ctx.fillStyle = '#3a4150';
        ctx.fillRect(-26, -4, 5, 4); ctx.fillRect(18, -3, 4, 3); ctx.fillRect(-14, -2, 3, 2);
        ctx.strokeStyle = '#2a2f3a'; ctx.strokeRect(-26, -4, 5, 4); ctx.strokeRect(18, -3, 4, 3);
        return;
      }
      ctx.restore();
      return;
    }
    const col = on ? '#7fe0d0' : '#a05a4a';
    ctx.fillStyle = '#5a6272'; ctx.strokeStyle = '#2a2f3a'; ctx.lineWidth = 2;
    ctx.fillRect(-13, -26, 26, 24); ctx.strokeRect(-13, -26, 26, 24);                       // body
    ctx.fillRect(-9, -2, 7, 6); ctx.fillRect(2, -2, 7, 6);                                   // feet
    const tilt = on ? 0 : -0.25; ctx.save(); ctx.translate(0, -30); ctx.rotate(tilt);
    ctx.fillStyle = '#6b7488'; ctx.fillRect(-10, -14, 20, 14); ctx.strokeRect(-10, -14, 20, 14);
    ctx.fillStyle = col; ctx.globalAlpha = on ? 0.7 + Math.sin(time * 5) * 0.3 : 0.35; ctx.fillRect(-6, -9, 12, 4); ctx.globalAlpha = 1;
    ctx.restore();
    ctx.fillStyle = col; ctx.fillRect(-4, -18, 8, 5);                                        // chest light
    if (!on) { ctx.strokeStyle = '#ffd98a'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(14, -34); ctx.lineTo(20, -40); ctx.lineTo(16, -46); ctx.stroke(); }   // loose spark
  }
  drawArenaPortal(ctx, o, time) {
    const col = o.hue === 'amber' ? '#f2b45a' : '#7fe0d0', spin = time * 2.2, ry = o.rh / 2;
    glow(ctx, 0, 0, 70, col, 0.35 + Math.sin(time * 3) * 0.08);
    ctx.strokeStyle = col; ctx.lineWidth = 5; ctx.beginPath(); ctx.ellipse(0, 0, 14, ry, 0, 0, TAU); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(0, 0, 8, ry - 10, 0, spin, spin + Math.PI * 1.4); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, 0, 8, ry - 10, 0, spin + Math.PI, spin + Math.PI * 2.4); ctx.stroke();
  }

  drawBarrier(ctx, time) {
    const L = this.level, x = L.barrierCol * TILE;
    if (L.map.get(L.barrierCol, 5) !== T.BARRIER) return;
    const g = ctx.createLinearGradient(x, 0, x + TILE, 0);
    g.addColorStop(0, 'rgba(255,77,122,0)'); g.addColorStop(0.5, `rgba(255,77,122,${0.5 + 0.2 * Math.sin(time * 8)})`); g.addColorStop(1, 'rgba(255,77,122,0)');
    ctx.fillStyle = g; ctx.fillRect(x - 6, 2 * TILE, TILE + 12, 12 * TILE);
    ctx.fillStyle = 'rgba(255,200,215,0.7)'; ctx.font = `bold 16px ${FONT}`; ctx.textAlign = 'center';
    for (let i = 0; i < 10; i++) ctx.fillText(String.fromCharCode(65 + ((i * 5 + Math.floor(time * 4)) % 26)), x + 16, 2 * TILE + 24 + i * 38);
  }

  drawExit(ctx, time) {
    if (this.art) {
      const im = this.art.ring_dial, h = 130, w = im.width * h / im.height;
      glow(ctx, 0, -h / 2, 120, C.teal, 0.5 + 0.2 * Math.sin(time * 2));
      ctx.save(); ctx.translate(0, -h / 2); ctx.rotate(time * 0.3);
      ctx.drawImage(im, -w / 2, -h / 2, w, h);
      ctx.restore();
      ctx.fillStyle = C.teal; ctx.font = `bold 20px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText('I', 0, -h / 2 + 7);
      return;
    }
    glow(ctx, 0, -60, 120, C.teal, 0.5 + 0.2 * Math.sin(time * 2));
    ctx.fillStyle = '#0b1d26'; ctx.beginPath(); ctx.moveTo(-30, 0); ctx.lineTo(-30, -70); ctx.arc(0, -70, 30, Math.PI, 0); ctx.lineTo(30, 0); ctx.fill();
    ctx.strokeStyle = C.teal; ctx.lineWidth = 4; ctx.stroke();
    ctx.fillStyle = C.teal; ctx.font = `bold 22px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText('I', 0, -40);
  }

  // Letter crystals for the strike puzzles.
  drawStrike(ctx, S, time) {
    if (!S) return;
    const dial = S.mode === 'dial', letter = (v) => (dial ? String(v) : String.fromCharCode(65 + v));
    const crystal = (c, i, v, ghost) => {
      ctx.save(); ctx.translate(c.x, c.y);
      if (!ghost) { ctx.fillStyle = C.stone2; ctx.fillRect(-15, -10, 30, 10); ctx.strokeStyle = C.bronze; ctx.lineWidth = 2; ctx.strokeRect(-15, -10, 30, 10); }
      const bob = Math.sin(time * 2 + i) * 3, pul = ghost ? 0 : c.pulse, err = ghost ? 0 : c.err;
      ctx.translate(0, -36 + bob); const sc = 1 + 0.3 * pul;
      const col = ghost ? C.amber : (err > 0 ? C.danger : C.teal);
      glow(ctx, 0, 0, 52, col, ghost ? 0.3 : 0.45 + 0.4 * pul);
      ctx.scale(sc, sc); ctx.beginPath(); ctx.moveTo(0, -20); ctx.lineTo(15, 0); ctx.lineTo(0, 20); ctx.lineTo(-15, 0); ctx.closePath();
      if (ghost) { ctx.setLineDash([5, 4]); ctx.strokeStyle = C.amber; ctx.lineWidth = 2.5; ctx.stroke(); ctx.setLineDash([]); }
      else { ctx.fillStyle = err > 0 ? '#5a1a30' : '#12474a'; ctx.fill(); ctx.strokeStyle = err > 0 ? C.danger : '#bff6ec'; ctx.lineWidth = 2.5; ctx.stroke(); }
      ctx.fillStyle = ghost ? C.amber : C.bone; ctx.font = `bold 21px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(letter(v), 0, 1);
      if (dial && c.label) { ctx.fillStyle = C.amber; ctx.font = `bold 13px ${FONT}`; ctx.fillText(c.label, 0, -30); }
      if (!ghost) {   // arrows show both ways: strike from the LEFT to go forward, from the RIGHT to go back
        ctx.font = `bold 12px ${FONT}`; ctx.fillStyle = `rgba(242,180,90,${0.5 + 0.4 * Math.sin(time * 5)})`; ctx.fillText('\u25C0', -25, 1); ctx.fillText('\u25B6', 25, 1);
      }
      ctx.restore();
    };
    S.crystals.forEach((c, i) => crystal(c, i, c.v, false));
    if (S.mode === 'key') {
      const c0 = S.crystals[0];
      crystal({ x: c0.x - 95, y: c0.y }, 9, S.goal, true);
      ctx.save(); ctx.fillStyle = C.amber; ctx.font = `bold 12px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText('GOAL', c0.x - 95, c0.y - 70);
      ctx.fillStyle = C.bone; ctx.font = `bold 15px ${FONT}`; ctx.fillText(`steps: ${(c0.v - c0.start + 26) % 26}`, c0.x, c0.y - 70); ctx.restore();
    }
  }

  // Clockwork guard, side profile, feet planted: bronze-trimmed violet plating, teal glyph core, jointed arms and legs.
  drawRobot(ctx, e, time) {
    if (!WorldRenderer._robot) WorldRenderer.preloadRobot();
    const R = WorldRenderer._robotDone;
    if (R) {
      const st = e.state, moving = st === 'patrol' && Math.abs(e.vx || 0) > 5;
      const name = st === 'stagger' ? 'hit' : (st === 'wind' || st === 'lunge' || st === 'tired') ? st
        : moving ? 'w' + (1 + Math.floor((e.travel || 0) / 48 * 6) % 6) : 'idle';
      const fr = R.man.frames[name], im = R.img[name], S = 0.24, d = e.dir || 1;
      ctx.translate(0, e.h / 2);                         // feet at y = 0
      glow(ctx, 0, -22, 34, st === 'wind' || st === 'lunge' ? '#ffd27a' : '#d9a64a', st === 'wind' || st === 'lunge' ? 0.3 : 0.1);
      ctx.scale(d, 1);
      drawFlash(ctx, e.flash > 0, im, -fr.px * S, -fr.py * S, fr.w * S, fr.h * S);
      return;
    }
    const f = e.flash > 0, d = e.dir || 1, st = e.state;
    const wind = st === 'wind', lunge = st === 'lunge', tired = st === 'tired', stag = st === 'stagger';
    const eye = wind || lunge ? '#ff4d7a' : tired ? '#6f7a92' : C.teal;
    const ph = e.walk, sw = Math.sin(ph) * (lunge ? 0.9 : 0.55), bob = (wind || tired || stag) ? 0 : Math.abs(Math.sin(ph)) * 1.5;
    ctx.translate(0, e.h / 2);                       // feet at y = 0
    ctx.scale(d * 1.18, 1.18);
    glow(ctx, 0, -22, 34, eye, wind || lunge ? 0.35 : 0.14);
    const mkg = (x0, y0, x1, y1) => { const gg = ctx.createLinearGradient(x0, y0, x1, y1); gg.addColorStop(0, '#6a5ca8'); gg.addColorStop(0.45, '#3b3463'); gg.addColorStop(1, '#221d40'); return gg; };
    const plate = f ? '#ffffff' : mkg(-8, -46, 9, -10), plateHi = f ? '#ffffff' : '#554a8a', dark = f ? '#ffffff' : '#1b1733', gold = '#d9a64a';
    const limb = (x, y, a1, l1, a2, l2, w, col) => {                      // two-segment limb with a gilt joint
      const x1 = x + Math.sin(a1) * l1, y1 = y + Math.cos(a1) * l1, x2 = x1 + Math.sin(a1 + a2) * l2, y2 = y1 + Math.cos(a1 + a2) * l2;
      ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      ctx.fillStyle = gold; ctx.beginPath(); ctx.arc(x1, y1, w * 0.55, 0, TAU); ctx.fill();
      return [x2, y2];
    };
    // far arm + far leg (darker)
    const armBack = wind ? -2.5 : lunge ? -1.2 : tired ? 0.3 : -sw;
    limb(2, -29 - bob, armBack, 8, 0.5, 8, 4, dark);
    const [fx, fy] = limb(-1, -15 - bob, sw, 8, -Math.max(0, sw) * 0.9, 8, 5, dark);
    ctx.fillStyle = dark; ctx.fillRect(fx - 2, Math.min(-2, fy - 1), 8, 3);
    // near leg
    const [nx, ny] = limb(2, -15 - bob, -sw, 8, Math.max(0, -sw) * 0.9, 8, 5, plate);
    ctx.fillStyle = plate; ctx.fillRect(nx - 2, Math.min(-3, ny - 2), 9, 4); ctx.fillStyle = gold; ctx.fillRect(nx - 2, Math.min(-3, ny - 2), 9, 1.2);
    // torso
    ctx.fillStyle = plate; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-8, -35 - bob, 17, 21, 4) : ctx.rect(-8, -35 - bob, 17, 21); ctx.fill();
    ctx.fillStyle = plateHi; ctx.fillRect(-7, -34 - bob, 15, 3);
    ctx.strokeStyle = gold; ctx.lineWidth = 1.4; ctx.strokeRect(-7.5, -34.5 - bob, 16, 20);
    glow(ctx, 1, -25 - bob, 11, eye, 0.7);
    ctx.fillStyle = eye; ctx.beginPath(); ctx.arc(1, -25 - bob, 3.2, 0, TAU); ctx.fill();             // glyph core
    // head: helm with a visor slit
    ctx.fillStyle = plate; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-6, -46 - bob + (tired ? 3 : 0), 14, 12, 4) : ctx.rect(-6, -46 - bob, 14, 12); ctx.fill();
    ctx.strokeStyle = gold; ctx.lineWidth = 1.2; ctx.strokeRect(-5.5, -45.5 - bob + (tired ? 3 : 0), 13, 11);
    ctx.fillStyle = '#05030c'; ctx.fillRect(0, -42 - bob + (tired ? 3 : 0), 8, 3.5);
    ctx.fillStyle = eye; ctx.fillRect(3, -41.5 - bob + (tired ? 3 : 0), 4.5, 2.4);
    ctx.fillStyle = gold; ctx.fillRect(-1, -49 - bob + (tired ? 3 : 0), 3, 4);                          // crest
    // near arm (the swinging / raised one)
    const armFront = wind ? -2.7 : lunge ? 1.6 : tired ? 0.2 : sw;
    const [hx, hy] = limb(5, -30 - bob, armFront, 8, wind ? -0.3 : 0.5, 8, 4.5, plate);
    ctx.fillStyle = gold; ctx.beginPath(); ctx.arc(hx, hy, 3, 0, TAU); ctx.fill();
    if (wind) { ctx.strokeStyle = '#ff4d7a'; ctx.globalAlpha = 0.6 + 0.4 * Math.sin(time * 30); ctx.lineWidth = 2; ctx.strokeRect(-12, -52, 24, 54); ctx.globalAlpha = 1; }
  }

  // Steam vent (Zone 2): painted grate on a basalt mound, animated steam wisps, a tall blast column for a moment after it fires.
  drawVent(ctx, o, time) {
    const im = this.art && this.art.vent, w = 74, h = im ? im.height * w / im.width : 40;
    glow(ctx, 0, -h * 0.55, 46, '#ff8a2a', 0.35 + 0.15 * Math.sin(time * 4 + o.x));
    if (im) ctx.drawImage(im, -w / 2, -h + 4, w, h);
    else { ctx.fillStyle = '#3a3036'; ctx.fillRect(-30, -14, 60, 14); ctx.fillStyle = '#ff8a2a'; ctx.fillRect(-18, -12, 36, 4); }
    const fire = Math.max(0, o.fireT || 0);
    ctx.save(); ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 5; i++) {
      const ph = ((time * 0.7 + i / 5 + o.x * 0.013) % 1), rise = ph * (fire > 0 ? 150 : 46), sz = (6 + ph * 14) * (fire > 0 ? 1.6 : 1);
      ctx.fillStyle = `rgba(232,224,214,${(1 - ph) * (fire > 0 ? 0.5 : 0.22)})`;
      ctx.beginPath(); ctx.arc(Math.sin(time * 2 + i * 2) * 6 * ph, -h * 0.7 - rise, sz, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  drawEmber(ctx, e, time) {
    if (!WorldRenderer._ember) WorldRenderer.preloadEmber();
    const E = WorldRenderer._emberDone; if (!E) return false;
    const st = e.state, flash = e.flash > 0;
    let name, S, d = e.dir || 1, cy = 0;
    if (e.type === 'ember') {
      name = st === 'curl' ? 'cr_curl' : st === 'roll' ? (Math.floor(time * 14) % 2 ? 'cr_roll' : 'cr_ball') : st === 'open' ? 'cr_open'
        : e.kbT > 0 ? 'cr_hit' : 'cr_walk' + (1 + Math.floor((e.travel || 0) / 14) % 3);
      S = 0.42; ctx.translate(0, e.h / 2);                    // feet at y = 0
      if (st === 'curl') glow(ctx, 0, -18, 34, '#ff5a2a', 0.35 + 0.3 * Math.sin(time * 30));
      else if (st === 'roll') glow(ctx, 0, -18, 36, '#ff8a2a', 0.35);
    } else {
      name = st === 'tele' ? 'bat_tele' : st === 'dive' ? 'bat_dive' : e.kbT > 0 ? 'bat_hit' : st === 'return' ? 'bat_recover' : (Math.floor(time * 7 + e.x * 0.01) % 2 ? 'bat_hover1' : 'bat_hover2');
      S = 0.36;
      if (st === 'tele') glow(ctx, 0, 0, 44, '#ff3a2a', 0.45 + 0.3 * Math.sin(time * 28));
      if (st === 'dive') d = e.vx >= 0 ? -1 : 1;              // art faces left
    }
    const fr = E.man.frames[name], im = E.img[name];
    ctx.scale(-d, 1);                                         // sheets face left
    if (e.type === 'ember') drawFlash(ctx, flash, im, -fr.px * S, -fr.py * S, fr.w * S, fr.h * S);
    else drawFlash(ctx, flash, im, -fr.w * S / 2, -fr.h * S / 2, fr.w * S, fr.h * S);
    return true;
  }

  drawEnemies(ctx, time) {
    const R = WorldRenderer._robotDone;
    const CC = WorldRenderer._clipsDone;
    if (this.level.corpses) for (const c of this.level.corpses) {      // destroyed robots: the same body lying where it fell
      const al = c.t > 4.5 ? Math.max(0, 1 - (c.t - 4.5) / 1.2) : 1;
      if (al <= 0) continue;
      if (CC && CC.img.robot_death) {
        const m = CC.man.robot_death, S = 0.40;
        ctx.save(); ctx.translate(c.x, c.y); ctx.scale(c.dir, 1); ctx.globalAlpha = al;
        ctx.drawImage(CC.img.robot_death, (m.n - 1) * m.w, 0, m.w, m.h, -m.w * S / 2, -m.h * S, m.w * S, m.h * S);
        ctx.restore();
      } else if (R) {
        const fr = R.man.frames.death, S = 0.24;
        ctx.save(); ctx.translate(c.x, c.y); ctx.scale(c.dir, 1); ctx.globalAlpha = al;
        ctx.drawImage(R.img.death, -fr.px * S, -fr.py * S, fr.w * S, fr.h * S); ctx.restore();
      }
    }
    for (const e of this.level.enemies) {
      ctx.save(); ctx.translate(e.x + e.w / 2, e.y + e.h / 2);
      const f = e.flash > 0;
      if (f) { const k = ease.outQuad(clamp01(e.flash / 0.15)), fy = e.h / 2; ctx.translate(0, fy); ctx.scale(1 + 0.10 * k, 1 - 0.09 * k); ctx.translate(0, -fy); }   // hit squash, eased out
      if (this.drawEnemyClip(ctx, e)) { ctx.restore(); continue; }
      if (e.type === 'robot') { this.drawRobot(ctx, e, time); ctx.restore(); continue; }
      if ((e.type === 'ember' || e.type === 'bat') && this.drawEmber(ctx, e, time)) { ctx.restore(); continue; }
      if (e.type === 'crawler') {
        glow(ctx, 0, 0, 30, C.violet, 0.25);
        ctx.fillStyle = f ? '#fff' : '#2a2148'; ctx.strokeStyle = C.violet; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(0, 2, 14, 10, 0, Math.PI, 0); ctx.lineTo(14, 10); ctx.lineTo(-14, 10); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = C.violet; for (let i = -2; i <= 2; i += 2) { const s = Math.sin(time * 14 + i) * 3; ctx.beginPath(); ctx.moveTo(i * 5, 10); ctx.lineTo(i * 5 + s, 15); ctx.stroke(); }
        ctx.fillStyle = C.danger; ctx.fillRect(e.dir * 6 - 2, -2, 4, 4);
      } else {
        glow(ctx, 0, 0, 38, C.violet, 0.35);
        ctx.rotate(time * 1.4); ctx.strokeStyle = f ? '#fff' : C.violet; ctx.lineWidth = 3; ctx.fillStyle = '#1d1736';
        ctx.beginPath(); for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU; ctx.lineTo(Math.cos(a) * 13, Math.sin(a) * 13); } ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.rotate(-time * 1.4); ctx.fillStyle = C.danger; ctx.beginPath(); ctx.arc(0, 0, 3.5, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }
  }
}



