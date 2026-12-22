/**
 * Unter der Erde (ab Version 0.6): Moosgrotten, Kristallgrotten, Tropfsteinhöhlen und die Versunkene Werkstatt.
 * IDs und Reihenfolge der `defineStates`-Aufrufe sind Teil des Speicherformats: nur hinten anhängen.
 */
import './blocksDorf'; // vorher: die Zustands-IDs werden fortlaufend vergeben
import { define, defineStates, RenderLayer, Shape, type Box } from './blockCore';
import type { TextureName } from './textures';

const PICK = { tool: 'spitzhacke', harvestTier: 0 } as const;

/** Weicher Boden der Moosgrotten: federt Stürze ab. */
export const CAVE_MOSS = define(200, { key: 'grottenmoos', name: 'Grottenmoos', all: 'grottenmoos', hardness: 0.3, tool: 'schaufel', mapColor: 0x4f7a34 });

/** Hängeranke: Zustand 0 = Mitte, 1 = Spitze, 2 und 3 dasselbe mit Leuchtbeeren. Man kann daran klettern. */
export const VINE = defineStates(201, 4, (s) => ({
  key: 'haengeranke',
  name: 'Hängeranke',
  all: (['ranke', 'ranke_spitze', 'ranke_beeren', 'ranke_spitze_beeren'] as const)[s],
  icon: 'ranke_spitze',
  shape: Shape.Cross,
  layer: RenderLayer.Cutout,
  solid: false,
  opaque: false,
  climbable: true,
  randomTicks: true,
  interactive: s >= 2,
  lightEmission: s >= 2 ? 13 : 0,
  hardness: 0,
  kind: 'ranke',
  mapColor: 0x5a8a3c,
}));
export const CAVE_LEAF = define(202, { key: 'grottenblatt', name: 'Grottenblatt', all: 'grottenblatt', shape: Shape.Cross, layer: RenderLayer.Cutout, solid: false, opaque: false, hardness: 0, kind: 'grottenpflanze', mapColor: 0x6a9a44 });

export const CRYSTAL_COLORS = ['violett', 'tuerkis', 'rosa'] as const;
const CRYSTAL_NAME = ['Violetter', 'Türkiser', 'Rosa'];
const CRYSTAL_MAP = [0xa878f0, 0x4fd0d8, 0xf088c0];
/** Kristallblöcke: durchscheinend und schwach leuchtend. */
export const CRYSTALS: number[] = CRYSTAL_COLORS.map((c, i) =>
  define(203 + i, { key: `kristall_${c}`, name: `${CRYSTAL_NAME[i]} Kristall`, all: `kristall_${c}` as TextureName, layer: RenderLayer.Translucent, opaque: false, cullSame: true, lightEmission: 13, hardness: 1, ...PICK, mapColor: CRYSTAL_MAP[i] }),
);
/** Kristalldrusen; Zustand 0 = auf dem Boden, 1 = an der Decke. */
export const CLUSTERS: number[][] = CRYSTAL_COLORS.map((c, i) =>
  defineStates(206 + i, 2, (s) => ({
    key: `druse_${c}`,
    name: `${['Violette', 'Türkise', 'Rosa'][i]} Druse`,
    all: (s ? `druse_${c}_decke` : `druse_${c}`) as TextureName,
    icon: `druse_${c}` as TextureName,
    shape: Shape.Cross,
    layer: RenderLayer.Cutout,
    solid: false,
    opaque: false,
    lightEmission: 10,
    hardness: 0.3,
    tool: 'spitzhacke',
    kind: 'druse',
    mapColor: CRYSTAL_MAP[i],
  })),
);
/** Fels der Kristallgrotten. */
export const GLITTER_STONE = define(209, { key: 'glitzerfels', name: 'Glitzerfels', all: 'glitzerfels', hardness: 1.6, ...PICK, mapColor: 0x5a5470 });
export const DRIPSTONE = define(210, { key: 'tropfstein', name: 'Tropfstein', top: 'tropfstein_oben', side: 'tropfstein', hardness: 1.4, ...PICK, mapColor: 0xa88a68 });

const CONE: Box[][] = [
  [[7, 6, 7, 9, 16, 9], [6, 11, 6, 10, 16, 10]],
  [[5, 0, 5, 11, 16, 11]],
  [[4, 0, 4, 12, 16, 12], [2, 11, 2, 14, 16, 14]],
];
const flip = (b: Box): Box => [b[0], 16 - b[4], b[2], b[3], 16 - b[1], b[5]];
/** Tropfsteinzapfen: 0–2 hängend (Spitze, Mitte, Ansatz), 3–5 stehend. */
export const CONES = defineStates(211, 6, (s) => ({
  key: 'zapfen',
  name: 'Tropfsteinzapfen',
  all: 'tropfstein',
  icon: 'zapfen',
  shape: Shape.Box,
  boxes: s < 3 ? CONE[s] : CONE[s - 3].map(flip),
  hardness: 0.8,
  tool: 'spitzhacke',
  kind: 'zapfen',
  mapColor: 0xb89a74,
}));

export const GEAR_BRICK = define(212, { key: 'zahnradziegel', name: 'Zahnradziegel', all: 'zahnradziegel', hardness: 2, ...PICK, mapColor: 0x7a5a48 });
export const COPPER_PLATES = define(213, { key: 'kupferplatten', name: 'Kupferplatten', all: 'kupferplatten', hardness: 2, ...PICK, mapColor: 0xb8683c });

/** Horchstein: gibt ein Signal, wenn in der Nähe etwas zu hören ist. Zustand 1 = hat etwas gehört. */
export const LISTEN_STONE = defineStates(214, 2, (s) => ({
  key: 'horchstein',
  name: 'Horchstein',
  top: s ? 'horchstein_an' : 'horchstein',
  side: 'horchstein_seite',
  bottom: 'polierter_tiefenstein',
  shape: Shape.Box,
  boxes: [[0, 0, 0, 16, 9, 16]],
  lightEmission: s ? 7 : 0,
  hardness: 1.5,
  ...PICK,
  kind: 'horchstein',
  mapColor: 0x3a4a6a,
}));
