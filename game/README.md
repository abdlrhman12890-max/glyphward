# Glyphward — first complete version

A 2D dark-fantasy action-adventure where **cryptography is the progression system**: four regions, each with its own cipher,
puzzles you solve with your sword, and a guardian built around that cipher — then a final boss that combines them all.
Django backend + browser Canvas frontend; your own green-screen knight animations are used for the hero.

![caesar](docs/screenshots/boss_with_knight.png)

## Play it on Windows (PowerShell)

You need **Python 3.10 or newer** (https://www.python.org/downloads/ — tick *"Add python.exe to PATH"*). Node.js is **not** needed to play.
Open PowerShell in the project folder (the one containing `manage.py`) and run:

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python manage.py migrate
python manage.py runserver
```

Then open **http://127.0.0.1:8000/** in Chrome, Edge or Firefox and press **New Game**. Stop with `Ctrl+C`.
Next time you only need the 2nd and 5th commands. (In `cmd.exe` use `.venv\Scripts\activate.bat` instead of the 2nd command.)

| Problem | Fix |
|---|---|
| `No module named django` | You skipped the 3rd command, or the venv is not active (prompt must start with `(.venv)`). Activate it and run `python -m pip install -r requirements.txt`. |
| `Activate.ps1 cannot be loaded… scripts is disabled` | Once: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, then activate again. |
| `py` / `python` not recognised | Reinstall Python with *Add to PATH* ticked. |
| Port 8000 busy | `python manage.py runserver 8001` and open http://127.0.0.1:8001/. |
| "Could not load game configuration" / black screen | The server is not running, or the page was opened as a file. |
| No sound | Browsers block audio until you click/press a key. Check Volume/Mute in the pause menu. |
| Start over | Press **New Game**, or delete `db.sqlite3` and run `python manage.py migrate`. |

## Controls
| Key | Action |
|---|---|
| A / D or ← / → | Move |
| Space / W | Jump (hold for higher) |
| J or left mouse button | Sword attack |
| E | Interact: read signs, rest at glyphs, examine puzzles/gates, submit crystals |
| Q | Re-read the puzzle clue while you are striking crystals |
| Esc / P | Pause (progress, volume, controls) |
| M | Mute |

## The game

**Order:** Caesar → Multiplication → Affine → Playfair → the Cipher Sovereign. A region opens when the previous guardian falls.
Each region has two **required puzzles ("seals")** that open its gate, one **optional puzzle** (lore) up a stair of floating steps,
glyph-rests (checkpoints), signs that teach the cipher, and a boss arena exactly one screen wide.

| Region | Cipher | Required puzzles (played with the sword) | Guardian | Its signature | Your automatic gift in that fight |
|---|---|---|---|---|---|
| 1 Rotunda of Turning Glyphs | Caesar `E(x)=x+k` | Dial of Turning · Bronze Tablet | **Orbis** (24 HP) | Shift Slam that wraps around the arena, rotating orb rings, falling letter columns with a gap that shifts | **Wandering Reach**: sword range randomly +22…64 px (real hitbox) |
| 2 Furnace of Products | Multiplicative `E(x)=a·x` | Product Plate · Factor Altar | **Mulciber** (28 HP) | Fixed key ×a shown on its HUD, columns at `a×k mod 10`, **damage grows** with fight time (capped +2) | **Restoring Tide**: random heal of 1–2 HP at random times, never above max |
| 3 Twin Gear Halls | Affine `E(x)=a·x+b` | Twin Gears · Key Forge | **Gemina** (30 HP) | Fixed `a` and `b`, columns at `a×k+b`, "dual" attacks (columns + orbs at once) | **Time Lock**: boss frozen exactly 5 s, then a 10 s window where every blow lands while it fights normally |
| 4 Grid Cloister | Playfair (5×5, I=J) | Grid Oracle · Pair Seal | **Quadrix** (30 HP) | Paired grid columns, **self-heal channel** (+2 HP, interruptible, max 5 heals) | **Sharpened Edge**: sword damage +1/+2 at random times |
| Final | all four | — | **The Cipher Sovereign** (100 HP) | Every attack of the four, capped wrath, 3 interruptible heals | **Halving Strike**: halves the boss's *current* HP at random times |

Gifts are **automatic** (you do not trigger them): random timing and, where it makes sense, random size; they never overlap themselves, last their exact
duration, and are cancelled on death/victory. They do not carry into other fights.

### Puzzles (no typing needed, typing still works)
* **Caesar** — strike letter crystals: from the **left = +1**, from the **right = −1** (Z↔A wraps). Keys are small (2–5).
* **Multiplication** — one strike from the left multiplies by the key, from the right multiplies by its inverse (read from the clue). Find the key by dialling it.
* **Affine** — one strike applies "×a then +b" (right: undo). Dial **both** numbers until both examples show a check.
* **Playfair** — click the answer letters on the 5×5 key square (rules shown in the clue).
Every puzzle has a *name-the-cipher* or *which-rule* step, hints, and feedback that explains what is wrong without giving the answer away.
Keys are random per save, generated once and stored on the server.

### Attempts, death, endings
* Each **distinct required puzzle** you ever solved = **1 final-trial attempt** (up to 8). The count is derived from solved puzzles, so reopening or replaying can never add more.
* Dying in a regional fight costs nothing: you return to the last glyph-rest, the boss resets, nothing permanent is lost.
* Dying in the **final fight consumes exactly one attempt** (billed by the server). Leaving an unfinished final fight also costs one, so there are no free retries.
* **No attempts left → failure ending, 80 % completion** (four of five bosses). **Defeat the Sovereign → victory ending, 100 %.** Completion = bosses defeated / 5.
* The Halving Strike rule: half of the boss's *current* HP, rounded half up, never negative (200→100, 100→50, 2→1, 3→2, 1→1, so it never kills by itself).
* The Sovereign cannot be challenged until all four guardians are defeated; there is no other route (enforced on the server).

### Saves
Anonymous: a session cookie points to a `SaveGame` row. *Continue* restores solved puzzles, gates, defeated guardians, attempts and your checkpoint.
Boss victories are only accepted with a server-issued fight token, an unlocked region, a minimum fight duration and a plausible hit count
(proportionate for a local game, not tamper-proof against a determined player editing requests).

## Knight sprites (your green-screen videos)
The six clips in `art_source/knight/` become sprite sheets in `apps/game/static/game/sprites/knight/` via `tools/build_sprites.py`
(matting that recovers the true colours — no green fringe). The animation is chosen from the real gameplay state every frame
(**dead > hit > swing > airborne by vertical speed > landing > run > idle**), so the hero cannot drift away from what he is doing; the old
procedural knight only appears as a *visible* fallback (a warning toast) if the sheets fail to load. All clips share one camera and ground line, so animations never pop.
The face changes only by the natural blink (excluded from the walk loop) and the intended squint when hit. Size: `draw_height` in `apps/game/config.py`.
To swap animations: replace the mp4s (same names/framing), then `python -m pip install opencv-python-headless numpy pillow` and `python tools/build_sprites.py`.

> The knight design is very close to the protagonist of *Hollow Knight*. Fine for private use; it conflicts with the original brief ("original identity") and could be a problem if you publish.

## Architecture
```
config/                  Django project
apps/cryptolib/          pure-Python ciphers (no Django): caesar, multiplicative, affine, playfair + distractors
apps/game/
  config.py              ALL tunables: player, 5 bosses, abilities, regions, checkpoints (served at /api/config/)
  puzzles/               12 puzzle classes: generate / public_stage / check / reveal  (+ registry)
  models.py              SaveGame, PuzzleProgress, BossRecord, BossFight
  services.py            progression: region order, rewards, gates, checkpoints, boss tokens, final attempts, endings
  views.py, urls.py      JSON API (CSRF on)            templates/game/index.html
  static/game/js/
    engine/   input, physics, tilemap, camera, particles, timeline, rng, audio (WebAudio synth, a mood per region/boss)
    combat/   rules, abilities (random timing/magnitude, phases), strikeOps (crystal maths)
    entities/ player, enemies, cipherBoss (one class, config-driven)
    world/    region1.js, regions.js (data-driven layouts for regions 2-4 and the final court)
    game/     level.js (scene), game.js (modes, region travel, endings), api.js
    render/   knightSprite, knight (fallback), boss (5 looks), world + themes (5 themes), hud
    ui/       puzzle.js (DOM overlay), menus.js
tools/                   build_sprites.py, chroma.py, screenshot/gallery/preview scripts (need `npm i canvas`)
tests_js/                Node tests        apps/game/tests/   Django tests
```
Movement and combat never touch the network. Django is called for: new/continue, puzzle open/answer, checkpoints, boss/final start/abort/death/victory.

## Tests
```powershell
python manage.py test        # backend
node --test                  # Node 20+; browser-side logic. `npm i jsdom` adds the DOM/menus tests (skipped otherwise)
```
Last run in the build environment: **83 Django tests OK; 76 Node tests OK** (with jsdom).
Covered: all four ciphers (incl. the classic Playfair textbook vector); all 12 puzzles over hundreds of seeds (unambiguous examples, unique keys, no answer leaks);
rewards/attempts/region order/final unlock/endings/completion % over the real HTTP API with CSRF; boss tokens; halving rule; jump and sword physics; ability timing, magnitude, exact
durations (5 s + 10 s), cleanup; every boss attack finishing; a god-mode bot winning every fight (and the server's minimum fight time being below the fastest honest win — this found and fixed a Playfair threshold);
a runner bot crossing every region with the real physics; static reachability of every puzzle/platform; a bot striking crystals with the real sword to reach exactly the answers the Python server accepts;
the puzzle overlay and menus in jsdom against the real rendered template.

## Verified vs. not verified (honest status)
**Verified by execution:** everything listed under Tests; a live `runserver` serving all 29 JS modules, CSS and sprites; frames of every region, boss and the knight rendered with real `node-canvas` and inspected as images.

**NOT verified:** play in a real browser by a human — input *feel*, jump/attack timing, **difficulty and fairness** of every boss (the bot ignores damage; I never fought them), whether the strike counts feel tedious,
the new regions' pacing; **audio was never heard**; performance on your machine; Windows setup (written for, not run on, Windows); the layouts of regions 2–4 are checked only for reachability, not fun.
Expect tuning after your first play session — numbers live in `apps/game/config.py` and the JS constants.

## Known limitations
Art and audio are procedural/synthesised (consistent, not hand-drawn). One generic enemy tier (crawlers/wisps) in the regions. No gamepad/mobile controls. The final court has one glyph-rest and no puzzles.
Optional puzzles give lore only. The knight has no run animation of its own (the walk is sped up) and no respawn animation (fade-in).
