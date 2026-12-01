// Ring scene for the six Zone 1 ring gates. Canvas-drawn; the server owns all state,
// the client sends only bounded move inputs (see the approved ring-gate design).
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') el.className = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v !== false && v !== null && v !== undefined) el.setAttribute(k, v);
  }
  for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
}

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const STEP = (Math.PI * 2) / 26;
const letter = (s) => ABC[((s % 26) + 26) % 26];

// angle of alphabet index i on a ring whose shift is s (marker at 12 o'clock shows letter(s))
const ang = (i, s) => -Math.PI / 2 + (i - s) * STEP;

const ROMAN = ['I', 'II', 'III'];

export class RingScene {
  constructor(overlay) { this.ov = overlay; this.api = overlay.api; this.hooks = overlay.hooks; this.id = overlay.id; }

  start(data) {
    const ov = this.ov;
    this.puzzle = data.puzzle;
    this.rings = data.ring.rings;
    this.positions = data.ring.positions.slice();
    this.stage = data.ring.stage;
    this.seq = data.ring.seq;
    this.wrong = data.ring.wrong_answers || 0;
    this.jamUntil = data.ring.jam_remaining > 0 ? performance.now() + data.ring.jam_remaining * 1000 : 0;
    this.freq = data.ring.frequency || null;
    this.lore = data.ring.lore;
    this.sel = 0;
    this.pending = []; this.inFlight = false; this.dead = false;
    this.flashUntil = 0; this.flashKind = '';
    this.bridgesUntil = 0; this.firstMoveDone = false;
    this.centerNote = ''; this.centerUntil = 0;
    this.captions = [];
    if (this.id === 'echo_ring') {
      const t = performance.now();
      this.captions = [
        { text: 'WRITTEN — the alphabet as people write it', until: t + 3000, color: '#e8ddc4' },
        { text: 'SEALED — the alphabet as the seal writes it', until: t + 6000, color: '#7fb4ff' },
        { text: 'The letter beside the gold A is what A has become', until: t + 9000, color: '#f2c14e' },
      ];
    }

    this.canvas = h('canvas', { class: 'ring-canvas', width: 960, height: 560 });
    this.readout = h('div', { class: 'ring-readout' });
    this.feedback = h('div', { class: 'feedback', role: 'status', 'aria-live': 'polite' });
    this.hintBox = h('div', { class: 'hints' });
    const btn = (label, fn, cls = 'mini') => h('button', { type: 'button', class: cls, onclick: fn }, label);
    this.turnL = btn('\u25C0 turn', () => this.press('ccw'));
    this.turnR = btn('turn \u25B6', () => this.press('cw'));
    this.ringBtn = btn('ring', () => this.cycleRing());
    this.pullBtn = btn('PULL THE LOCK (E)', () => this.confirm(), 'primary');
    this.resetBtn = btn('reset lever (R)', () => this.reset(), 'ghost');
    this.hintBtn = btn('Hint', () => this.nextHint(), 'ghost');
    this.showBtn = btn('Show answer', () => this.askReveal(), 'ghost');
    this.preview = h('div', { class: 'ring-preview' });
    this.hintLevel = 0; this.revealAsked = false;
    this.how = h('div', { class: 'ring-how' },
      h('b', {}, 'How it works: '), 'the ring shows what A became. Every letter moved the same number of steps forward, so to read a sealed letter you step back the same number. ',
      'The line below shows what your ring decodes right now. Green letters are right.');
    this.card = ov.shell(this.puzzle,
      h('div', { class: 'ring-stage-tag' }, this.stage.total > 1 ? `Stage ${this.stage.index + 1} of ${this.stage.total}` : ''),
      this.canvas, this.readout, this.preview,
      this.exBox = h('div', { class: 'ring-example' }),
      h('div', { class: 'clue' }, h('div', { class: 'clue-label' }, 'Clue stone'), h('div', { class: 'rule' }, this.stage.clue)),
      this.stage.grouping_note ? h('div', { class: 'note' }, this.stage.grouping_note) : null,
      this.how,
      h('div', { class: 'row ring-controls' }, this.turnL, this.turnR, this.ringBtn, this.pullBtn, this.resetBtn, this.hintBtn, this.showBtn,
        h('button', { type: 'button', class: 'ghost', onclick: () => this.close() }, 'Leave (Esc)')),
      this.feedback, this.hintBox);
    this.renderExample(); this.syncControls();
    this.keyHandler = (e) => this.onKey(e);
    document.addEventListener('keydown', this.keyHandler);
    this.raf = 0;
    const loop = () => { if (this.dead) return; this.draw(); this.raf = requestAnimationFrame(loop); };
    loop();
  }

  // read-only frozen rings for an already-open gate
  frozen(card, ring) {
    this.positions = ring.positions.slice(); this.rings = ring.rings; this.stage = ring.stage;
    this.freq = ring.frequency || null; this.sel = -1; this.dead = false; this.frozenView = true;
    this.canvas = h('canvas', { class: 'ring-canvas', width: 960, height: 560 });
    card.insertBefore(this.canvas, card.children[1]);
    const loop = () => { if (this.dead) return; this.draw(); this.raf = requestAnimationFrame(loop); };
    loop();
  }

  // plain word first, then the same word sealed, letter by letter with the shift visible
  renderExample() {
    const ex = this.stage.example, box = this.exBox; if (!box) return;
    box.replaceChildren(); box.hidden = !ex; if (!ex) return;
    const sh = ex.shifts, plain = [...ex.plain];
    const enc = plain.map((c, i) => letter(ABC.indexOf(c) + sh[i % sh.length]));
    const row = (label, cells, cls) => h('div', { class: 'ex-row ' + cls }, h('span', { class: 'ex-tag' }, label), h('span', { class: 'ex-cells' }, cells.map((c) => h('span', { class: 'ex-l' }, c))));
    const step = (sh.length === 1 ? sh[0] : null);
    box.append(...[h('div', { class: 'ex-title' }, 'Learn by example'),
      h('p', { class: 'ex-intro' }, ex.intro),
      row('PLAIN', plain, 'ex-plain'),
      ex.hide_shift ? null : h('div', { class: 'ex-row ex-arrows' }, h('span', { class: 'ex-tag' }, step === null ? 'RING' : 'MOVE'),
        h('span', { class: 'ex-cells' }, plain.map((_, i) => h('span', { class: 'ex-l ex-a' }, '\u2193 ' + (step !== null ? '+' + step : ROMAN[i % sh.length]))))),
      row('SEALED', enc, 'ex-sealed'),
      h('p', { class: 'ex-foot' }, ex.foot || `${ex.plain} became ${enc.join('')}. Work out the same rule for the real word below.`)].filter(Boolean));
  }

  // ---- help for casual players: live preview, per-ring check, 3 hint levels, show answer
  ringOk(r) { const t = this.stage.targets; return !!t && this.positions[r] === t[r]; }
  shiftFor(i) {
    const act = this.activeRings();
    if (this.id === 'twin_rings') return this.positions[0] + this.positions[1];
    if (act.length === 1) return this.positions[act[0]];
    return this.positions[i % this.rings];
  }
  renderPreview() {
    if (!this.preview || !this.stage.sealed) return;
    const sealed = this.stage.sealed, plain = this.stage.plain || '';
    const row = (cls, f) => h('div', { class: 'pv-row ' + cls }, ...[...sealed].map((ch, i) => f(ch, i)));
    const dec = (ch, i) => { const d = letter(ABC.indexOf(ch) - this.shiftFor(i)); return h('span', { class: 'pv-l' + (plain[i] === d ? ' ok' : '') }, d); };
    this.preview.replaceChildren(h('div', { class: 'pv-label' }, 'Sealed'), row('pv-sealed', (ch) => h('span', { class: 'pv-l' }, ch)),
      h('div', { class: 'pv-label' }, 'Reads as (live)'), row('pv-read', dec));
  }
  hintTexts() {
    const st = this.stage, act = this.activeRings(), many = act.length > 1;
    if (st.hint_levels && st.hint_levels.length) return st.hint_levels;
    const r0 = act[0], i0 = [...Array(st.sealed.length).keys()].find((i) => !many || i % this.rings === r0) || 0;
    const t = st.targets ? st.targets[r0] : 0;
    return [
      many ? 'Each ring decodes its own letters of the sealed line. Turn a ring and watch the live line: when a ring is right, its letters turn green and become real words.' : 'Turn the ring until the live line reads as a real word. Green means that letter is right.',
      many ? 'Ring I decodes letters 1, 4, 7, 10. Ring II decodes 2, 5, 8, 11. Ring III decodes 3, 6, 9, 12. Use the clue stone to find which letter each ring needs.' : `Only Ring ${ROMAN[r0]} is awake here. The clue stone tells you how far the letters moved.`,
      `Worked example: sealed letter ${st.sealed[i0]} must read ${st.plain ? st.plain[i0] : '?'}. Counting forward from ${st.plain ? st.plain[i0] : '?'} to ${st.sealed[i0]} is ${t} steps, so Ring ${ROMAN[r0]} must show ${letter(t)} beside the gold A.`,
    ];
  }
  nextHint() {
    if (this.dead) return;
    const texts = this.hintTexts();
    if (this.hintLevel >= texts.length) return;
    this.hintBox.append(h('p', { class: 'hint lvl' }, h('b', {}, `Hint ${this.hintLevel + 1}/${texts.length}: `), texts[this.hintLevel]));
    this.hintLevel++; this.syncControls();
  }
  askReveal() {
    if (this.dead || this.revealAsked) return;
    this.revealAsked = true;
    const box = h('div', { class: 'reveal-ask' }, 'Show the answer? The rings turn to the right letters for you. You still pull the lock yourself. ',
      h('button', { type: 'button', class: 'primary', onclick: () => { box.remove(); this.revealAsked = false; this.reveal(); } }, 'Yes, show it'),
      h('button', { type: 'button', class: 'ghost', onclick: () => { box.remove(); this.revealAsked = false; } }, 'No, keep trying'));
    this.hintBox.append(box);
  }
  reveal() {
    const t = this.stage.targets; if (!t) return;
    for (const r of this.activeRings()) {
      const k = (t[r] - this.positions[r] + 26) % 26;
      for (let n = 0; n < k; n++) this.pending.push({ ring: r, dir: 'ccw' });
      this.positions[r] = t[r];
    }
    this.say('The rings are set. Now pull the lock.', 'good');
    this.syncControls(); this.flushMoves();
  }

  close() { this.dead = true; cancelAnimationFrame(this.raf); document.removeEventListener('keydown', this.keyHandler); this.ov.close(); }

  activeRings() { return this.stage.active || this.positions.map((_, i) => i); }
  jamLeft() { return Math.max(0, (this.jamUntil - performance.now()) / 1000); }

  syncControls() {
    const j = this.jamLeft() > 0;
    this.readout.textContent = j
      ? `The tumblers are jammed… ${this.jamLeft().toFixed(1)}s`
      : this.activeRings().map((r) => `Ring ${ROMAN[r]}: A \u2192 ${letter(this.positions[r])} (shift ${this.positions[r]})${r === this.sel ? '  \u25C6' : ''}`).join('     ');
    if (!j) this.readout.textContent = this.activeRings().map((r) => `Ring ${ROMAN[r]}: A \u2192 ${letter(this.positions[r])}${this.ringOk(r) ? ' \u2713' : ''}${r === this.sel ? '  \u25C6' : ''}`).join('     ');
    this.renderPreview();
    if (this.showBtn) this.showBtn.hidden = !(this.wrong >= 3 || this.hintLevel >= 3);
    if (this.hintBtn) this.hintBtn.textContent = this.hintLevel >= 3 ? 'Hint (all shown)' : `Hint ${this.hintLevel + 1}/3`;
    for (const b of [this.turnL, this.turnR, this.ringBtn, this.pullBtn, this.resetBtn]) b.disabled = j;
    if (j) setTimeout(() => !this.dead && this.syncControls(), 100);
  }

  onKey(e) {
    if (this.dead) return;
    this.captions = [];                                   // any key skips the wake legends
    const k = e.key.toLowerCase();
    if (k === 'escape') { this.close(); return; }
    if (this.jamLeft() > 0) return;
    if (k === 'a' || k === 'arrowleft') this.press('ccw');
    else if (k === 'd' || k === 'arrowright') this.press('cw');
    else if (k === 'w' || k === 's' || k === 'arrowup' || k === 'arrowdown') this.cycleRing();
    else if (k === 'e') this.confirm();
    else if (k === 'r') this.reset();
    else return;
    e.preventDefault();
  }

  cycleRing() {
    const act = this.activeRings();
    this.sel = act[(act.indexOf(this.sel) + 1) % act.length];
    this.syncControls();
  }

  ratcheted(r) { return Array.isArray(this.stage.ratchet) ? this.stage.ratchet.includes(r) : !!this.stage.ratchet; }

  press(dir) {
    if (this.dead || this.jamLeft() > 0) return;
    if (!this.activeRings().includes(this.sel)) this.sel = this.activeRings()[0];
    if (this.ratcheted(this.sel) && dir === 'cw') {      // the pawl blocks clockwise turns
      this.flash('pawl'); this.say('The pawl holds.', 'bad');
      return;
    }
    const d = dir === 'ccw' ? 1 : -1;
    this.positions[this.sel] = (this.positions[this.sel] + d + 26) % 26;   // optimistic echo; server reconciles
    this.pending.push({ ring: this.sel, dir });
    if (!this.firstMoveDone) { this.firstMoveDone = true; if (this.id === 'echo_ring') this.bridgesUntil = performance.now() + 1500; }
    this.syncControls();
    this.flushMoves();
  }

  async flushMoves() {
    if (this.inFlight || !this.pending.length || this.dead) return;
    this.inFlight = true;
    const batch = this.pending.splice(0, 64);
    try {
      const res = await this.api.ringMove(this.id, this.seq, batch);
      this.seq = res.seq; this.positions = res.positions.slice();
      if ((res.events || []).some((e) => e.startsWith('blocked'))) this.flash('pawl');
    } catch (e) {
      if (e.code === 'stale_seq') this.say('The gate drifted out of step; leave and return to resynchronise.', 'bad');
      else if (e.code === 'jammed') { this.jamUntil = performance.now() + 3000; }
      else this.say(e.message, 'bad');
    }
    this.inFlight = false;
    this.syncControls();
    if (this.pending.length) this.flushMoves();
  }

  async reset() {
    if (this.dead || this.inFlight || this.jamLeft() > 0) return;
    try {
      const res = await this.api.ringReset(this.id, this.seq);
      this.seq = res.seq; this.positions = res.positions.slice(); this.say('The lever returns the rings.', '');
    } catch (e) { this.say(e.message, 'bad'); }
    this.syncControls();
  }

  async confirm() {
    if (this.dead || this.jamLeft() > 0) return;
    this.pullBtn.disabled = true;
    await this.flushMoves();
    try {
      const res = await this.api.ringConfirm(this.id, this.seq);
      this.hooks.onResult && this.hooks.onResult(res);
      if (res.correct) this.onCorrect(res);
      else {
        this.wrong = res.wrong_answers;
        this.flash('wrong'); this.say(res.feedback, 'bad');
        if ((res.events || []).includes('jam')) { this.jamUntil = performance.now() + (res.jam_remaining || 3) * 1000; }
        if (res.hint) this.hintBox.append(h('p', { class: 'hint' }, `\u2736 ${res.hint}`));
      }
    } catch (e) { this.say(e.message, 'bad'); }
    this.pullBtn.disabled = false;
    this.syncControls();
  }

  onCorrect(res) {
    this.flash('ok');
    if (res.puzzle_complete) {
      const kids = [
        h('p', { class: 'good big' }, '\u2726 The lock turns. The seal is broken.'),
        h('p', { class: 'rule decode' }, `${res.sealed}  \u2192  ${res.opened}`),
      ];
      if (res.reward && res.reward.attempt_awarded) kids.push(h('p', { class: 'reward' }, '\u25C6 A seal-spark kindles: +1 attempt for the final trial.'));
      if (res.lore) kids.push(h('p', { class: 'lore' }, res.lore));
      if (this.puzzle.mandatory) kids.push(h('p', { class: 'good' }, 'Far away, stone grinds on stone: the gate is opening.'));
      kids.push(h('div', { class: 'row' }, h('button', { type: 'button', class: 'primary', onclick: () => this.close() }, 'Return to the world')));
      document.removeEventListener('keydown', this.keyHandler);
      this.ov.shell(this.puzzle, ...kids);
      this.dead = true; cancelAnimationFrame(this.raf);
      return;
    }
    // stage cleared: show the revealed word, then the next stage awakens
    this.stage = res.next_stage; this.seq = res.seq; this.positions = res.positions.slice();
    this.sel = this.activeRings()[0];
    this.centerNote = `${res.sealed} reads ${res.opened}`; this.centerUntil = performance.now() + 2600;
    const tag = this.card.querySelector('.ring-stage-tag');
    if (tag) tag.textContent = `Stage ${this.stage.index + 1} of ${this.stage.total}`;
    const clue = this.card.querySelector('.clue .rule');
    if (clue) clue.textContent = this.stage.clue;
    this.hintLevel = 0; this.wrong = 0; this.hintBox.replaceChildren(); this._counts = null;
    this.say('A tumbler falls. The next ring awakens.', 'good');
    this.renderExample(); this.syncControls();
  }

  flash(kind) { this.flashKind = kind; this.flashUntil = performance.now() + (kind === 'wrong' ? 500 : kind === 'pawl' ? 250 : 900); }
  say(msg, cls) { this.feedback.className = 'feedback ' + (cls || ''); this.feedback.textContent = msg; }

  // ------------------------------------------------------------------ drawing
  draw() {
    const ctx = this.canvas.getContext('2d'), W = 960, H = 560, cx = W / 2, cy = 268;
    const now = performance.now();
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#0c1222'; ctx.fillRect(0, 0, W, H);
    const n = this.rings, R0 = 218, GAP = 46, TRACK_R = R0 + 26;
    const jam = this.jamLeft() > 0;

    // flash backdrops
    if (now < this.flashUntil) {
      const a = (this.flashUntil - now) / (this.flashKind === 'ok' ? 900 : 500);
      ctx.fillStyle = this.flashKind === 'ok' ? `rgba(127,240,160,${0.12 * a})` : this.flashKind === 'wrong' ? `rgba(255,77,90,${0.22 * a})` : `rgba(242,193,78,${0.1 * a})`;
      ctx.fillRect(0, 0, W, H);
    }

    // WRITTEN track: fixed, bone-white
    ctx.font = '15px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.strokeStyle = 'rgba(200,147,63,.35)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, TRACK_R + 12, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 26; i++) {
      const a = ang(i, 0), x = cx + Math.cos(a) * TRACK_R, y = cy + Math.sin(a) * TRACK_R;
      const lit = this.freq && this.freq.plain_set.includes(ABC[i]);
      ctx.fillStyle = lit ? '#ffd76a' : '#cfc4a8';
      if (lit) { ctx.save(); ctx.shadowColor = '#ffd76a'; ctx.shadowBlur = 10; ctx.fillText(ABC[i], x, y); ctx.restore(); }
      else ctx.fillText(ABC[i], x, y);
    }
    ctx.fillStyle = '#8f9bb3'; ctx.font = '10px monospace';
    ctx.fillText('W R I T T E N', cx, cy + TRACK_R + (this.freq ? 34 : 24));

    // gold marker at 12 o'clock
    ctx.fillStyle = '#f2c14e';
    ctx.beginPath(); ctx.moveTo(cx, cy - TRACK_R - 6); ctx.lineTo(cx - 9, cy - TRACK_R - 22); ctx.lineTo(cx + 9, cy - TRACK_R - 22); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#0c1222'; ctx.font = 'bold 11px monospace'; ctx.fillText('A', cx, cy - TRACK_R - 16);

    const act = this.frozenView ? [] : this.activeRings();
    for (let r = 0; r < n; r++) {
      const R = R0 - r * GAP, s = this.positions[r];
      const isSel = r === this.sel && !this.frozenView, isAct = act.includes(r);
      ctx.strokeStyle = isSel ? '#b48cff' : 'rgba(127,180,255,.25)'; ctx.lineWidth = isSel ? 3 : 1.5;
      ctx.beginPath(); ctx.arc(cx, cy, R + 16, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, R - 16, 0, Math.PI * 2); ctx.stroke();
      ctx.font = 'bold 16px monospace';
      for (let i = 0; i < 26; i++) {
        const a = ang(i, s), x = cx + Math.cos(a) * R, y = cy + Math.sin(a) * R;
        const under = i === s % 26;
        let col = isAct || this.frozenView ? '#7fb4ff' : 'rgba(127,180,255,.35)';
        if (under) col = '#e8f4ff';
        if (this.freq) {
          const counts = this.freqCounts();
          const bright = this.brightSet(counts);
          if (bright.has(ABC[i])) col = under ? '#fff2c8' : '#ffd76a';
        }
        ctx.save(); if (under || (this.freq && this.brightSet(this.freqCounts()).has(ABC[i]))) { ctx.shadowColor = col; ctx.shadowBlur = 8; }
        ctx.fillStyle = col; ctx.fillText(ABC[i], x, y); ctx.restore();
      }
      // ring labels: a compact stack in the lower-left corner
      ctx.fillStyle = isSel ? '#b48cff' : '#8f9bb3'; ctx.font = '11px monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`${isSel ? '\u25C6 ' : ''}RING ${ROMAN[r]}${this.ratcheted(r) && isAct ? '  \u2693 ratchet' : ''}${!isAct && !this.frozenView ? '  (asleep)' : ''}`, 18, H - 18 - (n - 1 - r) * 15);
      ctx.textAlign = 'center';
    }

    // frequency flames: bars rise outward from each sealed letter, count printed beneath
    if (this.freq) {
      const counts = this.freqCounts(), bright = this.brightSet(counts), max = Math.max(...Object.values(counts));
      const s = this.positions[0];
      for (let i = 0; i < 26; i++) {
        const c = counts[ABC[i]] || 0; if (!c) continue;
        const a = ang(i, s), R = R0 + 18, len = 8 + (c / max) * 32;
        const x1 = cx + Math.cos(a) * R, y1 = cy + Math.sin(a) * R, x2 = cx + Math.cos(a) * (R + len), y2 = cy + Math.sin(a) * (R + len);
        ctx.strokeStyle = bright.has(ABC[i]) ? '#ffd76a' : 'rgba(127,180,255,.5)'; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        ctx.fillStyle = bright.has(ABC[i]) ? '#fff2c8' : '#8f9bb3'; ctx.font = '10px monospace';
        ctx.fillText(String(c), cx + Math.cos(a) * (R + len + 11), cy + Math.sin(a) * (R + len + 11));
      }
    }

    // first-press teaching bridges on Echo Ring: parallel gold lines written -> sealed
    if (now < this.bridgesUntil) {
      const s = this.positions[0];
      ctx.strokeStyle = 'rgba(242,193,78,.35)'; ctx.lineWidth = 1;
      for (let i = 0; i < 26; i++) {
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang(i, 0)) * (TRACK_R - 8), cy + Math.sin(ang(i, 0)) * (TRACK_R - 8));
        ctx.lineTo(cx + Math.cos(ang(i + s, s)) * (R0 + 18), cy + Math.sin(ang(i + s, s)) * (R0 + 18));
        ctx.stroke();
      }
    }

    // centre: sealed word, jam, or the stage-clear note
    ctx.textAlign = 'center';
    if (now < this.centerUntil) {
      ctx.fillStyle = '#ffe9a8'; ctx.font = 'bold 26px monospace'; ctx.fillText(this.centerNote, cx, cy - 8);
    } else if (jam) {
      ctx.fillStyle = '#ff6d7a'; ctx.font = 'bold 20px monospace'; ctx.fillText('JAMMED', cx, cy - 8);
    } else if (this.stage.sealed) {
      ctx.fillStyle = '#8f9bb3'; ctx.font = '12px monospace'; ctx.fillText('S E A L E D', cx, cy - 30);
      ctx.fillStyle = '#dfe8ff'; ctx.font = 'bold 22px monospace'; ctx.fillText(this.stage.sealed, cx, cy - 4);
    }

    // wake legends (Echo Ring, skippable)
    const cap = this.captions.find((c) => now < c.until);
    if (cap) {
      ctx.fillStyle = 'rgba(12,18,34,.82)'; ctx.fillRect(0, H - 46, W, 46);
      ctx.fillStyle = cap.color; ctx.font = '16px monospace';
      ctx.fillText(cap.text + '   (any key to skip)', cx, H - 24);
    }
  }

  freqCounts() {
    if (!this._counts) {
      this._counts = {};
      for (const ch of this.freq.sample.replace(/[^A-Z]/g, '')) this._counts[ch] = (this._counts[ch] || 0) + 1;
    }
    return this._counts;
  }

  brightSet(counts) {
    if (!this._bright) {
      const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
      this._bright = new Set(sorted.slice(0, 6).map(([ch]) => ch));
    }
    return this._bright;
  }
}
