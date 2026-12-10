const MAX = 700;
const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export class Particles {
  constructor() { this.list = []; }
  add(p) {
    if (this.list.length >= MAX) return;
    const life = p.life ?? 0.6;
    this.list.push({ size: 3, gravity: 0, vx: 0, vy: 0, drag: 0, color: '#f2b45a', kind: 'dot', ...p, life, max: life });
  }
  burst(x, y, n, o = {}) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = (o.speed ?? 160) * (0.35 + Math.random() * 0.65);
      this.add({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s + (o.lift ?? 0), life: (o.life ?? 0.6) * (0.6 + Math.random() * 0.6),
        size: o.size ?? 3, color: o.color ?? '#f2b45a', gravity: o.gravity ?? 300, drag: o.drag ?? 1.5, kind: o.kind ?? 'dot',
        ch: o.kind === 'glyph' ? GLYPHS[(Math.random() * 26) | 0] : undefined });
    }
  }
  ring(x, y, color = '#7fe0d0', r = 60, life = 0.5) { this.add({ x, y, kind: 'ring', color, life, size: r }); }
  update(dt) {
    for (const p of this.list) {
      p.life -= dt;
      p.vy += p.gravity * dt;
      const d = Math.max(0, 1 - p.drag * dt);
      p.vx *= d; p.vy *= d;
      p.x += p.vx * dt; p.y += p.vy * dt;
    }
    this.list = this.list.filter((p) => p.life > 0);
  }
  draw(ctx) {
    ctx.save(); let lastSize = -1;
    for (const p of this.list) {
      const k = Math.max(0, p.life / p.max);
      ctx.globalAlpha = k;
      if (p.kind === 'ring') {
        ctx.strokeStyle = p.color; ctx.lineWidth = 2 + 2 * k;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1 - k) + 4, 0, Math.PI * 2); ctx.stroke();
      } else if (p.kind === 'glyph') {
        ctx.fillStyle = p.color; if (p.size !== lastSize) { lastSize = p.size; ctx.font = `bold ${8 + p.size * 2}px Georgia, serif`; } ctx.textAlign = 'center';
        ctx.fillText(p.ch, p.x, p.y);
      } else {
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
    }
    ctx.restore();
  }
}
