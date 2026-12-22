/**
 * Blöcke ab Version 0.2: Bauteile mit Ausrichtung, Feldfrüchte, Erze, Lava, neue Pflanzen.
 * IDs und Reihenfolge der `defineStates`-Aufrufe sind Teil des Speicherformats: nur hinten anhängen.
 */
import { define, defineStates, defineVariants, RenderLayer, Shape, type BlockInput, type Box, type Facing, type ToolType } from './blockCore';
import type { TextureName } from './textures';

const PICK = { tool: 'spitzhacke', harvestTier: 0 } as const;

// ---------------------------------------------------------------------------
// Gestein, Erze, Baustoffe
// ---------------------------------------------------------------------------
export const DEEPSTONE = define(48, { key: 'tiefenstein', name: 'Tiefenstein', all: 'tiefenstein', hardness: 2.5, ...PICK, mapColor: 0x45414f });
export const COPPER_ORE = define(49, { key: 'kupfererz', name: 'Kupfererz', all: 'kupfererz', hardness: 3, tool: 'spitzhacke', harvestTier: 1, mapColor: 0xb06a45 });
export const GOLD_ORE = define(50, { key: 'golderz', name: 'Golderz', all: 'golderz', hardness: 3, tool: 'spitzhacke', harvestTier: 2, mapColor: 0xd9b23c });
export const RUNE_ORE = define(51, { key: 'runenerz', name: 'Runenerz', all: 'runenerz', hardness: 3, tool: 'spitzhacke', harvestTier: 2, lightEmission: 4, mapColor: 0x3fc1b0 });
export const DEEP_IRON_ORE = define(52, { key: 'tiefen_eisenerz', name: 'Eisenerz (tief)', all: 'tiefen_eisenerz', hardness: 4, tool: 'spitzhacke', harvestTier: 1, mapColor: 0xa08a7a });
export const DEEP_GOLD_ORE = define(53, { key: 'tiefen_golderz', name: 'Golderz (tief)', all: 'tiefen_golderz', hardness: 4, tool: 'spitzhacke', harvestTier: 2, mapColor: 0xd9b23c });
export const DEEP_LUMIT_ORE = define(54, { key: 'tiefen_lumiterz', name: 'Lumiterz (tief)', all: 'tiefen_lumiterz', hardness: 4, tool: 'spitzhacke', harvestTier: 2, mapColor: 0x8a5fc0 });
export const DEEP_RUNE_ORE = define(55, { key: 'tiefen_runenerz', name: 'Runenerz (tief)', all: 'tiefen_runenerz', hardness: 4, tool: 'spitzhacke', harvestTier: 2, lightEmission: 4, mapColor: 0x3fc1b0 });
export const EMBER_GLASS = define(56, { key: 'glutglas', name: 'Glutglas', all: 'glutglas', hardness: 50, tool: 'spitzhacke', harvestTier: 3, resistance: 1200, mapColor: 0x2a1622 });
export const STONE_BRICKS = define(57, { key: 'steinziegel', name: 'Steinziegel', all: 'steinziegel', hardness: 1.5, ...PICK, mapColor: 0x7a7684 });
export const POLISHED_STONE = define(58, { key: 'polierter_stein', name: 'Polierter Stein', all: 'polierter_stein', hardness: 1.5, ...PICK, mapColor: 0x8a8694 });
export const POLISHED_DEEPSTONE = define(59, { key: 'polierter_tiefenstein', name: 'Polierter Tiefenstein', all: 'polierter_tiefenstein', hardness: 2.5, ...PICK, mapColor: 0x4f4a5a });
export const MOSSY_COBBLE = define(60, { key: 'moosstein', name: 'Moosstein', all: 'moosstein', hardness: 2, ...PICK, mapColor: 0x5f7a55 });
export const IRON_BLOCK = define(61, { key: 'eisenblock', name: 'Eisenblock', all: 'eisenblock', hardness: 5, tool: 'spitzhacke', harvestTier: 1, mapColor: 0xd5d8de });
export const GOLD_BLOCK = define(62, { key: 'goldblock', name: 'Goldblock', all: 'goldblock', hardness: 3, tool: 'spitzhacke', harvestTier: 2, mapColor: 0xf2c53d });
export const LUMIT_BLOCK = define(63, { key: 'lumitblock', name: 'Lumitblock', all: 'lumitblock', hardness: 5, tool: 'spitzhacke', harvestTier: 2, mapColor: 0x9558d4 });
export const COPPER_BLOCK = define(64, { key: 'kupferblock', name: 'Kupferblock', all: 'kupferblock', hardness: 3, tool: 'spitzhacke', harvestTier: 1, mapColor: 0xc97b50 });

export const WOOL_COLORS = ['weiss', 'grau', 'schwarz', 'rot', 'gelb', 'gruen', 'blau', 'violett'] as const;
const WOOL_NAMES = ['Weisse', 'Graue', 'Schwarze', 'Rote', 'Gelbe', 'Grüne', 'Blaue', 'Violette'];
const WOOL_MAP = [0xeeeae0, 0x8a8790, 0x2b2830, 0xc8403a, 0xe8bf3c, 0x5a9a3c, 0x3f68c0, 0x8a50b8];
/** Wolle in acht Farben (0 = weiss). */
export const WOOL: number[] = WOOL_COLORS.map((c, i) =>
  define(65 + i, { key: `wolle_${c}`, name: `${WOOL_NAMES[i]} Wolle`, all: `wolle_${c}` as TextureName, hardness: 0.8, mapColor: WOOL_MAP[i] }),
);

export const HAY = define(73, { key: 'strohballen', name: 'Strohballen', top: 'stroh_oben', side: 'stroh_seite', hardness: 0.5, mapColor: 0xd9b23c });
export const BOOKSHELF = define(74, { key: 'buecherregal', name: 'Bücherregal', top: 'eiche_bretter', side: 'buecherregal', hardness: 1.5, tool: 'axt', mapColor: 0x9b6e3f });
export const RUNE_TABLE = define(75, {
  key: 'runentisch',
  name: 'Runentisch',
  top: 'runentisch_oben',
  bottom: 'polierter_tiefenstein',
  side: 'runentisch_seite',
  shape: Shape.Box,
  boxes: [
    [0, 0, 0, 16, 9, 16],
    [2, 9, 2, 14, 12, 14],
  ],
  lightFilter: 15,
  lightEmission: 7,
  hardness: 5,
  ...PICK,
  interactive: true,
  resistance: 1200,
  mapColor: 0x3fc1b0,
});
export const ANVIL = define(76, {
  key: 'amboss',
  name: 'Amboss',
  all: 'amboss',
  shape: Shape.Box,
  boxes: [
    [2, 0, 2, 14, 4, 14],
    [5, 4, 4, 11, 10, 12],
    [3, 10, 0, 13, 16, 16],
  ],
  hardness: 5,
  ...PICK,
  interactive: true,
  gravity: true,
  mapColor: 0x4a4a55,
});
export const SPAWNER = define(77, {
  key: 'brutstein',
  name: 'Brutstein',
  all: 'brutstein',
  layer: RenderLayer.Cutout,
  opaque: false,
  lightEmission: 3,
  hardness: 5,
  ...PICK,
  mapColor: 0x503a5a,
});
export const LOOT_CHEST = define(78, {
  key: 'schatztruhe',
  name: 'Schatztruhe',
  top: 'schatztruhe_oben',
  side: 'schatztruhe_seite',
  shape: Shape.Box,
  boxes: [[1, 0, 1, 15, 14, 15]],
  hardness: 2.5,
  tool: 'axt',
  interactive: true,
  kind: 'normal',
  inCatalog: false,
  mapColor: 0x8a6a30,
});

// ---------------------------------------------------------------------------
// Ackerbau
// ---------------------------------------------------------------------------
export const FARMLAND = defineStates(79, 2, (wet) => ({
  key: 'ackerboden',
  name: 'Ackerboden',
  top: wet ? 'acker_feucht' : 'acker_trocken',
  bottom: 'erde',
  side: 'erde',
  shape: Shape.Box,
  boxes: [[0, 0, 0, 16, 15, 16]],
  lightFilter: 15,
  hardness: 0.6,
  tool: 'schaufel',
  kind: 'farmland',
  randomTicks: true,
  inCatalog: false,
  mapColor: 0x6a4129,
}));

const crop = (key: string, name: string, tex: string, max: number) => (stage: number): BlockInput => ({
  key,
  name,
  all: `${tex}_${stage}` as TextureName,
  shape: Shape.Crop,
  layer: RenderLayer.Cutout,
  solid: false,
  opaque: false,
  hardness: 0,
  kind: 'crop',
  randomTicks: true,
  inCatalog: false,
  boxes: [[0, 0, 0, 16, Math.max(3, Math.round((14 * (stage + 1)) / max)), 16]],
  mapColor: 0x8aa040,
});
export const WHEAT = defineStates(80, 8, crop('weizen', 'Weizen', 'weizen', 8));
export const CARROTS = defineStates(81, 4, crop('karotten', 'Karotten', 'karotten', 4));
export const PUMPKIN_STEM = defineStates(82, 4, crop('kuerbisranke', 'Kürbisranke', 'ranke', 4));
export const PUMPKIN = define(83, { key: 'kuerbis', name: 'Kürbis', top: 'kuerbis_oben', side: 'kuerbis_seite', hardness: 1, tool: 'axt', mapColor: 0xe0842a });
export const PUMPKIN_LAMP = define(84, { key: 'kuerbislampe', name: 'Kürbislampe', top: 'kuerbis_oben', side: 'kuerbis_seite', front: 'kuerbis_lampe', hardness: 1, tool: 'axt', lightEmission: 15, mapColor: 0xffb040 });

const plant = (key: string, name: string, extra: Partial<BlockInput> = {}): BlockInput => ({
  key,
  name,
  all: key as TextureName,
  shape: Shape.Cross,
  layer: RenderLayer.Cutout,
  solid: false,
  opaque: false,
  hardness: 0,
  mapColor: 0x5fae3f,
  ...extra,
});

/** Setzlinge: Eiche, Birke, Fichte, Akazie, Tropenholz. */
export const SAPLINGS: number[] = (
  [
    ['setzling_eiche', 'Eichensetzling'],
    ['setzling_birke', 'Birkensetzling'],
    ['setzling_fichte', 'Fichtensetzling'],
    ['setzling_akazie', 'Akaziensetzling'],
    ['setzling_tropen', 'Tropensetzling'],
  ] as const
).map(([key, name], i) => define(85 + i, plant(key, name, { kind: 'sapling', randomTicks: true })));

// ---------------------------------------------------------------------------
// Neue Hölzer und Pflanzen
// ---------------------------------------------------------------------------
const leaves = (key: string, name: string, tex: TextureName, mapColor: number): BlockInput => ({
  key,
  name,
  all: tex,
  layer: RenderLayer.Cutout,
  opaque: false,
  lightFilter: 1,
  cullSame: true,
  hardness: 0.2,
  tint: 2,
  randomTicks: true,
  mapColor,
});
export const ACACIA_LOG = define(90, { key: 'akazienstamm', name: 'Akazienstamm', top: 'akazie_kern', side: 'akazie_rinde', hardness: 2, tool: 'axt', mapColor: 0x7a6a5a });
export const ACACIA_LEAVES = define(91, leaves('akazienlaub', 'Akazienlaub', 'akazie_laub', 0x7f9a3a));
export const ACACIA_PLANKS = define(92, { key: 'akazienbretter', name: 'Akazienbretter', all: 'akazie_bretter', hardness: 2, tool: 'axt', mapColor: 0xc07040 });
export const JUNGLE_LOG = define(93, { key: 'tropenstamm', name: 'Tropenstamm', top: 'tropen_kern', side: 'tropen_rinde', hardness: 2, tool: 'axt', mapColor: 0x6a5a34 });
export const JUNGLE_LEAVES = define(94, leaves('tropenlaub', 'Tropenlaub', 'tropen_laub', 0x2f8a2a));
export const JUNGLE_PLANKS = define(95, { key: 'tropenbretter', name: 'Tropenbretter', all: 'tropen_bretter', hardness: 2, tool: 'axt', mapColor: 0xa06a50 });
export const REED = define(96, plant('schilf', 'Schilf', { randomTicks: true, mapColor: 0x9ab85a }));
export const BROWN_MUSHROOM = define(97, plant('braunpilz', 'Braunpilz', { lightEmission: 1, mapColor: 0x9a7050 }));
export const SPOT_MUSHROOM = define(98, plant('fleckenpilz', 'Fleckenpilz', { mapColor: 0xc05070 }));
export const FERN = define(99, plant('farn', 'Farn', { replaceable: true, tint: 1 }));
export const LAVENDER = define(100, plant('lavendel', 'Lavendel', { mapColor: 0x9a78d0 }));
export const STAR_FLOWER = define(101, plant('sternblume', 'Sternblume', { mapColor: 0x5a80e0 }));
export const DAISY = define(102, plant('margerite', 'Margerite', { mapColor: 0xf0f0e8 }));
export const LILY_PAD = define(103, {
  key: 'seerose',
  name: 'Seerose',
  all: 'seerose',
  shape: Shape.Box,
  boxes: [[0, 0, 0, 16, 1, 16]],
  layer: RenderLayer.Cutout,
  hardness: 0,
  mapColor: 0x3a8a40,
});
export const SNOW_LAYER = define(104, {
  key: 'schneedecke',
  name: 'Schneedecke',
  all: 'schnee',
  shape: Shape.Box,
  boxes: [[0, 0, 0, 16, 2, 16]],
  solid: false,
  replaceable: true,
  hardness: 0.1,
  tool: 'schaufel',
  mapColor: 0xf4f8ff,
});

// ---------------------------------------------------------------------------
// Lava
// ---------------------------------------------------------------------------
const lava = (level: number): BlockInput => ({
  key: level === 0 ? 'lava' : level === 8 ? 'lava_fallend' : `lava_${level}`,
  name: 'Lava',
  all: 'lava',
  shape: Shape.Cube,
  layer: RenderLayer.Opaque,
  solid: false,
  opaque: false,
  lightFilter: 1,
  lightEmission: 15,
  cullSame: true,
  replaceable: true,
  selectable: false,
  liquid: true,
  hardness: -1,
  lavaLevel: level,
  inCatalog: false,
  mapColor: 0xe0641e,
});
export const LAVA = define(105, lava(0));
/** Lava-Stufen: [Quelle, 1, 2, 3, fallend]. */
export const LAVA_LEVELS: number[] = [LAVA, ...defineVariants(105, 4, (i) => lava(i === 3 ? 8 : i + 1))];
export const LAVA_FALLING = LAVA_LEVELS[4];

// ---------------------------------------------------------------------------
// Bauteile mit Ausrichtung
// ---------------------------------------------------------------------------

/** Dünne Platte an der Seite, deren Normale `f` ist (0 = −Z …): liegt an der gegenüberliegenden Wand. */
export function wallPlate(f: number, t: number): Box {
  return (
    [
      [0, 0, 16 - t, 16, 16, 16],
      [0, 0, 0, t, 16, 16],
      [0, 0, 0, 16, 16, t],
      [16 - t, 0, 0, 16, 16, 16],
    ] as Box[]
  )[f];
}

/** Leiter; Zustand = Richtung, in die sie zeigt (weg von der Wand). */
export const LADDER = defineStates(106, 4, (f) => ({
  key: 'leiter',
  name: 'Leiter',
  all: 'leiter',
  shape: Shape.Box,
  boxes: [wallPlate(f, 1)],
  layer: RenderLayer.Cutout,
  solid: false,
  opaque: false,
  hardness: 0.4,
  tool: 'axt',
  kind: 'ladder',
  climbable: true,
  mapColor: 0xb0814d,
}));

/** Bett; Zustand = Richtung (Fuss → Kopf) + 4 × Kopfteil. */
export const BED = defineStates(107, 8, (s) => ({
  key: 'bett',
  name: 'Bett',
  top: s >= 4 ? 'bett_kopf' : 'bett_fuss',
  bottom: 'eiche_bretter',
  side: 'bett_seite',
  shape: Shape.Box,
  boxes: [[0, 0, 0, 16, 9, 16]],
  topRot: s & 3,
  hardness: 0.2,
  kind: 'bed',
  interactive: true,
  mapColor: 0xc8403a,
}));

const doorBoxes = (s: number): Box[] => {
  const f = s & 3;
  const open = (s >> 2) & 1;
  // Geschlossen liegt die Tür an der Seite des Spielers, offen an der Bandseite
  return [wallPlate(open ? (f + 1) & 3 : f, 3)];
};
const door = (key: string, name: string, tex: string, mapColor: number) => (s: number): BlockInput => ({
  key,
  name,
  all: `${tex}_${s >= 8 ? 'oben' : 'unten'}` as TextureName,
  shape: Shape.Box,
  boxes: doorBoxes(s),
  layer: RenderLayer.Cutout,
  opaque: false,
  hardness: 3,
  tool: 'axt',
  kind: 'door',
  interactive: true,
  mapColor,
});
/** Türen; Zustand = Richtung + 4 × offen + 8 × oberer Teil. */
export const OAK_DOOR = defineStates(108, 16, door('eichentuer', 'Eichentür', 'tuer_eiche', 0xb0814d));
export const SPRUCE_DOOR = defineStates(109, 16, door('fichtentuer', 'Fichtentür', 'tuer_fichte', 0x6e4d2f));

const POST: Box = [6, 0, 6, 10, 16, 10];
const fence = (key: string, name: string, tex: TextureName, mapColor: number): BlockInput => ({
  key,
  name,
  all: tex,
  shape: Shape.Box,
  boxes: [POST],
  hardness: 2,
  tool: 'axt',
  kind: 'fence',
  mapColor,
});
export const OAK_FENCE = define(110, fence('eichenzaun', 'Eichenzaun', 'eiche_bretter', 0xb0814d));
export const SPRUCE_FENCE = define(111, fence('fichtenzaun', 'Fichtenzaun', 'fichte_bretter', 0x6e4d2f));
export const COBBLE_WALL = define(112, { ...fence('bruchsteinmauer', 'Bruchsteinmauer', 'bruchstein', 0x76727d), kind: 'wall', boxes: [[4, 0, 4, 12, 16, 12]], ...PICK });

/** Zauntor; Zustand = Achse (0 = quer zu Z, 1 = quer zu X) + 2 × offen. */
export const FENCE_GATE = defineStates(113, 4, (s) => {
  const alongX = (s & 1) === 0;
  const open = s >= 2;
  const boxes: Box[] = [];
  const add = (a0: number, y0: number, b0: number, a1: number, y1: number, b1: number): void => {
    boxes.push(alongX ? [a0, y0, b0, a1, y1, b1] : [b0, y0, a0, b1, y1, a1]);
  };
  add(0, 5, 7, 2, 16, 9);
  add(14, 5, 7, 16, 16, 9);
  if (!open) {
    add(2, 6, 7, 14, 9, 9);
    add(2, 12, 7, 14, 15, 9);
    add(6, 9, 7, 10, 12, 9);
  } else {
    for (const x of [0, 14]) {
      add(x, 6, 9, x + 2, 9, 15);
      add(x, 12, 9, x + 2, 15, 15);
      add(x, 9, 13, x + 2, 12, 15);
    }
  }
  return { key: 'zauntor', name: 'Zauntor', all: 'eiche_bretter', shape: Shape.Box, boxes, hardness: 2, tool: 'axt', kind: 'gate', interactive: true, solid: !open, mapColor: 0xb0814d } satisfies BlockInput;
});

interface PartMaterial {
  key: string;
  label: string;
  tex?: TextureName;
  top?: TextureName;
  side?: TextureName;
  hardness: number;
  tool: ToolType;
  harvestTier?: number;
  mapColor: number;
  /** Block, aus dem das Bauteil hergestellt wird. */
  source: number;
}
/** Baustoffe für Stufen und Treppen (Reihenfolge = Speicherformat). */
export const PART_MATERIALS: PartMaterial[] = [
  { key: 'eichen', label: 'Eichen', tex: 'eiche_bretter', hardness: 2, tool: 'axt', mapColor: 0xb0814d, source: 10 },
  { key: 'birken', label: 'Birken', tex: 'birke_bretter', hardness: 2, tool: 'axt', mapColor: 0xd8c690, source: 28 },
  { key: 'fichten', label: 'Fichten', tex: 'fichte_bretter', hardness: 2, tool: 'axt', mapColor: 0x6e4d2f, source: 38 },
  { key: 'akazien', label: 'Akazien', tex: 'akazie_bretter', hardness: 2, tool: 'axt', mapColor: 0xc07040, source: ACACIA_PLANKS },
  { key: 'tropen', label: 'Tropen', tex: 'tropen_bretter', hardness: 2, tool: 'axt', mapColor: 0xa06a50, source: JUNGLE_PLANKS },
  { key: 'bruchstein', label: 'Bruchstein', tex: 'bruchstein', hardness: 2, tool: 'spitzhacke', harvestTier: 0, mapColor: 0x76727d, source: 18 },
  { key: 'steinziegel', label: 'Steinziegel', tex: 'steinziegel', hardness: 1.5, tool: 'spitzhacke', harvestTier: 0, mapColor: 0x7a7684, source: STONE_BRICKS },
  { key: 'ziegel', label: 'Ziegel', tex: 'ziegel', hardness: 2, tool: 'spitzhacke', harvestTier: 0, mapColor: 0xa4523f, source: 19 },
  { key: 'sandstein', label: 'Sandstein', top: 'sandstein_oben', side: 'sandstein_seite', hardness: 0.8, tool: 'spitzhacke', harvestTier: 0, mapColor: 0xd9bd7a, source: 6 },
  { key: 'tiefenstein', label: 'Tiefenstein', tex: 'polierter_tiefenstein', hardness: 2.5, tool: 'spitzhacke', harvestTier: 0, mapColor: 0x4f4a5a, source: POLISHED_DEEPSTONE },
];
const partBase = (m: PartMaterial): Partial<BlockInput> => ({
  all: m.tex,
  top: m.top ?? m.tex,
  bottom: m.top ?? m.tex,
  side: m.side ?? m.tex,
  shape: Shape.Box,
  lightFilter: 15,
  hardness: m.hardness,
  tool: m.tool,
  harvestTier: m.harvestTier,
  mapColor: m.mapColor,
});

/** Stufen: SLABS[material][0 = unten, 1 = oben] */
export const SLABS: number[][] = PART_MATERIALS.map((m, i) =>
  defineStates(114 + i, 2, (top) => ({
    ...partBase(m),
    key: `${m.key}stufe`,
    name: `${m.label}stufe`,
    kind: 'slab',
    boxes: [top ? [0, 8, 0, 16, 16, 16] : [0, 0, 0, 16, 8, 16]],
  })),
);

const STEP: Box[] = [
  [0, 8, 0, 16, 16, 8],
  [8, 8, 0, 16, 16, 16],
  [0, 8, 8, 16, 16, 16],
  [0, 8, 0, 8, 16, 16],
];
/** Treppen: STAIRS[material][Richtung bergauf + 4 × umgedreht] */
export const STAIRS: number[][] = PART_MATERIALS.map((m, i) =>
  defineStates(124 + i, 8, (s) => {
    const step = STEP[s & 3];
    const top = s >= 4;
    return {
      ...partBase(m),
      key: `${m.key}treppe`,
      name: `${m.label}treppe`,
      kind: 'stairs',
      boxes: top
        ? [
            [0, 8, 0, 16, 16, 16],
            [step[0], 0, step[2], step[3], 8, step[5]],
          ]
        : [[0, 0, 0, 16, 8, 16], step],
    };
  }),
);

export const BLAST_BARREL = define(134, { key: 'sprengfass', name: 'Sprengfass', top: 'sprengfass_oben', side: 'sprengfass_seite', hardness: 0, interactive: true, mapColor: 0xb04a3a });
/** Dorfmitte; Zustand 1 = bereits besiedelt. */
export const VILLAGE_STONE = defineStates(135, 2, () => ({ key: 'dorfstein', name: 'Dorfstein', all: 'dorfstein', hardness: 3, ...PICK, inCatalog: false, lightEmission: 10, mapColor: 0xd9b23c }));
/** Wächterstein; Zustand 1 = Steinhüter bereits erwacht. */
export const GUARD_STONE = defineStates(136, 2, (s) => ({ key: 'waechterstein', name: 'Wächterstein', all: s ? 'steinziegel' : 'waechterstein', hardness: 3, ...PICK, inCatalog: false, lightEmission: s ? 0 : 6, mapColor: 0x7a7684 }));
export const PATH = define(137, {
  key: 'trampelpfad',
  name: 'Trampelpfad',
  top: 'pfad_oben',
  bottom: 'erde',
  side: 'erde',
  shape: Shape.Box,
  boxes: [[0, 0, 0, 16, 15, 16]],
  lightFilter: 15,
  hardness: 0.6,
  tool: 'schaufel',
  mapColor: 0xa88a58,
});
export const PLASTER = define(138, { key: 'lehmputz', name: 'Lehmputz', all: 'lehmputz', hardness: 1.2, ...PICK, mapColor: 0xe6dcc6 });
export const LANTERN = define(139, {
  key: 'laterne',
  name: 'Laterne',
  all: 'laterne',
  shape: Shape.Box,
  boxes: [
    [5, 0, 5, 11, 8, 11],
    [6, 8, 6, 10, 10, 10],
  ],
  lightEmission: 15,
  hardness: 1,
  ...PICK,
  harvestTier: -1,
  mapColor: 0xffc65a,
});

/** Fackel an der Wand; Zustand = Richtung weg von der Wand. */
export const WALL_TORCH = defineVariants(33, 4, () => ({
  key: 'wandfackel',
  name: 'Fackel',
  all: 'fackel',
  shape: Shape.Torch,
  layer: RenderLayer.Cutout,
  solid: false,
  opaque: false,
  lightEmission: 14,
  hardness: 0,
  kind: 'torch',
  mapColor: 0xffc65a,
}));

/** Schmelze mit Ausrichtung; Zustand = Richtung der Vorderseite + 4 × brennt. */
export const FURNACES = defineVariants(30, 8, (s) => ({
  key: 'schmelze_gerichtet',
  name: 'Schmelze',
  top: 'schmelze_oben',
  side: 'schmelze_seite',
  front: s >= 4 ? 'schmelze_front_an' : 'schmelze_front',
  facing: (s & 3) as Facing,
  hardness: 3.5,
  ...PICK,
  interactive: true,
  lightEmission: s >= 4 ? 13 : 0,
  kind: 'furnace',
  mapColor: 0x6b6776,
}));

/** Truhe mit Ausrichtung; Zustand = Richtung der Vorderseite. */
export const CHESTS = defineVariants(32, 4, (s) => ({
  key: 'truhe_gerichtet',
  name: 'Truhe',
  top: 'truhe_oben',
  side: 'truhe_brett',
  front: 'truhe_seite',
  facing: s as Facing,
  shape: Shape.Box,
  boxes: [[1, 0, 1, 15, 14, 15]],
  hardness: 2.5,
  tool: 'axt',
  interactive: true,
  kind: 'chest',
  mapColor: 0xa77a48,
}));
