/**
 * Einrichtung und Kräuterkunde (ab Version 0.3): Teppiche, buntes Glas, Blumentöpfe, Schrifttafel, Kräuterkessel.
 * IDs und Reihenfolge der `defineStates`-Aufrufe sind Teil des Speicherformats: nur hinten anhängen.
 */
import './blocksGlimm'; // vorher: die Zustands-IDs werden fortlaufend vergeben
import { define, defineStates, RenderLayer, Shape, type Box } from './blockCore';
import { BROWN_MUSHROOM, DAISY, FERN, LAVENDER, SAPLINGS, SPOT_MUSHROOM, STAR_FLOWER, WOOL_COLORS } from './blocksExtra';
import type { TextureName } from './textures';

// Grundblöcke aus blocks.ts (dort erst nach dieser Datei definiert, darum hier als feste IDs)
const CACTUS = 16;
const SUNCUP = 21;
const EMBER_POPPY = 22;
const DRY_SHRUB = 23;

const ADJ = ['Weisser', 'Grauer', 'Schwarzer', 'Roter', 'Gelber', 'Grüner', 'Blauer', 'Violetter'];
const ADJ_N = ['Weisses', 'Graues', 'Schwarzes', 'Rotes', 'Gelbes', 'Grünes', 'Blaues', 'Violettes'];
const COLOR = [0xeeeae0, 0x8a8790, 0x2b2830, 0xc8403a, 0xe8bf3c, 0x5a9a3c, 0x3f68c0, 0x8a50b8];

/** Teppiche in den acht Wollfarben. */
export const CARPETS: number[] = WOOL_COLORS.map((c, i) =>
  define(163 + i, { key: `teppich_${c}`, name: `${ADJ[i]} Teppich`, all: `wolle_${c}` as TextureName, shape: Shape.Box, boxes: [[0, 0, 0, 16, 1, 16]], hardness: 0.1, kind: 'teppich', mapColor: COLOR[i] }),
);

/** Buntes Glas in den acht Wollfarben. */
export const STAINED_GLASS: number[] = WOOL_COLORS.map((c, i) =>
  define(171 + i, { key: `buntglas_${c}`, name: `${ADJ_N[i]} Glas`, all: `buntglas_${c}` as TextureName, layer: RenderLayer.Translucent, opaque: false, cullSame: true, hardness: 0.3, mapColor: COLOR[i] }),
);

/** Was in einen Blumentopf passt (Zustand = Index + 1). */
export const POT_PLANTS: number[] = [SUNCUP, EMBER_POPPY, LAVENDER, STAR_FLOWER, DAISY, BROWN_MUSHROOM, SPOT_MUSHROOM, FERN, DRY_SHRUB, CACTUS, ...SAPLINGS];
const PLANT_TEX: TextureName[] = ['sonnenkelch', 'glutmohn', 'lavendel', 'sternblume', 'margerite', 'braunpilz', 'fleckenpilz', 'farn', 'duerrstrauch', 'kaktus_seite', 'setzling_eiche', 'setzling_birke', 'setzling_fichte', 'setzling_akazie', 'setzling_tropen'];
const POT: Box[] = [
  [5, 0, 5, 11, 5, 11],
  [4, 5, 4, 12, 7, 12],
];
/** Blumentopf; Zustand 0 = leer, sonst Index in `POT_PLANTS` + 1. */
export const FLOWER_POT = defineStates(179, 1 + POT_PLANTS.length, (s) => {
  const cactus = POT_PLANTS[s - 1] === CACTUS;
  return {
    key: 'blumentopf',
    name: 'Blumentopf',
    all: 'topf',
    top: 'topf_oben',
    shape: Shape.Box,
    boxes: cactus ? [...POT, [6, 7, 6, 10, 15, 10]] : POT,
    boxTex: cactus ? [undefined, undefined, 'kaktus_seite'] : undefined,
    plant: s > 0 && !cactus ? PLANT_TEX[s - 1] : undefined,
    hardness: 0,
    interactive: true,
    kind: 'topf',
    mapColor: 0xb0603c,
  };
});

/** Kräuterkessel; Zustand 1 = brodelt. */
export const KETTLE = defineStates(180, 2, (on) => ({
  key: 'kraeuterkessel',
  name: 'Kräuterkessel',
  top: on ? 'kessel_oben_an' : 'kessel_oben',
  side: 'kessel_seite',
  bottom: 'kessel_seite',
  shape: Shape.Box,
  boxes: [
    [2, 3, 2, 14, 13, 14],
    [1, 11, 1, 15, 14, 15],
    [2, 0, 2, 5, 3, 5],
    [11, 0, 2, 14, 3, 5],
    [2, 0, 11, 5, 3, 14],
    [11, 0, 11, 14, 3, 14],
  ],
  lightEmission: on ? 9 : 0,
  hardness: 3,
  tool: 'spitzhacke',
  harvestTier: 0,
  interactive: true,
  kind: 'kessel',
  mapColor: 0x8a4f34,
}));

function rotateY(b: Box, times: number): Box {
  let r = b;
  for (let i = 0; i < times; i++) r = [16 - r[5], r[1], r[0], 16 - r[2], r[4], r[3]];
  return r;
}

/** Schrifttafel: 0–3 = auf Pfosten, 4–7 = an der Wand; Richtung, in die die Schrift zeigt. */
export const SIGN = defineStates(181, 8, (s) => ({
  key: 'schrifttafel',
  name: 'Schrifttafel',
  all: 'eiche_bretter',
  icon: 'schrifttafel',
  shape: Shape.Box,
  solid: false,
  boxes: (s < 4 ? ([[0, 7, 7, 16, 16, 9], [7, 0, 7, 9, 7, 9]] as Box[]) : ([[0, 4, 14, 16, 13, 16]] as Box[])).map((b) => rotateY(b, s & 3)),
  boxTex: [undefined, 'eiche_rinde'],
  hardness: 1,
  tool: 'axt',
  interactive: true,
  kind: 'tafel',
  mapColor: 0xb0814d,
}));
