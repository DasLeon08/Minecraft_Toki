import { describe, expect, it } from 'vitest';
import { WORLD_HEIGHT } from '../src/constants';
import { inRim, lanternSpots, LANTERN_RING, RIM_ARRIVAL, RIM_CENTER, RIM_CX, RIM_GRAVITY, RimGenerator, RimWorld } from '../src/gen/rim';
import { createGenerator, TerrainGenerator } from '../src/gen/terrain';
import { computeColumnLight, LightEngine } from '../src/light/light';
import { MobType } from '../src/mobs/registry';
import { PlayerBody } from '../src/physics/player';
import { AIR, BED, COCOON, defs, GLOW_FERN, LIGHT_HEART, LOOT_CHEST, RIM_STONE, STAR_GLASS, STAR_LANTERN, STAR_LENS, STAR_MOSS, STONE } from '../src/registry/blocks';
import { LUMIT, STAR_SHARD, TOOLS } from '../src/registry/items';
import { blockDrops } from '../src/registry/mining';
import { canStay } from '../src/sim/placement';
import { PlayerState } from '../src/sim/PlayerState';
import type { ServerEvent } from '../src/sim/protocol';
import { Sim } from '../src/sim/Sim';
import { ChunkColumn } from '../src/world/ChunkColumn';
import { World } from '../src/world/World';
import { makeWorld } from './helpers';

const { x: CX, y: CY, z: CZ } = RIM_CENTER;
const HOME: [number, number, number] = [CX, CY + 1, CZ];

function rimWorld(radius: number): { world: World; light: LightEngine } {
  const world = new World();
  const light = new LightEngine(world);
  const gen = new RimGenerator(5);
  for (let cz = (CZ >> 4) - radius; cz <= (CZ >> 4) + radius; cz++)
    for (let cx = (CX >> 4) - radius; cx <= (CX >> 4) + radius; cx++) {
      const flat = gen.generateColumn(cx, cz);
      world.addColumn(ChunkColumn.fromFlat(cx, cz, flat, computeColumnLight(flat)));
      light.stitchColumn(cx, cz);
    }
  return { world, light };
}
function setup(mode: 'survival' | 'creative' = 'survival', radius = 3) {
  const { world, light } = rimWorld(radius);
  const s = new Sim({ world, light, time: 6000, dayLengthTicks: 24000, mode, seed: 5, spawnMobs: false, generator: createGenerator(5) });
  const p = s.addPlayer(1);
  [p.x, p.y, p.z, p.onGround] = [RIM_ARRIVAL.x, RIM_ARRIVAL.y, RIM_ARRIVAL.z, true];
  const events: ServerEvent[] = [];
  s.onEvent((e) => events.push(e));
  const run = (n: number): void => {
    for (let i = 0; i < n; i++) s.tick();
  };
  return { s, p, world, events, run };
}
const hold = (p: PlayerState, id: number, count = 1): void => {
  p.inventory.main.slots[p.selected] = { id, count };
};

describe('Sternenrand: Landschaft', () => {
  it('die gewohnte Welt bleibt unberührt, der Rand beginnt weit draussen', () => {
    const [a, b] = [new TerrainGenerator(77), createGenerator(77)];
    expect(b).toBeInstanceOf(RimWorld);
    for (const [cx, cz] of [[0, 0], [-40, 12], [900, -3]]) expect(b.generateColumn(cx, cz)).toEqual(a.generateColumn(cx, cz));
    expect([inRim(0), inRim(RIM_CX * 16 - 1), inRim(RIM_CX * 16)]).toEqual([false, false, true]);
    expect(b.findSpawn()).toEqual(a.findSpawn());
    expect(createGenerator(77, 2).version).toBe(2);
  });

  it('Inseln: gleich in jeder Ladereihenfolge, alles hat Halt, Ankunft und Altar stehen', () => {
    const [g, h] = [new RimGenerator(5), new RimGenerator(5)];
    const cols = new Map<string, Uint16Array>();
    const list: [number, number][] = [];
    for (let cx = (CX >> 4) - 8; cx <= (CX >> 4) + 8; cx++) for (let cz = -8; cz <= 8; cz++) list.push([cx, cz]);
    for (const [cx, cz] of list) cols.set(`${cx},${cz}`, g.generateColumn(cx, cz));
    for (const [cx, cz] of [...list].reverse().filter((_, i) => i % 9 === 0)) expect(h.generateColumn(cx, cz)).toEqual(cols.get(`${cx},${cz}`));
    const at = (x: number, y: number, z: number): number => (y < 0 || y >= WORLD_HEIGHT ? AIR : (cols.get(`${x >> 4},${z >> 4}`)?.[(y << 8) | ((z & 15) << 4) | (x & 15)] ?? -1));
    const count = new Map<number, number>();
    const loose: string[] = [];
    for (const [cx, cz] of list)
      for (let y = 1; y < 200; y++)
        for (let z = cz * 16; z < cz * 16 + 16; z++)
          for (let x = cx * 16; x < cx * 16 + 16; x++) {
            const id = at(x, y, z);
            if (!id) continue;
            count.set(id, (count.get(id) ?? 0) + 1);
            if (id === GLOW_FERN && !canStay(at, x, y, z, id)) loose.push(`${x},${y},${z} auf ${defs[at(x, y - 1, z)].key}`);
          }
    expect(loose).toEqual([]);
    expect(count.get(STAR_MOSS)).toBeGreaterThan(6000);
    expect(count.get(STAR_GLASS)).toBeGreaterThan(500);
    expect([count.get(COCOON[0]), count.get(STAR_LANTERN[0]), count.get(STAR_LENS[6])]).toEqual([1, 6, 1]);
    // Ankunft: fester Boden, freier Kopf, freier Weg nach Norden zum Kokon
    const [ax, ay, az] = [Math.floor(RIM_ARRIVAL.x), RIM_ARRIVAL.y, Math.floor(RIM_ARRIVAL.z)];
    expect(defs[at(ax, ay - 1, az)].solid).toBe(true);
    for (let z = az; z > CZ + 6; z--) expect([at(ax, CY + 1, z), at(ax, CY + 2, z), defs[at(ax, CY, z)].solid]).toEqual([AIR, AIR, true]);
    for (const [x, y, z] of lanternSpots(...HOME)) {
      expect(at(x, y, z)).toBe(STAR_LANTERN[0]);
      // Vom Boden aus erreichbar
      expect(defs[at(x, CY, z)].solid).toBe(true);
      expect(y - CY).toBeLessThanOrEqual(3);
    }
  });

  it('Truhen kommen vor; aus Sternglas entstehen nie mehr Splitter, als hineingehen', () => {
    const g = new RimGenerator(5);
    let chests = 0;
    for (let cx = RIM_CX + 480; cx < RIM_CX + 540; cx += 1) for (let cz = -22; cz < 22; cz++) if (g.generateColumn(cx, cz).includes(LOOT_CHEST)) chests++;
    expect(chests).toBeGreaterThan(0);
    for (let i = 0; i < 300; i++) for (const d of blockDrops(STAR_GLASS, TOOLS.spitzhacke[3], Math.random, { fortune: 3 })) expect(d.count).toBeLessThanOrEqual(4);
  }, 20000);

  it('geringe Schwerkraft: hohe, weite Sprünge', () => {
    const { world } = makeWorld(2, (_x, y) => (y <= 60 ? STONE : AIR));
    const jump = (gravity?: number): [number, number] => {
      const b = new PlayerBody();
      b.setPosition(0.5, 61, 24);
      const input = { forward: 1, strafe: 0, jump: false, sneak: false, sprint: true, yaw: 0, gravity };
      for (let i = 0; i < 20; i++) b.tick(world, input);
      const z = b.z;
      let top = 0;
      let i = 0;
      do {
        b.tick(world, { ...input, jump: i === 0 });
        top = Math.max(top, b.y - 61);
      } while (!b.onGround && ++i < 200);
      return [top, z - b.z];
    };
    const [near, far] = [jump(), jump(RIM_GRAVITY)];
    expect(near[0]).toBeLessThan(1.4);
    expect(far[0]).toBeGreaterThan(2.4);
    expect(far[1]).toBeGreaterThan(near[1] * 1.8);
  });
});

describe('Reise durch die Linse', () => {
  it('Lumit weckt sie nur in klarer Nacht; hin und zurück an dieselbe Stelle, auch nach dem Laden', () => {
    const { world, light } = makeWorld(1, (_x, y) => (y <= 60 ? STONE : AIR));
    const s = new Sim({ world, light, time: 6000, dayLengthTicks: 24000, mode: 'survival', seed: 5, spawnMobs: false });
    const p = s.addPlayer(1);
    [p.x, p.y, p.z, p.onGround] = [3.5, 61, 3.5, true];
    const events: ServerEvent[] = [];
    s.onEvent((e) => events.push(e));
    s.setBlock(3, 61, 1, STAR_LENS[1]);
    hold(p, LUMIT, 2);
    const use = (): void => s.handle({ t: 'useBlock', x: 3, y: 61, z: 1 });
    use();
    expect([world.getBlock(3, 61, 1), p.held()?.count]).toEqual([STAR_LENS[1], 2]);
    s.time = 18000;
    use();
    expect([world.getBlock(3, 61, 1), p.held()?.count]).toEqual([STAR_LENS[5], 1]);
    s.time = 6000; // wach bleibt sie auch am Tag
    use();
    expect(events.filter((e) => e.t === 'travel')).toEqual([{ t: 'travel', ...RIM_ARRIVAL }]);
    expect([p.x, p.goals.has('sternenrand')]).toEqual([RIM_ARRIVAL.x, true]);
    const q = new PlayerState(2, 'survival');
    q.restore(JSON.parse(JSON.stringify(p.persist())));
    expect(q.rimReturn).toEqual({ x: 3.5, y: 61, z: 3.5 });
    s.rim.travel(p);
    expect([p.x, p.y, p.z]).toEqual([3.5, 61, 3.5]);
  });

  it('Gegner lassen ein weit weg gereistes Ziel sofort los; unmögliche Positionen werden verworfen', () => {
    const { world, light } = makeWorld(1, (_x, y) => (y <= 60 ? STONE : AIR));
    const s = new Sim({ world, light, time: 18000, dayLengthTicks: 24000, mode: 'survival', seed: 5, spawnMobs: false });
    const p = s.addPlayer(1);
    [p.x, p.y, p.z] = [3.5, 61, 3.5];
    const m = s.mobs.add(MobType.Moderling, 8.5, 61, 3.5);
    for (let i = 0; i < 20; i++) s.tick();
    expect(m.target).toBe(1);
    s.rim.travel(p);
    const t0 = performance.now();
    for (let i = 0; i < 40; i++) s.tick();
    expect(performance.now() - t0).toBeLessThan(400);
    expect(s.mobs.list.get(m.id)?.target ?? 0).toBe(0); // meist ist er dann schon verschwunden
    const at = [p.x, p.y, p.z];
    s.handle({ t: 'playerState', x: 1e9, y: 61, z: 0, yaw: 0, pitch: 0, inWater: false, eyesInWater: false, sprinting: false, jumped: false, landedFrom: 0 });
    expect([p.x, p.y, p.z]).toEqual(at);
  });

  it('wer stürzt, wird zurückgetragen und stirbt nicht daran; schlafen geht hier nicht', () => {
    const { s, p, run, events } = setup();
    run(10);
    const before = [p.x, p.z];
    p.health = 3;
    [p.x, p.y, p.onGround] = [p.x + 60, 20, false];
    run(6);
    expect([p.x, p.z]).toEqual(before);
    expect(p.y).toBeCloseTo(RIM_ARRIVAL.y + 0.1);
    expect([p.health, p.dead]).toEqual([1, false]);
    // Eine verspätete Meldung der alten Lage zählt nicht als zweiter Sturz
    p.health = 20;
    p.y = 30;
    run(6);
    expect(p.health).toBe(20);
    expect(p.y).toBeCloseTo(RIM_ARRIVAL.y + 0.1);
    expect(events.some((e) => e.t === 'teleport')).toBe(true);
    s.time = 18000;
    s.placing = true;
    s.setBlock(CX, CY + 1, CZ + 29, BED[0]);
    s.setBlock(CX, CY + 1, CZ + 28, BED[4]);
    s.placing = false;
    s.handle({ t: 'useBlock', x: CX, y: CY + 1, z: CZ + 29 });
    expect([p.sleeping, p.spawn]).toEqual([null, null]);
  });
});

describe('Fahlmotte', () => {
  function awake(mode: 'survival' | 'creative' = 'survival') {
    const t = setup(mode);
    [t.p.x, t.p.y, t.p.z] = [CX + 0.5, CY + 1, CZ + 3.5];
    hold(t.p, STAR_SHARD, 3);
    t.s.handle({ t: 'useBlock', x: CX, y: CY + 1, z: CZ });
    const m = [...t.s.mobs.list.values()].find((k) => k.def.type === MobType.Fahlmotte)!;
    const light = (n: number): void => lanternSpots(...HOME).slice(0, n).forEach(([x, y, z]) => t.s.world.getBlock(x, y, z) === STAR_LANTERN[0] && t.s.rim.useLantern(x, y, z, 0));
    const lit = (): number => lanternSpots(...HOME).filter(([x, y, z]) => t.s.world.getBlock(x, y, z) === STAR_LANTERN[1]).length;
    return { ...t, m, light, lit };
  }

  it('ein Sternsplitter weckt sie, ohne geht nichts; auf «Friedlich» schläft sie', () => {
    const { s, p, world } = setup();
    [p.x, p.y, p.z] = [CX + 0.5, CY + 1, CZ + 3.5];
    s.handle({ t: 'useBlock', x: CX, y: CY + 1, z: CZ });
    expect(s.mobs.list.size).toBe(0);
    s.rules.difficulty = 0;
    hold(p, STAR_SHARD);
    s.handle({ t: 'useBlock', x: CX, y: CY + 1, z: CZ });
    expect([s.mobs.list.size, p.held()?.count, world.getBlock(CX, CY + 1, CZ)]).toEqual([0, 1, COCOON[0]]);
  });

  it('im Dunkeln unverwundbar; vier Laternen blenden sie, danach bläst sie drei aus', () => {
    const { s, p, m, light, lit, run, events } = awake();
    p.mode = 'creative';
    expect(m.def.type).toBe(MobType.Fahlmotte);
    run(20);
    expect(s.mobs.hurt(m, 10, p)).toBe(false);
    expect(m.health).toBe(240);
    light(3);
    run(12);
    expect(s.mobs.hurt(m, 10, p)).toBe(false);
    light(6);
    run(12);
    expect(s.mobs.hurt(m, 10, p)).toBe(true);
    expect(m.health).toBe(230);
    expect(events.filter((e) => e.t === 'boss').at(-1)).toMatchObject({ blind: true, lit: 6 });
    run(180);
    expect(lit()).toBeLessThanOrEqual(3);
    expect(s.mobs.hurt(m, 10, p)).toBe(false);
  });

  it('frisst einzelne Lichter und stösst auf Spieler herab', () => {
    const { p, light, lit, run } = awake();
    light(2);
    let dark = 0;
    let hits = 0;
    let last = p.health;
    for (let i = 0; i < 2600 && (!dark || !hits); i++) {
      run(1);
      if (lit() < 2 && !dark) dark = i;
      if (p.health < last) hits++;
      p.health = last = 20;
      p.dead = false;
    }
    expect(dark).toBeGreaterThan(0);
    expect(hits).toBeGreaterThan(0);
  });

  it('ruft unterwegs Fahlfalter, gibt besiegt das Lichtherz; der Kokon lässt sich neu füllen', () => {
    const { s, p, m, light, lit, run, world, events } = awake();
    p.mode = 'creative';
    let rounds = 0;
    while (m.health > 0 && rounds++ < 40) {
      light(6);
      run(11);
      for (let i = 0; i < 14 && m.health > 0 && m.mode === 3; i++) {
        s.mobs.hurt(m, 10, p);
        run(11);
      }
      run(40);
    }
    expect(rounds).toBeLessThan(8);
    expect([...s.mobs.list.values()].filter((k) => k.def.type === MobType.Fahlfalter).length).toBeGreaterThan(2);
    p.mode = 'survival';
    run(30);
    expect(s.mobs.list.has(m.id)).toBe(false);
    expect([...s.items.values()].some((e) => e.item.id === LIGHT_HEART) || p.inventory.count(LIGHT_HEART) > 0).toBe(true);
    expect(lit()).toBe(6);
    expect(events.filter((e) => e.t === 'boss').at(-1)).toMatchObject({ health: 0, name: '' });
    expect(world.getBlock(CX, CY + 1, CZ)).toBe(COCOON[1]);
    hold(p, STAR_SHARD, 2);
    [p.x, p.y, p.z] = [CX + 0.5, CY + 1, CZ + 3.5];
    s.handle({ t: 'useBlock', x: CX, y: CY + 1, z: CZ });
    expect([world.getBlock(CX, CY + 1, CZ), p.held()?.count]).toEqual([COCOON[0], 1]);
  });

  it('Sieg im Überleben zählt als Ziel; ist niemand da, kehrt sie in den Kokon zurück', () => {
    const a = awake();
    a.light(6);
    a.run(12);
    a.m.health = 1;
    a.s.mobs.hurt(a.m, 5, a.p);
    expect(a.p.goals.has('fahlmotte')).toBe(true);
    const b = awake();
    b.light(2);
    b.p.x += 100;
    b.p.y = 120;
    b.p.mode = 'creative';
    b.run(230);
    expect([b.s.mobs.list.has(b.m.id), b.world.getBlock(CX, CY + 1, CZ), b.lit()]).toEqual([false, COCOON[0], 0]);
  });

  it('bleibt in der Nähe des Altars und bei gültigen Werten (lange Laufzeit)', () => {
    const { p, m, run, light } = awake();
    p.mode = 'creative';
    for (let i = 0; i < 60; i++) {
      if (i % 7 === 0) light((i / 7) % 7);
      run(50);
      expect(Number.isFinite(m.x + m.y + m.z)).toBe(true);
      expect(Math.hypot(m.x - CX, m.z - CZ)).toBeLessThan(LANTERN_RING + 14);
      expect(m.y).toBeGreaterThan(CY - 1);
      expect(m.y).toBeLessThan(CY + 24);
    }
  });
});

describe('Lichtherz und Fahlfalter', () => {
  it('Fahlfalter greifen im Sturzflug an und erscheinen nicht am Altar', () => {
    const { s, p, run } = setup();
    s.mobs.add(MobType.Fahlfalter, p.x + 6, p.y + 6, p.z);
    let hurt = false;
    for (let i = 0; i < 400 && !hurt; i++) {
      run(1);
      hurt = p.health < 20;
    }
    expect(hurt).toBe(true);
    s.mobs.list.clear();
    s.mobs.spawning = true;
    run(1200);
    for (const m of s.mobs.list.values()) if (m.def.type === MobType.Fahlfalter) expect(Math.hypot(m.x - p.x, m.z - p.z)).toBeGreaterThan(5);
  });

  it('hält feindliche Kreaturen fern, auch nach dem Laden der Spalte', () => {
    const { world, light } = makeWorld(5, (x, y, z) => (y <= 60 ? RIM_STONE : y === 61 && x === 0 && z === 0 ? LIGHT_HEART : AIR));
    const mk = (): Sim => new Sim({ world, light, time: 18000, dayLengthTicks: 24000, mode: 'survival', seed: 9 });
    const count = (s: Sim): number => {
      const p = s.addPlayer(1);
      [p.x, p.y, p.z, p.mode] = [6.5, 61, 6.5, 'creative'];
      let n = 0;
      s.mobs.animalCap = 0;
      for (let i = 0; i < 1000; i++) {
        s.time = 18000;
        s.tick();
      }
      for (const m of s.mobs.list.values()) if (m.def.hostile && Math.hypot(m.x, m.z) < 34) n++;
      return n;
    };
    expect(count(mk())).toBe(0);
    const s = mk();
    s.setBlock(0, 61, 0, AIR);
    expect(count(s)).toBeGreaterThan(0);
  }, 20000);
});
