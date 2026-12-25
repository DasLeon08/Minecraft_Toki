/**
 * Kochen: Zutaten kommen einzeln in den Topf, ihre Mischung bestimmt das Gericht. Es gibt keine festen Rezepte –
 * was hineinkommt, entscheidet über Name, Sättigung, Portionen und (mit Blüten als Würze) über die Wirkung.
 */
import { BROWN_MUSHROOM, EMBER_POPPY, FERN, LAVENDER, LILY_PAD, PUMPKIN, REED, SPOT_MUSHROOM, STAR_FLOWER, SUNCUP, CACTUS, DAISY } from '../registry/blocks';
import {
  APPLE,
  BERRIES,
  BOWL,
  BREAD,
  CARROT,
  COOKED_FISH,
  COOKED_GOLDBARSCH,
  COOKED_GRUNZEL,
  COOKED_HORNRIND,
  COOKED_PICKHUHN,
  COOKED_SILBERLING,
  COOKED_WOLLBOCK,
  DISHES,
  CHESTNUT,
  ROAST_CHESTNUT,
  SYRUP,
  HONEY,
  TANG,
  DRIED_TANG,
  SEAGRASS,
  EGG,
  FISH_ITEMS,
  GLOW_BERRY,
  GOLD_APPLE,
  MOSS_CLUMP,
  RAW_GOLDBARSCH,
  RAW_GRUNZEL,
  RAW_HORNRIND,
  RAW_PICKHUHN,
  RAW_SILBERLING,
  RAW_WOLLBOCK,
  SPORE_POWDER,
  THORN,
  WHEAT_ITEM,
  WHEAT_SEEDS,
  getItem,
  type DishKey,
} from '../registry/items';
import { Effect } from './effects';
import type { ItemStack } from './inventory';
import type { PlayerState } from './PlayerState';
import type { Sim } from './Sim';
import { ASH_BLOOM, KITCHEN } from '../registry/blocksNacht';
import { POT_SLOTS, type KitchenEntity } from './blockEntities';
import { fuelTicks } from './recipes';

export type Taste = 'gemuese' | 'obst' | 'korn' | 'fleisch' | 'fisch' | 'pilz' | 'wuerze' | 'seltsam';

export interface Ingredient {
  taste: Taste;
  /** Nährwert in Hungerpunkten. */
  value: number;
  /** Wirkung als Würze. */
  effect?: Effect;
}

const ingredients = new Map<number, Ingredient>();
const add = (taste: Taste, value: number, ...ids: number[]): void => ids.forEach((id) => ingredients.set(id, { taste, value }));
const spice = (id: number, effect?: Effect): void => void ingredients.set(id, { taste: 'wuerze', value: 0, effect });
add('gemuese', 3, CARROT);
add('gemuese', 5, PUMPKIN);
add('obst', 3, APPLE, BERRIES);
add('korn', 3, WHEAT_ITEM);
add('korn', 1, WHEAT_SEEDS);
add('korn', 5, BREAD);
add('fleisch', 6, RAW_HORNRIND, RAW_GRUNZEL, COOKED_HORNRIND, COOKED_GRUNZEL);
add('fleisch', 5, RAW_WOLLBOCK, RAW_PICKHUHN, COOKED_WOLLBOCK, COOKED_PICKHUHN);
add('fleisch', 3, EGG);
add('fisch', 4, RAW_SILBERLING, COOKED_SILBERLING);
add('fisch', 5, RAW_GOLDBARSCH, COOKED_GOLDBARSCH);
add('fisch', 5, COOKED_FISH, ...Object.values(FISH_ITEMS));
add('fisch', 8, FISH_ITEMS.schlammwels, FISH_ITEMS.farnhecht, FISH_ITEMS.tiefenaal);
add('fisch', 16, FISH_ITEMS.bartkoenig);
add('obst', 3, CHESTNUT, ROAST_CHESTNUT);
add('gemuese', 2, TANG, DRIED_TANG, SEAGRASS);
add('obst', 5, HONEY);
ingredients.set(SYRUP, { taste: 'obst', value: 4, effect: Effect.Eile });
spice(ASH_BLOOM, Effect.Feuerschutz);
add('pilz', 3, BROWN_MUSHROOM);
add('seltsam', 0, SPORE_POWDER, THORN, MOSS_CLUMP);
ingredients.set(SPOT_MUSHROOM, { taste: 'pilz', value: 2, effect: Effect.Kraft });
ingredients.set(GLOW_BERRY, { taste: 'obst', value: 2, effect: Effect.Nachtsicht });
ingredients.set(GOLD_APPLE, { taste: 'obst', value: 6 });
spice(SUNCUP, Effect.Eile);
spice(STAR_FLOWER, Effect.Sprung);
spice(REED, Effect.Federleicht);
spice(LAVENDER, Effect.Nachtsicht);
spice(LILY_PAD, Effect.Wasseratmung);
spice(CACTUS, Effect.Feuerschutz);
spice(EMBER_POPPY);
spice(FERN);
spice(DAISY);

export const ingredientOf = (id: number): Ingredient | undefined => ingredients.get(id);
export const INGREDIENT_IDS = (): number[] => [...ingredients.keys()];

/** So lange köchelt es nach der letzten Zutat (Ticks). */
export const COOK_TICKS = 160;

export interface Meal {
  dish: DishKey;
  portions: number;
  hunger: number;
  /** Wirkung und Dauer in Ticks; −1 = keine. */
  effect: number;
  ticks: number;
}

/** Was wird aus diesen Zutaten? (leer = null) */
export function cookMeal(ids: readonly number[]): Meal | null {
  const list = ids.map((id) => ({ id, i: ingredients.get(id) })).filter((x): x is { id: number; i: Ingredient } => !!x.i);
  if (!list.length) return null;
  const n = (t: Taste): number => list.filter((x) => x.i.taste === t).length;
  const distinct = new Set(list.map((x) => x.id)).size;
  const kinds = new Set(list.map((x) => x.i.taste)).size;
  const fish = new Set(list.filter((x) => x.i.taste === 'fisch').map((x) => x.id)).size;
  const dish: DishKey = n('seltsam')
    ? 'bruehe'
    : distinct >= 5 && kinds >= 4
      ? 'festmahl'
      : fish >= 2
        ? 'meeresallerlei'
        : fish
          ? 'fischsuppe'
          : n('fleisch') && n('pilz')
            ? 'jaegertopf'
            : n('fleisch') && (n('gemuese') || n('korn') || n('obst'))
              ? 'bauerntopf'
              : n('fleisch')
                ? 'grillplatte'
                : n('korn') && n('obst')
                  ? 'suesserbrei'
                  : n('korn')
                    ? 'kornbrei'
                    : n('pilz')
                      ? 'pilzpfanne'
                      : n('gemuese')
                        ? 'gemuesesuppe'
                        : n('obst')
                          ? 'beerengruetze'
                          : 'kraeutertee';
  const portions = list.length >= 5 ? 3 : list.length >= 3 ? 2 : 1;
  const value = list.reduce((a, x) => a + x.i.value, 0);
  // Abwechslung lohnt sich: jede weitere Zutatenart macht satter
  const hunger = dish === 'kraeutertee' ? 0 : dish === 'bruehe' ? 2 : Math.max(2, Math.min(16, Math.round((value * (1 + 0.15 * (distinct - 1))) / portions)));
  const spiced = list.filter((x) => x.i.effect !== undefined).map((x) => x.i.effect!);
  const effect = dish === 'bruehe' || !spiced.length ? -1 : spiced.sort((a, b) => spiced.filter((e) => e === b).length - spiced.filter((e) => e === a).length)[0];
  // Tee wirkt länger als eine gewürzte Mahlzeit, mehr Blüten verlängern
  const ticks = effect < 0 ? 0 : Math.min(3600, (dish === 'kraeutertee' ? 1200 : 700) * spiced.filter((e) => e === effect).length);
  return { dish, portions, hunger, effect, ticks };
}

/** Gericht als Zahl am Stapel: Hunger (5 Bit), Wirkung + 1 (4 Bit), Dauer in 5 Sekunden (6 Bit). */
export const packMeal = (m: Pick<Meal, 'hunger' | 'effect' | 'ticks'>): number => (m.hunger & 31) | ((m.effect + 1) << 5) | (Math.min(63, Math.round(m.ticks / 100)) << 9);
export const unpackMeal = (n: number): { hunger: number; effect: number; ticks: number } => ({ hunger: n & 31, effect: ((n >> 5) & 15) - 1, ticks: ((n >> 9) & 63) * 100 });
export const dishItem = (key: DishKey): number => DISHES[key];

const touch = (sim: Sim, x: number, z: number): void => {
  const col = sim.world.getColumn(x >> 4, z >> 4);
  if (col) col.modified = true;
};

/** Rechtsklick auf die Kochstelle. */
export function useKitchen(sim: Sim, p: PlayerState, k: KitchenEntity, x: number, y: number, z: number): void {
  const s = k.container.slots;
  const held = p.heldId();
  const inside = s.filter((i) => i).length;
  const at = [x + 0.5, y + 0.9, z + 0.5] as const;
  const show = (): void => {
    touch(sim, x, z);
    k.changed = true;
    tickKitchen(sim, k, x, y, z);
  };
  if (k.ready) {
    if (held !== BOWL) {
      sim.notice(p, 'Das Essen ist fertig. Schöpfe es mit einer Schale aus dem Topf.');
      return;
    }
    const meal = cookMeal(s.map((i) => i?.id ?? 0));
    if (!meal) return;
    p.consumeHeld();
    const plate: ItemStack = { id: dishItem(meal.dish), count: 1, meal: packMeal(meal) };
    const rest = p.inventory.add(plate);
    if (rest) sim.throwItem(p, rest);
    p.dirty = true;
    sim.codex.find(p, `e:${meal.dish}`);
    sim.goal(p, 'kochen');
    if (meal.dish === 'festmahl') sim.goal(p, 'festmahl');
    sim.sound('bucket', ...at);
    if (++k.served >= meal.portions) {
      s.fill(null);
      k.ready = false;
      k.served = k.cook = 0;
    }
    show();
    return;
  }
  const food = held === null ? undefined : ingredientOf(held);
  if (food) {
    if (inside >= POT_SLOTS) {
      sim.notice(p, 'Mehr passt nicht in den Topf.');
      return;
    }
    s[inside] = { id: held!, count: 1 };
    p.consumeHeld();
    k.cook = 0;
    sim.sound('splash', ...at);
    sim.particles('splash', x + 0.5, y + 1, z + 0.5, 4);
    show();
    return;
  }
  const fuel = held === null ? 0 : fuelTicks(held);
  if (fuel > 0) {
    if (k.burn > 4000) {
      sim.notice(p, 'Das Feuer brennt schon kräftig.');
      return;
    }
    k.burn += fuel;
    const back = getItem(held!)?.craftRemainder;
    p.consumeHeld();
    if (back !== undefined && p.mode !== 'creative') p.inventory.add({ id: back, count: 1 });
    sim.sound('fuse', ...at);
    sim.particles('flame', x + 0.5, y + 0.3, z + 0.5, 6);
    show();
    return;
  }
  if (held === null && inside) {
    // Leere Hand: letzte Zutat wieder herausfischen
    const out = s[inside - 1]!;
    s[inside - 1] = null;
    k.cook = 0;
    const rest = p.inventory.add(out);
    if (rest) sim.throwItem(p, rest);
    p.dirty = true;
    sim.sound('pickup', ...at);
    show();
    return;
  }
  sim.notice(p, inside ? (k.burn > 0 ? 'Es köchelt. Gib noch etwas dazu oder warte einen Moment.' : 'Das Feuer ist aus. Leg Holz oder Kohle nach.') : 'Wirf Zutaten in den Topf: Gemüse, Fleisch, Fisch, Pilze, Korn oder Obst. Blüten würzen.');
}

/** Köcheln: braucht Feuer, das nur brennt, solange etwas im Topf ist. */
export function tickKitchen(sim: Sim, k: KitchenEntity, x: number, y: number, z: number): void {
  const inside = k.container.slots.some((i) => i);
  if (inside && !k.ready && k.burn > 0) {
    k.burn--;
    touch(sim, x, z);
    if (sim.rand(9) === 0) sim.particles('smoke', x + 0.5, y + 1.05, z + 0.5, 1);
    if (k.cook % 30 === 0) sim.sound('simmer', x + 0.5, y + 0.8, z + 0.5);
    if (++k.cook >= COOK_TICKS) {
      k.ready = true;
      k.changed = true;
      sim.sound('order', x + 0.5, y + 1, z + 0.5, undefined, 1.3);
      sim.particles('heart', x + 0.5, y + 1.2, z + 0.5, 1);
      sim.particles('smoke', x + 0.5, y + 1.1, z + 0.5, 6);
    } else if (k.cook % 20 === 0) k.changed = true;
  }
  if (!k.changed) return;
  k.changed = false;
  sim.emit({ t: 'pot', x, y, z, items: k.container.slots.map((i) => i?.id ?? 0).filter(Boolean), cook: k.cook, burn: k.burn, ready: k.ready, served: k.served });
  const want = KITCHEN[(k.burn > 0 ? 1 : 0) + (k.ready ? 4 : inside ? 2 : 0)];
  const cur = sim.world.getBlock(x, y, z);
  if (cur !== want && KITCHEN.includes(cur)) sim.setBlock(x, y, z, want);
}
