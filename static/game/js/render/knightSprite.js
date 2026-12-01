import { drawDirBlade } from './knight.js';

// Draws the knight from the user's green-screen animations (sprite sheets built by tools/build_sprites.py).
// The animation is chosen from the player's REAL gameplay state every frame, so look and behaviour can't diverge:
//   dead > hit reaction > sword swing > airborne (by vertical speed) > landing > run > idle
const FPS = 24;
const lerp = (a, b, t) => a + (b - a) * Math.max(0, Math.min(1, t));

export class KnightSprites {
  // io = { loadJson(url) -> Promise<object>, loadImage(url) -> Promise<image> }
  constructor({ base, io, drawHeight = 58 }) {
    this.base = base; this.io = io; this.drawHeight = drawHeight;
    this.ready = false; this.failed = false; this.clips = {}; this.manifest = null;
    this.promise = null;
  }

  load() {
    if (this.promise) return this.promise;
    this.promise = (async () => {
      try {
        this.manifest = await this.io.loadJson(this.base + 'knight.json');
        await Promise.all(Object.entries(this.manifest.clips).map(async ([name, c]) => {
          this.clips[name] = { ...c, img: await this.io.loadImage(this.base + c.file) };
        }));
        for (const need of ['idle', 'walk', 'jump', 'slash', 'hit', 'death']) if (!this.clips[need]) throw new Error('missing clip ' + need);
        this.k = this.drawHeight / this.manifest.standingHeight;
        this.ready = true;
      } catch (e) { this.failed = true; this.error = e; if (typeof console !== 'undefined') console.error('Knight sprites failed to load:', e); }
      return this.ready;
    })();
    return this.promise;
  }

  // Which clip + frame index for this player right now. Pure function: unit-tested.
  pose(p, sword) {
    const r = this._pose0(p, sword), C = this.clips;
    if (typeof p.animT === 'number') {
      if (p.animT !== this._lt) {
        this._lt = p.animT; this._pc = this._cc; this._cc = r.clip;
        if (r.clip === 'run' && this._pc !== 'run') { this._rt0 = (this._pc === 'idle' && C.runstart) ? p.animT : null; this._rb = 0; }   // one-shot run start only when he starts from standing
      }
      if (r.clip === 'run' && this._rt0 != null && C.runstart) {
        const s = C.runstart, i = Math.floor((p.animT - this._rt0) * (s.fps || FPS));
        if (i >= 0 && i < s.frames) return { clip: 'runstart', frame: i };
        this._rt0 = null; this._rb = p.walkPhase;                                                              // loop starts at its first frame after the start clip
      }
      if (r.clip === 'run' && this._rb) r.frame = Math.floor((p.walkPhase - this._rb) * C.run.phaseScale) % C.run.frames;
      if (r.clip === 'idle' && C.idle.frames > 1) r.frame = Math.floor(p.animT * (C.idle.fps || FPS)) % C.idle.frames;
    }
    return r;
  }

  _pose0(p, sword) {
    const C = this.clips;
    if (p.dead) {
      const c = C.death, f = Math.min(c.frames - 1, Math.floor(p.deadT * (c.fps ?? FPS)));
      return { clip: 'death', frame: f, alpha: 1 - Math.max(0, (p.deadT - 0.9) / 0.7) };
    }
    if (p.swing) {
      const c = C.slash, m = c.marks, t = p.swing.t, w = sword.windup, a = sword.active, r = sword.recovery;
      let f;
      if (t < w) f = lerp(m.windup[0], m.windup[1], t / w);
      else if (t < w + a) f = lerp(m.active[0], m.active[1], (t - w) / a);
      else f = lerp(m.recovery[0], m.recovery[1], (t - w - a) / r);
      return { clip: 'slash', frame: Math.min(c.frames - 1, Math.round(f)) };
    }
    if (p.hitAnimT > 0) {
      const c = C.hit; return { clip: 'hit', frame: Math.min(c.frames - 1, Math.floor((1 - p.hitAnimT / 0.46) * c.frames)) };
    }
    if (!(p.animGround ?? p.onGround)) {
      const c = C.jump, m = c.marks, lo = m.rise[0], hi = m.fall[1];
      // pose follows vertical speed: -700 (take-off) -> 0 (apex) -> +900 (fast fall)
      const u = (p.vy + 700) / 1600, f = lerp(lo, hi, u);
      return { clip: 'jump', frame: Math.min(c.frames - 1, Math.round(f)) };
    }
    if (p.landT > 0) {
      const c = C.jump, m = c.marks; return { clip: 'jump', frame: Math.round(lerp(m.land[0], m.land[1], 1 - p.landT / 0.14)) };
    }
    if (Math.abs(p.vx) > 30) { const rn = C.run && Math.abs(p.vx) > 90, c = rn ? C.run : C.walk; if (rn) return { clip: 'run', frame: Math.floor(p.walkPhase * c.phaseScale) % c.frames }; return { clip: 'walk', frame: Math.floor(p.walkPhase * (c.phaseScale ?? 1)) % c.frames }; }
    // One stable idle pose (the old 4-frame hard-cut cycle read as flicker); breathing is a slow smooth scale in draw().
    return { clip: 'idle', frame: 0 };
  }

  draw(ctx, p, sword) {
    const pose = this.pose(p, sword), c = this.clips[pose.clip];
    const col = pose.frame % c.cols, row = Math.floor(pose.frame / c.cols);
    ctx.save();
    let alpha = pose.alpha ?? 1;
    if (!p.dead && p.invuln > 0 && p.spawnT <= 0 && Math.floor(p.animT * 22) % 2 === 0) alpha *= 0.5;   // i-frame blink
    if (p.spawnT > 0) alpha *= 1 - p.spawnT / 0.8;                                                        // respawn fade-in
    ctx.globalAlpha *= alpha;
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    // soft pale rim around the silhouette: the dark armour would otherwise vanish into the dark halls
    ctx.shadowColor = 'rgba(195, 220, 255, 0.8)'; ctx.shadowBlur = 11;
    ctx.translate(p.cx, p.y + p.h);
    if (p.facing < 0) ctx.scale(-1, 1);
    ctx.scale(this.k, this.k);
    if (pose.clip === 'idle' && this.clips.idle.frames <= 1) { const b = Math.sin(p.animT * 1.9); ctx.scale(1 - b * 0.004, 1 + b * 0.009); }   // slow breathing, feet stay planted
    ctx.translate(-c.pivot[0], -c.pivot[1]);
    ctx.drawImage(c.img, col * c.fw, row * c.fh, c.fw, c.fh, 0, 0, c.fw, c.fh);
    ctx.restore();
    drawDirBlade(ctx, p, sword);
    return pose;
  }
}
