/** Was in Fundstellen steckt: vom Irrlicht gezeigte Verstecke und im Sandsturm freigewehte Reste. */
import { CRYSTALS } from './blocks';
import { ARMOR, BOWL, COMPASS, COPPER_INGOT, CRYSTAL_SHARD, ELIXIRS, FEATHER, FLINT, GLOW_BERRY, GOLD_APPLE, GOLD_COIN, GOLD_INGOT, LEATHER, LUMIT, maxDurability, PAPER, RUNE_CRYSTAL, SKETCH, STAR_SHARD, THREAD, TOOLS, BOTTLE, SADDLE, SPYGLASS } from './items';
import type { ItemStack } from '../sim/inventory';

/** [Gewicht, Item, von, bis] */
type Entry = readonly [number, number, number, number];
const HIDDEN: Entry[] = [
  [14, GOLD_COIN, 5, 12],
  [11, RUNE_CRYSTAL, 2, 6],
  [9, GOLD_INGOT, 1, 4],
  [8, GLOW_BERRY, 3, 8],
  [7, ELIXIRS.heilung.normal!, 1, 2],
  [6, ELIXIRS.sprung.lang!, 1, 1],
  [6, STAR_SHARD, 1, 3],
  [5, CRYSTALS[1], 2, 5],
  [5, SKETCH, 1, 1],
  [4, GOLD_APPLE, 1, 1],
  [4, LUMIT, 1, 2],
  [3, SADDLE, 1, 1],
  [2, SPYGLASS, 1, 1],
];
const BLOWN: Entry[] = [
  [14, GOLD_COIN, 1, 4],
  [12, FLINT, 1, 4],
  [10, COPPER_INGOT, 1, 3],
  [9, THREAD, 1, 3],
  [9, BOWL, 1, 2],
  [8, PAPER, 1, 4],
  [7, LEATHER, 1, 2],
  [7, BOTTLE, 1, 2],
  [6, FEATHER, 1, 3],
  [6, CRYSTAL_SHARD, 1, 3],
  [4, RUNE_CRYSTAL, 1, 2],
  [3, COMPASS, 1, 1],
  [3, ARMOR.kupfer[0], 1, 1],
  [2, TOOLS.schwert[2], 1, 1],
  [1, LUMIT, 1, 1],
];

/** Wundertüte des Wanderkrämers. */
const BAG: Entry[] = [
  [12, GOLD_COIN, 2, 11],
  [10, GLOW_BERRY, 4, 9],
  [10, CRYSTALS[2], 2, 5],
  [9, RUNE_CRYSTAL, 1, 4],
  [8, ELIXIRS.sprung.normal!, 1, 2],
  [8, ELIXIRS.eile.normal!, 1, 2],
  [7, THREAD, 6, 14],
  [6, SKETCH, 1, 1],
  [6, STAR_SHARD, 1, 2],
  [5, GOLD_APPLE, 1, 1],
  [3, SPYGLASS, 1, 1],
  [2, SADDLE, 1, 1],
  [2, LUMIT, 1, 1],
];

/** `kind` 0 = Versteck (zwei bis drei Funde), 1 = Verwehung (ein Fund), 2 = Wundertüte (ein bis zwei). */
export function rollFinds(kind: number, rand: () => number): ItemStack[] {
  const list = [HIDDEN, BLOWN, BAG][kind];
  const out: ItemStack[] = [];
  for (let n = kind === 1 ? 1 : kind === 2 ? 1 + (rand() < 0.25 ? 1 : 0) : 2 + (rand() < 0.5 ? 1 : 0); n > 0; n--) {
    let r = rand() * list.reduce((a, e) => a + e[0], 0);
    const e = list.find((k) => (r -= k[0]) <= 0) ?? list[0];
    const s: ItemStack = { id: e[1], count: e[2] + Math.floor(rand() * (e[3] - e[2] + 1)) };
    const max = maxDurability(s.id);
    if (max) s.damage = Math.floor(max * (0.3 + rand() * 0.55));
    out.push(s);
  }
  return out;
}
