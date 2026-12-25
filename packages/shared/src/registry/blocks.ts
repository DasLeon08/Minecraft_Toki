/**
 * Block-Registry: Grundblöcke (Phase 1 und 2) und Nachschlage-Tabellen.
 * Typen und `define` liegen in `blockCore.ts`, neuere Blöcke in `blocksExtra.ts`.
 */
import { NAMESPACE } from '../constants';
import { CLEAR_WATER, define, defs, MAX_BLOCK_ID, RenderLayer, Shape, type BlockDef } from './blockCore';

export * from './blockCore';
export * from './blocksExtra';
export * from './blocksGlimm';
export * from './blocksDeko';
export * from './blocksStern';
export * from './blocksDorf';
export * from './blocksHoehle';
export * from './blocksNacht';

export const AIR = define(0, {
  key: 'luft',
  name: 'Luft',
  shape: Shape.None,
  solid: false,
  opaque: false,
  replaceable: true,
  selectable: false,
  inCatalog: false,
});
export const STONE = define(1, { key: 'stein', name: 'Stein', all: 'stein', hardness: 1.5, tool: 'spitzhacke', harvestTier: 0, mapColor: 0x7d7a86 });
export const DIRT = define(2, { key: 'erde', name: 'Erde', all: 'erde', hardness: 0.5, tool: 'schaufel', mapColor: 0x8a5a3b });
export const GRASS = define(3, {
  key: 'grasboden',
  name: 'Grasboden',
  top: 'gras_oben',
  bottom: 'erde',
  side: 'gras_seite',
  hardness: 0.6,
  tool: 'schaufel',
  randomTicks: true, tint: 1,
  mapColor: 0x5fae3f,
});
export const SAND = define(4, { key: 'sand', name: 'Sand', all: 'sand', hardness: 0.5, tool: 'schaufel', gravity: true, mapColor: 0xe6cf8a });
export const GRAVEL = define(5, { key: 'kies', name: 'Kies', all: 'kies', hardness: 0.6, tool: 'schaufel', gravity: true, mapColor: 0x8f8580 });
export const SANDSTONE = define(6, {
  key: 'sandstein',
  name: 'Sandstein',
  top: 'sandstein_oben',
  side: 'sandstein_seite',
  hardness: 0.8,
  tool: 'spitzhacke',
  harvestTier: 0,
  mapColor: 0xd9bd7a,
});
export const BEDROCK = define(7, { key: 'urgestein', name: 'Urgestein', all: 'urgestein', hardness: -1, mapColor: 0x3b3640 });
export const OAK_LOG = define(8, {
  key: 'eichenstamm',
  name: 'Eichenstamm',
  top: 'eiche_kern',
  side: 'eiche_rinde',
  hardness: 2,
  tool: 'axt',
  mapColor: 0x6b4a2b,
});
export const OAK_LEAVES = define(9, {
  key: 'eichenlaub',
  name: 'Eichenlaub',
  all: 'eiche_laub',
  layer: RenderLayer.Cutout,
  opaque: false,
  lightFilter: 1,
  cullSame: true,
  hardness: 0.2,
  tint: 2, randomTicks: true,
  mapColor: 0x3f8a2e,
});
export const OAK_PLANKS = define(10, { key: 'eichenbretter', name: 'Eichenbretter', all: 'eiche_bretter', hardness: 2, tool: 'axt', mapColor: 0xb0814d });
export const BIRCH_LOG = define(11, {
  key: 'birkenstamm',
  name: 'Birkenstamm',
  top: 'birke_kern',
  side: 'birke_rinde',
  hardness: 2,
  tool: 'axt',
  mapColor: 0xe0dccb,
});
export const BIRCH_LEAVES = define(12, {
  key: 'birkenlaub',
  name: 'Birkenlaub',
  all: 'birke_laub',
  layer: RenderLayer.Cutout,
  opaque: false,
  lightFilter: 1,
  cullSame: true,
  hardness: 0.2,
  tint: 2, randomTicks: true,
  mapColor: 0x7fb04a,
});
export const WATER = define(13, {
  key: 'wasser',
  name: 'Wasser',
  all: 'wasser',
  layer: RenderLayer.Translucent,
  solid: false,
  opaque: false,
  lightFilter: CLEAR_WATER,
  cullSame: true,
  replaceable: true,
  selectable: false,
  liquid: true,
  hardness: -1,
  waterLevel: 0,
  mapColor: 0x2f6fd0,
});
export const COAL_ORE = define(14, { key: 'kohleerz', name: 'Kohleerz', all: 'kohleerz', hardness: 3, tool: 'spitzhacke', harvestTier: 0, mapColor: 0x55525a });
export const IRON_ORE = define(15, { key: 'eisenerz', name: 'Eisenerz', all: 'eisenerz', hardness: 3, tool: 'spitzhacke', harvestTier: 1, mapColor: 0xa08a7a });
export const CACTUS = define(16, {
  key: 'kaktus',
  name: 'Kaktus',
  top: 'kaktus_oben',
  side: 'kaktus_seite',
  hardness: 0.4,
  randomTicks: true,
  mapColor: 0x3d8f3a,
});
export const GLASS = define(17, {
  key: 'glas',
  name: 'Glas',
  all: 'glas',
  layer: RenderLayer.Cutout,
  opaque: false,
  cullSame: true,
  hardness: 0.3,
  mapColor: 0xcfeaf0,
});
export const COBBLESTONE = define(18, { key: 'bruchstein', name: 'Bruchstein', all: 'bruchstein', hardness: 2, tool: 'spitzhacke', harvestTier: 0, mapColor: 0x76727d });
export const BRICKS = define(19, { key: 'ziegel', name: 'Ziegel', all: 'ziegel', hardness: 2, tool: 'spitzhacke', harvestTier: 0, mapColor: 0xa4523f });
export const TALL_GRASS = define(20, {
  key: 'grasbueschel',
  name: 'Grasbüschel',
  all: 'grasbueschel',
  shape: Shape.Cross,
  layer: RenderLayer.Cutout,
  solid: false,
  opaque: false,
  replaceable: true,
  hardness: 0,
  tint: 1,
  mapColor: 0x5fae3f,
});
export const SUNCUP = define(21, {
  key: 'sonnenkelch',
  name: 'Sonnenkelch',
  all: 'sonnenkelch',
  shape: Shape.Cross,
  layer: RenderLayer.Cutout,
  solid: false,
  opaque: false,
  hardness: 0,
  mapColor: 0xf2c53d,
});
export const EMBER_POPPY = define(22, {
  key: 'glutmohn',
  name: 'Glutmohn',
  all: 'glutmohn',
  shape: Shape.Cross,
  layer: RenderLayer.Cutout,
  solid: false,
  opaque: false,
  hardness: 0,
  mapColor: 0xd8432f,
});
export const DRY_SHRUB = define(23, {
  key: 'duerrstrauch',
  name: 'Dürrstrauch',
  all: 'duerrstrauch',
  shape: Shape.Cross,
  layer: RenderLayer.Cutout,
  solid: false,
  opaque: false,
  replaceable: true,
  hardness: 0,
  mapColor: 0x9a7a4a,
});
export const LIGHT_CRYSTAL = define(24, {
  key: 'leuchtkristall',
  name: 'Leuchtkristall',
  all: 'leuchtkristall',
  lightEmission: 15,
  hardness: 0.3,
  mapColor: 0xffe7a0,
});
export const SNOW = define(25, { key: 'schnee', name: 'Schnee', all: 'schnee', hardness: 0.2, tool: 'schaufel', mapColor: 0xf4f8ff });
export const SNOWY_GRASS = define(26, {
  key: 'schneeboden',
  name: 'Verschneiter Boden',
  top: 'schnee',
  bottom: 'erde',
  side: 'schnee_seite',
  hardness: 0.6,
  tool: 'schaufel',
  
  mapColor: 0xe8eef5,
});
export const CLAY = define(27, { key: 'lehm', name: 'Lehm', all: 'lehm', hardness: 0.6, tool: 'schaufel', mapColor: 0xa7a9b8 });
export const BIRCH_PLANKS = define(28, { key: 'birkenbretter', name: 'Birkenbretter', all: 'birke_bretter', hardness: 2, tool: 'axt', mapColor: 0xd8c690 });

// --- Phase 2 -----------------------------------------------------------------
export const CRAFTING_TABLE = define(29, {
  key: 'werktisch',
  name: 'Werktisch',
  top: 'werktisch_oben',
  bottom: 'eiche_bretter',
  side: 'werktisch_seite',
  hardness: 2.5,
  tool: 'axt',
  interactive: true,
  mapColor: 0x9b6e3f,
});
export const FURNACE = define(30, {
  key: 'schmelze',
  name: 'Schmelze',
  top: 'schmelze_oben',
  side: 'schmelze_seite',
  front: 'schmelze_front',
  hardness: 3.5,
  tool: 'spitzhacke',
  harvestTier: 0,
  interactive: true,
  mapColor: 0x6b6776,
});
export const FURNACE_LIT = define(31, {
  key: 'schmelze_an',
  name: 'Schmelze (brennt)',
  top: 'schmelze_oben',
  side: 'schmelze_seite',
  front: 'schmelze_front_an',
  hardness: 3.5,
  tool: 'spitzhacke',
  harvestTier: 0,
  interactive: true,
  lightEmission: 13,
  inCatalog: false,
  mapColor: 0x6b6776,
});
export const CHEST = define(32, {
  key: 'truhe',
  name: 'Truhe',
  top: 'truhe_oben',
  side: 'truhe_seite',
  hardness: 2.5,
  tool: 'axt',
  interactive: true,
  mapColor: 0xa77a48,
});
export const TORCH = define(33, {
  key: 'fackel',
  name: 'Fackel',
  all: 'fackel',
  shape: Shape.Torch,
  layer: RenderLayer.Cutout,
  solid: false,
  opaque: false,
  lightEmission: 14,
  hardness: 0,
  mapColor: 0xffc65a,
});
export const LUMIT_ORE = define(34, { key: 'lumiterz', name: 'Lumiterz', all: 'lumiterz', hardness: 3, tool: 'spitzhacke', harvestTier: 2, mapColor: 0x8a5fc0 });
export const BERRY_BUSH = define(35, {
  key: 'beerenstrauch',
  name: 'Beerenstrauch',
  all: 'beerenstrauch',
  shape: Shape.Cross,
  layer: RenderLayer.Cutout,
  solid: false,
  opaque: false,
  hardness: 0,
  mapColor: 0x2f6b30,
});
export const SPRUCE_LOG = define(36, {
  key: 'fichtenstamm',
  name: 'Fichtenstamm',
  top: 'fichte_kern',
  side: 'fichte_rinde',
  hardness: 2,
  tool: 'axt',
  mapColor: 0x4a3322,
});
export const SPRUCE_LEAVES = define(37, {
  key: 'fichtennadeln',
  name: 'Fichtennadeln',
  all: 'fichte_nadeln',
  layer: RenderLayer.Cutout,
  opaque: false,
  lightFilter: 1,
  cullSame: true,
  hardness: 0.2,
  tint: 2, randomTicks: true,
  mapColor: 0x2b5a35,
});
export const SPRUCE_PLANKS = define(38, { key: 'fichtenbretter', name: 'Fichtenbretter', all: 'fichte_bretter', hardness: 2, tool: 'axt', mapColor: 0x6e4d2f });
export const SWAMP_LEAVES = define(39, {
  key: 'sumpflaub',
  name: 'Sumpflaub',
  all: 'sumpf_laub',
  layer: RenderLayer.Cutout,
  opaque: false,
  lightFilter: 1,
  cullSame: true,
  hardness: 0.2,
  tint: 2, randomTicks: true,
  mapColor: 0x4b6a2a,
});

/** Fliessendes Wasser: Stufen 1–7 und fallend (eigene IDs, kein Blockzustand nötig). */
export const WATER_FLOW: number[] = [];
for (let level = 1; level <= 8; level++) {
  WATER_FLOW[level] = define(40 + level - 1, {
    key: level === 8 ? 'wasser_fallend' : `wasser_${level}`,
    name: 'Wasser',
    all: 'wasser',
    layer: RenderLayer.Translucent,
    solid: false,
    opaque: false,
    lightFilter: CLEAR_WATER,
    cullSame: true,
    replaceable: true,
    selectable: false,
    liquid: true,
    hardness: -1,
    waterLevel: level,
    inCatalog: false,
    mapColor: 0x2f6fd0,
  });
}
export const WATER_FALLING = WATER_FLOW[8];

/** Alle Blockdefinitionen nach ID (mit Lücken – zum Durchlaufen `ALL_BLOCKS` nehmen). */
export const BLOCKS: readonly (BlockDef | undefined)[] = defs;
export const ALL_BLOCKS: readonly BlockDef[] = defs.filter((d) => d !== undefined);

export function isValidBlock(id: number): boolean {
  return Number.isInteger(id) && id >= 0 && defs[id] !== undefined;
}

export function getBlock(id: number): BlockDef {
  return defs[id] ?? defs[AIR];
}

const BY_KEY = new Map(ALL_BLOCKS.map((d) => [d.key, d]));
export function getBlockByKey(key: string): BlockDef | undefined {
  return BY_KEY.get(key.includes(':') ? key : `${NAMESPACE}:${key}`);
}

// Schnelle Lookup-Tabellen (für Mesher, Licht und Physik in heissen Schleifen).
export const IS_OPAQUE = new Uint8Array(MAX_BLOCK_ID);
export const IS_SOLID = new Uint8Array(MAX_BLOCK_ID);
export const LIGHT_FILTER = new Uint8Array(MAX_BLOCK_ID);
export const LIGHT_EMISSION = new Uint8Array(MAX_BLOCK_ID);
export const SHAPE = new Uint8Array(MAX_BLOCK_ID);
export const LAYER = new Uint8Array(MAX_BLOCK_ID);
export const CULL_SAME = new Uint8Array(MAX_BLOCK_ID);
/** Wasser-Stufe je Block (255 = kein Wasser). */
export const WATER_LEVEL = new Uint8Array(MAX_BLOCK_ID).fill(255);
/** Lava-Stufe je Block (255 = keine Lava). */
export const LAVA_LEVEL = new Uint8Array(MAX_BLOCK_ID).fill(255);
/** Höhe der Flüssigkeitsoberfläche in 1/16 (0 = keine Flüssigkeit). */
export const FLUID_HEIGHT = new Uint8Array(MAX_BLOCK_ID);
/** 0 = keine Flüssigkeit, 1 = Wasser, 2 = Lava. */
export const FLUID_KIND = new Uint8Array(MAX_BLOCK_ID);
export const TINT = new Uint8Array(MAX_BLOCK_ID);
export const RANDOM_TICKS = new Uint8Array(MAX_BLOCK_ID);
export const GRAVITY = new Uint8Array(MAX_BLOCK_ID);
export const CLIMBABLE = new Uint8Array(MAX_BLOCK_ID);
export const SLIPPERY = new Uint8Array(MAX_BLOCK_ID);
const WATER_HEIGHT = [14, 13, 11, 10, 8, 7, 5, 4, 14];
const LAVA_HEIGHT = [14, 11, 8, 4, 0, 0, 0, 0, 14];
for (const d of ALL_BLOCKS) {
  IS_OPAQUE[d.id] = d.opaque ? 1 : 0;
  IS_SOLID[d.id] = d.solid ? 1 : 0;
  SLIPPERY[d.id] = d.slippery ? 1 : 0;
  LIGHT_FILTER[d.id] = d.opaque ? 15 : d.lightFilter;
  LIGHT_EMISSION[d.id] = d.lightEmission;
  SHAPE[d.id] = d.shape;
  LAYER[d.id] = d.layer;
  CULL_SAME[d.id] = d.cullSame ? 1 : 0;
  if (d.waterLevel >= 0) {
    WATER_LEVEL[d.id] = d.waterLevel;
    FLUID_KIND[d.id] = 1;
    FLUID_HEIGHT[d.id] = WATER_HEIGHT[d.waterLevel];
  }
  if (d.lavaLevel >= 0) {
    LAVA_LEVEL[d.id] = d.lavaLevel;
    FLUID_KIND[d.id] = 2;
    FLUID_HEIGHT[d.id] = LAVA_HEIGHT[d.lavaLevel];
  }
  TINT[d.id] = d.tint;
  RANDOM_TICKS[d.id] = d.randomTicks ? 1 : 0;
  GRAVITY[d.id] = d.gravity ? 1 : 0;
  CLIMBABLE[d.id] = d.climbable ? 1 : 0;
}

export function isWater(id: number): boolean {
  return FLUID_KIND[id] === 1;
}

/** Pflanze oder Muschel, die im Wasser steht und selbst eine Wasserquelle ist. */
export function isSeaBlock(id: number): boolean {
  return FLUID_KIND[id] === 1 && WATER_LEVEL[id] === 0 && id !== WATER;
}

export function isLava(id: number): boolean {
  return FLUID_KIND[id] === 2;
}

/** Block-ID des Items, das zu einem Blockzustand gehört (z. B. offene Tür → Tür). */
export function blockItem(id: number): number {
  return defs[id]?.item ?? id;
}

/** Blöcke, die im Creative-Katalog und in der Standard-Hotbar auftauchen. */
export const CATALOG_BLOCKS: number[] = ALL_BLOCKS.filter((d) => d.inCatalog).map((d) => d.id);

export const DEFAULT_HOTBAR: number[] = [GRASS, DIRT, STONE, COBBLESTONE, OAK_LOG, OAK_PLANKS, GLASS, BRICKS, LIGHT_CRYSTAL];
