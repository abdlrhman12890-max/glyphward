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
    $('btn-resume').addEventListener('click', handlers.onResume);
    $('btn-quit').addEventListener('click', handlers.onQuit);
  }
  setMuted(m) { $('btn-mute').textContent = m ? 'Unmute' : 'Mute'; }
  hideAll() { for (const id of ['title', 'pause', 'controls', 'dialog', 'ending']) $(id).hidden = true; }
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
