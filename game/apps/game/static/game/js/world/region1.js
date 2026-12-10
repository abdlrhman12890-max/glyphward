import { TileMap, T, TILE } from '../engine/tilemap.js';

// Region One: The Rotunda of Turning Glyphs - a three-floor palace.
//   Gallery   (lofts, rows 6-12)   : climbs and rewards above the hall
//   Main Hall (floor row 14)       : the spine - Court, Hall of the First Turning, Vestibule, Gauntlet, Arena
//   Undercroft (floor row 30)      : two cisterns reached by drop-shafts; each climbs back out by ledges
// 109 x 36 tiles. Arena geometry is unchanged. Zone 1 has no cipher puzzles beyond the one
// mandatory Grand Gate: every other puzzle is physics (blocks, levers, sigils, twin rings).
export const COLS = 109, ROWS = 17, Z1_ROWS = 36;       // ROWS stays 17: the flat regions 2-4 build from it
export const GROUND_ROW = 14, UNDER_ROW = 30;
export const FLOOR_Y = GROUND_ROW * TILE;                 // 448
export const UNDER_Y = UNDER_ROW * TILE;                  // 960
export const ARENA = { col0: 79, cols: 30, barrierCol: 78 };
export const GATE_COLS = [58, 61];            // 4 tiles = 128 px, matching the drawn door

const px = (col) => (col + 0.5) * TILE;

// Zone 1 puzzle layout, shared by the map builder, the renderer (rooms) and the tests.
export const Z1_ROOMS = [
  { id: 'cistern_w', c0: 3, r0: 22, c1: 39, r1: 29 }, { id: 'shaft_w', c0: 16, r0: 14, c1: 18, r1: 21 },
  { id: 'cistern_e', c0: 41, r0: 22, c1: 62, r1: 29 }, { id: 'shaft_e', c0: 44, r0: 14, c1: 46, r1: 21 },
  // the Cellar (below the west cistern): hatch, narrow passage, locked guard room, annex with the wrecked robot
  { id: 'cellar_pit', c0: 6, r0: 30, c1: 8, r1: 34 }, { id: 'cellar_pass', c0: 9, r0: 32, c1: 13, r1: 34 },
  { id: 'cellar_room', c0: 14, r0: 31, c1: 27, r1: 34 }, { id: 'cellar_annex', c0: 28, r0: 31, c1: 36, r1: 34 },
];

// A drop-shaft with alternating one-way ledges: every hop is 2 rows (64 px) up, so the climb back is always possible.
function shaft(map, c0, c1, bottomFloorRow, topFloorRow) {
  map.fill(c0, topFloorRow, c1, bottomFloorRow - 1, T.AIR);
  let left = false;
  for (let r = bottomFloorRow - 2; r >= topFloorRow + 2; r -= 2) { map.set(left ? c0 : c1, r, T.ONEWAY); left = !left; }
}

// Block-step puzzle: shove the stone block (needs the extended blade) against the ledge face, climb it,
// strike the sigil on the ledge, and the neighbouring gate opens. A stair on the far side lets you climb
// back, so neither side of the ledge is ever a pocket.
function blockStep(map, objs, o) {
  const f = o.floorRow, y = f * TILE;
  map.fill(o.ledge[0], f - 4, o.ledge[1], f - 1, T.SOLID);                    // 4 tiles = 128 px: more than a jump
  map.fill(o.gate[0], o.gateTop, o.gate[1], f - 1, T.GATE);
  map.fill(o.gate[1] + 1, f - 2, o.gate[1] + 2, f - 2, T.ONEWAY);              // return stair on the far side
  const bx = (o.ledge[0] + o.ledge[1] + 1) / 2 * TILE;
  objs.push({ id: o.id + '_block', type: 'block', name: 'Stone Block', x: px(o.blockCol) + 8, y },
    { id: o.id + '_handle', type: 'handle', name: 'Reset Lever', x: px(o.handleCol), y, target: o.id + '_block' },
    { id: o.id + '_button', type: 'button', name: 'The High Sigil', x: bx, y: (f - 4) * TILE - 20, opens: o.id + '_gate' },
    { id: o.id + '_gate', type: 'hallgate', name: o.gateName, x: (o.gate[0] + o.gate[1] + 1) / 2 * TILE, y,
      rect: { c0: o.gate[0], r0: o.gateTop, c1: o.gate[1], r1: f - 1 } });
}

export function buildRegion1() {
  const map = new TileMap(COLS, Z1_ROWS);
  map.fill(0, 0, COLS - 1, Z1_ROWS - 1, T.SOLID);
  map.fill(2, 2, COLS - 3, GROUND_ROW - 1, T.AIR);                  // the main hall: one tall room, walls and ceiling kept
  // ---- Main Hall furniture
  map.fill(8, 12, 9, 12, T.ONEWAY);                                  // practice ledge
  map.fill(11, 10, 12, 10, T.ONEWAY); map.fill(5, 8, 10, 8, T.ONEWAY);   // Court loft stair, then the loft itself
  map.fill(49, 12, 50, 12, T.ONEWAY); map.fill(52, 10, 53, 10, T.ONEWAY); map.fill(55, 8, 57, 8, T.ONEWAY);   // Vestibule loft stair + loft
  // ---- Shafts down to the Undercroft (3 wide: a jump crosses them, a drop enters them)
  for (const r of Z1_ROOMS) if (r.id.startsWith('cistern')) map.fill(r.c0, r.r0, r.c1, r.r1, T.AIR);
  shaft(map, 16, 18, UNDER_ROW, GROUND_ROW);
  shaft(map, 44, 46, UNDER_ROW, GROUND_ROW);
  // ---- The Cellar: a hatch in the west cistern floor, a narrow passage, a guard room that locks, a door, the wrecked robot
  map.fill(6, 30, 8, 34, T.AIR);                                    // hatch shaft (landing floor is row 35)
  map.set(8, 33, T.ONEWAY); map.set(6, 31, T.ONEWAY);               // ledge-stair back up (every hop 2 rows)
  map.fill(9, 32, 13, 34, T.AIR);                                   // narrow passage
  map.fill(14, 31, 27, 34, T.AIR);                                  // guard room (the lock gate at col 13 closes behind you)
  map.fill(28, 31, 29, 34, T.GATE);                                 // door, opens when the room is cleared
  map.fill(30, 31, 36, 34, T.AIR);                                  // annex
  // ---- Puzzle 1 (Hall of the First Turning): block step, gate g1 at cols 34-35
  const objects = [];
  blockStep(map, objects, { id: 'puz1', floorRow: GROUND_ROW, blockCol: 23, handleCol: 20, ledge: [32, 33], gate: [34, 35], gateTop: 2, gateName: 'Gate of the First Turning' });
  // ---- Cistern West (U1) and East (U2): same lesson, one puzzle per room, a vault with a Glyph Shard behind each gate
  blockStep(map, objects, { id: 'puz3', floorRow: UNDER_ROW, blockCol: 24, handleCol: 21, ledge: [33, 34], gate: [35, 36], gateTop: 22, gateName: 'Cistern Sluice' });
  blockStep(map, objects, { id: 'puz4', floorRow: UNDER_ROW, blockCol: 50, handleCol: 48, ledge: [55, 56], gate: [57, 58], gateTop: 22, gateName: 'Vault Sluice' });
  // ---- Portal Gauntlet (physics puzzle 2), unchanged geometry
  map.fill(66, GROUND_ROW, 68, GROUND_ROW + 1, T.AIR);               // drop pit (3 wide, 2 deep), portal A at its floor
  map.fill(63, 11, 65, 11, T.ONEWAY);                                // ledge above the pit: height = speed
  map.fill(69, 8, 69, 13, T.SOLID);                                  // fling pillar, portal B on its right face
  map.fill(70, GROUND_ROW, 74, GROUND_ROW + 1, T.AIR);               // the 5-wide gap (160px > max jump range)
  map.fill(76, 10, 77, 13, T.SOLID);                                 // high ledge: climbable only from the seated block
  map.set(72, 15, T.ONEWAY); map.set(73, 14, T.ONEWAY);               // two low steps in the gap: with the block seated, the gap is never a pit you cannot leave
  map.set(71, 11, T.ONEWAY); map.set(70, 9, T.ONEWAY);               // way back west from the seated block: two one-way steps up the pillar's far face (never in the fling's path)
  map.fill(GATE_COLS[0], 2, GATE_COLS[1], GROUND_ROW - 1, T.GATE);   // the sealed gate
  // arena: its floor row, ceiling and walls are the solid fill above

  const arena = { x0: ARENA.col0 * TILE, width: ARENA.cols * TILE, floorY: FLOOR_Y, ceilY: 2 * TILE };

  objects.push(
    { id: 'caesar_start', type: 'checkpoint', name: 'The Waking Glyph', x: px(4), y: FLOOR_Y },
    { id: 'caesar_mid', type: 'checkpoint', name: 'Bronze Landing', x: px(40), y: FLOOR_Y },
    { id: 'caesar_threshold', type: 'checkpoint', name: 'Threshold of Shifts', x: px(63), y: FLOOR_Y },

    { id: 'sign_welcome', type: 'sign', name: 'Weathered Sign', x: px(6), y: FLOOR_Y,
      text: 'GLYPHWARD. A / D to walk, Space to jump, J to strike, E to examine. Rest at a glowing glyph with E to mark your path and recover. Press N for the palace map, R if you ever feel stuck.' },
    { id: 'sign_shift', type: 'sign', name: 'Carved Lesson', x: px(13), y: FLOOR_Y,
      text: 'The Rotunda turns, and so do its letters. A Caesar cipher moves every letter the SAME distance along the alphabet. With a shift of 3, A becomes D \u2014 and X wraps around to A.' },
    { id: 'sign_loft', type: 'sign', name: 'Loft Inscription', x: px(7), y: 8 * TILE,
      text: 'The palace has three floors: lofts above, the hall between, and cisterns below. Every shaft you fall down has a ledge-stair back up. Nothing here traps those who look carefully.' },
    { id: 'sign_hall', type: 'sign', name: 'Pilgrim\u2019s Marker', x: px(21), y: FLOOR_Y,
      text: 'The Gate of the First Turning is sealed. A stone block waits in the hall. Shove it against the high ledge with an extended blade, climb it, and strike the High Sigil. The lever resets the block.' },
    { id: 'sign_cistern', type: 'sign', name: 'Cistern Inscription', x: px(10), y: UNDER_Y,
      text: 'The cisterns drained long ago. Stone blocks, sigils and sluices remain. Each sluice guards a Glyph Shard.' },
    { id: 'sign_seals', type: 'sign', name: 'Seal Inscription', x: px(48), y: FLOOR_Y,
      text: 'The Grand Gate before the sealed door is the one seal you MUST break. Its banner-clues restate every rule a Caesar shift teaches.' },
    { id: 'sign_gate', type: 'sign', name: 'Gate Inscription', x: px(56), y: FLOOR_Y,
      text: 'The gate answers only to those who understand the turning. If it stays shut, a seal remains unbroken.' },
    { id: 'sign_warden', type: 'sign', name: 'Warning Glyphs', x: 2464, y: 10 * TILE,
      text: 'The Warden is armored while it attacks. When it falls and its core glows, strike. Rest at the glyph behind you if you fall.' },

    { id: 'grand_gate', type: 'puzzle', name: 'The Grand Gate', x: px(54), y: FLOOR_Y, mandatory: true },


    { id: 'sign_portal', type: 'sign', name: 'Bound-Ring Inscription', x: px(62) + 16, y: FLOOR_Y,
      text: 'Twin rings bind the rotunda\u2019s halls. What enters one leaves its twin at the SAME speed it fell. Height is speed. Speed is distance.' },
    { id: 'portal_a', type: 'portal', name: 'Low Ring', x: 2160, y: 16 * TILE, flat: true,
      rx: 2136, ry: 16 * TILE - 18, rw: 84, rh: 22, pair: 'portal_b', hue: 'teal' },
    { id: 'portal_b', type: 'portal', name: 'High Ring', x: 70 * TILE, y: 380, flat: false,
      rx: 70 * TILE - 4, ry: 352, rw: 22, rh: 56, pair: 'portal_a', hue: 'amber', nx: 1, ny: 0 },
    { id: 'puz2_block', type: 'block', name: 'Stone Block', x: 2060, y: 11 * TILE, w: 52 },
    { id: 'puz2_handle', type: 'handle', name: 'Reset Lever', x: px(64) + 10, y: FLOOR_Y, target: 'puz2_block' },


    // ---- Zone 1 side missions (see game/missions.js)
    { id: 'm1_a', type: 'mpick', mission: 'm1', idx: 0, name: 'City Relic', x: px(4), y: UNDER_Y },
    { id: 'm1_b', type: 'mpick', mission: 'm1', idx: 1, name: 'City Relic', x: px(28), y: UNDER_Y },
    { id: 'm1_c', type: 'mpick', mission: 'm1', idx: 2, name: 'City Relic', x: px(52), y: UNDER_Y },
    { id: 'm2_a', type: 'letter', mission: 'm2', idx: 0, name: 'Pilgrim Letter', prompt: 'Read the letter', x: px(8), y: 8 * TILE },
    { id: 'm2_b', type: 'letter', mission: 'm2', idx: 1, name: 'Pilgrim Letter', prompt: 'Read the letter', x: px(53), y: 10 * TILE },
    { id: 'm2_c', type: 'letter', mission: 'm2', idx: 2, name: 'Pilgrim Letter', prompt: 'Read the letter', x: px(37), y: UNDER_Y },
    { id: 'm4_bot', type: 'mbot', mission: 'm4', name: 'Broken Robot', prompt: 'Talk to the robot', x: px(33), y: 35 * TILE },
    { id: 'm4_key', type: 'mpick', mission: 'm4', name: 'Valve Key', x: px(20), y: UNDER_Y },

    // Glyph Shards: rewards for climbing (lofts) and for solving the sluice puzzles (vaults)
    { id: 'shard_court', type: 'shard', name: 'Glyph Shard', x: px(6), y: 8 * TILE },
    { id: 'shard_vestibule', type: 'shard', name: 'Glyph Shard', x: px(56), y: 8 * TILE },
    { id: 'shard_vault_w', type: 'shard', name: 'Glyph Shard', x: px(38), y: UNDER_Y },
    { id: 'shard_vault_e', type: 'shard', name: 'Glyph Shard', x: px(61), y: UNDER_Y },

    { id: 'caesar_gate', type: 'gate', name: 'Gate of Shifts', x: ((GATE_COLS[0] + GATE_COLS[1] + 1) / 2) * TILE, y: FLOOR_Y },
    { id: 'caesar_exit', type: 'exit', name: 'Orrery Door', x: px(104), y: FLOOR_Y, hidden: true },
  );

  // Small clockwork guards (patrol, telegraph, lunge). One or two per room, never beside a checkpoint or a puzzle prop.
  const enemies = [
    { type: 'robot', x: px(12), y: UNDER_Y, minX: 10 * TILE, maxX: 15 * TILE },
    { type: 'robot', x: px(28), y: UNDER_Y, minX: 26 * TILE, maxX: 32 * TILE },
    { type: 'robot', x: px(52), y: FLOOR_Y, minX: 47 * TILE, maxX: 56 * TILE },
    { type: 'robot', x: px(42), y: UNDER_Y, minX: 41 * TILE, maxX: 43 * TILE + 24 },
  ];

  return { id: 'caesar', theme: 'caesar', name: 'The Rotunda of Turning Glyphs', map, arena, objects, enemies, boss: { triggerX: (ARENA.col0 + 3) * TILE },
           barrierCol: ARENA.barrierCol, gateCols: GATE_COLS, rooms: Z1_ROOMS };
}
