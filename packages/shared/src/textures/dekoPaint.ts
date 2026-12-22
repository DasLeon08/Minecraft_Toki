/** Texturen für Einrichtung und Kräuterkunde. */
import type { TextureName } from '../registry/textures';
import { bevel, cut, mix, patches, ramp, S, shade, sprite, tileNoise, type Painter } from './canvas';

const GLASS_COLORS: Record<string, number> = { weiss: 0xf2f4f6, grau: 0x8c8f98, schwarz: 0x2c2a34, rot: 0xd04a40, gelb: 0xf0c84a, gruen: 0x66b04a, blau: 0x4a78d8, violett: 0x9a5cc8 };

/** Buntes Glas: farbiger Rahmen, durchscheinende Fläche mit Bleirute und Glanz. */
const stained = (base: number): Painter =>
  cut((c) => {
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const e = Math.min(x, y, 15 - x, 15 - y);
        if (e === 0) c.set(x, y, shade(base, 0.72), 255);
        else if (x === 8 || y === 8) c.set(x, y, shade(base, 0.8), 235);
        else c.set(x, y, (x + y) % 7 === 0 ? shade(base, 1.18) : base, 150);
      }
    for (let i = 2; i < 6; i++) c.set(i, 8 - i, 0xffffff, 190);
  });

const clayPot: Painter = (c, rng) => {
  patches(c, rng, [0xa4553a, 0xb4623f, 0xc27048], 8, 0.4);
  for (let x = 0; x < S; x++) {
    c.set(x, 9, 0x8a4430);
    c.set(x, 10, 0xd4845a);
  }
};
const potTop: Painter = (c, rng) => {
  clayPot(c, rng);
  // Erde in der Mitte (Ausschnitt 4–12)
  for (let y = 5; y < 11; y++) for (let x = 5; x < 11; x++) c.set(x, y, (x * 3 + y * 5) % 7 < 3 ? 0x5a3a24 : 0x6b4329);
};

/** Kupferkessel: gehämmerte Platten mit Nieten. */
const kettle: Painter = (c, rng) => {
  const n = tileNoise(rng, 4);
  c.fill((x, y) => ramp([0x8a4a30, 0xa45a38, 0xba6c44, 0xcc8052], n(x, y) * 0.99));
  for (let x = 0; x < S; x++) {
    c.set(x, 4, 0x6a3422);
    c.set(x, 3, 0xe09a68);
  }
  for (const x of [2, 7, 13]) c.set(x, 6, 0xf0b484);
  bevel(c, 0xd88a5a, 0x5e2e1e);
};
const kettleTop = (on: boolean): Painter => (c, rng) => {
  kettle(c, rng);
  const n = tileNoise(rng, 4);
  for (let y = 3; y < 13; y++)
    for (let x = 3; x < 13; x++) {
      const e = Math.min(x - 3, y - 3, 12 - x, 12 - y);
      if (e === 0) c.set(x, y, 0x3a1c14);
      else c.set(x, y, on ? ramp([0x3f8a4a, 0x5cb45a, 0x8ae07a, 0xd8ffb0], n(x, y) * 0.99) : ramp([0x24466e, 0x2d5a8c, 0x3a6ea6], n(x, y) * 0.99));
    }
  if (on) for (const [x, y] of [[5, 6], [9, 5], [7, 9], [10, 10]]) c.set(x, y, 0xf4ffe0);
};

const sign = sprite(
  ['', '..dddddddddddd..', '.dllllllllllllD.', '.dmmmmmmmmmmmmD.', '.dmkkkmkkkkmkmD.', '.dmmmmmmmmmmmmD.', '.dmkkmkkmkkkmmD.', '.dmmmmmmmmmmmmD.', '.dDDDDDDDDDDDDD.', '.......hH.......', '.......hH.......', '.......hH.......', '.......hH.......', '.......hH.......'],
  { d: 0x6e4a28, D: 0x5a3a1e, m: 0xbb8a55, l: 0xd8ac74, k: 0x3a2614, h: 0x7c5834, H: 0x5a3a1e },
);

/** Rundschild: Holzbretter, Eisenrand und Buckel. */
const shield: Painter = cut((c) => {
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const d = Math.hypot(x - 7.5, y - 7.5);
      if (d > 7.4) continue;
      if (d > 6.2) c.set(x, y, x + y < 15 ? 0xd8dce4 : 0x8a8e99);
      else if (d < 2.3) c.set(x, y, x + y < 14 ? 0xeef0f4 : 0x9a9eaa);
      else if (x % 4 === 3) c.set(x, y, 0x5a3a1e);
      else c.set(x, y, Math.abs(x - 7.5) < 1 || Math.abs(y - 7.5) < 1 ? 0xf0a63a : 0xa87846);
    }
  for (const [x, y] of [[3, 3], [12, 3], [3, 12], [12, 12]]) c.set(x, y, 0xeef0f4);
});

const FLASK = ['', '......kkkk......', '......kccK......', '.......gg.......', '......g..G......', '......g..G......', '.....g....G.....', '....g......G....', '...gLLLLLLLlG...', '...gLllllllmG...', '...gLlllllmmG...', '...gLllllmmmG...', '....gmmmmmmG....', '.....GGGGGG.....'];
const flask = (liquid: number | null, mark: '' | 'lang' | 'stark' = ''): Painter => (c, rng) => {
  const rows = FLASK.map((r) => (liquid === null ? r.replace(/[Llm]/g, '.') : r));
  sprite(rows, { k: 0x8a6238, c: 0xb8864e, K: 0x6a4826, g: 0xe4f2f8, G: 0x9ab8c8, L: mix(liquid ?? 0, 0xffffff, 0.55), l: liquid ?? 0, m: shade(liquid ?? 0, 0.72) })(c, rng);
  if (mark === 'lang') for (const [x, y] of [[6, 4], [7, 4], [8, 4], [9, 4]]) c.set(x, y, 0xffc84c);
  if (mark === 'stark') for (const [x, y] of [[6, 4], [7, 4], [8, 4], [9, 4], [6, 5], [9, 5]]) c.set(x, y, 0x4fe0c8);
};

const LIQUID: Record<string, number> = { heilung: 0xe8484a, eile: 0xf6cc42, sprung: 0x6a8cf0, federleicht: 0xd8e4c0, nachtsicht: 0x8e5cd0, wasseratmung: 0x3aa0d8, feuerschutz: 0xf08030, kraft: 0xc03a68 };
const elixirs: Partial<Record<TextureName, Painter>> = {};
for (const [k, v] of Object.entries(LIQUID)) for (const m of ['', 'lang', 'stark'] as const) elixirs[`elixier_${k}${m ? `_${m}` : ''}` as TextureName] = flask(v, m);

/** Messing: warme Platten mit Reifen. */
const brass = (rings: number[]): Painter => (c, rng) => {
  const n = tileNoise(rng, 4);
  c.fill((x, y) => ramp([0x9a6a24, 0xb8822e, 0xd09a3c, 0xe4b456], n(x, y) * 0.99));
  for (const y of rings) for (let x = 0; x < S; x++) {
    c.set(x, y, 0xf6d88a);
    c.set(x, y + 1, 0x6e4818);
  }
  bevel(c, 0xf0c868, 0x7a5220);
};
/** Linse in einer Messingfassung; wach spiegeln sich Sterne darin. */
const lensGlass = (awake: boolean): Painter => (c, rng) => {
  brass([])(c, rng);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
      if (d < 2.4) c.set(x, y, awake ? ((x * 5 + y * 3) % 7 === 0 ? 0xffffff : 0x5a4ad0) : x + y < 14 ? 0x9ad0f0 : 0x2f5a90);
    }
};
/** Glas mit einem Glutfalter (Ausschnitt 5–11 × 8–16). */
const mothGlass: Painter = cut((c) => {
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const edge = x === 5 || x === 10 || y === 8 || y === 15;
      c.set(x, y, edge ? 0xe4f2f8 : 0xffe0a0, edge ? 235 : 120);
    }
  for (const [x, y, k] of [[6, 11, 0xff9a2e], [9, 11, 0xff9a2e], [6, 12, 0xffc45c], [9, 12, 0xffc45c], [7, 11, 0x5a3018], [8, 11, 0x5a3018], [7, 12, 0xfff2b8], [8, 12, 0xfff2b8], [7, 13, 0xfff2b8], [8, 13, 0xffd878]] as const) c.set(x, y, k, 255);
});

export const DEKO_BLOCK_PAINTERS: Partial<Record<TextureName, Painter>> = {
  ...Object.fromEntries(Object.entries(GLASS_COLORS).map(([k, v]) => [`buntglas_${k}`, stained(v)])),
  topf: clayPot,
  topf_oben: potTop,
  kessel_seite: kettle,
  kessel_oben: kettleTop(false),
  kessel_oben_an: kettleTop(true),
  linse_messing: brass([3, 9]),
  linse_rohr: brass([5, 7, 11]),
  linse_glas: lensGlass(false),
  linse_glas_wach: lensGlass(true),
  falterglas: mothGlass,
};

export const DEKO_ITEM_PAINTERS: Partial<Record<TextureName, Painter>> = {
  schrifttafel: sign,
  rundschild: shield,
  glasflasche: flask(null),
  wasserflasche: flask(0x4a8be0),
  ...elixirs,
};
