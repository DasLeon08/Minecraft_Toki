import { describe, expect, it } from 'vitest';
import {
  AIR,
  BED,
  CACTUS,
  CARPETS,
  CHESTS,
  defs,
  DIRT,
  FENCE_GATE,
  FLOWER_POT,
  GLASS,
  GLIMM_DUST,
  GLIMM_LAMP,
  GRASS,
  HOPPER,
  LADDER,
  LAVA,
  LEVER,
  LOOT_CHEST,
  OAK_DOOR,
  PISTON,
  POT_PLANTS,
  REPEATER,
  SIGN,
  SPAWNER,
  STAIRS,
  STONE,
  TORCH,
  TRAPDOOR,
  WALL_TORCH,
  WATER,
} from '../src/registry/blocks';
import { CANDLE, HIVE } from '../src/registry/blocksNacht';
import { CANDLES, getItem } from '../src/registry/items';
import { blockDrops } from '../src/registry/mining';
import {
  blueprintCost,
  blueprintSize,
  captureBlueprint,
  decodeBlueprint,
  encodeBlueprint,
  PLAN_MAX_BLOCKS,
  planBlock,
  planIndex,
  rotateBlock,
  rotateBlueprint,
  type Blueprint,
} from '../src/sim/blueprint';
import type { ServerEvent } from '../src/sim/protocol';
import { Sim } from '../src/sim/Sim';
import { Rng } from '../src/util/hash';
import { makeWorld } from './helpers';

const Y = 61;
function setup(mode: 'survival' | 'creative' = 'creative') {
  const { world, light } = makeWorld(2, (_x, y) => (y < 60 ? STONE : y === 60 ? GRASS : AIR));
  const s = new Sim({ world, light, time: 6000, dayLengthTicks: 24000, mode, seed: 4, spawnMobs: false });
  const p = s.addPlayer(1);
  [p.x, p.y, p.z] = [0.5, Y, 8.5];
  const events: ServerEvent[] = [];
  s.onEvent((e) => events.push(e));
  const get = (x: number, y: number, z: number): number => world.getBlockOrUnloaded(x, y, z);
  const run = (n: number): void => {
    for (let i = 0; i < n; i++) s.tick();
  };
  const notices = (): string[] => events.flatMap((e) => (e.t === 'notice' ? [e.text] : []));
  return { s, p, world, events, get, run, notices };
}
const plan = (b: Blueprint | string): Blueprint => {
  if (typeof b === 'string') throw new Error(b);
  return b;
};

/** Kleines Haus mit allem, was eine Richtung hat. */
function house(s: Sim, ox: number, oz: number): void {
  const set = (x: number, y: number, z: number, id: number): void => s.setBlock(ox + x, Y + y, oz + z, id);
  for (let x = 0; x < 7; x++) for (let z = 0; z < 5; z++) for (let y = 0; y < 4; y++) if (x % 6 === 0 || z % 4 === 0) set(x, y, z, y === 1 && x === 3 && z === 0 ? GLASS : STONE);
  s.placing = true;
  set(2, 0, 4, OAK_DOOR[0]);
  set(2, 1, 4, OAK_DOOR[8]);
  set(4, 0, 1, BED[1]);
  set(5, 0, 1, BED[5]);
  s.placing = false;
  set(1, 0, 1, CHESTS[2]);
  set(1, 1, 3, WALL_TORCH[1]);
  set(5, 0, 3, LADDER[0]);
  set(3, 0, 2, CARPETS[2]);
  for (let x = 0; x < 7; x++) set(x, 4, 0, STAIRS[0][2]);
}

describe('Baupläne', () => {
  it('aufnehmen, als Text sichern, wieder lesen', () => {
    const { s, get } = setup();
    house(s, 0, 0);
    const b = plan(captureBlueprint(get, { x: 6, y: Y + 4, z: 4 }, { x: 0, y: Y, z: 0 }, '  Mein <b>Haus</b>\n '));
    expect([b.w, b.h, b.d, b.name]).toEqual([7, 5, 5, 'Mein bHaus/b']);
    const text = encodeBlueprint(b)!;
    expect(text.length).toBeLessThan(900);
    expect(text).not.toContain('undefined');
    const back = plan(decodeBlueprint(text));
    expect(back).toEqual(b);
    expect(back.cells[planIndex(back, 2, 0, 4)]).toBe(OAK_DOOR[0]);
  });

  it('nimmt keine Schätze, Flüssigkeiten und Signale auf; Erde statt Rasen', () => {
    expect([WATER, LAVA, SPAWNER, LOOT_CHEST, AIR].map(planBlock)).toEqual([0, 0, 0, 0, 0]);
    expect([planBlock(GRASS), planBlock(GLIMM_DUST[9]), planBlock(GLIMM_LAMP[1]), planBlock(LEVER[8]), planBlock(PISTON[7]), planBlock(REPEATER[21])]).toEqual([DIRT, GLIMM_DUST[0], GLIMM_LAMP[0], LEVER[2], PISTON[1], REPEATER[5]]);
    // Ruhezustände bleiben Ruhezustände, jeder aufgenommene Block hat ein Item
    for (const d of defs) {
      const id = d ? planBlock(d.id) : 0;
      if (!id) continue;
      expect(planBlock(id)).toBe(id);
      expect(getItem(defs[id].item)?.inCatalog, defs[id].key).toBe(true);
    }
  });

  it('halbe Türen und Betten am Rand fallen weg, zu grosse Bereiche werden abgelehnt', () => {
    const { s, get } = setup();
    house(s, 0, 0);
    const b = plan(captureBlueprint(get, { x: 0, y: Y, z: 0 }, { x: 4, y: Y, z: 4 }, 'x'));
    expect([...b.cells].some((id) => ['door', 'bed'].includes(defs[id].kind))).toBe(false);
    expect(captureBlueprint(get, { x: 0, y: 1, z: 0 }, { x: 0, y: 40, z: 0 }, 'x')).toContain('Zu gross');
    expect(captureBlueprint(get, { x: 0, y: 30, z: 0 }, { x: 24, y: 50, z: 24 }, 'x')).toContain('Zu viele');
    expect(captureBlueprint(get, { x: 0, y: 90, z: 0 }, { x: 3, y: 92, z: 3 }, 'x')).toContain('nichts');
    expect(captureBlueprint(get, { x: 0, y: 60, z: 0 }, { x: 0, y: 60, z: 900 - 870 + 20 }, 'x')).toBeTypeOf('string');
  });

  it('vier Drehungen ergeben wieder das Original, jeder Block dreht sich sinnvoll', () => {
    for (const d of defs) {
      if (!d || !planBlock(d.id) || planBlock(d.id) !== d.id) continue;
      let id = d.id;
      for (let i = 0; i < 4; i++) id = rotateBlock(id, 1);
      expect(id, d.key).toBe(d.id);
      expect(rotateBlock(d.id, 3), d.key).toBe(rotateBlock(rotateBlock(d.id, 2), 1));
      expect(defs[rotateBlock(d.id, 1)].item).toBe(d.item);
    }
    expect([rotateBlock(STAIRS[1][5], 1), rotateBlock(OAK_DOOR[15], 1), rotateBlock(HOPPER[4], 1), rotateBlock(HOPPER[0], 1)]).toEqual([STAIRS[1][6], OAK_DOOR[12], HOPPER[1], HOPPER[0]]);
    expect([rotateBlock(LEVER[4], 1), rotateBlock(PISTON[4], 1), rotateBlock(FENCE_GATE[0], 1), rotateBlock(TRAPDOOR[9], 2), rotateBlock(SIGN[7], 1), rotateBlock(TORCH, 1)]).toEqual([LEVER[5], PISTON[4], FENCE_GATE[1], TRAPDOOR[11], SIGN[4], TORCH]);
    const { s, get } = setup();
    house(s, 0, 0);
    const b = plan(captureBlueprint(get, { x: 0, y: Y, z: 0 }, { x: 6, y: Y + 4, z: 4 }, 'x'));
    expect(rotateBlueprint(b, 1)).toMatchObject({ w: 5, d: 7 });
    expect(rotateBlueprint(rotateBlueprint(b, 1), 3)).toEqual(b);
  });

  for (const rot of [0, 1, 2, 3])
    it(`einsetzen, Drehung ${rot}: es steht genau der gedrehte Plan, nichts fällt um`, () => {
      const { s, p, get, run, events } = setup();
      house(s, 0, 0);
      const b = plan(captureBlueprint(get, { x: 0, y: Y, z: 0 }, { x: 6, y: Y + 4, z: 4 }, 'Haus'));
      s.handle({ t: 'build', plan: encodeBlueprint(b)!, x: -14, y: Y, z: 5, rot });
      run(60);
      const r = rotateBlueprint(b, rot);
      const here = plan(captureBlueprint(get, { x: -14, y: Y, z: 5 }, { x: -14 + r.w - 1, y: Y + r.h - 1, z: 5 + r.d - 1 }, 'Haus'));
      expect(here).toEqual(r);
      const end = events.find((e) => e.t === 'build' && e.end);
      expect(end).toMatchObject({ skipped: 0 });
      expect(s.items.size).toBe(0);
      expect(p.goals.has('bauplan')).toBe(false); // Ziele zählen nur im Überleben
    });

  it('Überleben: verlangt Material, verbraucht genau so viel und lässt Bestehendes stehen', () => {
    const { s, p, get, run, notices, world, events } = setup('survival');
    s.setBlock(0, Y, 0, STONE);
    s.setBlock(1, Y, 0, STONE);
    s.setBlock(1, Y + 1, 0, TORCH);
    const text = encodeBlueprint(plan(captureBlueprint(get, { x: 0, y: Y, z: 0 }, { x: 1, y: Y + 1, z: 0 }, 'x')))!;
    s.handle({ t: 'build', plan: text, x: 4, y: Y, z: 4, rot: 0 });
    expect(notices().at(-1)).toMatch(/Es fehlt Material: 2 × Stein, 1 × Fackel/);
    p.inventory.main.slots[0] = { id: STONE, count: 5 };
    p.inventory.main.slots[1] = { id: TORCH, count: 5 };
    s.setBlock(4, Y, 4, GLASS); // schon belegt
    run(20);
    s.handle({ t: 'build', plan: text, x: 4, y: Y, z: 4, rot: 0 });
    run(5);
    expect([world.getBlock(4, Y, 4), world.getBlock(5, Y, 4), world.getBlock(5, Y + 1, 4)]).toEqual([GLASS, STONE, TORCH]);
    expect([p.inventory.count(STONE), p.inventory.count(TORCH)]).toEqual([4, 4]);
    expect(events.filter((e) => e.t === 'build').at(-1)).toMatchObject({ done: 2, total: 3, skipped: 1, end: true });
    expect(p.goals.has('bauplan')).toBe(true);
  });

  it('jeder Block kostet mindestens so viel, wie er beim Abbauen wieder hergibt', () => {
    const cheap: string[] = [];
    for (const d of defs) {
      const id = d ? planBlock(d.id) : 0;
      if (!id || id !== d.id) continue;
      const cost = blueprintCost({ name: 'x', w: 1, h: 1, d: 1, cells: new Uint16Array([id]) });
      if (!cost.size) continue; // zweite Hälfte von Tür oder Bett
      for (const drop of blockDrops(id, null, () => 0.99)) {
        // Erze, Laub und Ähnliches geben etwas anderes her; hier zählen nur Dinge, die man selbst hinstellt
        if ((cost.get(drop.id) ?? 0) < drop.count && getItem(drop.id)?.block !== undefined && cost.has(d.item) && blockDrops(id, null, () => 0.99).some((o) => o.id === d.item)) cheap.push(`${d.key} → ${getItem(drop.id)!.key}`);
      }
    }
    expect(cheap).toEqual([]);
  });

  it('Kerzen und bepflanzte Töpfe kosten alles, was darin steckt', () => {
    const cost = (id: number) => [...blueprintCost({ name: 'x', w: 1, h: 1, d: 1, cells: new Uint16Array([planBlock(id)]) })];
    expect(cost(CANDLE[3 * 6 + 5])).toEqual([[CANDLES[3], 3]]);
    expect(planBlock(CANDLE[3 * 6 + 5])).toBe(CANDLE[3 * 6 + 2]);
    expect(planBlock(HIVE[14])).toBe(HIVE[10]);
    expect(cost(FLOWER_POT[POT_PLANTS.indexOf(CACTUS) + 1])).toEqual([[FLOWER_POT[0], 1], [CACTUS, 1]]);
  });

  it('baut nicht in Spieler hinein und wartet, bis der Platz frei ist', () => {
    const { s, p, run, world } = setup();
    const b: Blueprint = { name: 'Block', w: 1, h: 2, d: 1, cells: new Uint16Array([STONE, STONE]) };
    s.handle({ t: 'build', plan: encodeBlueprint(b)!, x: 0, y: Y, z: 8, rot: 0 });
    run(20);
    expect(world.getBlock(0, Y, 8)).toBe(AIR);
    p.x = 5.5;
    run(30);
    expect([world.getBlock(0, Y, 8), world.getBlock(0, Y + 1, 8)]).toEqual([STONE, STONE]);
  });

  it('zu weit weg, ausserhalb der Welt, während eine Baustelle läuft: abgelehnt', () => {
    const { s, run, notices, events } = setup();
    const big: Blueprint = { name: 'Gross', w: 20, h: 10, d: 20, cells: new Uint16Array(4000).fill(STONE) };
    const text = encodeBlueprint(big)!;
    s.handle({ t: 'build', plan: text, x: 60, y: Y, z: 0, rot: 0 });
    expect(notices().at(-1)).toContain('zu weit');
    run(20);
    s.handle({ t: 'build', plan: text, x: 0, y: 252, z: 0, rot: 0 });
    run(20);
    s.handle({ t: 'build', plan: text, x: 2, y: Y, z: -14, rot: 0 });
    run(3);
    s.handle({ t: 'build', plan: text, x: -20, y: Y, z: -14, rot: 0 });
    expect(notices().at(-1)).toContain('baust schon');
    s.handle({ t: 'stopBuild' });
    expect(events.at(-1)).toMatchObject({ t: 'build', end: true });
  });

  it('fremde Daten: jede Beschädigung wird erkannt oder ergibt einen gültigen Plan', () => {
    const { s, get } = setup();
    house(s, 0, 0);
    const text = encodeBlueprint(plan(captureBlueprint(get, { x: 0, y: Y, z: 0 }, { x: 6, y: Y + 4, z: 4 }, 'Haus')))!;
    for (const bad of [null, 5, '', '{}', '[]', 'null', '{"bc":1}', text.slice(0, -3), text.replace('"bc":1', '"bc":2'), text.replace('[7,5,5]', '[7,5,6]'), text.replace('[7,5,5]', '[1e9,5,5]'), text.replace('[7,5,5]', '[-1,5,5]'), text.replace('bc:stein"', 'bc:brutstein"'), text.replace('bc:stein"', 'bc:urgestein"'), text.replace('bc:stein"', 'bc:gibtsnicht"'), 'x'.repeat(200_000)])
      expect(decodeBlueprint(bad), String(bad).slice(0, 60)).toBeTypeOf('string');
    const rng = new Rng(9);
    let ok = 0;
    for (let i = 0; i < 4000; i++) {
      const a = [...text];
      for (let k = 0; k <= rng.int(0, 3); k++) a[rng.int(0, a.length - 1)] = String.fromCharCode(rng.int(32, 126));
      const r = decodeBlueprint(a.join(''));
      if (typeof r === 'string') continue;
      ok++;
      expect(r.cells.length).toBe(r.w * r.h * r.d);
      for (const id of r.cells) if (id && planBlock(id) !== id) throw new Error(`unerlaubt: ${id}`);
    }
    expect(ok).toBeLessThan(4000);
  });

  it('auch der ungünstigste erlaubte Plan passt in Tokis Grenzen', () => {
    const rng = new Rng(3);
    const ids = defs.filter((d) => d && d.id !== AIR && planBlock(d.id) === d.id && !['door', 'bed', 'staender'].includes(d.kind)).map((d) => d.id);
    const cells = new Uint16Array(32 * 32 * 32);
    for (let i = 0; i < PLAN_MAX_BLOCKS; i++) cells[i * 5] = ids[rng.int(0, ids.length - 1)];
    const b: Blueprint = { name: 'x'.repeat(32), w: 32, h: 32, d: 32, cells };
    expect(blueprintSize(b)).toBe(PLAN_MAX_BLOCKS);
    const text = encodeBlueprint(b);
    expect(text).not.toBeNull();
    expect(plan(decodeBlueprint(text)).cells).toEqual(cells);
    expect(blueprintSize(b)).toBe(PLAN_MAX_BLOCKS);
    expect([...blueprintCost(b).values()].reduce((a, n) => a + n, 0)).toBeGreaterThanOrEqual(PLAN_MAX_BLOCKS);
  });
});
