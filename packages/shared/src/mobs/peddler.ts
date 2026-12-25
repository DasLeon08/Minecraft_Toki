/** Verhalten von Wanderkrämer und Marktkröte sowie die wechselnde Ware. */
import { BIRCH_LOG, CAVE_MOSS, CRYSTALS, LANTERN, SAPLINGS, WOOL } from '../registry/blocks';
import { PULLEY, ROPE } from '../registry/blocksNacht';
import { COPPER_INGOT, DISHES, ELIXIRS, FEATHER, FISH_ITEMS, GLOW_BERRY, GOLD_COIN, LEATHER, MOSS_CLUMP, NOTE_ROLL, RUNE_CRYSTAL, SADDLE, SKETCH, SPYGLASS, STAR_SHARD, SURPRISE_BAG } from '../registry/items';
import type { Sim } from '../sim/Sim';
import { TUNES } from '../sim/tunes';
import { Rng } from '../util/hash';
import { dist, flee, goTo, nearestPlayer, wander } from './ai';
import type { Mob } from './Mob';
import { MobType } from './registry';
import type { TradeOffer } from './trades';

const t = (cost: number, n: number, result: number, m: number, stock: number): TradeOffer => ({ cost: { id: cost, count: n }, result: { id: result, count: m }, stock });
const buy = (id: number, count: number, coins: number, stock = 3): TradeOffer => t(GOLD_COIN, coins, id, count, stock);
const sell = (id: number, count: number, coins: number, stock = 4): TradeOffer => t(id, count, GOLD_COIN, coins, stock);

const GOODS: TradeOffer[] = [
  buy(SADDLE, 1, 16, 1),
  buy(SPYGLASS, 1, 11, 1),
  buy(STAR_SHARD, 2, 11, 2),
  buy(ROPE[0], 16, 6),
  buy(PULLEY[0], 2, 8),
  buy(GLOW_BERRY, 6, 4),
  buy(CAVE_MOSS, 12, 4),
  buy(CRYSTALS[0], 4, 6),
  buy(CRYSTALS[1], 4, 6),
  buy(CRYSTALS[2], 4, 6),
  buy(LANTERN, 4, 4),
  buy(SKETCH, 1, 8, 2),
  buy(ELIXIRS.sprung.lang!, 1, 9, 2),
  buy(ELIXIRS.feuerschutz.lang!, 1, 9, 2),
  buy(ELIXIRS.wasseratmung.lang!, 1, 9, 2),
  ...[3, 4, 1].map((i) => buy(SAPLINGS[i], 4, 3)),
  ...[3, 4, 5, 6, 7].map((i) => buy(WOOL[i], 10, 4)),
];
/** Tausch Ware gegen Ware, ohne Münzen. */
const SWAPS: TradeOffer[] = [
  t(COPPER_INGOT, 16, SPYGLASS, 1, 1),
  t(LEATHER, 20, SADDLE, 1, 1),
  t(RUNE_CRYSTAL, 12, STAR_SHARD, 3, 2),
  t(FEATHER, 16, ROPE[0], 12, 2),
  t(MOSS_CLUMP, 14, CAVE_MOSS, 14, 2),
  t(BIRCH_LOG, 24, LANTERN, 4, 2),
];
/** Er ist unterwegs und hungrig: gute Gerichte und seltene Fische kauft sonst niemand so teuer. */
const WANTS: TradeOffer[] = [
  sell(DISHES.festmahl, 1, 6, 3),
  sell(DISHES.jaegertopf, 1, 3),
  sell(DISHES.meeresallerlei, 1, 3),
  sell(DISHES.suesserbrei, 2, 3),
  sell(DISHES.bauerntopf, 2, 3),
  sell(FISH_ITEMS.farnhecht, 1, 5),
  sell(FISH_ITEMS.mondkarpfen, 1, 5),
  sell(FISH_ITEMS.sturmmakrele, 1, 5),
  sell(FISH_ITEMS.blindling, 2, 4),
  sell(FISH_ITEMS.schlammwels, 1, 4),
];

/** Ware eines Tages: immer die Wundertüte, dazu zwei Raritäten, ein Tausch und zwei Ankäufe. Stammkunden sehen mehr und zahlen weniger. */
export function peddlerTrades(seed: number, day: number, standing = 0): TradeOffer[] {
  const rng = new Rng((seed ^ Math.imul(day + 7, 2654435761)) >>> 0);
  const pick = (list: TradeOffer[], n: number): TradeOffer[] => {
    const rest = [...list];
    return Array.from({ length: Math.min(n, list.length) }, () => rest.splice(rng.int(0, rest.length - 1), 1)[0]);
  };
  const goods = pick(GOODS, 4);
  // Jeden Tag eine andere Notenrolle
  const roll: TradeOffer = { cost: { id: GOLD_COIN, count: 6 }, result: { id: NOTE_ROLL, count: 1, tune: TUNES[(day + (seed >>> 8)) % TUNES.length].tune }, stock: 1 };
  // Zusätzliches kommt hinten dazu, damit die Zähler des Tages stimmen
  const out = [buy(SURPRISE_BAG, 1, 5, 4), ...goods.slice(0, 2), ...pick(SWAPS, 1), ...pick(WANTS, 2), roll, ...goods.slice(2, 2 + Math.min(2, standing))];
  if (standing < 2) return out;
  return out.map((o) => (o.cost.id === GOLD_COIN && o.cost.count > 5 ? { ...o, cost: { id: GOLD_COIN, count: Math.ceil(o.cost.count * 0.85) } } : o));
}

const NAMES = ['Balduin', 'Hedda', 'Ottokar', 'Yorick', 'Wiebke', 'Fenja'];
export const peddlerName = (seed: number): string => `${NAMES[(seed >>> 4) % NAMES.length]}s Laden`;

export function thinkPeddler(sim: Sim, m: Mob): void {
  const s = m.def.speed;
  if (m.busyWith) {
    const p = sim.players.get(m.busyWith);
    if (p?.window?.mob === m.id) {
      m.path = null;
      m.lookAt(p.x, p.y + 1.6, p.z);
      m.turnTo(Math.atan2(-(p.x - m.x), -(p.z - m.z)), 0.15);
      return;
    }
    m.busyWith = 0;
  }
  const near = nearestPlayer(sim, m, 60, (p) => !p.dead);
  if (m.mode === 1) {
    // Abends zieht er davon
    flee(sim, m, near?.x ?? m.x + 1, near?.z ?? m.z, s * 1.15);
    return;
  }
  if (m.home && Math.hypot(m.home[0] - m.x, m.home[2] - m.z) > 6) {
    goTo(sim, m, m.home[0] + 0.5, m.home[1], m.home[2] + 0.5, s, 2, 700);
    return;
  }
  if (near && dist(m, near) < 7 && !m.path) {
    m.lookAt(near.x, near.y + 1.6, near.z);
    m.turnTo(Math.atan2(-(near.x - m.x), -(near.z - m.z)), 0.1);
    return;
  }
  wander(sim, m, s * 0.6, m.home ? { x: m.home[0], y: m.home[1], z: m.home[2], r: 4 } : undefined);
}

export function thinkToad(sim: Sim, m: Mob): void {
  // Das Glöckchen verrät, wo der Laden steht
  if (sim.tickCount % 110 === m.id % 110) sim.sound('chime', m.x, m.y + 1.8, m.z);
  let boss: Mob | null = null;
  for (const o of sim.mobs.list.values()) if (o.def.type === MobType.Kraemer && o.dying === 0) boss = o;
  if (!boss) {
    if (++m.special > 200) sim.mobs.list.delete(m.id);
    return;
  }
  m.special = 0;
  const d = dist(m, boss);
  if (d > 5) goTo(sim, m, boss.x, boss.y, boss.z, m.def.speed * (d > 12 ? 1.5 : 1), 3.5, 700);
  else {
    m.path = null;
    if (sim.rand(140) === 0) m.headYaw = (sim.random() - 0.5) * 1.1;
  }
}
