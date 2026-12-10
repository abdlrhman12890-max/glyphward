import { view } from '../engine/view.js';
import { C, FONT } from './palette.js';
import { T, isAr } from '../i18n.js';

const TAU = Math.PI * 2;

function pill(ctx, x, y, w, h, fill, stroke) {
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, 8) : ctx.rect(x, y, w, h);
  ctx.fillStyle = fill; ctx.fill(); if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.5; ctx.stroke(); }
}

export class Hud {
  constructor() { this.bossGhost = 1; this.age = 0; }

  draw(ctx, L, cam, dt = 0.016) {
    this.age += dt;
    const p = L.player, cfg = L.config.player;
    // --- health sigils (hexagons)
    for (let i = 0; i < p.maxHp; i++) {
      const x = 30 + i * 30, y = 30, full = i < p.hp;
      ctx.save(); ctx.translate(x, y); ctx.beginPath();
      for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU + Math.PI / 6; ctx.lineTo(Math.cos(a) * 11, Math.sin(a) * 11); }
      ctx.closePath(); ctx.fillStyle = full ? C.teal : 'rgba(10,15,29,0.8)'; ctx.fill();
      ctx.strokeStyle = full ? '#d9fff7' : C.bronzeDark; ctx.lineWidth = 2; ctx.stroke();
      if (full) { ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fillRect(-3, -6, 6, 3); }
      ctx.restore();
    }
    // --- the guardian's automatic gift (only exists during that fight)
    const ab = L.abilityHud();
    if (ab) {
      const y = 58, col = ab.on ? C.teal : '#7c88a0';
      pill(ctx, 14, y, 216, 22, 'rgba(7,11,24,0.78)', ab.on ? C.teal : C.bronzeDark);
      ctx.font = `bold 11px ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = col; ctx.fillText(ab.label, 24, y + 11);
      if (ab.on) { ctx.fillStyle = 'rgba(127,224,208,0.25)'; ctx.fillRect(170, y + 8, 50, 6); ctx.fillStyle = C.teal; ctx.fillRect(170, y + 8, 50 * ab.fraction, 6); }
    }
    if (L.ability.phases && L.ability.active) {   // Time Lock: big countdown for the freeze and for the attack window
      const frozen = L.ability.phaseName === 'freeze', t = Math.max(0, L.ability.timer), total = L.ability.phases[L.ability.phaseIdx].duration;
      ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      pill(ctx, view.w / 2 - 150, 76, 300, 44, 'rgba(7,11,24,0.85)', frozen ? '#9fd8ff' : C.amber);
      ctx.font = `bold 16px ${FONT}`; ctx.fillStyle = frozen ? '#cfeaff' : '#ffe9a8'; ctx.fillText(`${frozen ? 'TIME LOCK \u2014 FROZEN' : 'ATTACK WINDOW'}  ${t.toFixed(1)}s`, view.w / 2, 91);
      ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.fillRect(view.w / 2 - 135, 106, 270, 6); ctx.fillStyle = frozen ? '#9fd8ff' : C.amber; ctx.fillRect(view.w / 2 - 135, 106, 270 * (t / total), 6);
      ctx.restore();
    }
    if (L.isFinal) {                              // attempts left in the final trial
      const n = L.progress.final.attempts_remaining;
      pill(ctx, view.w - 200, 74, 190, 24, 'rgba(7,11,24,0.78)', n <= 2 ? C.danger : C.bronzeDark);
      ctx.font = `bold 12px ${FONT}`; ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.fillStyle = n <= 2 ? '#ff8fa8' : C.bone; ctx.fillText(`Attempts left: ${n}`, view.w - 14, 86);
    }
    // --- objective tracker
    this.drawSealMarker(ctx, L, cam);
    if (!L.mapOpen) this.drawObjective(ctx, L);
    this.drawGateHint(ctx, L);
    if (L.rooms && L.rooms.length) { if (L.mapOpen) this.drawMapOverlay(ctx, L); else this.drawMinimap(ctx, L); }
    // --- boss bar
    const b = L.boss;
    if (b.active && b.state !== 'dormant' && !(b.state === 'dead')) {
      // On phones the on-screen pad owns the bottom 11.5vh and its map/pause cluster sits dead centre, so the whole
      // boss block lifts above the pad instead of hiding under the buttons.
      const touch = typeof document !== 'undefined' && document.body && document.body.classList.contains('touch');
      const w = 560, x = (view.w - w) / 2, y = touch ? 452 : 508, k = b.hp / b.maxHp;
      this.bossGhost += (k - this.bossGhost) * Math.min(1, dt * 3); if (this.bossGhost < k) this.bossGhost = k;
      const bits = [];                              // the fixed keys of this encounter, so the pattern is learnable
      if (b.a != null) bits.push(b.b != null ? `E(x) = ${b.a}\u00b7x + ${b.b}` : `key \u00d7${b.a}`);
      if (b.cfg.escalation) bits.push(`wrath ${b.damageLevel}/${b.cfg.escalation.max_level}  (hits deal ${b.attackDamage()})`);
      const bitLine = bits.join('   \u00b7   ');
      // name and the key/wrath line share one dark plate with real leading between them, so neither can sit on the other
      ctx.font = `bold 15px ${FONT}`; const nameW = ctx.measureText(L.bossCfg.name).width;
      ctx.font = `12px ${FONT}`; const bitW = bitLine ? ctx.measureText(bitLine).width : 0;
      const plateW = Math.min(view.w - 20, Math.max(w + 8, Math.max(nameW, bitW) + 44));
      const plateTop = y - (bitLine ? 46 : 26);
      pill(ctx, (view.w - plateW) / 2, plateTop, plateW, y + 18 - plateTop, 'rgba(7,11,24,0.88)', C.bronze);
      ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      if (bitLine) { ctx.font = `12px ${FONT}`; ctx.fillStyle = b.damageLevel > 0 ? '#ff8fa8' : C.amber; ctx.fillText(bitLine, view.w / 2, y - 26); }
      ctx.font = `bold 15px ${FONT}`; ctx.fillStyle = C.bone; ctx.fillText(L.bossCfg.name, view.w / 2, y - 8);
      ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fillRect(x, y + 2, w * this.bossGhost, 12);
      const g = ctx.createLinearGradient(x, 0, x + w, 0); g.addColorStop(0, C.amber); g.addColorStop(1, C.danger);
      ctx.fillStyle = g; ctx.fillRect(x, y + 2, w * k, 12);
      // phase-2 marker as a notch on the rim: a full-height tick used to cut straight through the hp numbers
      const tx = x + w * L.bossCfg.phase2_threshold - 1;
      ctx.fillStyle = C.edge; ctx.fillRect(tx, y + 2, 2, 3); ctx.fillRect(tx, y + 11, 2, 3);
      // hp readout on its own plate so it stays legible over the bright fill
      const hpTxt = `${b.hp} / ${b.maxHp}`;
      ctx.font = `bold 11px ${FONT}`; const hpW = ctx.measureText(hpTxt).width + 18;
      pill(ctx, view.w / 2 - hpW / 2, y + 1, hpW, 14, 'rgba(7,11,24,0.92)', null);
      ctx.fillStyle = C.bone; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(hpTxt, view.w / 2, y + 8.5);
      ctx.textBaseline = 'alphabetic';
      if (b.vulnerable) { ctx.fillStyle = '#ffe9a8'; ctx.font = `bold 13px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText('\u2726 CORE EXPOSED \u2014 STRIKE! \u2726', view.w / 2, 150); }
    } else this.bossGhost = 1;
    // --- crystal puzzle card (what to do + what the crystals currently say)
    if (L.strike && !p.dead && Math.abs(p.cx - L.strike.obj.x) < 520) {
      const S = L.strike, lines = L.strikeLines(), h = 34 + lines.length * 18;
      ctx.font = `13px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const w = Math.min(820, Math.max(ctx.measureText(S.hud).width, 260) + 40), y0 = 518 - h;
      pill(ctx, view.w / 2 - w / 2, y0, w, h, 'rgba(7,11,24,0.9)', C.teal);
      ctx.fillStyle = C.bone; ctx.fillText(S.hud, view.w / 2, y0 + 15);
      ctx.fillStyle = C.teal; ctx.font = `bold 14px ${FONT}`; lines.forEach((t, i) => ctx.fillText(t, view.w / 2, y0 + 35 + i * 18));
    }
    // --- toasts
    let ty = 20;
    for (const t of L.toasts) {
      const a = Math.min(1, t.t / 0.4, (t.max - t.t) / 0.15 + 0.01);
      const big = t.kind === 'boss';
      ctx.save(); ctx.globalAlpha = Math.max(0, a); ctx.font = `${big ? 'bold 26px' : '15px'} ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const w = ctx.measureText(t.text).width + 36, h = big ? 46 : 30, yy = big ? 120 : (ty += 38) - 6;
      const col = { good: C.amber, hint: C.bone, ability: C.teal, boss: C.danger, region: C.bone }[t.kind] || C.bone;
      pill(ctx, view.w / 2 - w / 2, yy - h / 2, w, h, 'rgba(7,11,24,0.82)', col); ctx.fillStyle = col; ctx.fillText(t.text, view.w / 2, yy + 1); ctx.restore();
    }
    // --- boss title card
    if (L.bossCard) {
      const c = L.bossCard;
      const a = Math.min(1, c.t / 0.6, (c.max - c.t) / 0.9);
      const parts = L.bossCfg.name.split(',');
      ctx.save(); ctx.globalAlpha = Math.max(0, a);
      ctx.fillStyle = 'rgba(5,4,14,0.72)'; ctx.fillRect(0, 188, view.w, 152);
      ctx.fillStyle = C.danger; ctx.fillRect(0, 188, view.w, 2); ctx.fillRect(0, 338, view.w, 2);
      ctx.font = `bold 44px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#f2b45a'; ctx.fillText(parts[0].trim().toUpperCase().split('').join(' '), view.w / 2, 246);
      if (parts[1]) { ctx.font = `16px ${FONT}`; ctx.fillStyle = 'rgba(232,226,208,0.8)'; ctx.fillText(parts[1].trim().toUpperCase(), view.w / 2, 302); }
      ctx.restore();
    }
    // --- interaction prompt (world-anchored)
    if (L.prompt && !L.mapOpen) {
      const touch = typeof document !== 'undefined' && document.body && document.body.classList.contains('touch');
      const base = isAr() ? T(L.prompt.text) : L.prompt.text;                    // translate the full 'E — verb name' key BEFORE reshaping for touch
      const ptxt = touch ? (isAr() ? base.replace(/^E\s+\u2014\s+/, '\u0627\u0644\u0645\u0633: ') : 'Tap: ' + base.replace(/^E\s+\u2014\s+/, '')) : base;
      const sy = L.prompt.y - cam.y + Math.sin(this.age * 4) * 2;
      ctx.font = `bold 14px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const w = ctx.measureText(ptxt).width + 24, sx = Math.max(w / 2 + 8, Math.min(view.w - w / 2 - 8, L.prompt.x - cam.x));   // keep the prompt on screen
      pill(ctx, sx - w / 2, sy - 14, w, 28, 'rgba(7,11,24,0.88)', C.amber); ctx.fillStyle = C.bone; ctx.fillText(ptxt, sx, sy + 1);
    }
    // --- controls hint for the first seconds
    if (L.time < 18 && !L.mapOpen && !L.boss.active && !(typeof document !== 'undefined' && document.body && document.body.classList.contains('touch'))) {
      ctx.globalAlpha = Math.min(1, (18 - L.time) / 2); ctx.font = `12px ${FONT}`; ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(232,220,192,0.85)'; ctx.textBaseline = 'alphabetic';
      ctx.fillText('A/D move  \u00b7  Space jump  \u00b7  J / click strike  \u00b7  E interact  \u00b7  Esc pause', 14, 526); ctx.globalAlpha = 1;
    }
    if (L.fade > 0) { ctx.fillStyle = `rgba(0,0,0,${L.fade})`; ctx.fillRect(0, 0, view.w, 540); }
  }

  // "How does this red gate open?" pill (top left, under the hearts) for the nearest unopened block-step gate.
  drawGateHint(ctx, L) {
    const h = L.hallHint && L.hallHint(); if (!h || L.dialogue || (L.fight && L.fight.mode !== 'none')) return;
    const p = L.player, reach = true;
    const dx = Math.round((h.button.x - p.cx) / 32), arrow = dx > 3 ? ' \u25B6' : dx < -3 ? '\u25C0 ' : '';
    const custom = h.gate && h.gate.hudHint;
    const l1 = custom ? 'Sealed gate: ' + h.gate.hudHint : 'Sealed gate: ' + (h.button.lit ? 'opening...' : reach ? 'shove the block, climb, strike the High Sigil' : 'first take The First Reach relic (far-left ledge)');
    const l2 = custom ? (Math.abs(dx) > 3 ? 'sigil ' + Math.abs(dx) + ' m ' + (dx > 0 ? 'right' : 'left') : 'sigil here') : h.button.lit ? '' : reach ? 'sigil ' + Math.abs(dx) + ' m ' + (dx > 3 ? 'right' : dx < -3 ? 'left' : 'here') + '  \u00b7  Reset Lever returns the block' : 'it lets your blade shove the Stone Block';
    ctx.save(); ctx.font = `bold 12px ${FONT}`; const w = Math.max(ctx.measureText(l1).width, 0) + 24, ph = l2 ? 44 : 28;
    pill(ctx, 14, 62, w, ph, 'rgba(7,11,24,0.78)', C.amber);
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = C.amber; ctx.fillText(l1, 26, 76);
    if (l2) { ctx.font = `11px ${FONT}`; ctx.fillStyle = C.bone; ctx.fillText(l2, 26, 94); if (arrow) { const w2 = ctx.measureText(l2).width; ctx.fillText(arrow.trim(), 26 + w2 + 8, 94); } }
    ctx.restore();
  }

  drawObjective(ctx, L) {
    const x = view.w - 14, y = 16, def = L.config.regions[L.rid];
    ctx.font = `bold 12px ${FONT}`; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    const seal = L.sealTarget && L.sealTarget();
    pill(ctx, view.w - 200, y, 190, seal ? 72 : 52, 'rgba(7,11,24,0.7)', C.bronzeDark);
    ctx.fillStyle = C.bone; ctx.fillText(L.isFinal ? 'The Final Trial' : `${L.config.regions[L.rid].short} region`, x, y + 14);
    let label, color = C.bone;
    const who = L.bossCfg.name.split(',')[0];
    if (L.isFinal) { label = L.bossDefeated ? 'The Sovereign has fallen \u2726' : `Face ${who}`; color = C.amber; }
    else if (L.bossDefeated) { label = `${who} defeated \u2726`; color = C.amber; }
    else if (L.gate.open) { label = `Gate open \u2014 face ${who}`; color = C.amber; }
    else { const reg = L.progress.regions[L.rid]; label = `Seals broken: ${reg.mandatory_solved} / ${reg.mandatory_total}`; }
    ctx.fillStyle = color; ctx.font = `12px ${FONT}`; ctx.fillText(label, x, y + 36);
    if (seal && !L.gate.open && !L.bossDefeated && !L.isFinal) {
      const dx = (seal.x - L.player.cx) / 32, dy = (seal.y - L.player.cy) / 32;
      const dir = Math.abs(dx) < 3 ? (dy < -4 ? 'above you' : dy > 4 ? 'below you' : 'right here') : (dx > 0 ? `${Math.round(dx)} m \u25B6` : `\u25C0 ${Math.round(-dx)} m`);
      ctx.fillStyle = C.amber; ctx.font = `bold 11px ${FONT}`; ctx.fillText(`Break the seal: ${seal.name}`, x, y + 52);
      ctx.fillStyle = C.bone; ctx.font = `11px ${FONT}`; ctx.fillText(`stand at it, ${typeof document !== 'undefined' && document.body && document.body.classList.contains('touch') ? 'tap Use' : 'press E'}, solve it  \u00b7  ${dir}`, x, y + 66);
    }
  }

  // The seal is the mandatory cipher gate. A bobbing in-world marker (or an edge arrow when it is off screen) says where it is.
  drawSealMarker(ctx, L, cam) {
    const o = L.sealTarget && L.sealTarget(); if (!o || L.gate.open || L.bossDefeated || L.isFinal || L.mapOpen) return;
    const t = this.age, pulse = 0.5 + 0.5 * Math.sin(t * 3.2);
    const sx = o.x - cam.x, sy = o.y - cam.y - 118 + Math.sin(t * 2.4) * 4;
    ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (sx > 40 && sx < view.w - 40 && sy > 20 && sy < 520) {
      const g = ctx.createRadialGradient(sx, sy + 8, 4, sx, sy + 8, 46); g.addColorStop(0, `rgba(242,180,90,${0.35 + 0.25 * pulse})`); g.addColorStop(1, 'rgba(242,180,90,0)');
      ctx.fillStyle = g; ctx.fillRect(sx - 50, sy - 40, 100, 100);
      pill(ctx, sx - 52, sy - 14, 104, 26, 'rgba(7,11,24,0.9)', C.amber);
      ctx.font = `bold 13px ${FONT}`; ctx.fillStyle = C.amber; ctx.fillText('\u2726 THE SEAL', sx, sy);
      ctx.fillStyle = C.amber; ctx.beginPath(); ctx.moveTo(sx - 9, sy + 16); ctx.lineTo(sx + 9, sy + 16); ctx.lineTo(sx, sy + 28 + pulse * 4); ctx.closePath(); ctx.fill();
    } else {                                           // off screen: arrow on the nearest edge
      const ax = Math.max(72, Math.min(view.w - 72, sx)), ay = 210, left = sx < 46, right = sx > view.w - 46, up = !left && !right && sy <= 20;
      const tch = typeof document !== 'undefined' && document.body && document.body.classList.contains('touch');
      if (!(tch && right)) {
      pill(ctx, ax - 54, ay - 15, 108, 30, 'rgba(7,11,24,0.9)', C.amber);
      const m = Math.round(Math.hypot(o.x - L.player.cx, o.y - L.player.cy) / 32);
      ctx.font = `bold 12px ${FONT}`; ctx.fillStyle = C.amber;
      ctx.fillText(`${left ? '\u25C0 ' : ''}${up ? '\u25B2 ' : (!left && !right ? '\u25BC ' : '')}SEAL ${m} m${right ? ' \u25B6' : ''}`, ax, ay);
      }
    }
    ctx.restore();
  }

  // ---- palace map: explored tiles only (fog of war), player, glyph-rests, shards, sealed gates ----
  paintMap(ctx, L, x0, y0, k, full) {
    const m = L.map, seen = L.seen, P = L.player;
    for (let r = 0; r < m.rows; r++) for (let c = 0; c < m.cols; c++) {
      if (!seen[r * m.cols + c]) continue;
      const t = m.data[r * m.cols + c];
      if (t === 0) { ctx.fillStyle = 'rgba(40,52,92,0.55)'; }
      else if (t === 2) ctx.fillStyle = '#d9a64a';
      else if (t === 3) ctx.fillStyle = '#c0485f';
      else ctx.fillStyle = '#6b5f9e';
      ctx.fillRect(x0 + c * k, y0 + r * k, k, k);
    }
    for (const o of L.objects) {
      const c = Math.floor(o.x / 32), r = Math.floor((o.y - 8) / 32);
      if (o.type === 'puzzle' && o.mandatory && !o.solved && !L.gate.open) {      // the objective is always shown, fog or not
        const pu = 0.5 + 0.5 * Math.sin(this.age * 4), cx = x0 + c * k + k * 0.5, cy = y0 + r * k - k * 0.2, rad = (full ? 7 : 4.5) + pu * (full ? 4 : 2.5);
        ctx.fillStyle = '#f2b45a'; ctx.beginPath(); ctx.arc(cx, cy, rad * 0.55, 0, TAU); ctx.fill();
        ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = full ? 2 : 1.4; ctx.beginPath(); ctx.arc(cx, cy, rad, 0, TAU); ctx.stroke();
        if (full) { ctx.font = `bold 12px ${FONT}`; ctx.fillStyle = '#ffe9a8'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillText('THE SEAL', cx, cy - rad - 3); }
        continue;
      }
      if (o.type === 'button' && !o.lit) {                 // the opener of a red gate: always shown, fog or not
        const pu = 0.5 + 0.5 * Math.sin(this.age * 5), cx = x0 + c * k + k * 0.5, cy = y0 + r * k, rr = (full ? 6 : 3.5) + pu * (full ? 3 : 1.5);
        const gt = L.hallGates.find((q) => q.id === o.opens);
        if (gt && full) { const gx = x0 + (gt.x / 32) * k, gy = y0 + ((gt.y - 100) / 32) * k; ctx.save(); ctx.setLineDash([4, 3]); ctx.strokeStyle = 'rgba(255,233,168,0.75)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(gx, gy); ctx.stroke(); ctx.restore(); }
        ctx.fillStyle = '#ffe9a8'; ctx.beginPath(); ctx.moveTo(cx, cy - rr); ctx.lineTo(cx + rr, cy); ctx.lineTo(cx, cy + rr); ctx.lineTo(cx - rr, cy); ctx.closePath(); ctx.fill();
        if (full) { ctx.font = `bold 11px ${FONT}`; ctx.fillStyle = '#ffe9a8'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillText('SIGIL (opens red gate)', cx, cy - rr - 2); }
        continue;
      }
      if (o.type === 'relic' && !L.reachTaken) {
        const cx = x0 + c * k + k * 0.5, cy = y0 + r * k;
        ctx.fillStyle = '#8fe8ff'; ctx.beginPath(); ctx.arc(cx, cy, full ? 5 : 3, 0, TAU); ctx.fill();
        if (full) { ctx.font = `bold 11px ${FONT}`; ctx.fillStyle = '#8fe8ff'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillText('FIRST REACH (blade)', cx, cy - 7); }
        continue;
      }
      if (!seen[Math.max(0, Math.min(m.rows - 1, r)) * m.cols + c]) continue;
      if (o.type === 'checkpoint') { ctx.fillStyle = L.checkpointId === o.id ? '#ffe9a8' : '#f2b45a'; ctx.fillRect(x0 + c * k - k * 0.5, y0 + r * k - k * 1.2, k * 2, k * 2); }
      else if (o.type === 'shard' && !o.hidden) { ctx.fillStyle = '#8fe8ff'; ctx.fillRect(x0 + c * k - k * 0.3, y0 + r * k - k * 1.2, k * 1.6, k * 1.6); }
      else if (o.type === 'puzzle' && o.mandatory) { ctx.fillStyle = o.solved ? '#f2b45a' : '#7fe0d0'; ctx.fillRect(x0 + c * k - k * 0.5, y0 + r * k - k * 1.2, k * 2, k * 2); }
    }
    const pc = P.cx / 32, pr = P.cy / 32, blink = (Math.floor(this.age * 3) % 2) === 0;
    ctx.fillStyle = blink ? '#ffffff' : C.teal; ctx.beginPath(); ctx.arc(x0 + pc * k, y0 + pr * k, Math.max(2.2, k * 0.9), 0, TAU); ctx.fill();
  }
  drawMinimap(ctx, L) {
    const k = 1.7, w = L.map.cols * k, h = L.map.rows * k, x0 = view.w - 10 - w - 6, y0 = 100;
    ctx.save(); ctx.globalAlpha = 0.92;
    pill(ctx, x0 - 6, y0 - 6, w + 12, h + 12, 'rgba(7,11,24,0.78)', C.bronzeDark);
    this.paintMap(ctx, L, x0, y0, k, false);
    ctx.globalAlpha = 0.7; ctx.fillStyle = C.bone; ctx.font = `10px ${FONT}`; ctx.textAlign = 'right'; ctx.textBaseline = 'top';
    ctx.fillText(`${typeof document !== 'undefined' && document.body && document.body.classList.contains('touch') ? 'map button' : 'N: map'}  \u00b7  shards ${L.shards}/${L.shardTotal}`, view.w - 10, y0 + h + 10);
    ctx.restore();
  }
  drawMapOverlay(ctx, L) {
    const k = 8, w = L.map.cols * k, h = L.map.rows * k, x0 = (view.w - w) / 2, y0 = 128;
    ctx.save(); ctx.fillStyle = 'rgba(4,6,14,0.9)'; ctx.fillRect(0, 0, view.w, 540);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = C.bronze; ctx.font = `bold 22px ${FONT}`;
    ctx.fillText(L.region.name, view.w / 2, 48);
    ctx.font = `13px ${FONT}`; ctx.fillStyle = C.bone; ctx.fillText(`Glyph Shards ${L.shards} / ${L.shardTotal}   \u00b7   floors: Gallery above, Main Hall, Undercroft below`, view.w / 2, 76);
    pill(ctx, x0 - 8, y0 - 8, w + 16, h + 16, 'rgba(10,14,28,0.9)', C.bronzeDark);
    this.paintMap(ctx, L, x0, y0, k, true);
    ctx.font = `12px ${FONT}`; ctx.fillStyle = C.bone; ctx.textAlign = 'center';
    ctx.fillText('amber = glyph-rest   \u00b7   cyan = shard   \u00b7   pulsing gold ring = the seal (Grand Gate, press E there)   \u00b7   red = sealed gate  \u00b7  gold diamond = its sigil: strike it   \u00b7   N or Esc to close', view.w / 2, y0 + h + 34);
    ctx.restore();
  }
}
