import { TILE, T } from './tilemap.js';

// Axis-separated AABB vs tile movement. Entities are {x,y,w,h,vx,vy} with x,y = top-left.
export function moveEntity(e, map, dt) {
  e.hitWall = 0;
  e.x += e.vx * dt;
  const r0 = Math.floor(e.y / TILE), r1 = Math.floor((e.y + e.h - 0.01) / TILE);
  if (e.vx > 0) {
    const c = Math.floor((e.x + e.w) / TILE);
    for (let r = r0; r <= r1; r++) if (map.isSolidTile(map.get(c, r))) { e.x = c * TILE - e.w; e.vx = 0; e.hitWall = 1; break; }
  } else if (e.vx < 0) {
    const c = Math.floor(e.x / TILE);
    for (let r = r0; r <= r1; r++) if (map.isSolidTile(map.get(c, r))) { e.x = (c + 1) * TILE; e.vx = 0; e.hitWall = -1; break; }
  }
  const prevBottom = e.y + e.h;
  e.y += e.vy * dt;
  e.onGround = false;
  const c0 = Math.floor(e.x / TILE), c1 = Math.floor((e.x + e.w - 0.01) / TILE);
  if (e.vy >= 0) {
    const r = Math.floor((e.y + e.h) / TILE);
    for (let c = c0; c <= c1; c++) {
      const t = map.get(c, r);
      const oneWay = t === T.ONEWAY && prevBottom <= r * TILE + 0.5 && !(e.dropT > 0);
      if (map.isSolidTile(t) || oneWay) { e.y = r * TILE - e.h; e.vy = 0; e.onGround = true; break; }
    }
  } else {
    const r = Math.floor(e.y / TILE);
    for (let c = c0; c <= c1; c++) if (map.isSolidTile(map.get(c, r))) { e.y = (r + 1) * TILE; e.vy = 0; break; }
  }
}

export function overlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}
export function approach(v, target, delta) {
  return v < target ? Math.min(v + delta, target) : Math.max(v - delta, target);
}
