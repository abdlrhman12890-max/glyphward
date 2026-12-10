// 2D lighting and atmosphere, canvas only. Three cheap pieces:
//  1. Darkness buffer: a tiny (1/4 size) canvas filled with the zone's ambient colour, with soft holes punched at every light
//     (torches, sigils, checkpoints, the player's lantern). Scaled up it is naturally soft, and it costs about 20 drawImage calls.
//  2. Soft contact shadows under every body (fade and shrink with height above the ground).
//  3. Slow fog bands on their own parallax speeds, tinted per zone.
// Everything tunable is in ZONE below.
import { view } from '../engine/view.js';
import { TILE, T } from '../engine/tilemap.js';
import { glow } from './palette.js';

const VIEW_H = 540, DS = 4;   // DS: darkness buffer is 1/DS of the screen
// ambient: RGB of the darkness; dark: how dark it gets away from lights (0..1); tint: colour of light spill; fog: RGB of the mist
export const ZONE = {
  caesar:         { ambient: '4,8,20',   dark: 0.34, tint: '#7fe0d0', warm: '#f2b45a', fog: '127,224,208', vig: '3,5,12' },
  multiplicative: { ambient: '20,6,3',   dark: 0.34, tint: '#ff9a3c', warm: '#ffb25a', fog: '255,120,60',  vig: '14,4,2' },
  affine:         { ambient: '9,5,26',   dark: 0.34, tint: '#9e7bff', warm: '#e6d0ff', fog: '158,123,255', vig: '7,4,18' },
  playfair:       { ambient: '2,15,13',  dark: 0.34, tint: '#4fd6a0', warm: '#c9ffe9', fog: '79,214,160',  vig: '2,10,9' },
  final:          { ambient: '9,3,12',   dark: 0.40, tint: '#ffe9a8', warm: '#ff4d7a', fog: '255,233,168', vig: '7,3,9' },
};
export const zoneOf = (theme) => ZONE[theme] || ZONE.caesar;

// [radius, intensity, spill colour key] per object type; lights sit a little above the object's feet
const OBJ_LIGHT = {
  checkpoint: [130, 0.85, 'warm'], puzzle: [115, 0.8, 'tint'], gate: [140, 0.8, 'warm'], hallgate: [140, 0.8, 'warm'],
  portal: [120, 0.8, 'tint'], vent: [100, 0.7, 'warm'], shard: [60, 0.6, 'tint'], exit: [130, 0.85, 'warm'],
  letter: [60, 0.55, 'warm'], mbot: [80, 0.6, 'tint'], button: [60, 0.5, 'tint'], handle: [60, 0.5, 'tint'],
};

export class Lighting {
  constructor(world) {
    this.world = world; this.z = zoneOf(world.level.theme);
    this.cut = this.makeCut(); this.shadow = this.makeShadow(); this.fogStrip = this.makeFog();
    this.buf = null; this.lights = [];
  }

  makeCut() {   // white radial falloff used to erase darkness
    const cv = this.world.createCanvas(64, 64), g = cv.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.45, 'rgba(255,255,255,0.62)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64); return cv;
  }
  makeShadow() {
    const cv = this.world.createCanvas(64, 32), g = cv.getContext('2d'), r = g.createRadialGradient(32, 16, 0, 32, 16, 32);
    r.addColorStop(0, 'rgba(0,0,0,0.55)'); r.addColorStop(0.6, 'rgba(0,0,0,0.25)'); r.addColorStop(1, 'rgba(0,0,0,0)');
    g.save(); g.scale(1, 0.5); g.fillStyle = r; g.fillRect(0, 0, 64, 64); g.restore(); return cv;
  }
  makeFog() {   // one wrap-around strip of soft mist blobs
    const W = 640, H = 140, cv = this.world.createCanvas(W, H), g = cv.getContext('2d');
    for (let i = 0; i < 9; i++) {
      const x = (i * 97 + 40) % W, y = 40 + ((i * 53) % 60), rx = 110 + (i * 37) % 80, ry = 28 + (i * 19) % 22;
      for (const ox of [-W, 0, W]) {
        const r = g.createRadialGradient(x + ox, y, 0, x + ox, y, rx);
        r.addColorStop(0, `rgba(${this.z.fog},0.55)`); r.addColorStop(1, `rgba(${this.z.fog},0)`);
        g.save(); g.translate(0, y); g.scale(1, ry / rx); g.translate(0, -y); g.fillStyle = r; g.fillRect(x + ox - rx, y - rx, rx * 2, rx * 2); g.restore();
      }
    }
    return cv;
  }

  // Slow mist bands. `front` false = behind the terrain (far, slow); true = low and close, in front of the action but very faint.
  drawFog(ctx, cam, time, front) {
    const W = 640, speed = front ? 0.9 : 0.35, a = front ? 0.07 : 0.16, y = front ? VIEW_H - 150 : VIEW_H - 250, h = front ? 120 : 140;
    const off = -(((cam.x * speed + time * (front ? 9 : 5)) % W) + W) % W;
    ctx.save(); ctx.globalAlpha = a;
    for (let x = off - W; x < view.w + W; x += W) ctx.drawImage(this.fogStrip, x, y - cam.y * 0.15, W, h);
    ctx.restore();
  }

  // Soft ellipse under a body; shrinks and fades as the body rises above the ground.
  groundBelow(map, cx, y) {
    const c = Math.floor(cx / TILE); let r = Math.max(0, Math.floor(y / TILE));
    for (let n = 0; n < 16 && r < map.rows; n++, r++) { const t = map.get(c, r); if (t === T.SOLID || t === T.ONEWAY || t === T.GATE) return r * TILE; }
    return null;
  }
  shadowFor(ctx, map, cx, footY, w) {
    const gy = this.groundBelow(map, cx, footY - 2); if (gy === null) return;
    const h = Math.max(0, gy - footY), k = Math.max(0, 1 - h / 170); if (k <= 0.02) return;
    const sw = w * (1.35 - 0.45 * (1 - k)) + 10;
    ctx.globalAlpha = 0.85 * k; ctx.drawImage(this.shadow, cx - sw / 2, gy - sw * 0.1, sw, sw * 0.32);
  }
  drawShadows(ctx, L) {
    const map = L.map; ctx.save();
    const p = L.player; if (!p.dead) this.shadowFor(ctx, map, p.cx, p.y + p.h, p.w + 14);
    for (const e of L.enemies) if (!e.dead) this.shadowFor(ctx, map, e.x + e.w / 2, e.y + e.h, e.w);
    const b = L.boss; if (b && b.alive && b.visible !== false && b.arena) { ctx.globalAlpha = 0.9; ctx.drawImage(this.shadow, b.x - 90, b.arena.floorY - 12, 180, 30); }
    ctx.restore();
  }

  // ---- lights
  collect(L, cam, time) {
    const out = this.lights; out.length = 0;
    const push = (x, y, r, i, c) => { if (x + r > cam.x && x - r < cam.x + view.w && y + r > cam.y && y - r < cam.y + VIEW_H) out.push({ x, y, r, i, c }); };
    for (const b of this.world.brazierLights()) push(b.x, b.y, b.r * (1 + 0.05 * Math.sin(time * 7 + b.x)), 0.95, this.z.tint);
    for (const o of L.objects) { const d = OBJ_LIGHT[o.type]; if (d && !o.hidden) push(o.x, o.y - 40, d[0], d[1], this.z[d[2]]); }
    for (const e of L.enemies) if (!e.dead && (e.type === 'ember' || e.type === 'bat')) push(e.x + e.w / 2, e.y + e.h / 2, 70, 0.6, '#ff8a2a');
    const bs = L.boss; if (bs && bs.alive && L.fight && L.fight.mode !== 'none') push(bs.x, bs.y, 230, 0.8, this.z.warm);
    const p = L.player; if (!p.dead) push(p.cx, p.cy - 6, 165, 0.9, this.z.warm);   // the hero always carries a little light, so he is readable in the dark
  }

  draw(ctx, L, cam, time) {
    const w = Math.ceil(view.w / DS), h = Math.ceil(VIEW_H / DS);
    if (!this.buf || this.buf.width !== w) this.buf = this.world.createCanvas(w, h);
    this.collect(L, cam, time);
    const g = this.buf.getContext('2d');
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.clearRect(0, 0, w, h);
    const boss = L.fight && L.fight.mode !== 'none' && L.fight.mode !== 'victory';
    g.fillStyle = `rgba(${this.z.ambient},${this.z.dark + (boss ? 0.06 : 0)})`; g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'destination-out';
    for (const l of this.lights) { g.globalAlpha = l.i; const r = l.r / DS; g.drawImage(this.cut, (l.x - cam.x) / DS - r, (l.y - cam.y) / DS - r, r * 2, r * 2); }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    ctx.drawImage(this.buf, 0, 0, view.w, VIEW_H);
    // coloured spill on top of the darkness (lights stay vivid instead of being dimmed with everything else)
    for (const l of this.lights) glow(ctx, l.x - cam.x, l.y - cam.y, l.r * 0.8, l.c, 0.10 * l.i);
  }
}
