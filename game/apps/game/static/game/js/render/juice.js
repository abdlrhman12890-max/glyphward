// Squash and stretch for the hero, applied as a transform around his feet (his sprite sheets and rim glow are not touched).
// All motion is smoothed so a pose never snaps, and every amount is small so he stays readable.
import { ease, clamp01 } from '../engine/fx.js';

export class HeroJuice {
  constructor() { this.sx = 1; this.sy = 1; this.lastLand = 0; this.lastPhase = 0; }

  // Where the pose wants to be this frame (pure function of the player's real state).
  target(p, sword) {
    let sx = 1, sy = 1;
    if (p.dead || p.spawnT > 0) return [1, 1];
    if (p.swing && sword) {
      const t = p.swing.t, w = sword.windup, a = sword.active;
      if (t < w) { const k = ease.outQuad(clamp01(t / w)); sy = 1 - 0.035 * k; sx = 1 + 0.025 * k; }          // anticipation: a small crouch before the cut
      else if (t < w + a) { const k = ease.outCubic(clamp01((t - w) / a)); sx = 1.035 * (0.6 + 0.4 * k); sy = 0.985; }   // the cut: lean into it
    } else if (p.landT > 0) {
      const k = ease.outQuad(clamp01(p.landT / 0.14)); sy = 1 - 0.10 * k; sx = 1 + 0.07 * k;                  // landing squash, recovers as landT runs out
    } else if (!(p.animGround ?? p.onGround)) {
      if (p.vy < 0) { const k = clamp01(-p.vy / 700); sy = 1 + 0.07 * k; sx = 1 - 0.04 * k; }                // rising: stretch
      else { const k = clamp01(p.vy / 900); sy = 1 + 0.045 * k; sx = 1 - 0.025 * k; }                        // falling fast: slight stretch
    }
    return [sx, sy];
  }

  // Ease toward the target (about 70 ms) so changes of pose flow into each other.
  update(p, sword, dt) {
    const [tx, ty] = this.target(p, sword), k = 1 - Math.exp(-dt * 22);
    this.sx += (tx - this.sx) * k; this.sy += (ty - this.sy) * k;
  }

  apply(ctx, p) {
    const fy = p.y + p.h;
    ctx.translate(p.cx, fy); ctx.scale(this.sx, this.sy); ctx.translate(-p.cx, -fy);
  }

  // Dust puffs on landing and at footfalls: pure decoration, edge-detected so it fires once per event.
  dust(L, p) {
    const pt = L.particles; if (!pt || pt.list.length > 420) return;
    if (p.landT > this.lastLand + 0.05) pt.burst(p.cx, p.y + p.h - 2, 7, { color: '#b9a68a', speed: 70, life: 0.4, gravity: 90, size: 2, lift: -30 });
    this.lastLand = p.landT;
    if (p.onGround && !p.dead && Math.abs(p.vx) > 90) {
      const ph = Math.floor((p.walkPhase || 0) / Math.PI);
      if (ph !== this.lastPhase) { this.lastPhase = ph; pt.burst(p.cx - Math.sign(p.vx) * 8, p.y + p.h - 2, 2, { color: '#8f8470', speed: 28, life: 0.3, gravity: 40, size: 1.6, lift: -14 }); }
    }
  }
}
