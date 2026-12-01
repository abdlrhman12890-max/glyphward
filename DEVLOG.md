# Glyphward DEVLOG — live-copy branch

Working copy: `/downloads/glyphward_live/` — fresh HTTP pull of https://glyphward.pythonanywhere.com (the LIVE site is the base; the APK is dead; the painted branch /downloads/glyphward/ is dead work). All fixes local only. NOTHING deploys without the user's explicit OK per item.

## 2026-11-30 — Zone-1 review fixes + playthrough video

User directive (msg 39169135): fix everything from the ranked problem list, then send a video of zone 1 played through (missions visible, dialogue single-language, zone looks right). Local only, no deploy.

### Fixes applied (all in static/game/js unless noted)
1. **missions.js — tracker always visible.** draw() was flash-gated (tracker invisible most of the time). Now always drawn (alpha 0.92, 1.0 during flash), highlight border while flash > 0.
2. **level.js — drawDialogue rewritten.** Was drawing EN+AR stacked plus a hardcoded EN hint line. Now single language: AR-only when isAr() && line.ar, with a word-safe typewriter (Arabic letters must not break mid-word); EN otherwise. Portrait boxes: Zayd bottom bar, other speakers top (y=64), 52px portrait circle from this.portraits (ZAYD/ALDEBARAN/ALGOL preloaded in ctor).
3. **Portraits added.** static/game/sprites/portraits/{zayd,aldebaran,algol}.png cropped from approved live art (hero_idle frame, warden/left/idle.webp crest+rings, algol idle dome+gears). Visually verified.
4. **i18n_ar.js — dictionary completed.** Added: hint-line entry, 'TIME LOCK — FROZEN {}s' pattern, 'Gate open — face {}', 'Face {}', '{} defeated ✦', 'The Sovereign has fallen ✦', 'Aldebaran' (الدبران), 'Aldebaran, the Turning Warden', '{}: dormant…', 'WANDERING REACH', 'it lets your blade shove the Stone Block{}' pattern.
5. **missions.js — mission panel strings translated.** Title and goal now pass through T() separately (the composed title+✓ / goal+(n/need) strings were missing the dictionary, leaving English in AR mode).
6. **Missing assets pulled from live.** 54 files the HTTP pull missed: art/z1/* (15), art/z2/* (17), robot frames, warden/right manifest+webps. Without them the local run crashed/misrendered.

### Demo harness (LOCAL ONLY — never deploy: demo/, index_demo.html)
- demo/server.py: static server :8017 + POST /__log beacon.
- demo/harness.js: ?demo=1 required. Patches fetch for /api/* with a fake API (config from /api_config.json; progress shape: regions[rid]={mandatory_solved,mandatory_total,gate_open,boss_defeated,unlocked,puzzles:[{id,solved}]}, final={unlocked,attempts_remaining,attempts_earned,defeated,failed,can_challenge,ending}, root={checkpoint,completion_percent,lore}). Autopilot: title → New Game → god-mode → m1 relics → m4 key+robot → m2 letters → portal → m3 archive → sign → grand_gate puzzle (types THE KEY IS THREE) → gate → arena → intro dialogue → fight → victory. Position-based walkTo() (blind timed walks overshot targets 100-250px and grabbed wrong objects), ledge:true direct tp for ledge objects (m2_a stop 8, m2_b, m2_c past hall gate, m3_archive stop 8), stop:8 for sign_gate (grand_gate is 64px away and wins nearestObject otherwise), arena entry tp past triggerX (a wall blocks the ground path).
- /tmp/run_demo.py: playwright + google-chrome runner, 1s state polls + console AP beacons into /tmp/demo_run.log, --record → 1280x720 webm in /tmp/rec.

### Video delivered
- /downloads/zone1_playthrough.mp4 (2:24, 13.7MB) sent to parent 2026-11-30 ~14:50 with frames f8/f76/f110.
- Verified on frames: tracker visible, all UI Arabic (hint, toasts, ability, mission titles, tracker line, boss bar الدبران), intro dialogue portrait boxes AR-only, puzzle opens, gate opens, fight 28→0, victory.
- Honest gaps: (1) autopilot teleports between beats, not natural walking; (2) region-complete screen after victory not captured (exit-door interact needs one more autopilot step — exit unhides only when bossDefeated; interact from ex.x-30 did not fire showRegionComplete in time).

### Ranked problem list status (from review)
1. tracker invisible — FIXED (this entry, #1)
2. zones 2/3/4 have no missions (caesar-only wiring, missions2.js absent) — NOT DONE (next)
3. dialogue EN+AR stacked + hardcoded EN hint — FIXED (#2, #4)
4. TIME LOCK — FROZEN missing from dict — FIXED (#4)
5. Mizar fight procedural (visual weak spot) — clip work pending (clips in /downloads/ship/, preview v3 owed)

### Owed next
- Preview v3 (edit /downloads/ship/build_preview2.py; order: IDLE FRONT, turn_f2s_v1, idle_side_v1, WALK, hurt_v1 trimmed 14f, SLAM, TELEGRAPH, IDLE, swipe_v2, DEATH).
- Zone 2/3/4 mission wiring (reference missions2.js in dead branch /downloads/glyphward).
- Mizar clip integration into this live copy.
- Region-complete screen capture fix in harness (one retry loop on exit interact).
- Flow lease L-xpdzqaaooc32zbiy54bf3xjccwbu3mtd (config-h) still open — release with site reports when Flow work done.

### Follow-up (parent feedback on g76)
- missions.js: mission panel slid to y=214 while a top-speaker dialogue is active (was 156, overlapping the dialogue bar and portrait). Zayd bottom-bar lines keep y=156. Verified with a reproduced-state screenshot (no overlap).
- Removed player-centred ability ring particle in boss fights (level.js makeAbility ring helper -> no-op). It was the teal ring the user saw; not a damage effect. Backup /tmp/level.js.prering.

## 2026-11-30 boss fairness pass (local only, not deployed)
- level.js updateBossFight: if the sideways shove has no room (arena wall), the guardian gives ground instead of pinning the knight. Backup of earlier fixed file: /tmp/level.js.fixed (workspace /tmp, may be lost).
- cipherBoss.js cascade: safe gaps are never opened in a column the guardian's body occupies (otherwise the only safe spot was inside the body). Pre-change copy: /tmp/cipherBoss.js.pre_gap.
- Harness: boss-only take (?boss=1, run_demo.py --boss): starts at arena approach with First Reach already earned and gate open, everything after is real input. Sigils need hop+strike (by design). Robot fights: stand 52-70px, strike while tired.
- Test result: bot got boss from 28 to 3 hp before dying (cornered/hit by cascade), so the fight is winnable but my bot is not good enough yet.

## 2026-11-30 deploy (user go 40120938)
Deployed ONLY: level.js, missions.js, entities/cipherBoss.js, i18n_ar.js to staticfiles/ and apps/game/static/ on PythonAnywhere (via file editor). Rollback of live originals: /downloads/rollback_live_20261130. Verified live SHA-256 matches local. Mizar boss.js + sprites untouched. Not deployed: demo/, enemy clips, Crawler/Floater attack.

## 2026-11-30 local fixes after live feedback (NOT deployed)
- Sword aura: BLADE_POSE re-measured on hero_* sprites (old table was for retired abdul_* sprites); aura now uses perm+mission+ability reach.
- Warden slam wrap: facing no longer flips on edge-to-edge jump (hysteresis + slam dir); fade out/in at edges (fadeA).
- Stone block: any blade shoves it, no ability needed; HUD hint updated (hud.js).
Files changed vs live: level.js, render/boss.js, render/knight.js, render/knightSprite.js, render/hud.js, entities/cipherBoss.js.

## 2026-11-30 ~6:15-6:35 PM (LOCAL ONLY, nothing deployed since the 5:30 deploy)
- Enemy clips: downloaded Flow videos (robot walk, bat hover/swoop, ember walk/attack, floater hover retry; crawler walk/attack and floater earlier). `demo`-independent pipeline in /downloads/clipbuild/build.py: green-key + despill, largest-blob clean, loop-point search for walk/hover clips, per-frame foot-pin for ground enemies. Output: static/game/sprites/clips/*.webp strips + clips.json. No redraw.
- render/world.js: drawClip/drawEnemyClip map each enemy state to clip frames (robot wind/lunge/tired, crawler wind/lunge/rest, ember curl/roll/open, bat tele/dive/return). Old art stays as fallback. game/game.js preloads the clips.
- entities/enemies.js: Crawler gets a short attack (0.4s crouch, 0.25s lunge, 0.6s rest, 1.6s cooldown).
- m1 cellar: taking the 3rd relic wakes 10 robots at once in the east cistern (hp 2). Clearing them opens a tunnel (col 40, rows 26-29) to the west cistern, shows the Cellar Gate dialogue, gives +1 heart and the Reflect Gate.
- Reflect Gate: key F (input.js), once per boss fight, opens on the side of the nearest incoming orb, turns orbs back at Aldebaran (3 dmg each via hurtRedirect). Not reflected: pillars, geysers, waves. No touch button yet. Test: boss test page, orb reflected, boss 28 -> 19 HP, second press blocked.
- Test notes: cellar wave verified with a teleport and e.hurt (functional test only, not demo evidence).

## 2026-11-30 ~6:40 PM cellar v2 (locked arena) + deploy (user go 40439508)
- Robot attack clip pulled from the deploy set: robot_attack.webp moved to /downloads/clipbuild/robot_attack_old.webp and removed from clips.json. Robot attack states fall back to the old painted sprites (known look mismatch). The stuck Flow tile later showed complete but was not downloaded or retried; credits 70 with a near-empty banner.
- DEPLOYED ~6:45-6:56 PM: 12 js files to BOTH trees (staticfiles + apps/game/static): game/level.js, game/game.js, game/missions.js, entities/enemies.js, entities/cipherBoss.js, engine/input.js, render/knightSprite.js, render/hud.js, render/boss.js, render/world.js, render/knight.js, i18n_ar.js. 9 binary clips (8 webp + clips.json) to staticfiles/game/sprites/clips/ ONLY (apps tree has no clips; collectstatic without --clear will not remove them). Binary route: base64 text via editor + one bash-console decode loop (upload-file tool fails on this site, "Cannot find context").
- Rollback of live originals (all 12 js): /downloads/rollback_live_20261130b/.
- Verified after deploy: live SHA-256 matches local for all 9 clips and spot-checked js (missions, world, i18n_ar, cipherBoss); root 200; Mizar intro 200; live boot + New Game with zero console errors; new mission text visible live.
- NOT deployed: zone 2-4 missions, m2/m3 redesigns, demo/, clip_test.html, DEVLOG, robot attack clip.

## 2026-11-30 ~7:40 PM post-review fixes (LOCAL, pending deploy; user go 40578460 for deploy when all fixed)
- Sword aura gate (knightSprite.js): aura only while swinging or during boss-ability bonus; no idle streak in the hall.
- Enemy aggression (enemies.js): Robot aggro 220px any direction + turns, wind 0.35, tired 0.8; Crawler 160 any, wind 0.3; EmberCrawler curl 0.45; SlagBat tele 0.5, hover 1.0. Telegraphs kept.
- Mission bot look (world.js drawMissionBot): painted robot idle frame; broken = toppled + dim, fixed = upright + teal glow; procedural fallback kept.
- Robot attack clip RE-INTEGRATED: the parked purple-robot blade attack (robot_attack_old.webp, from existing Flow clip "Robot attacking with blade", creatures project 06b52288), despilled; clips.json entry n=14 w=190 h=172 once, t[0.6,7.9]. Character matches robot_walk (verified side by side). The golden-golem slam clip (robot_attack_slam.mp4) was rejected by main review (different robot), not integrated. No Flow credits spent.
- i18n (user-seen mixed Arabic+English UI): hud.js gate-hint arrow drawn separately so dict patterns match; new keys: tap-Use seal hint, touch map caption, direction arrows/distances, above/below/right here, Undercroft below. RTL counter fix: LRE/PDF around spaced-slash counters ('Seals broken', Glyph Shards) so "0 / 1" stops rendering as "1 / 0". i18n.js: patterns sorted by literal length so specific keys ('{}SEAL {} m{}') beat generic ('{} m ▶').
- Black rectangle (image-5f8c0bd3): it was the hall→arena backdrop dip going fully black at the crossfade midpoint (world.js drawArtBackground). Now the hall painting floors at alpha 0.16 and the arena painting fades in on top; no pure black at any camera position.
- shaft_e/shaft_w look (world.js paintRooms): ladder rails + rungs down the left wall of each drop-shaft, glowing chevrons + 'Undercroft below' marker at the mouth.
- m1 cellar arena trigger widened (missions.js): cy > 22*TILE (was 24) so stepping into the east cistern starts the wave.
- Local demo checks (Arabic): no boot errors; aura gone at idle; mbot painted; shaft ladder + marker visible; gate-hint pill fully Arabic with correct arrow; seal pill '◀ الختم 37 م'; counters '0 / 1'; dip area shows dim rotunda, no black; slash renders forward cut in-game.
- NOT done: mobile-device confirmation of the black-spot fix (desktop demo only); zone 2-4 missions; Mizar clip integration.

## 2026-11-30 ~7:52 PM DEPLOYED (user go 40578460)
- Deployed to PythonAnywhere: 8 js + knight.json to BOTH trees (staticfiles + apps/game/static), clips.json + robot_attack.webp + hero_slash4.webp to staticfiles only. Binaries via .b64 editor file + bash-console decode (console 49375131). All 12 verified by SHA-256 against live /static/ (curl) and editor re-read (apps tree). Rollback of pre-deploy live files: /downloads/rollback_live_20261130c/.
- Live check: root 200, title page + canvas boot, New Game starts, zero console errors; shaft ladder + 'Undercroft below' marker visible live; 'Seals broken: 0 / 1' correct.
- Caveats: tab froze twice during editor saves (recovered via fresh tab); hero_slash4 b64 needed 3 chunked execute-js calls (256KB script limit).
- Remaining: mobile-device confirmation of the backdrop-dip fix; zone 2-4 missions; Mizar clip integration.

## 2026-11-30 ~8:20 PM evening fixes (LOCAL ONLY - preview pending user approval, deploy blocked by main 8:17)
- CORRECTION on the "black rectangle": the 7:40 dip fix addressed the backdrop crossfade, but the rectangle in BOTH of the user's screenshots (image-5f8c0bd3, image-474bbfe6) is the OPEN Grand Gate doorway: drawGate always filled a flat #0a0714 void behind the door; with the gate open the door slides away and the raw black slab shows. Fix (world.js drawGate): void only while opening; when open it now draws a depth gradient + jamb inner-shadows + warm glow from the far side + lintel strip. Reproduced at mobile viewport 1170x540 (gate open) before/after: /tmp/rev/t_mob_open.png (before) vs /tmp/rev/f_gate_open.png (after).
- i18n gaps: 'sigil {} m here · Reset Lever returns the block' and the puz1 'Sealed. Shove...' toast were missing Arabic; added to i18n_ar.js.

## 2026-11-30 ~9:10 PM — strike animation remade (hero_slash5), NOT deployed yet

Diagnosis of the old one: hero_slash4's window covered the FULL combo of source video b04823ec,
so its "active" frames [8,12] landed on the BACKWARD-left part of the spin (the weird shape he saw

Fix: re-windowed the SAME video (cape/armor match guaranteed) to 4.55-7.85s: blade-up windup ->
forward thrust -> settle -> return. 24 frames, marks windup[0,2] active[4,10] recovery[12,23].
Scale locked to slash4 by matching full-lunge bbox heights (S=0.2925). Feet pinned per frame to a
single pivot [161.05,261.81] (renderer supports one pivot per clip). fw 444 fh 349.
BLADE_POSE.slash re-measured on the new sheet (blade.py); frame 0 filled from frame 1 (undetected).
knight.json slash clip updated. render/knight.js slash table patched.

Tested (demo, autopilot input stubbed, mobile viewport 1170x540): idle -> windup -> full lunge ->
recovery all read correctly, feet planted on the ledge. Evidence: /tmp/rev/sH_strip2.png,
sheet grid /tmp/scrub/slash5_grid.png, bake source list /downloads/hero_slash_pkg/slash5_meta.json.

Honest weak spots:
- Windup pose is blade-up-over-shoulder (proper windup, but at the game's real 0.05s windup it is a flash).
- Frames 4-10 are near-identical held extension (the video holds the lunge); reads as a committed thrust.
- Frame 0 blade anchors are copied from frame 1 (blade-up frame not auto-detected).
- NOT deployed: waits for Abdo's OK (parent gate 8:17 PM). Deploy set: hero_slash5.webp (staticfiles tree),
  knight.json + render/knight.js (both trees). Rollback = restore slash4 files from rollback_live_20261130c.

## 2026-11-30 ~10:40 PM — DEPLOYED: gate void removed, chest removed (m3 via rings), ladder removed, strike hero_slash5, Arabic strings

Approved + ordered by Abdo (msgs 41461623 deploy w/o ladder, 41480732 remove chest first, 41487072 remove the dark slab ENTIRELY; standing deploy-directly rule 10:24 PM).

What shipped (all verified by SHA256 on the served files, both trees staticfiles + apps/game/static):
4. Strike = hero_slash5.webp (24 frames from video b04823ec 4.55-7.85s, windup[0,2] active[4,10] recovery[12,23]); knight.json clip + render/knight.js BLADE_POSE.slash re-measured on the new sheet.
5. puz2_block + puz2_handle kept (restored earlier, part of this package).
6. i18n_ar.js: 7 new/updated Arabic entries (tablet name, m3 goal, tablet text, robot text, letter text + 2 earlier).

Deploy mechanics: 8 text files x 2 trees via editor + ace setValue, each SHA-verified; hero_slash5.webp uploaded as .b64 -> base64 -d in bash console, sha256 verified (52443f95ea5702b1...). Rollback snapshot: /downloads/rollback_live_20261130d/ (+ knight.json; webp rollback = delete file).

Live checks done (config-h browser on glyphward.pythonanywhere.com):
- All 8 served SHAs match expected; webp HTTP 200, 569142 bytes.
- Boot: title -> Continue -> hall renders fine.
- Gate closed: door art, no slab. Gate open (forced open): pure hall backdrop, HUD 'Gate open — face Aldebaran' (cloud-browser-20261130-203935.png).
- Ledge at x=2436: no chest (cloud-browser-20261130-203944.png).
- Shaft (start-area screenshot): no ladder rails.

NOT live-playtested: the actual swing of hero_slash5 in live (knight.json + webp verified served; demo-tested pre-deploy), the portal-crossing m3 completion on live (hook SHA-verified, demo-tested), puz2 block shove on live.

## 2026-11-30 ~11:45 PM — DEPLOYED stage 1: sword aura removed entirely, robot reads wrecked

Abdo (msgs 41714213 + 41715304): remove the sword aura as a visual AND every bit of logic tied to it.
- REMOVED the whole blade-lengthening feature: drawReachOverlay + BLADE_POSE (knight.js), its call (knightSprite.js),
  spectral extension + reach gauge in the fallback painter, 'The First Reach' relic object (region1.js) + its grant
  (level.js), the 'Wandering Reach' boss-ability path (no-op now; no boss used it), m2's +14 range reward (missions.js;
  m2 completion toast now 'The pilgrims\' story rests with you now.' + Arabic), permRangeBonus/swordRangeBonus/missionRange
  all gone. Swing range = sword.base_range always; damage path untouched.
  0.42/saturate 0.35), bigger amber spark, scattered debris bits so it reads destroyed, not standing decor.
- Kept: drawDirBlade (up/down swing indicator), white slash crescent (normal swing trail, teal tint removed).
- i18n_ar.js: dropped 6 reach-aura strings, added the m2 toast Arabic.
Tests (local demo, 1170x540 mobile, Arabic UI): game boots, reach_relic gone from objects, swing hit lands (robot hp 3->2,
range=base), robot lies wrecked at x~864 (/tmp/st1_robot.png). Live: all 9 file SHAs verified on the served site, boot ok.
Rollback: /downloads/rollback_live_20261130e/ (post-10:40 state). NOT live-playtested: m2 completion toast text.
