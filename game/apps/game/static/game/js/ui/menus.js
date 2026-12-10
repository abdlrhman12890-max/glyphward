import { PuzzleOverlay } from './puzzle.js';

const $ = (id) => document.getElementById(id);

// DOM menus. The Game talks to this through a small interface (showTitle, showPause, ...).
export class Ui {
  constructor(config, audio) {
    this.config = config; this.audio = audio; this.puzzle = new PuzzleOverlay($('puzzle'));
    this.dialogCb = null; this.controlsReturn = 'title';
    $('controls-table').replaceChildren(...config.controls.map((c) => { const tr = document.createElement('tr'); tr.innerHTML = '<td class="k"></td><td></td>'; tr.children[0].textContent = c.keys; tr.children[1].textContent = c.action; return tr; }));
    $('vol').addEventListener('input', (e) => audio.setVolume(e.target.value / 100));
    $('btn-mute').addEventListener('click', () => this.setMuted(audio.toggleMute()));
    $('btn-controls').addEventListener('click', () => { this.controlsReturn = 'title'; $('title').hidden = true; $('controls').hidden = false; });
    $('btn-pause-controls').addEventListener('click', () => { this.controlsReturn = 'pause'; $('pause').hidden = true; $('controls').hidden = false; });
    $('btn-controls-close').addEventListener('click', () => { $('controls').hidden = true; $(this.controlsReturn).hidden = false; });
    $('dialog-close').addEventListener('click', () => this.closeDialog());
  }
  bind(handlers) {
    $('btn-new').addEventListener('click', handlers.onNew);
    $('btn-continue').addEventListener('click', handlers.onContinue);
    if ($('btn-agent1')) $('btn-agent1').addEventListener('click', handlers.onAgent1);   // agent.js: you play, smart boss
    if ($('btn-agent2')) $('btn-agent2').addEventListener('click', handlers.onAgent2);   // agent.js: bot plays, you are the boss
    $('btn-resume').addEventListener('click', handlers.onResume);
    $('btn-quit').addEventListener('click', handlers.onQuit);
  }
  setMuted(m) { $('btn-mute').textContent = m ? 'Unmute' : 'Mute'; }
  // Shown while sprites/art download, so a slow connection never looks like a frozen button (also blocks double taps).
  setBusy(on) {
    this._busy = Math.max(0, (this._busy || 0) + (on ? 1 : -1));
    const b = this._busy > 0, e = $('toast-error');
    for (const id of ['btn-new', 'btn-continue', 'btn-agent1', 'btn-agent2']) { const el = $(id); if (el) el.disabled = b; }
    if (b) {
      e.textContent = 'Loading\u2026'; e.hidden = false; this._busyMsg = true;
      e.style.background = 'rgba(8,10,16,.72)'; e.style.borderColor = 'rgba(255,255,255,.22)';   // neutral, not the red error look
      clearTimeout(this._busyT); this._busyT = setTimeout(() => this.clearBusy(), 8000);
    } else if (this._busyMsg) this.clearBusy();   // hide by our own flag, not by matching text: the DOM may be translated
  }
  clearBusy() {   // also called whenever the screens are hidden, so a play area is never left with a stale Loading label
    clearTimeout(this._busyT); this._busy = 0;
    if (this._busyMsg) { this._busyMsg = false; const e = $('toast-error'); e.hidden = true; e.style.background = ''; e.style.borderColor = ''; }
  }
  hideAll() { this.clearBusy(); for (const id of ['title', 'pause', 'controls', 'dialog', 'ending']) $(id).hidden = true; }
  showTitle(hasSave = true) { this.hideAll(); $('title').hidden = false; $('btn-continue').hidden = !hasSave; }
  showError(msg) { const e = $('toast-error'); e.textContent = msg; e.hidden = false; setTimeout(() => { e.hidden = true; }, 5000); }

  progressSummary(p) {
    const box = document.createElement('div'), f = p.final;
    const line = (k, v) => { const r = document.createElement('div'); r.className = 'prow'; r.innerHTML = '<span></span><b></b>'; r.children[0].textContent = k; r.children[1].textContent = v; box.append(r); };
    for (const [rid, def] of Object.entries(this.config.regions)) {
      const r = p.regions[rid];
      line(`${def.short}: seals ${r.mandatory_solved}/${r.mandatory_total}`, !r.unlocked ? 'locked' : r.boss_defeated ? 'guardian defeated' : r.gate_open ? 'gate open' : 'in progress');
    }
    line('Final trial', f.defeated ? 'victory' : f.failed ? 'failed' : f.unlocked ? `open \u2014 ${f.attempts_remaining}/${f.attempts_earned} attempts left` : 'sealed');
    line('Completion (bosses)', `${p.completion_percent}%`);
    p.lore.forEach((t) => { const q = document.createElement('p'); q.className = 'lore'; q.textContent = t; box.append(q); });
    return box;
  }
  showPause(p) { $('pause-progress').replaceChildren(this.progressSummary(p)); $('pause').hidden = false; }
  hidePause() { $('pause').hidden = true; $('controls').hidden = true; }

  showDialog(title, text, cb) { this.dialogCb = cb; $('dialog-title').textContent = title; $('dialog-text').textContent = text; $('dialog-text').dir = 'auto'; $('dialog-title').dir = 'auto'; $('dialog').hidden = false; }
  hideDialog() { $('dialog').hidden = true; }
  closeDialog() { const cb = this.dialogCb; this.dialogCb = null; if (cb) cb(); }

  openPuzzle(id, api, hooks) { return this.puzzle.open(id, api, hooks); }
  closePuzzle() { this.puzzle.close(); }
  showPuzzleResult(puzzle, res, api, hooks) { this.puzzle.showResult(puzzle, res, api, hooks); }

  // opts: { kind, title, text, nextLabel|null, onNext, onBack|null, onTitle }
  showEnding(p, opts) {
    $('ending-title').textContent = opts.title;
    const body = $('ending-body'); body.replaceChildren(this.progressSummary(p));
    const note = document.createElement('p'); note.className = 'rule'; note.textContent = opts.text; body.prepend(note);
    const hide = () => { $('ending').hidden = true; };
    const next = $('btn-ending-next'), back = $('btn-ending-back');
    next.hidden = !opts.nextLabel; next.textContent = opts.nextLabel || ''; next.onclick = () => { hide(); opts.onNext(); };
    back.hidden = !opts.onBack; back.onclick = () => { hide(); opts.onBack(); };
    $('btn-ending-title').onclick = () => { hide(); opts.onTitle(); };
    $('ending').className = 'screen ending-' + (opts.kind || 'region');
    $('ending').hidden = false;
  }
}

