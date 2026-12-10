import { TileMap, T, TILE } from '../engine/tilemap.js';
import { FLOOR_Y, GROUND_ROW, UNDER_ROW, UNDER_Y } from './region1.js';

// Region Two: The Furnace of Products - a three-floor forge.
//   Gantries (rows 4-9)  : ledges above the hall, reached only by steam vents
//   Main Hall (row 14)   : Cold Forge, Bellows Pit, Chimney, Furnace Gate, Bellows Run, Arena
//   Slag Cellar (row 30) : one cistern reached by a drop-shaft; a vault whose sluice opens from a vent-only ledge
// Traversal: STEAM VENTS. Stepping on one launches the knight (see Level.updateVents): standing gives ~4 tiles, a run-up ~8.
// 120 x 36 tiles. The cipher part is ONE short one-word gate (furnace_gate); everything else is physics.
export const Z2_COLS = 120, Z2_ROWS = 36;
export const Z2_ARENA = { col0: 90, cols: 30, barrierCol: 89 };
export const Z2_GATE_COLS = [70, 73];
export const Z2_ROOMS = [{ id: 'cellar', c0: 33, r0: 22, c1: 75, r1: 29 }, { id: 'shaft', c0: 41, r0: 14, c1: 43, r1: 21 }];

const px = (col) => (col + 0.5) * TILE;

function shaft(map, c0, c1, bottomFloorRow, topFloorRow) {      // alternating one-way ledges, each hop 2 rows (64 px): the way back up is always there
  map.fill(c0, topFloorRow, c1, bottomFloorRow - 1, T.AIR);
  let left = false;
  for (let r = bottomFloorRow - 2; r >= topFloorRow + 2; r -= 2) { map.set(left ? c0 : c1, r, T.ONEWAY); left = !left; }
}

export function buildRegion2() {
  const COLS = Z2_COLS, map = new TileMap(COLS, Z2_ROWS), A = Z2_ARENA;
  map.fill(0, 0, COLS - 1, Z2_ROWS - 1, T.SOLID);
  map.fill(2, 2, COLS - 3, GROUND_ROW - 1, T.AIR);
  for (const r of Z2_ROOMS) if (r.id === 'cellar') map.fill(r.c0, r.r0, r.c1, r.r1, T.AIR);
  shaft(map, 41, 43, UNDER_ROW, GROUND_ROW);
  // Cold Forge: a vent and a high gantry (needs a run-up: 6 tiles of height)
  map.fill(14, 8, 18, 8, T.ONEWAY);
  // Bellows Pit: 6 wide (a plain jump cannot cross it), 2 deep so you can climb out; vent on the lip
  map.fill(25, GROUND_ROW, 30, GROUND_ROW + 1, T.AIR);
  // Chimney: floor vent -> middle gantry (row 8) -> vent on it -> top gantry (row 4) with the Furnace Sigil
  map.fill(52, 8, 55, 8, T.ONEWAY);
  map.fill(57, 4, 61, 4, T.ONEWAY);
  // Bellows Run before the arena: 6-wide pit, vent on the lip
  map.fill(78, GROUND_ROW, 83, GROUND_ROW + 1, T.AIR);
  map.fill(Z2_GATE_COLS[0], 2, Z2_GATE_COLS[1], GROUND_ROW - 1, T.GATE);
  // hall gate (the chimney's reward) and cellar vault
  map.fill(63, 2, 64, GROUND_ROW - 1, T.GATE);
  map.fill(70, 22, 71, 29, T.GATE);
  // Cellar: a 6-tile gantry to the vault sigil
  map.fill(58, 24, 62, 24, T.ONEWAY);

  const arena = { x0: A.col0 * TILE, width: A.cols * TILE, floorY: FLOOR_Y, ceilY: 2 * TILE };
  const F = FLOOR_Y, U = UNDER_Y;
  const objects = [
    { id: 'multiplicative_start', type: 'checkpoint', name: 'The Cold Furnace', x: px(4), y: F },
    { id: 'multiplicative_mid', type: 'checkpoint', name: 'Factor Landing', x: px(47), y: F },
    { id: 'multiplicative_threshold', type: 'checkpoint', name: 'Threshold of Products', x: px(75), y: F },

    { id: 'sign_z2_welcome', type: 'sign', name: 'Furnace Plaque', x: px(7), y: F,
      text: 'The Furnace of Products. Steam vents launch you when you step on them. Standing on one gives a small hop; RUN onto it for the big launch. Steer in the air with A / D.' },
    { id: 'sign_z2_loft', type: 'sign', name: 'Gantry Marker', x: px(15), y: 8 * TILE,
      text: 'Gantries hang above the hall. The cold forge keeps its glowing shards up here.' },
    { id: 'sign_z2_pit', type: 'sign', name: 'Bellows Pit', x: px(22), y: F,
      text: 'Too wide to jump. A vent on the lip throws you across, but only if you hit it at a run.' },
    { id: 'sign_z2_crawler', type: 'sign', name: 'Smith\u2019s Warning', x: px(33), y: F,
      text: 'Ember Crawlers curl up and roll when you come near, and the shell is armored. Wait for it to open, then strike.' },
    { id: 'sign_z2_cellar', type: 'sign', name: 'Slag Cellar', x: px(36), y: U,
      text: 'The cellar below keeps a sealed vault. Its sigil is on a high gantry: take the vent at a run.' },
    { id: 'sign_z2_chimney', type: 'sign', name: 'Chimney Marker', x: px(48), y: F,
      text: 'Chimney: vent, gantry, vent, top gantry. The Furnace Sigil on top opens the hall gate. Strike it with your blade.' },
    { id: 'sign_z2_gate', type: 'sign', name: 'Seal Inscription', x: px(66), y: F,
      text: 'The Furnace Gate answers to one word. The smith left one example: a word, then the same word sealed.' },
    { id: 'sign_z2_bats', type: 'sign', name: 'Smith\u2019s Warning', x: px(76) - 40, y: F,
      text: 'Slag Bats glow red, then dive. Step aside, then strike.' },
    { id: 'sign_z2_boss', type: 'sign', name: 'Warning Glyphs', x: px(86), y: F,
      text: 'Algol, the Product Engine, hits hard and fast. Red lanes mark where its hammer and pillars fall. Its core glows when it is open.' },

    { id: 'furnace_gate', type: 'puzzle', name: 'The Furnace Gate', x: px(67), y: F, mandatory: true },

    { id: 'vent_z2_1', type: 'vent', name: 'Steam Vent', x: px(11), y: F },
    { id: 'vent_z2_2', type: 'vent', name: 'Steam Vent', x: px(24), y: F },
    { id: 'vent_z2_3', type: 'vent', name: 'Steam Vent', x: px(50), y: F },
    { id: 'vent_z2_4', type: 'vent', name: 'Steam Vent', x: px(55), y: 8 * TILE },
    { id: 'vent_z2_5', type: 'vent', name: 'Steam Vent', x: px(77), y: F },
    { id: 'vent_z2_6', type: 'vent', name: 'Steam Vent', x: px(55), y: U },

    { id: 'furn1_button', type: 'button', name: 'The Furnace Sigil', x: px(60), y: 4 * TILE - 22, opens: 'furn1_gate' },
    { id: 'furn1_gate', type: 'hallgate', name: 'Chimney Gate', x: 64 * TILE, y: F, rect: { c0: 63, r0: 2, c1: 64, r1: GROUND_ROW - 1 },
      hint: 'Sealed. Ride the vents up the chimney and strike the Furnace Sigil on the top gantry. Run onto the first vent.', hudHint: 'strike the Furnace Sigil atop the chimney' },
    { id: 'furn2_button', type: 'button', name: 'The Vault Sigil', x: px(60), y: 24 * TILE - 22, opens: 'furn2_gate' },
    { id: 'furn2_gate', type: 'hallgate', name: 'Vault Sluice', x: 71 * TILE, y: U, rect: { c0: 70, r0: 22, c1: 71, r1: 29 },
      hint: 'Sealed. Run onto the cellar vent to reach the high gantry and strike the Vault Sigil.', hudHint: 'strike the Vault Sigil on the cellar gantry' },

    { id: 'shard_z2_loft', type: 'shard', name: 'Glyph Shard', x: px(16), y: 8 * TILE },
    { id: 'shard_z2_top', type: 'shard', name: 'Glyph Shard', x: px(58), y: 4 * TILE },
    { id: 'shard_z2_vault', type: 'shard', name: 'Glyph Shard', x: px(73), y: U },

    { id: 'multiplicative_gate', type: 'gate', name: 'Furnace Gate Door', x: ((Z2_GATE_COLS[0] + Z2_GATE_COLS[1] + 1) / 2) * TILE, y: F },
    { id: 'multiplicative_exit', type: 'exit', name: 'Way Onward', x: px(A.col0 + 26), y: F, hidden: true },
  ];

  const enemies = [
    { type: 'ember', x: px(36), y: F, minX: 32 * TILE, maxX: 39 * TILE },
    { type: 'ember', x: px(58), y: F, minX: 53 * TILE, maxX: 62 * TILE },
    { type: 'bat', x: px(34), y: 8 * TILE },
    { type: 'bat', x: px(87), y: 7 * TILE },
    { type: 'ember', x: px(38), y: U, minX: 35 * TILE, maxX: 41 * TILE },
    { type: 'ember', x: px(66), y: U, minX: 64 * TILE, maxX: 69 * TILE },
    { type: 'bat', x: px(50), y: 26 * TILE },
  ];

  return { id: 'multiplicative', theme: 'multiplicative', name: 'The Furnace of Products', map, arena, objects, enemies,
           boss: { triggerX: (A.col0 + 3) * TILE }, barrierCol: A.barrierCol, gateCols: Z2_GATE_COLS, rooms: Z2_ROOMS };
}
