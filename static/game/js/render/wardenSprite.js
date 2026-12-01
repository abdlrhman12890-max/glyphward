// Draws the Warden of the Turning Rings (Zone 1 boss) from sprite sheets built out of the
// user-approved concept art (tools/build_warden_sprites.py: green-screen poses -> chroma key ->
// aligned to a shared foot pivot -> blended in-betweens -> webp strips).
// Two mirrored sheet sets exist (right/ and left/) so the ring letters never read backwards;
// the set is chosen from the boss's travel direction. The clip comes from the boss's REAL
// state machine state every frame, so look and behaviour can't diverge:
//   dying > hit flash > telegraph > slam strike > recover > exposed (vulnerable/heal) > transition > idle
export class WardenSprites {
  // io = { loadJson(url) -> Promise<object>, loadImage(url) -> Promise<image> }
  constructor({ base, io, drawHeight = 210 }) {
    this.base = base; this.io = io; this.drawHeight = drawHeight;
    this.ready = false; this.failed = false; this.sets = {}; this.promise = null;
  }

  async loadSet(dir) {
    const manifest = await this.io.loadJson(this.base + dir + '/warden.json');
    const clips = {};
    await Promise.all(Object.entries(manifest.clips).map(async ([name, c]) => {
      clips[name] = { ...c, img: await this.io.loadImage(this.base + dir + '/' + c.file) };
    }));
    for (const need of ['idle', 'telegraph', 'strike', 'recover', 'stagger', 'hit', 'exposed', 'death'])
      if (!clips[need]) throw new Error(dir + ': missing clip ' + need);
    return { manifest, clips };
  }

  load() {
    if (this.promise) return this.promise;
    this.promise = (async () => {
      try {
        const [right, left] = await Promise.all([this.loadSet('right'), this.loadSet('left')]);
        this.sets = { right, left };
        this.k = this.drawHeight / right.manifest.storeHeight;
        this.ready = true;
      } catch (e) { this.failed = true; this.error = e; if (typeof console !== 'undefined') console.error('Warden sprites failed to load:', e); }
      return this.ready;
    })();
    return this.promise;
  }

  facing(boss) {
    if (boss._px === undefined) boss._px = boss.x;
    const mvx = boss.x - boss._px, mv = Math.abs(mvx);
    const algol = boss.cfg && boss.cfg.look === 'multiplicative' && boss.faceX !== undefined;
    if (algol) {
      // Algol always faces the player (he used to face his travel direction and turned his back while retreating)
      const d = boss.faceX - boss.x;
      if (Math.abs(d) > 24) boss.dir = d > 0 ? 1 : -1;
    } else if (mv > 0.6) boss.dir = Math.sign(mvx);
    // walk phase follows the DISTANCE travelled, so his feet never slide at any speed;
    // backing away from the player runs the stride in reverse
    const back = algol && mv > 0.3 && Math.sign(mvx) !== boss.dir;
    if (mv < 40) boss._ph = (boss._ph || 0) + (back ? -mv : mv);
    boss._moving = mv > 0.3 && mv < 40;
    boss._px = boss.x;
    return boss.dir < 0 ? 'left' : 'right';
  }

  // Which clip + frame for this boss right now. Pure function: unit-tested.
  pose(boss, set) {
    const C = (set || this.sets.right).clips, st = boss.state;
    const pick = (name, t, loop) => {
      const c = C[name];
      const f = Math.floor(t * c.fps);
      return { clip: name, frame: loop || c.loop ? f % c.frames : Math.min(c.frames - 1, f) };
    };
    if (st === 'dying') return pick('death', boss.stateT);
    // intro: the Warden descends facing the player (front pose), then turns to its
    // side profile in the last beat before the fight starts
    if (st === 'intro' && C.intro) {
      if (boss.stateT < 1.45) return { clip: 'intro', frame: 0 };
      if (boss.stateT < 1.9) return { clip: 'intro', frame: 1 };
      return pick('idle', boss.t, true);
    }
    if (boss.flash > 0 && st !== 'attack') return pick('hit', Math.max(0, 0.2 - boss.flash));
    if (st === 'telegraph') return pick('telegraph', boss.stateT);
    if (st === 'attack' && boss.attack && boss.attack.kind === 'slam') return pick('strike', boss.stateT);
    if (st === 'attack' && boss.attack && boss.attack.kind === 'hammer' && boss.cfg && boss.cfg.look === 'multiplicative') return pick('strike', boss.stateT);   // Anvil Drop: the barrel smash lands with the shockwaves
    if (st === 'recover') return boss.vulnerable ? pick('exposed', boss.stateT) : pick('recover', boss.stateT);
    if (st === 'heal' || boss.vulnerable) return pick('exposed', boss.stateT);
    if (st === 'transition') return pick('stagger', boss.stateT);
    if (C.walk && st === 'idle' && boss._moving) return { clip: 'walk', frame: (Math.floor((boss._ph || 0) / C.walk.stride * C.walk.frames) % C.walk.frames + C.walk.frames) % C.walk.frames };
    return pick('idle', boss.t, true);
  }

  draw(ctx, boss, time, vul, frozen) {
    const set = this.sets[this.facing(boss)];
    const pose = this.pose(boss, set), c = set.clips[pose.clip];
    const floorY = boss.arena ? boss.arena.floorY : boss.y + 140;
    const feetY = floorY - boss.y;   // feet planted on the floor in every form: grounded, no hover, no bob

    ctx.save();
    // ground shadow
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ctx.beginPath(); ctx.ellipse(0, feetY + 6, 74, 10, 0, 0, Math.PI * 2); ctx.fill();

    ctx.translate(0, feetY);
    const cs = (c.scale || 1) * this.k;   // optional per-clip size correction
    ctx.scale(cs, cs);
    const pv = c.pivot || set.manifest.pivot;   // a clip may carry its own foot pivot (video-based Algol idle)
    ctx.translate(-pv[0], -pv[1]);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(c.img, pose.frame * c.fw, 0, c.fw, c.fh, 0, 0, c.fw, c.fh);
    ctx.restore();

    if (frozen) {
      ctx.fillStyle = 'rgba(160,220,255,0.28)';
      ctx.beginPath(); ctx.ellipse(0, -30, 90, 120, 0, 0, Math.PI * 2); ctx.fill();
    }
    return pose;
  }
}
