import { describe, expect, it } from 'vitest';
import { AIR, BROWN_MUSHROOM, GRASS, LAVENDER, PUMPKIN, STONE, SUNCUP } from '../src/registry/blocks';
import { KITCHEN } from '../src/registry/blocksNacht';
import { APPLE, BERRIES, BOWL, CARROT, COAL, DISHES, getItem, RAW_GOLDBARSCH, RAW_GRUNZEL, RAW_HORNRIND, RAW_SILBERLING, THORN, WHEAT_ITEM, type DishKey } from '../src/registry/items';
import { CODEX } from '../src/sim/codexEntries';
import { cookMeal, COOK_TICKS, INGREDIENT_IDS, packMeal, unpackMeal } from '../src/sim/cooking';
import { Effect } from '../src/sim/effects';
import { cleanStack, sameItem } from '../src/sim/inventory';
import type { ServerEvent } from '../src/sim/protocol';
import { Sim } from '../src/sim/Sim';
import { decodeColumnFull, encodeColumn } from '../src/storage/columnCodec';
import { makeWorld } from './helpers';

function setup() {
  const { world, light } = makeWorld(2, (_x, y) => (y < 59 ? STONE : y === 59 ? GRASS : AIR));
  const s = new Sim({ world, light, time: 6000, dayLengthTicks: 24000 });
  s.mobs.spawning = false;
  const p = s.addPlayer(1, 'survival');
  [p.x, p.y, p.z] = [0.5, 60, 2.5];
  s.setBlock(0, 60, 0, KITCHEN[0]);
  const events: ServerEvent[] = [];
  s.onEvent((e) => events.push(e));
  const use = (id: number | null, count = 1): void => {
    p.inventory.main.slots[0] = id === null ? null : { id, count };
    s.handle({ t: 'useBlock', x: 0, y: 60, z: 0 }, 1);
  };
  const pot = () => {
    const be = s.getBlockEntity(0, 60, 0);
    if (be?.type !== 'kochstelle') throw new Error('keine Kochstelle');
    return be;
  };
  const run = (n: number): void => {
    for (let i = 0; i < n; i++) s.tick();
  };
  return { s, p, world, events, use, pot, run };
}

describe('Kochen', () => {
  it('die Mischung bestimmt das Gericht', () => {
    const cases: [number[], DishKey][] = [
      [[CARROT], 'gemuesesuppe'],
      [[RAW_HORNRIND, CARROT], 'bauerntopf'],
      [[RAW_HORNRIND, BROWN_MUSHROOM, CARROT], 'jaegertopf'],
      [[RAW_HORNRIND, RAW_GRUNZEL], 'grillplatte'],
      [[RAW_SILBERLING, CARROT], 'fischsuppe'],
      [[RAW_SILBERLING, RAW_GOLDBARSCH], 'meeresallerlei'],
      [[RAW_SILBERLING, RAW_SILBERLING], 'fischsuppe'],
      [[BROWN_MUSHROOM, CARROT], 'pilzpfanne'],
      [[WHEAT_ITEM], 'kornbrei'],
      [[WHEAT_ITEM, APPLE], 'suesserbrei'],
      [[BERRIES, APPLE], 'beerengruetze'],
      [[SUNCUP], 'kraeutertee'],
      [[RAW_HORNRIND, CARROT, WHEAT_ITEM, APPLE, BROWN_MUSHROOM], 'festmahl'],
      [[RAW_HORNRIND, THORN], 'bruehe'],
    ];
    for (const [ids, dish] of cases) expect(cookMeal(ids)?.dish, dish).toBe(dish);
    expect(cookMeal([])).toBeNull();
    // Jedes Gericht ist erreichbar und steht im Buch
    expect(new Set(cases.map((c) => c[1])).size).toBe(Object.keys(DISHES).length);
    for (const key of Object.keys(DISHES)) expect(CODEX.some((e) => e.id === `e:${key}`), key).toBe(true);
    for (const id of INGREDIENT_IDS()) expect(getItem(id), String(id)).toBeDefined();
  });

  it('Abwechslung macht satter, mehr Zutaten geben mehr Portionen, Blüten würzen', () => {
    const same = cookMeal([CARROT, CARROT, CARROT, CARROT])!;
    const mixed = cookMeal([CARROT, BROWN_MUSHROOM, APPLE, WHEAT_ITEM])!;
    expect(mixed.hunger).toBeGreaterThan(same.hunger);
    expect([1, 2, 3, 4, 5, 6].map((n) => cookMeal(Array(n).fill(CARROT))!.portions)).toEqual([1, 1, 2, 2, 3, 3]);
    const spicy = cookMeal([RAW_HORNRIND, CARROT, SUNCUP])!;
    expect(spicy.effect).toBe(Effect.Eile);
    const tea = cookMeal([LAVENDER])!;
    expect([tea.effect, tea.hunger]).toEqual([Effect.Nachtsicht, 0]);
    expect(tea.ticks).toBeGreaterThan(spicy.ticks);
    expect(cookMeal([CARROT])!.effect).toBe(-1);
    // Nie besser als erlaubt
    for (let i = 0; i < 300; i++) {
      const ids = INGREDIENT_IDS();
      const m = cookMeal(Array.from({ length: 1 + (i % 6) }, (_, k) => ids[(i * 7 + k * 13) % ids.length]))!;
      expect(m.hunger).toBeLessThanOrEqual(16);
      const back = unpackMeal(packMeal(m));
      expect([back.hunger, back.effect]).toEqual([m.hunger, m.effect]);
      expect(Math.abs(back.ticks - m.ticks)).toBeLessThanOrEqual(50);
    }
  });

  it('Zutaten, Feuer, warten, schöpfen, essen', () => {
    const { s, p, world, events, use, pot, run } = setup();
    use(RAW_HORNRIND);
    use(CARROT);
    use(SUNCUP);
    expect(p.inventory.main.slots[0]).toBeNull();
    expect(pot().container.slots.filter(Boolean)).toHaveLength(3);
    run(COOK_TICKS + 20);
    expect(pot().ready).toBe(false); // ohne Feuer wird nichts gar
    use(COAL);
    expect(world.getBlock(0, 60, 0)).toBe(KITCHEN[3]);
    run(COOK_TICKS + 2);
    expect(pot().ready).toBe(true);
    expect(world.getBlock(0, 60, 0)).toBe(KITCHEN[5]);
    use(CARROT); // fertig: nichts mehr hinein
    expect(p.inventory.main.slots[0]?.count).toBe(1);
    p.inventory.main.slots[1] = null;
    use(BOWL, 2);
    s.handle({ t: 'useBlock', x: 0, y: 60, z: 0 }, 1);
    const plates = p.inventory.main.slots.filter((x) => x?.id === DISHES.bauerntopf);
    expect(plates).toHaveLength(1); // gleiche Gerichte stapeln
    expect(plates[0]!.count).toBe(2);
    expect(pot().container.slots.every((x) => !x)).toBe(true);
    expect(p.codex.has('e:bauerntopf')).toBe(true);
    expect(events.some((e) => e.t === 'pot' && e.ready)).toBe(true);

    const slot = p.inventory.main.slots.findIndex((x) => x?.id === DISHES.bauerntopf);
    p.selected = slot;
    p.hunger = 5;
    const want = unpackMeal(plates[0]!.meal!);
    expect(want.hunger).toBeGreaterThan(5);
    s.handle({ t: 'eat' }, 1);
    expect(p.hunger).toBe(5 + want.hunger);
    expect(p.effects.get(Effect.Eile)?.ticks).toBeGreaterThan(600);
    expect(p.inventory.count(BOWL)).toBe(1); // die Schale kommt zurück
  });

  it('leere Hand fischt die letzte Zutat heraus, mehr als sechs passen nicht', () => {
    const { p, use, pot } = setup();
    for (let i = 0; i < 7; i++) use(CARROT);
    expect(pot().container.slots.filter(Boolean)).toHaveLength(6);
    expect(p.inventory.main.slots[0]?.count).toBe(1);
    use(null);
    expect(pot().container.slots.filter(Boolean)).toHaveLength(5);
    expect(p.inventory.count(CARROT)).toBe(1);
  });

  it('beim Abbauen fallen Zutaten heraus, fertiges Essen nicht', () => {
    for (const ready of [false, true]) {
      const { s, p, use, pot } = setup();
      use(PUMPKIN);
      pot().ready = ready;
      p.mode = 'creative';
      s.handle({ t: 'breakBlock', seq: 1, x: 0, y: 60, z: 0 }, 1);
      expect(s.itemSnapshots().some((i) => i.item.id === PUMPKIN)).toBe(!ready);
    }
  });

  it('Topf und Gerichte überstehen Speichern und Laden', () => {
    const { world, use, pot, run } = setup();
    use(CARROT);
    use(COAL);
    run(40);
    const d = decodeColumnFull(encodeColumn(world.getColumn(0, 0)!));
    const saved = d.blockEntities.find((b) => b.type === 'kochstelle')!;
    expect(saved.items.filter(Boolean)).toHaveLength(1);
    expect(saved.cook).toBe(pot().cook);
    const meal = packMeal({ hunger: 9, effect: Effect.Eile, ticks: 1200 });
    const plate = { id: DISHES.kornbrei, count: 2, meal };
    expect(cleanStack(plate)).toEqual(plate);
    expect(cleanStack({ id: CARROT, count: 1, meal })).toEqual({ id: CARROT, count: 1 });
    expect(cleanStack({ ...plate, meal: 1e9 })).toEqual({ id: DISHES.kornbrei, count: 2 });
    expect(sameItem(plate, { ...plate, meal: meal + 1 })).toBe(false);
  });
});
