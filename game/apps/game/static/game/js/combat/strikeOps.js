// Pure maths for the crystal puzzles (mirrors apps/cryptolib on the server). A strike from the LEFT applies the
// operation, a strike from the RIGHT applies its inverse.
export const mod26 = (n) => ((n % 26) + 26) % 26;

export function modInverse(a) {
  for (let x = 1; x < 26; x++) if ((a * x) % 26 === 1) return x;
  return null;
}

// op: {type:'add'} | {type:'mul', a, inv} | {type:'affine', a, b, inv}
export function applyOp(op, v, dir) {
  const fwd = dir >= 0;
  switch (op && op.type) {
    case 'mul': return mod26(fwd ? op.a * v : op.inv * v);
    case 'affine': return mod26(fwd ? op.a * v + op.b : op.inv * (v - op.b));
    default: return mod26(v + (fwd ? 1 : -1));
  }
}

// value shown for an example letter while the player dials a key
export function dialEval(type, a, b, x) { return mod26(type === 'affine' ? a * x + b : a * x); }
export const letter = (v) => String.fromCharCode(65 + mod26(v));
