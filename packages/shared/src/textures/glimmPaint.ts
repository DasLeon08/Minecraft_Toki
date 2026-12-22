/** Texturen des Glimmwerks: warmes Bernsteinlicht statt rotem Staub, Maschinen aus Holz, Stein und Eisen. */
import type { TextureName } from '../registry/textures';
import { bevel, cut, mix, ramp, S, shade, sprite, tileNoise, type Canvas, type Painter } from './canvas';
import { cobble, deepstone, ore, P, planks, polished, stone, WOOD } from './blockPaint';

/** Von erloschen bis hell: dunkles Kupfer → Bernstein → fast weiss. */
const GLOW = [0x3a2a1c, 0x6a4a20, 0xb07a24, 0xf2a92e, 0xffd35a, 0xfff2b0];
const IRON = [0x7f838d, 0xa6abb6, 0xc9cdd6, 0xeef0f4];

/** Staubspur: feine Körner, heller je stärker das Signal. */
const dust = (level: number): Painter =>
  cut((c, rng) => {
    const n = tileNoise(rng, 4);
    const pal = [
      [0x4a3520, 0x5e4426, 0x74552e],
      [0x8a5e20, 0xa8742a, 0xc48c34],
      [0xc6862a, 0xe6a034, 0xffbe4c],
      [0xffb63a, 0xffd462, 0xfff0a6],
    ][level];
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const v = n(x, y) * 0.6 + rng.next() * 0.4;
        if (v < 0.2) continue;
        c.set(x, y, ramp(pal, Math.min(0.99, (v - 0.2) * 1.3)));
      }
  });

const glow = (on: boolean): Painter => (c, rng) => {
  const n = tileNoise(rng, 4);
  c.fill((x, y) => (on ? ramp([0xffb63a, 0xffd462, 0xfff2b0], n(x, y) * 0.99) : ramp([0x3a2a1c, 0x503a24, 0x664a2c], n(x, y) * 0.99)));
};

const torchMask = (lit: boolean): Painter =>
  sprite(
    ['', '', '', '', '', lit ? '......wwww......' : '......dddd......', lit ? '......wggw......' : '......dggd......', lit ? '.......gg.......' : '.......dd.......', '.......hH.......', '.......Hh.......', '.......hH.......', '.......Hh.......', '.......hH.......', '.......Hh.......', '.......hH.......', '.......HH.......'],
    lit ? { w: 0xfff2b0, g: 0xffb63a, h: 0x9a6c40, H: 0x5e4024 } : { d: 0x3a2a1c, g: 0x5a4228, h: 0x9a6c40, H: 0x5e4024 },
  );

/** Verzögerer von oben: Steinplatte mit Bernsteinbahn und Pfeilspitze nach Norden. */
const repeaterTop = (on: boolean): Painter => (c, rng) => {
  polished(P.stone)(c, rng);
  const a = on ? 0xffb63a : 0x5e4426;
  const b = on ? 0xfff0a6 : 0x7a5a32;
  for (let y = 3; y < 15; y++) {
    c.set(7, y, a);
    c.set(8, y, b);
  }
  for (let i = 0; i < 4; i++) {
    c.set(7 - i, 2 + i, a);
    c.set(8 + i, 2 + i, b);
  }
};

const lamp = (on: boolean): Painter => (c, rng) => {
  const n = tileNoise(rng, 8);
  c.fill((x, y) => {
    const e = Math.min(x, y, 15 - x, 15 - y);
    if (e === 0) return 0x5a4630;
    if (e === 1) return on ? 0x9a7030 : 0x6e5638;
    // Waben aus vier Feldern
    if (x === 7 || x === 8 || y === 7 || y === 8) return on ? 0xc88a2c : 0x57432c;
    const d = Math.hypot((x < 7.5 ? 4.5 : 10.5) - x, (y < 7.5 ? 4.5 : 10.5) - y);
    const t = 1 - d / 4 + n(x, y) * 0.15;
    return on ? ramp([0xf2a92e, 0xffcf5a, 0xfff0a6, 0xfffbe0], Math.min(0.99, Math.max(0, t))) : ramp([0x3e3020, 0x4e3c28, 0x624c32, 0x765c3c], Math.min(0.99, Math.max(0, t)));
  });
};

/** Druckplatte des Stössers: Bretter mit Eisenkreuz; beim Haftstösser klebt Moosharz darauf. */
const pistonHead = (sticky: boolean): Painter => (c, rng) => {
  planks(WOOD.eiche.wood)(c, rng);
  bevel(c, IRON[1], IRON[0]);
  for (let i = 2; i < 14; i++) {
    c.set(i, i, IRON[1]);
    c.set(15 - i, i, IRON[0]);
  }
  c.rect(6, 6, 4, 4, IRON[2]);
  c.rect(7, 7, 2, 2, IRON[0]);
  if (!sticky) return;
  const n = tileNoise(rng, 4);
  for (let y = 1; y < 15; y++)
    for (let x = 1; x < 15; x++) {
      const v = n(x, y) + (1 - Math.hypot(x - 7.5, y - 7.5) / 9) * 0.55;
      if (v > 0.72) c.set(x, y, v > 1.05 ? 0xb8e07a : v > 0.88 ? 0x86b84c : 0x5c8c34);
    }
};
const pistonSide: Painter = (c, rng) => {
  cobble(P.stone, 0x47434e)(c, rng);
  for (let i = 0; i < S; i++) {
    c.set(i, 0, IRON[1]);
    c.set(i, 15, IRON[0]);
    c.set(0, i, IRON[1]);
    c.set(15, i, IRON[0]);
  }
};
const pistonInner: Painter = (c, rng) => {
  pistonSide(c, rng);
  c.rect(5, 5, 6, 6, 0x2a2730);
};

const dispenserFront: Painter = (c, rng) => {
  cobble(P.stone, 0x47434e)(c, rng);
  bevel(c, P.stone[3], P.stone[0]);
  // Runde Mündung mit Eisenring
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const d = Math.hypot(x - 7.5, y - 7.5);
      if (d < 3.4) c.set(x, y, d < 2.2 ? 0x17151c : 0x26232c);
      else if (d < 4.8) c.set(x, y, x + y < 15 ? IRON[2] : IRON[0]);
    }
};

const sheet = (light: number): Painter => (c, rng) => {
  const n = tileNoise(rng, 8);
  c.fill((x, y) => shade(ramp([0x4a4c56, 0x565964, 0x636672], n(x, y) * 0.99), light));
  bevel(c, 0x8a8e9a, 0x35363e);
  for (const [x, y] of [[2, 2], [13, 2], [2, 13], [13, 13]]) c.set(x, y, 0xa6abb6);
};
const hopperTop: Painter = (c, rng) => {
  sheet(1)(c, rng);
  for (let y = 2; y < 14; y++)
    for (let x = 2; x < 14; x++) {
      const e = Math.min(x - 2, y - 2, 13 - x, 13 - y);
      c.set(x, y, [0x3c3e47, 0x2e3038, 0x23242b, 0x191a20, 0x131318, 0x0f0f13][Math.min(5, e)]);
    }
};

const noteBlock: Painter = (c, rng) => {
  planks(WOOD.tropen.wood)(c, rng);
  bevel(c, 0xc48a68, 0x5a3626);
  // Schallloch mit Saiten
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const d = Math.hypot(x - 7.5, y - 7.5);
      if (d < 3.6) c.set(x, y, 0x241610);
      else if (d < 4.7) c.set(x, y, 0xe0b080);
    }
  for (let y = 1; y < 15; y++) for (const x of [6, 9]) c.set(x, y, y > 3 && y < 12 ? 0xffd35a : 0xe8d8b0);
};

const sunEye = (night: boolean): Painter => (c) => {
  const frame = night ? 0x3c3a5a : 0x8a6a34;
  const pal = night ? [0x1c2048, 0x2c3a78, 0x5a6cc0, 0xc8d4ff] : [0xb06a1c, 0xe6a030, 0xffd35a, 0xfff6c8];
  c.fill((x, y) => {
    const e = Math.min(x, y, 15 - x, 15 - y);
    if (e < 2) return e === 0 ? shade(frame, 0.8) : frame;
    const d = Math.hypot(x - 7.5, y - 7.5);
    const ray = Math.abs(x - 7.5) < 1 || Math.abs(y - 7.5) < 1 || Math.abs(Math.abs(x - 7.5) - Math.abs(y - 7.5)) < 1;
    if (d < 2.4) return pal[3];
    if (d < 3.6) return pal[2];
    return ray && d < 6 ? pal[2] : pal[d < 5 ? 1 : 0];
  });
};

const observerSide: Painter = (c, rng) => {
  cobble(P.stone, 0x47434e)(c, rng);
  bevel(c, P.stone[3], P.stone[0]);
  for (let x = 2; x < 14; x++) {
    c.set(x, 7, 0x35313c);
    c.set(x, 8, mix(P.stone[2], IRON[1], 0.5));
  }
};
const observerFront: Painter = (c, rng) => {
  observerSide(c, rng);
  // Ein einzelnes grosses Auge
  for (let y = 3; y < 13; y++)
    for (let x = 1; x < 15; x++) {
      const e = Math.hypot((x - 7.5) / 1.55, y - 7.5);
      if (e < 4.3) c.set(x, y, e < 1.5 ? 0x17151c : e < 2.6 ? 0xe6a030 : e < 3.6 ? 0xf0ead8 : 0x35313c);
    }
};
const observerBack = (on: boolean): Painter => (c, rng) => {
  observerSide(c, rng);
  c.rect(5, 5, 6, 6, 0x35313c);
  c.rect(6, 6, 4, 4, on ? 0xffd35a : 0x503a24);
  if (on) c.rect(7, 7, 2, 2, 0xfff6c8);
};

const trapdoorWood: Painter = (c, rng) => {
  planks(WOOD.eiche.wood)(c, rng);
  bevel(c, WOOD.eiche.wood[3], WOOD.eiche.wood[0]);
  for (const [x, y] of [[3, 3], [9, 3], [3, 9], [9, 9]]) {
    for (let dy = 0; dy < 4; dy++) for (let dx = 0; dx < 4; dx++) c.data[((y + dy) * S + x + dx) * 4 + 3] = 0;
    for (let i = -1; i < 5; i++) {
      c.set(x + i, y - 1, WOOD.eiche.wood[0]);
      c.set(x - 1, y + i, WOOD.eiche.wood[0]);
    }
  }
};
const trapdoorIron: Painter = (c) => {
  c.fill((x, y) => ((x + y) % 9 < 2 ? IRON[3] : IRON[2]));
  bevel(c, IRON[3], IRON[0]);
  for (let i = 3; i < 13; i += 3) for (let y = 3; y < 13; y++) for (let w = 0; w < 2; w++) if (y !== 7 && y !== 8) c.data[(y * S + i + w) * 4 + 3] = 0;
};

const ironDoor = (upper: boolean): Painter => (c) => {
  c.fill((x, y) => ((x * 2 + y) % 13 < 3 ? IRON[3] : IRON[2]));
  bevel(c, IRON[3], IRON[0]);
  const hole = (x0: number, y0: number, w: number, h: number): void => {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) c.data[(y * S + x) * 4 + 3] = 0;
    for (let x = x0 - 1; x <= x0 + w; x++) c.set(x, y0 - 1, IRON[0]);
    for (let y = y0; y < y0 + h; y++) c.set(x0 - 1, y, IRON[0]);
  };
  if (upper) {
    hole(4, 4, 3, 5);
    hole(9, 4, 3, 5);
  } else c.rect(4, 4, 8, 8, IRON[1]);
  for (const y of upper ? [12] : [2, 13]) for (const x of [2, 7, 13]) c.set(x, y, IRON[0]);
  if (upper) c.rect(12, 13, 2, 2, 0xe6a030);
};

const GLIMM: [number, number, number] = [0x9a5c16, 0xf2a92e, 0xfff0a6];

export const GLIMM_PAINTERS: Partial<Record<TextureName, Painter>> = {
  glimmerz: ore(stone, GLIMM, 'klumpen'),
  tiefen_glimmerz: ore(deepstone, GLIMM, 'klumpen'),
  glimmblock: (c: Canvas, rng) => {
    const n = tileNoise(rng, 4);
    c.fill((x, y) => ramp(GLOW.slice(2, 5), n(x, y) * 0.99));
    bevel(c, GLOW[5], GLOW[2]);
  },
  glimm_0: dust(0),
  glimm_1: dust(1),
  glimm_2: dust(2),
  glimm_3: dust(3),
  glimm_an: glow(true),
  glimm_aus: glow(false),
  glimmfackel: torchMask(true),
  glimmfackel_aus: torchMask(false),
  verzoegerer: repeaterTop(false),
  verzoegerer_an: repeaterTop(true),
  glimmlampe: lamp(false),
  glimmlampe_an: lamp(true),
  stoesser_kopf: pistonHead(false),
  haftstoesser_kopf: pistonHead(true),
  stoesser_seite: pistonSide,
  stoesser_innen: pistonInner,
  werfer_vorn: dispenserFront,
  trichter: sheet(1),
  trichter_oben: hopperTop,
  klangstein: noteBlock,
  sonnenauge: sunEye(false),
  sonnenauge_nacht: sunEye(true),
  merker_vorn: observerFront,
  merker_seite: observerSide,
  merker_hinten: observerBack(false),
  merker_hinten_an: observerBack(true),
  falltuer: trapdoorWood,
  eisenfalltuer: trapdoorIron,
  tuer_eisen_oben: ironDoor(true),
  tuer_eisen_unten: ironDoor(false),
  glimmstaub: sprite(
    ['', '', '', '', '.......g........', '......gLg..g....', '..g....g..gGg...', '.....g.....g....', '...gLGg..gg.....', '..gGLLGggLGg....', '.gGLwLLGGLLGg...', '.gGLLLwLLLwLGg..', 'gGGLLLLLwLLLGGg.', '.ggGGGGGGGGGgg..', '...ggggggggg....'],
    { g: 0xa8742a, G: 0xe6a034, L: 0xffc84c, w: 0xfff2b0 },
  ),
  hebel: sprite(
    ['', '............oo..', '...........oOo..', '..........hHo...', '.........hH.....', '........hH......', '.......hH.......', '......hH........', '.....hH.........', '...ssSSSSss.....', '..sSSLLLLSSs....', '..sSLLLLLLSs....', '..sDDDDDDDDs....', '...dddddddd.....'],
    { o: 0xf2a92e, O: 0xfff0a6, h: 0x9a6c40, H: 0x5e4024, s: 0x6b6776, S: 0x8a8694, L: 0xa6a2b0, D: 0x57535f, d: 0x3f3c46 },
  ),
};
