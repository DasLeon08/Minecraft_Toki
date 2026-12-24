import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AIR, ANVIL, BOOKSHELF, CHEST, COAL_ORE, GRASS, LOOT_CHEST, RUNE_TABLE, STONE } from '../src/registry/blocks';
import { ARMOR, COAL, getItem, GOLD_COIN, IRON_INGOT, isValidItem, ITEMS, maxStack, RUNE_CRYSTAL, TOOLS, WHEAT_ITEM } from '../src/registry/items';
import { blockDrops, breakTicks } from '../src/registry/mining';
import { createGenerator } from '../src/gen/terrain';
import { MobType } from '../src/mobs/registry';
import { PROFESSIONS, tradesFor } from '../src/mobs/trades';
import { Container } from '../src/sim/inventory';
import { fillLoot } from '../src/sim/loot';
import { matchRecipe, planRecipe, RECIPES, recipeFits } from '../src/sim/recipes';
import { Rune, runeOffers, RUNES } from '../src/sim/runes';
import { Sim } from '../src/sim/Sim';
import { combineAnvil } from '../src/sim/windows';
import { decodeColumnFull } from '../src/storage/columnCodec';
import { missingPainters } from '../src/textures/paint';
import { makeWorld } from './helpers';

function setup() {
  const { world, light } = makeWorld(1, (_x, y) => (y < 60 ? STONE : y === 60 ? GRASS : AIR));
  const s = new Sim({ world, light, time: 6000, dayLengthTicks: 24000, mode: 'survival', seed: 3, spawnMobs: false });
  const p = s.addPlayer(1);
  [p.x, p.y, p.z] = [0.5, 61, 0.5];
  return { s, p, world };
}

describe('Erfahrung', () => {
  it('Stufen steigen immer langsamer, Ausgeben zieht ganze Stufen ab', () => {
    const { p } = setup();
    const costs: number[] = [];
    for (let l = 0; l < 20; l++) {
      let n = 0;
      while (p.level === l) {
        p.addXp(1);
        n++;
      }
      costs.push(n);
    }
    expect(costs[0]).toBe(7);
    expect(costs[19]).toBeGreaterThan(costs[5]);
    p.spendLevels(3);
    expect(p.level).toBe(17);
  });

  it('Kohle abbauen gibt Erfahrung, Kugeln fliegen zum Spieler', () => {
    const { s, p } = setup();
    p.inventory.main.slots[0] = { id: TOOLS.spitzhacke[2], count: 1 };
    for (let i = 0; i < 6; i++) {
      s.setBlock(1, 61, 0, COAL_ORE);
      s.handle({ t: 'startBreak', x: 1, y: 61, z: 0 });
      for (let k = 0; k < 30; k++) s.tick();
      s.handle({ t: 'breakBlock', seq: i, x: 1, y: 61, z: 0 });
      for (let k = 0; k < 30; k++) s.tick();
      for (const e of [...s.items.values()]) {
        [p.x, p.z] = [e.x, e.z]; // hingehen und einsammeln
        s.tick();
      }
      [p.x, p.z] = [0.5, 0.5];
    }
    expect(p.inventory.count(COAL)).toBe(6);
    expect(p.level * 7 + p.xpPoints).toBeGreaterThan(0);
  });
});

describe('Runen', () => {
  it('Regale machen Angebote stärker, Runen passen zum Item', () => {
    let weak = 0;
    let strong = 0;
    for (let seed = 1; seed < 60; seed++) {
      weak += runeOffers({ id: TOOLS.schwert[2], count: 1 }, seed, 0)[2]?.level ?? 0;
      strong += runeOffers({ id: TOOLS.schwert[2], count: 1 }, seed, 15)[2]?.level ?? 0;
      for (const o of runeOffers({ id: ARMOR.eisen[3], count: 1 }, seed, 15)) for (const [id] of o?.runes ?? []) expect([Rune.Zaehigkeit, Rune.Schutz, Rune.Federfall]).toContain(id);
    }
    expect(strong / 59).toBeGreaterThanOrEqual(30);
    expect(weak / 59).toBeLessThan(10);
  });

  it('Runentisch: kostet Stufen und Kristalle, danach keine weiteren Runen', () => {
    const { s, p } = setup();
    s.setBlock(2, 61, 0, RUNE_TABLE);
    for (let z = -2; z <= 2; z++) for (let y = 61; y < 63; y++) s.setBlock(4, y, z, BOOKSHELF);
    p.inventory.main.slots[0] = { id: TOOLS.spitzhacke[2], count: 1 };
    p.inventory.main.slots[1] = { id: RUNE_CRYSTAL, count: 5 };
    p.level = 30;
    s.handle({ t: 'useBlock', x: 2, y: 61, z: 0 });
    expect(p.window?.shelves).toBe(10);
    const w = p.window!.win;
    const slotOf = (id: number) => w.refs.findIndex((_, i) => w.get(i)?.id === id);
    s.handle({ t: 'windowClick', slot: slotOf(TOOLS.spitzhacke[2]), button: 0, shift: true });
    s.handle({ t: 'windowClick', slot: slotOf(RUNE_CRYSTAL), button: 0, shift: true });
    expect(w.get(0)?.id).toBe(TOOLS.spitzhacke[2]);
    s.handle({ t: 'runeChoose', index: 2 });
    expect(w.get(0)?.runes?.length).toBeGreaterThan(0);
    expect(p.level).toBe(27);
    expect(w.get(1)?.count).toBe(2);
    s.handle({ t: 'runeChoose', index: 0 });
    expect(p.level).toBe(27);
    s.handle({ t: 'closeWindow' });
    expect(p.inventory.main.slots.find((i) => i?.id === TOOLS.spitzhacke[2])?.runes?.length).toBeGreaterThan(0);
    expect(p.inventory.count(RUNE_CRYSTAL)).toBe(2);
    expect(p.goals.has('runen')).toBe(true);
  });

  it('Flinkheit baut schneller ab, Glücksgriff gibt mehr, Sanfte Hand lässt Blöcke ganz', () => {
    const pick = TOOLS.spitzhacke[2];
    expect(breakTicks(STONE, pick, { haste: 5 })).toBeLessThan(breakTicks(STONE, pick));
    expect(RUNES.length).toBe(10);
    let plain = 0;
    let lucky = 0;
    for (let i = 0; i < 200; i++) {
      plain += blockDrops(COAL_ORE, pick, Math.random)[0].count;
      lucky += blockDrops(COAL_ORE, pick, Math.random, { fortune: 3 })[0].count;
    }
    expect(plain).toBe(200);
    expect(lucky).toBeGreaterThan(300);
    expect(blockDrops(COAL_ORE, pick, Math.random, { silk: true })).toEqual([{ id: COAL_ORE, count: 1 }]);
  });
});

describe('Amboss', () => {
  it('verbindet gleiche Werkzeuge samt Runen und repariert mit Material', () => {
    const a = { id: TOOLS.schwert[2], count: 1, damage: 200, runes: [[Rune.Schaerfe, 2]] as [number, number][] };
    const b = { id: TOOLS.schwert[2], count: 1, damage: 150, runes: [[Rune.Schaerfe, 2], [Rune.Glut, 1]] as [number, number][] };
    const r = combineAnvil(a, b)!;
    expect(r.result.runes).toEqual([[Rune.Schaerfe, 3], [Rune.Glut, 1]]);
    expect(r.result.damage ?? 0).toBeLessThan(150);
    const m = combineAnvil(a, { id: IRON_INGOT, count: 5 })!;
    expect(m.result.damage ?? 0).toBeLessThan(200);
    expect(m.used).toBeGreaterThan(0);
    expect(combineAnvil(a, { id: STONE, count: 1 })).toBeNull();
  });

  it('im Fenster: Entnehmen kostet Stufen und verbraucht beide Teile', () => {
    const { s, p } = setup();
    s.setBlock(2, 61, 0, ANVIL);
    p.inventory.main.slots[0] = { id: TOOLS.axt[2], count: 1, damage: 100 };
    p.inventory.main.slots[1] = { id: TOOLS.axt[2], count: 1, damage: 100 };
    s.handle({ t: 'useBlock', x: 2, y: 61, z: 0 });
    const w = p.window!.win;
    const inv = w.refs.findIndex((_, i) => w.get(i)?.id === TOOLS.axt[2]);
    s.handle({ t: 'windowClick', slot: inv, button: 0, shift: false });
    s.handle({ t: 'windowClick', slot: 0, button: 0, shift: false });
    s.handle({ t: 'windowClick', slot: inv + 1, button: 0, shift: false });
    s.handle({ t: 'windowClick', slot: 1, button: 0, shift: false });
    expect(w.get(2)?.id).toBe(TOOLS.axt[2]);
    s.handle({ t: 'windowClick', slot: 2, button: 0, shift: false });
    expect(p.cursor).toBeNull(); // zu wenig Erfahrung
    p.level = 10;
    s.handle({ t: 'windowClick', slot: 2, button: 0, shift: false });
    expect(p.cursor?.id).toBe(TOOLS.axt[2]);
    expect(p.level).toBeLessThan(10);
    expect([w.get(0), w.get(1)]).toEqual([null, null]);
  });
});

describe('Handel', () => {
  it('Siedler handeln fair und begrenzt; ohne Bezahlung keine Ware', () => {
    for (let prof = 0; prof < PROFESSIONS.length; prof++)
      for (let seed = 1; seed < 40; seed++) {
        const list = tradesFor(prof, seed);
        expect(list.length).toBe(PROFESSIONS[prof] === 'Fischer' ? 7 : 5); // Fischer kaufen auch seltene Fische
        expect(list).toEqual(tradesFor(prof, seed));
        for (const t of list) expect(isValidItem(t.cost.id) && isValidItem(t.result.id) && t.cost.count <= maxStack(t.cost.id)).toBe(true);
      }
    const { s, p } = setup();
    let seed = 1;
    while (!tradesFor(0, seed).some((t) => t.cost.id === WHEAT_ITEM)) seed++;
    const m = s.mobs.add(MobType.Siedler, 2.5, 61, 0.5, { profession: 0, seed });
    const index = tradesFor(0, seed).findIndex((t) => t.cost.id === WHEAT_ITEM);
    s.handle({ t: 'useMob', mob: m.id });
    expect(p.window?.win.kind).toBe('trade');
    s.handle({ t: 'trade', index });
    expect(p.inventory.count(GOLD_COIN)).toBe(0);
    for (let i = 0; i < 9; i++) p.inventory.add({ id: WHEAT_ITEM, count: 64 });
    for (let i = 0; i < 20; i++) s.handle({ t: 'trade', index });
    expect(p.inventory.count(GOLD_COIN)).toBe(8);
    expect(p.inventory.count(WHEAT_ITEM)).toBe(9 * 64 - 8 * 16);
  });
});

describe('Beute und Rezepte', () => {
  it('Schatztruhen: gleicher Seed und Ort = gleiche Beute; Fremdes nur einmal', () => {
    const roll = (x: number) => {
      const c = new Container(27);
      fillLoot(c, 99, x, 30, 5);
      return c.slots;
    };
    expect(roll(1)).toEqual(roll(1));
    expect(roll(1)).not.toEqual(roll(2));
    for (let x = 0; x < 200; x++) for (const s of roll(x)) if (s) expect(isValidItem(s.id) && s.count <= maxStack(s.id)).toBe(true);
    const { s, p } = setup();
    s.setBlock(2, 61, 0, LOOT_CHEST);
    s.handle({ t: 'useBlock', x: 2, y: 61, z: 0 });
    const n = p.window!.win.snapshot().slice(0, 27).filter(Boolean).length;
    expect(n).toBeGreaterThan(5);
    expect(CHEST).toBe(32);
  });

  it('jedes Rezept lässt sich legen und ergibt genau sein Ergebnis', () => {
    expect(RECIPES.length).toBeGreaterThan(100);
    for (const r of RECIPES) {
      const size = recipeFits(r, 2) ? 2 : 3;
      const plan = planRecipe(r, () => 64, size);
      expect(plan, getItem(r.result.id)?.name).not.toBeNull();
      const out = matchRecipe(plan!.map((id) => (id === null ? null : { id, count: 1 })), size, size);
      expect(out?.id, `${getItem(r.result.id)?.name} wird von einem anderen Rezept verdeckt`).toBe(r.result.id);
    }
  });

  it('jedes Item hat Namen und Textur, keine doppelten Schlüssel', () => {
    expect(missingPainters()).toEqual([]);
    const all = ITEMS.flatMap((i) => (i ? [i] : []));
    expect(all.length).toBeGreaterThan(200);
    expect(all.every((i) => i.name.length > 1)).toBe(true);
    expect(new Set(all.map((i) => i.key)).size).toBe(all.length);
  });
});

describe('Alte Welten (0.1)', () => {
  const buf = new Uint8Array(readFileSync(new URL('../../../tests/fixtures/welt-0.1.bcworld', import.meta.url)));
  const want = JSON.parse(readFileSync(new URL('../../../tests/fixtures/welt-0.1.json', import.meta.url), 'utf8')) as {
    blocks: [number, number, number, number][];
    terrain: [number, number, number, number][];
    chest: number[];
    ids: Record<string, number>;
  };

  it('laden Block für Block gleich – gespeicherte Spalten und neu erzeugtes Gelände', () => {
    const view = new DataView(buf.buffer, buf.byteOffset);
    const jsonLen = view.getUint32(4, true);
    const head = JSON.parse(new TextDecoder().decode(buf.subarray(8, 8 + jsonLen))) as { meta: { seed: number; genVersion?: number } };
    expect(head.meta.genVersion ?? 2).toBe(2);
    const saved = new Map<string, ReturnType<typeof decodeColumnFull>>();
    for (let o = 8 + jsonLen; o + 12 <= buf.length; ) {
      const len = view.getUint32(o + 8, true);
      saved.set(`${view.getInt32(o, true)},${view.getInt32(o + 4, true)}`, decodeColumnFull(buf.slice(o + 12, o + 12 + len)));
      o += 12 + len;
    }
    expect(saved.size).toBeGreaterThan(0);
    const gen = createGenerator(head.meta.seed, 2);
    const cache = new Map<string, Uint16Array>();
    const at = (x: number, y: number, z: number): number => {
      const key = `${x >> 4},${z >> 4}`;
      let b = saved.get(key)?.blocks ?? cache.get(key);
      if (!b) cache.set(key, (b = gen.generateColumn(x >> 4, z >> 4)));
      return b[(y << 8) | ((z & 15) << 4) | (x & 15)];
    };
    for (const [x, y, z, id] of [...want.blocks, ...want.terrain]) expect([x, y, z, at(x, y, z)]).toEqual([x, y, z, id]);
    const [cx, cy, cz] = want.chest;
    const be = saved.get(`${cx >> 4},${cz >> 4}`)!.blockEntities.find((b) => b.i === ((cy << 8) | ((cz & 15) << 4) | (cx & 15)));
    expect(be?.items.find(Boolean)).toMatchObject({ id: want.ids.lumit, count: 7 });
  });
});
