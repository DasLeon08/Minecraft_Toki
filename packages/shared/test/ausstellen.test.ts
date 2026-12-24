import { describe, expect, it } from 'vitest';
import { AIR, defs, GLIMM_LAMP, IRON_ORE, LANTERN, OAK_PLANKS, STONE, HOPPER } from '../src/registry/blocks';
import { FRAME, STAND, VITRINE } from '../src/registry/blocksNacht';
import { ARMOR, DIVE_HELMET, STICK, TOOLS, WORLD_CHART } from '../src/registry/items';
import { decodeColumnFull, encodeColumn } from '../src/storage/columnCodec';
import { rotateBlueprint, captureBlueprint, blueprintCost } from '../src/sim/blueprint';
import { chartWall, exhibitAt, frameAxes, STAND_HAND } from '../src/sim/exhibits';
import { resolvePlacement } from '../src/sim/placement';
import type { ServerEvent } from '../src/sim/protocol';
import { Sim } from '../src/sim/Sim';
import { makeWorld } from './helpers';

function setup(mode: 'survival' | 'creative' = 'survival') {
  const { world, light } = makeWorld(1, (_x, y) => (y < 60 ? STONE : AIR));
  const s = new Sim({ world, light, time: 6000, dayLengthTicks: 24000, seed: 5 });
  s.mobs.spawning = false;
  const p = s.addPlayer(1, mode);
  [p.x, p.y, p.z, p.onGround] = [8.5, 60, 8.5, true];
  const events: ServerEvent[] = [];
  s.onEvent((e) => events.push(e));
  const hold = (id: number, count = 1, extra = {}): void => {
    p.inventory.main.slots[0] = id ? { id, count, ...extra } : null;
  };
  const use = (x: number, y: number, z: number, hy = 0.5): void => s.handle({ t: 'useBlock', x, y, z, hy }, 1);
  const inside = (x: number, y: number, z: number) => exhibitAt(world, x, y, z)!.container.slots;
  const lying = (id: number): number => [...s.itemManager.list.values()].reduce((n, e) => n + (e.item.id === id ? e.item.count : 0), 0);
  return { s, p, world, events, hold, use, inside, lying };
}

describe('Schaurahmen', () => {
  it('hängt an allen sechs Seiten und fällt mitsamt Inhalt herunter, wenn die Wand verschwindet', () => {
    const { s, world, hold, use, lying } = setup();
    const get = (x: number, y: number, z: number): number => world.getBlock(x, y, z);
    s.setBlock(8, 62, 8, STONE);
    for (const [nx, ny, nz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const cells = resolvePlacement(get, FRAME[0], { x: 8, y: 62, z: 8, nx, ny, nz, hx: 0.5, hy: 0.5, hz: 0.5 }, 0, 0);
      if (typeof cells === 'string') throw new Error(cells);
      expect([cells[0].x, cells[0].y, cells[0].z]).toEqual([8 + nx, 62 + ny, 8 + nz]);
      expect(frameAxes(defs[cells[0].id].state).out).toEqual([nx, ny, nz].map((v) => v + 0));
      s.setBlock(cells[0].x, cells[0].y, cells[0].z, cells[0].id);
    }
    hold(TOOLS.schwert[2]);
    use(8, 62, 9);
    s.setBlock(8, 62, 8, AIR);
    expect(world.getBlock(8, 62, 9)).toBe(AIR);
    expect(lying(TOOLS.schwert[2])).toBe(1);
    expect(lying(FRAME[0])).toBe(6);
  });

  it('zeigt, dreht und gibt beim ersten Schlag nur den Inhalt her', () => {
    const { s, world, hold, use, inside, lying, events } = setup();
    s.setBlock(8, 60, 10, FRAME[4]);
    hold(TOOLS.schwert[3], 1, { damage: 7 });
    use(8, 60, 10);
    expect(inside(8, 60, 10)[0]).toMatchObject({ id: TOOLS.schwert[3], damage: 7 });
    use(8, 60, 10);
    use(8, 60, 10);
    expect(exhibitAt(world, 8, 60, 10)!.turn).toBe(2);
    expect(events.filter((e) => e.t === 'show').at(-1)).toMatchObject({ turn: 2 });
    s.handle({ t: 'knock', x: 8, y: 60, z: 10 }, 1);
    expect(inside(8, 60, 10)[0]).toBeNull();
    expect(lying(TOOLS.schwert[3])).toBe(1);
    expect(world.getBlock(8, 60, 10)).toBe(FRAME[4]);
  });

  it('im Kreativmodus vermehrt sich nichts', () => {
    const { s, p, hold, use, lying } = setup('creative');
    s.setBlock(8, 60, 10, FRAME[4]);
    hold(TOOLS.schwert[3]);
    use(8, 60, 10);
    s.handle({ t: 'knock', x: 8, y: 60, z: 10 }, 1);
    expect(lying(TOOLS.schwert[3])).toBe(0);
    expect(p.inventory.count(TOOLS.schwert[3])).toBe(1);
  });

  it('Landkarten nebeneinander bilden eine Wand mit gemeinsamem Massstab', () => {
    const { s, p, world, hold, use } = setup();
    for (let x = 5; x <= 8; x++) for (let y = 60; y <= 62; y++) s.setBlock(x, y, 12, STONE);
    for (let x = 5; x <= 7; x++) for (let y = 60; y <= 61; y++) s.setBlock(x, y, 11, FRAME[0]);
    s.setBlock(8, 61, 11, FRAME[0]);
    hold(WORLD_CHART, 8);
    for (let x = 5; x <= 7; x++) for (let y = 60; y <= 61; y++) use(x, y, 11);
    const w = chartWall(world, 6, 60, 11)!;
    expect([w.w, w.h, w.cells.length]).toEqual([3, 2, 6]);
    expect(p.goals.has('wandkarte')).toBe(true);
    use(6, 60, 11);
    const turns = w.cells.map((c) => exhibitAt(world, c[0], c[1], c[2])!.turn);
    expect(new Set(turns)).toEqual(new Set([2]));
    // Neu dazugehängte Karten übernehmen den Massstab
    use(8, 61, 11);
    expect(exhibitAt(world, 8, 61, 11)!.turn).toBe(2);
    expect(chartWall(world, 8, 61, 11)!.cells).toHaveLength(7);
  });
});

describe('Vitrine', () => {
  it('leuchtet gefüllt, gibt ein Signal und tauscht', () => {
    const { s, p, world, hold, use, inside } = setup();
    s.setBlock(8, 60, 10, VITRINE[0]);
    s.setBlock(9, 60, 10, GLIMM_LAMP[0]);
    hold(IRON_ORE, 3);
    use(8, 60, 10);
    for (let i = 0; i < 6; i++) s.tick();
    expect(world.getBlock(8, 60, 10)).toBe(VITRINE[1]);
    expect(world.getBlock(9, 60, 10)).toBe(GLIMM_LAMP[1]);
    expect(p.inventory.count(IRON_ORE)).toBe(2);
    expect(inside(8, 60, 10)[0]!.count).toBe(1);
    hold(LANTERN);
    use(8, 60, 10);
    expect(inside(8, 60, 10)[0]!.id).toBe(LANTERN);
    expect(p.inventory.count(IRON_ORE)).toBe(1);
    hold(0);
    use(8, 60, 10);
    for (let i = 0; i < 6; i++) s.tick();
    expect(world.getBlock(8, 60, 10)).toBe(VITRINE[0]);
    expect(world.getBlock(9, 60, 10)).toBe(GLIMM_LAMP[0]);
    expect(p.inventory.count(LANTERN)).toBe(1);
  });

  it('Trichter greifen nicht hinein', () => {
    const { s, hold, use, inside } = setup();
    s.setBlock(8, 61, 10, VITRINE[0]);
    hold(IRON_ORE, 1);
    use(8, 61, 10);
    s.setBlock(8, 60, 10, HOPPER[0]);
    for (let i = 0; i < 60; i++) s.tick();
    expect(inside(8, 61, 10)[0]!.id).toBe(IRON_ORE);
  });
});

describe('Rüstungsständer', () => {
  const place = (s: Sim, f = 0): void => {
    s.placing = true;
    s.setBlock(8, 60, 10, STAND[f]);
    s.setBlock(8, 61, 10, STAND[f + 4]);
    s.placing = false;
  };

  it('zieht an, zieht nach Klickhöhe aus und tauscht schleichend alles', () => {
    const { s, p, hold, use, inside } = setup();
    place(s);
    for (const slot of [0, 1, 2, 3]) {
      hold(ARMOR.eisen[slot]);
      use(8, slot < 2 ? 61 : 60, 10);
    }
    hold(TOOLS.schwert[2]);
    use(8, 60, 10);
    expect(inside(8, 61, 10).map((i) => i?.id)).toEqual([...ARMOR.eisen, TOOLS.schwert[2]]);
    hold(0);
    use(8, 61, 10, 0.7);
    expect(inside(8, 60, 10)[0]).toBeNull();
    expect(p.inventory.count(ARMOR.eisen[0])).toBe(1);
    p.inventory.main.slots.fill(null);
    p.inventory.armor.slots[0] = { id: DIVE_HELMET, count: 1 };
    p.sneaking = true;
    use(8, 60, 10);
    expect(p.inventory.armor.slots.map((i) => i?.id ?? 0)).toEqual([0, ARMOR.eisen[1], ARMOR.eisen[2], ARMOR.eisen[3]]);
    expect(inside(8, 60, 10)[0]!.id).toBe(DIVE_HELMET);
    expect(inside(8, 60, 10)[STAND_HAND]!.id).toBe(TOOLS.schwert[2]);
    expect(p.goals.has('umziehen')).toBe(true);
  });

  it('ändert mit einem Stock die Haltung, der Stock bleibt', () => {
    const { s, p, world, hold, use } = setup();
    place(s);
    hold(STICK, 2);
    for (let i = 0; i < 6; i++) use(8, 61, 10);
    expect(exhibitAt(world, 8, 61, 10)!.turn).toBe(1);
    expect(p.inventory.count(STICK)).toBe(2);
  });

  it('beide Hälften gehören zusammen, abgebaut fällt genau ein Ständer mit allem', () => {
    for (const half of [60, 61]) {
      const { s, world, hold, use, lying } = setup();
      place(s, 2);
      hold(ARMOR.lumit[1]);
      use(8, 60, 10);
      hold(0);
      s.handle({ t: 'startBreak', x: 8, y: half, z: 10 }, 1);
      for (let i = 0; i < 60; i++) s.tick();
      s.handle({ t: 'breakBlock', seq: 1, x: 8, y: half, z: 10 }, 1);
      expect([world.getBlock(8, 60, 10), world.getBlock(8, 61, 10)]).toEqual([AIR, AIR]);
      expect(lying(STAND[0]) + s.players.get(1)!.inventory.count(STAND[0])).toBe(1);
      expect(lying(ARMOR.lumit[1]) + s.players.get(1)!.inventory.count(ARMOR.lumit[1])).toBe(1);
    }
  });
});

describe('Ausstellung speichern und nachbauen', () => {
  it('Inhalt, Drehung und Haltung überstehen das Speichern', () => {
    const { s, world, hold, use } = setup();
    s.setBlock(8, 60, 10, FRAME[4]);
    hold(TOOLS.schwert[3], 1, { damage: 3, runes: [[0, 2]] });
    use(8, 60, 10);
    use(8, 60, 10);
    const d = decodeColumnFull(encodeColumn(world.getColumn(0, 0)!));
    const be = d.blockEntities.find((e) => e.type === 'rahmen')!;
    expect(be).toMatchObject({ turn: 1, items: [{ id: TOOLS.schwert[3], damage: 3, runes: [[0, 2]] }] });
  });

  it('Baupläne drehen Rahmen und Ständer mit und zählen den Ständer einmal', () => {
    const { s, world } = setup();
    s.setBlock(8, 60, 12, OAK_PLANKS);
    s.setBlock(8, 60, 11, FRAME[0]);
    s.placing = true;
    s.setBlock(9, 60, 11, STAND[0]);
    s.setBlock(9, 61, 11, STAND[4]);
    s.placing = false;
    const plan = captureBlueprint((x, y, z) => world.getBlock(x, y, z), { x: 8, y: 60, z: 11 }, { x: 9, y: 61, z: 12 }, 'Schau');
    if (typeof plan === 'string') throw new Error(plan);
    expect(blueprintCost(plan).get(STAND[0])).toBe(1);
    const turned = rotateBlueprint(plan, 1);
    expect([...turned.cells]).toContain(FRAME[1]);
    expect([...turned.cells]).toContain(STAND[1]);
    expect([...turned.cells]).toContain(STAND[5]);
  });
});
