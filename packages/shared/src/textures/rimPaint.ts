/** Texturen des Sternenrands. */
import type { TextureName } from '../registry/textures';
import { bevel, cut, patches, ramp, S, sprite, tileNoise, type Painter } from './canvas';

const STONE = [0x5f5888, 0x716a9c, 0x837cae, 0x968fc0];
const rimStone: Painter = (c, rng) => {
  const a = tileNoise(rng, 4);
  const b = tileNoise(rng, 8);
  c.fill((x, y) => ramp(STONE, (a(x, y) * 0.6 + b(x, y) * 0.4) * 0.99));
  // Feine helle Einschlüsse wie ferne Sterne
  for (let i = 0; i < 5; i++) c.set(rng.int(0, 15), rng.int(0, 15), 0xdcd8ff);
};
const starMoss: Painter = (c, rng) => {
  patches(c, rng, [0x1f5f6c, 0x2a7480, 0x378a94, 0x4aa4a8], 4, 0.5);
  for (let i = 0; i < 9; i++) c.set(rng.int(0, 15), rng.int(0, 15), 0x8af0e0);
};
const mossSide: Painter = (c, rng) => {
  rimStone(c, rng);
  const m = tileNoise(rng, 4);
  for (let x = 0; x < S; x++) {
    const h = 3 + ((x * 7 + 3) % 5 > 2 ? 2 : 0) + (x % 4 === 1 ? 1 : 0);
    for (let y = 0; y < h; y++) c.set(x, y, ramp([0x1f5f6c, 0x2a7480, 0x378a94, 0x4aa4a8], m(x, y) * 0.99));
    if (x % 5 === 2) c.set(x, h, 0x8af0e0);
  }
};
/** Kristall: schräge Facetten, in der Mitte ein Funkeln. */
const starGlass: Painter = cut((c) => {
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const e = Math.min(x, y, 15 - x, 15 - y);
      const f = (x + y * 2) % 11;
      c.set(x, y, e === 0 ? 0xe8f8ff : f < 3 ? 0xb8e4ff : f < 6 ? 0x8ccaf8 : 0x74b0ec, e === 0 ? 235 : 175);
    }
  for (const [x, y] of [[7, 5], [7, 6], [7, 7], [7, 8], [5, 7], [6, 7], [8, 7], [9, 7]]) c.set(x, y, 0xffffff, 255);
});
const fern = sprite(
  ['', '.......g........', '......gLg...g...', '..g....g...gLg..', '.gLg...d....g...', '..g..g.d.g..d...', '...d.gLdLg.d....', '....d.gdg.d..g..', '.g...d.d.d..gLg.', 'gLg...ddd..d.g..', '.gd...dDd.d.....', '...dd.dDdd......', '.....ddDd.......', '......dDd.......', '......dDd.......', '.......D........'],
  { g: 0x4ad8c0, L: 0xe0fff4, d: 0x2a8a88, D: 0x1c6468 },
);
const rimBrick: Painter = (c, rng) => {
  const n = tileNoise(rng, 4);
  c.fill((x, y) => {
    const row = y >> 2;
    if (y % 4 === 3 || (x + (row % 2) * 4) % 8 === 7) return 0x3a3458;
    return ramp([0x625a8c, 0x6e6698, 0x7c74a6], n(x, y) * 0.99);
  });
};
const lantern = (on: boolean): Painter => (c, rng) => {
  const n = tileNoise(rng, 4);
  c.fill((x, y) => (on ? ramp([0xa8dcff, 0xd0f0ff, 0xffffff], n(x, y) * 0.99) : ramp([0x2a2a44, 0x34345a, 0x40406c], n(x, y) * 0.99)));
  for (let i = 0; i < S; i++) for (const e of [4, 11]) {
    c.set(e, i, 0x4c4474);
    c.set(i, e, i % 5 === 0 ? 0x9088c0 : 0x4c4474);
  }
};
const cocoon = (empty: boolean): Painter => (c, rng) => {
  patches(c, rng, empty ? [0x6a6460, 0x7a7470, 0x8a847c] : [0xb8ae9c, 0xcac0ae, 0xdcd4c4, 0xece6d8], 4, 0.5);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if ((x + y * 3) % 8 === 0 || (x * 2 - y + 32) % 11 === 0) c.set(x, y, empty ? 0x4a4642 : 0xfffaf0);
  if (!empty) for (const [x, y] of [[7, 7], [8, 7], [7, 8], [8, 8], [6, 9], [9, 6]]) c.set(x, y, 0xb8f0ff);
  else for (let y = 5; y < 12; y++) for (let x = 6; x < 10; x++) c.set(x, y, 0x1c1a1e);
};
const heart: Painter = (c) => {
  c.fill((x, y) => {
    const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
    return d < 2 ? 0xffffff : d < 4 ? 0xfff6c8 : d < 6 ? 0xffe28a : 0xf0b848;
  });
};
const leaves: Painter = cut((c, rng) => {
  const n = tileNoise(rng, 2);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (n(x, y) > 0.26) c.set(x, y, ramp([0x7c8cb8, 0x98aad0, 0xb8c8e8, 0xe0ecff], n(x, y) * 0.99));
});
const bark: Painter = (c, rng) => {
  const n = tileNoise(rng, 8);
  c.fill((x, y) => (x % 5 === 0 ? 0x7c7898 : n(x, y) > 0.72 ? 0x8c88a8 : (x + y) % 7 === 0 ? 0xd8d4ea : 0xb8b4d0));
};
const logTop: Painter = (c) => c.fill((x, y) => {
  const d = Math.round(Math.hypot(x - 7.5, y - 7.5));
  return d > 7 ? 0x8c88a8 : d % 2 ? 0xc4c0dc : 0xe0dcf0;
});
const planks: Painter = (c, rng) => {
  const n = tileNoise(rng, 8);
  c.fill((x, y) => (y % 4 === 3 ? 0x8a86a6 : (x + (y >> 2) * 5) % 16 === 0 ? 0x9894b4 : ramp([0xb4b0cc, 0xc4c0dc, 0xd4d0ea], n(x, y) * 0.99)));
  bevel(c, 0xdcd8f0, 0x7c7898);
};

export const RIM_BLOCK_PAINTERS: Partial<Record<TextureName, Painter>> = {
  randstein: rimStone,
  sternmoos: starMoss,
  sternmoos_seite: mossSide,
  sternglas: starGlass,
  leuchtfarn: fern,
  sternlaterne: lantern(false),
  sternlaterne_an: lantern(true),
  randziegel: rimBrick,
  kokon: cocoon(false),
  kokon_leer: cocoon(true),
  lichtherz: heart,
  silberlaub: leaves,
  silberstamm: bark,
  silberstamm_oben: logTop,
  silberbretter: planks,
};

export const RIM_ITEM_PAINTERS: Partial<Record<TextureName, Painter>> = {
  sternsplitter: sprite(
    ['', '', '..........ww....', '.........wbb....', '........wbbd....', '...w...wbbbd....', '..wb..wbbbd.....', '..bbdwbbbbd.....', '..dbbbbbbd...w..', '...dbbbbbd..wb..', '....dbbbd..wbd..', '....dbbbbwwbd...', '.....dbbbbbd....', '......ddbbd.....', '........dd......'],
    { w: 0xffffff, b: 0x9ad8ff, d: 0x4a8ad0 },
  ),
  fahlstaub: sprite(
    ['', '', '', '', '......w...w.....', '...w....s....w..', '......sSs.......', '.....sSSSs..w...', '..w.sSSWSSs.....', '...sSSWWWSSs....', '..sSSWWWWWSSs...', '.sSSSWWWWSSSSs..', '.dsSSSSSSSSSsd..', '..ddsssssssdd...', '....ddddddd.....'],
    { w: 0xffffff, s: 0xb0a890, S: 0xd4ccb4, W: 0xf4eedc, d: 0x807860 },
  ),
};
