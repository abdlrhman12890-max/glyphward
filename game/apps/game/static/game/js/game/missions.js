// Zone 1 side missions (text in Egyptian Arabic). No ciphers inside missions: cipher solving stays with the guards/boss only.
// Progress lives in localStorage (per browser). Rewards: m1 +1 heart, m3 tablet, m4 the lesson on the Reflect Gate (earned in the cellar).
import { T } from '../i18n.js';
import { Robot } from '../entities/enemies.js';
import { T as TILEKIND, TILE } from '../engine/tilemap.js';
export const KEY = 'glyphward_missions_v1';
export const MISSIONS = {
  m1: { title: 'The City Beneath the Dust', goal: 'Take the 3 city relics and clear the sealed cellar below the west cistern', need: 4 },
  m2: { title: 'Letters of the Pilgrims', goal: 'Read the three pilgrim letters', need: 3 },
  m3: { title: 'The Forgotten Passage', goal: 'Cross the twin rings of the portal gauntlet', need: 1 },
  m4: { title: 'The Grateful Robot', goal: 'Bring the broken robot its valve key', need: 1 },
};
export const LETTERS = {
  m2_a: { name: 'Pilgrim Letter (1): The Descent', text: 'My name is Nawal. We came to this tower to stop Aldebaran\'s wheel, the one that never rests. The gate answers only to the Caesar shift: every letter moves the same distance. We solved it and went in. Under the dust I could hear a whole city still turning.' },
  m2_b: { name: 'Pilgrim Letter (2): The Cellar', text: 'My friends went down into the cellar to find the city\'s relics. The guard robots woke, six of them at once. No one came back up. I hid the tablet of the twin rings past the far ring of the gate. If you can reach it, you can turn his fire back on him.' },
  m2_c: { name: 'Pilgrim Letter (3): The Last Hideout', text: 'I am alone now, and I finally understand: Aldebaran is not a monster. The seal chains him to the wheel, and he is as much a prisoner as we were. Take my blade. Solve the last gate, break the seal, and let the wheel stop. If you are reading this, you are the end of our story. Finish it.' },
};
const emptyState = () => ({ m1: { got: [false, false, false], wave: 0 }, m2: { read: [false, false, false] }, m3: { open: false }, m4: { key: false, fixed: false } });
function load() { try { return Object.assign(emptyState(), JSON.parse(globalThis.localStorage.getItem(KEY) || '{}')); } catch (e) { return emptyState(); } }
export const REDIRECT_DAMAGE = 3;

export class Missions {
  constructor(level) {
    this.L = level; this.s = load(); this.flash = 0; this.focus = 'm1'; this.redirects = 0; this.arenaPortals = null;
    const p = level.player; this.baseMaxHp = p.maxHp;
    if (this.s.m1.wave === 1) this.s.m1.wave = 0;          // a reload mid-fight restarts the wave
    this.waveBots = null; this.reflect = null; this.reflectToken = null; this.reflectUsed = false;
    this.applyRewards();
    this.announced = new Set(['m1', 'm2', 'm3', 'm4'].filter((id) => this.done(id)));   // rewards are announced once, never again when a letter is re-read
    if (this.s.m1.wave !== 2) this.setGate('door', 28, 31, 29, 34, true);             // the cellar door is a closed gate until the room is cleared
    this.syncObjects();
    if (this.s.m1.wave === 2) this.openTunnel(false);
    if (this.s.m1.wave === 2) this.openDoor(false);
    this.flash = 5;
  }
  save() { try { globalThis.localStorage.setItem(KEY, JSON.stringify(this.s)); } catch (e) { /* private mode */ } }
  done(id) {
    const s = this.s;
    if (id === 'm1') return s.m1.got.every(Boolean) && s.m1.wave === 2;
    if (id === 'm2') return s.m2.read.every(Boolean);
    if (id === 'm3') return s.m3.open;
    return s.m4.fixed;
  }
  count(id) {
    const s = this.s;
    if (id === 'm1') return s.m1.got.filter(Boolean).length + (s.m1.wave === 2 ? 1 : 0);
    if (id === 'm2') return s.m2.read.filter(Boolean).length;
    return this.done(id) ? 1 : 0;
  }
  applyRewards() {
    const p = this.L.player;
    p.maxHp = this.baseMaxHp + (this.done('m1') ? 1 : 0); p.hp = p.maxHp;
  }
  hasPortalSkill() { return this.s.m3.open; }
  // hide what is already collected, and show the arena rings once the skill is earned
  syncObjects() {
    const L = this.L, s = this.s;
    for (const o of L.objects) {
      if (o.mission === 'm1' && s.m1.got[o.idx]) o.hidden = true;
      if (o.mission === 'm4' && o.type === 'mpick' && s.m4.key) o.hidden = true;
      if (o.type === 'mbot') o.fixed = s.m4.fixed;
      if (o.type === 'archive') o.opened = s.m3.open;
      if (o.type === 'letter') o.read = s.m2.read[o.idx];
    }
    if (false && this.hasPortalSkill() && !this.arenaPortals) {   // arena side rings removed (ABDO 12/1): the only gate in the fight is the one-use Reflect Gate (F)
      const a = L.arena, cy = a.floorY - 110, mk = (id, x, pair, hue) => ({ id, type: 'aportal', x, y: cy, rx: x - 14, ry: cy - 80, rw: 28, rh: 160, pair, hue, name: 'Ring' });
      this.arenaPortals = [mk('arena_a', a.x0 + 16, 'arena_b', 'teal'), mk('arena_b', a.x0 + a.width - 16, 'arena_a', 'amber')];
      L.objects.push(...this.arenaPortals);
    }
  }
  progressed(id, msg) {
    this.focus = id; this.flash = 6; this.save();
    const m = MISSIONS[id];
    if (this.done(id)) { if (!this.announced.has(id)) { this.announced.add(id); this.L.toast(`Mission complete: ${m.title}`, 3.6, 'good'); this.applyRewardFor(id); } }
    else if (msg) this.L.toast(msg, 2.4, 'good');
  }
  applyRewardFor(id) {
    const L = this.L, p = L.player;
    if (id === 'm1') { p.maxHp += 1; p.hp = p.maxHp; L.toast('Reward: one extra heart, and the Reflect Gate (press F in a boss fight, once per fight)', 4.5, 'good'); }
    if (id === 'm2') { L.toast('The pilgrims\' story rests with you now.', 3.4, 'good'); }
    if (id === 'm3') { this.syncObjects(); L.toast('You found the tablet of the twin rings. The robot can tell you what it means.', 5, 'good'); }
    if (id === 'm4') L.toast('The robot taught you the Reflect Gate (F, once per fight)', 3.6, 'good');
    L.audio.sfx('ability'); L.particles.ring(p.cx, p.cy - 20, '#f2b45a', 100, 0.7);
  }
  update(dt) {
    if (this.flash > 0) this.flash -= dt;
    const L = this.L, p = L.player, s = this.s;
    for (const o of L.objects) {
      if (o.type !== 'mpick' || o.hidden) continue;
      if (Math.abs(p.cx - o.x) < 28 && Math.abs(p.cy - (o.y - 30)) < 46) {
        o.hidden = true; L.audio.sfx('checkpoint');
        L.particles.burst(o.x, o.y - 30, 16, { color: o.mission === 'm4' ? '#cfd8e8' : '#f2b45a', kind: 'glyph', speed: 130, gravity: -50, life: 1 });
        if (o.mission === 'm1') { s.m1.got[o.idx] = true; this.progressed('m1', `City relics ${s.m1.got.filter(Boolean).length} / 3`); }
        else { s.m4.key = true; this.progressed('m4', 'You found the valve key. Take it to the robot.'); }
      }
    }
    this.updateOrbs(dt); this.updateWave(); this.updateReflect(dt);
  }
  // The Sealed Archive chest was removed: crossing the twin rings now reveals the tablet (same reward, same mission).
  portalCrossed() {
    const L = this.L, s = this.s;
    if (s.m3.open) return;
    s.m3.open = true; L.audio.sfx('interact'); L.camera.shake(3, 0.3);
    L.particles.burst(L.player.x, L.player.y - 30, 24, { color: '#7fe0d0', kind: 'glyph', speed: 150, gravity: -40, life: 1.1 });
    L.host.showSign({ name: 'Tablet of the Twin Rings', text: 'Past the far ring an old tablet waits, carved with twin rings. It tells of a gate that turns a strike back on whoever threw it, once per fight. The broken robot knows how to use it.' });
    this.progressed('m3');
  }

  interact(o) {
    const L = this.L, s = this.s;
    if (o.type === 'letter') {
      const m = LETTERS[o.id]; const wasRead = s.m2.read[o.idx]; s.m2.read[o.idx] = true; o.read = true; L.audio.sfx('interact');
      L.host.showSign({ name: m.name, text: m.text });
      if (!wasRead) this.progressed('m2', `Letters ${this.count('m2')} / 3`);   // re-reading an old letter: sign shows, but no repeated toast
    } else if (o.type === 'archive') {
      L.audio.sfx('interact');
      if (s.m3.open) { L.toast('The archive is open and empty', 2.2); return; }
      s.m3.open = true; o.opened = true; L.camera.shake(3, 0.3); L.particles.burst(o.x, o.y - 30, 24, { color: '#7fe0d0', kind: 'glyph', speed: 150, gravity: -40, life: 1.1 });
      L.host.showSign({ name: 'The Sealed Archive', text: 'The archive opens. Inside lies an old tablet carved with twin rings. It tells of a gate that turns a strike back on whoever threw it, once per fight. The broken robot knows how to use it.' });
      this.progressed('m3');
    } else if (o.type === 'mbot') {
      L.audio.sfx('interact');
      if (s.m4.fixed) { L.host.showSign({ name: 'Robot', text: 'Remember: when Aldebaran\'s fireball comes at you, press F. A gate opens on the side it comes from and sends it back at him. Once per fight, so pick your moment. You earn the gate by clearing the cellar.' }); return; }
      if (!s.m4.key) { L.host.showSign({ name: 'Broken Robot', text: 'My valve is stuck... I need my valve key. I saw it last in the western undercroft hall. Bring it, and I will teach you something that will help you against Aldebaran.' }); return; }
      s.m4.fixed = true; o.fixed = true;
      L.host.showSign({ name: 'Grateful Robot', text: 'You got me running! Come, I will teach you the move. When Aldebaran throws fireballs: 1) Press F (the reflect button on a phone). 2) A gate opens on the side the strike comes from. 3) The ball goes back at Aldebaran and hits him. It works once per fight, so wait for the right moment. You earn the gate by clearing the cellar.' });
      this.progressed('m4');
    }
  }

  // ---- The cellar (east cistern): taking the last relic wakes six guards at once. Clearing them opens a tunnel to the west cistern
  // and unlocks the Reflect Gate (see onInput).
  startWave() {
    const L = this.L, s = this.s; s.m1.wave = 1; this.save(); this.waveNo = 0;
    this.lock(true);                                                     // the passage behind you shuts: no way out until the room is clear
    L.toast('The cellar seals behind you. Clear the room!', 3.2, 'bad');
    L.audio.sfx('ability'); L.camera.shake(4, 0.4);
    this.nextWave();
    this.focus = 'm1'; this.flash = 6;
  }
  // Visible tile gate registry (drawn by the world renderer); `on` false removes it.
  setGate(id, c0, r0, c1, r1, on) {
    const L = this.L; L.lockGates = (L.lockGates || []).filter((g) => g.id !== id);
    if (on) L.lockGates.push({ id, c0, r0, c1, r1 });
  }
  rebuild(c0, c1) { const h = this.L.host; if (h && h.rebuildWorld) h.rebuildWorld(c0, c1); }
  lock(on) {
    const L = this.L; L.map.fill(13, 32, 13, 34, on ? TILEKIND.GATE : TILEKIND.AIR);
    this.setGate('lock', 13, 32, 13, 34, on);
  }
  openDoor(fx = true) {
    const L = this.L; L.map.fill(28, 31, 29, 34, TILEKIND.AIR); this.setGate('door', 28, 31, 29, 34, false);
    if (fx) { L.camera.shake(6, 0.5); L.audio.sfx('gate'); L.particles.burst(29 * TILE, 33 * TILE, 24, { color: '#b9a68a', speed: 200, life: 0.8, gravity: 200 }); }
  }
  nextWave() {
    const L = this.L; this.waveNo += 1; this.waveBots = []; this.lastLeft = 6;
    for (const col of [18, 20, 22, 24, 25, 26]) {
      const x = (col + 0.5) * TILE, y = 35 * TILE;
      const r = new Robot({ x, y, hp: 2, minX: (col - 2) * TILE, maxX: (col + 2) * TILE });
      r.dir = col % 4 === 2 ? 1 : -1; r.cellar = true; this.waveBots.push(r); L.enemies.push(r);
      L.particles.burst(x, y - 20, 10, { color: '#d9a64a', kind: 'glyph', speed: 120, gravity: -40, life: 0.8 });
    }
    L.toast('Six guards wake at once', 2.6, 'bad');
  }
  openTunnel(fx = true) {
    const L = this.L; L.map.fill(40, 26, 40, 29, TILEKIND.AIR);
    if (fx) this.rebuild(40, 40);                                                       // repaint the wall that just disappeared
    if (fx) { L.camera.shake(6, 0.5); L.particles.burst(40.5 * TILE, 28 * TILE, 26, { color: '#b9a68a', speed: 200, life: 0.8, gravity: 200 }); }
  }
  updateWave() {
    const s = this.s, L = this.L, p = L.player;
    if (s.m1.wave === 0 && !p.dead && p.cx > 14.5 * TILE && p.cx < 27.5 * TILE && p.cy > 31 * TILE) this.startWave();
    if (s.m1.wave === 1 && this.waveBots && this.waveBots.some((b) => !b.dead && !L.enemies.includes(b))) {   // the player died: enemies were respawned, restart the trial
      s.m1.wave = 0; this.waveBots = null; this.lock(false); return;
    }
    if (s.m1.wave !== 1 || !this.waveBots) return;
    const left = this.waveBots.filter((b) => !b.dead).length;
    if (left > 0) { if (left !== this.lastLeft) { this.lastLeft = left; this.L.toast(`Cellar guards left: ${left}`, 1.2, 'good'); } return; }
    s.m1.wave = 2; this.waveBots = null; this.lock(false); this.openDoor(true); this.openTunnel(true);
    this.L.toast('The room is clear. The door at the far end grinds open.', 3.4, 'good');
    this.progressed('m1', 'The cellar is clear. Go and speak to the wrecked robot.');
  }
  // ---- Reflect Gate (reward of the cellar): key F, ONCE per boss fight. A gate opens on the side the nearest strike comes from
  // and turns every orb that touches it back at Aldebaran. Strikes other than orbs (pillars, geysers, waves) are not reflected.
  hasReflect() { return this.s.m1.wave === 2; }
  onInput(input) {
    const L = this.L, p = L.player, b = L.boss;
    if (L.fight.mode !== 'fight') { this.reflect = null; return; }
    if (this.reflectToken !== L.fight.token) { this.reflectToken = L.fight.token; this.reflectUsed = false; this.reflect = null; }
    if (!this.hasReflect()) return;
    if (input.consume('reflect') && !this.reflectUsed && !p.dead) {
      this.reflectUsed = true;
      let from = null, best = 1e9;
      for (const o of b.orbs) { if (o.friendly || o.dead) continue; const d = Math.hypot(o.x - p.cx, o.y - p.cy); if (d < best) { best = d; from = o; } }
      const dir = from ? Math.sign(from.x - p.cx) || 1 : (Math.sign(b.x - p.cx) || 1);
      const gx = p.cx + dir * 46, gy = p.cy;
      this.reflect = { x: gx, y: gy, dir, t: 3 };
      const o = { id: 'reflect_gate', type: 'aportal', x: gx, y: gy, rx: gx - 14, ry: gy - 70, rw: 28, rh: 140, pair: 'reflect_gate', hue: 'amber', name: 'Reflect Gate', temp: true };
      L.objects.push(o); this.reflect.obj = o;
      L.audio.sfx('ability'); L.particles.ring(gx, gy, '#f2b45a', 70, 0.5); L.toast('Reflect Gate opened (once per fight)', 2.2, 'good');
    }
  }
  updateReflect(dt) {
    const L = this.L, b = L.boss, r = this.reflect;
    if (!r) return;
    r.t -= dt;
    for (const o of b.orbs) {
      if (o.friendly || o.dead) continue;
      if (Math.abs(o.x - r.x) < 26 && Math.abs(o.y - r.y) < 78) {
        const dx = b.x - o.x, dy = b.y - o.y, d = Math.hypot(dx, dy) || 1;
        o.vx = dx / d * 460; o.vy = dy / d * 460; o.g = 0; o.lob = false; o.friendly = true; o.life = 4;
        L.audio.sfx('hit'); L.particles.ring(o.x, o.y, '#f2b45a', 40, 0.3);
      }
    }
    if (r.t <= 0) { L.objects = L.objects.filter((q) => q !== r.obj); this.reflect = null; }
  }
  // sword strike on an orb sends it toward the ring on the side the player faces
  onSwing(rect) {
    if (!this.hasPortalSkill() || !this.arenaPortals) return;
    const L = this.L, p = L.player, b = L.boss;
    for (const o of b.orbs) {
      if (o.friendly || o.dead || o.def) continue;
      if (o.x < rect.x - 10 || o.x > rect.x + rect.w + 10 || o.y < rect.y - 10 || o.y > rect.y + rect.h + 10) continue;
      const tgt = this.arenaPortals[p.facing >= 0 ? 1 : 0], dx = tgt.x - o.x, dy = tgt.y - o.y, d = Math.hypot(dx, dy) || 1;
      o.vx = dx / d * 380; o.vy = dy / d * 380; o.def = true; o.g = 0; o.lob = false; o.life = Math.max(o.life, 3);
      L.audio.sfx('hit'); L.camera.shake(1.5, 0.08); L.particles.burst(o.x, o.y, 8, { color: '#7fe0d0', speed: 140, life: 0.3, size: 2 });
    }
  }
  updateOrbs() {
    if (!this.arenaPortals && !this.hasReflect()) return;
    const L = this.L, b = L.boss;
    for (const o of b.orbs) {
      if (o.dead) continue;
      if (o.friendly) {
        if (Math.abs(o.x - b.x) < 48 && Math.abs(o.y - b.y) < 64 && b.hurtRedirect) {
          const r = b.hurtRedirect(REDIRECT_DAMAGE); o.dead = true;
          if (r.applied > 0) {
            this.redirects += 1; L.fight.stats && (L.fight.stats.hits += r.applied);
            L.audio.sfx('hit'); L.camera.shake(5, 0.15); L.particles.burst(o.x, o.y, 14, { color: '#7fe0d0', speed: 260, life: 0.5 });
            if (this.redirects === 1) L.toast('You turned Aldebaran\'s strike back on him!', 2.6, 'good');
          }
        }
        continue;
      }
      for (const pt of (this.arenaPortals || [])) {
        if (o.x < pt.rx || o.x > pt.rx + pt.rw || o.y < pt.ry || o.y > pt.ry + pt.rh) continue;
        const tw = this.arenaPortals.find((q) => q.id === pt.pair), dx = b.x - tw.x, dy = b.y - tw.y, d = Math.hypot(dx, dy) || 1;
        o.x = tw.x + (tw.x < b.x ? 26 : -26); o.y = tw.y; o.vx = dx / d * 430; o.vy = dy / d * 430; o.g = 0; o.lob = false; o.friendly = true; o.life = 4;
        L.audio.sfx('ability'); L.particles.ring(tw.x, tw.y, '#7fe0d0', 50, 0.4);
        break;
      }
    }
  }
  // compact tracker, top left under the hearts: the focused mission, shown for a few seconds after any change
  draw(ctx) {
    const m = MISSIONS[this.focus], n = this.count(this.focus), ok = this.done(this.focus), a = this.flash > 0 ? 1 : 0.92;
    ctx.save(); ctx.globalAlpha = a; ctx.direction = 'ltr'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(7,11,24,0.78)'; ctx.strokeStyle = ok ? '#7fe0d0' : '#b88a3c'; ctx.lineWidth = 1.5;
    const x0 = 14, w = 340, h = 42;
    const dlg = this.L && this.L.dialogue;
    const y0 = dlg && dlg.lines[dlg.idx].who !== 'ZAYD' ? 214 : 156;   // slide under the top dialogue bar so the toast never covers it
    const rr = (x, y, ww, hh, rad) => { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, ww, hh, rad);
      else { ctx.moveTo(x + rad, y); ctx.arcTo(x + ww, y, x + ww, y + hh, rad); ctx.arcTo(x + ww, y + hh, x, y + hh, rad); ctx.arcTo(x, y + hh, x, y, rad); ctx.arcTo(x, y, x + ww, y, rad); ctx.closePath(); } };
    rr(x0, y0, w, h, 8); ctx.fill(); ctx.stroke();   // rounded like the gate-hint pill above it
    if (this.flash > 0) { ctx.strokeStyle = ok ? 'rgba(127,224,208,0.85)' : 'rgba(242,210,138,0.85)'; ctx.lineWidth = 3; rr(x0 - 1.5, y0 - 1.5, w + 3, h + 3, 9); ctx.stroke(); }
    ctx.font = 'bold 14px "Noto Sans Arabic","Segoe UI",Tahoma,sans-serif'; ctx.fillStyle = ok ? '#9ff0e0' : '#f2d28a'; ctx.fillText(T(m.title) + (ok ? '  ✓' : ''), x0 + 10, y0 + 14);
    ctx.font = '12px "Noto Sans Arabic","Segoe UI",Tahoma,sans-serif'; ctx.fillStyle = 'rgba(232,226,208,0.85)';
    ctx.fillText(ok ? 'Done' : `${T(m.goal)} (${n}/${m.need})`, x0 + 10, y0 + 31, w - 20);
    ctx.restore();
  }
}
