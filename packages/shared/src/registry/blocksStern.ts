/**
 * Sternkunde (ab Version 0.3): Sternenlinse und Falterglas.
 * IDs und Reihenfolge der `defineStates`-Aufrufe sind Teil des Speicherformats: nur hinten anhängen.
 */
import './blocksDeko'; // vorher: die Zustands-IDs werden fortlaufend vergeben
import { define, defineStates, RenderLayer, Shape, type Box } from './blockCore';

function rotateY(b: Box, times: number): Box {
  let r = b;
  for (let i = 0; i < times; i++) r = [16 - r[5], r[1], r[0], 16 - r[2], r[4], r[3]];
  return r;
}

/** Fernrohr auf einem Ständer, schräg nach oben gerichtet (Grundform blickt nach Norden, −Z). */
const LENS: Box[] = [
  [3, 0, 3, 13, 2, 13],
  [7, 2, 7, 9, 7, 9],
  [7, 5, 11, 9, 7, 15],
  [6, 6, 8, 10, 10, 13],
  [5.5, 8, 4, 10.5, 13, 9],
  [5, 10, 0, 11, 16, 5],
];

/** Sternenlinse; Zustand = Richtung (0–3), +4 = wach (zeigt den Weg zum Sternenrand). */
export const STAR_LENS = defineStates(182, 8, (s) => ({
  key: 'sternenlinse',
  name: 'Sternenlinse',
  all: 'linse_messing',
  shape: Shape.Box,
  boxes: LENS.map((b) => rotateY(b, s & 3)),
  boxTex: ['polierter_tiefenstein', undefined, 'linse_rohr', undefined, 'linse_rohr', s >= 4 ? 'linse_glas_wach' : 'linse_glas'],
  lightEmission: s >= 4 ? 12 : 5,
  hardness: 3,
  tool: 'spitzhacke',
  harvestTier: 0,
  interactive: true,
  kind: 'linse',
  mapColor: 0xc8963c,
}));

/** Linse in einem bestimmten Zustand. */
export const stateOfLens = (s: number): number => STAR_LENS[s & 7];

/** Glutfalter im Glas: kleine Lampe, die flackert, solange man sie stehen lässt. */
export const MOTH_GLASS = define(183, {
  key: 'falterglas',
  name: 'Falterglas',
  all: 'falterglas',
  shape: Shape.Box,
  boxes: [
    [5, 0, 5, 11, 8, 11],
    [6, 8, 6, 10, 10, 10],
  ],
  boxTex: [undefined, 'eiche_rinde'],
  lightEmission: 12,
  hardness: 0.3,
  mapColor: 0xffb04a,
});

// ---------------------------------------------------------------------------
// Sternenrand (ab Version 0.4)
// ---------------------------------------------------------------------------

const PICK = { tool: 'spitzhacke', harvestTier: 0 } as const;

export const RIM_STONE = define(184, { key: 'randstein', name: 'Randstein', all: 'randstein', hardness: 1.5, ...PICK, mapColor: 0x8c84b4 });
export const STAR_MOSS = define(185, { key: 'sternmoos', name: 'Sternmoos', top: 'sternmoos', side: 'sternmoos_seite', bottom: 'randstein', hardness: 0.7, tool: 'schaufel', mapColor: 0x3f8f9a });
export const STAR_GLASS = define(186, { key: 'sternglas', name: 'Sternglas', all: 'sternglas', layer: RenderLayer.Translucent, opaque: false, cullSame: true, lightEmission: 11, hardness: 0.6, ...PICK, mapColor: 0x9ad8ff });
export const GLOW_FERN = define(187, { key: 'leuchtfarn', name: 'Leuchtfarn', all: 'leuchtfarn', shape: Shape.Cross, layer: RenderLayer.Cutout, solid: false, opaque: false, lightEmission: 8, hardness: 0, mapColor: 0x6af0d0 });

/** Sternlaterne: brennt, bis die Fahlmotte ihr Licht frisst. Zustand 1 = entzündet. */
export const STAR_LANTERN = defineStates(188, 2, (on) => ({
  key: 'sternlaterne',
  name: 'Sternlaterne',
  all: on ? 'sternlaterne_an' : 'sternlaterne',
  shape: Shape.Box,
  boxes: [
    [3, 0, 3, 13, 2, 13],
    [4, 2, 4, 12, 12, 12],
    [3, 12, 3, 13, 14, 13],
    [6, 14, 6, 10, 16, 10],
  ],
  boxTex: ['randziegel', undefined, 'randziegel', 'randziegel'],
  lightEmission: on ? 15 : 0,
  hardness: 1.5,
  ...PICK,
  interactive: true,
  kind: 'sternlaterne',
  mapColor: 0xe8f4ff,
}));
export const RIM_BRICK = define(189, { key: 'randziegel', name: 'Randziegel', all: 'randziegel', hardness: 2, ...PICK, mapColor: 0x6e6698 });

/** Kokon der Fahlmotte; Zustand 1 = leer. */
export const COCOON = defineStates(190, 2, (empty) => ({
  key: 'kokon',
  name: empty ? 'Leerer Kokon' : 'Kokon',
  all: empty ? 'kokon_leer' : 'kokon',
  shape: Shape.Box,
  boxes: [
    [4, 0, 4, 12, 3, 12],
    [2, 3, 2, 14, 12, 14],
    [4, 12, 4, 12, 16, 12],
  ],
  lightEmission: empty ? 0 : 6,
  hardness: -1,
  resistance: 1e6,
  interactive: true,
  kind: 'kokon',
  inCatalog: false,
  mapColor: 0xd8d0c0,
}));

/** Lichtherz: hält feindliche Kreaturen im weiten Umkreis fern. */
export const LIGHT_HEART = define(191, {
  key: 'lichtherz',
  name: 'Lichtherz',
  all: 'lichtherz',
  shape: Shape.Box,
  boxes: [
    [4, 4, 4, 12, 12, 12],
    [6, 1, 6, 10, 15, 10],
    [1, 6, 6, 15, 10, 10],
    [6, 6, 1, 10, 10, 15],
  ],
  lightEmission: 15,
  hardness: 1,
  mapColor: 0xfff0b0,
});
export const SILVER_LEAVES = define(192, { key: 'silberlaub', name: 'Silberlaub', all: 'silberlaub', layer: RenderLayer.Cutout, opaque: false, lightFilter: 1, hardness: 0.2, mapColor: 0xc8d8f0 });
export const SILVER_LOG = define(193, { key: 'silberstamm', name: 'Silberstamm', top: 'silberstamm_oben', side: 'silberstamm', hardness: 2, tool: 'axt', mapColor: 0xb8b4d0 });
export const SILVER_PLANKS = define(194, { key: 'silberbretter', name: 'Silberbretter', all: 'silberbretter', hardness: 2, tool: 'axt', mapColor: 0xc4c0dc });
