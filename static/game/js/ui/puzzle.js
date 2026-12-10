import { RingScene } from './ring.js';

// DOM puzzle overlay. Rendered inside #puzzle, styled to match the game world.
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

function dialBlock(block) {
  let shift = block.shift || 0;
  const top = h('div', { class: 'dial-row' }), bottom = h('div', { class: 'dial-row cipher' }), label = h('div', { class: 'dial-label' });
  const render = () => {
    top.replaceChildren(...[...ABC].map((c) => h('span', {}, c)));
    bottom.replaceChildren(...[...ABC].map((_, i) => h('span', {}, ABC[(i + shift) % 26])));
    label.textContent = `Shift ${shift}`;
  };
  render();
  const wrap = h('div', { class: 'clue dial' },
    h('div', { class: 'clue-label' }, 'Glyph dial'),
    h('div', { class: 'dial-tag' }, 'plain \u2193'), top, bottom, h('div', { class: 'dial-tag' }, 'cipher (plain shifted forward)'));
  const ctl = h('div', { class: 'dial-ctl' });
  if (block.editable) {
    ctl.append(h('button', { type: 'button', class: 'mini', onclick: () => { shift = (shift + 25) % 26; render(); } }, '\u25C0'), label,
      h('button', { type: 'button', class: 'mini', onclick: () => { shift = (shift + 1) % 26; render(); } }, '\u25B6'));
  } else ctl.append(label);
  wrap.append(ctl);
  if (block.note) wrap.append(h('div', { class: 'note' }, block.note));
  return wrap;
}

function squareTable(sq, note) {
  return h('div', { class: 'clue' }, h('div', { class: 'clue-label' }, note || 'Key square'),
    h('div', { class: 'sq static' }, sq.flat().map((c) => h('span', { class: 'cell' }, c))), h('div', { class: 'note' }, 'I and J share one cell (written I).'));
}

function clueBlock(b) {
  switch (b.type) {
    case 'square': return squareTable(b.square, b.note);
    case 'pairs': return h('div', { class: 'clue' }, h('div', { class: 'clue-label' }, 'Matching pairs (same key)'),
      b.items.map((it) => h('div', { class: 'pair' }, h('span', { class: 'mono plain' }, it.plain), h('span', { class: 'arrow' }, '\u2192'), h('span', { class: 'mono cipher' }, it.cipher))));
    case 'cipher': return h('div', { class: 'clue' }, h('div', { class: 'clue-label' }, b.label), h('div', { class: 'mono big cipher' }, b.value));
    case 'text': return h('div', { class: 'clue' }, h('div', { class: 'clue-label' }, b.label), h('div', { class: b.label === 'Rule' ? 'rule' : 'mono big' }, b.value));
    case 'dial': return dialBlock(b);
    default: return h('div');
  }
}

export class PuzzleOverlay {
  constructor(root, onClosedHint) { this.root = root; this.session = 0; this.onClosedHint = onClosedHint; }

  async open(id, api, hooks) {
    const session = ++this.session;
    this.hooks = hooks; this.api = api; this.id = id; this.closed = false;
    this.root.hidden = false; this.root.replaceChildren(h('div', { class: 'puzzle-card' }, h('p', {}, 'The glyphs stir\u2026')));
    try {
      const data = await api.openPuzzle(id);
      if (session !== this.session) return;
      if (data.ring && !data.solved) { new RingScene(this).start(data); return; }
      if (data.solved) this.renderSolved(data); else this.renderStage(data.puzzle, data.stage);
    } catch (e) { if (session === this.session) this.renderError(e.message); }
  }

  close() {
    if (this.closed) return;
    this.closed = true; this.session++; this.root.hidden = true; this.root.replaceChildren();
    this.hooks && this.hooks.onClose && this.hooks.onClose();
  }

  shell(puzzle, ...body) {
    const card = h('div', { class: 'puzzle-card' },
      h('div', { class: 'puzzle-head' },
        h('div', {}, h('h2', {}, puzzle.title), h('span', { class: 'badge ' + (puzzle.mandatory ? 'must' : 'opt') }, puzzle.mandatory ? 'Seal \u2014 required for the gate' : 'Optional \u2014 a hidden memory')),
        h('button', { type: 'button', class: 'x', 'aria-label': 'Close', onclick: () => this.close() }, '\u2715')),
      ...body);
    this.root.replaceChildren(card);
    return card;
  }

  renderError(msg) {
    this.root.replaceChildren(h('div', { class: 'puzzle-card' }, h('p', { class: 'bad' }, msg), h('button', { type: 'button', onclick: () => this.close() }, 'Close')));
  }

  renderSolved(data) {
    if (data.ring) {
      // a solved ring gate reopens in a read-only view: rings frozen at their true settings
      const card = this.shell(data.puzzle,
        h('p', { class: 'good big' }, '\u2726 This gate stands open.'),
        data.ring.lore ? h('p', { class: 'lore' }, data.ring.lore) : null,
        h('div', { class: 'row' }, h('button', { type: 'button', onclick: () => this.close() }, 'Return')));
      new RingScene(this).frozen(card, data.ring);
      return;
    }
    this.shell(data.puzzle, h('p', { class: 'good big' }, '\u2726 This seal is already broken.'), h('p', { class: 'rule' }, data.summary),
      data.lore ? h('p', { class: 'lore' }, data.lore) : null, h('div', { class: 'row' }, h('button', { type: 'button', onclick: () => this.close() }, 'Return')));
  }

  renderStage(puzzle, stage) {
    let hintsShown = 0, selected = null, busy = false;
    const feedback = h('div', { class: 'feedback', role: 'status', 'aria-live': 'polite' });
    const hintBox = h('div', { class: 'hints' });
    const hintBtn = h('button', { type: 'button', class: 'ghost', onclick: () => {
      if (hintsShown < stage.hints.length) { hintBox.append(h('p', { class: 'hint' }, `\u2736 ${stage.hints[hintsShown++]}`)); }
      hintBtn.textContent = hintsShown >= stage.hints.length ? 'No more hints' : `Hint (${hintsShown}/${stage.hints.length})`;
      hintBtn.disabled = hintsShown >= stage.hints.length;
    } }, `Hint (0/${stage.hints.length})`);
    let input = null, optionsEl = null, gridEl = null; const picked = [];
    if (stage.input && stage.input.grid) {           // Playfair: click the answer letters on the key square
      const g = stage.input.grid, out = h('div', { class: 'grid-out' });
      const refresh = () => { out.textContent = 'Your answer: ' + (picked.length ? picked.join(' ') : '\u2014'); };
      const cells = g.square.flat().map((ch) => h('button', { type: 'button', class: 'cell pick', onclick: () => { if (picked.length < g.count) { picked.push(ch); refresh(); } } }, ch));
      gridEl = h('div', { class: 'gridpick' }, h('div', { class: 'sq' }, cells), out,
        h('div', { class: 'row' }, h('button', { type: 'button', class: 'ghost', onclick: () => { picked.pop(); refresh(); } }, 'Undo'),
          h('button', { type: 'button', class: 'ghost', onclick: () => { picked.length = 0; refresh(); } }, 'Clear')));
      refresh();
    }
    if (stage.kind === 'choice') {
      optionsEl = h('div', { class: 'options' }, stage.options.map((o) => h('button', { type: 'button', class: 'option', 'data-id': o.id, onclick: (e) => {
        selected = o.id; optionsEl.querySelectorAll('.option').forEach((b) => b.classList.toggle('sel', b === e.currentTarget)); } }, o.label)));
    } else if (!gridEl) {
      input = h('input', { type: 'text', class: 'answer', autocomplete: 'off', spellcheck: 'false', autocapitalize: 'characters',
        placeholder: stage.input.placeholder, maxlength: stage.input.maxlength || 40, inputmode: stage.kind === 'number' ? 'numeric' : 'text' });
    }
    const submit = async () => {
      if (busy) return;
      const answer = stage.kind === 'choice' ? selected : gridEl ? picked.join('') : input.value;
      if (answer === null || answer === '') { feedback.className = 'feedback bad'; feedback.textContent = stage.kind === 'choice' ? 'Choose an answer first.' : gridEl ? 'Click the letters first.' : 'Write your answer first.'; return; }
      busy = true; submitBtn.disabled = true;
      try {
        const res = await this.api.answer(this.id, answer);
        this.hooks.onResult && this.hooks.onResult(res);
        if (res.correct) this.renderCorrect(puzzle, res); else {
          feedback.className = 'feedback bad shake'; feedback.textContent = res.feedback;
          setTimeout(() => feedback.classList.remove('shake'), 400);
        }
      } catch (e) { feedback.className = 'feedback bad'; feedback.textContent = e.message; }
      busy = false; submitBtn.disabled = false;
    };
    const submitBtn = h('button', { type: 'button', class: 'primary', onclick: submit }, stage.input && (stage.input.strike || stage.input.dial) ? 'Submit typed answer' : 'Submit');
    const strikeBtn = stage.input && (stage.input.strike || stage.input.dial)
      ? h('button', { type: 'button', class: 'primary strike', onclick: () => this.beginStrike(puzzle, stage) }, stage.input.dial ? '\u2694  Dial the key with your sword (recommended)' : '\u2694  Strike the crystals (recommended)') : null;
    if (input) input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
    this.shell(puzzle,
      h('div', { class: 'stage-tag' }, `Stage ${stage.index + 1} of ${stage.total} \u00b7 ${stage.title}`),
      h('p', { class: 'prompt' }, stage.prompt), h('div', { class: 'clue-col' }, stage.clue.filter((b) => !(gridEl && b.type === 'square')).map(clueBlock)), optionsEl, gridEl, input,
      strikeBtn ? h('div', { class: 'row' }, strikeBtn, h('span', { class: 'or' }, 'or type it:')) : null,
      h('div', { class: 'row' }, submitBtn, hintBtn, h('button', { type: 'button', class: 'ghost', onclick: () => this.close() }, 'Leave')), feedback, hintBox);
    if (input) input.focus();
  }

  // Hand control back to the world: the player will strike crystals and submit from there.
  beginStrike(puzzle, stage) {
    const hooks = this.hooks;
    this.closed = true; this.session++; this.root.hidden = true; this.root.replaceChildren();
    hooks.onStrike && hooks.onStrike({ puzzle, stage });
  }

  // Show the outcome of an answer submitted from the world (same screen as typing it).
  showResult(puzzle, res, api, hooks) {
    this.api = api; this.hooks = hooks; this.id = puzzle.id; this.closed = false; this.session++;
    this.root.hidden = false; this.renderCorrect(puzzle, res);
  }

  renderCorrect(puzzle, res) {
    const kids = [h('p', { class: 'good big' }, '\u2726 ' + res.feedback), h('p', { class: 'rule' }, res.explanation)];
    if (res.puzzle_complete) {
      if (res.reward && res.reward.attempt_awarded) kids.push(h('p', { class: 'reward' }, '\u25C6 A seal-spark kindles: +1 attempt for the final trial.'));
      if (res.lore) kids.push(h('p', { class: 'lore' }, res.lore));
      if (res.progress && res.progress.regions[puzzle.region] && res.progress.regions[puzzle.region].gate_open) kids.push(h('p', { class: 'good' }, 'Far away, stone grinds on stone: the gate is opening.'));
      kids.push(h('div', { class: 'row' }, h('button', { type: 'button', class: 'primary', onclick: () => this.close() }, 'Return to the world')));
    } else {
      kids.push(h('div', { class: 'row' }, h('button', { type: 'button', class: 'primary', onclick: () => this.renderStage(puzzle, res.next_stage) }, 'Continue to the next stage')));
    }
    this.shell(puzzle, ...kids);
  }
}
