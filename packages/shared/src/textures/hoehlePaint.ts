/** Texturen für Höhlenlandschaften und die Versunkene Werkstatt (Version 0.6). */
import type { TextureName } from '../registry/textures';
import { bevel, cut, mix, patches, ramp, S, shade, sprite, tileNoise, type Canvas, type Painter } from './canvas';

const MOSS = [0x3a5e28, 0x4a7430, 0x5c8a3a, 0x72a048];
const moss: Painter = (c, rng) => {
  patches(c, rng, MOSS, 4, 0.55);
  for (let i = 0; i < 10; i++) c.set(rng.int(0, 15), rng.int(0, 15), i % 3 ? 0x8cb858 : 0x2f4e22);
};

/** Ranke: gewundener Stängel mit Blättern links und rechts; `tip` = endet unten. */
const vine = (tip: boolean, berries: boolean): Painter =>
  cut((c) => {
    const end = tip ? 12 : 16;
    for (let y = 0; y < end; y++) {
      const x = 7 + (y % 8 < 4 ? 0 : 1);
      c.set(x, y, 0x3f6a2a);
      c.set(x + 1, y, 0x5a8a3c);
    }
    for (const [x, y, d] of [[6, 1, -1], [10, 3, 1], [6, 6, -1], [10, 8, 1], [6, 11, -1], [10, 13, 1]] as const) {
      if (y > end) continue;
      c.set(x, y, 0x5a8a3c);
      c.set(x + d, y, 0x72a048);
      c.set(x + d * 2, y, 0x8cb858);
      c.set(x + d, y + 1, 0x4a7430);
      c.set(x + d * 2, y + 1, 0x5a8a3c);
    }
    if (!berries) return;
    for (const [x, y] of [[4, 4], [11, 6], [5, 9]] as const) {
      for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) c.set(x + dx, y + dy, dy ? 0xe8842a : 0xffc24a);
      c.set(x, y, 0xfff0a6);
      c.set(x + 1, y - 1, 0x3f6a2a);
    }
  });

const CRYSTAL: Record<string, [number, number, number, number]> = {
  violett: [0x6a3fc0, 0x9468e8, 0xbc9cff, 0xf0e4ff],
  tuerkis: [0x1f8a98, 0x3cb8c4, 0x7ce8e8, 0xe0ffff],
  rosa: [0xb0447c, 0xdc6ca4, 0xff9ccc, 0xffe6f4],
};
/** Kristallblock: grosse schräge Facetten mit hellen Kanten. */
const crystal = (key: string): Painter =>
  cut((c) => {
    const [d, m, l, h] = CRYSTAL[key];
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const a = (x + y * 2) % 16;
        const b = (x * 2 - y + 32) % 16;
        const edge = a === 0 || b === 0;
        c.set(x, y, edge ? h : a < 6 ? (b < 8 ? m : l) : b < 8 ? d : m, edge ? 235 : 190);
      }
  });
/** Druse: mehrere spitze Säulen, die mittlere am höchsten. */
const cluster = (key: string, ceiling: boolean): Painter =>
  cut((c) => {
    const [d, m, l, h] = CRYSTAL[key];
    const put = (x: number, y: number, v: number): void => c.set(x, ceiling ? 15 - y : y, v);
    for (const [x0, top, w] of [[2, 9, 3], [5, 5, 3], [8, 2, 3], [11, 7, 3], [13, 11, 2]] as const)
      for (let y = top; y < 16; y++) {
        const inset = y === top ? 1 : 0;
        for (let x = inset; x < w - (w > 2 ? inset : 0); x++) put(x0 + x, y, y === top ? h : x === 0 ? l : x === w - 1 ? d : m);
      }
  });

const glitter: Painter = (c, rng) => {
  const n = tileNoise(rng, 4);
  c.fill((x, y) => ramp([0x453f5a, 0x524c69, 0x605a78, 0x6c6686], n(x, y) * 0.99));
  for (let i = 0; i < 9; i++) c.set(rng.int(0, 15), rng.int(0, 15), [0xbc9cff, 0x7ce8e8, 0xff9ccc][i % 3]);
};
const DRIP = [0x8a6c4c, 0x9c7c58, 0xae8e68, 0xc0a27c];
const drip: Painter = (c, rng) => {
  const n = tileNoise(rng, 8);
  c.fill((x, y) => {
    // Senkrechte Sinterstreifen
    const v = ((x * 7 + 3) % 5) / 5;
    return y % 6 === 5 ? shade(ramp(DRIP, v), 0.86) : ramp(DRIP, Math.min(0.99, v * 0.6 + n(x, y) * 0.4));
  });
};
const dripTop: Painter = (c) => c.fill((x, y) => ramp(DRIP, (Math.floor(Math.hypot(x - 7.5, y - 7.5)) % 3) / 3 + 0.1));

/** Ziegel mit eingelassenem Zahnrad. */
const gear = (c: Canvas, cx: number, cy: number, r: number, base: number): void => {
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const [dx, dy] = [x - cx, y - cy];
      const d = Math.hypot(dx, dy);
      const tooth = Math.cos(Math.atan2(dy, dx) * 8) > 0.1 ? 1.1 : 0;
      if (d <= r + tooth && d > 1.6) c.set(x, y, d > r - 0.9 ? shade(base, 0.8) : dx + dy < -1 ? shade(base, 1.2) : base);
    }
};
const gearBrick: Painter = (c) => {
  c.fill((x, y) => {
    const row = Math.floor(y / 8);
    if (y % 8 === 7 || (x + row * 8) % 16 === 15) return 0x3a2c28;
    return y % 8 === 0 ? 0x8a6a58 : (x * 7 + y * 3) % 11 === 0 ? 0x6e5244 : 0x7a5a4a;
  });
  gear(c, 7.5, 7.5, 4.6, 0xc87a3c);
};
const plates: Painter = (c, rng) => {
  const n = tileNoise(rng, 8);
  c.fill((x, y) => (x % 8 === 7 || y % 8 === 7 ? 0x7a3f22 : ramp([0xa85c34, 0xb86a3e, 0xc87a4a], n(x, y) * 0.99)));
  for (const [x, y] of [[1, 1], [5, 1], [1, 5], [5, 5]]) for (const [ox, oy] of [[0, 0], [8, 0], [0, 8], [8, 8]]) c.set(x + ox, y + oy, 0xe8a878);
  // Etwas Grünspan
  for (let i = 0; i < 8; i++) c.set(rng.int(0, 15), rng.int(0, 15), 0x5a9a84);
};

/** Horchstein von oben: Ohrmuschel aus Ringen, erwacht leuchten sie. */
const listen = (on: boolean): Painter => (c) => {
  c.fill((x, y) => ((x * 3 + y * 5) % 9 === 0 ? 0x3a4258 : 0x2e3548));
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const d = Math.hypot(x - 7.5, y - 7.5) + (Math.atan2(y - 7.5, x - 7.5) / Math.PI) * 1.1;
      if (d < 7 && Math.floor(d) % 2 === 0) c.set(x, y, on ? mix(0x3cb8c4, 0xe0ffff, 1 - d / 7) : 0x56608a);
    }
  bevel(c, 0x5a6484, 0x1c2130);
};

export const HOEHLE_BLOCK_PAINTERS: Partial<Record<TextureName, Painter>> = {
  grottenmoos: moss,
  ranke: vine(false, false),
  ranke_spitze: vine(true, false),
  ranke_beeren: vine(false, true),
  ranke_spitze_beeren: vine(true, true),
  grottenblatt: sprite(
    ['', '', '', '......ll........', '.....lmml...l...', '.....lmdml.lml..', '..l...lmdlmdml..', '.lml...ldmdml...', '.lmdl..ldddl....', '..lmdl..dd..ll..', '...lmdl.dd.lmml.', '....lmdldddmdl..', '.....lmdddml....', '......lddl......', '.......dd.......', '.......dd.......'],
    { l: 0x8cb858, m: 0x6a9a44, d: 0x3f6a2a },
  ),
  kristall_violett: crystal('violett'),
  kristall_tuerkis: crystal('tuerkis'),
  kristall_rosa: crystal('rosa'),
  druse_violett: cluster('violett', false),
  druse_violett_decke: cluster('violett', true),
  druse_tuerkis: cluster('tuerkis', false),
  druse_tuerkis_decke: cluster('tuerkis', true),
  druse_rosa: cluster('rosa', false),
  druse_rosa_decke: cluster('rosa', true),
  glitzerfels: glitter,
  tropfstein: drip,
  tropfstein_oben: dripTop,
  zahnradziegel: gearBrick,
  kupferplatten: plates,
  horchstein: listen(false),
  horchstein_an: listen(true),
  horchstein_seite: (c, rng) => {
    const n = tileNoise(rng, 4);
    c.fill((x, y) => (y === 7 ? 0x56608a : ramp([0x262c3c, 0x2e3548, 0x3a4258], n(x, y) * 0.99)));
  },
};

export const HOEHLE_ITEM_PAINTERS: Partial<Record<TextureName, Painter>> = {
  zapfen: sprite(
    ['..kkkkkkkkkkkk..', '..kddmmlllmmdk..', '...kdmmllmmdk...', '....kdmllmdk....', '....kdmllmdk....', '.....kmllmk.....', '.....kmlmdk.....', '.....kdlmdk.....', '......kldk......', '......kldk......', '......kldk......', '.......lk.......', '.......lk.......', '.......lk.......', '........k.......'],
    { k: 0x5a4430, d: 0x8a6c4c, m: 0xae8e68, l: 0xd0b48c },
  ),
  leuchtbeere: sprite(
    ['', '', '.......gg.......', '......gGg.......', '.....g..gg......', '....bbb.g.......', '...byybb.g......', '...bywyb.bbb....', '...bbybbbyybb...', '....bbb.bywyb...', '........bbybb...', '.........bbb....'],
    { g: 0x4a7430, G: 0x8cb858, b: 0xd8701c, y: 0xffb63a, w: 0xfff6c0 },
  ),
  kristallsplitter: sprite(
    ['', '', '.........k......', '........klk.....', '........kllk....', '...k...kmllk....', '..klk..kmhlk....', '..klmk.kmhlk....', '..kmlk.kmhlk.k..', '...kmlkkmhlkklk.', '...kmlkkmllkmlk.', '....kmkkmlkkmk..', '.....kkdmk.kk...', '.......kk.......'],
    { k: 0x3a2a5a, d: 0x6a3fc0, m: 0x9468e8, l: 0x7ce8e8, h: 0xffffff },
  ),
  lauscherfell: sprite(
    ['', '', '..dd........dd..', '.dmmd.dddd.dmmd.', '.dmmmdmmmmdmmmd.', '..dmmmmllmmmmd..', '...dmmllllmmd...', '...dmmllllmmd...', '..dmmmmllmmmmd..', '..dmmmmmmmmmmd..', '.dmmmdmmmmdmmmd.', '.dmmd.dmmd.dmmd.', '..dd...dd...dd..'],
    { d: 0x23283a, m: 0x3e4660, l: 0x6a7698 },
  ),
  grubenhelm: sprite(
    ['', '', '', '......yyyy......', '.....yYwwYy.....', '...dddywwyddd...', '..dllldyydllld..', '..dlmmmddmmmmd..', '.dlmmmmmmmmmmmd.', '.dlmmmmmmmmmmmd.', '.dmmdddddddmmmd.', '.dmmd.....dmmmd.', '.ddd.......ddd..'],
    { d: 0x5a3418, m: 0xb8683c, l: 0xe8a878, y: 0xc8862a, Y: 0xffd35a, w: 0xfff8d8 },
  ),
};
