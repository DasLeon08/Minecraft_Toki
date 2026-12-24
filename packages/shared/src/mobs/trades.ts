/** Handel mit Siedlern: Berufe und Angebote (Währung: Goldmünzen). */
import {
  BOOKSHELF,
  BROWN_MUSHROOM,
  CLAY,
  COBBLESTONE,
  GLASS,
  GLIMM_DUST,
  GLIMM_LAMP,
  HAY,
  LANTERN,
  LIGHT_CRYSTAL,
  LILY_PAD,
  OAK_LOG,
  PENNANTS,
  PISTON,
  POWER_RAIL,
  PUMPKIN,
  RAIL,
  REPEATER,
  SIGN,
  STAR_LENS,
  VILLAGE_BELL,
  WOOL,
} from '../registry/blocks';
import {
  ARMOR,
  ARROW,
  BOAT,
  BOOK,
  BOW,
  BREAD,
  BUCKET,
  CARROT,
  CART,
  COAL,
  COMPASS,
  COMPOST,
  COOKED_GOLDBARSCH,
  COOKED_HORNRIND,
  COPPER_INGOT,
  EGG,
  FEATHER,
  FISHING_ROD,
  GOLD_APPLE,
  GOLD_COIN,
  IRON_INGOT,
  LEATHER,
  LUMIT,
  MOSS_CLUMP,
  PAPER,
  FISH_ITEMS,
  RAW_GOLDBARSCH,
  RAW_SILBERLING,
  RUNE_CRYSTAL,
  SHEARS,
  SKETCH,
  SPORE_POWDER,
  THORN,
  THREAD,
  TOOLS,
  WHEAT_ITEM,
  WHEAT_SEEDS,
} from '../registry/items';
import { FISHES } from '../sim/fish';
import { Rng } from '../util/hash';
import { Rune } from '../sim/runes';
import type { ItemStack } from '../sim/inventory';

/** Reihenfolge ist Teil des Speicherformats: nur hinten anhängen. */
export const PROFESSIONS = ['Bauer', 'Schmied', 'Gelehrter', 'Jäger', 'Fischer', 'Glimmtüftler', 'Kartenzeichner'] as const;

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

/** Angebote je Beruf: Ankauf, Verkauf und besondere Ware für Ehrengäste des Dorfes. */
const POOL: Record<(typeof PROFESSIONS)[number], { sells: TradeOffer[]; buys: TradeOffer[]; best: TradeOffer }> = {
  Bauer: {
    sells: [sell(WHEAT_ITEM, 16), sell(CARROT, 18), sell(PUMPKIN, 5), sell(EGG, 12), sell(HAY, 2)],
    buys: [buy(BREAD, 6, 1), buy(WHEAT_SEEDS, 12, 1), buy(COMPOST, 10, 1), buy(GOLD_APPLE, 1, 14, 2), buy(BUCKET, 1, 4, 3)],
    best: buy(PENNANTS[0], 6, 2, 8),
  },
  Schmied: {
    sells: [sell(COAL, 14), sell(IRON_INGOT, 5), sell(COBBLESTONE, 48), sell(LUMIT, 1, 6, 4)],
    buys: [buy(TOOLS.spitzhacke[2], 1, 9, 2), buy(TOOLS.schwert[2], 1, 8, 2), buy(ARMOR.eisen[1], 1, 14, 2), buy(ARMOR.eisen[0], 1, 9, 2), buy(ARMOR.lumit[3], 1, 30, 1), buy(LANTERN, 3, 2)],
    best: buy(VILLAGE_BELL[0], 1, 18, 1),
  },
  Gelehrter: {
    sells: [sell(PAPER, 20), sell(BOOK, 4), sell(MOSS_CLUMP, 10), sell(BROWN_MUSHROOM, 10)],
    buys: [buy(BOOKSHELF, 1, 6, 6), buy(RUNE_CRYSTAL, 3, 4, 6), buy(GLASS, 8, 1), buy(BOOK, 2, 2), buy(GLIMM_DUST[0], 6, 2, 8)],
    best: buy(STAR_LENS[0], 1, 40, 1),
  },
  Jäger: {
    sells: [sell(LEATHER, 6), sell(THREAD, 12), sell(FEATHER, 16), sell(THORN, 14), sell(SPORE_POWDER, 6)],
    buys: [buy(ARROW, 12, 1, 10), buy(BOW, 1, 5, 2), buy(COOKED_HORNRIND, 5, 2), buy(SHEARS, 1, 3, 2), buy(OAK_LOG, 16, 1), buy(WOOL[3], 4, 2)],
    best: { cost: s(GOLD_COIN, 26), result: { id: BOW, count: 1, runes: [[Rune.Glut, 1], [Rune.Spannkraft, 3]] }, stock: 1 },
  },
  Fischer: {
    sells: [sell(RAW_SILBERLING, 6), sell(RAW_GOLDBARSCH, 2), sell(THREAD, 14), sell(CLAY, 10)],
    buys: [buy(FISHING_ROD, 1, 3, 2), buy(BOAT, 1, 3, 2), buy(COOKED_GOLDBARSCH, 3, 3), buy(BUCKET, 1, 4, 3), buy(LILY_PAD, 4, 1)],
    best: { cost: s(GOLD_COIN, 16), result: { id: FISHING_ROD, count: 1, runes: [[Rune.Zaehigkeit, 3]] }, stock: 1 },
  },
  Glimmtüftler: {
    sells: [sell(GLIMM_DUST[0], 18), sell(COPPER_INGOT, 7), sell(LIGHT_CRYSTAL, 3), sell(IRON_INGOT, 5)],
    buys: [buy(REPEATER[0], 2, 3), buy(PISTON[0], 1, 3), buy(GLIMM_LAMP[0], 2, 3), buy(RAIL[0], 12, 3), buy(POWER_RAIL[0], 3, 5, 4)],
    best: buy(CART, 1, 9, 2),
  },
  Kartenzeichner: {
    sells: [sell(PAPER, 18), sell(FEATHER, 14), sell(GLASS, 14), sell(COMPASS, 1, 3, 2)],
    buys: [buy(SKETCH, 1, 6, 2), buy(COMPASS, 1, 7, 2), buy(SIGN[0], 4, 1), buy(BOOK, 2, 2), buy(WOOL[0], 4, 2)],
    best: buy(SKETCH, 3, 10, 1),
  },
};

/** Feste Angebote eines Siedlers (aus seinem Seed): zwei Ankäufe, drei Verkäufe. Ansehen (0–3) verbessert sie. */
export function tradesFor(profession: number, seed: number, standing = 0): TradeOffer[] {
  const pool = POOL[PROFESSIONS[profession % PROFESSIONS.length]];
  const rng = new Rng((seed * 2654435761) >>> 0);
  const pick = (list: TradeOffer[], n: number): TradeOffer[] => {
    const rest = [...list];
    const out: TradeOffer[] = [];
    while (out.length < n && rest.length) out.push(rest.splice(rng.int(0, rest.length - 1), 1)[0]);
    return out;
  };
  const sells = pick(pool.sells, 2);
  const buys = pick(pool.buys, 3);
  const offers = [...sells, ...buys];
  // Jeder Fischer sammelt eine seltene Art – und alle träumen vom Bartkönig
  if (PROFESSIONS[profession % PROFESSIONS.length] === 'Fischer') {
    const rare = FISHES.filter((f) => f.weight < 40 && f.weight > 2 && f.item !== RAW_GOLDBARSCH);
    const f = rare[(seed >>> 5) % rare.length];
    offers.push(sell(f.item, 1, f.weight < 23 ? 4 : 3, 4), sell(FISH_ITEMS.bartkoenig, 1, 24, 1));
  }
  // Neue Angebote kommen hinten dazu: Die Zähler des laufenden Tages gelten weiter
  if (standing >= 2) offers.push(...pick(pool.buys.filter((o) => !buys.includes(o)), 1));
  if (standing >= 3) offers.push(pool.best);
  if (standing < 1) return offers;
  return offers.map((o) =>
    o.cost.id === GOLD_COIN
      ? standing >= 3 ? { ...o, cost: s(GOLD_COIN, Math.max(1, Math.ceil(o.cost.count * 0.8))) } : o
      : { ...o, cost: s(o.cost.id, Math.max(1, Math.floor(o.cost.count * 0.85))) },
  );
}

const FIRST = ['Alma', 'Bruno', 'Clea', 'Dorin', 'Elin', 'Fjodor', 'Greta', 'Hanno', 'Ilka', 'Jorin', 'Karla', 'Levin', 'Mira', 'Nilo', 'Oda', 'Pelle'];
export function settlerName(seed: number): string {
  return FIRST[(seed >>> 3) % FIRST.length];
}
