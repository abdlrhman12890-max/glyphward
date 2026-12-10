// Presentation-only "game feel" state shared by the engine: hit-stop and easing curves.
// Nothing here changes game rules; it only briefly pauses the simulation clock after an impact.
export const ease = {
  outQuad: (t) => 1 - (1 - t) * (1 - t),
  outCubic: (t) => 1 - Math.pow(1 - t, 3),
  inOutQuad: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  outBack: (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
};
export const clamp01 = (v) => Math.max(0, Math.min(1, v));

export const fx = {
  hitStopT: 0,
  // Freeze the simulation for `d` seconds (capped). Longer requests never shorten a running freeze.
  hitStop(d) { this.hitStopT = Math.max(this.hitStopT, Math.min(0.18, d)); },
  // Called once per fixed step with the real step length. Returns true while time is frozen.
  frozen(dt) { if (this.hitStopT > 0) { this.hitStopT -= dt; return true; } return false; },
  reset() { this.hitStopT = 0; },
};
