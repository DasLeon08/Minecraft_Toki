import { describe, expect, it } from 'vitest';
import { ObjKind } from '../src/entity/objects';
import { MobType } from '../src/mobs/registry';
import { spawnWater } from '../src/mobs/water';
import { BoatBody } from '../src/physics/boat';
import { AIR, isWater, LILY_PAD, STONE, WATER } from '../src/registry/blocks';
import { BOAT, COOKED_SILBERLING, FISHING_ROD, getItem, RAW_SILBERLING } from '../src/registry/items';
import { rollFind } from '../src/sim/fishing';
import type { PlaceHit } from '../src/sim/placement';
import type { ServerEvent } from '../src/sim/protocol';
import { Sim } from '../src/sim/Sim';
import { Rng } from '../src/util/hash';
import { makeWorld } from './helpers';

const LEVEL = 60; // oberste Wasserschicht
/** See mit Ufer ab x ≥ 8. */
function lake(seed = 5) {
  const { world, light } = makeWorld(2, (x, y) => (y < 50 ? STONE : x >= 8 ? (y <= LEVEL ? STONE : AIR) : y <= LEVEL ? WATER : AIR));
  const s = new Sim({ world, light, time: 6000, dayLengthTicks: 24000, mode: 'survival', seed, spawnMobs: false });
  const p = s.addPlayer(1);
  [p.x, p.y, p.z] = [9.5, LEVEL + 1, 0.5];
  const events: ServerEvent[] = [];
  s.onEvent((e) => events.push(e));
  return { s, p, world, events };
}
const run = (s: Sim, n: number): void => {
  for (let i = 0; i < n; i++) s.tick();
};
const waterHit = (x: number, z: number): PlaceHit => ({ x, y: LEVEL, z, nx: 0, ny: 1, nz: 0, hx: 0.5, hy: 0.875, hz: 0.5 });

describe('Kahn', () => {
  it('schwimmt auf der Oberfläche, ob von oben fallen gelassen oder von unten', () => {
    const { world } = lake();
    for (const y of [LEVEL + 6, LEVEL - 5]) {
      const b = new BoatBody();
      b.place(0, y, 0, 0);
      for (let i = 0; i < 200; i++) b.tick(world, { forward: 0, turn: 0 });
      expect(b.onWater).toBe(true);
      expect(b.y).toBeGreaterThan(LEVEL + 0.55);
      expect(b.y).toBeLessThan(LEVEL + 0.9);
      expect(Math.abs(b.vy)).toBeLessThan(0.01);
    }
  });

  it('fährt mit dem Ruder vorwärts, dreht und strandet am Ufer', () => {
    const { world } = lake();
    const b = new BoatBody();
    b.place(-20, LEVEL + 0.7, 0, 0); // Blick nach Norden
    for (let i = 0; i < 40; i++) b.tick(world, { forward: 1, turn: 0 });
    expect(b.z).toBeLessThan(-8);
    expect(Math.hypot(b.vx, b.vz)).toBeGreaterThan(0.3);
    const yaw = b.yaw;
    for (let i = 0; i < 20; i++) b.tick(world, { forward: 0, turn: 1 });
    expect(b.yaw).toBeLessThan(yaw - 0.5); // nach rechts
    b.place(0, LEVEL + 0.7, 0, -Math.PI / 2); // Blick nach Osten zum Ufer
    for (let i = 0; i < 120; i++) b.tick(world, { forward: 1, turn: 0 });
    expect(b.x).toBeLessThan(8 - 0.6);
    expect(b.x).toBeGreaterThan(6.5);
  });

  it('zu Wasser lassen, einsteigen, steuern, aussteigen, zerlegen', () => {
    const { s, p, events } = lake();
    p.inventory.main.slots[0] = { id: BOAT, count: 1 };
    s.handle({ t: 'useItem', hit: waterHit(6, 0) });
    expect(p.held()).toBeNull();
    const m = [...s.mobs.list.values()][0];
    expect(m.def.type).toBe(MobType.Kahn);
    run(s, 10);
    s.handle({ t: 'useMob', mob: m.id });
    expect([p.vehicle, m.riders[0]]).toEqual([m.id, p.id]);
    expect(p.goals.has('kahn')).toBe(true);
    expect(events.some((e) => e.t === 'ride' && e.mob === m.id)).toBe(true);
    // Die Lage kommt vom Client
    const state = { t: 'playerState', yaw: 0, pitch: 0, inWater: false, eyesInWater: false, sprinting: false, jumped: false, landedFrom: 9 } as const;
    s.handle({ ...state, x: 5, y: m.y + 0.1, z: 0, ride: [5, m.y, 0, 1.2] });
    expect([m.x, m.yaw]).toEqual([5, 1.2]);
    // Unsinnige Werte werden ignoriert
    s.handle({ ...state, x: 5, y: m.y, z: 0, ride: [900, 3, 0, 0] });
    s.handle({ ...state, x: 5, y: m.y, z: 0, ride: [Number.NaN, 3, 0, 0] });
    expect(m.x).toBe(5);
    expect(p.health).toBe(20);
    run(s, 5);
    s.handle({ t: 'dismount' });
    expect([p.vehicle, m.riders[0]]).toEqual([0, 0]);
    expect(p.y).toBeGreaterThan(LEVEL + 0.5);
    p.lastAttack = -100;
    for (let i = 0; i < 12 && s.mobs.list.size; i++) {
      s.handle({ t: 'attack', mob: m.id });
      run(s, 11);
    }
    expect(s.mobs.list.size).toBe(0);
    // Liegt am Boden oder wurde schon aufgesammelt
    expect([...s.items.values()].filter((e) => e.item.id === BOAT).length + p.inventory.count(BOAT)).toBe(1);
  });

  it('bricht durch Seerosen', () => {
    const { s } = lake();
    s.setBlock(0, LEVEL + 1, 0, LILY_PAD);
    s.mobs.add(MobType.Kahn, 1.2, LEVEL + 0.7, 0.5);
    run(s, 3);
    expect(s.world.getBlock(0, LEVEL + 1, 0)).toBe(AIR);
  });

  it('hat zwei Plätze; Tod und Verlassen machen sie frei', () => {
    const { s, p } = lake();
    const [q, r] = [s.addPlayer(2), s.addPlayer(3)];
    const m = s.mobs.add(MobType.Kahn, 5, LEVEL + 0.7, 0);
    for (const k of [p, q, r]) {
      [k.x, k.y, k.z] = [6, LEVEL + 1, 0];
      s.handle({ t: 'useMob', mob: m.id }, k.id);
    }
    expect([...m.riders]).toEqual([1, 2]);
    expect(r.vehicle).toBe(0);
    s.hurtPlayer(p, 99, 'mob');
    expect(m.riders[0]).toBe(0);
    s.removePlayer(2);
    run(s, 2);
    expect(m.riders.every((v) => !v)).toBe(true);
  });

  it('übersteht Speichern und Laden', () => {
    const { s } = lake();
    s.mobs.add(MobType.Kahn, 5, LEVEL + 0.7, 0, { yaw: 1 });
    const data = JSON.parse(JSON.stringify(s.mobs.serialize()));
    const b = lake().s;
    b.mobs.load(data);
    expect([...b.mobs.list.values()].map((m) => [m.def.type, m.yaw])).toEqual([[MobType.Kahn, 1]]);
  });
});

describe('Wassertiere', () => {
  it('entstehen nur im Wasser, bleiben darin und sind begrenzt', () => {
    const { s, p } = lake();
    [p.x, p.y, p.z] = [-8.5, LEVEL + 1, 0.5];
    p.mode = 'creative';
    for (let i = 0; i < 4000; i++) {
      s.tickCount = i * 30;
      spawnWater(s, 12);
    }
    expect(s.mobs.list.size).toBeGreaterThan(5);
    expect(s.mobs.list.size).toBeLessThanOrEqual(12);
    s.tickCount = 1;
    for (let i = 0; i < 600; i++) {
      s.tick();
      for (const m of s.mobs.list.values()) expect(isWater(s.world.getBlock(Math.floor(m.x), Math.floor(m.y + m.height / 2), Math.floor(m.z)))).toBe(true);
    }
  });

  it('Silberling an Land zappelt und geht ein, die Beute ist Fisch', () => {
    const { s } = lake();
    s.mobs.add(MobType.Silberling, 12.5, LEVEL + 1, 0.5);
    run(s, 400);
    expect(s.mobs.list.size).toBe(0);
    expect([...s.items.values()].map((e) => e.item.id)).toEqual([RAW_SILBERLING]);
  });

  it('Glimmqualle brennt bei Berührung, aber nicht ständig', () => {
    const { s, p } = lake();
    const m = s.mobs.add(MobType.Glimmqualle, 0.5, 55, 0.5);
    [p.x, p.y, p.z] = [m.x, m.y - 0.5, m.z];
    run(s, 2);
    expect(p.health).toBeLessThan(20);
    const h = p.health;
    p.x = m.x;
    run(s, 5);
    expect(p.health).toBe(h);
  });
});

describe('Angeln', () => {
  const ready = () => {
    const l = lake();
    l.p.inventory.main.slots[0] = { id: FISHING_ROD, count: 1 };
    [l.p.x, l.p.y, l.p.z] = [8.8, LEVEL + 1, 0.5];
    l.p.yaw = Math.PI / 2; // Blick nach Westen aufs Wasser
    run(l.s, 5);
    return l;
  };

  it('Schwimmer landet auf dem Wasser, nach dem Biss gibt es einen Fang samt Erfahrung', () => {
    const { s, p } = ready();
    s.handle({ t: 'useRod' });
    const o = s.objects.list.get(p.bobber)!;
    expect(o.kind).toBe(ObjKind.Bobber);
    run(s, 60);
    expect(Math.abs(o.y - LEVEL - 0.8)).toBeLessThan(0.2);
    let ticks = 0;
    while (o.punch === 0 && ticks++ < 900) s.tick();
    expect(o.punch).toBeGreaterThan(0);
    s.handle({ t: 'useRod' });
    expect(p.bobber).toBe(0);
    expect(p.goals.has('angeln')).toBe(true);
    expect(p.held()?.damage).toBe(1);
    run(s, 60);
    expect(p.inventory.main.slots.filter(Boolean).length + s.items.size).toBeGreaterThan(1);
    expect(p.xpPoints).toBeGreaterThan(0);
  });

  it('jeder Fang kommt beim Angler an, auch wenn er kurz vor dem Ufer ins Wasser fällt', () => {
    const { s, p } = ready();
    for (let k = 0; k < 60; k++) {
      p.inventory.main.slots.fill(null);
      p.inventory.main.slots[0] = { id: FISHING_ROD, count: 1 };
      run(s, 5);
      [p.x, p.pitch] = [9.5 + (k % 3) * 0.3, -0.05 - (k % 7) * 0.05];
      s.handle({ t: 'useRod' });
      const o = s.objects.list.get(p.bobber)!;
      run(s, 40);
      o.punch = 5; // Biss
      s.handle({ t: 'useRod' });
      run(s, 120);
      expect(p.inventory.main.slots.filter(Boolean).length, `Wurf ${k}, Schwimmer bei ${o.x.toFixed(1)}`).toBeGreaterThan(1);
    }
  });

  it('zu früh eingeholt gibt nichts; Wegwechseln des Items holt die Schnur ein', () => {
    const { s, p } = ready();
    s.handle({ t: 'useRod' });
    run(s, 30);
    s.handle({ t: 'useRod' });
    expect([p.goals.has('angeln'), s.items.size, p.held()?.damage]).toEqual([false, 0, undefined]);
    run(s, 5);
    s.handle({ t: 'useRod' });
    run(s, 10);
    s.handle({ t: 'selectSlot', slot: 3 });
    run(s, 2);
    expect([p.bobber, s.objects.list.size]).toEqual([0, 0]);
  });

  it('zieht Kreaturen heran', () => {
    const { s, p } = ready();
    const m = s.mobs.add(MobType.Grunzel, 13.5, LEVEL + 1, 0.5);
    p.yaw = -Math.PI / 2;
    p.pitch = -0.45;
    s.handle({ t: 'useRod' });
    for (let i = 0; i < 40 && !s.objects.list.get(p.bobber)?.data; i++) s.tick();
    expect(s.objects.list.get(p.bobber)?.data).toBe(m.id);
    const x = m.x;
    run(s, 5);
    s.handle({ t: 'useRod' });
    run(s, 8);
    expect(m.x).toBeLessThan(x - 0.3);
  });

  it('Fang: meist Fisch, immer gültige Items', () => {
    const rng = new Rng(9);
    let fish = 0;
    for (let i = 0; i < 2000; i++) {
      const c = rollFind(() => rng.next());
      if (!c) {
        fish++; // ein Fisch, die Art hängt vom Ort ab
        continue;
      }
      expect(getItem(c.id)).toBeDefined();
      expect(c.count).toBeGreaterThan(0);
    }
    expect(fish / 2000).toBeGreaterThan(0.75);
    expect(getItem(COOKED_SILBERLING)?.food?.hunger).toBe(5);
  });
});
