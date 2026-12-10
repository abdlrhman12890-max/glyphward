const BINDINGS = {
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  jump: ['Space', 'KeyW', 'ArrowUp'],
  attack: ['KeyJ'],
  interact: ['KeyE'],
  pause: ['Escape', 'KeyP'],
  mute: ['KeyM'],
  help: ['KeyQ'],
  map: ['KeyN', 'Tab'],
  unstick: ['KeyR'],
  reflect: ['KeyF'],
};
const CODE_TO_ACTION = {};
for (const [action, codes] of Object.entries(BINDINGS)) for (const c of codes) CODE_TO_ACTION[c] = action;
// Held-direction aiming for attacks: tracked as down-state only (no press edge).
// W/ArrowUp already mean jump; they also aim up. S/ArrowDown aim down.
const AIM = { KeyW: 'aimUp', ArrowUp: 'aimUp', KeyS: 'aimDown', ArrowDown: 'aimDown' };

export class Input {
  constructor() { this.down = new Set(); this.pressedSet = new Set(); this.preventDefaults = true; }

  attach(win, canvas) {
    win.addEventListener('keydown', (e) => {
      const a = CODE_TO_ACTION[e.code];
      if (!a) return;
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) {
        if (a === 'pause' && e.code === 'Escape') this.press(a);   // Esc still closes overlays while typing
        return;
      }
      if (this.preventDefaults) e.preventDefault();
      if (!e.repeat) this.press(a);
      this.down.add(a);
    });
    win.addEventListener('keydown', (e) => { const aim = AIM[e.code]; if (aim) this.down.add(aim); });
    win.addEventListener('keyup', (e) => { const a = CODE_TO_ACTION[e.code]; if (a) this.down.delete(a); const aim = AIM[e.code]; if (aim) this.down.delete(aim); });
    win.addEventListener('blur', () => this.down.clear());
    canvas.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && e.button === 0) { this.press('attack'); canvas.focus(); } });   // mouse only: a finger tap must never swing the blade
  }

  // Touch / on-screen buttons share the same action set as the keyboard (both work together).
  touch(a, on) { if (on) { if (!this.down.has(a)) this.press(a); this.down.add(a); } else this.down.delete(a); }
  press(a) { this.pressedSet.add(a); }
  isDown(a) { return this.down.has(a); }
  // Consume a press edge once, even if several fixed steps run in one frame.
  consume(a) { return this.pressedSet.delete(a); }
  axis() { return (this.isDown('right') ? 1 : 0) - (this.isDown('left') ? 1 : 0); }
  clearAll() { this.pressedSet.clear(); }
  // test helpers
  hold(a) { this.down.add(a); }
  release(a) { this.down.delete(a); }
}
