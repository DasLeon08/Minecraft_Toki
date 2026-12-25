import { describe, expect, it } from 'vitest';
import { AIR, GRASS, STONE } from '../src/registry/blocks';
import { rollFinds } from '../src/registry/finds';
import { DISHES, getItem, GOLD_COIN, isValidItem, maxStack, SURPRISE_BAG } from '../src/registry/items';
import { peddlerTrades } from '../src/mobs/peddler';
import { MobType } from '../src/mobs/registry';
import { PROFESSIONS, tradesFor } from '../src/mobs/trades';
import { caravanDay, PEDDLER_KEY } from '../src/sim/caravan';
import type { ServerEvent, WindowSnapshot } from '../src/sim/protocol';
import { Sim } from '../src/sim/Sim';
import { Rng } from '../src/util/hash';
import { makeWorld } from './helpers';

const DAY = 24000;

function setup(time = DAY + 0.06 * DAY) {
  const { world, light } = makeWorld(3, (_x, y) => (y < 59 ? STONE : y === 59 ? GRASS : AIR));
  const s = new Sim({ world, light, time, dayLengthTicks: DAY, seed: 9 });
  s.mobs.spawning = false;
  s.sky.enabled = false;
  const p = s.addPlayer(1, 'survival');
  [p.x, p.y, p.z] = [8.5, 60, 8.5];
  const events: ServerEvent[] = [];
  s.onEvent((e) => events.push(e));
  const run = (n: number): void => {
    for (let i = 0; i < n; i++) s.tick();
  };
  const window = (): WindowSnapshot | null => (events.filter((e) => e.t === 'window').at(-1) as { window: WindowSnapshot | null } | undefined)?.window ?? null;
  const said = (t: string): boolean => events.some((e) => e.t === 'notice' && e.text.includes(t));
  const toad = () => [...s.mobs.list.values()].find((m) => m.def.type === MobType.Marktkroete);
  return { s, p, events, run, window, said, toad };
}

describe('Wanderkrämer', () => {
  it('kommt am zweiten Tag, danach etwa jeden dritten', () => {
    let n = 0;
    for (let d = 2; d < 900; d++) if (caravanDay(5, d)) n++;
    expect(caravanDay(5, 0)).toBe(false);
    expect(caravanDay(5, 1)).toBe(true);
    expect(n).toBeGreaterThan(230);
    expect(n).toBeLessThan(370);
  });

  it('taucht am Morgen auf, zieht zum Lager, die Kröte kommt mit; am Abend sind beide weg', () => {
    const { s, p, run, said, toad, events } = setup();
    run(60);
    const m = s.caravan.peddler()!;
    expect(m).not.toBeNull();
    expect(said('Glöckchen')).toBe(true);
    expect(Math.hypot(m.x - p.x, m.z - p.z)).toBeGreaterThan(15);
    run(900);
    expect(Math.hypot(m.x - p.x, m.z - p.z)).toBeLessThan(18);
    expect(Math.hypot(toad()!.x - m.x, toad()!.z - m.z)).toBeLessThan(9);
    expect(events.some((e) => e.t === 'sound' && e.name === 'chime')).toBe(true);
    s.time = DAY + 0.48 * DAY;
    run(60);
    expect(said('zieht weiter')).toBe(true);
    [p.x, p.z] = [-45, -45];
    run(1300);
    expect(s.caravan.peddler()).toBeNull();
    expect(toad()).toBeUndefined();
    // Am selben Tag kommt kein zweiter
    s.time = DAY + 0.1 * DAY;
    run(200);
    expect(s.caravan.peddler()).toBeNull();
  });

  it('handeln: Fenster mit Ware, Kauf der Wundertüte, Stammkundschaft, auch über die Kröte', () => {
    const { s, p, run, window, toad } = setup();
    run(1000);
    const m = s.caravan.peddler()!;
    [p.x, p.z] = [toad()!.x + 1.5, toad()!.z];
    s.handle({ t: 'useMob', mob: toad()!.id }, 1);
    const w = window()!;
    expect(w.kind).toBe('trade');
    expect(w.title).toMatch(/s Laden$/);
    expect(w.village?.name).toBe('Stammkundschaft');
    expect(w.order).toBeUndefined();
    const i = w.trades!.findIndex((t) => t.result.id === SURPRISE_BAG);
    p.inventory.main.slots[0] = { id: GOLD_COIN, count: 40 };
    s.handle({ t: 'trade', index: i }, 1);
    expect(p.inventory.count(SURPRISE_BAG)).toBe(1);
    expect(p.fame.get(PEDDLER_KEY)).toBe(1);
    expect(p.goals.has('kraemer')).toBe(true);
    expect(m.busyWith).toBe(1);
    // Tüte öffnen
    s.handle({ t: 'closeWindow' }, 1);
    p.inventory.main.slots[0] = { id: SURPRISE_BAG, count: 1 };
    for (let k = 1; k < 36; k++) p.inventory.main.slots[k] = null;
    run(10);
    s.handle({ t: 'throwItem' }, 1);
    expect(p.inventory.count(SURPRISE_BAG)).toBe(0);
    expect(p.inventory.main.slots.some((x) => x)).toBe(true);
  });

  it('gekochte Gerichte nimmt er unabhängig von ihren Werten', () => {
    for (let seed = 1; seed < 400; seed++) {
      const o = peddlerTrades(seed, 1).find((t) => t.cost.id === DISHES.festmahl);
      if (!o) continue;
      const { s, p, run, window } = setup();
      run(40);
      const m = s.caravan.peddler()!;
      m.seed = seed;
      [p.x, p.z] = [m.x + 1, m.z];
      s.handle({ t: 'useMob', mob: m.id }, 1);
      p.inventory.main.slots[3] = { id: DISHES.festmahl, count: 1, meal: 77 };
      s.handle({ t: 'trade', index: window()!.trades!.findIndex((t) => t.cost.id === DISHES.festmahl) }, 1);
      expect(p.inventory.count(GOLD_COIN)).toBe(6);
      return;
    }
    throw new Error('kein Festmahl im Angebot');
  });

  it('ein Schlag genügt, und beide sind weg; das merkt er sich', () => {
    const { s, p, run, said, toad } = setup();
    run(40);
    p.fame.set(PEDDLER_KEY, 5);
    const m = s.caravan.peddler()!;
    [p.x, p.z] = [m.x + 1, m.z];
    s.handle({ t: 'attack', mob: m.id }, 1);
    expect(s.caravan.peddler()).toBeNull();
    expect(toad()).toBeUndefined();
    expect(said('So nicht')).toBe(true);
    expect(p.fame.get(PEDDLER_KEY)).toBe(2);
  });

  it('Angebote sind gültig, wechseln täglich; Stammkunden sehen mehr und zahlen nie mehr', () => {
    const seen = new Set<number>();
    for (let seed = 1; seed < 300; seed++) {
      const l = [0, 1, 2, 3].map((k) => peddlerTrades(seed, 4, k));
      expect(l.map((x) => x.length)).toEqual([7, 8, 9, 9]);
      for (let k = 1; k < 4; k++)
        l[k - 1].forEach((o, i) => {
          expect(l[k][i].result).toEqual(o.result);
          expect(l[k][i].cost.count).toBeLessThanOrEqual(o.cost.count);
        });
      for (const o of l[3]) {
        expect(isValidItem(o.cost.id) && isValidItem(o.result.id) && o.result.count <= maxStack(o.result.id), getItem(o.result.id)?.key).toBe(true);
        seen.add(o.result.id);
      }
    }
    expect(seen.size).toBeGreaterThan(24);
    expect(peddlerTrades(5, 4)).not.toEqual(peddlerTrades(5, 7));
  });

  it('auch mit ihm kann niemand Münzen drucken', () => {
    const all = Array.from({ length: 600 }, (_, i) => peddlerTrades(i * 7 + 1, i % 40, 3)).flat();
    for (let prof = 0; prof < PROFESSIONS.length; prof++) for (let seed = 1; seed < 300; seed++) all.push(...tradesFor(prof, seed, 3));
    const buy = new Map<number, number>();
    const sell = new Map<number, number>();
    for (const o of all) {
      if (o.cost.id === GOLD_COIN) buy.set(o.result.id, Math.min(buy.get(o.result.id) ?? Infinity, o.cost.count / o.result.count));
      else if (o.result.id === GOLD_COIN) sell.set(o.cost.id, Math.max(sell.get(o.cost.id) ?? 0, o.result.count / o.cost.count));
    }
    for (const [id, price] of sell) if (buy.has(id)) expect(price, getItem(id)?.name).toBeLessThanOrEqual(buy.get(id)!);
    // Tausch: Was man eintauscht, ist mindestens so viel wert wie das, was man dafür bekommt und verkaufen kann
    for (const o of all) if (o.cost.id !== GOLD_COIN && o.result.id !== GOLD_COIN && buy.has(o.cost.id) && sell.has(o.result.id)) expect(o.result.count * sell.get(o.result.id)!).toBeLessThanOrEqual(o.cost.count * buy.get(o.cost.id)!);
    // Eine Wundertüte bringt im Schnitt weniger ein, als sie kostet
    const rng = new Rng(3);
    let worth = 0;
    for (let i = 0; i < 4000; i++) for (const x of rollFinds(2, () => rng.next())) worth += x.id === GOLD_COIN ? x.count : x.count * (sell.get(x.id) ?? 0);
    expect(worth / 4000).toBeLessThan(5 * 0.85);
  });
});
