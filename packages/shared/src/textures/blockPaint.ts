/** Block-Texturen: eigene Motive mit wenigen, klar abgestuften Farben. */
import type { TextureName } from '../registry/textures';
import { bevel, Canvas, cells, cut, mix, patches, pebble, ramp, S, shade, sprite, tileNoise, type Painter } from './canvas';

/** Farbrampen von dunkel nach hell. */
export const P = {
  stone: [0x67646f, 0x74717d, 0x817e8a, 0x8d8a97],
  deep: [0x35323d, 0x3f3c48, 0x4a4754, 0x565362],
  dirt: [0x6b4329, 0x7b4f31, 0x8b5b3a, 0x9a6945],
  grass: [0x4a9138, 0x58a443, 0x66b44e, 0x78c45c],
  sand: [0xd9bd76, 0xe2c985, 0xead594, 0xf1dfa6],
  sandstone: [0xc6a360, 0xd3b26f, 0xdfc081, 0xe9ce94],
  bedrock: [0x211e27, 0x322e3a, 0x47424f, 0x625c6c],
  snow: [0xd9e5f2, 0xe7eff8, 0xf3f8fd, 0xffffff],
  clay: [0x8e92a8, 0x9ca0b4, 0xaaaec0, 0xb8bccb],
  leaf: [0x2f6a26, 0x3e8232, 0x509a3f, 0x66b251],
  birchLeaf: [0x55802f, 0x6c9a3c, 0x83b24b, 0x9cc860],
  spruceLeaf: [0x1c3f2b, 0x275237, 0x336745, 0x427c55],
  swampLeaf: [0x3a5324, 0x4b672e, 0x5d7c39, 0x719146],
  acaciaLeaf: [0x5c7a28, 0x739333, 0x8bab41, 0xa4c254],
  jungleLeaf: [0x1f6a22, 0x2c842c, 0x3d9f39, 0x55b94c],
  water: [0x2459b4, 0x2d69c6, 0x3879d4, 0x4a8be0],
};
type Wood = { bark: number[]; wood: number[] };
export const WOOD: Record<string, Wood> = {
  eiche: { bark: [0x4a3322, 0x5c402a, 0x6d4e34, 0x7e5c3e], wood: [0x8e6236, 0xa87846, 0xbb8a55, 0xcc9d68] },
  birke: { bark: [0xb9b2a0, 0xd6d0bf, 0xe8e3d4, 0xf6f2e6], wood: [0xb29c62, 0xcab679, 0xd9c78d, 0xe6d7a4] },
  fichte: { bark: [0x33241a, 0x423024, 0x523c2c, 0x624a36], wood: [0x533820, 0x6a4a2d, 0x7c593a, 0x8e6948] },
  akazie: { bark: [0x5b5148, 0x6f6459, 0x83776a, 0x96897b], wood: [0x9a4e26, 0xb66434, 0xc97844, 0xda8d58] },
  tropen: { bark: [0x4a3f22, 0x5d502c, 0x716238, 0x857546], wood: [0x7e4c36, 0x99614a, 0xac745b, 0xbf886e] },
};

// ---------------------------------------------------------------------------
// Boden und Gestein
// ---------------------------------------------------------------------------

/** Gestein aus flachen Platten: jede Platte ein Ton, oben Lichtkante, unten Schattenkante. */
const rock = (pal: number[], count = 6): Painter => (c, rng) => {
  const { id, edge } = cells(rng, count, 1.7);
  const tone = Array.from({ length: 16 }, () => rng.next());
  c.fill((x, y) => ramp(pal, 0.25 + tone[id[y * S + x]] * 0.6));
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const up = ((y + S - 1) % S) * S + x;
      const down = ((y + 1) % S) * S + x;
      if (id[down] !== id[i]) c.set(x, y, shade(c.get(x, y), 0.84));
      else if (id[up] !== id[i] && edge[i] < 2) c.set(x, y, shade(c.get(x, y), 1.1));
    }
};
export const stone = rock(P.stone);
export const deepstone: Painter = (c, rng) => {
  rock(P.deep, 7)(c, rng);
  // senkrechte Risse
  for (let k = 0; k < 2; k++) {
    let x = rng.int(0, 15);
    const y0 = rng.int(0, 15);
    for (let i = 0; i < 6; i++) {
      c.set(x, y0 + i, 0x26242d);
      if (rng.next() < 0.4) x += rng.next() < 0.5 ? -1 : 1;
    }
  }
};

const dirt: Painter = (c, rng) => {
  patches(c, rng, P.dirt, 8, 0.45);
  for (let i = 0; i < 4; i++) pebble(c, rng.int(0, 15), rng.int(0, 15), rng.int(1, 2), 0xa88462);
  for (let i = 0; i < 4; i++) c.set(rng.int(0, 15), rng.int(0, 15), 0x55331f);
};

/** Kleines Grasbüschel in V-Form. */
const tuft = (c: Canvas, x: number, y: number, light: number, dark: number): void => {
  c.set(x, y, light);
  c.set(x + 2, y, light);
  c.set(x + 1, y + 1, light);
  c.set(x, y + 1, dark);
  c.set(x + 2, y + 1, dark);
};

const grassTop: Painter = (c, rng) => {
  patches(c, rng, [P.grass[1], shade(P.grass[1], 1.07), P.grass[2]], 4, 0.5);
  // Gleichmässig verteilte Büschel (ein Büschel je Viertelfeld mit etwas Versatz)
  for (let gy = 0; gy < 4; gy++) for (let gx = 0; gx < 3; gx++) if (rng.next() < 0.8) tuft(c, gx * 5 + (gy % 2 ? 3 : 0) + rng.int(0, 1), gy * 4 + rng.int(0, 1), 0x8ad46c, P.grass[0]);
};

/** Überhang (Gras, Schnee) über Erde. */
const overhang = (pal: number[], edge: number): Painter => (c, rng) => {
  dirt(c, rng);
  const n = tileNoise(rng, 4);
  for (let x = 0; x < S; x++) {
    const depth = 3 + Math.round(n(x, 0) * 3);
    for (let y = 0; y < depth; y++) c.set(x, y, y === 0 ? pal[3] : y === depth - 1 ? pal[1] : pal[2]);
    c.set(x, depth, edge);
  }
};

const sand: Painter = (c, rng) => {
  const off = rng.next() * 6;
  // Sanfte Rippeln, nahtlos kachelbar
  c.fill((x, y) => {
    const v = Math.sin(((y + Math.sin(((x + off) / S) * Math.PI * 2) * 1.6) / S) * Math.PI * 6);
    return ramp(P.sand, 0.5 + v * 0.42);
  });
  for (let i = 0; i < 5; i++) c.set(rng.int(0, 15), rng.int(0, 15), 0xc5a75f);
};

const gravel: Painter = (c, rng) => {
  const { id, edge } = cells(rng, 13);
  const cols = [0x6d6662, 0x7f7772, 0x90877f, 0xa0968c, 0x857465, 0x77707a];
  const pick = Array.from({ length: 16 }, () => rng.int(0, 5));
  c.fill((x, y) => {
    const i = y * S + x;
    if (edge[i] < 0.9) return 0x504a48;
    const up = ((y + S - 1) % S) * S + x;
    const base = cols[pick[id[i]]];
    return edge[up] < 0.9 ? shade(base, 1.18) : base;
  });
};

const sandstoneSide: Painter = (c, rng) => {
  const n = tileNoise(rng, 8);
  c.fill((x, y) => {
    const band = [0, 1, 1, 1, 0, 2, 2, 2, 2, 2, 0, 1, 1, 1, 1, 0][y];
    if (band === 0) return P.sandstone[0];
    return n(x, y) > 0.6 ? P.sandstone[band] : P.sandstone[band + 1];
  });
  for (let i = 0; i < 4; i++) {
    const x = rng.int(0, 15);
    c.set(x, 7, P.sandstone[1]);
    c.set(x + 1, 7, P.sandstone[1]);
  }
};
const sandstoneTop: Painter = (c, rng) => {
  patches(c, rng, P.sandstone.slice(1), 8, 0.2);
  bevel(c, P.sandstone[3], P.sandstone[0]);
};

const bedrock: Painter = (c, rng) => {
  const { id, edge } = cells(rng, 8, 0.8);
  const tone = Array.from({ length: 16 }, () => rng.next());
  c.fill((x, y) => (edge[y * S + x] < 0.8 ? 0x141219 : ramp(P.bedrock, tone[id[y * S + x]])));
};

export const cobble = (pal: number[], gap: number): Painter => (c, rng) => {
  const { id, edge } = cells(rng, 8);
  const tone = Array.from({ length: 16 }, () => 0.35 + rng.next() * 0.45);
  c.fill((x, y) => {
    const i = y * S + x;
    if (edge[i] < 1.1) return gap;
    const up = ((y + S - 1) % S) * S + x;
    const down = ((y + 1) % S) * S + x;
    const base = ramp(pal, tone[id[i]]);
    if (edge[up] < 1.1) return shade(base, 1.17);
    return edge[down] < 1.1 ? shade(base, 0.84) : base;
  });
};
const mossyCobble: Painter = (c, rng) => {
  cobble(P.stone, 0x47434e)(c, rng);
  const n = tileNoise(rng, 4);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const v = n(x, y);
      if (v > 0.62) c.set(x, y, v > 0.8 ? 0x7fae55 : v > 0.7 ? 0x648f45 : 0x4c7237);
    }
};

/** Ziegelverband: Reihenhöhe 4, versetzt; jeder Stein mit Licht- und Schattenkante. */
const bricks = (pal: number[], mortar: number, rowH = 4, len = 8): Painter => (c, rng) => {
  const tones = Array.from({ length: 32 }, () => rng.next());
  c.fill((x, y) => {
    const row = Math.floor(y / rowH);
    const ry = y % rowH;
    const xx = (x + (row % 2 ? len / 2 : 0)) % S;
    const rx = xx % len;
    if (ry === rowH - 1 || rx === len - 1) return mortar;
    const base = ramp(pal, tones[(row * 5 + Math.floor(xx / len)) % 32] * 0.99);
    return ry === 0 ? shade(base, 1.12) : ry === rowH - 2 && rowH > 4 ? shade(base, 0.9) : base;
  });
};

export const polished = (pal: number[]): Painter => (c, rng) => {
  patches(c, rng, [pal[1], mix(pal[1], pal[2], 0.5), pal[2]], 4, 0.4);
  bevel(c, pal[3], shade(pal[0], 0.86));
  c.set(15, 0, pal[1]);
  c.set(0, 15, pal[1]);
};

/** Erz: Gestein mit Adern aus klar umrandeten Kristallen bzw. Klumpen. */
export const ore = (base: Painter, gem: [number, number, number], kind: 'kristall' | 'klumpen'): Painter => (c, rng) => {
  base(c, rng);
  const spots: [number, number][] = kind === 'kristall' ? [[3, 3], [10, 5], [5, 10], [12, 12]] : [[2, 3], [9, 2], [6, 8], [12, 9], [3, 12]];
  const [dark, mid, light] = gem;
  for (const [sx, sy] of spots) {
    const x = sx + rng.int(-1, 1);
    const y = sy + rng.int(-1, 1);
    if (kind === 'kristall') {
      c.set(x, y - 1, light);
      c.set(x - 1, y, mid);
      c.set(x, y, light);
      c.set(x + 1, y, mid);
      c.set(x - 1, y + 1, dark);
      c.set(x, y + 1, mid);
      c.set(x + 1, y + 1, dark);
      c.set(x, y + 2, dark);
    } else {
      c.set(x, y, light);
      c.set(x + 1, y, mid);
      c.set(x, y + 1, mid);
      c.set(x + 1, y + 1, mid);
      c.set(x + 2, y + 1, mid);
      c.set(x + 1, y + 2, dark);
      c.set(x + 2, y + 2, dark);
      c.set(x, y + 2, dark);
    }
  }
};
const GEM = {
  kohle: [0x1b1920, 0x2d2a33, 0x4c4854] as [number, number, number],
  eisen: [0x9a6440, 0xd39a6c, 0xf3cfa6] as [number, number, number],
  kupfer: [0x8a3f22, 0xd2703e, 0x6fc0a0] as [number, number, number],
  gold: [0xa8741a, 0xf0bd36, 0xffec8c] as [number, number, number],
  lumit: [0x55288c, 0x9a5ada, 0xe4c6ff] as [number, number, number],
  runen: [0x126a64, 0x2fc4b2, 0xb6fff0] as [number, number, number],
};

/** Metallblock mit Nieten und Glanzstreifen. */
const metal = (d: number, m: number, l: number): Painter => (c) => {
  c.fill((x, y) => ((x + y) % 11 < 2 ? l : m));
  bevel(c, l, d);
  for (const [x, y] of [[2, 2], [13, 2], [2, 13], [13, 13]]) {
    c.set(x, y, d);
    c.set(x, y - 1, l);
  }
};

const emberGlass: Painter = (c, rng) => {
  const { id, edge } = cells(rng, 7, 0.9);
  const pal = [0x140c18, 0x211326, 0x301a36, 0x43254a];
  const tone = Array.from({ length: 16 }, () => rng.next());
  c.fill((x, y) => (edge[y * S + x] < 0.7 ? 0x5a2f52 : ramp(pal, tone[id[y * S + x]])));
  for (let i = 0; i < 5; i++) c.set(rng.int(0, 15), rng.int(0, 15), 0xe0641e);
};

// ---------------------------------------------------------------------------
// Holz und Laub
// ---------------------------------------------------------------------------

export const bark = (w: Wood): Painter => (c, rng) => {
  // Senkrechte Rindenstränge unterschiedlicher Breite
  let x = 0;
  while (x < S) {
    const width = Math.min(S - x, rng.int(2, 4));
    const tone = rng.int(1, 2);
    const brk = rng.int(0, 15);
    for (let i = 0; i < width; i++)
      for (let y = 0; y < S; y++) {
        let col = i === 0 ? w.bark[tone + 1] : i === width - 1 ? w.bark[0] : w.bark[tone];
        if (y === brk || y === (brk + 9) % S) col = w.bark[0];
        c.set(x + i, y, col);
      }
    x += width;
  }
};
const birchBark: Painter = (c, rng) => {
  patches(c, rng, WOOD.birke.bark.slice(1), 8, 0.2);
  for (let i = 0; i < 6; i++) {
    const x = rng.int(0, 15);
    const y = 1 + i * 2.6;
    const len = rng.int(2, 5);
    for (let k = 0; k < len; k++) c.set(x + k, Math.round(y), k === 0 || k === len - 1 ? 0x8a8272 : 0x38332d);
  }
};
export const rings = (w: Wood): Painter => (c) => {
  c.fill((x, y) => {
    const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
    if (d > 7) return w.bark[1];
    if (d > 6) return w.wood[3];
    return w.wood[Math.floor(d) % 2 ? 1 : 2];
  });
  c.rect(7, 7, 2, 2, w.wood[0]);
};
export const planks = (wood: number[]): Painter => (c, rng) => {
  for (let row = 0; row < 4; row++) {
    const tone = rng.int(1, 2);
    const seam = (3 + row * 6 + rng.int(0, 2)) % S;
    for (let x = 0; x < S; x++) {
      c.set(x, row * 4, wood[Math.min(3, tone + 1)]);
      c.set(x, row * 4 + 1, wood[tone]);
      c.set(x, row * 4 + 2, wood[tone]);
      c.set(x, row * 4 + 3, wood[0]);
    }
    // Maserung: kurze, ruhige Striche
    for (let k = 0; k < 2; k++) {
      const gx = rng.int(0, 15);
      const len = rng.int(3, 5);
      for (let i = 0; i < len; i++) c.set(gx + i, row * 4 + 1 + (k & 1), shade(wood[tone], 0.9));
    }
    for (let y = 0; y < 3; y++) c.set(seam, row * 4 + y, wood[0]);
  }
};
export const leaves = (pal: number[]): Painter => (c, rng) => {
  const holes = tileNoise(rng, 4);
  c.clear();
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (holes(x, y) > 0.24) c.set(x, y, pal[holes(x, y) > 0.5 ? 1 : 0]);
  // Einzelne Blätter mit heller Spitze
  for (let i = 0; i < 15; i++) {
    const x = rng.int(0, 15);
    const y = rng.int(0, 15);
    c.set(x, y, pal[3]);
    c.set(x + 1, y, pal[2]);
    c.set(x, y + 1, pal[2]);
    c.set(x + 1, y + 1, pal[1]);
  }
};
const needles = (pal: number[]): Painter => (c, rng) => {
  const holes = tileNoise(rng, 4);
  c.clear();
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (holes(x, y) > 0.22) c.set(x, y, pal[0]);
  for (let i = 0; i < 16; i++) {
    const x = rng.int(0, 15);
    const y = rng.int(0, 15);
    for (let k = 0; k < 3; k++) c.set(x + k, y + k, pal[k === 0 ? 3 : k === 1 ? 2 : 1]);
  }
};

// ---------------------------------------------------------------------------
// Pflanzen
// ---------------------------------------------------------------------------

const blades = (pal: number[], count: number, min: number, max: number): Painter =>
  cut((c, rng) => {
    for (let b = 0; b < count; b++) {
      let x = 1 + Math.round((b * 14) / (count - 1));
      const h = rng.int(min, max);
      const lean = rng.next() < 0.5 ? -1 : 1;
      for (let i = 0; i < h; i++) {
        c.put(x, 15 - i, ramp(pal, 0.15 + (i / h) * 0.84));
        if (i > h * 0.55 && rng.next() < 0.4) x += lean;
      }
    }
  });

const STEM: Record<string, number> = { s: 0x3f8a33, S: 0x57a645 };
/** Blume: Stängel mit Blättern, Blütenkopf als Muster. */
const bloom = (head: string[], pal: Record<string, number>, top = 2): Painter => {
  const rows: string[] = Array(16).fill('................');
  for (let y = top + head.length; y < 16; y++) rows[y] = '.......s........';
  rows[11] = '.....S.s........';
  rows[12] = '......Ss.S......';
  rows[13] = '.......sS.......';
  head.forEach((r, i) => (rows[top + i] = r));
  return sprite(rows, { ...STEM, ...pal });
};
const mushroom = (cap: number, spot: number | null): Painter =>
  sprite(
    ['', '', '', '', '', '', '.....CCCCC......', '...CCcccccCC....', '..CccoccccocC...', '..cccccocccccc..', '..ddddddddddd...', '......wwW.......', '......wwW.......', '......wwW.......', '......wwW.......', '.....wwwWW......'],
    { C: shade(cap, 1.2), c: cap, d: shade(cap, 0.7), o: spot ?? cap, w: 0xeadfca, W: 0xc4b698 },
  );

/** Setzling: dünner Stamm mit kleiner Krone. */
export const sapling = (pal: number[], wood: number, shape: 'rund' | 'spitz' | 'flach'): Painter =>
  cut((c, rng) => {
    for (let y = 10; y < 16; y++) c.put(7, y, y % 2 ? wood : shade(wood, 1.25));
    c.put(8, 13, wood);
    c.put(9, 12, wood);
    for (let y = 1; y < 12; y++)
      for (let x = 1; x < 15; x++) {
        const dx = x - 7.3;
        const inside = shape === 'rund' ? Math.hypot(dx / 5, (y - 6) / 4.6) < 1 : shape === 'spitz' ? Math.abs(dx) < (y - 0.5) * 0.5 && y < 12 : Math.abs(dx) < 6 && y > 3 && y < 8 - Math.abs(dx) * 0.2;
        if (!inside || rng.next() < 0.12) continue;
        c.put(x, y, pal[Math.min(3, Math.max(0, Math.floor((1 - y / 13) * 2.6 + rng.next() * 1.6)))]);
      }
  });

/** Feldfrucht: Halme mit wachsender Höhe, reif mit Ähren bzw. Früchten. */
const wheat = (stage: number): Painter =>
  cut((c, rng) => {
    const h = 2 + stage * 1.7;
    const ripe = stage / 7;
    const stem = mix(0x5fae3f, 0xc9a23a, Math.max(0, ripe * 1.4 - 0.4));
    for (const x of [1, 4, 6, 9, 11, 14]) {
      const top = Math.round(15 - h + rng.next() * 1.5);
      for (let y = top; y < 16; y++) c.put(x, y, y > 12 ? shade(stem, 0.75) : stem);
      if (stage >= 2) c.put(x + 1, top + 4, shade(stem, 1.15));
      if (stage >= 5) {
        const ear = stage === 7 ? 0xf0cc58 : 0xb8b84a;
        for (let k = 0; k < 4; k++) {
          c.put(x, top + k, ear);
          c.put(x + (k % 2 ? 1 : -1), top + k, shade(ear, 0.82));
        }
      }
    }
  });
const carrots = (stage: number): Painter =>
  cut((c, rng) => {
    const h = 3 + stage * 2;
    for (const x of [3, 7, 12]) {
      for (let k = -1; k <= 1; k++) for (let i = 0; i < h; i++) c.put(x + Math.round((k * i) / 3), 14 - i, ramp(P.leaf, 0.3 + (i / h) * 0.6 + rng.next() * 0.1));
      if (stage === 3) {
        c.put(x, 15, 0xf08a2c);
        c.put(x - 1, 15, 0xd8701c);
        c.put(x, 14, 0xffa94c);
      }
    }
  });
const vine = (stage: number): Painter =>
  cut((c, rng) => {
    const n = 3 + stage * 3;
    let x = 7;
    for (let i = 0; i < n; i++) {
      const y = 15 - i;
      c.put(x, y, 0x4f9a3a);
      if (i % 3 === 1) {
        const d = rng.next() < 0.5 ? -1 : 1;
        c.put(x + d, y, 0x6cb850);
        c.put(x + d * 2, y - 1, 0x7fca60);
        c.put(x + d * 2, y, 0x4f9a3a);
      }
      if (rng.next() < 0.35) x += rng.next() < 0.5 ? -1 : 1;
    }
    if (stage === 3) {
      c.put(x, 3, 0xf0b83c);
      c.put(x - 1, 3, 0xe0942c);
      c.put(x, 2, 0xffd76c);
    }
  });

const berryBush: Painter = (c, rng) => {
  c.clear();
  for (let y = 3; y < 16; y++)
    for (let x = 1; x < 15; x++) {
      const d = Math.hypot((x - 7.5) / 7, (y - 10) / 7);
      if (d < 0.98) c.set(x, y, P.leaf[d > 0.8 ? 0 : rng.next() < 0.5 ? 1 : 2]);
    }
  for (const [x, y] of [[4, 7], [9, 6], [12, 9], [6, 11], [10, 12], [3, 12]]) {
    c.set(x, y, 0x8fa2ff);
    c.set(x + 1, y, 0x3a4fc0);
    c.set(x, y + 1, 0x3a4fc0);
    c.set(x + 1, y + 1, 0x24318a);
  }
};
const dryShrub = sprite(
  ['', '', '', '', '', '............b...', '......b...b.....', '...b...b..b.b...', '..b.b..b.b.b....', '.....b.bb.b.....', '....b.bb.b......', '.....b.bb.......', '......bb........', '.......b........', '.......b........', '.......b........'],
  { b: 0x94713f },
);

// ---------------------------------------------------------------------------
// Einrichtung
// ---------------------------------------------------------------------------

const frame = (col: number): ((c: Canvas) => void) => (c) => {
  for (let i = 0; i < S; i++) {
    c.set(i, 0, col);
    c.set(0, i, col);
    c.set(i, 15, col);
    c.set(15, i, col);
  }
};
const DARKWOOD = 0x4f351f;
const craftTop: Painter = (c, rng) => {
  planks(WOOD.eiche.wood)(c, rng);
  frame(DARKWOOD)(c);
  // 3×3-Raster als eingelassene Felder
  for (let gy = 0; gy < 3; gy++) for (let gx = 0; gx < 3; gx++) c.rect(3 + gx * 4, 3 + gy * 4, 2, 2, WOOD.eiche.wood[0]);
};
const craftSide = sprite(
  ['kkkkkkkkkkkkkkkk', 'llllllllllllllll', 'kkkkkkkkkkkkkkkk', '................', '..ddd......mmm..', '..ddd.....m...m.', '...h......m...m.', '...h.......mmm..', '...h........h...', '...h........h...', '...h........h...', '................', '................', '................', 'k..............k', 'kk............kk'],
  { k: DARKWOOD, l: 0x8a6038, d: 0x8f939c, h: 0x5e4024, m: 0xc3c7cf },
  planks(WOOD.eiche.wood),
);
const furnaceSide = bricks(P.stone, 0x47434e, 4, 8);
const furnaceTop: Painter = (c, rng) => {
  polished(P.stone)(c, rng);
  c.rect(5, 5, 6, 6, 0x47434e);
  c.rect(6, 6, 4, 4, 0x1c1a20);
};
const furnaceFront = (lit: boolean): Painter => (c, rng) => {
  furnaceSide(c, rng);
  c.rect(3, 6, 10, 9, 0x3a3742);
  for (let y = 7; y < 14; y++)
    for (let x = 4; x < 12; x++) {
      if (y === 7 && (x === 4 || x === 11)) continue;
      const flame = y - 7 - Math.abs(((x * 5) % 7) - 3) * 0.7;
      c.put(x, y, !lit ? (y > 11 ? 0x2a2630 : 0x15131a) : flame > 3.4 ? 0xffe58a : flame > 1.9 ? 0xffab3c : flame > 0.4 ? 0xdd5a1e : 0x4a1a10);
    }
  c.rect(4, 14, 8, 1, 0x6b6776);
};
const chestBoard: Painter = (c, rng) => {
  planks(WOOD.eiche.wood)(c, rng);
  frame(DARKWOOD)(c);
  for (let i = 1; i < 15; i++) c.set(i, 5, DARKWOOD);
};
const chestFront: Painter = (c, rng) => {
  chestBoard(c, rng);
  c.rect(6, 3, 4, 5, 0x5a5e68);
  c.rect(7, 3, 2, 4, 0xc9cdd6);
  c.rect(7, 5, 2, 1, 0x2b2830);
};
const chestTop: Painter = (c, rng) => {
  planks(WOOD.eiche.wood)(c, rng);
  frame(DARKWOOD)(c);
  c.rect(6, 13, 4, 2, 0xc9cdd6);
};
const treasure = (front: boolean): Painter => (c, rng) => {
  planks([0x3a2616, 0x523620, 0x65452a, 0x785535])(c, rng);
  frame(0xc08a24)(c);
  for (let i = 0; i < S; i++) {
    c.set(4, i, 0xe0aa36);
    c.set(11, i, 0xe0aa36);
  }
  if (front) {
    c.rect(6, 4, 4, 5, 0xf6d468);
    c.rect(7, 6, 2, 2, 0x3a2616);
  }
};
const runeGlyphs = (c: Canvas, y: number, col: number): void => {
  const g = [
    [[0, 0], [0, 1], [0, 2], [1, 1], [2, 0], [2, 2]],
    [[0, 0], [1, 0], [2, 0], [1, 1], [1, 2]],
    [[0, 2], [0, 1], [1, 0], [2, 1], [2, 2]],
  ];
  g.forEach((pts, i) => pts.forEach(([dx, dy]) => c.set(2 + i * 5 + dx, y + dy, col)));
};
const runeTableTop: Painter = (c, rng) => {
  polished(P.deep)(c, rng);
  for (let a = 0; a < 40; a++) {
    const t = (a / 40) * Math.PI * 2;
    c.set(Math.round(7.5 + Math.cos(t) * 5.2), Math.round(7.5 + Math.sin(t) * 5.2), 0x2fc4b2);
  }
  c.rect(6, 6, 4, 4, 0x126a64);
  c.rect(7, 7, 2, 2, 0xb6fff0);
};
const runeTableSide: Painter = (c, rng) => {
  polished(P.deep)(c, rng);
  runeGlyphs(c, 9, 0x2fc4b2);
};
const anvil: Painter = (c, rng) => {
  patches(c, rng, [0x3c3d47, 0x474853, 0x53545f], 8, 0.3);
  bevel(c, 0x6b6d7a, 0x2b2c34);
};
const bookshelf: Painter = (c, rng) => {
  planks(WOOD.eiche.wood)(c, rng);
  const cols = [0xb8483a, 0x3f68b0, 0x4f8f46, 0xd0a03a, 0x7a4a9a, 0xd8cbb0];
  for (const y0 of [2, 9]) {
    c.rect(1, y0, 14, 5, 0x2f2014);
    let x = 1;
    while (x < 15) {
      const w = Math.min(15 - x, rng.int(1, 2));
      const h = rng.int(4, 5);
      const col = cols[rng.int(0, 5)];
      c.rect(x, y0 + 5 - h, w, h, col);
      c.put(x, y0 + 5 - h + 1, shade(col, 1.35));
      x += w + (rng.next() < 0.2 ? 1 : 0);
    }
  }
};
const spawner = cut((c) => {
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const bar = x % 5 === 0 || y % 5 === 0;
      if (bar) c.set(x, y, x % 5 === 0 && y % 5 === 0 ? 0x8a6a9a : 0x4a3656);
    }
  c.rect(6, 6, 4, 4, 0xe0641e);
  c.rect(7, 7, 2, 2, 0xffd36a);
});
const hayTop: Painter = (c) => {
  c.fill((x, y) => {
    const d = Math.floor(Math.hypot(x - 7.5, y - 7.5));
    return d % 3 === 0 ? 0xb88f2c : d % 3 === 1 ? 0xe0ba48 : 0xf0d26a;
  });
};
const haySide: Painter = (c, rng) => {
  for (let x = 0; x < S; x++) {
    const t = rng.int(0, 2);
    for (let y = 0; y < S; y++) c.set(x, y, [0xc79d34, 0xdcb544, 0xecca60][t]);
  }
  for (const y of [3, 4, 11, 12]) for (let x = 0; x < S; x++) c.set(x, y, y % 2 ? 0x9a4a30 : 0xb85e3e);
};
const farmland = (wet: boolean): Painter => (c) => {
  const pal = wet ? [0x3a2316, 0x4a2e1d, 0x5a3a26] : [0x6e4629, 0x835636, 0x966645];
  c.fill((_x, y) => pal[[0, 1, 2, 1][y % 4]]);
  for (let i = 0; i < 6; i++) c.set((i * 7) % 16, (i * 5) % 16, pal[0]);
};
const pumpkinSide: Painter = (c) => {
  c.fill((x) => [0xb85f16, 0xd8781f, 0xe88a2a, 0xf09a3a, 0xe88a2a, 0xd8781f, 0xb85f16, 0xe08024][x % 8]);
  for (let x = 0; x < S; x++) {
    c.set(x, 0, 0xc06a1a);
    c.set(x, 15, 0xa85410);
  }
};
const pumpkinTop: Painter = (c) => {
  c.fill((x, y) => {
    const a = Math.atan2(y - 7.5, x - 7.5);
    return Math.floor(((a + Math.PI) / Math.PI) * 4) % 2 ? 0xd8781f : 0xe88f2e;
  });
  c.rect(6, 6, 4, 4, 0x5f7a2c);
  c.rect(7, 7, 2, 2, 0x7f9a3e);
};
const pumpkinLamp: Painter = (c, rng) => {
  pumpkinSide(c, rng);
  // Eigenes Motiv: ausgeschnittener Stern statt Gesicht
  const rows = ['.......y........', '......yYy.......', '..yyyyYYYyyyy...', '...yYYYYYYYy....', '....yYYYYYy.....', '....yYYyYYy.....', '...yYy...yYy....', '...y.......y....'];
  rows.forEach((r, y) => [...r].forEach((ch, x) => ch !== '.' && c.set(x, y + 4, ch === 'y' ? 0xffb52e : 0xfff0a0)));
};
const lava: Painter = (c, rng) => {
  patches(c, rng, [0xb8380f, 0xd8541a, 0xee7a24, 0xfaa838], 8, 0.35);
  for (let i = 0; i < 5; i++) {
    const x = rng.int(0, 15);
    const y = rng.int(0, 15);
    c.set(x, y, 0xffe27a);
    c.set(x + 1, y, 0xffcf56);
  }
};
const water: Painter = (c, rng) => {
  patches(c, rng, P.water, 8, 0.3);
  for (let i = 3; i < c.data.length; i += 4) c.data[i] = 178;
  for (let k = 0; k < 4; k++) {
    const x = rng.int(0, 15);
    const y = rng.int(0, 15);
    for (let i = 0; i < 4; i++) c.set(x + i, y + (i === 1 || i === 2 ? -1 : 0), 0x8cbcf4, 205);
  }
};
const glass = cut((c) => {
  frame(0xcfe8f0)(c);
  for (let i = 0; i < S; i++) {
    c.set(i, 15, 0x9fc3d0);
    c.set(15, i, 0x9fc3d0);
  }
  for (let i = 3; i < 8; i++) c.set(i, 11 - i, 0xeef9fc, 170);
  for (let i = 9; i < 12; i++) c.set(i, 20 - i, 0xeef9fc, 130);
});
const crystal: Painter = (c) => {
  c.fill((x, y) => {
    const d = Math.abs(x - 7.5) + Math.abs(y - 7.5);
    return d < 3 ? 0xfffdf0 : d < 6 ? 0xfff0b0 : d < 9 ? 0xf8d878 : (x + y) % 2 ? 0xe4b852 : 0xd8a844;
  });
  bevel(c, 0xf0cc70, 0x9a7030);
};
const wool = (base: number): Painter => (c) => {
  // Strickmuster: versetzte Maschen
  c.fill((x, y) => {
    const v = (x + (Math.floor(y / 2) % 2) * 2) % 4;
    return v === 0 ? shade(base, 0.86) : v === 2 ? shade(base, 1.08) : base;
  });
};
const cactusSide: Painter = (c) => {
  c.fill((x) => [0x23602a, 0x2f7a34, 0x3c9140, 0x4ba84d, 0x3c9140][x % 5]);
  for (const [x, y] of [[3, 2], [8, 5], [13, 1], [3, 9], [13, 8], [8, 12], [3, 14], [13, 13]]) {
    c.set(x, y, 0xf4eebc);
    c.set(x, y + 1, 0xcfc48c);
  }
};
const cactusTop: Painter = (c) => {
  c.fill((x, y) => {
    const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
    return d > 6.5 ? 0x23602a : d > 5 ? 0x4ba84d : (x + y) % 4 === 0 ? 0x2f7a34 : 0x3c9140;
  });
};
const cracks = (stage: number): Painter =>
  cut((c, rng) => {
    const arms = 3 + stage * 2;
    for (let i = 0; i < arms; i++) {
      let x = 7.5;
      let y = 7.5;
      const a = (i / arms) * Math.PI * 2 + rng.next() * 0.6;
      const len = 3 + stage * 2;
      for (let k = 0; k < len; k++) {
        c.put(Math.round(x), Math.round(y), 0x141414, 210);
        x += Math.cos(a) * 1.05 + (rng.next() - 0.5) * 1.1;
        y += Math.sin(a) * 1.05 + (rng.next() - 0.5) * 1.1;
      }
    }
  });
const torch = sprite(
  ['', '', '', '', '', '', '.......fy.......', '.......yY.......', '.......YO.......', '.......hH.......', '.......hH.......', '.......Hh.......', '.......hH.......', '.......hH.......', '.......Hh.......', '.......hH.......'],
  { f: 0xfffbe0, y: 0xffde6a, Y: 0xffb22e, O: 0xe0701e, h: 0x9a6c40, H: 0x5e4024 },
);
const ladder = sprite(
  ['..sS........sS..', '..sS........sS..', '..rrrrrrrrrrrr..', '..RRRRRRRRRRRR..', '..sS........sS..', '..sS........sS..', '..rrrrrrrrrrrr..', '..RRRRRRRRRRRR..', '..sS........sS..', '..sS........sS..', '..rrrrrrrrrrrr..', '..RRRRRRRRRRRR..', '..sS........sS..', '..sS........sS..', '..rrrrrrrrrrrr..', '..RRRRRRRRRRRR..'],
  { s: 0xc09060, S: 0x7c5834, r: 0xcc9d68, R: 0x8e6236 },
);
const door = (w: Wood, upper: boolean, glassed: boolean): Painter => (c, rng) => {
  planks(w.wood)(c, rng);
  const dark = shade(w.wood[0], 0.72);
  for (let i = 0; i < S; i++) {
    c.set(0, i, dark);
    c.set(15, i, dark);
    c.set(1, i, w.wood[3]);
    if (upper) c.set(i, 0, dark);
    else c.set(i, 15, dark);
  }
  if (upper) {
    if (glassed) {
      // Fenster mit Kreuz
      for (let y = 3; y < 11; y++) for (let x = 4; x < 12; x++) c.set(x, y, x === 4 || x === 11 || y === 3 || y === 10 || x === 7 || y === 6 ? dark : 0xcfe8f0, x === 4 || x === 11 || y === 3 || y === 10 || x === 7 || y === 6 ? 255 : 0);
    } else {
      c.rect(3, 3, 10, 8, dark);
      c.rect(4, 4, 8, 6, w.wood[2]);
    }
  } else {
    c.rect(3, 3, 10, 9, dark);
    c.rect(4, 4, 8, 7, w.wood[2]);
    c.rect(12, 0, 2, 2, 0xc3c7cf);
    c.put(12, 2, 0x7f838d);
  }
};
const bedTop = (head: boolean): Painter => (c) => {
  const cloth = 0x3f7fb8;
  c.fill((x, y) => (y % 5 === 0 ? shade(cloth, 1.18) : x % 7 === 3 ? shade(cloth, 0.9) : cloth));
  if (head) {
    c.rect(0, 0, 16, 8, 0xcfc8ba);
    c.rect(1, 1, 14, 6, 0xf4efe4);
    c.rect(2, 2, 12, 1, 0xffffff);
    c.rect(0, 8, 16, 2, 0xf4efe4);
  }
};
const bedSide: Painter = (c, rng) => {
  planks(WOOD.eiche.wood)(c, rng);
  c.rect(0, 7, 16, 4, 0x3f7fb8);
  c.rect(0, 7, 16, 1, 0x63a0d4);
  c.rect(0, 11, 16, 1, 0x4f351f);
};
const lily = cut((c) => {
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const d = Math.hypot(x - 7.5, y - 7.5);
      const a = Math.atan2(y - 7.5, x - 7.5);
      if (d > 7 || (a > -0.35 && a < 0.35 && d > 1)) continue;
      c.set(x, y, d > 6 ? 0x2c7034 : Math.abs(((a / Math.PI) * 5) % 1) < 0.18 ? 0x5fb055 : 0x3f9044);
    }
});
const barrelSide: Painter = (c, rng) => {
  planks([0x7a2c22, 0x9c3c2e, 0xb64e3c, 0xca6450])(c, rng);
  c.rect(0, 5, 16, 6, 0xf0e4c4);
  // Warnzeichen: Pilzwolke
  const rows = ['.....kkkkkk.....', '....kkkkkkkk....', '.......kk.......', '......kkkk......'];
  rows.forEach((r, y) => [...r].forEach((ch, x) => ch === 'k' && c.set(x, y + 6, 0x4a2018)));
};
const barrelTop: Painter = (c, rng) => {
  planks([0x7a2c22, 0x9c3c2e, 0xb64e3c, 0xca6450])(c, rng);
  frame(0x5a1e16)(c);
  c.rect(6, 6, 4, 4, 0x2b2830);
  c.rect(7, 7, 2, 2, 0xf0e4c4);
};
const villageStone: Painter = (c, rng) => {
  polished(P.stone)(c, rng);
  for (let a = 0; a < 32; a++) {
    const t = (a / 32) * Math.PI * 2;
    c.set(Math.round(7.5 + Math.cos(t) * 4.4), Math.round(7.5 + Math.sin(t) * 4.4), 0xf6d468);
  }
  c.rect(6, 6, 4, 4, 0xffe9a0);
};
const guardStone: Painter = (c, rng) => {
  bricks([0x5e5b67, 0x6b6875, 0x787583], 0x403d48, 8, 8)(c, rng);
  c.rect(3, 6, 3, 2, 0xff8a3a);
  c.rect(10, 6, 3, 2, 0xff8a3a);
  c.rect(5, 11, 6, 1, 0x2b2830);
};
const lantern: Painter = (c) => {
  c.fill((x, y) => (x < 6 || x > 9 || y < 9 || y > 14 ? 0x8a4a2a : (x + y) % 2 ? 0xffd97a : 0xfff0b0));
  for (let i = 0; i < S; i++) {
    c.set(i, 8, 0x5e3018);
    c.set(i, 15, 0x5e3018);
  }
};
const pathTop: Painter = (c, rng) => {
  patches(c, rng, [0x9a7c4a, 0xab8c58, 0xba9b66], 8, 0.4);
  for (let i = 0; i < 5; i++) pebble(c, rng.int(0, 15), rng.int(0, 15), 2, 0x8c7a5e);
};
const plaster: Painter = (c, rng) => {
  patches(c, rng, [0xdccfb4, 0xe6dbc2, 0xeee5d0], 8, 0.3);
  for (let i = 0; i < 5; i++) c.set(rng.int(0, 15), rng.int(0, 15), 0xc4b492);
};
const clay: Painter = (c, rng) => {
  patches(c, rng, P.clay, 4, 0.5);
};
const snow: Painter = (c, rng) => {
  patches(c, rng, P.snow.slice(1), 4, 0.5);
  for (let i = 0; i < 4; i++) c.set(rng.int(0, 15), rng.int(0, 15), P.snow[0]);
};

const WOOL_BASE: Record<string, number> = { weiss: 0xeceae2, grau: 0x8c8992, schwarz: 0x302d36, rot: 0xc6413a, gelb: 0xecc040, gruen: 0x5c9e3e, blau: 0x416cc6, violett: 0x8e54bc };
const BRICK = [0x9c4735, 0xab5440, 0xb9624c];

export const BLOCK_PAINTERS: Partial<Record<TextureName, Painter>> = {
  stein: stone,
  erde: dirt,
  gras_oben: grassTop,
  gras_seite: overhang(P.grass, 0x573521),
  sand,
  kies: gravel,
  sandstein_seite: sandstoneSide,
  sandstein_oben: sandstoneTop,
  urgestein: bedrock,
  eiche_rinde: bark(WOOD.eiche),
  eiche_kern: rings(WOOD.eiche),
  eiche_laub: leaves(P.leaf),
  eiche_bretter: planks(WOOD.eiche.wood),
  birke_rinde: birchBark,
  birke_kern: rings(WOOD.birke),
  birke_laub: leaves(P.birchLeaf),
  birke_bretter: planks(WOOD.birke.wood),
  wasser: water,
  kohleerz: ore(stone, GEM.kohle, 'kristall'),
  eisenerz: ore(stone, GEM.eisen, 'klumpen'),
  kaktus_seite: cactusSide,
  kaktus_oben: cactusTop,
  glas: glass,
  bruchstein: cobble(P.stone, 0x47434e),
  ziegel: bricks(BRICK, 0xc6bcae),
  grasbueschel: blades(P.grass, 7, 6, 13),
  sonnenkelch: bloom(['.....p...p......', '....ppopppp.....', '.....ppppp......', '......pPp.......', '.......s........'], { p: 0xf6cc42, P: 0xd89a24, o: 0xfff0a0 }, 3),
  glutmohn: bloom(['.....rrrr.......', '....rRrrRr......', '...rrkkkrrr.....', '....rkykrr......', '.....rkkr.......', '......rr........'], { r: 0xdc4632, R: 0xf47a5c, k: 0x33201c, y: 0xf2c53d }, 2),
  duerrstrauch: dryShrub,
  leuchtkristall: crystal,
  schnee: snow,
  schnee_seite: overhang(P.snow, 0xb9c8da),
  lehm: clay,
  risse_0: cracks(0),
  risse_1: cracks(1),
  risse_2: cracks(2),
  risse_3: cracks(3),
  werktisch_oben: craftTop,
  werktisch_seite: craftSide,
  schmelze_seite: furnaceSide,
  schmelze_front: furnaceFront(false),
  schmelze_front_an: furnaceFront(true),
  schmelze_oben: furnaceTop,
  truhe_oben: chestTop,
  truhe_seite: chestFront,
  truhe_brett: chestBoard,
  fackel: torch,
  lumiterz: ore(stone, GEM.lumit, 'kristall'),
  beerenstrauch: berryBush,
  fichte_rinde: bark(WOOD.fichte),
  fichte_kern: rings(WOOD.fichte),
  fichte_nadeln: needles(P.spruceLeaf),
  fichte_bretter: planks(WOOD.fichte.wood),
  sumpf_laub: leaves(P.swampLeaf),
  tiefenstein: deepstone,
  kupfererz: ore(stone, GEM.kupfer, 'klumpen'),
  golderz: ore(stone, GEM.gold, 'klumpen'),
  runenerz: ore(stone, GEM.runen, 'kristall'),
  tiefen_eisenerz: ore(deepstone, GEM.eisen, 'klumpen'),
  tiefen_golderz: ore(deepstone, GEM.gold, 'klumpen'),
  tiefen_lumiterz: ore(deepstone, GEM.lumit, 'kristall'),
  tiefen_runenerz: ore(deepstone, GEM.runen, 'kristall'),
  glutglas: emberGlass,
  steinziegel: bricks(P.stone.slice(1), 0x54515c, 8, 8),
  polierter_stein: polished(P.stone),
  polierter_tiefenstein: polished(P.deep),
  moosstein: mossyCobble,
  eisenblock: metal(0x8a8e99, 0xd3d6dd, 0xf6f8fa),
  goldblock: metal(0xb07a1c, 0xf2c440, 0xfff0a0),
  lumitblock: metal(0x5a2c96, 0xa066e0, 0xe2c8ff),
  kupferblock: metal(0x8a4424, 0xd07a4a, 0xf2ae84),
  ...Object.fromEntries(Object.entries(WOOL_BASE).map(([k, v]) => [`wolle_${k}`, wool(v)])),
  stroh_oben: hayTop,
  stroh_seite: haySide,
  buecherregal: bookshelf,
  runentisch_oben: runeTableTop,
  runentisch_seite: runeTableSide,
  amboss: anvil,
  brutstein: spawner,
  schatztruhe_oben: treasure(false),
  schatztruhe_seite: treasure(true),
  acker_trocken: farmland(false),
  acker_feucht: farmland(true),
  ...Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`weizen_${i}`, wheat(i)])),
  ...Object.fromEntries(Array.from({ length: 4 }, (_, i) => [`karotten_${i}`, carrots(i)])),
  ...Object.fromEntries(Array.from({ length: 4 }, (_, i) => [`ranke_${i}`, vine(i)])),
  kuerbis_oben: pumpkinTop,
  kuerbis_seite: pumpkinSide,
  kuerbis_lampe: pumpkinLamp,
  setzling_eiche: sapling(P.leaf, 0x6d4e34, 'rund'),
  setzling_birke: sapling(P.birchLeaf, 0xd6d0bf, 'rund'),
  setzling_fichte: sapling(P.spruceLeaf, 0x523c2c, 'spitz'),
  setzling_akazie: sapling(P.acaciaLeaf, 0x83776a, 'flach'),
  setzling_tropen: sapling(P.jungleLeaf, 0x716238, 'rund'),
  akazie_kern: rings(WOOD.akazie),
  akazie_rinde: bark(WOOD.akazie),
  akazie_laub: leaves(P.acaciaLeaf),
  akazie_bretter: planks(WOOD.akazie.wood),
  tropen_kern: rings(WOOD.tropen),
  tropen_rinde: bark(WOOD.tropen),
  tropen_laub: leaves(P.jungleLeaf),
  tropen_bretter: planks(WOOD.tropen.wood),
  schilf: sprite(
    Array.from({ length: 16 }, (_, y) => (y % 5 === 4 ? '..kK....kK..kK..' : y % 5 === 1 ? '..gGl...gG.lgG..' : '..gG....gG..gG..')),
    { g: 0x9cc864, G: 0x6f9c44, k: 0xd8e89a, K: 0x9cb862, l: 0x7fb050 },
  ),
  braunpilz: mushroom(0xa8764e, null),
  fleckenpilz: mushroom(0xc04a78, 0xffe0ec),
  farn: sprite(
    ['', '', '.......a........', '......aAa.......', '.....a.A.a......', '....aaaAaaa.....', '......aAa.......', '...aa..A..aa....', '..a.aaaAaaa.a...', '.......A........', '..aa..aAa..aa...', '.a..aaaAaaa..a..', '.......A........', '....aa.A.aa.....', '...a..aAa..a....', '.......A........'],
    { a: P.grass[2], A: P.grass[0] },
  ),
  lavendel: bloom(['.......v........', '......vVv.......', '......Vvv.......', '.......vV.......', '......vVv.......', '......Vvv.......', '.......v........'], { v: 0xa37ad8, V: 0xc9a8f4 }, 1),
  sternblume: bloom(['.......b........', '...b..bBb..b....', '....bbBBBbb.....', '.....bByBb......', '....bbBBBbb.....', '...b..bBb..b....', '.......b........'], { b: 0x4668d8, B: 0x7e9cf4, y: 0xffe27a }, 2),
  margerite: bloom(['.....ww.ww......', '....wWwwwWw.....', '.....wyyyw......', '....wWyYyWw.....', '.....wyyyw......', '....wWwwwWw.....', '.....ww.ww......'], { w: 0xf6f6f0, W: 0xd8dae4, y: 0xf2b83a, Y: 0xffd76c }, 2),
  seerose: lily,
  lava,
  leiter: ladder,
  bett_kopf: bedTop(true),
  bett_fuss: bedTop(false),
  bett_seite: bedSide,
  tuer_eiche_oben: door(WOOD.eiche, true, true),
  tuer_eiche_unten: door(WOOD.eiche, false, true),
  tuer_fichte_oben: door(WOOD.fichte, true, false),
  tuer_fichte_unten: door(WOOD.fichte, false, false),
  sprengfass_oben: barrelTop,
  sprengfass_seite: barrelSide,
  dorfstein: villageStone,
  waechterstein: guardStone,
  pfad_oben: pathTop,
  lehmputz: plaster,
  laterne: lantern,
};

