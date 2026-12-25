import { describe, expect, it } from 'vitest';
import {
  AIR,
  CARROTS,
  COBBLESTONE,
  DIRT,
  EMBER_GLASS,
  FARMLAND,
  GRASS,
  isLava,
  isWater,
  LAVA,
  OAK_LEAVES,
  OAK_LOG,
  PUMPKIN,
  PUMPKIN_STEM,
  REED,
  SAPLINGS,
  STONE,
  TALL_GRASS,
  WATER,
  WHEAT,
} from '../src/registry/blocks';
import { BUCKET, COMPOST, getItem, HOES, LAVA_BUCKET, WATER_BUCKET, WHEAT_ITEM, WHEAT_SEEDS } from '../src/registry/items';
import { blockDrops, isLeaves } from '../src/registry/mining';
import { growCrop, growSapling, randomTick, TILLED_TICKS } from '../src/sim/randomTicks';
import { Sim } from '../src/sim/Sim';
import type { PlaceHit } from '../src/sim/placement';
import { makeWorld } from './helpers';

function setup() {
  const { world, light } = makeWorld(1, (_x, y) => (y < 59 ? STONE : y === 59 ? DIRT : y === 60 ? GRASS : AIR));
  const s = new Sim({ world, light, time: 6000, dayLengthTicks: 24000, mode: 'survival', seed: 3, spawnMobs: false });
  const p = s.addPlayer(1);
  [p.x, p.y, p.z] = [0.5, 61, 0.5];
  return { s, p, world };
}
const top = (x: number, y: number, z: number): PlaceHit => ({ x, y, z, nx: 0, ny: 1, nz: 0, hx: 0.5, hy: 1, hz: 0.5 });
const run = (s: Sim, n: number) => {
  for (let i = 0; i < n; i++) s.tick();
};

describe('Feld', () => {
  it('Hacke → Acker → Saat → Kompost → Ernte mit Weizen und Samen', () => {
    const { s, p, world } = setup();
    p.inventory.main.slots[0] = { id: HOES[1], count: 1 };
    p.inventory.main.slots[1] = { id: WHEAT_SEEDS, count: 3 };
    p.inventory.main.slots[2] = { id: COMPOST, count: 30 };
    s.handle({ t: 'useItem', hit: top(2, 60, 0) });
    expect(FARMLAND).toContain(world.getBlock(2, 60, 0));
    expect(p.inventory.main.slots[0]!.damage).toBe(1);
    s.handle({ t: 'selectSlot', slot: 1 });
    s.handle({ t: 'placeBlock', seq: 1, x: 2, y: 61, z: 0, id: WHEAT[0], hit: top(2, 60, 0), yaw: 0 });
    expect(world.getBlock(2, 61, 0)).toBe(WHEAT[0]);
    expect(p.inventory.count(WHEAT_SEEDS)).toBe(2);
    s.handle({ t: 'selectSlot', slot: 2 });
    for (let i = 0; i < 12 && world.getBlock(2, 61, 0) !== WHEAT[7]; i++) s.handle({ t: 'useItem', hit: top(2, 61, 0) });
    expect(world.getBlock(2, 61, 0)).toBe(WHEAT[7]);
    s.handle({ t: 'startBreak', x: 2, y: 61, z: 0 });
    s.handle({ t: 'breakBlock', seq: 2, x: 2, y: 61, z: 0 });
    run(s, 40);
    expect(p.inventory.count(WHEAT_ITEM) + s.serializeItems().filter((i) => i.item.id === WHEAT_ITEM).length).toBeGreaterThan(0);
    expect(p.goals.has('acker')).toBe(true);
  });

  it('unreif gibt es nur Saatgut; Saat hält nicht auf Stein', () => {
    expect(blockDrops(WHEAT[3], null, Math.random).every((d) => d.id === WHEAT_SEEDS)).toBe(true);
    const { s, p, world } = setup();
    s.setBlock(2, 60, 0, STONE);
    p.inventory.main.slots[0] = { id: WHEAT_SEEDS, count: 3 };
    s.handle({ t: 'placeBlock', seq: 1, x: 2, y: 61, z: 0, id: WHEAT[0], hit: top(2, 60, 0), yaw: 0 });
    expect(world.getBlock(2, 61, 0)).toBe(AIR);
    expect(p.inventory.count(WHEAT_SEEDS)).toBe(3);
  });

  it('Wasser macht Acker feucht, ohne Wasser wird leerer Acker zu Erde', () => {
    const { s, world } = setup();
    s.setBlock(5, 60, 5, FARMLAND[0]);
    s.setBlock(-6, 60, -6, FARMLAND[0]);
    s.setBlock(7, 60, 5, WATER);
    randomTick(s, 5, 60, 5, FARMLAND[0]);
    randomTick(s, -6, 60, -6, FARMLAND[0]);
    expect(world.getBlock(5, 60, 5)).toBe(FARMLAND[1]);
    expect(world.getBlock(-6, 60, -6)).toBe(DIRT);
  });

  it('frisch gehackt bleibt der Acker anderthalb Minuten lang sicher', () => {
    const { s, p, world } = setup();
    s.setBlock(1, 60, 1, GRASS);
    p.inventory.main.slots[0] = { id: HOES[1], count: 1 };
    s.handle({ t: 'useItem', hit: top(1, 60, 1) });
    expect(world.getBlock(1, 60, 1)).toBe(FARMLAND[0]);
    s.tickCount += TILLED_TICKS - 1;
    for (let i = 0; i < 50; i++) randomTick(s, 1, 60, 1, FARMLAND[0]);
    expect(world.getBlock(1, 60, 1)).toBe(FARMLAND[0]);
    s.tickCount += 2;
    randomTick(s, 1, 60, 1, FARMLAND[0]);
    expect(world.getBlock(1, 60, 1)).toBe(DIRT);
  });

  it('Kürbisranke trägt daneben einen Kürbis, Karotten wachsen in vier Stufen', () => {
    const { s, world } = setup();
    for (let x = 3; x < 8; x++) for (let z = 3; z < 8; z++) s.setBlock(x, 60, z, FARMLAND[1]);
    s.setBlock(5, 61, 5, PUMPKIN_STEM[3]);
    for (let i = 0; i < 40; i++) growCrop(s, 5, 61, 5, 1);
    expect([[4, 5], [6, 5], [5, 4], [5, 6]].some(([x, z]) => world.getBlock(x, 61, z) === PUMPKIN)).toBe(true);
    s.setBlock(3, 61, 3, CARROTS[0]);
    growCrop(s, 3, 61, 3, 9);
    expect(world.getBlock(3, 61, 3)).toBe(CARROTS[3]);
  });

  it('hohe Sprünge zertrampeln den Acker', () => {
    const { s, p, world } = setup();
    s.setBlock(0, 60, 0, FARMLAND[1]);
    s.setBlock(0, 61, 0, WHEAT[2]);
    s.handle({ t: 'playerState', x: 0.5, y: 60.94, z: 0.5, yaw: 0, pitch: 0, inWater: false, eyesInWater: false, sprinting: false, jumped: false, landedFrom: 2.9 });
    expect(world.getBlock(0, 60, 0)).toBe(DIRT);
    expect(world.getBlock(0, 61, 0)).toBe(AIR);
    expect(p.health).toBe(20);
  });

  it('Samen gibt es aus hohem Gras', () => {
    let seeds = 0;
    for (let i = 0; i < 400; i++) seeds += blockDrops(TALL_GRASS, null, Math.random).filter((d) => d.id === WHEAT_SEEDS).length;
    expect(seeds).toBeGreaterThan(15);
    expect(seeds).toBeLessThan(150);
  });
});

describe('Lebende Welt', () => {
  it('jeder Setzling wird zu einem Baum mit Stamm und Laub', () => {
    for (const id of SAPLINGS) {
      const { s, world } = setup();
      s.setBlock(0, 61, 0, id);
      let ok = false;
      for (let i = 0; i < 30 && !ok; i++) ok = growSapling(s, 0, 61, 0);
      expect(ok).toBe(true);
      let leaves = 0;
      for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) for (let y = 62; y < 80; y++) if (isLeaves(world.getBlock(x, y, z))) leaves++;
      expect(leaves).toBeGreaterThan(10);
      expect(getItem(world.getBlock(0, 61, 0))!.key).toMatch(/stamm|holz/);
    }
  });

  it('Laub zerfällt ohne Stamm, mit Stamm bleibt es', () => {
    const { s, world } = setup();
    s.setBlock(0, 65, 0, OAK_LEAVES);
    s.setBlock(8, 65, 8, OAK_LOG);
    s.setBlock(9, 65, 8, OAK_LEAVES);
    for (let i = 0; i < 40; i++) for (const [x, z] of [[0, 0], [9, 8]]) if (isLeaves(world.getBlock(x, 65, z))) randomTick(s, x, 65, z, world.getBlock(x, 65, z));
    expect(world.getBlock(0, 65, 0)).toBe(AIR);
    expect(isLeaves(world.getBlock(9, 65, 8))).toBe(true);
  });

  it('Gras breitet sich aus und stirbt unter festen Blöcken, Schilf wächst höchstens drei hoch', () => {
    const { s, world } = setup();
    s.setBlock(3, 60, 3, DIRT);
    for (let i = 0; i < 400; i++) randomTick(s, 4, 60, 3, GRASS);
    expect(world.getBlock(3, 60, 3)).toBe(GRASS);
    s.setBlock(-5, 61, 0, STONE);
    randomTick(s, -5, 60, 0, GRASS);
    expect(world.getBlock(-5, 60, 0)).toBe(DIRT);
    s.setBlock(6, 60, 0, WATER);
    s.setBlock(5, 61, 0, REED);
    for (let i = 0; i < 300; i++) for (let y = 61; y < 66; y++) if (world.getBlock(5, y, 0) === REED) randomTick(s, 5, y, 0, REED);
    expect([61, 62, 63, 64].map((y) => world.getBlock(5, y, 0) === REED)).toEqual([true, true, true, false]);
  });
});

describe('Flüssigkeiten und Eimer', () => {
  it('Eimer schöpft die Quelle und giesst sie wieder aus', () => {
    const { s, p, world } = setup();
    s.setBlock(2, 60, 0, WATER);
    p.inventory.main.slots[0] = { id: BUCKET, count: 2 };
    s.handle({ t: 'useItem', hit: top(2, 60, 0) });
    expect(world.getBlock(2, 60, 0)).toBe(AIR);
    expect(p.inventory.count(WATER_BUCKET)).toBe(1);
    expect(p.inventory.count(BUCKET)).toBe(1);
    const slot = p.inventory.main.slots.findIndex((i) => i?.id === WATER_BUCKET);
    s.handle({ t: 'selectSlot', slot });
    s.handle({ t: 'useItem', hit: top(-2, 60, 0) });
    expect(world.getBlock(-2, 61, 0)).toBe(WATER);
    run(s, 60);
    expect(isWater(world.getBlock(-3, 61, 0))).toBe(true);
    expect(p.inventory.count(BUCKET)).toBe(2);
  });

  it('Lava fliesst langsam und weniger weit; mit Wasser entsteht Glutglas bzw. Bruchstein', () => {
    const { s, world } = setup();
    s.setBlock(0, 61, 8, LAVA);
    run(s, 25);
    expect(isLava(world.getBlock(3, 61, 8))).toBe(false);
    run(s, 300);
    expect(isLava(world.getBlock(2, 61, 8))).toBe(true);
    expect(isLava(world.getBlock(7, 61, 8))).toBe(false);
    s.setBlock(0, 62, 8, WATER); // auf die Quelle
    run(s, 40);
    expect(world.getBlock(0, 61, 8)).toBe(EMBER_GLASS);
    const b = setup();
    b.s.setBlock(0, 61, 8, LAVA);
    run(b.s, 200);
    b.s.setBlock(4, 61, 8, WATER);
    run(b.s, 120);
    let cobble = 0;
    for (let x = -6; x < 8; x++) for (let z = 2; z < 14; z++) if (b.world.getBlock(x, 61, z) === COBBLESTONE) cobble++;
    expect(cobble).toBeGreaterThan(0);
  });

  it('Lava verbrennt Spieler und Items, Wasser löscht', () => {
    const { s, p } = setup();
    const lava = (inLava: boolean, inWater = false) => s.handle({ t: 'playerState', x: 0.5, y: 61, z: 0.5, yaw: 0, pitch: 0, inWater, eyesInWater: false, inLava, sprinting: false, jumped: false, landedFrom: 0 });
    lava(true);
    run(s, 12);
    expect(p.health).toBeLessThan(20);
    expect(p.fire).toBeGreaterThan(0);
    lava(false, true);
    run(s, 2);
    expect(p.fire).toBe(0);
    s.setBlock(4, 60, 4, LAVA);
    s.spawnItem({ id: STONE, count: 1 }, 4.5, 60.6, 4.5, false);
    run(s, 40);
    expect(s.items.size).toBe(0);
    expect(getItem(LAVA_BUCKET)!.fuel).toBeGreaterThan(10000);
  });
});
