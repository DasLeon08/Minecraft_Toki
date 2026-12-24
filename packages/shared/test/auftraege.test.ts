import { describe, expect, it } from 'vitest';
import { GOLD_COIN, getItem, isValidItem, maxStack } from '../src/registry/items';
import { VILLAGE_STONE, STONE } from '../src/registry/blocks';
import { LANDMARK_KINDS } from '../src/gen/landmarks';
import { createGenerator } from '../src/gen/terrain';
import { MobType } from '../src/mobs/registry';
import { PROFESSIONS, tradesFor, type TradeOffer } from '../src/mobs/trades';
import { cleanOrders, orderFor, orderTitle, standingOf, villageName, type Order } from '../src/sim/orders';
import { PlayerState } from '../src/sim/PlayerState';
import { RECIPES } from '../src/sim/recipes';
import { Sim } from '../src/sim/Sim';
import { makeWorld } from './helpers';

function setup(seed = 1) {
  const { world, light } = makeWorld(3, (x, y, z) => (x === 8 && y === 60 && z === 8 ? VILLAGE_STONE[1] : y <= 60 ? STONE : 0));
  const s = new Sim({ world, light, time: 1000, dayLengthTicks: 24000, mode: 'survival', spawnMobs: false, seed });
  const p = s.addPlayer(1, 'survival');
  [p.x, p.y, p.z] = [0.5, 61, 0.5];
  s.tick();
  return { s, p };
}
/** Siedler, dessen heutiger Auftrag die Bedingung erfüllt. */
function settler(s: Sim, want: (o: Order) => boolean, profession = 0) {
  for (let seed = 1; seed < 5000; seed++) if (want(orderFor(profession, seed, 0, false, undefined, 2, 0))) return s.mobs.add(MobType.Siedler, 2.5, 61, 0.5, { profession, seed, home: [2, 61, 0], persistent: true });
  throw new Error('kein passender Siedler');
}
const run = (s: Sim, n: number) => {
  for (let i = 0; i < n; i++) s.tick();
};

describe('Aufträge', () => {
  it('sind je Siedler und Tag fest, wechseln täglich und nennen gültige Dinge', () => {
    const gen = createGenerator(77);
    const kinds = new Set<string>();
    for (let prof = 0; prof < PROFESSIONS.length; prof++)
      for (let seed = 1; seed < 60; seed++)
        for (const day of [0, 1]) {
          const o = orderFor(prof, seed, day, false, gen.landmarks, 100, -50);
          expect(o).toEqual(orderFor(prof, seed, day, false, gen.landmarks, 100, -50));
          kinds.add(o.kind);
          expect(o.coins).toBeGreaterThan(0);
          expect(orderTitle(o)).not.toMatch(/undefined|\?/);
          if (o.kind === 'bringen') expect(isValidItem(o.what)).toBe(true);
          if (o.kind === 'finden') {
            const l = gen.landmarks!.find(LANDMARK_KINDS[o.what], 100, -50, 2, 90)!;
            expect([o.x, o.z]).toEqual([l.x, l.z]);
          }
          // Friedlich: niemand muss kämpfen; alte Welten ohne Wahrzeichen: niemand muss suchen
          expect(orderFor(prof, seed, day, true, undefined, 0, 0).kind).toBe('bringen');
        }
    expect([...kinds].sort()).toEqual(['besiegen', 'bringen', 'finden']);
    let changed = 0;
    for (let seed = 1; seed < 60; seed++) if (orderTitle(orderFor(0, seed, 0, false, undefined, 0, 0)) !== orderTitle(orderFor(0, seed, 1, false, undefined, 0, 0))) changed++;
    expect(changed).toBeGreaterThan(30);
  });

  it('bringen: annehmen, abgeben, einmal am Tag; ohne Ware oder Fenster geschieht nichts', () => {
    const { s, p } = setup();
    const m = settler(s, (o) => o.kind === 'bringen');
    const o = orderFor(0, m.seed, 0, false, undefined, 2, 0);
    s.handle({ t: 'order', act: 'accept' });
    expect(p.orders.length).toBe(0); // kein Fenster offen
    s.handle({ t: 'useMob', mob: m.id });
    s.handle({ t: 'order', act: 'deliver' });
    s.handle({ t: 'order', act: 'accept' });
    s.handle({ t: 'order', act: 'accept' });
    expect(p.orders.length).toBe(1);
    s.handle({ t: 'order', act: 'deliver' });
    expect(p.inventory.count(GOLD_COIN)).toBe(0);
    p.inventory.add({ id: o.what, count: o.count + 3 });
    s.handle({ t: 'order', act: 'deliver' });
    s.handle({ t: 'order', act: 'deliver' });
    expect(p.inventory.count(GOLD_COIN)).toBe(o.coins);
    expect(p.inventory.count(o.what)).toBe(3);
    expect(p.fame.get('8,8')).toBe(1);
    expect(p.goals.has('auftrag')).toBe(true);
    s.handle({ t: 'order', act: 'accept' });
    expect(p.orders.length).toBe(0); // heute erledigt
    s.time += 24000;
    s.handle({ t: 'order', act: 'accept' });
    expect(p.orders.length).toBe(1); // morgen wieder
  });

  it('besiegen zählt nur die richtige Kreatur und nur eigene Treffer', () => {
    const { s, p } = setup();
    const m = settler(s, (o) => o.kind === 'besiegen' && o.what === MobType.Moderling);
    s.handle({ t: 'useMob', mob: m.id });
    s.handle({ t: 'order', act: 'accept' });
    const kill = (type: MobType, mine: boolean) => {
      const k = s.mobs.add(type, 3.5, 61, 3.5);
      s.mobs.hurt(k, 999, mine ? p : null);
    };
    kill(MobType.Dornling, true);
    kill(MobType.Moderling, false);
    expect(p.orders[0].progress).toBe(0);
    for (let i = 0; i < 9; i++) kill(MobType.Moderling, true);
    expect(p.orders[0].progress).toBe(p.orders[0].count);
    p.health = 20;
    s.handle({ t: 'useMob', mob: m.id });
    s.handle({ t: 'order', act: 'deliver' });
    expect(p.orders.length).toBe(0);
    expect(p.fame.get('8,8')).toBe(2);
  });

  it('finden: erst am Ort erfüllt; der Ort kommt auf die Karte', () => {
    const { s, p } = setup();
    const marks: string[] = [];
    s.onEvent((e) => e.t === 'mark' && marks.push(e.name));
    p.orders = cleanOrders([{ kind: 'finden', what: 1, count: 1, x: 500, z: 0, coins: 5, xp: 5, fame: 2, settler: 9, who: 'Alma', village: '8,8', progress: 0 }]);
    run(s, 41);
    expect(p.orders[0].progress).toBe(0);
    p.x = 490;
    run(s, 41);
    expect(p.orders[0].progress).toBe(1);
    // Beim Annehmen meldet die Simulation den Ort (Welt mit Wahrzeichen)
    const { world, light } = makeWorld(1, (_x, y) => (y <= 60 ? STONE : 0));
    const t = new Sim({ world, light, time: 1000, dayLengthTicks: 24000, mode: 'survival', spawnMobs: false, seed: 77, generator: createGenerator(77) });
    t.addPlayer(1, 'survival').y = 61;
    t.onEvent((e) => e.t === 'mark' && marks.push(e.name));
    let seed = 1;
    while (orderFor(6, seed, 0, false, t.generator!.landmarks, 2, 0).kind !== 'finden') seed++;
    const m = t.mobs.add(MobType.Siedler, 2.5, 61, 0.5, { profession: 6, seed, home: [2, 61, 0] });
    t.handle({ t: 'useMob', mob: m.id });
    t.handle({ t: 'order', act: 'accept' });
    expect(marks).toEqual([orderTitle(t.getPlayer(1)!.orders[0])]);
  });

  it('höchstens drei zugleich, aufgeben geht; Ansehen steigt in Stufen', () => {
    const { s, p } = setup();
    for (let i = 0; i < 5; i++) {
      const m = s.mobs.add(MobType.Siedler, 2.5, 61, 0.5, { profession: i, seed: 100 + i, home: [2, 61, 0] });
      s.handle({ t: 'useMob', mob: m.id });
      s.handle({ t: 'order', act: 'accept' });
    }
    expect(p.orders.length).toBe(3);
    for (const bad of [-1, 3, 1.5, NaN]) s.handle({ t: 'order', act: 'drop', index: bad });
    expect(p.orders.length).toBe(3);
    s.handle({ t: 'order', act: 'drop', index: 1 });
    expect(p.orders.map((o) => o.settler)).toEqual([100, 102]);
    expect([0, 3, 4, 11, 12, 25, 26, 999].map(standingOf)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
  });

  it('überstehen Speichern und Laden; Unsinn wird verworfen', () => {
    const { s, p } = setup();
    const m = settler(s, (o) => o.kind === 'besiegen');
    s.handle({ t: 'useMob', mob: m.id });
    s.handle({ t: 'order', act: 'accept' });
    p.orders[0].progress = 1;
    p.fame.set('8,8', 13);
    p.ordersDone.set(5, 0);
    const q = new PlayerState(2, 'survival');
    q.restore(JSON.parse(JSON.stringify(p.persist())));
    expect(q.orders).toEqual(p.orders);
    expect(q.fame.get('8,8')).toBe(13);
    expect(q.ordersDone.get(5)).toBe(0);
    const junk = [null, 5, {}, { kind: 'x' }, { kind: 'bringen', what: 99999 }, { kind: 'finden', what: 0 }, { kind: 'besiegen', what: -1 }, { kind: 'bringen', what: 257, count: 1e9, coins: 1e9, xp: -4, progress: 77 }];
    const c = cleanOrders(junk);
    expect(c.length).toBe(1);
    expect([c[0].count, c[0].coins, c[0].xp, c[0].progress]).toEqual([64, 32, 0, 64]);
    expect(cleanOrders('x')).toEqual([]);
  });

  it('Dorfnamen sind fest und unterscheiden sich', () => {
    expect(villageName(3, 100, 200)).toBe(villageName(3, 100, 200));
    const names = new Set(Array.from({ length: 40 }, (_, i) => villageName(3, i * 311, i * 97)));
    expect(names.size).toBeGreaterThan(25);
  });
});

describe('Handel mit Ansehen', () => {
  it('wird mit jeder Stufe besser, Angebote behalten ihre Reihenfolge', () => {
    for (let prof = 0; prof < PROFESSIONS.length; prof++)
      for (let seed = 1; seed < 40; seed++) {
        const l = [0, 1, 2, 3].map((k) => tradesFor(prof, seed, k));
        // Fischer kaufen zusätzlich eine seltene Art und den Bartkönig
        const extra = PROFESSIONS[prof] === 'Fischer' ? 2 : 0;
        expect(l.map((x) => x.length)).toEqual([5, 5, 6, 7].map((n) => n + extra));
        for (let k = 1; k < 4; k++)
          l[k - 1].forEach((o, i) => {
            expect(l[k][i].result).toEqual(o.result);
            expect(l[k][i].cost.count).toBeLessThanOrEqual(o.cost.count);
          });
        for (const o of l[3]) expect(isValidItem(o.result.id) && o.cost.count >= 1 && o.result.count <= maxStack(o.result.id)).toBe(true);
      }
  });

  it('niemand kann Münzen drucken: kaufen und verkaufen lohnt sich nie, auch nicht nach dem Herstellen', () => {
    const all: TradeOffer[] = [];
    for (let prof = 0; prof < PROFESSIONS.length; prof++) for (let seed = 1; seed < 400; seed++) all.push(...tradesFor(prof, seed, 3));
    const buy = new Map<number, number>();
    const sell = new Map<number, number>();
    for (const o of all) {
      if (o.cost.id === GOLD_COIN) buy.set(o.result.id, Math.min(buy.get(o.result.id) ?? Infinity, o.cost.count / o.result.count));
      else sell.set(o.cost.id, Math.max(sell.get(o.cost.id) ?? 0, o.result.count / o.cost.count));
    }
    for (const [id, price] of sell) if (buy.has(id)) expect(price, getItem(id)!.name).toBeLessThanOrEqual(buy.get(id)!);
    // Ein Herstellungsschritt mit lauter gekauften Zutaten
    for (const r of RECIPES) {
      const price = sell.get(r.result.id);
      if (!price) continue;
      const parts = r.type === 'shaped' ? [...r.pattern.join('')].filter((c) => c !== ' ').map((c) => r.keys[c]) : r.ingredients;
      const cost = parts.reduce((sum, alt) => sum + Math.min(...alt.map((id) => buy.get(id) ?? Infinity)), 0);
      expect(cost).toBeGreaterThan(0);
      expect(price * r.result.count, getItem(r.result.id)!.name).toBeLessThanOrEqual(cost);
    }
  });
});
