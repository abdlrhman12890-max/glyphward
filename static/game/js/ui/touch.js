// On-screen controls for phones and tablets. Detects touch (coarse pointer or first touch event) and
// shows the pad; keyboard and mouse keep working, so hybrid devices can use both.
// Buttons map onto the same actions as the keys: left, right, jump, attack, interact, help, map, pause, unstick.
// Edge-hugging layout in vh (viewport height), so the pad scales with the phone and sits in the thumb zones.
// pos: [side, offsetVh, bottomVh]. Left thumb: a 4-way cluster (left/right move, up/down aim + drop). Right thumb: jump, strike, interact.
const LAYOUT = [
  { a: 'left', label: '\u25C0', pos: ['l', 1, 14], s: 14 },
  { a: 'right', label: '\u25B6', pos: ['l', 29, 14], s: 14 },
  { a: 'aimUp', label: '\u25B2', pos: ['l', 15, 27], s: 13, sub: 'aim up' },
  { a: 'aimDown', label: '\u25BC', pos: ['l', 15, 1], s: 13, sub: 'aim down' },
  { a: 'jump', label: '\u2B06', pos: ['r', 1, 17], s: 18, sub: 'jump' },
  { a: 'attack', label: '\u2694', pos: ['r', 20, 3], s: 18, sub: 'strike' },
  { a: 'interact', label: 'Use', pos: ['r', 2, 38], s: 14, cls: 'use' },
  { a: 'reflect', label: '\u27F2', pos: ['r', 36, 17], s: 14, sub: 'reflect' },
  { a: 'help', label: '?', pos: ['r', 18, 38], s: 10, sub: 'clue' },
  // utility cluster: stacked up the left edge above the arrow pad, clear of the centre of the screen where the
  // knight and the enemies stand (they used to sit dead centre at the bottom and cover him)
  { a: 'unstick', label: '\u21BA', pos: ['l', 1, 46], s: 8, cls: 'sq', sub: 'unstick' },
  { a: 'map', label: '\u25A6', pos: ['l', 1, 37], s: 8, cls: 'sq', sub: 'map' },
  { a: 'pause', label: '\u2161', pos: ['l', 1, 28], s: 8, cls: 'sq', sub: 'pause' },
];

export function isTouchDevice(win = window) {
  const nav = win.navigator || {};
  return !!((win.matchMedia && win.matchMedia('(pointer: coarse)').matches) || nav.maxTouchPoints > 0 || 'ontouchstart' in win);
}

export class TouchControls {
  constructor({ doc = document, win = window, input, game, audioUnlock }) {
    Object.assign(this, { doc, win, input, game, audioUnlock });
    this.root = doc.getElementById('touch'); this.rotate = doc.getElementById('rotate');
    this.enabled = false; this.btns = new Map();
  }

  init() {
    if (isTouchDevice(this.win)) this.enable();
    else this.win.addEventListener('touchstart', () => this.enable(), { once: true, passive: true });
    return this;
  }

  enable() {
    if (this.enabled) return; this.enabled = true;
    const { doc, root, input } = this;
    doc.body.classList.add('touch');
    for (const b of LAYOUT) {
      const el = doc.createElement('button');
      const [side, off, bot] = b.pos;
      el.type = 'button'; el.className = 'tb ' + (b.cls || ''); el.dataset.action = b.a; el.setAttribute('aria-label', b.a);
      el.style.width = el.style.height = b.s + 'vh'; el.style.setProperty('--s', b.s + 'vh'); el.style.bottom = `calc(${bot}vh + env(safe-area-inset-bottom, 0px))`;
      if (side === 'l') el.style.left = `calc(${off}vh + env(safe-area-inset-left, 0px))`;
      else if (side === 'r') el.style.right = `calc(${off}vh + env(safe-area-inset-right, 0px))`;
      else el.style.left = `calc(50% + ${off}vh - ${b.s / 2}vh)`;
      el.textContent = b.label; if (b.sub) { const s = doc.createElement('small'); s.textContent = b.sub; el.append(s); }
      const down = (e) => { e.preventDefault(); this.audioUnlock(); this.fullscreen(); try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ } input.touch(b.a, true); el.classList.add('on'); };
      const up = (e) => { e.preventDefault(); input.touch(b.a, false); el.classList.remove('on'); };
      el.addEventListener('pointerdown', down); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up);
      el.addEventListener('contextmenu', (e) => e.preventDefault());
      root.append(el); this.btns.set(b.a, el);
    }
    // Tap the scene to advance dialogue (and nothing else, so a stray tap never swings the blade).
    const canvas = doc.getElementById('game');
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      this.audioUnlock(); this.fullscreen();
      const g = this.game; if (g.level && g.level.dialogue) { e.preventDefault(); input.press('interact'); }
    });
    this.rotate.hidden = false;
    this.timer = this.win.setInterval(() => this.sync(), 150); this.sync();
    this.win.addEventListener('contextmenu', (e) => e.preventDefault());
    this.win.addEventListener('gesturestart', (e) => e.preventDefault());
    this.win.addEventListener('dblclick', (e) => e.preventDefault());
  }

  // Pad only while actually playing; menus, puzzles and dialogs have their own tappable buttons.
  sync() {
    const g = this.game, show = g.mode === 'play' && !!g.level;
    if (show) {                                    // the interact button says what it will do right now
      const u = this.btns.get('interact'), pr = g.level.prompt, verb = pr && pr.text ? pr.text.replace(/^E\s+\u2014\s+/, '').split(' ')[0] : '';
      if (u) { u.firstChild.nodeValue = verb || 'Use'; u.style.opacity = verb ? 1 : 0.72; u.classList.toggle('hot', !!verb); }
      const q = this.btns.get('help'); if (q) q.style.display = g.level.strike ? '' : 'none';
    }
    { const rf = this.btns.get('reflect'); if (rf) { const L = g.level, on = !!(show && L && L.missions && L.missions.hasReflect() && L.fight && L.fight.mode === 'fight' && !L.missions.reflectUsed); rf.style.display = on ? '' : 'none'; } }
    this.root.hidden = !show;
    if (!show) for (const [a, el] of this.btns) { this.input.touch(a, false); el.classList.remove('on'); }
    else {
      const map = !!g.level.mapOpen, dlg = !!g.level.dialogue;
      for (const [a, el] of this.btns) el.style.visibility = (dlg && !['interact', 'pause'].includes(a)) || (map && !['map', 'pause'].includes(a)) ? 'hidden' : 'visible';
    }
  }

  fullscreen() {
    if (this._fs) return; this._fs = true;
    const d = this.doc.documentElement;
    try {
      const p = d.requestFullscreen ? d.requestFullscreen({ navigationUI: 'hide' }) : null;
      if (p && p.then) p.then(() => { try { const o = this.win.screen.orientation; if (o && o.lock) o.lock('landscape').catch(() => {}); } catch (e) { /* ignore */ } }).catch(() => {});
    } catch (e) { /* iOS Safari has no element fullscreen: the page still fills the screen */ }
  }
}
