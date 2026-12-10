import { C, glow } from './palette.js';

// FALLBACK ONLY: the procedural knight is drawn only if the sprite sheets fail to load.
// (Procedurally drawn knight, origin = feet centre.) Pose is derived from gameplay state, so the
// animation can never disagree with what the player is actually doing.
export function drawKnight(ctx, p, sword) {
  const t = p.animT;
  ctx.save();
  if (p.dead) {
    const k = Math.min(1, p.deadT / 0.6);
    ctx.translate(p.cx, p.y + p.h); ctx.rotate(p.facing * -1.45 * k); ctx.globalAlpha = 1 - Math.max(0, (p.deadT - 0.6) / 0.9);
  } else {
    if (p.invuln > 0 && p.spawnT <= 0 && Math.floor(t * 22) % 2 === 0) ctx.globalAlpha = 0.45;
    if (p.spawnT > 0) ctx.globalAlpha = 1 - p.spawnT / 0.8;
    const squash = p.landT > 0 ? 0.88 : (!p.onGround && p.vy < -100 ? 1.07 : 1);
    ctx.translate(p.cx, p.y + p.h); ctx.scale(1 / squash, squash);
  }
  ctx.scale(p.facing, 1);
  const run = p.onGround && Math.abs(p.vx) > 40, ph = t * 13;
  const bob = run ? Math.abs(Math.sin(ph)) * -1.5 : Math.sin(t * 2) * 0.8;
  const hurt = p.hurtT > 0;
  const body = hurt ? '#ffffff' : C.steel, dark = '#0b1020';
  ctx.lineJoin = 'round'; ctx.lineWidth = 1.6; ctx.strokeStyle = dark;

  // scarf (ember) streams backwards
  const L = 10 + Math.min(14, Math.abs(p.vx) * 0.05) + (p.onGround ? 0 : Math.max(0, -p.vy) * 0.01);
  ctx.fillStyle = C.ember; ctx.beginPath(); ctx.moveTo(-3, -27 + bob);
  for (let i = 0; i <= 4; i++) ctx.lineTo(-3 - (L * i) / 4, -27 + bob + Math.sin(t * 9 - i) * 2.4 + i * (p.onGround ? 1.2 : -0.6));
  for (let i = 4; i >= 0; i--) ctx.lineTo(-3 - (L * i) / 4, -22 + bob + Math.sin(t * 9 - i) * 2.4 + i * (p.onGround ? 1.2 : -0.6));
  ctx.closePath(); ctx.fill(); ctx.stroke();

  // legs
  const leg = (off, a) => {
    ctx.save(); ctx.translate(off, -12 + bob * 0.5); ctx.rotate(a);
    ctx.fillStyle = hurt ? '#fff' : C.steelDark; ctx.fillRect(-2.5, 0, 5, 12); ctx.strokeRect(-2.5, 0, 5, 12); ctx.restore();
  };
  const sw = run ? Math.sin(ph) * 0.8 : (p.onGround ? 0 : (p.vy < 0 ? -0.5 : 0.35));
  leg(-3, -sw); leg(3, sw);

  // torso with a verdigris sigil
  ctx.fillStyle = body; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-7, -27 + bob, 14, 16, 3) : ctx.rect(-7, -27 + bob, 14, 16);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = C.bronze; ctx.fillRect(-7, -14 + bob, 14, 2.5);
  ctx.fillStyle = C.tealDark; ctx.beginPath(); ctx.moveTo(0, -24 + bob); ctx.lineTo(3, -20 + bob); ctx.lineTo(0, -16 + bob); ctx.lineTo(-3, -20 + bob); ctx.closePath(); ctx.fill();

  // helm: round with two horn-points and a glowing visor slit
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.arc(0, -33 + bob, 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  for (const sx of [-1, 1]) { ctx.beginPath(); ctx.moveTo(sx * 4, -39 + bob); ctx.lineTo(sx * 9, -47 + bob); ctx.lineTo(sx * 8, -37 + bob); ctx.closePath(); ctx.fill(); ctx.stroke(); }
  ctx.fillStyle = dark; ctx.fillRect(0, -36 + bob, 9, 5);
  ctx.fillStyle = C.teal; ctx.fillRect(2, -34.5 + bob, 6, 2);
  glow(ctx, 5, -33.5 + bob, 9, C.teal, 0.35);

  // sword arm
  const s = sword; let ang = 0.55;           // resting: blade angled down-forward
  let arc = null;
  if (p.interactT > 0) ang = -0.15;
  if (p.swing) {
    const k = p.swing.t, total = s.windup + s.active + s.recovery;
    if (k < s.windup) ang = 0.55 + (-2.0 - 0.55) * (k / s.windup);
    else if (k < s.windup + s.active) { const u = (k - s.windup) / s.active; ang = -2.0 + (1.1 + 2.0) * u; arc = { u, a0: -2.0, a1: ang }; }
    else { const u = (k - s.windup - s.active) / s.recovery; ang = 1.1 + (0.55 - 1.1) * u; arc = { u: 1 + u, a0: -2.0, a1: 1.1, fade: 1 - u }; }
    p._arc = arc;
  }
  const px = 5, py = -21 + bob, bladeLen = 24;
  ctx.save(); ctx.translate(px, py); ctx.rotate(ang);
  ctx.fillStyle = '#e8eef7'; ctx.fillRect(2, -1.8, bladeLen, 3.6); ctx.strokeRect(2, -1.8, bladeLen, 3.6);
  ctx.fillStyle = C.bronze; ctx.fillRect(1, -5, 3.5, 10);
  ctx.restore();
  ctx.fillStyle = body; ctx.beginPath(); ctx.arc(px, py, 3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

  // slash crescent drawn out to the TRUE hitbox range
  if (p.swing && arc) {
    const r = p.swing.range + 6, alpha = arc.fade !== undefined ? arc.fade * 0.7 : 0.85;
    ctx.save(); ctx.globalAlpha *= Math.max(0, alpha); ctx.lineCap = 'round';
    ctx.strokeStyle = '#f4f8ff'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(px - 2, py + 2, r * 0.82, arc.a0 + 0.2, Math.min(arc.a1, 1.1)); ctx.stroke();
    ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(px - 2, py + 2, r, arc.a0 + 0.35, Math.min(arc.a1, 1.1)); ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

// Vertical swings: a slim translucent energy blade angled with the strike (up/down),
// blade-shaped rather than an arc, so the direction reads without a crescent.
export function drawDirBlade(ctx, p, sword) {
  if (!p.swing || !p.swing.dir || p.swing.dir === 'h' || p.dead) return;
  const s = sword, k = p.swing.t, act = s.windup + s.active, total = act + s.recovery;
  if (k < s.windup) return;
  const u = Math.min(1, k / total);
  const fade = k < act ? 1 : Math.max(0, 1 - (k - act) / s.recovery);
  const base = p.swing.dir === 'up' ? -1.85 : 1.05, sweep = p.swing.dir === 'up' ? 1.0 : 1.0;
  const ang = base + sweep * u * (p.swing.dir === 'up' ? 1 : 1);
  const len = p.swing.range + 14;
  ctx.save(); ctx.translate(p.cx, p.y + p.h); ctx.scale(p.facing, 1);
  ctx.globalCompositeOperation = 'lighter';
  ctx.translate(9, -22); ctx.rotate(ang);
  const grad = ctx.createLinearGradient(6, 0, len, 0);
  grad.addColorStop(0, 'rgba(220,240,255,0.9)');
  grad.addColorStop(0.6, 'rgba(160,225,215,0.55)');
  grad.addColorStop(1, 'rgba(160,225,215,0)');
  ctx.globalAlpha = 0.8 * fade; ctx.fillStyle = grad;
  ctx.beginPath(); ctx.moveTo(6, -2.6); ctx.lineTo(len, 0); ctx.lineTo(6, 2.6); ctx.closePath(); ctx.fill();
  ctx.globalAlpha = 0.9 * fade; ctx.lineWidth = 1.2; ctx.strokeStyle = '#f2fdff';
  ctx.beginPath(); ctx.moveTo(6, -2); ctx.lineTo(len - 4, -0.4); ctx.stroke();
  ctx.restore();
}
