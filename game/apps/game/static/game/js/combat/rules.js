// Pure combat rules (no DOM, no canvas) so they can be unit-tested in Node.
import { overlap } from '../engine/physics.js';

export function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
export function clampHealth(hp, max) { return clamp(hp, 0, max); }

// Sword hitbox in world space. `range` is how far the blade reaches from the player's body edge.
export function swordHitbox(player, range, height, dir = 'h') {
  if (dir === 'up') return { x: player.x + player.w / 2 - 21, y: player.y - range, w: 42, h: range + 4 };
  if (dir === 'down') return { x: player.x + player.w / 2 - 21, y: player.y + player.h - 4, w: 42, h: range + 4 };
  const y = player.y + player.h * 0.5 - height / 2 + 2;
  return player.facing >= 0
    ? { x: player.x + player.w - 4, y, w: range + 4, h: height }
    : { x: player.x - range, y, w: range + 4, h: height };
}

export function swordDamage(base, bonus = 0) { return Math.max(0, base + bonus); }
export { overlap };

// Halving Strike rule: half of CURRENT health, rounded half up, never below 0 (mirrors services.halve_current_hp).
export const halveCurrentHp = (hp) => Math.max(0, Math.floor((Math.floor(hp) + 1) / 2));
