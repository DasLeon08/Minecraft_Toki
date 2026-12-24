import { describe, expect, it } from 'vitest';
import { Biome } from '../src/gen/biomes';
import { TerrainGenerator } from '../src/gen/terrain';
import type { Mob } from '../src/mobs/Mob';
import { MobType } from '../src/mobs/registry';
import { AIR, CHEST, defs, FURNACES, IRON_ORE, STONE, WATER } from '../src/registry/blocks';
import { BASALT, EMBER_HEART, EMBER_STONE, FORGE_HEARTH, QUENCH_BUCKET } from '../src/registry/blocksNacht';
import { COLOSSUS_HAMMER, IRON_INGOT, TOOLS } from '../src/registry/items';
import { BRITTLE, BUCKET_SPOTS, HEARTH_FUEL } from '../src/sim/forge';
import type { ServerEvent } from '../src/sim/protocol';
import { randomTick } from '../src/sim/randomTicks';
import { Sim } from '../src/sim/Sim';
import { makeWorld } from './helpers';

/** Arena wie in der Glutschmiede: Boden bei 60, Esse in der Mitte, vier Kübel, Mauer bei Abstand 12. */
function setup(difficulty: 0 | 1 | 2 | 3 = 2) {
  const { world, light } = makeWorld(2, (x, y, z) => (y <= 60 ? BASALT : y <= 63 && Math.hypot(x, z) > 12.2 && Math.hypot(x, z) < 13.4 ? BASALT : AIR));
  const s = new Sim({ world, light, time: 6000, dayLengthTicks: 24000, seed: 5 });
  s.mobs.spawning = false;
  s.rules.difficulty = difficulty;
  const [hx, hy, hz] = [0, 61, 0];
  s.setBlock(hx, hy, hz, FORGE_HEARTH[0]);
  for (const [dx, dy, dz] of BUCKET_SPOTS) s.setBlock(hx + dx, hy + dy, hz + dz, QUENCH_BUCKET[0]);
  const p = s.addPlayer(1, 'survival');
  const at = (x: number, z: number, y = 61): void => {
    [p.x, p.y, p.z, p.onGround] = [x, y, z, y === 61];
  };
  at(2.5, 0.5);
  const events: ServerEvent[] = [];
  s.onEvent((e) => events.push(e));
  const run = (n: number, each?: () => void): void => {
    for (let i = 0; i < n; i++) {
      each?.();
      s.tick();
    }
  };
  const use = (x: number, y: number, z: number): void => s.handle({ t: 'useBlock', x, y, z }, 1);
  const boss = (): Mob | undefined => [...s.mobs.list.values()].find((m) => m.def.type === MobType.Schlackenkoloss);
  const notices = (): string[] => events.flatMap((e) => (e.t === 'notice' ? [e.text] : []));
  const wake = (): Mob => {
    p.inventory.main.slots[0] = { id: EMBER_STONE, count: 3 };
    for (let i = 0; i < 3; i++) use(hx, hy, hz);
    run(70, () => (p.health = 20));
    return boss()!;
  };
  /** Stellt den Koloss unter einen Kübel und kippt ihn. */
  const quench = (m: Mob, spot = 0): void => {
    const [dx, dy, dz] = BUCKET_SPOTS[spot];
    [m.x, m.y, m.z] = [hx + dx + 0.5, hy, hz + dz + 0.5];
    at(hx + dx * 0.55 + 0.5, hz + dz * 0.55 + 0.5);
    use(hx + dx, hy + dy, hz + dz);
  };
  return { s, p, world, events, run, use, boss, notices, wake, quench, at, hearth: [hx, hy, hz] as const };
}

describe('Glutschmiede', () => {
  it('drei Glutsteine entfachen die Esse, vorher erklärt sie sich', () => {
    const { s, p, world, use, boss, notices, hearth } = setup();
    use(...hearth);
    expect(notices().at(-1)).toContain('3 Glutsteine');
    p.inventory.main.slots[0] = { id: EMBER_STONE, count: 5 };
    for (let i = 1; i <= HEARTH_FUEL; i++) {
      use(...hearth);
      expect(world.getBlock(...hearth)).toBe(FORGE_HEARTH[i]);
    }
    expect(boss()).toBeDefined();
    use(...hearth);
    expect([...s.mobs.list.values()].filter((m) => m.def.type === MobType.Schlackenkoloss)).toHaveLength(1);
    expect(p.inventory.count(EMBER_STONE)).toBe(2);
  });

  it('auf «Friedlich» bleibt sie kalt', () => {
    const { p, use, boss, hearth } = setup(0);
    p.inventory.main.slots[0] = { id: EMBER_STONE, count: 3 };
    for (let i = 0; i < 3; i++) use(...hearth);
    expect(boss()).toBeUndefined();
    expect(p.inventory.count(EMBER_STONE)).toBe(3);
  });

  it('ein gekippter Kübel füllt sich wieder, auch nach dem Laden einer Welt', () => {
    const { s, world, run, use, hearth } = setup();
    const spot = [hearth[0] + 7, hearth[1] + 4, hearth[2]] as const;
    s.players.get(1)!.x = 5.5;
    use(...spot);
    expect(world.getBlock(...spot)).toBe(QUENCH_BUCKET[1]);
    run(310);
    expect(world.getBlock(...spot)).toBe(QUENCH_BUCKET[0]);
    s.setBlock(...spot, QUENCH_BUCKET[1]);
    randomTick(s, ...spot, QUENCH_BUCKET[1]);
    expect(world.getBlock(...spot)).toBe(QUENCH_BUCKET[0]);
  });
});

describe('Schlackenkoloss', () => {
  it('glühend prallt alles ab, abgeschreckt schlägt man durch, dann glüht er wieder auf', () => {
    const { s, p, run, wake, quench, notices } = setup();
    const m = wake();
    s.mobs.hurt(m, 20, p);
    expect(m.health).toBe(m.def.health);
    expect(notices().at(-1)).toContain('abkühlen');
    quench(m);
    expect(s.forge.brittle(m)).toBe(true);
    run(12, () => (p.health = 20));
    s.mobs.hurt(m, 20, p);
    expect(m.health).toBe(m.def.health - 20);
    run(BRITTLE, () => (p.health = 20));
    expect(s.forge.brittle(m)).toBe(false);
    s.mobs.hurt(m, 20, p);
    expect(m.health).toBe(m.def.health - 20);
  });

  it('ein Kübel weit weg nützt nichts, Wasser am Boden schon, aber es verdampft', () => {
    const { s, world, run, p, wake, use, at, hearth } = setup();
    const m = wake();
    [m.x, m.z] = [-6, 0];
    at(5.5, 0.5);
    use(hearth[0] + 7, hearth[1] + 4, hearth[2]);
    expect(s.forge.brittle(m)).toBe(false);
    s.setBlock(Math.floor(m.x), 61, Math.floor(m.z), WATER);
    run(6, () => (p.health = 20));
    expect(s.forge.brittle(m)).toBe(true);
    let water = 0;
    for (let x = -10; x <= 10; x++) for (let z = -10; z <= 10; z++) if (world.getBlock(x, 61, z) === WATER) water++;
    expect(water).toBe(0);
  });

  it('bei zwei und einem Drittel der Kraft lodert er sofort auf und wird schneller', () => {
    const { s, p, run, wake, quench } = setup();
    const m = wake();
    quench(m);
    run(12);
    s.mobs.hurt(m, m.def.health * 0.4, p);
    expect(m.variant).toBe(1);
    expect(s.forge.brittle(m)).toBe(false);
  });

  it('die Druckwelle trifft, wer am Boden bleibt; wer springt, entgeht ihr', () => {
    for (const jumps of [false, true]) {
      const { p, run, wake, at } = setup();
      // Er steht dabei auf der Esse: Die Welle muss trotzdem am Boden laufen
      const m = wake();
      p.health = 20;
      [m.mode, m.modeTicks] = [2, 1];
      let low = 20;
      run(22, () => {
        low = Math.min(low, p.health);
        at(4.5, 0.5, jumps ? 62 : 61);
        [m.x, m.z] = [0.5, 0.5];
        if (m.mode !== 2) m.modeTicks = 50;
      });
      if (jumps) expect(low).toBe(20);
      else expect(low).toBeLessThan(20);
    }
  });

  it('im Sturm rennt er gegen die Mauer und ist benommen', () => {
    const { p, run, wake, at } = setup();
    const m = wake();
    at(0.5, 11.2);
    [m.x, m.z, m.mode, m.modeTicks, m.special] = [0.5, -6, 4, 100, 0];
    let dazed = false;
    run(90, () => {
      p.health = 20;
      dazed ||= m.mode === 5;
    });
    expect(dazed).toBe(true);
    expect(Math.hypot(m.x, m.z)).toBeLessThan(13);
  });

  it('Glutbrocken fliegen im Bogen, verletzen in der Nähe und hinterlassen keinen Block', () => {
    const { s, p, world, run, wake, at } = setup();
    const m = wake();
    at(8.5, 0.5);
    [m.x, m.z] = [-5, 0.5];
    s.objects.hurl(m, p, 0);
    let low = 20;
    run(60, () => {
      low = Math.min(low, p.health);
      at(8.5, 0.5);
      m.modeTicks = 50;
      m.mode = 0;
      [m.x, m.z] = [-5, 0.5];
    });
    expect(low).toBeLessThan(20);
    for (let x = 5; x < 12; x++) for (let z = -3; z < 4; z++) expect(world.getBlock(x, 61, z) === EMBER_STONE).toBe(false);
  });

  it('besiegt gibt er das Glutherz, die Esse erkaltet, und man kann ihn wieder rufen', () => {
    const { s, p, world, run, wake, quench, hearth } = setup();
    const m = wake();
    for (let i = 0; i < 12 && m.dying === 0; i++) {
      quench(m, i % 4);
      m.hurtTime = 0;
      s.mobs.hurt(m, 60, p);
      run(320, () => (p.health = 20));
    }
    expect(m.health).toBeLessThanOrEqual(0);
    expect(p.goals.has('koloss')).toBe(true);
    expect(world.getBlock(...hearth)).toBe(FORGE_HEARTH[0]);
    const dropped = [...s.itemManager.list.values()].reduce((n, e) => n + (e.item.id === EMBER_HEART ? e.item.count : 0), 0);
    expect(dropped + p.inventory.count(EMBER_HEART)).toBe(1);
  });

  it('läuft niemand mehr herum, zerfällt er; ein Glutstein weckt ihn wieder', () => {
    const { p, world, run, wake, boss, use, at, hearth } = setup();
    wake();
    at(200, 200);
    run(230);
    expect(boss()).toBeUndefined();
    expect(world.getBlock(...hearth)).toBe(FORGE_HEARTH[HEARTH_FUEL - 1]);
    at(2.5, 0.5);
    p.inventory.main.slots[0] = { id: EMBER_STONE, count: 1 };
    use(...hearth);
    expect(boss()).toBeDefined();
  });
});

describe('Lohn des Kolosses', () => {
  const wall = () => {
    const { world, light } = makeWorld(1, (_x, y) => (y < 80 ? STONE : AIR));
    const s = new Sim({ world, light, time: 6000, dayLengthTicks: 24000, seed: 5 });
    s.mobs.spawning = false;
    const p = s.addPlayer(1, 'survival');
    [p.x, p.y, p.z, p.pitch, p.yaw] = [8.5, 80, 8.5, -1.5, 0];
    p.inventory.main.slots[0] = { id: COLOSSUS_HAMMER, count: 1 };
    const dig = (x: number, y: number, z: number): void => {
      s.handle({ t: 'startBreak', x, y, z }, 1);
      for (let i = 0; i < 60; i++) s.tick();
      s.handle({ t: 'breakBlock', seq: 1, x, y, z }, 1);
    };
    const holes = (y: number): number => {
      let n = 0;
      for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) if (world.getBlock(x, y, z) === AIR) n++;
      return n;
    };
    return { s, p, world, dig, holes };
  };

  it('der Kolosshammer nimmt 3 × 3 mit, schleichend nur einen Block', () => {
    const { p, dig, holes } = wall();
    dig(8, 79, 8);
    expect(holes(79)).toBe(9);
    expect(p.inventory.main.slots[0]!.damage).toBe(9);
    p.sneaking = true;
    dig(5, 79, 8);
    expect(holes(79)).toBe(10);
  });

  it('er verschont Truhen und härteres Gestein und braucht den Hammer in der Hand', () => {
    const { s, p, world, dig, holes } = wall();
    s.setBlock(7, 79, 8, CHEST);
    s.setBlock(9, 79, 8, IRON_ORE);
    dig(8, 79, 8);
    expect(world.getBlock(7, 79, 8)).toBe(CHEST);
    expect(world.getBlock(9, 79, 8)).toBe(IRON_ORE);
    expect(holes(79)).toBe(7);
    p.inventory.main.slots[0] = { id: TOOLS.spitzhacke[3], count: 1 };
    dig(8, 78, 8);
    expect(holes(78)).toBe(1);
  });

  it('das Glutherz heizt eine Schmelze ohne Brennstoff, sein Fehlen nicht', () => {
    for (const hot of [true, false]) {
      const { s } = wall();
      s.setBlock(8, 80, 5, FURNACES[0]);
      if (hot) s.setBlock(9, 80, 5, EMBER_HEART);
      const be = s.getBlockEntity(8, 80, 5) ?? (s as unknown as { ensureBlockEntity(x: number, y: number, z: number, id: number): unknown }).ensureBlockEntity(8, 80, 5, FURNACES[0]);
      const f = be as { container: { slots: ({ id: number; count: number } | null)[] } };
      f.container.slots[0] = { id: IRON_ORE, count: 2 };
      for (let i = 0; i < 460; i++) s.tick();
      expect(f.container.slots[2]?.id ?? null, String(hot)).toBe(hot ? IRON_INGOT : null);
      expect(f.container.slots[1]).toBeNull();
    }
  });
});

describe('Glutschmiede in der Welt', () => {
  it('steht im Aschenland auf ebenem Boden, die Kübel genau dort, wo der Kampf sie erwartet', () => {
    let found = 0;
    for (const seed of [1, 7, 42, 2024]) {
      const gen = new TerrainGenerator(seed);
      const l = gen.landmarks!.find('schmiede', 0, 0, 6);
      if (!l) continue;
      found++;
      expect(gen.sample(l.x, l.z).biome).toBe(Biome.Ash);
      const get = (x: number, y: number, z: number): number => gen.generateColumn(x >> 4, z >> 4)[(y << 8) | ((z & 15) << 4) | (x & 15)];
      expect(get(l.x, l.y + 1, l.z)).toBe(FORGE_HEARTH[0]);
      for (const [dx, dy, dz] of BUCKET_SPOTS) expect(get(l.x + dx, l.y + 1 + dy, l.z + dz)).toBe(QUENCH_BUCKET[0]);
      for (let k = 1; k <= 6; k++) for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) expect(defs[get(l.x + dx * k, l.y + 1, l.z + dz * k)].key).toBe('bc:luft');
    }
    expect(found).toBeGreaterThan(1);
  });
});
