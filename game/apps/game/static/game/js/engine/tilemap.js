export const TILE = 32;
export const T = { AIR: 0, SOLID: 1, ONEWAY: 2, GATE: 3, BARRIER: 4 };

export class TileMap {
  constructor(cols, rows) {
    this.cols = cols; this.rows = rows;
    this.data = new Uint8Array(cols * rows);
    this.widthPx = cols * TILE; this.heightPx = rows * TILE;
  }
  get(c, r) {
    if (c < 0 || c >= this.cols || r < 0) return T.SOLID;   // world walls and ceiling
    if (r >= this.rows) return T.AIR;                       // open pit below
    return this.data[r * this.cols + c];
  }
  set(c, r, v) { if (c >= 0 && c < this.cols && r >= 0 && r < this.rows) this.data[r * this.cols + c] = v; }
  fill(c0, r0, c1, r1, v) { for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) this.set(c, r, v); }
  isSolidTile(t) { return t === T.SOLID || t === T.GATE || t === T.BARRIER; }
  // Is there ground at pixel (x, y)? Used by patrolling enemies and the safe-spot tracker.
  groundAt(x, y) { const t = this.get(Math.floor(x / TILE), Math.floor(y / TILE)); return t === T.SOLID || t === T.GATE || t === T.BARRIER || t === T.ONEWAY; }
}
