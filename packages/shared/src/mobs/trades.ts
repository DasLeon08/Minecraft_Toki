/** Handel mit Siedlern: Berufe und Angebote (Währung: Goldmünzen). */
import { BOOKSHELF, BROWN_MUSHROOM, COBBLESTONE, GLASS, GLIMM_DUST, HAY, LANTERN, OAK_LOG, PUMPKIN, WOOL } from '../registry/blocks';
import {
  ARMOR,
  ARROW,
  BOOK,
  BOW,
  BREAD,
  BUCKET,
  CARROT,
  COAL,
  COMPOST,
  COOKED_HORNRIND,
  EGG,
  FEATHER,
  GOLD_APPLE,
  GOLD_COIN,
  IRON_INGOT,
  LEATHER,
  LUMIT,
  MOSS_CLUMP,
  PAPER,
  RUNE_CRYSTAL,
  SHEARS,
  SPORE_POWDER,
  THORN,
  THREAD,
  TOOLS,
  WHEAT_ITEM,
  WHEAT_SEEDS,
} from '../registry/items';
import { Rng } from '../util/hash';
import type { ItemStack } from '../sim/inventory';

export const PROFESSIONS = ['Bauer', 'Schmied', 'Gelehrter', 'Jäger'] as const;

export interface TradeOffer {
  cost: ItemStack;
  result: ItemStack;
  /** Verfügbare Abschlüsse pro Tag. */
  stock: number;
}

export interface TradeView extends TradeOffer {
  left: number;
}

const s = (id: number, count = 1): ItemStack => ({ id, count });
const sell = (id: number, count: number, coins = 1, stock = 8): TradeOffer => ({ cost: s(id, count), result: s(GOLD_COIN, coins), stock });
const buy = (id: number, count: number, coins: number, stock = 6): TradeOffer => ({ cost: s(GOLD_COIN, coins), result: s(id, count), stock });

/** Angebote je Beruf: erst Ankauf, dann Verkauf. */
const POOL: Record<(typeof PROFESSIONS)[number], { sells: TradeOffer[]; buys: TradeOffer[] }> = {
  Bauer: {
    sells: [sell(WHEAT_ITEM, 16), sell(CARROT, 18), sell(PUMPKIN, 5), sell(EGG, 12), sell(HAY, 2)],
    buys: [buy(BREAD, 6, 1), buy(WHEAT_SEEDS, 12, 1), buy(COMPOST, 10, 1), buy(GOLD_APPLE, 1, 14, 2), buy(BUCKET, 1, 4, 3)],
  },
  Schmied: {
    sells: [sell(COAL, 14), sell(IRON_INGOT, 5), sell(COBBLESTONE, 48), sell(LUMIT, 1, 6, 4)],
    buys: [buy(TOOLS.spitzhacke[2], 1, 9, 2), buy(TOOLS.schwert[2], 1, 8, 2), buy(ARMOR.eisen[1], 1, 14, 2), buy(ARMOR.eisen[0], 1, 9, 2), buy(ARMOR.lumit[3], 1, 30, 1), buy(LANTERN, 3, 2)],
  },
  Gelehrter: {
    sells: [sell(PAPER, 20), sell(BOOK, 4), sell(MOSS_CLUMP, 10), sell(BROWN_MUSHROOM, 10)],
    buys: [buy(BOOKSHELF, 1, 6, 6), buy(RUNE_CRYSTAL, 3, 4, 6), buy(GLASS, 8, 1), buy(BOOK, 2, 2), buy(GLIMM_DUST[0], 6, 2, 8)],
  },
  Jäger: {
    sells: [sell(LEATHER, 6), sell(THREAD, 12), sell(FEATHER, 16), sell(THORN, 14), sell(SPORE_POWDER, 6)],
    buys: [buy(ARROW, 12, 1, 10), buy(BOW, 1, 5, 2), buy(COOKED_HORNRIND, 5, 2), buy(SHEARS, 1, 3, 2), buy(OAK_LOG, 16, 1), buy(WOOL[3], 4, 2)],
  },
};

/** Feste Angebote eines Siedlers (aus seinem Seed): zwei Ankäufe, drei Verkäufe. */
export function tradesFor(profession: number, seed: number): TradeOffer[] {
  const pool = POOL[PROFESSIONS[profession % PROFESSIONS.length]];
  const rng = new Rng((seed * 2654435761) >>> 0);
  const pick = (list: TradeOffer[], n: number): TradeOffer[] => {
    const rest = [...list];
    const out: TradeOffer[] = [];
    while (out.length < n && rest.length) out.push(rest.splice(rng.int(0, rest.length - 1), 1)[0]);
    return out;
  };
  return [...pick(pool.sells, 2), ...pick(pool.buys, 3)];
}

const FIRST = ['Alma', 'Bruno', 'Clea', 'Dorin', 'Elin', 'Fjodor', 'Greta', 'Hanno', 'Ilka', 'Jorin', 'Karla', 'Levin', 'Mira', 'Nilo', 'Oda', 'Pelle'];
export function settlerName(seed: number): string {
  return FIRST[(seed >>> 3) % FIRST.length];
}
