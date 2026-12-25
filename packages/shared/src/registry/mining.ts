/**
 * Abbauzeiten und Drops. Abbauzeit in Ticks nach dem bewährten Schema:
 * Fortschritt pro Tick = Tempo / Härte / (abbaubar ? 30 : 100).
 */
import {
  STAR_GLASS,
  SILVER_LEAVES,
  ACACIA_LEAVES,
  AIR,
  BERRY_BUSH,
  BIRCH_LEAVES,
  BLAST_BARREL,
  BOOKSHELF,
  CARROTS,
  CLAY,
  COAL_ORE,
  COBBLESTONE,
  COPPER_ORE,
  DEEP_GLIMM_ORE,
  DEEP_GOLD_ORE,
  DEEP_LUMIT_ORE,
  DEEP_RUNE_ORE,
  defs,
  DIRT,
  DRY_SHRUB,
  FERN,
  getBlock,
  GLASS,
  GLIMM_DUST,
  GLIMM_ORE,
  GOLD_ORE,
  GRASS,
  GRAVEL,
  GUARD_STONE,
  isLava,
  isSeaBlock,
  isWater,
  JUNGLE_LEAVES,
  LOOT_CHEST,
  LUMIT_ORE,
  OAK_LEAVES,
  PATH,
  POT_PLANTS,
  PUMPKIN_STEM,
  RUNE_ORE,
  SAPLINGS,
  Shape,
  SNOW_LAYER,
  SNOWY_GRASS,
  SPAWNER,
  SPRUCE_LEAVES,
  STAINED_GLASS,
  STONE,
  STONE_BRICKS,
  SWAMP_LEAVES,
  TALL_GRASS,
  VILLAGE_STONE,
  WHEAT,
} from './blocks';
import { NACRE_SHARD, PEARL, APPLE, BERRIES, BOOK, CARROT, CHESTNUT, COAL, COPPER_INGOT, GOLD_INGOT, CRYSTAL_SHARD, FLINT, getItem, GLOW_BERRY, LUMIT, PUMPKIN_SEEDS, RUNE_CRYSTAL, SHEARS, STAR_SHARD, STICK, WHEAT_ITEM, WHEAT_SEEDS } from './items';
import { rollFinds } from './finds';
import { CHARRED_LOG, CLAM, FIND_SPOT, LEAF_PILE, MAPLE_LEAVES, MAPLE_SAPLING, SEA_PLANT, STAR_ROCK } from './blocksNacht';
import type { ItemStack } from '../sim/inventory';

/** Laubart → Setzling (Index in SAPLINGS). */
const LEAF_SAPLING = new Map<number, number>([
  ...MAPLE_LEAVES.map((id): [number, number] => [id, -1]), // −1 = Ahornsetzling
  [OAK_LEAVES, 0],
  [BIRCH_LEAVES, 1],
  [SPRUCE_LEAVES, 2],
  [ACACIA_LEAVES, 3],
  [JUNGLE_LEAVES, 4],
  [SWAMP_LEAVES, 0],
]);
export const isLeaves = (id: number): boolean => LEAF_SAPLING.has(id);

/** Kann der Block mit diesem Item (oder der Hand) geerntet werden? */
export function canHarvest(blockId: number, toolItem: number | null): boolean {
  const b = getBlock(blockId);
  if (b.harvestTier < 0) return true;
  const tool = toolItem !== null ? getItem(toolItem)?.tool : undefined;
  return !!tool && tool.type === b.tool && tool.tier >= b.harvestTier;
}

/** Tempo-Faktor des gehaltenen Items für diesen Block. */
export function miningSpeed(blockId: number, toolItem: number | null): number {
  const b = getBlock(blockId);
  const tool = toolItem !== null ? getItem(toolItem)?.tool : undefined;
  if (tool && tool.type === b.tool) return tool.speed;
  // Schwerter schneiden Laub und Pflanzen schneller
  if (tool && tool.type === 'schwert' && isLeaves(b.id)) return 1.5;
  if (tool && tool.type === 'schere' && (isLeaves(b.id) || b.key.startsWith('bc:wolle'))) return tool.speed;
  if (tool && tool.type === 'hacke' && isLeaves(b.id)) return tool.speed;
  return 1;
}

/** Umstände, die das Abbauen beeinflussen. */
export interface MiningContext {
  /** Stufe der Rune «Flinkheit». */
  haste?: number;
  /** Kopf unter Wasser bzw. nicht am Boden: jeweils fünfmal langsamer. */
  underwater?: boolean;
  airborne?: boolean;
}

/** Abbauzeit in Ticks (0 = sofort, Infinity = unzerstörbar). */
export function breakTicks(blockId: number, toolItem: number | null, ctx: MiningContext = {}): number {
  const b = getBlock(blockId);
  if (b.hardness < 0) return Infinity;
  if (b.hardness === 0) return 0;
  let speed = miningSpeed(blockId, toolItem);
  if (speed > 1 && ctx.haste) speed += ctx.haste * ctx.haste + 1;
  if (ctx.underwater) speed /= 5;
  if (ctx.airborne) speed /= 5;
  const perTick = speed / b.hardness / (canHarvest(blockId, toolItem) ? 30 : 100);
  return perTick >= 1 ? 0 : Math.ceil(1 / perTick);
}

export interface DropContext {
  /** Stufe der Rune «Glücksgriff». */
  fortune?: number;
  /** Rune «Sanfte Hand». */
  silk?: boolean;
}

/** Blöcke, die nie als sie selbst droppen (auch nicht mit sanfter Hand). */
const NEVER_SILK = new Set<number>([SPAWNER, LOOT_CHEST, VILLAGE_STONE[0], VILLAGE_STONE[1], GUARD_STONE[0], GUARD_STONE[1], ...FIND_SPOT, ...STAR_ROCK]);

/** Drops eines abgebauten Blocks. `rand` liefert Zahlen in [0, 1). */
export function blockDrops(blockId: number, toolItem: number | null, rand: () => number, ctx: DropContext = {}): ItemStack[] {
  if (blockId === AIR || (isWater(blockId) && !isSeaBlock(blockId)) || isLava(blockId)) return [];
  const def = getBlock(blockId);
  const one = (id: number, count = 1): ItemStack[] => (count > 0 ? [{ id, count }] : []);
  const range = (a: number, b: number): number => a + Math.floor(rand() * (b - a + 1));
  if (SEA_PLANT.includes(blockId)) return one(defs[blockId].item);
  // Mit der Hacke bleibt die Muschel ganz, sonst zerbricht sie zu Perlmutt
  if (CLAM.includes(blockId)) return [...(canHarvest(blockId, toolItem) ? one(CLAM[0]) : one(NACRE_SHARD, range(1, 3))), ...(defs[blockId].state >> 1 === 2 ? one(PEARL) : [])];
  if (!canHarvest(blockId, toolItem)) return [];
  const shears = toolItem === SHEARS;
  if (ctx.silk && !NEVER_SILK.has(blockId) && def.shape === Shape.Cube && def.kind !== 'crop') return one(def.item);
  // Glücksgriff: im Schnitt mehr Rohstoffe
  const lucky = (n: number): number => (ctx.fortune ? n * Math.max(1, Math.floor(rand() * (ctx.fortune + 2))) : n);

  if (def.kind === 'fundstelle') return rollFinds(def.state, rand);
  // Wer nachts hinläuft, bekommt mehr als am Morgen danach
  if (def.kind === 'sternenbrocken') return def.state ? [...one(STAR_SHARD), ...(rand() < 0.4 ? one(COPPER_INGOT, 2) : [])] : [...one(STAR_SHARD, Math.min(6, lucky(range(2, 3)))), ...(rand() < 0.35 ? one(LUMIT) : one(GOLD_INGOT, range(1, 2)))];

  if (isLeaves(blockId)) {
    if (shears) return one(blockId);
    const out: ItemStack[] = [];
    const young = LEAF_SAPLING.get(blockId)!;
    if (rand() < 0.05) out.push({ id: young < 0 ? MAPLE_SAPLING : SAPLINGS[young], count: 1 });
    if (young < 0 && rand() < 0.04) out.push({ id: CHESTNUT, count: 1 });
    if (blockId === OAK_LEAVES && rand() < 0.05) out.push({ id: APPLE, count: 1 });
    if (rand() < 0.04) out.push({ id: STICK, count: range(1, 2) });
    return out;
  }
  switch (def.kind) {
    case 'door':
      return def.state >= 8 ? [] : one(def.item);
    case 'bed':
    case 'staender':
      return def.state >= 4 ? [] : one(def.item);
    case 'wabenkorb':
      return one(def.base);
    case 'kerze':
      return one(def.item, (def.state % 3) + 1);
    case 'fahne':
      // Die Fahne samt Muster liegt in der Block-Entity
      return [];
    case 'farmland':
      return one(DIRT);
    case 'druse':
      return one(CRYSTAL_SHARD, lucky(range(1, 3)));
    case 'ranke':
      return [...(shears ? one(def.base) : []), ...(def.state >= 2 ? one(GLOW_BERRY) : [])];
    case 'stoesserkopf':
      return [];
    case 'topf':
      return [...one(def.base), ...(def.state ? one(POT_PLANTS[def.state - 1]) : [])];
    case 'crop': {
      const ripe = def.state === (def.base === WHEAT[0] ? 7 : 3);
      if (def.base === WHEAT[0]) return ripe ? [{ id: WHEAT_ITEM, count: 1 }, ...one(WHEAT_SEEDS, range(1, 3 + (ctx.fortune ?? 0)))] : one(WHEAT_SEEDS);
      if (def.base === CARROTS[0]) return one(CARROT, ripe ? range(2, 4 + (ctx.fortune ?? 0)) : 1);
      return one(PUMPKIN_SEEDS, def.base === PUMPKIN_STEM[0] && rand() < 0.5 ? 1 : 0);
    }
    default:
      break;
  }
  switch (blockId) {
    case GRASS:
    case SNOWY_GRASS:
    case PATH:
      return one(DIRT);
    case STONE:
      return one(COBBLESTONE);
    case COAL_ORE:
      return one(COAL, lucky(1));
    case LUMIT_ORE:
    case DEEP_LUMIT_ORE:
      return one(LUMIT, lucky(1));
    case RUNE_ORE:
    case DEEP_RUNE_ORE:
      return one(RUNE_CRYSTAL, lucky(range(2, 4)));
    case STAR_GLASS:
      // Höchstens vier: aus vier Splittern lässt sich wieder ein Block bauen
      return one(STAR_SHARD, Math.min(4, lucky(range(1, 3))));
    case SILVER_LEAVES:
      return shears ? one(blockId) : rand() < 0.06 ? one(STICK) : [];
    case GLIMM_ORE:
    case DEEP_GLIMM_ORE:
      return one(GLIMM_DUST[0], range(4, 5) + (ctx.fortune ? range(0, ctx.fortune) : 0));
    case COPPER_ORE:
    case GOLD_ORE:
    case DEEP_GOLD_ORE:
      return one(def.item, 1);
    case GRAVEL:
      return rand() < 0.1 + 0.08 * (ctx.fortune ?? 0) ? one(FLINT) : one(GRAVEL);
    case CLAY:
      return one(CLAY);
    case GLASS:
    case STAINED_GLASS[0]:
    case STAINED_GLASS[1]:
    case STAINED_GLASS[2]:
    case STAINED_GLASS[3]:
    case STAINED_GLASS[4]:
    case STAINED_GLASS[5]:
    case STAINED_GLASS[6]:
    case STAINED_GLASS[7]:
    case SPAWNER:
    case LOOT_CHEST:
    case SNOW_LAYER:
      return [];
    case LEAF_PILE:
      return shears || toolItem !== null && getItem(toolItem)?.tool?.type === 'schaufel' ? one(LEAF_PILE) : rand() < 0.12 ? one(CHESTNUT) : [];
    case CHARRED_LOG:
      return one(COAL, range(1, 2));
    case VILLAGE_STONE[0]:
    case VILLAGE_STONE[1]:
    case GUARD_STONE[0]:
    case GUARD_STONE[1]:
      return one(STONE_BRICKS);
    case TALL_GRASS:
    case FERN:
      if (shears) return one(blockId);
      return rand() < 0.14 ? one(WHEAT_SEEDS) : [];
    case BOOKSHELF:
      return one(BOOK, 3);
    case DRY_SHRUB:
      return rand() < 0.5 ? one(STICK, range(1, 2)) : [];
    case BERRY_BUSH:
      return one(BERRIES, range(1, 3));
    case BLAST_BARREL:
      return one(BLAST_BARREL);
    default:
      return defs[blockId] ? one(def.item) : [];
  }
}

/** Erfahrung beim Abbauen (Erze). */
export function blockXp(blockId: number, rand: () => number, silk: boolean): number {
  if (silk) return 0;
  const r = (a: number, b: number): number => a + Math.floor(rand() * (b - a + 1));
  switch (blockId) {
    case COAL_ORE:
      return r(0, 2);
    case LUMIT_ORE:
    case DEEP_LUMIT_ORE:
      return r(3, 7);
    case RUNE_ORE:
    case DEEP_RUNE_ORE:
      return r(2, 5);
    case GLIMM_ORE:
    case DEEP_GLIMM_ORE:
    case STAR_GLASS:
      return r(1, 5);
    case SPAWNER:
      return r(15, 40);
    default:
      return 0;
  }
}
