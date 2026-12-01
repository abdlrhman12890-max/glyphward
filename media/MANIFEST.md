# Glyphward media archive

Curated source material for the game, collected during development. The playable game and its final in-game assets live in the repo root (see README.md). Live site: https://glyphward.pythonanywhere.com

## What's here

- `art/sheets/` - final sprite sheets (hero, Algol, warden, ember, bat, floater, aura, tour)
- `art/backgrounds/` - parallax layers, zone backdrops, intro scenes, palace layout, map
- `art/characters/` - NPC and enemy art, keyed boss greens, enemy reference frames
- `art/concepts/` - boss concepts, zone concepts, design explorations
- `art/refs/` - reference stills used to steer generation
- `art/stills/` - 1254x1254 generation stills (image-to-video sources)
- `art/screenshots/` - desktop/mobile play screenshots and live-site captures
- `clips/gameplay/` - full runs and playthrough recordings (zone 1, zone 2, boss fights)
- `clips/cutscenes/` - intro cinematic and engine cutscene versions
- `clips/boss-algol/` - Algol boss animation masters
- `clips/boss-warden/` - warden/clock-tower boss animation masters and fight shots
- `clips/ship-mizar/` - Mizar ship boss animation masters
- `clips/enemies/` - robot, bat, ember, floater clip masters (flow/)
- `clips/character-refs/` - hero character animation reference generations
- `clips/masters/` - original per-clip generation downloads (vidN.mp4)
- `clips/audio-previews/` - music generation preview videos
- `audio/` - music masters: zone/boss themes in versions (z2_music*, music_v1-v3, old_z2_music), sfx_preview, voice lines (Zayd, speech takes)

## Skipped on purpose (exist locally, not in the repo)

- Raw PNG frame extraction sets (~1.7GB total): the mp4s here are the masters, the deployed webp sheets in `static/game/sprites/clips/` are the finals. Frames are intermediates and can be re-extracted from the masters.
- Rejected experiments (cutout approach, old robot attack takes), the Godot prototype, build scripts, QA screenshots, and old project archives (superseded by this repo).

Everything here is user-generated game content: no credentials, no personal contact data.
