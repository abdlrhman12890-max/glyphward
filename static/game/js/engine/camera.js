import { view } from './view.js';
export class Camera {
  get w() { return view.w; }
  constructor(w, h) { this.h = h; this.x = 0; this.y = 0; this.shakeT = 0; this.shakeA = 0; this.lockX = null; }
  shake(amount, dur = 0.3) { if (amount >= this.shakeA || this.shakeT <= 0) { this.shakeA = amount; this.shakeT = dur; } }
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
  offset() {
    const s = this.shakeT > 0 ? this.shakeA : 0;
    return { x: Math.round(this.x + (Math.random() - 0.5) * s), y: Math.round(this.y + (Math.random() - 0.5) * s) };
  }
}
