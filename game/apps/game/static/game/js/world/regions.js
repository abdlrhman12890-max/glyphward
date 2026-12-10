import { TileMap, T, TILE } from '../engine/tilemap.js';
import { buildRegion1, FLOOR_Y, ROWS } from './region1.js';
import { buildRegion2 } from './region2.js';

// Region layouts are described as data and built by one function, so every region has the same guarantees:
//  * pits are at most 4 tiles wide, blocks at most 2 tiles tall (always jumpable);
//  * each puzzle has 12 free tiles of flat floor to its left (that is where its crystals stand) and no enemies there;
//  * the main path never needs the optional platforms.
const px = (col) => (col + 0.5) * TILE;
const ARENA_COLS = 30;

function stairs(x) {      // a rising/falling stair of one-way platforms around column x (top platform at row 8)
  return [[x - 11, 12, x - 9], [x - 6, 10, x - 4], [x - 1, 8, x + 1], [x + 5, 10, x + 7], [x + 9, 12, x + 10]];
}

export function buildFromSpec(sp) {
  const cols = sp.arena0 + ARENA_COLS + 2;
  const map = new TileMap(cols, ROWS);
  map.fill(0, 14, cols - 1, ROWS - 1, T.SOLID); map.fill(0, 0, cols - 1, 1, T.SOLID);
  map.fill(0, 0, 1, ROWS - 1, T.SOLID); map.fill(cols - 2, 0, cols - 1, ROWS - 1, T.SOLID);
  for (const [a, b] of sp.pits) map.fill(a, 14, b, ROWS - 1, T.AIR);
  map.fill(10, 12, 13, 12, T.ONEWAY);
  for (const [a, r, b] of stairs(sp.optional.col)) map.fill(a, r, b, r, T.ONEWAY);
  for (const [a, r0, b, r1] of sp.blocks) map.fill(a, r0, b, r1, T.SOLID);
  map.fill(sp.gate[0], 2, sp.gate[1], 13, T.GATE);
  const id = sp.id, F = FLOOR_Y;
  const objects = [
    { id: `${id}_start`, type: 'checkpoint', name: '', x: px(4), y: F },
    { id: `${id}_mid`, type: 'checkpoint', name: '', x: px(sp.mid), y: F },
    { id: `${id}_threshold`, type: 'checkpoint', name: '', x: px(sp.gate[1] + 4), y: F },
    ...sp.signs.map(([col, name, text], i) => ({ id: `sign_${id}_${i}`, type: 'sign', name, x: px(col), y: F, text })),
    { id: sp.puzzles[0], type: 'puzzle', name: '', x: px(sp.p1), y: F, mandatory: true },
    { id: sp.puzzles[1], type: 'puzzle', name: '', x: px(sp.p2), y: F, mandatory: true },
    { id: sp.optional.id, type: 'puzzle', name: '', x: px(sp.optional.col), y: 8 * TILE, mandatory: false },
    { id: `${id}_gate`, type: 'gate', name: 'The Gate', x: ((sp.gate[0] + sp.gate[1] + 1) / 2) * TILE, y: F },
    { id: `${id}_exit`, type: 'exit', name: 'Way Onward', x: px(sp.arena0 + 26), y: F, hidden: true },
  ];
  return { id, theme: sp.theme, name: sp.name, map, arena: { x0: sp.arena0 * TILE, width: ARENA_COLS * TILE, floorY: F, ceilY: 2 * TILE },
    objects, enemies: sp.enemies.map((e) => ({ ...e, x: px(e.col), y: e.y ?? F, minX: e.min * TILE, maxX: e.max * TILE })),
    boss: { triggerX: (sp.arena0 + 3) * TILE }, barrierCol: sp.arena0 - 1, gateCols: sp.gate };
}

const SPECS = {
  multiplicative: {
    id: 'multiplicative', theme: 'multiplicative', name: 'The Furnace of Products', arena0: 126, gate: [112, 115],
    pits: [[38, 41], [74, 77]], blocks: [[104, 12, 105, 13]], p1: 26, p2: 96, mid: 82,
    puzzles: ['product_plate', 'factor_altar'], optional: { id: 'zero_trap', col: 56 },
    signs: [[8, 'Furnace Plaque', 'Here numbers burn, and letters are numbers: A=0, B=1 \u2026 Z=25. A multiplication cipher multiplies each by one KEY and keeps the remainder after dividing by 26.'],
            [16, 'Carved Lesson', 'Only keys that share no factor with 26 are safe: 3, 5, 7, 9, 11, 15, 17, 19, 21, 23, 25. To undo \u00d73 you multiply by 9, because 3 \u00d7 9 = 27 = 1 (mod 26).'],
            [36, 'Pilgrim\u2019s Marker', 'The floating steps lead to a plate that explains why some keys are forbidden. Not required, but it remembers.'],
            [68, 'Seal Inscription', 'Two seals bind the Furnace Gate: the Product Plate and the Factor Altar. Strike a crystal from the LEFT to multiply, from the RIGHT to undo.'],
            [108, 'Gate Inscription', 'If the gate stays shut, a seal remains unbroken.'],
            [121, 'Warning Glyphs', 'Mulciber multiplies by a fixed key you can read on its brow. Its wrath GROWS the longer the fight lasts. Strike when the core glows.']],
    enemies: [{ type: 'crawler', col: 32, min: 29, max: 36 }, { type: 'crawler', col: 52, min: 44, max: 62 }, { type: 'crawler', col: 106, min: 100, max: 110 },
              { type: 'floater', col: 20, y: 330 }, { type: 'floater', col: 60, y: 340 }, { type: 'floater', col: 90, y: 330 }, { type: 'floater', col: 104, y: 320 }] },
  affine: {
    id: 'affine', theme: 'affine', name: 'The Twin Gear Halls', arena0: 130, gate: [116, 119],
    pits: [[36, 39], [70, 73]], blocks: [[60, 12, 61, 13]], p1: 24, p2: 100, mid: 78,
    puzzles: ['twin_gears', 'key_forge'], optional: { id: 'order_matters', col: 54 },
    signs: [[8, 'Gear Plaque', 'Two gears turn together. The affine cipher first MULTIPLIES a letter\u2019s number by a, then ADDS b, keeping the remainder mod 26.'],
            [16, 'Carved Lesson', 'E(x) = a\u00b7x + b. To undo it, run the gears backward in reverse order: subtract b, then multiply by the inverse of a.'],
            [36, 'Pilgrim\u2019s Marker', 'A hidden gear above remembers why order matters.'],
            [66, 'Seal Inscription', 'The Twin Gears and the Key Forge bind this gate. At the forge you must find BOTH numbers a and b.'],
            [112, 'Gate Inscription', 'If the gate stays shut, a seal remains unbroken.'],
            [125, 'Warning Glyphs', 'Gemina stops time to tempt you; you can do the same. When it is frozen, strike! Then it moves again, but for a while every blow still lands.']],
    enemies: [{ type: 'crawler', col: 32, min: 29, max: 35 }, { type: 'crawler', col: 52, min: 43, max: 64 }, { type: 'crawler', col: 66, min: 64, max: 69 }, { type: 'crawler', col: 110, min: 104, max: 114 },
              { type: 'floater', col: 20, y: 330 }, { type: 'floater', col: 56, y: 340 }, { type: 'floater', col: 88, y: 330 }, { type: 'floater', col: 108, y: 320 }] },
  playfair: {
    id: 'playfair', theme: 'playfair', name: 'The Grid Cloister', arena0: 122, gate: [108, 111],
    pits: [[40, 43], [76, 79]], blocks: [[100, 12, 101, 13]], p1: 22, p2: 92, mid: 84,
    puzzles: ['grid_oracle', 'pair_seal'], optional: { id: 'repeat_rule', col: 58 },
    signs: [[8, 'Cloister Plaque', 'The Playfair cipher encrypts letters in PAIRS using a 5\u00d75 square. I and J share one cell. Find both letters in the square.'],
            [16, 'Carved Lesson', 'Same row: take the letter to the right. Same column: take the letter below. Otherwise form a rectangle and take the other two corners in your own row.'],
            [38, 'Pilgrim\u2019s Marker', 'Up the stair a tablet explains what to do with twin letters.'],
            [70, 'Seal Inscription', 'The Grid Oracle and the Pair Seal bind this gate. You will click letters on the key square.'],
            [104, 'Gate Inscription', 'If the gate stays shut, a seal remains unbroken.'],
            [117, 'Warning Glyphs', 'Quadrix mends itself \u2014 but only while it channels. Break the channel with a blow. Beware the paired columns.']],
    enemies: [{ type: 'crawler', col: 32, min: 28, max: 38 }, { type: 'crawler', col: 56, min: 46, max: 68 }, { type: 'crawler', col: 74, min: 72, max: 75 }, { type: 'crawler', col: 102, min: 96, max: 106 },
              { type: 'floater', col: 20, y: 330 }, { type: 'floater', col: 60, y: 340 }, { type: 'floater', col: 90, y: 330 }, { type: 'floater', col: 106, y: 320 }] },
};

// The Sovereign's Court: a short antechamber with one glyph-rest, then the 30-tile arena.
export function buildFinal() {
  const cols = 40, map = new TileMap(cols, ROWS), F = FLOOR_Y;
  map.fill(0, 14, cols - 1, ROWS - 1, T.SOLID); map.fill(0, 0, cols - 1, 1, T.SOLID);
  map.fill(0, 0, 1, ROWS - 1, T.SOLID); map.fill(cols - 2, 0, cols - 1, ROWS - 1, T.SOLID);
  const objects = [
    { id: 'final_start', type: 'checkpoint', name: '', x: px(4), y: F },
    { id: 'sign_final_0', type: 'sign', name: 'The Sovereign\u2019s Door', x: px(6), y: F,
      text: 'Beyond lies the Cipher Sovereign, who wears all four guardians: the shift, the product, the twin gears and the grid. Each of your earned attempts is one chance. When you fall, one is spent.' },
  ];
  return { id: 'final', theme: 'final', name: 'The Sovereign\u2019s Court', map, arena: { x0: 8 * TILE, width: ARENA_COLS * TILE, floorY: F, ceilY: 2 * TILE },
    objects, enemies: [], boss: { triggerX: 11 * TILE }, barrierCol: 7, gateCols: null };
}

export const REGION_DEFS = {
  caesar: { build: buildRegion1 },
  multiplicative: { build: buildRegion2 },
  affine: { build: () => buildFromSpec(SPECS.affine) },
  playfair: { build: () => buildFromSpec(SPECS.playfair) },
  final: { build: buildFinal },
};
export const REGION_ORDER = ['caesar', 'multiplicative', 'affine', 'playfair'];
