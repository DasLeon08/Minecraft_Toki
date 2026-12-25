import type { WorldGenerator } from '../gen/generator';
/** Beute in Schatztruhen: deterministisch aus Seed und Position, ausgelost beim ersten Öffnen. */
import { inRim } from '../gen/rim';
import type { LandmarkKind } from '../gen/landmarks';
import { CARPETS, GLIMM_DUST, LANTERN, LAVENDER, OAK_LOG, SAPLINGS, POWER_RAIL, RAIL } from '../registry/blocks';
import {
  APPLE,
  ARMOR,
  ARROW,
  BOOK,
  BOW,
  BREAD,
  BUCKET,
  CARROT,
  BERRIES,
  COAL,
  COMPASS,
  COMPOST,
  COPPER_INGOT,
  ELIXIRS,
  FISHING_ROD,
  getItem,
  GOLD_APPLE,
  GOLD_COIN,
  GOLD_INGOT,
  IRON_INGOT,
  LUMIT,
  MOTH_DUST,
  RAW_GOLDBARSCH,
  RUNE_CRYSTAL,
  SPORE_POWDER,
  STAR_SHARD,
  THREAD,
  TOOLS,
  WATER_BOTTLE,
  WHEAT_SEEDS,
  CART,
  CRYSTAL_SHARD,
  LISTENER_FUR,
  CORAL_ITEMS,
  DIVE_HELMET,
  FINS,
  NACRE_SHARD,
  PEARL,
  WATER_BUCKET,
  NOTE_ROLL,
  FROST_STAFF,
  ICE_BRICKS,
  SINGING_BOWL,
} from '../registry/items';
import { TUNES } from './tunes';
import { EMBER_STONE } from '../registry/blocksNacht';
import { hashInts, Rng } from '../util/hash';
import type { Container, ItemStack } from './inventory';
import { rollRunes } from './runes';

/** [Item, min, max, Gewicht, mit Runen?] */
type Entry = [number, number, number, number, boolean?];

const COMMON: Entry[] = [
  [COAL, 2, 9, 10],
  [BREAD, 1, 4, 10],
  [APPLE, 1, 4, 6],
  [CARROT, 2, 6, 6],
  [WHEAT_SEEDS, 2, 8, 6],
  [ARROW, 4, 14, 8],
  [IRON_INGOT, 1, 5, 9],
  [COPPER_INGOT, 2, 7, 8],
  [COMPOST, 2, 6, 5],
  [THREAD, 2, 6, 5],
  [OAK_LOG, 2, 6, 4],
  [SAPLINGS[3], 1, 2, 2],
  [SAPLINGS[4], 1, 2, 2],
  [BUCKET, 1, 1, 3],
  [LANTERN, 1, 3, 4],
];
const RARE: Entry[] = [
  [GOLD_INGOT, 2, 6, 10],
  [GOLD_COIN, 5, 14, 10],
  [RUNE_CRYSTAL, 3, 9, 9],
  [LUMIT, 1, 3, 5],
  [GOLD_APPLE, 1, 2, 4],
  [BOOK, 2, 5, 5],
  [SPORE_POWDER, 2, 5, 4],
  [TOOLS.schwert[2], 1, 1, 4, true],
  [TOOLS.spitzhacke[2], 1, 1, 4, true],
  [BOW, 1, 1, 4, true],
  [ARMOR.eisen[0], 1, 1, 2, true],
  [ARMOR.eisen[1], 1, 1, 2, true],
  [ARMOR.kupfer[2], 1, 1, 3, true],
  [ARMOR.lumit[3], 1, 1, 1, true],
];

/** Zusätzliche Fundstücke je Wahrzeichen (Generator 4). */
export type LootTheme = LandmarkKind | 'rand' | 'gleis' | 'stollen';
const THEMES: Record<LootTheme, Entry[]> = {
  werkstatt: [
    [CRYSTAL_SHARD, 4, 12, 10],
    [GLIMM_DUST[0], 8, 20, 9],
    [GOLD_INGOT, 3, 9, 8],
    [LUMIT, 2, 5, 8],
    [RUNE_CRYSTAL, 5, 12, 7],
    [POWER_RAIL[0], 4, 10, 6],
    [LISTENER_FUR, 2, 5, 5],
    [TOOLS.spitzhacke[3], 1, 1, 3, true],
  ],
  eisturm: [
    [ICE_BRICKS, 12, 28, 8],
    [LUMIT, 2, 5, 8],
    [RUNE_CRYSTAL, 5, 12, 8],
    [CRYSTAL_SHARD, 4, 10, 8],
    [ELIXIRS.sprung.stark!, 1, 1, 6],
    [NOTE_ROLL, 1, 1, 5],
    [ARMOR.lumit[2], 1, 1, 3, true],
  ],
  echotempel: [
    [GOLD_INGOT, 4, 10, 9],
    [GOLD_COIN, 8, 20, 9],
    [NOTE_ROLL, 1, 1, 8],
    [LUMIT, 2, 4, 7],
    [GOLD_APPLE, 1, 2, 6],
    [ELIXIRS.nachtsicht.lang!, 1, 2, 7],
    [TOOLS.spitzhacke[3], 1, 1, 3, true],
  ],
  schmiede: [
    [NOTE_ROLL, 1, 1, 6],
    [EMBER_STONE, 1, 3, 12],
    [IRON_INGOT, 5, 12, 10],
    [GOLD_INGOT, 3, 8, 8],
    [LUMIT, 1, 4, 7],
    [ELIXIRS.feuerschutz.lang!, 1, 2, 9],
    [WATER_BUCKET, 1, 1, 7],
    [ARMOR.eisen[2], 1, 1, 4, true],
    [TOOLS.schwert[2], 1, 1, 5, true],
  ],
  halle: [
    [NOTE_ROLL, 1, 1, 7],
    [DIVE_HELMET, 1, 1, 9, true],
    [FINS, 1, 1, 8, true],
    [PEARL, 1, 4, 10],
    [NACRE_SHARD, 3, 9, 10],
    [GOLD_COIN, 6, 18, 8],
    [ELIXIRS.wasseratmung.lang!, 1, 2, 7],
    [LUMIT, 1, 4, 5],
    [CORAL_ITEMS[3], 2, 6, 5],
  ],
  gleis: [
    [RAIL[0], 4, 10, 10],
    [GLIMM_DUST[0], 3, 8, 6],
    [COPPER_INGOT, 2, 6, 6],
  ],
  stollen: [
    [RAIL[0], 6, 16, 10],
    [POWER_RAIL[0], 1, 4, 5],
    [CART, 1, 1, 6],
    [COAL, 4, 12, 8],
    [CRYSTAL_SHARD, 1, 5, 4],
  ],
  rand: [
    [STAR_SHARD, 3, 9, 12],
    [LUMIT, 2, 5, 8],
    [RUNE_CRYSTAL, 6, 14, 8],
    [MOTH_DUST, 2, 6, 7],
    [ELIXIRS.kraft.stark!, 1, 1, 5],
    [ELIXIRS.heilung.stark!, 1, 2, 7],
    [ARMOR.lumit[1], 1, 1, 2, true],
    [TOOLS.schwert[3], 1, 1, 2, true],
  ],
  wrack: [
    [COMPASS, 1, 1, 8],
    [GOLD_COIN, 6, 18, 10],
    [RAW_GOLDBARSCH, 1, 3, 6],
    [FISHING_ROD, 1, 1, 5, true],
    [THREAD, 3, 8, 6],
    [ELIXIRS.wasseratmung.lang!, 1, 1, 6],
    [LUMIT, 1, 2, 3],
  ],
  huette: [
    [NOTE_ROLL, 1, 1, 5],
    [BERRIES, 3, 9, 10],
    [LAVENDER, 1, 4, 7],
    [WATER_BOTTLE, 1, 3, 8],
    [ELIXIRS.heilung.normal!, 1, 2, 8],
    [ELIXIRS.eile.normal!, 1, 1, 6],
    [CARPETS[3], 2, 6, 4],
    [GLIMM_DUST[0], 2, 6, 6],
  ],
  brunnen: [
    [GOLD_INGOT, 3, 8, 10],
    [GOLD_COIN, 8, 20, 9],
    [RUNE_CRYSTAL, 4, 10, 8],
    [LUMIT, 1, 3, 5],
    [ELIXIRS.feuerschutz.lang!, 1, 1, 5],
    [ARMOR.lumit[0], 1, 1, 2, true],
  ],
  sternwarte: [
    [NOTE_ROLL, 1, 1, 6],
    [BOOK, 3, 7, 10],
    [RUNE_CRYSTAL, 5, 12, 9],
    [ELIXIRS.nachtsicht.lang!, 1, 2, 9],
    [ELIXIRS.sprung.stark!, 1, 1, 5],
    [LUMIT, 2, 4, 6],
    [GLIMM_DUST[0], 4, 12, 6],
    [COMPASS, 1, 1, 4],
  ],
};

const SURE: Partial<Record<LootTheme, ItemStack[]>> = {
  eisturm: [{ id: FROST_STAFF, count: 1 }],
  echotempel: [{ id: SINGING_BOWL, count: 1 }],
  gleis: [
    { id: RAIL[0], count: 4 },
    { id: CART, count: 1 },
  ],
};

/** Welche Beute passt an diese Stelle? */
export function lootTheme(gen: WorldGenerator | null, x: number, y: number, z: number): LootTheme | undefined {
  if (inRim(x)) return 'rand';
  const room = gen?.landmarks?.workshopRoom(x, y, z);
  if (room) return room === 'gleis' ? 'gleis' : 'werkstatt';
  if (gen && gen.version >= 5 && gen.structures?.inMine(x, y, z)) return 'stollen';
  return gen?.landmarks?.at(x, z)?.kind;
}

export function fillLoot(c: Container, seed: number, x: number, y: number, z: number, theme?: LootTheme): void {
  const rng = new Rng(hashInts(seed, x, y, z, 901));
  const put = (list: Entry[]): void => {
    let r = rng.next() * list.reduce((a, e) => a + e[3], 0);
    const e = list.find((k) => (r -= k[3]) <= 0) ?? list[0];
    const s: ItemStack = { id: e[0], count: rng.int(e[1], e[2]) };
    if (e[0] === NOTE_ROLL) s.tune = TUNES[rng.int(0, TUNES.length - 1)].tune;
    if (e[4]) {
      const def = getItem(e[0])!;
      if (rng.next() < 0.7) {
        const runes = rollRunes(def, rng.int(8, 26), rng);
        if (runes.length) s.runes = runes;
      }
      const max = def.tool?.durability ?? def.armor?.durability ?? 0;
      if (rng.next() < 0.5) s.damage = Math.floor(max * rng.next() * 0.5);
    }
    for (let k = 0; k < 20; k++) {
      const i = rng.int(0, c.size - 1);
      if (c.slots[i]) continue;
      c.slots[i] = s;
      return;
    }
  };
  // Was ein Rätsel braucht, liegt immer in der Truhe
  for (const [i, s] of ((theme && SURE[theme]) || []).entries()) c.slots[i] = { ...s };
  const n = rng.int(4, 7);
  for (let i = 0; i < n; i++) put(COMMON);
  const m = rng.int(2, 4);
  for (let i = 0; i < m; i++) put(RARE);
  if (theme) for (let i = rng.int(2, 4); i > 0; i--) put(THEMES[theme]);
}
