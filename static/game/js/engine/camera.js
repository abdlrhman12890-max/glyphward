import { view } from './view.js';
import { ease } from './fx.js';
export class Camera {
  get w() { return view.w; }
  constructor(w, h) { this.h = h; this.x = 0; this.y = 0; this.shakeT = 0; this.shakeDur = 0.3; this.shakeA = 0; this.lockX = null; }
  // Current shake strength in game px: eases out to zero over the shake's duration (no hard cut at the end).
  get shakeNow() { return this.shakeT > 0 ? this.shakeA * ease.outQuad(this.shakeT / this.shakeDur) : 0; }
  shake(amount, dur = 0.3) { if (amount >= this.shakeNow) { this.shakeA = amount; this.shakeDur = Math.max(0.05, dur); this.shakeT = dur; } }
  snapTo(tx, ty, bounds) { this.x = tx - this.w / 2; this.y = ty - this.h / 2; this.clamp(bounds); }
  follow(tx, ty, dt, bounds) {
    const k = Math.min(1, dt * 6);
    const targetX = this.lockX !== null ? this.lockX : tx - this.w / 2;
    this.x += (targetX - this.x) * (this.lockX !== null ? Math.min(1, dt * 3) : k);
    this.y += (ty - this.h / 2 - 40 - this.y) * k;
    this.clamp(bounds);
    this.shakeT = Math.max(0, this.shakeT - dt);
  }
  clamp(b) {
    this.x = Math.max(0, Math.min(b.w - this.w, this.x));
    this.y = Math.max(0, Math.min(b.h - this.h, this.y));
  }
  // Smooth two-frequency wobble instead of white noise (readable, not jittery), snapped to whole device pixels so the art never shimmers.
  offset() {
    const a = Math.min(10, this.shakeNow), s = view.s || 1, t = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
    const nx = a ? (Math.sin(t * 61) + Math.sin(t * 37 + 1.3)) * 0.5 * a : 0, ny = a ? (Math.sin(t * 53 + 0.7) + Math.sin(t * 29 + 2.1)) * 0.5 * a * 0.8 : 0;
    return { x: Math.round((this.x + nx) * s) / s, y: Math.round((this.y + ny) * s) / s };
  }
}
