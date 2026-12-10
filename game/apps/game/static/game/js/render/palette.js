// Region One palette: indigo ink, bronze, verdigris, bone. Magenta is reserved for DANGER.
export const C = {
  ink: '#070b18', deep: '#0e1628', stone: '#1a2136', stone2: '#222c46', edge: '#0a0f1d',
  bronze: '#c8933f', bronzeDark: '#7a5a2a', amber: '#f2b45a', teal: '#7fe0d0', tealDark: '#2f8f86',
  bone: '#e8dcc0', steel: '#d7deea', steelDark: '#8a97ad', ember: '#e0603a', danger: '#ff4d7a', violet: '#9e7bff',
};
export const FONT = 'Georgia, "Palatino Linotype", "Book Antiqua", serif';

// Glows are drawn from small pre-rendered radial sprites (one per colour) instead of building a gradient every call:
// the same picture, but a plain drawImage, which is much cheaper on a phone (there are ~40 glow calls per frame).
const glowCache = new Map();
function glowSprite(color) {
  if (glowCache.has(color)) return glowCache.get(color);
  let cv = null;
  if (typeof document !== 'undefined' && glowCache.size < 64) {
    const R = 64; cv = document.createElement('canvas'); cv.width = cv.height = R * 2;
    const g = cv.getContext('2d'), gr = g.createRadialGradient(R, R, 0, R, R, R);
    gr.addColorStop(0, color); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, R * 2, R * 2);
  }
  glowCache.set(color, cv); return cv;
}
export function glow(ctx, x, y, r, color, alpha = 0.6) {
  const sp = glowSprite(color);
  if (sp) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = alpha; ctx.drawImage(sp, x - r, y - r, r * 2, r * 2); ctx.restore(); return; }
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = alpha; ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2); ctx.restore();
}
export function hash(a, b) { let h = (a * 374761393 + b * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
