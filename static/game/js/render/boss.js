import { url } from '../engine/paths.js';
import { C, FONT, glow } from './palette.js';

const TAU = Math.PI * 2;

const LOOKS = {
  caesar: { ring: C.bronze, ringDark: C.bronzeDark, accent: C.amber, inner: C.tealDark, plate: '#5b4a2c', glyphs: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', glow: C.bronze, scale: 1,
            warden: true, bone: '#e8ddc4', teal: '#7fe0d0', gold: '#f2c14e', stone: '#6b4f9e', stoneDark: '#4a3486', stoneLight: '#8f6fd8', hood: '#3d2a5e', hoodEdge: '#5a3d99' },
  multiplicative: { ring: '#d0642e', ringDark: '#7a2c1a', accent: '#ffb15a', inner: '#c0392b', plate: '#4a1d12', glyphs: '0123456789\u00d7\u00f7', glow: '#e0603a', scale: 1, sprite: true },
  affine: { ring: '#9e7bff', ringDark: '#4b2b8a', accent: '#e6d0ff', inner: '#7fe0d0', plate: '#2c1d52', glyphs: 'AX+BAX+B', glow: '#9e7bff', twin: true, scale: 1.05, introClip: true },
  playfair: { ring: '#4fd6a0', ringDark: '#1d6b52', accent: '#c9ffe9', inner: '#2f8f86', plate: '#124034', glyphs: 'ABCDEFGHIKLMNOPQRSTUVWXYZ', glow: '#4fd6a0', grid: true, scale: 1.05 },
  final: { ring: '#ffe9a8', ringDark: '#8a6a2a', accent: '#ffffff', inner: '#ff4d7a', plate: '#3a2a1a', glyphs: 'ABC012\u00d7+IKL345', glow: '#ffe9a8', twin: true, grid: true, scale: 1.25 },
};

function ringLetters(ctx, r, rot, color, size, glyphs) {
  ctx.save(); ctx.rotate(rot); ctx.fillStyle = color; ctx.font = `bold ${size}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const n = glyphs.length;
  for (let i = 0; i < n; i++) { const a = (i / n) * TAU; ctx.save(); ctx.rotate(a); ctx.translate(0, -r); ctx.fillText(glyphs[i], 0, 0); ctx.restore(); }
  ctx.restore();
}

export function drawBossTelegraphs(ctx, boss, time) {
  const a = boss.arena, at = boss.attack, pulse = 0.5 + 0.5 * Math.sin(time * 14);
  ctx.save();
  if (at && at.kind === 'slam' && ['telegraph', 'attack'].includes(boss.state)) {
    const y = a.floorY - 6, x1 = a.x0 + a.width;
    const segs = []; let remaining = at.dist, x = at.startX;
    while (remaining > 0.5) {
      const edge = at.dir > 0 ? x1 : a.x0, run = Math.min(remaining, Math.abs(edge - x));
      segs.push([x, x + at.dir * run]); remaining -= run; x = at.dir > 0 ? a.x0 : x1;
      if (segs.length > 3) break;
    }
    ctx.strokeStyle = C.danger; ctx.fillStyle = C.danger; ctx.lineWidth = 4; ctx.globalAlpha = 0.45 + 0.3 * pulse; ctx.setLineDash([14, 8]);
    for (const [s, e] of segs) { ctx.beginPath(); ctx.moveTo(s, y); ctx.lineTo(e, y); ctx.stroke(); }
    ctx.setLineDash([]);
    const ex = at.endX, d = at.dir;
    ctx.globalAlpha = 0.55 + 0.35 * pulse; ctx.beginPath(); ctx.moveTo(ex + d * 16, y); ctx.lineTo(ex - d * 6, y - 11); ctx.lineTo(ex - d * 6, y + 11); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = C.danger; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(ex, a.floorY - 32, 46, 32, 0, 0, TAU); ctx.stroke();
    ctx.globalAlpha = 0.5; ctx.font = `bold 15px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText(`+${at.notches}`, ex, a.floorY - 74);
    // wrap markers on the arena edges
    if (segs.length > 1) for (const ex2 of [a.x0 + 6, x1 - 6]) { ctx.globalAlpha = 0.6 * pulse + 0.2; ctx.fillRect(ex2 - 3, a.floorY - 90, 6, 90); }
  }
  if (boss.rays) {
    ctx.strokeStyle = C.danger; ctx.lineWidth = 3.5; ctx.globalAlpha = (0.5 + 0.35 * pulse) * boss.rays.alpha; ctx.setLineDash([16, 9]);
    const nr = boss.rays.arms || 8, st = 360 / nr; for (let i = 0; i < nr; i++) { const ang = (boss.rays.angle + i * st) * Math.PI / 180; ctx.beginPath(); ctx.moveTo(boss.x, boss.y); ctx.lineTo(boss.x + Math.cos(ang) * 900, boss.y + Math.sin(ang) * 900); ctx.stroke(); }
    ctx.setLineDash([]);
  }
  for (const k of boss.columns) {
    const x = a.x0 + k.col * boss.cfg.notch_width + 8, w = boss.cfg.notch_width - 16;
    if (!k.falling) {
      const u = 1 - Math.max(0, k.warn) / ((boss.cfg[boss.attack ? boss.attack.kind : 'cascade'] || boss.cfg.cascade).warn * boss.scale);
      ctx.globalAlpha = 0.08 + 0.22 * u * (0.6 + 0.4 * pulse); ctx.fillStyle = C.danger; ctx.fillRect(x, a.ceilY, w, a.floorY - a.ceilY);
      ctx.globalAlpha = 0.6 + 0.4 * pulse; ctx.fillStyle = C.danger; ctx.fillRect(x, a.ceilY, w, 4);
      if (k.label) { ctx.globalAlpha = 0.95; ctx.fillStyle = '#fff'; ctx.font = `bold 15px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(k.label, x + w / 2, a.ceilY + 24); }
    } else {
      ctx.globalAlpha = 0.25; ctx.fillStyle = C.danger; ctx.fillRect(x + 8, a.ceilY, w - 16, k.y - a.ceilY);
      ctx.globalAlpha = 1; ctx.fillStyle = '#4a3a22'; ctx.fillRect(x, k.y, w, 56); ctx.strokeStyle = C.bronze; ctx.lineWidth = 3; ctx.strokeRect(x + 1, k.y + 1, w - 2, 54);
      ctx.fillStyle = C.amber; ctx.font = `bold 34px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(k.letter, x + w / 2, k.y + 30);
    }
  }
  // Algol's furnace hazards: vent lanes, shell landing marks and blasts, anvil shockwaves
  const W2 = boss.cfg.notch_width, fl = a.floorY;
  for (const g of boss.geysers || []) {
    const x = a.x0 + g.col * W2 + 12, w = W2 - 24, H = boss.cfg.geysers.height;
    if (!g.erupting) {
      const u = 1 - Math.max(0, g.warn) / (boss.cfg.geysers.warn * boss.scale);
      ctx.globalAlpha = 0.25 + 0.4 * u * (0.6 + 0.4 * pulse); ctx.fillStyle = '#ff7a2e'; ctx.fillRect(x, fl - 10, w, 10);
      ctx.globalAlpha = 0.28 + 0.3 * u; ctx.fillRect(x, fl - H, w, H); ctx.globalAlpha = 0.9; ctx.fillStyle = '#ffe3a0'; ctx.fillRect(x, fl - H, 3, H); ctx.fillRect(x + w - 3, fl - H, 3, H); ctx.fillStyle = '#ff7a2e';
      ctx.globalAlpha = 0.95; ctx.fillStyle = '#fff'; ctx.font = `bold 15px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(g.label, x + w / 2, fl - 24);
    } else {
      const k = Math.max(0, g.t) / boss.cfg.geysers.duration;
      const gr = ctx.createLinearGradient(0, fl - H, 0, fl); gr.addColorStop(0, 'rgba(255,230,140,0.1)'); gr.addColorStop(0.5, 'rgba(255,140,40,0.85)'); gr.addColorStop(1, 'rgba(255,70,20,1)');
      ctx.globalAlpha = 0.4 + 0.6 * k; ctx.fillStyle = gr; ctx.fillRect(x, fl - H, w, H);
    }
  }
  if (boss.attack && boss.state === 'telegraph') {
    const at = boss.attack;
    if (at.kind === 'lob') for (const tx of at.targets) {
      ctx.globalAlpha = 0.5 + 0.4 * pulse; ctx.strokeStyle = '#ffd08a'; ctx.fillStyle = '#ff5a1e'; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(tx, fl - 6, 52, 14, 0, 0, TAU); ctx.globalAlpha = 0.3; ctx.fill(); ctx.globalAlpha = 0.9; ctx.stroke();
    }
    if (at.kind === 'hammer') {
      ctx.globalAlpha = 0.18 + 0.3 * pulse; ctx.fillStyle = '#ff5a2a'; ctx.fillRect(at.lockX - 44, boss.y, 88, fl - boss.y);
      ctx.globalAlpha = 0.8; ctx.fillRect(at.lockX - 50, fl - 8, 100, 8);
    }
  }
  for (const b of boss.blasts || []) {
    const k = b.t / 0.35; ctx.globalAlpha = Math.min(1, k * 1.4); glow(ctx, b.x, fl - 24, 70 * (1.4 - k * 0.4), '#ff8a2e', 0.9);
    ctx.fillStyle = '#ffd88a'; ctx.beginPath(); ctx.ellipse(b.x, fl - 8, 50 * (1.2 - k * 0.2), 22, 0, 0, TAU); ctx.fill();
  }
  for (const w of boss.waves || []) {
    const H = boss.cfg.hammer.height;
    ctx.globalAlpha = 1; ctx.fillStyle = '#ff6a28'; ctx.beginPath(); ctx.moveTo(w.x - w.dir * 16, fl); ctx.lineTo(w.x - w.dir * 10, fl - H); ctx.lineTo(w.x + w.dir * 16, fl); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffe3a0'; ctx.beginPath(); ctx.moveTo(w.x - w.dir * 7, fl); ctx.lineTo(w.x - w.dir * 3, fl - H * 0.6); ctx.lineTo(w.x + w.dir * 7, fl); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  for (const o of boss.orbs) {
    if (o.lob) { glow(ctx, o.x, o.y, 30, '#ff8a2e', 0.9); ctx.fillStyle = '#ffe6a0'; ctx.beginPath(); ctx.arc(o.x, o.y, 9, 0, TAU); ctx.fill(); continue; }
    glow(ctx, o.x, o.y, 22, C.danger, 0.8);
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(o.x, o.y, 4.5, 0, TAU); ctx.fill();
    ctx.strokeStyle = C.danger; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(o.x, o.y, 8, 0, TAU); ctx.stroke();
  }
}


// Mizar's entrance: the clock-tower golem (front view, from the user's idle video, used as-is, never mirrored)
// stands on the floor during the intro, then fades into the floating ring form. Intro only; the fight stays procedural.
const INTRO_CLIP = { url: url('/static/game/sprites/mizar/intro_v1.webp'), frames: 54, fw: 197, fh: 285, pivot: [98.73, 280.4], fps: 24, k: 0.84, fadeAt: 1.8, fadeLen: 0.4 };
let introImg = null;
if (typeof Image !== 'undefined') { introImg = new Image(); introImg.src = INTRO_CLIP.url; }
const introReady = () => !!(introImg && introImg.complete && introImg.naturalWidth > 0);

function drawIntroClip(ctx, boss, look) {
  const c = INTRO_CLIP, t = boss.stateT, floorY = boss.arena ? boss.arena.floorY : boss.y + 140;
  const a = Math.min(1, t / 0.25) * (1 - Math.min(1, Math.max(0, (t - c.fadeAt) / c.fadeLen)));
  const f = Math.min(c.frames - 1, Math.floor(t * c.fps));
  ctx.save(); ctx.globalAlpha = a;
  ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(boss.x, floorY + 6, 74, 10, 0, 0, TAU); ctx.fill();
  ctx.translate(boss.x, floorY); ctx.scale(c.k, c.k); ctx.translate(-c.pivot[0], -c.pivot[1]);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(introImg, f * c.fw, 0, c.fw, c.fh, 0, 0, c.fw, c.fh);
  ctx.restore();
}


// Algol windups, drawn ON TOP of the sprite so the boss body never hides them. One colour and one shape per attack,
// each with a filling charge so the player sees how long is left. Timing numbers are untouched.
function drawAlgolWindups(ctx, boss, time) {
  const a = boss.arena, at = boss.attack, fl = a.floorY, W2 = boss.cfg.notch_width;
  const pulse = 0.5 + 0.5 * Math.sin(time * 16), clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const label = (txt, x, y, col) => {
    const ly = Math.max(a.ceilY + 26, y);
    { const T = ctx.getTransform(), rc = ctx.canvas.getBoundingClientRect ? ctx.canvas.getBoundingClientRect() : null, k = rc && rc.width ? ctx.canvas.width / rc.width : 1;
      const cssX = (x * T.a + T.e) / k;
      if (cssX > 860) x = (860 * k - T.e) / T.a; else if (cssX < 140) x = (140 * k - T.e) / T.a; }   // keep labels clear of the minimap / status panel
    ctx.font = `bold 16px ${FONT}`; const w = ctx.measureText(txt).width + 18;
    ctx.globalAlpha = 0.85; ctx.fillStyle = 'rgba(12,6,4,0.85)'; ctx.fillRect(x - w / 2, ly - 12, w, 24);
    ctx.globalAlpha = 1; ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.strokeRect(x - w / 2, ly - 12, w, 24);
    ctx.fillStyle = '#fff'; ctx.fillText(txt, x, ly + 1);
  };
  const charge = (x, y, r, u, col) => {
    ctx.globalAlpha = 0.35; ctx.strokeStyle = col; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
    ctx.globalAlpha = 1; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + TAU * u); ctx.stroke();
  };
  if (at && boss.state === 'telegraph' && at.tele > 0) {
    const u = clampN(boss.stateT / at.tele, 0, 1);
    if (at.kind === 'hammer') {
      const col = '#ff3b1f', x = at.lockX, locked = at.locked;
      ctx.globalAlpha = locked ? 0.28 + 0.22 * pulse : 0.12; ctx.fillStyle = col; ctx.fillRect(x - 50, a.ceilY, 100, fl - a.ceilY);
      ctx.globalAlpha = 1; ctx.strokeStyle = locked ? '#fff' : col; ctx.lineWidth = locked ? 4 : 3; ctx.setLineDash(locked ? [] : [12, 8]);
      ctx.beginPath(); ctx.moveTo(x - 50, a.ceilY); ctx.lineTo(x - 50, fl); ctx.moveTo(x + 50, a.ceilY); ctx.lineTo(x + 50, fl); ctx.stroke(); ctx.setLineDash([]);
      ctx.globalAlpha = locked ? 0.95 : 0.6; ctx.fillStyle = col; ctx.fillRect(x - 56, fl - 12, 112, 12);
      for (const s of [-1, 1]) {            // the shockwaves will run out both ways
        for (let i = 0; i < 3; i++) { const ax = x + s * (90 + i * 34); ctx.globalAlpha = (locked ? 0.9 : 0.45) * (0.4 + 0.6 * ((pulse + i / 3) % 1)); ctx.beginPath(); ctx.moveTo(ax + s * 14, fl - 22); ctx.lineTo(ax - s * 8, fl - 34); ctx.lineTo(ax - s * 8, fl - 10); ctx.closePath(); ctx.fill(); }
      }
      ctx.globalAlpha = 1; charge(x, fl - 60, 30, u, locked ? '#fff' : col);
      label(locked ? 'ANVIL DROP: MOVE' : 'ANVIL DROP', x, fl - 128, col);
    } else if (at.kind === 'lob') {
      const col = '#ffb030';
      at.targets.forEach((tx, i) => {
        const r = 52 + 40 * (1 - u);
        ctx.globalAlpha = 0.3 + 0.2 * pulse; ctx.fillStyle = '#ff5a1e'; ctx.beginPath(); ctx.ellipse(tx, fl - 6, 52, 15, 0, 0, TAU); ctx.fill();
        ctx.globalAlpha = 1; ctx.strokeStyle = col; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(tx, fl - 6, r, r * 0.29, 0, 0, TAU); ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.font = `bold 20px ${FONT}`; ctx.fillText(String(i + 1), tx, fl - 34);
      });
      label('SHELLS', at.targets[0], fl - 72, col);
    } else if (at.kind === 'spiral') {
      const col = '#ff4d7a';
      charge(boss.x, boss.y, 78, u, col);
      const d = at.dir;
      for (let i = 0; i < 3; i++) { const ang = time * 3 * d + i * 2.09; ctx.globalAlpha = 0.9; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(boss.x + Math.cos(ang) * 96, boss.y + Math.sin(ang) * 96, 6, 0, TAU); ctx.fill(); }
      label(d > 0 ? 'EMBER SPIRAL  >' : '<  EMBER SPIRAL', boss.x, boss.y - 116, col);
    } else if (at.kind === 'geysers') {
      label('VENTS ERUPT', boss.x, boss.y - 116, '#ff7a2e');
    }
  }
  // vent lanes: a fill bar and arrows on every lane that is still charging (also on later waves, after the telegraph state)
  const hid = [];
  for (const g of boss.geysers || []) {
    if (g.erupting) continue;
    const x = a.x0 + g.col * W2 + 12, w = W2 - 24, H = boss.cfg.geysers.height;
    const u = clampN(1 - Math.max(0, g.warn) / (boss.cfg.geysers.warn * boss.scale), 0, 1);
    ctx.globalAlpha = 0.9; ctx.fillStyle = u > 0.7 ? '#fff' : '#ffb030'; ctx.fillRect(x, fl - 16, w * u, 8);
    ctx.globalAlpha = 0.4 + 0.5 * pulse; ctx.fillStyle = '#ff7a2e';
    ctx.beginPath(); ctx.moveTo(x + w / 2, fl - H - 6); ctx.lineTo(x + w / 2 - 12, fl - H + 14); ctx.lineTo(x + w / 2 + 12, fl - H + 14); ctx.closePath(); ctx.fill();
    hid.push({ g, u, cx: x + w / 2 });
  }
  // Lanes that land under the on-screen Use button (right edge) get a second marker inside the clear area, so none is ever unreadable.
  if (hid.length) {
    const T = ctx.getTransform(), rect = ctx.canvas.getBoundingClientRect ? ctx.canvas.getBoundingClientRect() : null;
    const k = rect && rect.width ? ctx.canvas.width / rect.width : 1;
    const toCssX = (wx) => (wx * T.a + T.e) / k, toWorldX = (cx) => (cx * k - T.e) / T.a, toWorldY = (cy) => (cy * k - T.f) / T.d;
    const bad = hid.filter((h) => toCssX(h.cx) > 1015).sort((p, q) => p.cx - q.cx);
    bad.forEach((h, i) => {
      const px = toWorldX(955), py = toWorldY(220 + i * 27), pw = 118 / (T.a / k), ph = 24 / (T.d / k);
      ctx.globalAlpha = 0.9; ctx.fillStyle = 'rgba(12,6,4,0.9)'; ctx.fillRect(px - pw / 2, py - ph / 2, pw, ph);
      ctx.globalAlpha = 1; ctx.strokeStyle = '#ff7a2e'; ctx.lineWidth = 2 / (T.a / k); ctx.strokeRect(px - pw / 2, py - ph / 2, pw, ph);
      ctx.fillStyle = h.u > 0.7 ? '#fff' : '#ffb030'; ctx.fillRect(px - pw / 2 + 2, py + ph / 2 - 6 / (T.d / k), (pw - 4) * h.u, 4 / (T.d / k));
      ctx.font = `bold ${Math.round(14 / (T.a / k))}px ${FONT}`; ctx.fillStyle = '#fff'; ctx.fillText('VENT ' + h.g.label + ' \u25B6', px, py - 2 / (T.d / k));
    });
  }
  ctx.restore();
}

export function drawBoss(ctx, boss, time, wardenSprites) {
  if (!boss.active || boss.state === 'dead' || !boss.visible) return;
  const look = LOOKS[boss.cfg.look] || LOOKS.caesar, R = 44, vul = boss.vulnerable, frozen = boss.frozen, jitter = boss.state === 'dying' ? 4 : 0;
  let ringAlpha = 1;
  if (look.introClip && boss.state === 'intro' && introReady()) {
    drawIntroClip(ctx, boss, look);
    ringAlpha = Math.min(1, Math.max(0, (boss.stateT - INTRO_CLIP.fadeAt) / INTRO_CLIP.fadeLen));
    if (ringAlpha <= 0) return;
  }
  ctx.save();
  ctx.globalAlpha = ringAlpha;
  ctx.translate(boss.x + (Math.random() - 0.5) * jitter, boss.y + (Math.random() - 0.5) * jitter);
  if (boss.form === 'roll' && !((look.warden || look.sprite) && wardenSprites && wardenSprites.ready)) ctx.scale(1, 0.74);   // squash only for procedural looks
  ctx.scale(look.scale, look.scale);
  if (boss.state === 'dying') ctx.globalAlpha = Math.max(0.15, 1 - boss.stateT / 3.4);
  glow(ctx, 0, 0, vul ? 130 : 90, vul ? '#ffd98a' : look.glow, vul ? 0.55 : 0.28);

  if (look.sprite && wardenSprites && wardenSprites.ready) {         // Algol: painted sprites (same clip/state mapping as the Warden)
    // grounded: feet stay on the floor. Walking = a heavy stomp rock about the feet (no lift). Anvil Drop = a real jump (sprite rises with the boss) and lands.
    const fl = boss.arena ? boss.arena.floorY : boss.y + 140, feet = fl - boss.y;
    const jump = boss.attack && boss.attack.kind === 'hammer' ? Math.max(0, (fl - 140) - boss.y) : 0;
    if (jump) ctx.translate(0, -jump);
    if (boss.walkK && boss.state === 'idle') { const ph = Math.sin(time * 7); ctx.translate(0, feet); ctx.rotate(ph * 0.045 * boss.walkK); ctx.scale(1 + Math.abs(ph) * 0.015 * boss.walkK, 1 - Math.abs(ph) * 0.02 * boss.walkK); ctx.translate(0, -feet); }
    wardenSprites.draw(ctx, boss, time, vul, frozen); ctx.restore();
    if (vul) drawDizzy(ctx, boss, time);
    drawAlgolWindups(ctx, boss, time);
    return;
  }
  if (look.warden) {                                 // the Warden of the Turning Rings: the golem from the approved concept (sprites cover roll too)
    if (wardenSprites && wardenSprites.ready) wardenSprites.draw(ctx, boss, time, vul, frozen);
    else drawWardenGolem(ctx, boss, look, time, vul, frozen);   // procedural fallback until/if sprites fail to load
    ctx.restore();
    if (vul) drawDizzy(ctx, boss, time);
    return;
  }

  // outer ring + notches
  const notches = look.glyphs.length;
  ctx.lineWidth = 8; ctx.strokeStyle = look.ringDark; ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.stroke();
  ctx.lineWidth = 4; ctx.strokeStyle = look.ring; ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.stroke();
  ctx.save(); ctx.rotate(boss.ring); ctx.strokeStyle = look.accent; ctx.lineWidth = 2;
  for (let i = 0; i < notches; i++) { const a = (i / notches) * TAU; ctx.beginPath(); ctx.moveTo(Math.cos(a) * (R + 4), Math.sin(a) * (R + 4)); ctx.lineTo(Math.cos(a) * (R + 11), Math.sin(a) * (R + 11)); ctx.stroke(); }
  ctx.restore();
  ringLetters(ctx, R - 11, boss.ring, look.accent, 9, look.glyphs);
  // inner counter-rotating ring; "twin" bosses carry a second, opposite ring (two operations working together)
  ctx.save(); ctx.rotate(-boss.ring * 1.6); ctx.strokeStyle = look.inner; ctx.lineWidth = 5; ctx.setLineDash([10, 6]);
  ctx.beginPath(); ctx.arc(0, 0, 25, 0, TAU); ctx.stroke(); ctx.restore();
  if (look.twin) { ctx.save(); ctx.rotate(boss.ring * 1.1); ctx.strokeStyle = look.ring; ctx.lineWidth = 3; ctx.setLineDash([4, 5]); ctx.beginPath(); ctx.arc(0, 0, 36, 0, TAU); ctx.stroke(); ctx.restore(); }

  // core: dark slit when armored, blazing when exposed
  const pulse = 0.5 + 0.5 * Math.sin(time * (vul ? 9 : 3));
  ctx.fillStyle = boss.flash > 0 ? '#ffffff' : vul ? `rgb(255,${200 + pulse * 40 | 0},${120 + pulse * 40 | 0})` : '#1c2034';
  ctx.beginPath(); ctx.arc(0, 0, vul ? 15 + pulse * 2 : 12, 0, TAU); ctx.fill();
  ctx.strokeStyle = vul ? '#fff6d8' : look.ringDark; ctx.lineWidth = 2; ctx.stroke();
  if (look.grid) {                           // a 5x5 grid of dots in the core: the Playfair key square
    ctx.fillStyle = vul ? '#7a4a10' : look.accent; ctx.globalAlpha *= vul ? 0.7 : 0.9;
    for (let r = -2; r <= 2; r++) for (let c = -2; c <= 2; c++) ctx.fillRect(c * 4 - 1, r * 4 - 1, 2, 2);
    ctx.globalAlpha = boss.state === 'dying' ? Math.max(0.15, 1 - boss.stateT / 3.4) : 1;
  } else if (!vul && boss.state !== 'dying') { ctx.fillStyle = C.danger; ctx.fillRect(-7, -1.5, 14, 3); }

  // four armor plates; they slide outward when the core is exposed
  const spread = boss.open;
  for (let i = 0; i < 4; i++) {
    ctx.save(); ctx.rotate(i * Math.PI / 2 + Math.PI / 4 + boss.ring * 0.3 * (1 - spread));
    const r0 = 15 + spread * 20;
    ctx.fillStyle = look.plate; ctx.strokeStyle = look.ring; ctx.lineWidth = 2; ctx.globalAlpha *= (1 - 0.5 * spread);
    ctx.beginPath(); ctx.arc(0, 0, r0 + 12, -0.7, 0.7); ctx.arc(0, 0, r0, 0.7, -0.7, true); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  // status effects: frozen in ice / mending / attack window
  if (frozen) {
    ctx.fillStyle = 'rgba(160,220,255,0.28)'; ctx.beginPath(); ctx.arc(0, 0, R + 14, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(220,245,255,0.9)'; ctx.lineWidth = 2;
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + 0.2; ctx.beginPath(); ctx.moveTo(Math.cos(a) * 20, Math.sin(a) * 20); ctx.lineTo(Math.cos(a) * (R + 16), Math.sin(a) * (R + 16)); ctx.stroke(); }
  } else if (boss.state === 'heal') {
    ctx.strokeStyle = '#7ff0a0'; ctx.lineWidth = 3; ctx.globalAlpha *= 0.6 + 0.4 * pulse;
    for (let i = 1; i <= 3; i++) { ctx.beginPath(); ctx.arc(0, 0, R + 6 + i * 9 + (time * 20 % 9), 0, TAU); ctx.stroke(); }
    ctx.fillStyle = '#7ff0a0'; ctx.font = `bold 26px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('+', 0, -R - 18);
  } else if (boss.forceVulnerable) {
    ctx.strokeStyle = `rgba(255,233,168,${0.5 + 0.4 * pulse})`; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, R + 12, 0, TAU); ctx.stroke();
  }
  ctx.restore();

  if (vul) drawDizzy(ctx, boss, time);
}

function drawDizzy(ctx, boss, time) {
  ctx.save(); ctx.translate(boss.x, boss.y - (boss.form === 'roll' ? 40 : 66)); ctx.fillStyle = '#ffe9a8'; ctx.font = `bold 15px ${FONT}`; ctx.textAlign = 'center';
  for (let i = 0; i < 3; i++) { const a = time * 3 + i * 2.09; ctx.fillText('\u2726', Math.cos(a) * 26, Math.sin(a) * 6); }
  ctx.restore();
}

// ---------------------------------------------------------------- the Warden of the Turning Rings (approved concept)
// A golem of purple cracked temple-stone: three bronze alphabet rings stacked as the torso,
// a hooded head with glowing eyes under a bronze circlet, a dial-shield forearm grown into a
// long dial-hand blade, a tattered banner, and stone legs that shorten as it hovers lower.
function stoneSlab(ctx, x, y, w, h, look) {
  ctx.fillStyle = look.stone; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = look.stoneDark; ctx.lineWidth = 1.6; ctx.strokeRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(30,18,54,.65)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(x + w * 0.3, y + 2); ctx.lineTo(x + w * 0.45, y + h * 0.55); ctx.lineTo(x + w * 0.3, y + h - 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + w * 0.75, y + 3); ctx.lineTo(x + w * 0.62, y + h * 0.6); ctx.stroke();
}

function wardenBand(ctx, y, rot, look, glyphs, vul, flip) {
  // one bronze alphabet ring of the torso, seen from the side: a horizontal band of glowing letters
  const W = 104, H = 22;
  ctx.fillStyle = '#2c1f10'; ctx.beginPath(); ctx.roundRect(-W / 2 - 3, y - H / 2 - 2, W + 6, H + 4, 6); ctx.fill();
  ctx.fillStyle = C.bronze; ctx.beginPath(); ctx.roundRect(-W / 2, y - H / 2, W, H, 5); ctx.fill();
  ctx.fillStyle = '#3d2c14'; ctx.beginPath(); ctx.roundRect(-W / 2 + 3, y - H / 2 + 3, W - 6, H - 6, 3); ctx.fill();
  // rotating letters: the band is a window onto the alphabet ring (kept readable even when the golem faces left)
  const n = glyphs.length, slot = W / n, shift = ((rot / TAU) * n % n + n) % n;
  ctx.font = 'bold 12px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.save(); ctx.beginPath(); ctx.rect(-W / 2 + 3, y - H / 2 + 3, W - 6, H - 6); ctx.clip();
  for (let i = -1; i <= n; i++) {
    const g = glyphs[((i + Math.floor(shift)) % n + n) % n];
    const x = -W / 2 + (i + (shift % 1)) * slot + slot / 2;
    const edge = Math.abs(x) / (W / 2);                    // letters dim as they wrap around the side
    ctx.fillStyle = vul ? `rgba(255,233,168,${1 - edge * 0.5})` : `rgba(127,224,208,${1 - edge * 0.55})`;
    ctx.save(); if (edge < 0.75) { ctx.shadowColor = vul ? '#ffd98a' : '#7fe0d0'; ctx.shadowBlur = 5; }
    ctx.translate(x, y + 1); if (flip) ctx.scale(-1, 1);
    ctx.fillText(g, 0, 0); ctx.restore();
  }
  ctx.restore();
  // gold triangle marker at the front of the ring
  ctx.fillStyle = look.gold; ctx.beginPath(); ctx.moveTo(0, y - H / 2 - 1); ctx.lineTo(-5, y - H / 2 - 9); ctx.lineTo(5, y - H / 2 - 9); ctx.closePath(); ctx.fill();
}

function drawWardenGolem(ctx, boss, look, time, vul, frozen) {
  // facing follows actual travel direction
  // Facing follows SUSTAINED travel only: sub-24px jitter (push-outs, restarts) and edge-to-edge wrap jumps never flip him.
  if (boss._anchor === undefined) boss._anchor = boss.x;
  { const d = boss.x - boss._anchor;
    if (Math.abs(d) > 160) boss._anchor = boss.x;                       // wrap jump: re-anchor, keep facing
    else if (Math.abs(d) > 24) { boss.dir = Math.sign(d); boss._anchor = boss.x; } }
  if (boss.attack && boss.attack.kind === 'slam' && boss.state === 'attack') boss.dir = boss.attack.dir;
  const floorY = boss.arena ? boss.arena.floorY : boss.y + 140;
  const legLen = Math.max(34, Math.min(118, floorY - boss.y - 8));
  const sway = Math.sin(time * 2.2) * 2, walkPh = time * 7, moving = Math.abs(boss.vx || 0) > 30;
  const spread = boss.open * 10;                            // rings split apart when the core is exposed
  const st = boss.state, atk = boss.attack;
  ctx.save();
  if (boss.fadeA !== undefined && boss.fadeA < 1) ctx.globalAlpha *= Math.max(0, boss.fadeA);
  ctx.scale(boss.dir, 1);

  // ground shadow
  ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(0, legLen + 6, 74, 10, 0, 0, TAU); ctx.fill();

  // legs: purple temple-stone pillars with bronze bands
  for (const s of [-1, 1]) {
    const lift = moving ? Math.max(0, Math.sin(walkPh + (s > 0 ? 0 : Math.PI))) * 8 : 0;
    stoneSlab(ctx, s * 24 - 14, 26 - lift, 28, legLen - 34, look);
    ctx.fillStyle = C.bronze; ctx.fillRect(s * 24 - 16, legLen - 22 - lift, 32, 7);
    stoneSlab(ctx, s * 24 - 17, legLen - 14 - lift, 34, 14, look);   // foot
  }

  // tattered banner hanging from the lowest ring
  const wave = Math.sin(time * 2.6) * 4;
  ctx.fillStyle = look.hood;
  ctx.beginPath(); ctx.moveTo(-16, 16);
  ctx.lineTo(16, 16); ctx.lineTo(14 + wave, 62); ctx.lineTo(7 + wave * 0.6, 54); ctx.lineTo(0 + wave, 66); ctx.lineTo(-7 + wave * 0.6, 56); ctx.lineTo(-14 + wave, 64);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = look.hoodEdge; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.strokeStyle = look.gold; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(wave * 0.4, 38, 7, 0, TAU); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(wave * 0.4 - 7, 38); ctx.lineTo(wave * 0.4 + 7, 38); ctx.moveTo(wave * 0.4, 31); ctx.lineTo(wave * 0.4, 45); ctx.stroke();

  // chest slab behind the rings
  stoneSlab(ctx, -44, -72 - spread, 88, 96 + spread, look);

  // the three bronze alphabet rings of the torso; they turn at their own tempi and split when vulnerable
  const flip = boss.dir < 0;
  wardenBand(ctx, -60 - spread, boss.ring * 1.0, look, 'ABCDEFGH', vul, flip);
  wardenBand(ctx, -34, -boss.ring * 1.35, look, 'JKLMNOPQR', vul, flip);
  wardenBand(ctx, -8 + spread, boss.ring * 0.75, look, 'STUVWXYZ', vul, flip);
  if (vul) {                                               // the exposed core blazes between the split rings
    const pulse = 0.5 + 0.5 * Math.sin(time * 9);
    glow(ctx, 0, -34, 60, '#ffd98a', 0.7);
    ctx.fillStyle = boss.flash > 0 ? '#ffffff' : `rgb(255,${200 + pulse * 40 | 0},${120 + pulse * 40 | 0})`;
    ctx.beginPath(); ctx.arc(0, -34, 11 + pulse * 2, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#fff6d8'; ctx.lineWidth = 2; ctx.stroke();
  }

  // hooded head: dark pointed hood, bronze circlet, glowing eyes
  const hy = -84 - spread;
  ctx.fillStyle = look.hood;
  ctx.beginPath(); ctx.moveTo(-30, hy + 14); ctx.quadraticCurveTo(-26, hy - 16, 0, hy - 26); ctx.quadraticCurveTo(26, hy - 16, 30, hy + 14);
  ctx.quadraticCurveTo(14, hy + 6, 0, hy + 8); ctx.quadraticCurveTo(-14, hy + 6, -30, hy + 14); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = look.hoodEdge; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.strokeStyle = C.bronze; ctx.lineWidth = 3;                     // circlet arch + spike
  ctx.beginPath(); ctx.arc(0, hy - 12, 22, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
  ctx.fillStyle = C.bronze; ctx.beginPath(); ctx.moveTo(0, hy - 44); ctx.lineTo(-4, hy - 30); ctx.lineTo(4, hy - 30); ctx.closePath(); ctx.fill();
  const eyeGlow = vul ? '#ffe9a8' : look.teal;
  ctx.save(); ctx.shadowColor = eyeGlow; ctx.shadowBlur = 10; ctx.fillStyle = eyeGlow;
  for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(s * 8, hy - 2, 3.4, 4.6, 0, 0, TAU); ctx.fill(); }
  ctx.restore();

  // blade arm (leading side): stone upper arm, dial-shield forearm, long gold dial-hand blade
  const raise = st === 'telegraph' ? -1.15 : (st === 'attack' && atk && atk.kind === 'slam') ? 0.85 : Math.sin(time * 1.8) * 0.08;
  ctx.save(); ctx.translate(52, -52 - spread * 0.5); ctx.rotate(raise * 0.4 + sway * 0.01);
  stoneSlab(ctx, 0, -8, 22, 40, look);
  ctx.save(); ctx.translate(11, -14);
  ctx.fillStyle = '#2c1f10'; ctx.beginPath(); ctx.arc(0, 0, 21, 0, TAU); ctx.fill();
  ctx.fillStyle = C.bronze; ctx.beginPath(); ctx.arc(0, 0, 19, 0, TAU); ctx.fill();
  ctx.fillStyle = '#3d2c14'; ctx.beginPath(); ctx.arc(0, 0, 14, 0, TAU); ctx.fill();
  ctx.font = 'bold 8px monospace'; ctx.fillStyle = look.teal; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + boss.ring; ctx.save(); ctx.translate(Math.cos(a) * 10.5, Math.sin(a) * 10.5); if (flip) ctx.scale(-1, 1); ctx.fillText('AEOURSTX'[i], 0, 0); ctx.restore(); }
  ctx.fillStyle = look.gold; ctx.beginPath(); ctx.arc(0, 0, 4, 0, TAU); ctx.fill();
  const bang = st === 'telegraph' ? -2.1 : (st === 'attack' ? 0.5 : -0.5 + Math.sin(time * 1.8) * 0.12);
  ctx.rotate(bang);
  ctx.fillStyle = look.gold; ctx.beginPath(); ctx.moveTo(0, -3.4); ctx.lineTo(74, 0); ctx.lineTo(0, 3.4); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#8a6a2a'; ctx.lineWidth = 1; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-14, -2.6); ctx.lineTo(-2, 0); ctx.lineTo(-14, 2.6); ctx.closePath(); ctx.fill();
  ctx.restore(); ctx.restore();

  // off arm: heavy stone fist
  ctx.save(); ctx.translate(-52, -52 - spread * 0.5); ctx.rotate(Math.sin(time * 1.6 + 1) * 0.07);
  stoneSlab(ctx, -22, -6, 22, 38, look);
  stoneSlab(ctx, -26, 30, 30, 22, look);
  ctx.fillStyle = C.bronze; ctx.fillRect(-24, 26, 26, 6);
  ctx.restore();

  if (frozen) {
    ctx.fillStyle = 'rgba(160,220,255,0.28)'; ctx.beginPath(); ctx.ellipse(0, -30, 90, 120, 0, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

