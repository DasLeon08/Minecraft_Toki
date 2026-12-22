import { describe, expect, it } from 'vitest';
import { Biome } from '../src/gen/biomes';
import type { WorldGenerator } from '../src/gen/generator';
import { AIR, GRASS, LANTERN, MOTH_GLASS, SAND, SANDSTONE, SPAWNER, STAR_LENS, STONE } from '../src/registry/blocks';
import { BERRIES, BOTTLE, TOOLS } from '../src/registry/items';
import { MobType } from '../src/mobs/registry';
import type { ServerEvent } from '../src/sim/protocol';
import { Sim } from '../src/sim/Sim';
import { makeWorld } from './helpers';

const Y = 61;
function setup(opts: { biome?: Biome; time?: number; spawn?: boolean; radius?: number; ground?: number } = {}) {
  const ground = opts.ground ?? GRASS;
  const { world, light } = makeWorld(opts.radius ?? 2, (_x, y) => (y < 60 ? STONE : y === 60 ? ground : AIR));
  const generator = opts.biome === undefined ? undefined : ({ version: 4, seed: 1, sample: () => ({ height: 60, biome: opts.biome!, continentalness: 0 }) } as unknown as WorldGenerator);
  const s = new Sim({ world, light, time: opts.time ?? 6000, dayLengthTicks: 24000, mode: 'survival', seed: 4, spawnMobs: opts.spawn ?? false, generator });
  const p = s.addPlayer(1);
  [p.x, p.y, p.z, p.onGround] = [0.5, Y, 2.5, true];
  const events: ServerEvent[] = [];
  s.onEvent((e) => events.push(e));
  return { s, p, world, events };
}
const run = (s: Sim, n: number): void => {
  for (let i = 0; i < n; i++) s.tick();
};
const give = (p: ReturnType<typeof setup>['p'], id: number, count: number): void => {
  p.inventory.main.slots[p.selected] = { id, count };
};

describe('Moosfuchs', () => {
  function tame() {
    const t = setup();
    const m = t.s.mobs.add(MobType.Moosfuchs, 2.5, Y, 2.5);
    give(t.p, BERRIES, 64);
    for (let i = 0; i < 40 && m.variant === 0; i++) t.s.handle({ t: 'useMob', mob: m.id });
    expect(m.variant).toBe(1);
    return { ...t, m };
  }

  it('ist scheu, lässt sich mit Beeren locken und zähmen', () => {
    const { s, p } = setup();
    const m = s.mobs.add(MobType.Moosfuchs, 5.5, Y, 2.5);
    run(s, 60);
    expect(Math.hypot(m.x - p.x, m.z - p.z)).toBeGreaterThan(6);
    [m.x, m.z] = [7.5, 2.5];
    m.path = null;
    give(p, BERRIES, 5);
    run(s, 80);
    expect(Math.hypot(m.x - p.x, m.z - p.z)).toBeLessThan(3.4);
    const t = tame();
    expect(t.p.goals.has('fuchs')).toBe(true);
    expect(t.m.health).toBe(20);
    expect(t.p.held()!.count).toBeLessThan(64);
  });

  it('folgt, sitzt auf Zuruf und holt weite Wege auf', () => {
    const { s, p, m } = tame();
    give(p, STONE, 1);
    p.x = 14.5;
    run(s, 120);
    expect(Math.hypot(m.x - p.x, m.z - p.z)).toBeLessThan(5);
    s.handle({ t: 'useMob', mob: m.id });
    expect(m.sitting).toBe(true);
    p.x = -12.5;
    run(s, 80);
    expect(Math.hypot(m.x - p.x, m.z - p.z)).toBeGreaterThan(20);
    [m.x, m.z] = [p.x + 1.5, p.z];
    s.handle({ t: 'useMob', mob: m.id });
    expect(m.sitting).toBe(false);
    [m.x, m.z] = [22.5, 22.5];
    run(s, 25);
    expect(Math.hypot(m.x - p.x, m.z - p.z)).toBeLessThan(6);
  });

  it('kämpft gegen das, was der Spieler angreift, und nimmt von Spielern keinen Schaden', () => {
    const { s, p, m } = tame();
    const foe = s.mobs.add(MobType.Moderling, 4.5, Y, 6.5);
    give(p, TOOLS.schwert[2], 1);
    expect(s.mobs.hurt(m, 5, p)).toBe(false);
    s.mobs.hurt(foe, 1, p);
    const before = foe.health;
    p.mode = 'creative';
    run(s, 60);
    expect(foe.health).toBeLessThan(before);
    p.mode = 'survival';
  });

  it('bleibt nach dem Laden gezähmt und folgt wieder; bei mehreren Personen dem, der ruft', () => {
    const { s, m } = tame();
    m.sitting = true;
    m.health = 13;
    const saved = JSON.parse(JSON.stringify(s.mobs.serialize()));
    const t = setup();
    const q = t.s.addPlayer(2);
    [q.x, q.y, q.z] = [3.5, Y, 2.5];
    t.s.mobs.load(saved);
    const f = [...t.s.mobs.list.values()].find((k) => k.def.type === MobType.Moosfuchs)!;
    expect([f.variant, f.sitting, f.health, f.owner]).toEqual([1, true, 13, 0]);
    [f.x, f.z] = [2.5, 2.5];
    t.s.handle({ t: 'useMob', mob: f.id }, 2);
    expect([f.owner, f.sitting]).toEqual([2, false]);
    t.s.handle({ t: 'useMob', mob: f.id }, 1);
    expect(f.owner).toBe(2);
    expect(t.events.some((e) => e.t === 'notice')).toBe(true);
  });

  it('zwei gezähmte Füchse bekommen gezähmten Nachwuchs', () => {
    const { s, p, m } = tame();
    const n = s.mobs.add(MobType.Moosfuchs, 3.5, Y, 3.5, { variant: 1, owner: p.id, health: 20 });
    m.health = 20;
    m.age = n.age = 0;
    m.love = n.love = 0;
    for (const k of [m, n]) {
      [k.x, k.z] = [2.5, 2.5];
      s.handle({ t: 'useMob', mob: k.id });
    }
    run(s, 200);
    const child = [...s.mobs.list.values()].find((k) => k.baby);
    expect([child?.def.type, child?.variant, child?.owner]).toEqual([MobType.Moosfuchs, 1, p.id]);
  });
});

describe('Neue Gegner', () => {
  it('Sandläufer schlägt zu und weicht danach zurück', () => {
    const { s, p } = setup({ time: 18000 });
    const m = s.mobs.add(MobType.Sandlaeufer, 8.5, Y, 2.5);
    let hits = 0;
    let away = 0;
    let last = p.health;
    for (let i = 0; i < 400 && hits < 2; i++) {
      s.tick();
      if (p.health < last) hits++;
      last = p.health;
      p.health = last = 20;
      if (hits === 1) away = Math.max(away, Math.hypot(m.x - p.x, m.z - p.z));
    }
    expect(hits).toBe(2);
    expect(away).toBeGreaterThan(3);
  });

  it('Schlickling liegt flach, erhebt sich erst in der Nähe und bremst mit seinen Treffern', () => {
    const { s, p } = setup({ time: 18000 });
    const m = s.mobs.add(MobType.Schlickling, 11.5, Y, 2.5, { grazing: 5000 });
    run(s, 60);
    expect(m.grazing).toBeGreaterThan(0);
    p.x = 7.5;
    for (let i = 0; i < 300 && !p.slow; i++) s.tick();
    expect(m.grazing).toBe(0);
    expect(p.slow).toBeGreaterThan(0);
  });

  it('erscheinen nur in ihrem Biom', () => {
    const kinds = (biome: Biome, ground: number): Set<MobType> => {
      const { s, p } = setup({ biome, time: 18000, spawn: true, radius: 5, ground });
      p.mode = 'creative';
      for (let i = 0; i < 1600; i++) {
        s.time = 18000;
        s.tick();
      }
      return new Set([...s.mobs.list.values()].map((m) => m.def.type));
    };
    const desert = kinds(Biome.Desert, SAND);
    const swamp = kinds(Biome.Swamp, GRASS);
    const plains = kinds(Biome.Plains, GRASS);
    expect([desert.has(MobType.Sandlaeufer), desert.has(MobType.Schlickling)]).toEqual([true, false]);
    expect([swamp.has(MobType.Schlickling), swamp.has(MobType.Sandlaeufer)]).toEqual([true, false]);
    expect([plains.has(MobType.Schlickling), plains.has(MobType.Sandlaeufer), plains.has(MobType.Moosfuchs)]).toEqual([false, false, false]);
    expect([swamp.has(MobType.Glutfalter), desert.has(MobType.Glutfalter)]).toEqual([true, false]);
  }, 30000);

  it('Brutstein auf Sandstein ruft Sandläufer', () => {
    const { s } = setup({ time: 18000 });
    s.setBlock(3, Y - 1, 3, SANDSTONE);
    s.setBlock(3, Y, 3, SPAWNER);
    run(s, 900);
    const types = new Set([...s.mobs.list.values()].map((m) => m.def.type));
    expect([...types]).toEqual([MobType.Sandlaeufer]);
  });
});

describe('Glutfalter und Sternenlinse', () => {
  it('fliegt frei, sammelt sich am Licht und verlöscht am Morgen', () => {
    const { s } = setup({ time: 18000 });
    s.setBlock(8, Y, 8, LANTERN);
    const m = s.mobs.add(MobType.Glutfalter, 2.5, Y + 2, 2.5);
    let near = 0;
    for (let i = 0; i < 1200; i++) {
      s.time = 18000;
      s.tick();
      expect(m.y).toBeGreaterThanOrEqual(Y);
      expect(m.y).toBeLessThan(Y + 9);
      if (i > 600 && Math.hypot(m.x - 8.5, m.z - 8.5) < 5) near++;
    }
    expect(near).toBeGreaterThan(360);
    s.time = 24000;
    run(s, 120);
    expect(s.mobs.list.has(m.id)).toBe(false);
  });

  it('lässt sich mit einer Glasflasche fangen', () => {
    const { s, p } = setup({ time: 18000 });
    const m = s.mobs.add(MobType.Glutfalter, 1.5, Y + 1, 2.5);
    give(p, BOTTLE, 2);
    s.handle({ t: 'useMob', mob: m.id });
    expect(s.mobs.list.has(m.id)).toBe(false);
    expect([p.inventory.count(MOTH_GLASS), p.inventory.count(BOTTLE)]).toEqual([1, 1]);
  });

  it('die Linse zeigt nur in klaren Nächten Orte', () => {
    const { s, p, events } = setup({ time: 6000 });
    s.setBlock(1, Y, 1, STAR_LENS[0]);
    s.handle({ t: 'useBlock', x: 1, y: Y, z: 1 });
    expect(events.some((e) => e.t === 'lens')).toBe(false);
    s.time = 18000;
    s.weather = 1;
    s.handle({ t: 'useBlock', x: 1, y: Y, z: 1 });
    expect(events.some((e) => e.t === 'lens')).toBe(false);
    s.weather = 0;
    s.handle({ t: 'useBlock', x: 1, y: Y, z: 1 });
    expect(events.filter((e) => e.t === 'lens')).toEqual([{ t: 'lens', x: 1, y: Y, z: 1 }]);
    expect(p.goals.has('sternwarte')).toBe(true);
  });
});
