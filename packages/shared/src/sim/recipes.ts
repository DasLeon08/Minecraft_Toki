/**
 * Rezepte: geformt (auf das kleinste Rechteck zugeschnitten, gespiegelt erlaubt)
 * und formlos. Dazu Schmelz-Rezepte und Brennstoffe.
 */
import {
  ACACIA_LOG,
  ACACIA_PLANKS,
  ANVIL,
  BED,
  BIRCH_LOG,
  BIRCH_PLANKS,
  BLAST_BARREL,
  BOOKSHELF,
  BRICKS,
  BROWN_MUSHROOM,
  CACTUS,
  CARPETS,
  CHEST,
  CLAY,
  COBBLE_WALL,
  COBBLESTONE,
  COPPER_BLOCK,
  COPPER_ORE,
  CRAFTING_TABLE,
  DAISY,
  DEEP_GLIMM_ORE,
  DEEP_GOLD_ORE,
  DEEP_IRON_ORE,
  DEEP_LUMIT_ORE,
  DEEP_RUNE_ORE,
  DEEPSTONE,
  DISPENSER,
  EMBER_GLASS,
  EMBER_POPPY,
  FENCE_GATE,
  FERN,
  FLOWER_POT,
  FURNACE,
  GLASS,
  GLIMM_BLOCK,
  GLIMM_DUST,
  GLIMM_LAMP,
  GLIMM_ORE,
  GLIMM_TORCH,
  GOLD_BLOCK,
  GOLD_ORE,
  HAY,
  HOPPER,
  IRON_BLOCK,
  IRON_DOOR,
  IRON_ORE,
  IRON_TRAPDOOR,
  JUNGLE_LOG,
  JUNGLE_PLANKS,
  KETTLE,
  KITCHEN,
  PULLEY,
  ROPE,
  ASH,
  EMBER_HEART,
  FRAME,
  STAND,
  VITRINE,
  FLAG,
  ICE,
  HIVE,
  MUSIC_BOX,
  LOOM,
  NACRE,
  MAPLE_LOG,
  MAPLE_PLANKS,
  LADDER,
  LANTERN,
  LAVENDER,
  LEVER,
  LIGHT_CRYSTAL,
  LUMIT_BLOCK,
  LUMIT_ORE,
  MOSSY_COBBLE,
  NOTE_BLOCK,
  OAK_DOOR,
  OAK_FENCE,
  OAK_LOG,
  OAK_PLANKS,
  OBSERVER,
  PART_MATERIALS,
  PISTON,
  PLASTER,
  POLISHED_DEEPSTONE,
  POLISHED_STONE,
  PUMPKIN,
  PUMPKIN_LAMP,
  REED,
  PENNANTS,
  POWER_RAIL,
  RAIL,
  REPEATER,
  RUNE_ORE,
  RUNE_TABLE,
  SAND,
  SANDSTONE,
  SIGN,
  RIM_BRICK,
  RIM_STONE,
  SILVER_LOG,
  SILVER_PLANKS,
  STAR_GLASS,
  STAR_LANTERN,
  STAR_LENS,
  SLABS,
  SNOW,
  SPOT_MUSHROOM,
  SPRUCE_DOOR,
  SPRUCE_FENCE,
  SPRUCE_LOG,
  SPRUCE_PLANKS,
  STAINED_GLASS,
  STAIRS,
  STAR_FLOWER,
  STICKY_PISTON,
  STONE,
  STONE_BRICKS,
  STONE_BUTTON,
  SENSOR_RAIL,
  STONE_PLATE,
  SUN_EYE,
  SUNCUP,
  TORCH,
  TRAPDOOR,
  WOOD_BUTTON,
  WOOD_PLATE,
  WOOL,
  CRYSTALS,
  CONES,
  DRIPSTONE,
  GEAR_BRICK,
  COPPER_PLATES,
  LISTEN_STONE,
} from '../registry/blocks';
import {
  APPLE,
  ARMOR,
  ARROW,
  BOAT,
  CART,
  BOTTLE,
  BLUEPRINT,
  ELIXIRS,
  MOTH_DUST,
  STAR_SHARD,
  BOOK,
  BOW,
  BOWL,
  BREAD,
  BUCKET,
  CARROT,
  COAL,
  COMPASS,
  COMPOST,
  CHESTNUT,
  ROAST_CHESTNUT,
  TANG,
  DRIED_TANG,
  NACRE_SHARD,
  NACRE_BRICKS,
  PEARL,
  DIVE_HELMET,
  FINS,
  MORAY_TOOTH,
  COLOSSUS_HAMMER,
  WORLD_CHART,
  NOTE_ROLL,
  ICE_BRICKS,
  CANDLES,
  WAX,
  SEA_ITEMS,
  COOKED_FISH,
  COOKED_GOLDBARSCH,
  FISH_ITEMS,
  COOKED_GRUNZEL,
  COOKED_HORNRIND,
  COOKED_PICKHUHN,
  COOKED_SILBERLING,
  COOKED_WOLLBOCK,
  COPPER_INGOT,
  EGG,
  FEATHER,
  FIRE_STEEL,
  FISH_STEW,
  FISHING_ROD,
  FLINT,
  getItem,
  GOLD_APPLE,
  GOLD_COIN,
  GOLD_INGOT,
  HOES,
  IRON_INGOT,
  LEATHER,
  LUMIT,
  MILK_BUCKET,
  MOSS_CLUMP,
  PAPER,
  PUMPKIN_PIE,
  PUMPKIN_SEEDS,
  RAW_GOLDBARSCH,
  RAW_GRUNZEL,
  RAW_HORNRIND,
  RAW_PICKHUHN,
  RAW_SILBERLING,
  RAW_WOLLBOCK,
  RUNE_CRYSTAL,
  SHEARS,
  SADDLE,
  SPYGLASS,
  SHIELD,
  SPORE_POWDER,
  STEW,
  STICK,
  THORN,
  THREAD,
  TOOLS,
  WATER_BOTTLE,
  WHEAT_ITEM,
  CRYSTAL_SHARD,
  LISTENER_FUR,
  MINER_HELMET,
} from '../registry/items';
import type { ItemStack, Slot } from './inventory';

export interface ShapedRecipe {
  type: 'shaped';
  /** Zeilen; jedes Zeichen ist ein Schlüssel aus `keys`, Leerzeichen = leer. */
  pattern: string[];
  keys: Record<string, number[]>;
  result: ItemStack;
}

export interface ShapelessRecipe {
  type: 'shapeless';
  ingredients: number[][];
  result: ItemStack;
}

export type Recipe = ShapedRecipe | ShapelessRecipe;

const PLANKS = [MAPLE_PLANKS, OAK_PLANKS, BIRCH_PLANKS, SPRUCE_PLANKS, ACACIA_PLANKS, JUNGLE_PLANKS, SILVER_PLANKS];
const LOGS = [MAPLE_LOG[0], OAK_LOG, BIRCH_LOG, SPRUCE_LOG, ACACIA_LOG, JUNGLE_LOG];
/** Bruchstein-artige Steine für Werkzeuge und Schmelze. */
const STONES = [COBBLESTONE, DEEPSTONE];

export const RECIPES: Recipe[] = [];

function shaped(pattern: string[], keys: Record<string, number | number[]>, id: number, count = 1): void {
  const k: Record<string, number[]> = {};
  for (const [ch, v] of Object.entries(keys)) k[ch] = Array.isArray(v) ? v : [v];
  RECIPES.push({ type: 'shaped', pattern, keys: k, result: { id, count } });
}

function shapeless(ingredients: (number | number[])[], id: number, count = 1): void {
  RECIPES.push({ type: 'shapeless', ingredients: ingredients.map((v) => (Array.isArray(v) ? v : [v])), result: { id, count } });
}

// Holz
shapeless([OAK_LOG], OAK_PLANKS, 4);
shapeless([BIRCH_LOG], BIRCH_PLANKS, 4);
shapeless([SPRUCE_LOG], SPRUCE_PLANKS, 4);
shapeless([ACACIA_LOG], ACACIA_PLANKS, 4);
shapeless([MAPLE_LOG[0]], MAPLE_PLANKS, 4);
shapeless([JUNGLE_LOG], JUNGLE_PLANKS, 4);
shaped(['#', '#'], { '#': PLANKS }, STICK, 4);
shaped(['##', '##'], { '#': PLANKS }, CRAFTING_TABLE);
shaped(['###', '# #', '###'], { '#': PLANKS }, CHEST);
// Stein
shaped(['###', '# #', '###'], { '#': STONES }, FURNACE);
shaped(['##', '##'], { '#': SAND }, SANDSTONE);
shaped(['##', '##'], { '#': CLAY }, BRICKS, 2);
// Licht
shaped(['c', '|'], { c: COAL, '|': STICK }, TORCH, 4);
shaped([' g ', 'gcg', ' g '], { g: GLASS, c: COAL }, LIGHT_CRYSTAL, 2);
// Schnee
shaped(['##', '##'], { '#': SNOW }, SNOW);

// Werkzeuge
const TOOL_MATERIALS: number[][] = [PLANKS, STONES, [IRON_INGOT], [LUMIT]];
TOOL_MATERIALS.forEach((mat, tier) => {
  shaped(['MMM', ' | ', ' | '], { M: mat, '|': STICK }, TOOLS.spitzhacke[tier]);
  shaped(['M', '|', '|'], { M: mat, '|': STICK }, TOOLS.schaufel[tier]);
  shaped(['MM', 'M|', ' |'], { M: mat, '|': STICK }, TOOLS.axt[tier]);
  shaped(['M', 'M', '|'], { M: mat, '|': STICK }, TOOLS.schwert[tier]);
  shaped(['MM', ' |', ' |'], { M: mat, '|': STICK }, HOES[tier]);
});

// Rüstung
for (const [mat, id] of [
  ['eisen', IRON_INGOT],
  ['lumit', LUMIT],
  ['leder', LEATHER],
  ['kupfer', COPPER_INGOT],
] as const) {
  shaped(['MMM', 'M M'], { M: id }, ARMOR[mat][0]);
  shaped(['M M', 'MMM', 'MMM'], { M: id }, ARMOR[mat][1]);
  shaped(['MMM', 'M M', 'M M'], { M: id }, ARMOR[mat][2]);
  shaped(['M M', 'M M'], { M: id }, ARMOR[mat][3]);
}

// --- Version 0.2 -------------------------------------------------------------
// Bauteile
PART_MATERIALS.forEach((m, i) => {
  shaped(['###'], { '#': m.source }, SLABS[i][0], 6);
  shaped(['#  ', '## ', '###'], { '#': m.source }, STAIRS[i][0], 4);
});
shaped(['##', '##', '##'], { '#': [OAK_PLANKS, BIRCH_PLANKS, ACACIA_PLANKS, JUNGLE_PLANKS] }, OAK_DOOR[0], 3);
shaped(['##', '##', '##'], { '#': SPRUCE_PLANKS }, SPRUCE_DOOR[0], 3);
shaped(['#|#', '#|#'], { '#': [OAK_PLANKS, BIRCH_PLANKS, ACACIA_PLANKS, JUNGLE_PLANKS], '|': STICK }, OAK_FENCE, 3);
shaped(['#|#', '#|#'], { '#': SPRUCE_PLANKS, '|': STICK }, SPRUCE_FENCE, 3);
shaped(['|#|', '|#|'], { '#': PLANKS, '|': STICK }, FENCE_GATE[0]);
shaped(['###', '###'], { '#': COBBLESTONE }, COBBLE_WALL, 6);
shaped(['| |', '|||', '| |'], { '|': STICK }, LADDER[0], 3);
shaped(['www', '###'], { w: WOOL, '#': PLANKS }, BED[0]);
shaped(['##', '##'], { '#': STONE }, STONE_BRICKS, 4);
shaped(['##', '##'], { '#': DEEPSTONE }, POLISHED_DEEPSTONE, 4);
shapeless([STONE, SAND], POLISHED_STONE);
shapeless([COBBLESTONE, MOSS_CLUMP], MOSSY_COBBLE);
shapeless([CLAY, SAND, WHEAT_ITEM], PLASTER, 3);
shaped(['kck', ' k '], { k: COPPER_INGOT, c: TORCH }, LANTERN, 2);
shapeless([PUMPKIN, TORCH], PUMPKIN_LAMP);
shapeless([PUMPKIN], PUMPKIN_SEEDS, 4);
// Metallblöcke
for (const [ingot, block] of [
  [IRON_INGOT, IRON_BLOCK],
  [GOLD_INGOT, GOLD_BLOCK],
  [LUMIT, LUMIT_BLOCK],
  [COPPER_INGOT, COPPER_BLOCK],
  [WHEAT_ITEM, HAY],
] as const) {
  shaped(['###', '###', '###'], { '#': ingot }, block);
  shapeless([block], ingot, 9);
}
shapeless([GOLD_INGOT], GOLD_COIN, 4);
shaped(['##', '##'], { '#': GOLD_COIN }, GOLD_INGOT);
// Wolle färben (mit Blüten und Kohle)
const DYES: [number, number][] = [
  [DAISY, 0],
  [COAL, 2],
  [EMBER_POPPY, 3],
  [SUNCUP, 4],
  [CACTUS, 5],
  [FERN, 5],
  [STAR_FLOWER, 6],
  [LAVENDER, 7],
];
for (const [dye, color] of DYES) shapeless([WOOL, dye], WOOL[color]);
shapeless([WOOL[0], WOOL[2]], WOOL[1], 2);
shaped(['tt', 'tt'], { t: THREAD }, WOOL[0]);
// Werkzeug und Kampf
shaped([' |t', '| t', ' |t'], { '|': STICK, t: THREAD }, BOW);
shaped(['f', '|', 'v'], { f: [FLINT, THORN], '|': STICK, v: FEATHER }, ARROW, 4);
shaped(['# ', ' #'], { '#': IRON_INGOT }, SHEARS);
shapeless([IRON_INGOT, FLINT], FIRE_STEEL);
shaped(['# #', ' # '], { '#': IRON_INGOT }, BUCKET);
shaped(['sSs', 'SsS', 'sSs'], { s: SPORE_POWDER, S: SAND }, BLAST_BARREL);
shaped(['BBB', ' i ', 'iii'], { B: IRON_BLOCK, i: IRON_INGOT }, ANVIL);
// Runenkunde
shaped(['###'], { '#': REED }, PAPER, 3);
shapeless([PAPER, PAPER, PAPER, LEATHER], BOOK);
shaped(['###', 'bbb', '###'], { '#': PLANKS, b: BOOK }, BOOKSHELF);
shaped([' b ', 'rgr', 'ggg'], { b: BOOK, r: RUNE_CRYSTAL, g: [EMBER_GLASS, POLISHED_DEEPSTONE] }, RUNE_TABLE);
// Küche und Feld
shaped(['# #', ' # '], { '#': PLANKS }, BOWL, 4);
shaped(['###'], { '#': WHEAT_ITEM }, BREAD);
shapeless([BROWN_MUSHROOM, SPOT_MUSHROOM, BOWL], STEW);
shapeless([PUMPKIN, EGG, MILK_BUCKET], PUMPKIN_PIE);
shaped(['ggg', 'gag', 'ggg'], { g: GOLD_COIN, a: APPLE }, GOLD_APPLE);
shapeless([MOSS_CLUMP], COMPOST, 3);
shapeless([WHEAT_ITEM, WHEAT_ITEM, FERN], COMPOST, 4);

// --- Version 0.3: Glimmwerk ------------------------------------------------------
shaped(['###', '###', '###'], { '#': GLIMM_DUST[0] }, GLIMM_BLOCK);
shapeless([GLIMM_BLOCK], GLIMM_DUST[0], 9);
shaped(['g', '|'], { g: GLIMM_DUST[0], '|': STICK }, GLIMM_TORCH[0]);
shaped(['|', '#'], { '|': STICK, '#': COBBLESTONE }, LEVER[0]);
shapeless([STONE], STONE_BUTTON[0]);
shapeless([PLANKS], WOOD_BUTTON[0]);
shaped(['##'], { '#': STONE }, STONE_PLATE[0]);
shaped(['##'], { '#': PLANKS }, WOOD_PLATE[0]);
shaped(['igi', '###'], { i: GLIMM_TORCH[0], g: GLIMM_DUST[0], '#': STONE }, REPEATER[0]);
shaped([' g ', 'gcg', ' g '], { g: GLIMM_DUST[0], c: LIGHT_CRYSTAL }, GLIMM_LAMP[0]);
shaped(['ppp', '#i#', '#g#'], { p: PLANKS, '#': STONES, i: IRON_INGOT, g: GLIMM_DUST[0] }, PISTON[0]);
shapeless([PISTON[0], MOSS_CLUMP], STICKY_PISTON[0]);
shaped(['###', '#b#', '#g#'], { '#': STONES, b: BOW, g: GLIMM_DUST[0] }, DISPENSER[0]);
shaped(['i i', 'ici', ' i '], { i: IRON_INGOT, c: CHEST }, HOPPER[0]);
shaped(['ppp', 'pgp', 'ppp'], { p: PLANKS, g: GLIMM_DUST[0] }, NOTE_BLOCK[0]);
shaped(['###', 'rrr', 'ppp'], { '#': GLASS, r: RUNE_CRYSTAL, p: PLANKS }, SUN_EYE[0]);
shaped(['###', 'ggr', '###'], { '#': STONES, g: GLIMM_DUST[0], r: RUNE_CRYSTAL }, OBSERVER[0]);
shaped(['###', '###'], { '#': PLANKS }, TRAPDOOR[0], 2);
shaped(['##', '##'], { '#': IRON_INGOT }, IRON_TRAPDOOR[0]);
shaped(['##', '##', '##'], { '#': IRON_INGOT }, IRON_DOOR[0], 3);

// Wasser und Reisen
shaped(['# #', '###'], { '#': PLANKS }, BOAT);
shaped(['  |', ' |t', '| t'], { '|': STICK, t: THREAD }, FISHING_ROD);
shaped([' k ', 'kgk', ' k '], { k: COPPER_INGOT, g: GLIMM_DUST[0] }, COMPASS);
shapeless([PAPER, PAPER, COAL, STICK], BLUEPRINT);
shapeless([[COOKED_SILBERLING, COOKED_GOLDBARSCH], CARROT, [BROWN_MUSHROOM, WHEAT_ITEM], BOWL], FISH_STEW);

// Gleise und Dorfschmuck
shaped(['i i', '|||', 'i i'], { i: IRON_INGOT, '|': STICK }, RAIL[0], 12);
shaped(['kgk', '|||', 'kgk'], { k: COPPER_INGOT, g: GLIMM_DUST[0], '|': STICK }, POWER_RAIL[0], 6);
shapeless([RAIL[0], STONE_PLATE[0], GLIMM_DUST[0]], SENSOR_RAIL[0]);
shaped(['i i', 'pip', 'k k'], { i: IRON_INGOT, p: PLANKS, k: COPPER_INGOT }, CART);
shaped(['ttt', 'rgb'], { t: THREAD, r: WOOL[3], g: WOOL[4], b: WOOL[6] }, PENNANTS[0], 6);

// Unter der Erde
for (const [i, dye] of [LAVENDER, STAR_FLOWER, EMBER_POPPY].entries()) shaped([' # ', '#d#', ' # '], { '#': CRYSTAL_SHARD, d: dye }, CRYSTALS[i]);
shaped(['##', '##'], { '#': CONES[0] }, DRIPSTONE);
shaped(['#k#', 'k#k', '#k#'], { '#': STONE_BRICKS, k: COPPER_INGOT }, GEAR_BRICK, 5);
shaped(['kk', 'kk'], { k: COPPER_INGOT }, COPPER_PLATES, 4);
shaped(['f f', 'gsg'], { f: LISTENER_FUR, g: GLIMM_DUST[0], s: POLISHED_DEEPSTONE }, LISTEN_STONE[0]);
shaped(['kck', 'f f'], { k: COPPER_INGOT, c: LIGHT_CRYSTAL, f: LISTENER_FUR }, MINER_HELMET);

// Einrichtung und Kräuterkunde
CARPETS.forEach((id, i) => shaped(['##'], { '#': WOOL[i] }, id, 3));
for (const [dye, color] of DYES) {
  shaped(['###', '#d#', '###'], { '#': GLASS, d: dye }, STAINED_GLASS[color], 8);
  shapeless([CARPETS, dye], CARPETS[color]);
}
shapeless([STAINED_GLASS[0], STAINED_GLASS[2]], STAINED_GLASS[1], 2);
shaped(['# #', ' # '], { '#': CLAY }, FLOWER_POT[0], 2);
shaped(['###', '###', ' | '], { '#': PLANKS, '|': STICK }, SIGN[0], 3);
shaped(['#i#', '###', ' # '], { '#': PLANKS, i: IRON_INGOT }, SHIELD);
shaped(['# #', ' # '], { '#': GLASS }, BOTTLE, 3);
shaped(['k k', 'k k', 'kkk'], { k: COPPER_INGOT }, KETTLE[0]);
shaped(['ss', 'ss'], { s: STAR_SHARD }, STAR_GLASS);
shapeless([STAR_GLASS], STAR_SHARD, 4);
shaped(['##', '##'], { '#': RIM_STONE }, RIM_BRICK, 4);
shaped(['#s#', 'sgs', '#s#'], { '#': RIM_BRICK, s: STAR_SHARD, g: GLIMM_DUST[0] }, STAR_LANTERN[0], 2);
shapeless([SILVER_LOG], SILVER_PLANKS, 4);
shapeless([MOTH_DUST, MOTH_DUST, WATER_BOTTLE], ELIXIRS.federleicht.normal!);
shaped([' gl', 'kgk', 'ppp'], { g: GOLD_INGOT, l: LUMIT, k: COPPER_INGOT, p: POLISHED_DEEPSTONE }, STAR_LENS[0]);
// Version 0.7
shaped(['G', 'C', 'G'], { G: GLASS, C: COPPER_INGOT }, SPYGLASS);
shaped(['C C', 'CCC', 'SHS'], { C: COPPER_INGOT, S: STONES, H: LOGS }, KITCHEN[0]);
shapeless([ASH, ASH, MOSS_CLUMP], COMPOST, 3);
shaped(['nn', 'nn'], { n: NACRE_SHARD }, NACRE[0]);
shaped(['nn', 'nn'], { n: NACRE[0] }, NACRE_BRICKS, 4);
shaped(['ccc', 'cgc', ' p '], { c: COPPER_INGOT, g: GLASS, p: PEARL }, DIVE_HELMET);
shaped(['l l', 't t', 'tzt'], { l: LEATHER, t: TANG, z: MORAY_TOOTH }, FINS);
shaped(['ttt', 'tit', 'ttt'], { t: TANG, i: IRON_INGOT }, ROPE[0], 4);
shaped(['ehe', ' s ', ' s '], { e: IRON_BLOCK, h: EMBER_HEART, s: STICK }, COLOSSUS_HAMMER);
shaped([' s ', 'sps', ' s '], { s: STICK, p: PLANKS }, FRAME[0], 2);
shaped(['shs', ' h ', 'ppp'], { s: STICK, h: LOGS, p: PLANKS }, STAND[0]);
shaped(['ggg', 'glg', 'ppp'], { g: GLASS, l: LANTERN, p: PLANKS }, VITRINE[0]);
shaped(['ppp', 'pcp', 'ppp'], { p: PAPER, c: COAL }, WORLD_CHART, 4);
shaped(['sww', 'sww', 's  '], { s: STICK, w: WOOL }, FLAG[0]);
shaped(['ee', 'ee'], { e: ICE[0] }, ICE_BRICKS, 4);
shaped(['www', 'wsw', 'www'], { w: WHEAT_ITEM, s: STICK }, HIVE[0]);
shaped(['t', 'w'], { t: THREAD, w: WAX }, CANDLES[0], 2);
for (const [dye, color] of DYES) shapeless([CANDLES, dye], CANDLES[color]);
shapeless([CANDLES[0], CANDLES[2]], CANDLES[1], 2);
shaped(['p', 's', 'p'], { p: PAPER, s: STICK }, NOTE_ROLL, 2);
shaped(['ppp', 'cgc', 'ppp'], { p: PLANKS, c: COPPER_INGOT, g: GOLD_INGOT }, MUSIC_BOX[0]);
shaped(['tst', 'ptp', 'p p'], { t: THREAD, s: STICK, p: PLANKS }, LOOM[0]);
shapeless([SEA_ITEMS[1], GLASS], LANTERN);
shaped([' t ', 'tIt', ' t '], { t: THREAD, I: IRON_INGOT }, ROPE[0], 12);
shaped([' I ', 'IHI', ' P '], { I: IRON_INGOT, H: LOGS, P: PLANKS }, PULLEY[0], 2);
shaped(['LLL', 'FIF'], { L: LEATHER, F: THREAD, I: IRON_INGOT }, SADDLE);

/** Sucht ein passendes Rezept für ein w×h-Raster (Zeilen nacheinander). */
export function matchRecipe(grid: Slot[], w: number, h: number): ItemStack | null {
  // Auf das kleinste Rechteck mit Inhalt zuschneiden
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (grid[y * w + x]) {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
  if (maxX < 0) return null;
  const tw = maxX - minX + 1;
  const th = maxY - minY + 1;
  const cell = (x: number, y: number): number | null => grid[(minY + y) * w + minX + x]?.id ?? null;
  const items: number[] = [];
  for (const s of grid) if (s) items.push(s.id);

  for (const r of RECIPES) {
    if (r.type === 'shaped') {
      const ph = r.pattern.length;
      const pw = Math.max(...r.pattern.map((row) => row.length));
      if (pw !== tw || ph !== th) continue;
      for (const mirror of [false, true]) {
        let ok = true;
        for (let y = 0; y < th && ok; y++)
          for (let x = 0; x < tw && ok; x++) {
            const ch = r.pattern[y][mirror ? tw - 1 - x : x] ?? ' ';
            const id = cell(x, y);
            if (ch === ' ') ok = id === null;
            else ok = id !== null && r.keys[ch].includes(id);
          }
        if (ok) return { ...r.result };
      }
    } else {
      if (items.length !== r.ingredients.length) continue;
      const used = new Array(items.length).fill(false);
      const ok = r.ingredients.every((opts) => {
        const i = items.findIndex((id, k) => !used[k] && opts.includes(id));
        if (i < 0) return false;
        used[i] = true;
        return true;
      });
      if (ok) return { ...r.result };
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Schmelze
// ---------------------------------------------------------------------------

export const SMELT_TICKS = 200;

const SMELTING = new Map<number, ItemStack>([
  [IRON_ORE, { id: IRON_INGOT, count: 1 }],
  [LUMIT_ORE, { id: LUMIT, count: 1 }],
  [DEEP_IRON_ORE, { id: IRON_INGOT, count: 1 }],
  [DEEP_LUMIT_ORE, { id: LUMIT, count: 1 }],
  [COPPER_ORE, { id: COPPER_INGOT, count: 1 }],
  [GOLD_ORE, { id: GOLD_INGOT, count: 1 }],
  [DEEP_GOLD_ORE, { id: GOLD_INGOT, count: 1 }],
  [RUNE_ORE, { id: RUNE_CRYSTAL, count: 1 }],
  [DEEP_RUNE_ORE, { id: RUNE_CRYSTAL, count: 1 }],
  [GLIMM_ORE, { id: GLIMM_DUST[0], count: 1 }],
  [DEEP_GLIMM_ORE, { id: GLIMM_DUST[0], count: 1 }],
  [RAW_GRUNZEL, { id: COOKED_GRUNZEL, count: 1 }],
  [RAW_HORNRIND, { id: COOKED_HORNRIND, count: 1 }],
  [RAW_PICKHUHN, { id: COOKED_PICKHUHN, count: 1 }],
  [RAW_WOLLBOCK, { id: COOKED_WOLLBOCK, count: 1 }],
  [RAW_SILBERLING, { id: COOKED_SILBERLING, count: 1 }],
  [RAW_GOLDBARSCH, { id: COOKED_GOLDBARSCH, count: 1 }],
  [CHESTNUT, { id: ROAST_CHESTNUT, count: 1 }],
  [TANG, { id: DRIED_TANG, count: 1 }],
  ...Object.values(FISH_ITEMS).map((id): [number, ItemStack] => [id, { id: COOKED_FISH, count: 1 }]),
  [SAND, { id: GLASS, count: 1 }],
  [COBBLESTONE, { id: STONE, count: 1 }],
  [CLAY, { id: BRICKS, count: 1 }],
  ...LOGS.map((l) => [l, { id: COAL, count: 1 }] as [number, ItemStack]),
]);

export function smeltResult(id: number): ItemStack | null {
  const r = SMELTING.get(id);
  return r ? { ...r } : null;
}

/** Erfahrung pro geschmolzenem Item (Anteile werden aufsummiert). */
export function smeltXp(resultId: number): number {
  if (resultId === GOLD_INGOT || resultId === LUMIT) return 1;
  if (resultId === IRON_INGOT || resultId === COPPER_INGOT) return 0.7;
  return getItem(resultId)?.food ? 0.35 : 0.1;
}

/**
 * Passt das Rezept zum Vorrat? Gibt für jede Zutat den gewählten Item-Typ zurück
 * (in Rasterreihenfolge, null = leeres Feld) oder null, wenn etwas fehlt.
 */
export function planRecipe(r: Recipe, have: (id: number) => number, size: number): (number | null)[] | null {
  const used = new Map<number, number>();
  const pick = (options: number[]): number | null => {
    for (const id of options) {
      const u = used.get(id) ?? 0;
      if (have(id) > u) {
        used.set(id, u + 1);
        return id;
      }
    }
    return null;
  };
  const grid: (number | null)[] = new Array(size * size).fill(null);
  if (r.type === 'shaped') {
    const w = Math.max(...r.pattern.map((row) => row.length));
    if (w > size || r.pattern.length > size) return null;
    for (let y = 0; y < r.pattern.length; y++)
      for (let x = 0; x < w; x++) {
        const ch = r.pattern[y][x] ?? ' ';
        if (ch === ' ') continue;
        const id = pick(r.keys[ch]);
        if (id === null) return null;
        grid[y * size + x] = id;
      }
  } else {
    if (r.ingredients.length > size * size) return null;
    for (let i = 0; i < r.ingredients.length; i++) {
      const id = pick(r.ingredients[i]);
      if (id === null) return null;
      grid[i] = id;
    }
  }
  return grid;
}

/** Passt das Rezept in ein Raster dieser Grösse? */
export function recipeFits(r: Recipe, size: number): boolean {
  if (r.type === 'shapeless') return r.ingredients.length <= size * size;
  return r.pattern.length <= size && r.pattern.every((row) => row.length <= size);
}

/** Brenndauer in Ticks (0 = kein Brennstoff). */
export function fuelTicks(id: number): number {
  return getItem(id)?.fuel ?? 0;
}
