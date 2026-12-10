// Visual identity of each region. Pure data: colours, the glyph set carved into stone, and the background style.
const L26 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', L25 = 'ABCDEFGHIKLMNOPQRSTUVWXYZ';
const pick = (s) => (i) => s[((i % s.length) + s.length) % s.length];

export const THEMES = {
  caesar: { sky: ['#060a16', '#0e1a2e', '#17303a'], stone: '#1a2136', stone2: '#222c46', edge: '#0a0f1d', trim: '#c8933f', trimDark: '#7a5a2a',
    ringStroke: 'rgba(200,147,63,0.17)', ringText: 'rgba(242,180,90,0.22)', ringInner: 'rgba(127,224,208,0.10)', colonnade: '#0a1120', bg: 'rings',
    glyph: pick(L26), floor: pick(L26), tick: 'rgba(242,180,90,0.7)', moteA: 'rgba(127,224,208,0.28)', moteB: 'rgba(242,180,90,0.26)', shaft: '127,224,208', motes: L26 },
  multiplicative: { room: { a: '#0a0403', b: '#1d0b07', line: 'rgba(120,50,30,0.25)', glyph: 'rgba(255,150,60,0.07)', glow: 'rgba(255,110,40,0.20)' }, sky: ['#150706', '#2b0f0b', '#3d1a10'], stone: '#2a1814', stone2: '#34201a', edge: '#120807', trim: '#d0642e', trimDark: '#7a2c1a',
    ringStroke: 'rgba(224,96,58,0.22)', ringText: 'rgba(255,177,90,0.26)', ringInner: 'rgba(255,120,60,0.12)', colonnade: '#1a0a08', bg: 'gears',
    glyph: pick('0123456789'), floor: pick('0123456789'), tick: 'rgba(255,177,90,0.7)', moteA: 'rgba(255,140,60,0.30)', moteB: 'rgba(255,210,120,0.26)', shaft: '255,140,60', motes: '0123456789\u00d7' },
  affine: { sky: ['#0b0818', '#1a1230', '#2a1b45'], stone: '#201833', stone2: '#291f40', edge: '#0d0a18', trim: '#9e7bff', trimDark: '#4b2b8a',
    ringStroke: 'rgba(158,123,255,0.22)', ringText: 'rgba(230,208,255,0.26)', ringInner: 'rgba(127,224,208,0.14)', colonnade: '#0f0a1c', bg: 'twin',
    glyph: pick('AX+B'), floor: pick('AX+B'), tick: 'rgba(230,208,255,0.7)', moteA: 'rgba(158,123,255,0.30)', moteB: 'rgba(127,224,208,0.26)', shaft: '158,123,255', motes: 'AX+B' },
  playfair: { sky: ['#04120f', '#0a2724', '#10403a'], stone: '#11292a', stone2: '#183637', edge: '#07100f', trim: '#4fd6a0', trimDark: '#1d6b52',
    ringStroke: 'rgba(79,214,160,0.22)', ringText: 'rgba(201,255,233,0.24)', ringInner: 'rgba(79,214,160,0.12)', colonnade: '#08171a', bg: 'grid',
    glyph: pick(L25), floor: pick(L25), tick: 'rgba(201,255,233,0.7)', moteA: 'rgba(79,214,160,0.30)', moteB: 'rgba(201,255,233,0.26)', shaft: '79,214,160', motes: L25 },
  final: { sky: ['#050407', '#150d1c', '#2a1810'], stone: '#1a1420', stone2: '#241a2c', edge: '#08060b', trim: '#ffe9a8', trimDark: '#8a6a2a',
    ringStroke: 'rgba(255,233,168,0.20)', ringText: 'rgba(255,255,255,0.24)', ringInner: 'rgba(255,77,122,0.14)', colonnade: '#0b0710', bg: 'mixed',
    glyph: pick('ABCDEFGHI0123456789\u00d7+'), floor: pick('ABC012\u00d7+IKL'), tick: 'rgba(255,233,168,0.7)', moteA: 'rgba(255,77,122,0.28)', moteB: 'rgba(255,233,168,0.28)', shaft: '255,233,168', motes: 'ABC012\u00d7+' },
};
