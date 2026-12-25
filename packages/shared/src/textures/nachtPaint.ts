/** Texturen für die Neuheiten aus Version 0.7. */
import type { TextureName } from '../registry/textures';
import { bark, leaves, planks, rings, sapling } from './blockPaint';
import { patches, S, shade, sprite, type Painter } from './canvas';

/** Blick von oben in den Topf: eiserner Rand, darin Brühe mit schwimmenden Stücken (oder leer). */
const potTop = (broth: number[] | null, bits: readonly number[] = []): Painter => (c, rng) => {
  c.fill((x, y) => ((x + y) % 5 === 0 ? 0x5a5662 : 0x4a4652));
  for (let y = 3; y < 13; y++)
    for (let x = 3; x < 13; x++) {
      const edge = x === 3 || y === 3 || x === 12 || y === 12;
      c.set(x, y, edge ? 0x26232c : broth ? broth[(x * 3 + y * 5) % broth.length] : (x + y) % 3 ? 0x1c1a22 : 0x24212a);
    }
  bits.forEach((b, i) => {
    const [x, y] = [4 + ((i * 5 + rng.int(0, 1)) % 7), 4 + ((i * 3 + rng.int(0, 1)) % 7)];
    c.set(x, y, b);
    c.set(x + 1, y, b);
  });
};
const starRock = (hot: boolean): Painter => (c, rng) => {
  patches(c, rng, [0x3a3450, 0x4a4266, 0x2c2840], 4, 0.5);
  // Schmelzrinnen und eingeschlossene Splitter
  for (const [x0, y0] of [[1, 3], [9, 1], [3, 10], [11, 11]]) {
    let [x, y] = [x0, y0];
    for (let i = 0; i < 6; i++) {
      c.set(x, y, hot ? (i % 3 === 1 ? 0xfff0a0 : 0xff9a3a) : 0x5e5680);
      if (rng.next() < 0.5) x = (x + 1) % S;
      else y = (y + 1) % S;
    }
  }
  for (const [x, y] of [[6, 6], [13, 5], [8, 13], [2, 8]]) {
    c.set(x, y, hot ? 0xe8f6ff : 0xa8b8e8);
    c.set((x + 1) % S, y, hot ? 0xa0d0ff : 0x7080b8);
  }
};
const logs = (glow: boolean): Painter => (c, rng) => {
  patches(c, rng, [0x3e2a1a, 0x4e3622, 0x5e442c], 4, 0.45);
  for (let i = 0; i < 26; i++) c.set(rng.int(0, 15), rng.int(0, 15), glow ? [0xff8a2a, 0xffc84a, 0xe0481c][i % 3] : [0x2a1c12, 0x6e5236, 0x241810][i % 3]);
  if (glow) for (let x = 0; x < S; x += 3) c.set(x, (x * 5) % 16, 0xfff0a0);
};

const MAPLE = { bark: [0x4e4038, 0x605046, 0x746256, 0x887468], wood: [0xa8683c, 0xbe7e50, 0xcf9264, 0xdea67a] };
const FALL = { gold: [0xb87818, 0xd89a28, 0xf0b83c, 0xffd868], orange: [0xa04a14, 0xc4621e, 0xe07e2c, 0xf6a048], rot: [0x7c1c1c, 0xa02a24, 0xc23c2e, 0xde5a40] };
const sinter = (pal: number[], line: number): Painter => (c, rng) => {
  patches(c, rng, pal, 4, 0.3);
  // Feine Ablagerungskanten in Wellen
  for (let y = 2; y < S; y += 5) for (let x = 0; x < S; x++) c.set(x, (y + Math.round(Math.sin((x / S) * Math.PI * 2) * 1.4) + S) % S, line);
  for (let i = 0; i < 8; i++) c.set(rng.int(0, 15), rng.int(0, 15), shade(pal[0], 1.08));
};
const ash: Painter = (c, rng) => {
  patches(c, rng, [0x524e52, 0x5e5a5e, 0x6a666a], 4, 0.45);
  for (let i = 0; i < 22; i++) c.set(rng.int(0, 15), rng.int(0, 15), [0x7e7a7c, 0x403c40, 0x8c8888][i % 3]);
};
const embers: Painter = (c, rng) => {
  patches(c, rng, [0x2e2428, 0x3a2c2e, 0x241c20], 4, 0.5);
  for (let i = 0; i < 5; i++) {
    let [x, y] = [rng.int(0, 15), rng.int(0, 15)];
    for (let k = 0; k < 9; k++) {
      c.set(x, y, [0xffd05a, 0xff8a2a, 0xe04a18][k % 3]);
      if (rng.next() < 0.6) x = (x + 1) % S;
      else y = (y + 1) % S;
    }
  }
};

/** Fächeralge: Adern verzweigen sich von einem Stiel aus. */
const fan = (dark: number, mid: number, light: number): Painter => sprite(
  ['', '....d.lm.d......', '..m.dmldmd.lm...', '.dmldmdmdmldmd..', '.lmdmmdlmdmmdl..', 'dmdlmdmmdmdlmdm.', 'mdmmdlmdmlmdmmd.', '.dlmdmmdmdmmdl..', '.mdmmdlmmdlmdm..', '..dlmdmmdmmdl...', '...dmmdmlmdm....', '....dlmdmdl.....', '.....dmmmd......', '......dmd.......', '.......d........', '......ddd.......'],
  { d: dark, m: mid, l: light },
);
/** Korallenstein: rundliche Poren mit hellen Kelchen. */
const coral = (dark: number, mid: number, light: number): Painter => (c, rng) => {
  patches(c, rng, [mid, shade(mid, 0.9), shade(mid, 1.1)], 4, 0.45);
  // Gewundene Rillen wie bei einer Hirnkoralle, dazwischen helle Kuppen
  for (let i = 0; i < 6; i++) {
    let [x, y] = [rng.int(0, 15), rng.int(0, 15)];
    let [dx, dy] = rng.next() < 0.5 ? [1, 0] : [0, 1];
    for (let k = 0; k < 9; k++) {
      c.set(x, y, k % 4 === 3 ? shade(dark, 1.25) : dark);
      c.set((x + dy + S) % S, (y + dx + S) % S, light);
      if (rng.next() < 0.45) [dx, dy] = [dy, dx];
      [x, y] = [(x + dx) % S, (y + dy) % S];
    }
  }
};
const tang = (tip: boolean): Painter => sprite(
  tip
    ? ['.......a........', '......aA........', '......Ab........', '.....aAb..a.....', '..a..aAb.aA.....', '..Aa.aAbaAb.....', '..bAaaAbAb......', '...bAaAbb.......', '....bAAb..a.....', '.a...AAb.aA.....', '.Aa..aAbaAb.....', '.bAa.aAbAb......', '..bAaaAbb.......', '...bAaAb........', '....bAAb........', '.....AAb........']
    : ['.....AAb........', '.a...AAb..a.....', '.Aa..aAb.aA.....', '.bAa.aAbaAb.....', '..bAaaAbAb......', '...bAaAbb.......', '....bAAb........', '.....AAb..a.....', '..a..AAb.aA.....', '..Aa.aAbaAb.....', '..bAaaAbAb......', '...bAaAbb.......', '....bAAb........', '.....AAb.a......', '.....aAbaA......', '.....aAbAb......'],
  { a: 0x7aa848, A: 0x4f8234, b: 0x335c28 },
);
const nacre = (c: Parameters<Painter>[0], rng: Parameters<Painter>[1]): void => {
  patches(c, rng, [0xe4dcec, 0xd6d8ec, 0xf0e4ea], 8, 0.4);
  // Schimmernde Schlieren in Rosa, Mint und Hellblau
  for (let i = 0; i < 5; i++) {
    let [x, y] = [rng.int(0, 15), rng.int(0, 15)];
    for (let k = 0; k < 7; k++) {
      c.set(x, y, [0xf4c8dc, 0xc4ecdc, 0xc8d8f8][i % 3]);
      x = (x + 1) % S;
      if (rng.next() < 0.4) y = (y + 1) % S;
    }
  }
};

export const NACHT_BLOCK_PAINTERS: Partial<Record<TextureName, Painter>> = {
  esse: (c, rng) => {
    // Russige Steine mit glühenden Fugen
    c.fill((x, y) => {
      const row = Math.floor(y / 4);
      return y % 4 === 3 || (x + (row % 2) * 4) % 8 === 7 ? 0x1c1416 : [0x4a3c3c, 0x544444, 0x3e3234][(x * 3 + row * 5) % 3];
    });
    for (let i = 0; i < 7; i++) c.set(rng.int(0, 15), rng.int(0, 3) * 4 + 3, [0xff8a2a, 0xe04a18][i % 2]);
    for (let i = 0; i < 9; i++) c.set(rng.int(0, 15), rng.int(0, 15), 0x2a2022);
  },
  wabenkorb: (c) => c.fill((x, y) => { const row = Math.floor(y / 2); const twist = (x + row * 2) % 4; return y % 2 ? [0xa87c30, 0x9a6e28, 0xb88a3a, 0xa87c30][twist] : [0xe0ba5e, 0xd2aa4c, 0xecca74, 0xdab254][twist]; }),
  eis: (c, rng) => {
    // Klar mit feinen weissen Sprüngen
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) c.set(x, y, [0x9ccdf5, 0xa8d6fa, 0x92c4f0][(Math.floor((x + y * 0.5) / 5) + (rng.next() < 0.12 ? 1 : 0)) % 3], 176);
    for (const [x0, y0, n, dx] of [[2, 3, 6, 1], [9, 1, 4, -1], [6, 9, 6, 1], [13, 8, 5, -1]]) for (let i = 0; i < n; i++) c.set(x0 + dx * i, y0 + (i >> 1) + (i % 3 === 2 ? 1 : 0), 0xe8f8ff, 230);
  },
  eisziegel: (c, rng) => c.fill((x, y) => {
    const row = Math.floor(y / 8);
    const bx = (x + row * 4) % 8;
    if (y % 8 === 7 || bx === 7) return 0x86b4dc;
    if (y % 8 === 0 || bx === 0) return 0xf0faff;
    return [0xc4e2f6, 0xb8daf2, 0xd2eafa][(Math.floor(bx / 3) + row + (rng.next() < 0.25 ? 1 : 0)) % 3];
  }),
  echostein: (c, rng) => {
    // Alter Stein mit eingeritzten Schallwellen
    patches(c, rng, [0x7e786a, 0x8c8676, 0x6e685c], 4, 0.4);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const d = Math.hypot(x - 7.5, y - 7.5);
      if (d > 6.2 && d < 7) c.set(x, y, 0x4c463c);
      else if (d > 3.4 && d < 4.2) c.set(x, y, 0x5a5448);
    }
    for (let i = 0; i < 7; i++) c.set(rng.int(0, 15), rng.int(0, 15), 0x5f7a3c);
  },
  webstuhl_tuch: (c) => c.fill((x, y) => (y % 2 && x % 2 ? 0xd8d2c4 : [0xc4382f, 0xf2efe6, 0x3a6fd2, 0xf2efe6][Math.floor(y / 4) % 4])),
  rahmen_leinwand: (c, rng) => c.fill((x, y) => [0xd8c8a0, 0xcfbd92, 0xe0d2ae][(x * 5 + y * 3 + (rng.next() < 0.3 ? 1 : 0)) % 3]),
  glutherz: (c, rng) => {
    // Schwarze Schale, aus deren Rissen es weissglühend leuchtet
    patches(c, rng, [0x2a1c1c, 0x382424, 0x201416], 4, 0.4);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const d = Math.abs(x - 7.5) + Math.abs(y - 7.5) * 0.9 + Math.sin(x * 1.7 + y) * 0.8;
      if (d < 2.4) c.set(x, y, 0xfff6c0);
      else if (d < 4) c.set(x, y, 0xffc040);
      else if (d < 5.6) c.set(x, y, 0xff7a1c);
      else if ((x === y || x === 15 - y) && d > 6) c.set(x, y, d > 11 ? 0xa02c10 : 0xff7a1c);
    }
  },
  tang: tang(false),
  tang_spitze: tang(true),
  seegras: sprite(
    ['', '', '', '...a......a.....', '...A..a...A..a..', '..aA..A..aA..A..', '..Ab..Aa.Ab.aA..', '..Ab.aAA.Ab.Ab..', '.aAb.Ab..Aa.Ab..', '.Ab..Ab.aAA.Aa..', '.Ab.aAb.Ab..bA..', '.bA.Ab..Ab..aA..', '..Aa.Ab.bA..Ab..', '..bA.bA..Aa.Ab..', '..aA.aA..bA.Ab..', '..Ab.Ab..Ab.Ab..'],
    { a: 0x8ad888, A: 0x4fa85a, b: 0x2f7a44 },
  ),
  leuchttang: sprite(
    ['', '......l.........', '.....lLl........', '......l...l.....', '......t..lLl....', '..l...t...l.....', '.lLl..T...t.....', '..l..tT..tT.....', '..t...T..T..l...', '..Tt..T.tT.lLl..', '...T..TtT...l...', '...Tt.TT...tT...', '....T.T..tTT....', '....TtT.tT......', '.....TTtT.......', '......TT........'],
    { l: 0x6af0dc, L: 0xe8fff8, t: 0x3aa89a, T: 0x20706c },
  ),
  faecher_rot: fan(0x8c2418, 0xd84c34, 0xff8c68),
  faecher_gelb: fan(0xa86a14, 0xe8b030, 0xffe070),
  faecher_violett: fan(0x54267c, 0x9a54c8, 0xd098f4),
  anemone: sprite(
    ['', '', '..p....p...p....', '..P.p..P..pP.p..', '.pP.P.pP..P..P..', '.P..Pp.P.pP.pP..', '.Pp..P.Pp.P.P...', '..P.pP..P.PpP...', '..PpP.pPPpP.....', '...PPpPPPPPp....', '...mPPPPPPPm....', '...mMPPPPPMm....', '....mMMMMMm.....', '....mMMMMMm.....', '.....mMMMm......', '.....mmmmm......'],
    { p: 0xffe4f0, P: 0xf48ab8, M: 0xb8508a, m: 0x7c3262 },
  ),
  koralle_rot: coral(0x8c2c22, 0xd0503e, 0xf08a70),
  koralle_gelb: coral(0x9a6a18, 0xdca838, 0xfcdc80),
  koralle_violett: coral(0x542a7c, 0x9458c0, 0xc898ec),
  koralle_blau: coral(0x1e4488, 0x4478d4, 0x88b4f8),
  muschel: (c, rng) => {
    // Geriffelte Schale
    c.fill((x, y) => [0x7a5a9c, 0xa484c4, 0xd0b4e8, 0xb090d0][x % 4] - (y % 5 === 4 ? 0x141414 : 0));
    for (let i = 0; i < 9; i++) c.set(rng.int(0, 15), rng.int(0, 15), [0x6ac0a0, 0x64488a][i % 2]);
  },
  muschel_innen: (c, rng) => {
    patches(c, rng, [0xf0c8d8, 0xe8b8cc, 0xf8dce4], 4, 0.4);
    for (let x = 0; x < S; x += 3) c.set(x, 0, 0xc890ac);
  },
  perle_block: (c) => c.fill((x, y) => ((x % 5) + (y % 5) < 3 ? 0xffffff : (x + y) % 5 === 4 ? 0xd4c8e0 : 0xf0eaf4)),
  luftquelle_oben: (c, rng) => {
    patches(c, rng, [0x4a5a64, 0x586a74, 0x3e4c56], 4, 0.4);
    for (const [x, y, r] of [[4, 4, 2.3], [11, 6, 2.8], [6, 11, 2.6]]) for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) {
      const d = Math.hypot(i, j);
      if (d <= r) c.set(x + i, y + j, d > r - 0.9 ? 0x8ae4f4 : 0x123848);
    }
  },
  luftquelle_seite: (c, rng) => {
    patches(c, rng, [0x4a5a64, 0x586a74, 0x3e4c56], 4, 0.4);
    for (let i = 0; i < 8; i++) c.set(rng.int(0, 15), rng.int(0, 15), [0x8ae4f4, 0x2a3840][i % 2]);
  },
  perlmutt_block: (c, rng) => {
    nacre(c, rng);
    for (let i = 0; i < S; i++) {
      c.set(i, 0, 0xfaf6fc);
      c.set(0, i, 0xfaf6fc);
      c.set(i, 15, 0xb4acc4);
      c.set(15, i, 0xb4acc4);
    }
  },
  perlmuttziegel: (c, rng) => {
    nacre(c, rng);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const row = Math.floor(y / 4);
      if (y % 4 === 3 || (x + (row % 2) * 4) % 8 === 7) c.set(x, y, 0x9a92b0);
      else if (y % 4 === 0) c.set(x, y, 0xf6f0fa);
    }
  },
  ahorn_kern: rings(MAPLE),
  ahorn_rinde: bark(MAPLE),
  ahorn_rinde_zapf: (c, rng) => {
    bark(MAPLE)(c, rng);
    // Kerbe mit Tropfen
    for (const [x, y, col] of [[6, 6, 0x2e2018], [7, 7, 0x2e2018], [8, 7, 0x2e2018], [9, 6, 0x2e2018], [7, 8, 0xe8a83c], [8, 8, 0xffd070], [8, 9, 0xe8a83c], [8, 11, 0xffd070]]) c.set(x, y, col);
  },
  ahorn_laub_gold: leaves(FALL.gold),
  ahorn_laub_orange: leaves(FALL.orange),
  ahorn_laub_rot: leaves(FALL.rot),
  ahorn_bretter: planks(MAPLE.wood),
  ahorn_setzling: sapling(FALL.orange, 0x746256, 'rund'),
  laubhaufen: (c, rng) => {
    patches(c, rng, [0xa8561e, 0xc47428, 0x8c3c20], 4, 0.6);
    for (let i = 0; i < 34; i++) {
      const [x, y] = [rng.int(0, 14), rng.int(0, 14)];
      const col = [FALL.gold[2], FALL.orange[2], FALL.rot[2], FALL.gold[3], FALL.rot[0]][i % 5];
      c.set(x, y, col);
      c.set(x + 1, y + (i % 2), col);
    }
  },
  asche: ash,
  basalt_seite: (c, rng) => {
    // Stehende Säulen
    c.fill((x, y) => (x % 5 === 4 ? 0x1e1c22 : (x % 5 === 0 ? 0x4c4a52 : 0x3a383e) + ((y * 7 + x * 3) % 11 === 0 ? 0x080808 : 0)));
    for (let i = 0; i < 7; i++) c.set(rng.int(0, 15), rng.int(0, 15), 0x2a282e);
  },
  basalt_oben: (c) => c.fill((x, y) => {
    // Sechseckige Säulenköpfe
    const row = Math.floor(y / 5);
    const u = (x + (row % 2) * 4) % 8;
    return y % 5 === 4 || u === 7 ? 0x1e1c22 : u === 0 || y % 5 === 0 ? 0x56545c : 0x44424a;
  }),
  glutstein: embers,
  kohlestamm: (c, rng) => {
    bark({ bark: [0x161416, 0x201c1e, 0x2c282a, 0x3a3436], wood: [] })(c, rng);
    for (let i = 0; i < 5; i++) c.set(rng.int(0, 15), rng.int(0, 15), [0xd0501c, 0xff9a3a][i % 2]);
  },
  kohlestamm_oben: rings({ bark: [0x161416, 0x201c1e, 0x2c282a, 0x3a3436], wood: [0x1e1a1c, 0x2a2628, 0x363032, 0x443c3e] }),
  aschenblume: sprite(
    ['', '', '......y..y......', '.....yRyyRy.....', '....yRooooRy....', '.....ooYYoo.....', '....yRoYYoRy....', '.....yRooRy.....', '......yRRy......', '.......kk.......', '...d...kk..d....', '....d..kk.d.....', '.....ddkkd......', '.......kk.......', '......dkkd......', '.......kk.......'],
    { y: 0xffc04a, R: 0xe8481c, o: 0xff8a2a, Y: 0xfff4b0, k: 0x3a3038, d: 0x5a4c54 },
  ),
  sinter: sinter([0xe6dcc6, 0xf0e8d6, 0xdacfb6], 0xc8b998),
  sinter_orange: sinter([0xd88a48, 0xe6a05c, 0xc87838], 0xb0602c),
  sinter_tuerkis: sinter([0x5aa8a4, 0x72bcb6, 0x489490], 0x3a807e),
  geysir_oben: (c, rng) => {
    sinter([0x72bcb6, 0xb8d8cc, 0xe6dcc6], 0x5aa8a4)(c, rng);
    for (let y = 4; y < 12; y++)
      for (let x = 4; x < 12; x++) {
        const d = Math.hypot(x - 7.5, y - 7.5);
        if (d < 4.2) c.set(x, y, d < 2 ? 0x10262c : d < 3.2 ? 0x1e4850 : 0x3a8088);
      }
  },
  topf_leer: potTop(null),
  topf_roh: potTop([0x6a90a8, 0x7aa0b8, 0x5c8098], [0xe0862c, 0x9a4a3a, 0x6a9a3a, 0xe8d8a0]),
  topf_fertig: potTop([0xb8742c, 0xc8863a, 0xa86424], [0xf0c65a, 0xe05a3a, 0x7ab04a, 0xf6e6b8, 0xe0862c]),
  topf_seite: (c, rng) => {
    patches(c, rng, [0x3a3742, 0x46424e, 0x524e5a], 4, 0.4);
    for (let x = 0; x < S; x++) {
      c.set(x, 0, 0x6e6a78);
      c.set(x, 1, 0x5e5a68);
      c.set(x, 15, 0x26232c);
    }
  },
  sternenbrocken: starRock(true),
  sternenbrocken_kalt: starRock(false),
  fundstelle: (c, rng) => {
    patches(c, rng, [0x5a3e26, 0x6e4e30, 0x82603c], 4, 0.5);
    for (let i = 0; i < 16; i++) c.set(rng.int(0, 15), rng.int(0, 15), [0x3e2a18, 0x96764c][i % 2]);
    // Etwas blinkt hervor
    for (const [x, y] of [[4, 5], [11, 9], [7, 12]]) {
      c.set(x, y, 0x7ff0e0);
      c.set(x + 1, y, 0xd8fff8);
    }
  },
  // Gedrehte Stränge: schräge Streifen
  seil: (c) => c.fill((x, y) => [0xc8a468, 0xb08c50, 0x8a6a38, 0xdcbc84][(x + y) & 3]),
  seil_rolle: sprite(
    ['', '....kkkkkkkk....', '...kLllllllLk...', '..kLdkkkkkkdLk..', '..klkLllllLklk..', '..kldkkkkkkdlk..', '..klkLllllLklk..', '..kldkkkkkkdlk..', '..klkLllllLklk..', '..kLdkkkkkkdLk..', '...kLllllllLk...', '....kkkkkkklk...', '..........klk...', '...hhhh...klk...', '...h..hhhhhk....', '...h............'],
    { k: 0x4a3418, l: 0xc8a468, L: 0xe4c890, d: 0x8a6a38, h: 0xb4bac4 },
  ),
  seilrolle: sprite(
    ['', '......kkkk......', '.....kmmmmk.....', '...kkmwwwwmkk...', '..kmmwkkkkwmmk..', '..kmwkmmmmkwmk..', '..kmwkmkkmkwmk..', '..kmwkmkkmkwmk..', '..kmwkmmmmkwmk..', '..kmmwkkkkwmmk..', '...kkmwwwwmkk...', '.....kmmmmk.....', '......khhk......', '......khhk......', '.....khhhhk.....', '.....kkkkkk.....'],
    { k: 0x26282e, m: 0xa8aeb8, w: 0xd8a860, h: 0x8a6438 },
  ),
  verwehung: (c, rng) => {
    patches(c, rng, [0xdcc486, 0xe8d49a, 0xd0b674], 4, 0.4);
    for (let y = 2; y < S; y += 4) for (let x = 0; x < S; x++) c.set(x, (y + Math.round(Math.sin(x * 0.8) * 1.2) + S) % S, 0xc4a864);
    for (const [x, y] of [[6, 6], [9, 7], [8, 10]]) c.set(x, y, 0x8a7040);
  },
  scheite: logs(false),
  scheite_glut: logs(true),
};

/** Schale mit Inhalt: `b`/`B` Grundfarbe, dazu Einlagen als Punkte [x, y, Farbe]. */
const bowl = (b: number, B: number, bits: readonly [number, number, number][]): Painter => (c, rng) => {
  sprite(
    ['', '', '', '', '', '.....BBBBBB.....', '...BBbbbbbbBB...', '..BbbbbbbbbbbB..', '.kBbbbbbbbbbbBk.', '.kmmmmmmmmmmmmk.', '..kmlmmmmmmmdk..', '..kkmlmmmmmdkk..', '...kkmmmmddkk...', '....kkkkkkkk....'],
    { b, B, k: 0x3a2414, m: 0x9a6c40, l: 0xc8976a, d: 0x7a5030 },
  )(c, rng);
  for (const [x, y, col] of bits) {
    c.set(x, y, col);
    c.set(x + 1, y, col);
  }
};
const CARROT = 0xf08a2c;
const GREEN = 0x6aa83c;
const MEAT = 0x9a5230;
const FISH = 0xd8e0ea;
const SHROOM = 0xd8b890;
const RED = 0xd23a34;

/** Drei Körperformen: schlank mit Gabelschwanz, breit und rund, lang wie eine Schlange. */
const SLIM = ['', '', '', '', '..........ff....', 'f....mmmmmff....', 'ff.mmllllllmmm..', '.ffmlllllllmmek.', '.ffmsmsmsmsmmmm.', 'ff.mmbbbbbbbmm..', 'f....mmbbbmm....', '......ff........'];
const ROUND = ['', '', '......ffff......', '.....fffmmm.....', 'f...mmmlllmmm...', 'ff.mmllllllmmm..', '.ffmlllllllmmek.', '.ffmlslslslmmmm.', '.ffmsmsmsmsmmm..', 'ff.mmbbbbbbmm...', 'f...mmbbbbmm....', '......fff.......', '.......f........'];
const LONG = ['', '', '......mmmm......', '....mmllllmm....', '...mlls..sllm...', '..mlls....sllm..', '..mls......slm..', '..mls...mmmsllm.', '..mlls.mllllllk.', '...mllsmsbbbmmm.', '....mmmm........', '.....ff.........'];
const PIKE = ['', '', '', '', '...........f....', 'f.......mfffm...', 'ff.mmmmmmmmmmmm.', '.ffmllllllllmmek', '.ffmslslslslmmmm', 'ff.mbbbbbbbbbbm.', 'f...mmff...ff...'];
const CATFISH = ['', '', '', '......ff........', '.....mmmmmmm....', 'f..mmmllllmmmm..', 'ff.mlllllllmmek.', '.ffmslslsllmmmmk', '.ffmbbbbbbbbmmw.', 'ff.mmbbbbbbmm.w.', 'f....ff..ff..w..', '..............w.'];
const kind = (rows: string[], m: number, l: number, f: number, b: number, eye = 0x141418, w = 0x4a3a2a): Painter => sprite(rows, { m, l, f, b, s: shade(m, 0.8), e: 0xffffff, k: eye, w });

export const NACHT_ITEM_PAINTERS: Partial<Record<TextureName, Painter>> = {
  gemuesesuppe: bowl(0xe0a83c, 0xf0c668, [[5, 6, CARROT], [9, 7, GREEN], [4, 8, GREEN], [7, 8, CARROT], [10, 6, CARROT]]),
  bauerntopf: bowl(0x9a5a28, 0xb8743c, [[5, 6, MEAT], [8, 7, CARROT], [4, 7, 0xf0dca0], [10, 7, MEAT], [7, 8, GREEN]]),
  jaegertopf: bowl(0x7a4a26, 0x96623a, [[5, 6, SHROOM], [9, 6, MEAT], [4, 8, MEAT], [8, 8, SHROOM], [10, 8, RED]]),
  grillplatte: sprite(['', '', '', '......kk........', '....kkmMk.kkk...', '...kmmMMmkmMmk..', '...kmMmmmkMMmmk.', '..kkkmmkkkmmmmk.', '.wwwwkkwwwkkkkw.', '.wwwwwwgGgwwwww.', '..swwwwwwwwwws..', '....ssssssss....'], { k: 0x3e2012, m: 0x8a4a28, M: 0xb8703c, w: 0xe8e4dc, s: 0xb0aca4, g: 0x5a9a34, G: 0x86c44e }),
  fischsuppe: bowl(0xd8c890, 0xeadfb0, [[4, 7, FISH], [6, 6, 0x9ab0c8], [9, 7, FISH], [7, 8, GREEN], [11, 7, 0x9ab0c8]]),
  meeresallerlei: bowl(0x5a98b8, 0x7ab8d4, [[4, 7, FISH], [6, 6, 0xf0b83a], [9, 6, 0xf0b83a], [8, 8, FISH], [11, 7, 0xe88a6a], [5, 8, GREEN]]),
  pilzpfanne: bowl(0xb89868, 0xceb288, [[4, 7, SHROOM], [7, 6, RED], [9, 7, 0xa87850], [6, 8, 0xa87850], [10, 8, SHROOM]]),
  kornbrei: bowl(0xe8d49a, 0xf6e8be, [[5, 7, 0xd0b468], [8, 6, 0xd0b468], [10, 7, 0xc8a858], [7, 8, 0xd0b468]]),
  suesserbrei: bowl(0xf0dcb0, 0xfaeed0, [[5, 6, RED], [9, 7, RED], [6, 8, 0xe8b04a], [8, 6, 0xc02c50]]),
  beerengruetze: bowl(0xa81c44, 0xc83a60, [[5, 6, 0xe85a80], [9, 7, 0x7a1030], [7, 8, 0xe85a80], [10, 6, 0xffa8c0]]),
  kraeutertee: sprite(['', '....w...w.......', '...w...w........', '....w...w.......', '', '..kkkkkkkkkk....', '..kgGgggGggkkk..', '..kwggggggwk.k..', '..kwwwwwwwwk.k..', '..kwwwwwwsskkk..', '..kwwwwwwssk....', '...kwwwwssk.....', '...kkkkkkkk.....', '.ssssssssssss...'], { k: 0x4a6a7a, w: 0xe8f0f2, s: 0xb4c4cc, g: 0x8aa83a, G: 0xb8d060 }),
  festmahl: bowl(0xc8742c, 0xe8a048, [[4, 7, CARROT], [6, 5, MEAT], [8, 5, 0xf6e6b8], [9, 6, GREEN], [6, 7, RED], [10, 7, FISH], [5, 8, GREEN], [8, 8, 0xffe27a], [11, 8, CARROT]]),
  wiesenploetze: kind(SLIM, 0x7a9a4a, 0xa8c46a, 0xd8643a, 0xeef0d0),
  kupferkarausche: kind(ROUND, 0xb0602c, 0xe08c4a, 0x8a4420, 0xf4c890),
  sandgruendling: kind(SLIM, 0xb89a5c, 0xdcc488, 0x9a7c40, 0xf6ecc8),
  eiszander: kind(PIKE, 0x8ab4cc, 0xc4e2f0, 0x5a8cb0, 0xf4fafc),
  farnhecht: kind(PIKE, 0x3a6a34, 0x6a9c4a, 0x8a5a2a, 0xd8e0a8),
  schlammwels: kind(CATFISH, 0x54483a, 0x74644e, 0x3e342a, 0xb0a084),
  mondkarpfen: kind(ROUND, 0x8a9cd0, 0xdce6ff, 0x5a6ab0, 0xf6f8ff, 0x2a3a8a),
  tiefenaal: kind(LONG, 0x23304a, 0x3e5478, 0x16203a, 0x6a88b0, 0x8ae0f0),
  sturmmakrele: kind(SLIM, 0x2a5a78, 0x5a98b8, 0xe8d04a, 0xe8f0f4),
  blindling: kind(SLIM, 0xe0b8b0, 0xf6dcd4, 0xd090a0, 0xfff4f0, 0xe0b8b0),
  bartkoenig: kind(CATFISH, 0x9a7420, 0xe0b840, 0x6a3a7a, 0xf8e8a8, 0x141418, 0xffffff),
  fisch_gebraten: kind(SLIM, 0x8a5426, 0xbc7c3c, 0x6e3e1a, 0xe0b070),
  vogthorn: sprite(
    ['', '...........kkk..', '..........kLllk.', '..........klmmk.', '.........kLlmk..', '........kLlmk...', '.......kGGgk....', '......kLlmk.....', '.....kLlmk......', '...kkLlmk.......', '..kLLlmk........', '.kLllmk.........', '.kGgmkk.........', '.kggk...........', '..kk............'],
    { k: 0x2a2018, l: 0xcfc0a0, L: 0xeee4cc, m: 0x9a8a6a, g: 0x4a3a7a, G: 0x7a68b8 },
  ),
  wundertuete: sprite(
    ['', '......r..r......', '.....rRrrRr.....', '......kRRk......', '.....kkkkkk.....', '....kabababk....', '...kabababbak...', '..kababyyababk..', '..kbabyabyabak..', '..kababayababk..', '..kbababyabbak..', '..kababababbak..', '..kbababyabbak..', '...kabababbak...', '....kkkkkkkk....'],
    { k: 0x2e2348, a: 0x7a58c0, b: 0x9478d8, y: 0xffd860, r: 0xd8443c, R: 0xf07a68 },
  ),
  ahornsirup: sprite(
    ['', '......kkkk......', '......kbbk......', '......kkkk......', '.......kk.......', '......k  k......', '.....kwssk......', '....kwsssSk.....', '...kwsssSSSk....', '...kwssssSSk....', '...ksssaSSSk....', '...kssaaaSSk....', '...kSssaSSSk....', '....kSSSSSk.....', '.....kkkkk......'],
    { k: 0x5a3414, b: 0xa87848, w: 0xffe0a0, s: 0xe8982c, S: 0xb8661a, a: 0xc8381c },
  ),
  fahne: sprite(['.oo.............', '.PpkkkkkkkkkkkK.', '.PpwwwwWwwwwwwk.', '.PpwwwWWwwwwWwk.', '.PpwwWwwwwwWwwk.', '.PpwwWwwwwWwwwk.', '.PpwwwwwwWwwwwk.', '.PpwwwwwWwwwwwk.', '.PpwwwwwwwwwwwK.', '.Ppkkkkkkkkkkk..', '.Pp.............', '.Pp.............', '.Pp.............', '.Pp.............', '.Pp.............', '.Pp.............'], { o: 0xe8b84a, P: 0x6a4826, p: 0x8f6638, k: 0x8a867c, K: 0x6e6a62, w: 0xf2efe6, W: 0xd8d4c8 }),
  honigglas: sprite(['', '.....kkkkkk.....', '....krrwrrrk....', '....krrrwrrk....', '.....kkkkkk.....', '....khhhhhhk....', '...khHhhhhhhk...', '...khHhhhhhhk...', '...khhhhhhhdk...', '...khhhhhhhdk...', '...khhhhhhddk...', '...khhhhhdddk...', '....kdddddDk....', '.....kkkkkk.....'], { k: 0x5a3414, r: 0xc8402e, w: 0xf6ead8, h: 0xf6b02c, H: 0xfff0b8, d: 0xd8861c, D: 0xb4680e }),
  wachs: sprite(['', '', '....kkk.kkk.....', '...kwWwkwWwk....', '..kwwwwwwwwwk...', '..kwkkwkkwkkk...', '...kwWwkwWwk....', '..kwwwwwwwwwk...', '.kwkkwkkwkkwk...', '..kwWwkwWwkwk...', '..kwwwwwwwwyk...', '...kykkykkyk....', '....kkk.kkk.....'], { k: 0x9a6a1c, w: 0xf2cc62, W: 0xfff0b0, y: 0xd8a63c }),
  froststab: sprite(
    ['............c...', '..........cWCc..', '..........CWWC..', '.........cCWCb..', '..........bCb...', '.........sSb....', '........sS......', '.......sSs......', '......sS........', '.....gGs........', '....gGg.........', '...sSg..........', '..sSs...........', '.sSs............', '.bC.............', '................'],
    { c: 0x8ae4f8, C: 0x4ab8e8, W: 0xffffff, b: 0x2a78b8, s: 0x5a6a80, S: 0xa8bccc, g: 0xc8962c, G: 0xf8d860 },
  ),
  klangschale: sprite(
    ['', '...........kk...', '..........kwwk..', '.........kwwk...', '........kwk.....', '.......kbk......', '..kkkkkkbkkkkk..', '.kGggggggggggGk.', '.kyhGGGGGGGGyyk.', '.kyhyyyyyyyyyyk.', '..kyhyyrryyyok..', '..kyyyryyryook..', '...kyyyyyyook...', '....kkoooook....', '...krrkkkkrrk...', '....kkkkkkkk....'],
    { k: 0x3c2410, w: 0xf4ecd8, b: 0x8a5a30, g: 0x5c3a10, G: 0xffe88a, y: 0xdca02c, h: 0xfff4bc, o: 0xa86c18, r: 0xb03a3a },
  ),
  notenrolle: sprite(['', '....kkkk........', '...kpPPpk.......', '..kpkkkkPkkkkk..', '..kpkPPkPppppppk', '..kpkPPkPphpphpk', '..kppkkpPpphpppk', '...kppPPphpphppk', '....kkkkpppppppk', '.......kphphpppk', '.......kpppphppk', '.......kphpppphk', '.......kpphphppk', '.......kppppppk.', '........kkkkkk..'], { k: 0x6a4a28, p: 0xf0e2ba, P: 0xcdb988, h: 0x5a4632 }),
  schaurahmen: sprite(['', '.kkkkkkkkkkkkk..', '.kBbbbbbbbbbBk..', '.kbppppppppPbk..', '.kbpppggpppPbk..', '.kbppgGGgppPbk..', '.kbpgGWGGgpPbk..', '.kbpgGGGGgpPbk..', '.kbpgGGGDgpPbk..', '.kbppgGDgppPbk..', '.kbpppggpppPbk..', '.kbPPPPPPPPPbk..', '.kBbbbbbbbbbBk..', '.kkkkkkkkkkkkk..'], { k: 0x33210f, b: 0x7a5432, B: 0x9a7044, p: 0xe0d2ae, P: 0xc8b68a, g: 0x1f6f74, G: 0x3fb8b0, W: 0xe8fffb, D: 0x2a8f90 }),
  ruestungsstaender: sprite(['......kkkk......', '......kbbk......', '......kbBk......', '...kkkkbBkkkk...', '..kbbbbbBbbbbk..', '..kbkkkbBkkkbk..', '..kk..kbBk..kk..', '......kbBk......', '....kkkbBkkk....', '....kbbbBbbk....', '....kkkbBkkk....', '......kbBk......', '......kbBk......', '...kkkkkkkkkk...', '..kssssssssSSk..', '..kkkkkkkkkkkk..'], { k: 0x33210f, b: 0xb08a54, B: 0x8a683a, s: 0xa4a4ac, S: 0x7c7c86 }),
  landkarte: sprite(['', '..kkkkkkkkkkkk..', '.kpppppppppppPk.', '.kpggggpppbbbPk.', '.kpgGggpppbBbPk.', '.kppggpppbbBbPk.', '.kpppppprrbbpPk.', '.kppppprppppppk.', '.kpggppprppgpPk.', '.kpgGgppprpgGPk.', '.kppgggppprxggk.', '.kpppggppppppPk.', '.kPPPPPPPPPPPPk.', '..kkkkkkkkkkkk..'], { k: 0x4a3418, p: 0xe8d8a8, P: 0xc8b480, g: 0x6aa048, G: 0x4a7a34, b: 0x5a94d0, B: 0x3a6cae, r: 0xb0452c, x: 0xd8261a }),
  kolosshammer: sprite(['', '....kkkkkk......', '...kiIIIIik.....', '..kiIooooIik....', '..kIoyyyyoIkk...', '..kIoyWWyoIIk...', '..kiIoyyoIiik...', '...kiIooIikk....', '....kkkskk......', '......kSsk......', '.......kSsk.....', '........kSsk....', '.........kSsk...', '..........kSsk..', '...........kSk..', '............k...'], { k: 0x1e1614, i: 0x8a8e99, I: 0x5a5e68, o: 0xd8481c, y: 0xffa030, W: 0xfff4b0, s: 0x7a5230, S: 0x9c6c40 }),
  perle: sprite(['', '', '', '.....kkkkk......', '....kwwwllk.....', '...kwWWwlllk....', '...kwWwllllk....', '...kwwllllpk....', '...klllllppk....', '...kllllppdk....', '....klppddk.....', '.....kkkkk......'], { k: 0x7a7090, w: 0xf6f2fa, W: 0xffffff, l: 0xe4dcee, p: 0xf0c8dc, d: 0xb8b0cc }),
  perlmutt: sprite(['', '', '....kkkk........', '...kwwllk.......', '..kwwllmmk......', '..kwlpplmmkk....', '..kllppllmmmk...', '...kmlllblmmk...', '...kmmlbblllk...', '....kkmmbllk....', '......kkmmk.....', '........kk......'], { k: 0x6a6084, w: 0xffffff, l: 0xe0d8ec, p: 0xf4b8d0, b: 0xa8d8f0, m: 0xb8e8d4 }),
  tang_getrocknet: sprite(['', '....k.....k.....', '...kak...kak....', '...kAbk.kAbk....', '....kAbkAbk.....', '....kAbAAbk.....', '.....kAAbk......', '...kkkAAbkkk....', '..kaAAAAAbAbk...', '...kkbAAbbkk....', '.....kAAbk......', '....kAbAAbk.....', '...kAbk.kAbk....', '...kbk...kbk....', '....k.....k.....'], { k: 0x1c2412, a: 0x7a8a3c, A: 0x56662c, b: 0x3a481e }),
  muraenenzahn: sprite(['', '.............k..', '............kwk.', '...........kwek.', '..........kwek..', '.........kweek..', '........kwedk...', '.......kweek....', '......kweedk....', '.....kweedk.....', '....kweedk......', '...krreddk......', '...krRrkk.......', '....kkk.........'], { k: 0x3a3428, w: 0xffffff, e: 0xf0e8d0, d: 0xc8b890, r: 0xa86a5a, R: 0x7c4438 }),
  taucherhelm: sprite(['', '......kkkk......', '....kkcccckk....', '...kccCCCCddk...', '..kccCCCCCCddk..', '..kcCkkkkkkCdk..', '..kcCkgggGkCdk..', '..kCCkgggGkCdk..', '..kCCkgGGGkCdk..', '..kCCkkkkkkCdk..', '..kCCCCCCCCddk..', '...kbbbbbbbbk...', '...kbBbBbBbBk...', '....kkkkkkkk....'], { k: 0x3c1e10, c: 0xf0a878, C: 0xd07a4a, d: 0x94482a, g: 0xb8ecf8, G: 0x6ab8d4, b: 0x8a7a50, B: 0xd8c880 }),
  flossen: sprite(['', '', '...kk......kk...', '..kllk....kllk..', '..kLlk....kLlk..', '..kLLk....kLLk..', '..kttk....kttk..', '.ktTTtk..ktTTtk.', '.ktTtTk..ktTtTk.', 'kttTtTtkkttTtTtk', 'ktTtTtTkktTtTtTk', 'ktTtTtTkktTtTtTk', 'kTtTtTtkkTtTtTtk', '.kkkkkk..kkkkkk.'], { k: 0x14302e, l: 0xa86a38, L: 0x7c4824, t: 0x4ab890, T: 0x2c8068 }),
  kastanie: sprite(['', '', '', '.......kk.......', '......kLlk......', '.....kLllmk.....', '....kLlllmmk....', '...kLllllmmmk...', '...kllllmmmmk...', '...kllllmmmmk...', '...kmllmmmmdk...', '....kwwwwwdk....', '.....kwwwwk.....', '......kkkk......'], { k: 0x2a1208, l: 0x8a4420, L: 0xc87848, m: 0x6c3014, d: 0x4c200c, w: 0xd8b888 }),
  kastanie_geroestet: sprite(['....w......w....', '.....w....w.....', '....w......w....', '.......kk.......', '......kLlk......', '.....kLyymk.....', '....kLyyyymk....', '...kLlyyyymmk...', '...kllyyyymmk...', '...kllyyymmmk...', '...kmllyymmdk...', '....kwwwwwdk....', '.....kwwwwk.....', '......kkkk......'], { k: 0x1c0c06, l: 0x5c2c14, L: 0x9a5830, m: 0x44200e, d: 0x2e1408, w: 0xc8c0b8, y: 0xf0c878 }),
  bruehe: bowl(0x6a7a3a, 0x86964a, [[5, 6, 0x9a4a8a], [9, 7, 0x3a4a20], [7, 8, 0xb0c060], [10, 6, 0x3a4a20], [4, 8, 0x9a4a8a]]),
  // Messingrohr in zwei Auszügen, vorn die Linse
  fernglas: sprite(
    ['', '............kk..', '...........kbwk.', '..........kbbbwk', '.........kmkbbk.', '........kmlmkk..', '.......kmlmdk...', '......kklmdk....', '.....kclkdk.....', '....kcokkk......', '...kcockk.......', '..kcocdk........', '.kkocdk.........', '.kgkdk..........', '..kkk...........'],
    { k: 0x2c1c12, d: 0x7a3f1c, c: 0xb86a34, o: 0xe8a064, m: 0xc8963c, l: 0xf2d27a, b: 0x5aa8d8, w: 0xe4f6ff, g: 0x3a4a5c },
  ),
  // Sattel von der Seite: Sitz, Knauf, Decke und Steigbügel
  sattel: sprite(
    ['', '', '..kk........kk..', '.kllk......klkk.', '.klmlkkkkkkllmk.', '..kmmlllllllmmk.', '..kdmmmmmmmmmdk.', '...kddmmmmmddk..', '..rrrkddddddrrr.', '..ryrryrryrryrr.', '..rrrrrrrrrrrrr.', '....kk....kk....', '....g......g....', '...ggg....ggg...', '...g.g....g.g...', '...ggg....ggg...'],
    { k: 0x3a1f10, d: 0x6e3a1c, m: 0x96522a, l: 0xc27a42, r: 0x2f7d74, y: 0xf0c65a, g: 0xb8bcc6 },
  ),
};
