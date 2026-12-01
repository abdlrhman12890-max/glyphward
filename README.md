# Glyphward

A 2D cipher-themed action platformer in plain JavaScript. No build step, no dependencies.

Play it: https://glyphward.pythonanywhere.com

## Story
Zayd, a robed swordsman, crosses zones themed on classical ciphers (Caesar, multiplicative, affine, Playfair) and faces a boss in each, ending with the Cipher Sovereign. Each zone has a gate that needs a cipher solved.

## Features
- Sword combat with four-way strikes, bosses with telegraphed attacks
- Cipher puzzles and a cellar with guards
- English and Arabic, one language at a time
- Touch controls for phones
- Steady, bass-heavy minor-key music

## Run locally
    python3 -m http.server 8000
Open http://localhost:8000

## Layout
- index.html: entry point
- api_config.json: boss, player and puzzle balance data
- static/game/js, css: game code and styles
- static/game/art, sprites, audio: art and sound
- assets/: extra images and video
- docs/ideas/: design notes
- DEVLOG.md: development log
