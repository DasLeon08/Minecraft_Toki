import { describe, expect, it } from 'vitest';
import { feedBrummel, hiveAt, honeyOf, HIVE_ROOM, isBlossom, residents, thinkBrummel } from '../src/mobs/brummel';
import { BLOSSOMS, MobType, reactsTo } from '../src/mobs/registry';
import { AIR, DAISY, defs, DIRT, FARMLAND, GRASS, LAVENDER, SUNCUP, WATER, WHEAT } from '../src/registry/blocks';
import { CANDLE, HIVE, HIVE_FULL } from '../src/registry/blocksNacht';
import { BOTTLE, CANDLES, FIRE_STEEL, HONEY, SHEARS, WAX } from '../src/registry/items';
import { decodeColumnFull, encodeColumn } from '../src/storage/columnCodec';
import { unpackMeal } from '../src/sim/cooking';
import { Effect } from '../src/sim/effects';
import type { ServerEvent } from '../src/sim/protocol';
import { randomTick } from '../src/sim/randomTicks';
import { Sim } from '../src/sim/Sim';
import { makeWorld } from './helpers';

function setup(time = 6000) {
  const { world, light } = makeWorld(2, (_x, y) => (y < 60 ? DIRT : y === 60 ? GRASS : AIR));
  const s = new Sim({ world, light, time, dayLengthTicks: 24000, seed: 9 });
  s.mobs.spawning = false;
  const p = s.addPlayer(1, 'survival');
  [p.x, p.y, p.z, p.onGround] = [2.5, 61, 2.5, true];
  const events: ServerEvent[] = [];
  s.onEvent((e) => events.push(e));
  const run = (n: number, keep = time): void => {
    for (let i = 0; i < n; i++) {
      s.time = keep;
      s.tick();
    }
  };
  const bees = () => [...s.mobs.list.values()].filter((m) => m.def.type === MobType.Brummel);
  const hold = (id: number, count = 1): void => void (p.inventory.main.slots[0] = id ? { id, count } : null);
  const fill = (): number => defs[world.getBlock(8, 61, 8)].state % (HIVE_FULL + 1);
  return { s, p, world, events, run, bees, hold, fill };
}

describe('Brummeln', () => {
  it('mit einer Blüte gefüttert zieht sie ein, höchstens drei je Korb', () => {
    const { s, p, bees, hold } = setup();
    hold(DAISY, 9);
    const first = s.mobs.add(MobType.Brummel, 4.5, 62, 4.5);
    feedBrummel(s, p, first);
    expect(first.home).toBeNull();
    s.setBlock(8, 61, 8, HIVE[0]);
    for (let i = 0; i < 4; i++) feedBrummel(s, p, i ? s.mobs.add(MobType.Brummel, 5 + i, 62, 5.5) : first);
    expect(bees().filter((m) => m.home)).toHaveLength(HIVE_ROOM);
    expect(residents(s, 8, 61, 8)).toBe(HIVE_ROOM);
    expect(p.goals.has('brummel')).toBe(true);
    expect(p.inventory.count(DAISY)).toBe(4);
    for (const id of BLOSSOMS) expect(reactsTo(MobType.Brummel, id) && isBlossom(id)).toBe(true);
  });

  it('sammelt, bestäubt das Feld, füllt den Korb und schläft nachts darin', () => {
    const { s, world, run, bees, fill } = setup();
    s.setBlock(8, 61, 8, HIVE[0]);
    for (const [x, z] of [[6, 5], [10, 5], [5, 9], [11, 10]]) s.setBlock(x, 61, z, LAVENDER);
    for (let x = 6; x <= 10; x++) {
      s.setBlock(x, 60, 12, FARMLAND[1]);
      s.setBlock(x, 61, 12, WHEAT[0]);
    }
    s.setBlock(4, 60, 12, WATER);
    const grown = (): number => [6, 7, 8, 9, 10].reduce((n, x) => n + Math.max(0, WHEAT.indexOf(world.getBlock(x, 61, 12))), 0);
    for (let i = 0; i < 2; i++) {
      const m = s.mobs.add(MobType.Brummel, 8.5, 62.5, 8.5, { home: [8, 61, 8] });
      m.persistent = true;
    }
    let dusty = false;
    for (let i = 0; i < 160 && fill() < 2; i++) {
      run(100);
      dusty ||= bees().some((m) => m.sheared);
    }
    expect(dusty).toBe(true);
    expect(fill()).toBeGreaterThanOrEqual(2);
    expect(grown()).toBeGreaterThan(2);
    expect(hiveAt(s, 8, 61, 8)!.nectar.every((n) => n === Effect.Nachtsicht)).toBe(true);
    // Abends kehren alle heim
    for (let i = 0; i < 20 && bees().length; i++) run(100, 18000);
    expect(bees()).toHaveLength(0);
    expect(residents(s, 8, 61, 8)).toBe(2);
    const saved = decodeColumnFull(encodeColumn(world.getColumn(0, 0)!)).blockEntities.find((e) => e.type === 'wabenkorb')!;
    expect(saved).toMatchObject({ inside: 2 });
    // Am Morgen schwärmen sie wieder aus
    for (let i = 0; i < 20 && !bees().length; i++) run(100, 24000 * 2 + 3000);
    expect(bees().length).toBeGreaterThan(0);
  }, 30000);

  it('der Honig wirkt wie die häufigste Blüte, sortenrein doppelt so lange', () => {
    const of = (n: number[]) => unpackMeal(honeyOf(n).meal!);
    expect(of([Effect.Eile, Effect.Eile, Effect.Eile, Effect.Eile])).toEqual({ hunger: 6, effect: Effect.Eile, ticks: 2400 });
    expect(of([Effect.Eile, Effect.Nachtsicht, Effect.Eile, -1])).toEqual({ hunger: 6, effect: Effect.Eile, ticks: 1200 });
    expect(of([-1, -1, -1, -1])).toEqual({ hunger: 6, effect: -1, ticks: 0 });
    expect(of([])).toEqual({ hunger: 6, effect: -1, ticks: 0 });
  });

  it('schleichend geerntet bleibt das Volk, sonst zieht eine beleidigt aus und niemand wird gestochen', () => {
    for (const careful of [true, false]) {
      const { s, p, hold, bees, fill } = setup();
      s.setBlock(8, 61, 8, HIVE[HIVE_FULL]);
      const hive = hiveAt(s, 8, 61, 8)!;
      [hive.inside, hive.nectar] = [2, [0, 0, 0, 0]];
      [p.x, p.z, p.sneaking] = [6.5, 8.5, careful];
      hold(BOTTLE);
      s.handle({ t: 'useBlock', x: 8, y: 61, z: 8 }, 1);
      const jar = p.inventory.main.slots.find((i) => i?.id === HONEY)!;
      expect(unpackMeal(jar.meal!)).toMatchObject({ effect: Effect.Eile });
      expect(fill()).toBe(0);
      expect(residents(s, 8, 61, 8)).toBe(careful ? 2 : 1);
      expect(bees()).toHaveLength(careful ? 0 : 1);
      expect(p.goals.has('honig')).toBe(careful);
      for (let i = 0; i < 100; i++) s.tick();
      expect(p.health).toBe(20);
    }
  });

  it('die Schere gibt Wachs, ein halb voller Korb noch nichts', () => {
    const { s, p, hold, fill } = setup();
    [p.x, p.z, p.sneaking] = [6.5, 8.5, true];
    s.setBlock(8, 61, 8, HIVE[2]);
    hold(SHEARS);
    s.handle({ t: 'useBlock', x: 8, y: 61, z: 8 }, 1);
    expect(fill()).toBe(2);
    s.setBlock(8, 61, 8, HIVE[HIVE_FULL]);
    s.handle({ t: 'useBlock', x: 8, y: 61, z: 8 }, 1);
    const wax = [...s.itemManager.list.values()].filter((e) => e.item.id === WAX).reduce((n, e) => n + e.item.count, 0);
    expect(wax).toBeGreaterThanOrEqual(2);
    expect(fill()).toBe(0);
  });

  it('unterwegs gespeichert, findet sie nach dem Laden mit ihrem Blütenstaub heim', () => {
    const { s, bees } = setup();
    s.setBlock(8, 61, 8, HIVE[0]);
    const m = s.mobs.add(MobType.Brummel, 5.5, 63, 5.5, { home: [8, 61, 8] });
    [m.persistent, m.sheared, m.nectar] = [true, true, Effect.Sprung];
    s.mobs.add(MobType.Brummel, 3.5, 63, 3.5);
    const saved = JSON.parse(JSON.stringify(s.mobs.serialize()));
    expect(saved).toHaveLength(1);
    s.mobs.list.clear();
    s.mobs.load(saved);
    expect(bees()[0]).toMatchObject({ home: [8, 61, 8], sheared: true, nectar: Effect.Sprung, persistent: true });
    expect(residents(s, 8, 61, 8)).toBe(1);
    s.mobs.list.clear();
    s.mobs.load([{ ...saved[0], nectar: 99 }]);
    expect(bees()[0].nectar).toBe(-1);
  });

  it('abgebaut fliegen alle davon und bleiben frei', () => {
    const { s, bees, run } = setup();
    s.setBlock(8, 61, 8, HIVE[0]);
    hiveAt(s, 8, 61, 8)!.inside = 3;
    const out = s.mobs.add(MobType.Brummel, 9.5, 63, 9.5, { home: [8, 61, 8] });
    out.persistent = true;
    s.setBlock(8, 61, 8, AIR);
    run(5);
    expect(bees()).toHaveLength(4);
    expect(bees().every((m) => !m.home && !m.persistent)).toBe(true);
    thinkBrummel(s, out);
  });
});

describe('Kerzen', () => {
  it('bis zu drei stehen zusammen, brennen heller, lassen sich löschen und geben alle zurück', () => {
    const { s, p, world, hold, run } = setup();
    s.setBlock(3, 60, 4, DIRT);
    s.setBlock(3, 61, 4, CANDLE[3 * 6]);
    const use = (): void => s.handle({ t: 'useBlock', x: 3, y: 61, z: 4 }, 1);
    hold(CANDLES[3], 5);
    for (let i = 0; i < 3; i++) use();
    expect(world.getBlock(3, 61, 4)).toBe(CANDLE[3 * 6 + 2]);
    expect(p.inventory.count(CANDLES[3])).toBe(3);
    hold(CANDLES[4]);
    use();
    expect(world.getBlock(3, 61, 4)).toBe(CANDLE[3 * 6 + 2]);
    hold(FIRE_STEEL);
    use();
    expect(world.getBlock(3, 61, 4)).toBe(CANDLE[3 * 6 + 5]);
    expect(defs[CANDLE[3 * 6 + 5]].lightEmission).toBeGreaterThan(defs[CANDLE[3 * 6 + 3]].lightEmission);
    // Regen löscht sie nur im Freien
    s.weather = 1;
    randomTick(s, 3, 61, 4, CANDLE[3 * 6 + 5]);
    expect(world.getBlock(3, 61, 4)).toBe(CANDLE[3 * 6 + 2]);
    s.weather = 0;
    hold(0);
    s.setBlock(3, 60, 4, AIR);
    run(1);
    expect([...s.itemManager.list.values()].filter((e) => e.item.id === CANDLES[3]).reduce((n, e) => n + e.item.count, 0)).toBe(3);
    expect(p.inventory.count(SUNCUP)).toBe(0);
  });
});
