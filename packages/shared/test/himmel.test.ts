import { describe, expect, it } from 'vitest';
import { AIR, BRICKS, defs, DIRT, GRASS, SAND, STONE } from '../src/registry/blocks';
import { FIND_SPOT, STAR_ROCK } from '../src/registry/blocksNacht';
import { rollFinds } from '../src/registry/finds';
import { FEATHER, getItem, STAR_SHARD, TOOLS } from '../src/registry/items';
import { blockDrops } from '../src/registry/mining';
import { MobType } from '../src/mobs/registry';
import { isValidItem, maxStack } from '../src/registry/items';
import type { ServerEvent } from '../src/sim/protocol';
import { randomTick } from '../src/sim/randomTicks';
import { FALL_TICKS, skyAt, windAt } from '../src/sim/skyEvents';
import { Sim } from '../src/sim/Sim';
import { Rng } from '../src/util/hash';
import { makeWorld } from './helpers';

const DAY = 24000;

function setup(ground = GRASS, time = DAY + 0.75 * DAY) {
  const { world, light } = makeWorld(6, (_x, y) => (y < 59 ? STONE : y === 59 ? ground : AIR));
  const s = new Sim({ world, light, time, dayLengthTicks: DAY, seed: 7 });
  s.mobs.spawning = false;
  const p = s.addPlayer(1, 'survival');
  [p.x, p.y, p.z] = [8.5, 60, 8.5];
  const events: ServerEvent[] = [];
  s.onEvent((e) => events.push(e));
  const run = (n: number): void => {
    for (let i = 0; i < n; i++) s.tick();
  };
  const count = (ids: readonly number[]): number => {
    let n = 0;
    for (const c of world.columns.values()) for (let y = 50; y < 66; y++) for (let i = 0; i < 256; i++) if (ids.includes(c.getBlock(i & 15, y, i >> 4))) n++;
    return n;
  };
  return { s, p, world, events, run, count };
}

describe('Himmelsereignisse', () => {
  it('Fahrplan: fest je Welt, zur richtigen Tageszeit, weder täglich noch nie', () => {
    const days = { fog: new Set<number>(), storm: new Set<number>(), meteors: new Set<number>(), aurora: new Set<number>() };
    for (let t = 0; t < DAY * 200; t += 200) {
      const s = skyAt(42, t, DAY);
      expect(s).toEqual(skyAt(42, t, DAY));
      const f = (t / DAY) % 1;
      if (s.meteors > 0) expect(f > 0.55 && f < 0.93).toBe(true);
      if (s.storm > 0) expect(f > 0.23 && f < 0.46).toBe(true);
      if (s.fog > 0) expect(f > 0.93 || f < 0.13).toBe(true);
      for (const k of Object.keys(days) as (keyof typeof days)[]) {
        expect(s[k]).toBeGreaterThanOrEqual(0);
        expect(s[k]).toBeLessThanOrEqual(1);
        if (s[k] > 0.9) days[k].add(k === 'fog' ? Math.round(t / DAY) : Math.floor(t / DAY));
      }
    }
    for (const [k, [min, max]] of Object.entries({ fog: [30, 72], storm: [45, 90], meteors: [18, 52], aurora: [75, 125] })) {
      const n = days[k as keyof typeof days].size;
      expect(n, k).toBeGreaterThan(min);
      expect(n, k).toBeLessThan(max);
    }
    // Zweite Nacht immer mit Sternschnuppen, am allerersten Morgen kein Nebel
    for (let seed = 0; seed < 50; seed++) {
      expect(skyAt(seed, DAY * 1.7, DAY).meteors).toBe(1);
      expect(skyAt(seed, 100, DAY).fog).toBe(0);
      expect(Math.hypot(...windAt(seed, 9999, DAY))).toBeCloseTo(1);
    }
  });

  it('Sternschnuppennacht: Brocken schlagen abseits ein, graben einen Krater und geben Sternsplitter', () => {
    const { s, p, events, run, count } = setup();
    expect(s.sky.now.meteors).toBe(0);
    run(3000);
    const stars = events.filter((e) => e.t === 'star');
    expect(stars.length).toBeGreaterThanOrEqual(2);
    for (const e of stars) expect(Math.hypot(e.x - p.x, e.z - p.z)).toBeGreaterThan(12);
    run(FALL_TICKS + 2);
    expect(count([STAR_ROCK[0]])).toBeGreaterThanOrEqual(2);
    expect(p.codex.has('h:sternschnuppen')).toBe(true);
    expect(p.health).toBe(20);
    // Glühend mehr als erkaltet, und nur mit Steinspitzhacke
    const rng = new Rng(4);
    const sum = (id: number): number => Array.from({ length: 200 }, () => blockDrops(id, TOOLS.spitzhacke[2], () => rng.next())).flat().filter((d) => d.id === STAR_SHARD).reduce((a, d) => a + d.count, 0);
    expect(sum(STAR_ROCK[0])).toBeGreaterThan(sum(STAR_ROCK[1]) * 2);
    expect(blockDrops(STAR_ROCK[0], TOOLS.spitzhacke[0], () => 0.5)).toEqual([]);
    expect(blockDrops(STAR_ROCK[0], null, () => 0.5)).toEqual([]);
  });

  it('ohne Sprengschäden kein Krater, Gebautes bleibt immer verschont', () => {
    const { s, world, events, run, count } = setup();
    s.setRules({ blastBlocks: false });
    for (let x = -90; x < 100; x += 5) for (let z = -90; z < 100; z += 5) if (world.hasColumn(x >> 4, z >> 4) && x > 0) s.setBlock(x, 60, z, BRICKS);
    const before = count([STONE, GRASS, DIRT]);
    const built = count([BRICKS]);
    s.sky.force = { meteors: 1 };
    run(6000);
    expect(events.some((e) => e.t === 'star')).toBe(true);
    for (const e of events) if (e.t === 'star') expect(e.x).toBeLessThan(2); // rechts davon stehen überall Mauern
    expect(count([BRICKS])).toBe(built);
    expect(count([STONE, GRASS, DIRT])).toBe(before);
    expect(count([STAR_ROCK[0]])).toBeGreaterThan(0);
  });

  it('am Tag erkalten die Brocken', () => {
    const { s, world } = setup(GRASS, 0.25 * DAY);
    s.setBlock(3, 60, 3, STAR_ROCK[0]);
    for (let i = 0; i < 40; i++) randomTick(s, 3, 60, 3, world.getBlock(3, 60, 3));
    expect(world.getBlock(3, 60, 3)).toBe(STAR_ROCK[1]);
  });

  it('Irrlicht: schwebt voraus, wartet auf den Spieler und zeigt am Ende ein Versteck', () => {
    const { s, p, run, count, events } = setup(GRASS, DAY * 3);
    s.sky.force = { fog: 1 };
    const wisp = () => [...s.mobs.list.values()].find((m) => m.def.type === MobType.Irrlicht);
    for (let i = 0; i < 1200 && !wisp(); i += 20) run(20);
    const w = wisp()!;
    expect(w).toBeDefined();
    const start = Math.hypot(w.home![0] - w.x, w.home![2] - w.z);
    expect(start).toBeGreaterThan(25);
    // Wer stehen bleibt, wird nicht zurückgelassen
    [p.x, p.z] = [w.x + 20, w.z];
    run(200);
    expect(Math.hypot(w.home![0] - w.x, w.home![2] - w.z)).toBeGreaterThan(start - 3);
    // Hinterhergehen
    for (let i = 0; i < 4000 && wisp(); i++) {
      const d = Math.hypot(w.x - p.x, w.z - p.z);
      if (d > 4) {
        p.x += ((w.x - p.x) / d) * 0.2;
        p.z += ((w.z - p.z) / d) * 0.2;
      }
      run(1);
      expect(w.y).toBeGreaterThan(59.5);
      expect(w.y).toBeLessThan(66);
    }
    expect(wisp()).toBeUndefined();
    expect(count([FIND_SPOT[0]])).toBe(1);
    expect(p.goals.has('irrlicht')).toBe(true);
    expect(events.some((e) => e.t === 'notice' && e.text.includes('Nebel'))).toBe(true);
    // Nur eines je Morgen
    run(2000);
    expect(wisp()).toBeUndefined();
  });

  it('wer nach dem Irrlicht schlägt, verscheucht es', () => {
    const { s, p, count } = setup(GRASS, DAY * 3);
    s.sky.force = { fog: 1 };
    s.sky.tick();
    const w = s.mobs.add(MobType.Irrlicht, p.x + 1, 61, p.z, { home: [40, 59, 8] });
    s.handle({ t: 'attack', mob: w.id }, 1);
    expect(s.mobs.list.has(w.id)).toBe(false);
    expect(count(FIND_SPOT)).toBe(0);
  });

  it('Nebel verkürzt die Sicht der Gegner', () => {
    const sees = (fog: number): boolean => {
      const { s, p, run } = setup(GRASS, DAY * 3 + 0.7 * DAY);
      s.sky.force = { fog };
      s.sky.enabled = true;
      run(20);
      const m = s.mobs.add(MobType.Moderling, p.x + 15, 60, p.z, { persistent: true });
      run(12);
      return m.target === p.id;
    };
    expect(sees(0)).toBe(true);
    expect(sees(1)).toBe(false);
  });

  it('Funde sind gültig und lohnen sich', () => {
    const rng = new Rng(8);
    for (const kind of [0, 1])
      for (let i = 0; i < 400; i++) {
        const f = rollFinds(kind, () => rng.next());
        expect(f.length).toBeGreaterThanOrEqual(kind ? 1 : 2);
        for (const x of f) expect(isValidItem(x.id) && x.count >= 1 && x.count <= maxStack(x.id), getItem(x.id)?.key).toBe(true);
      }
    expect(blockDrops(FIND_SPOT[1], null, () => 0.3).length).toBe(1); // auch von Hand
    expect(getItem(FEATHER)).toBeDefined();
    expect(defs[FIND_SPOT[1]].inCatalog).toBe(false);
  });

  it('Verwehungen trägt der Wind nach dem Sturm wieder ab', () => {
    const { s, world } = setup(SAND, 0.6 * DAY);
    s.setBlock(3, 60, 3, FIND_SPOT[1]);
    s.sky.force = { storm: 1 };
    for (let i = 0; i < 21; i++) s.tick();
    for (let i = 0; i < 60; i++) randomTick(s, 3, 60, 3, world.getBlock(3, 60, 3));
    expect(world.getBlock(3, 60, 3)).toBe(FIND_SPOT[1]);
    s.sky.force = { storm: 0 };
    for (let i = 0; i < 21; i++) s.tick();
    for (let i = 0; i < 60; i++) randomTick(s, 3, 60, 3, world.getBlock(3, 60, 3));
    expect(world.getBlock(3, 60, 3)).toBe(AIR);
  });

  it('in der Tagesaufgabe bleibt der Himmel ruhig', () => {
    const { s, events, run } = setup();
    s.sky.enabled = false;
    run(1500);
    expect(events.some((e) => e.t === 'star' || e.t === 'notice')).toBe(false);
  });
});
