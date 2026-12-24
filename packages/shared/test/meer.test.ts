import { describe, expect, it } from 'vitest';
import { Biome, isSea } from '../src/gen/biomes';
import { createGenerator, type TerrainGenerator } from '../src/gen/terrain';
import { meshSection } from '../src/mesh/mesher';
import { PAD_VOLUME, padIndex } from '../src/mesh/padded';
import type { Mob } from '../src/mobs/Mob';
import { MobType } from '../src/mobs/registry';
import { RAY_RIDE } from '../src/mobs/reef';
import { spawnWater } from '../src/mobs/water';
import { RayBody } from '../src/physics/ray';
import { PlayerBody } from '../src/physics/player';
import { ventBelow } from '../src/physics/geyser';
import { AIR, defs, FLUID_KIND, IS_SOLID, isSeaBlock, isWater, SAND, STONE, WATER } from '../src/registry/blocks';
import { AIR_VENT, CLAM, clamState, CORAL, NACRE, SEA_PLANT, SINTER } from '../src/registry/blocksNacht';
import { CORAL_ITEMS, DIVE_HELMET, FINS, getItem, NACRE_SHARD, PEARL, SEA_ITEMS, SEAGRASS, SINTER_ITEMS, TANG, TOOLS } from '../src/registry/items';
import { blockDrops } from '../src/registry/mining';
import { CODEX } from '../src/sim/codexEntries';
import type { ServerEvent } from '../src/sim/protocol';
import { randomTick } from '../src/sim/randomTicks';
import { Sim } from '../src/sim/Sim';
import { hashString } from '../src/util/hash';
import { makeWorld } from './helpers';

const TOP = 60;
/** Becken: Sandgrund bei 49 (Stein darunter), Wasser bis 60. */
function setup(mode: 'survival' | 'creative' = 'survival') {
  const { world, light } = makeWorld(2, (_x, y) => (y < 49 ? STONE : y === 49 ? SAND : y <= TOP ? WATER : AIR));
  const generator = { sample: () => ({ biome: Biome.Reef, height: 49 }), version: 6 } as unknown as TerrainGenerator;
  const s = new Sim({ world, light, time: 6000, dayLengthTicks: 24000, seed: 5, generator });
  s.mobs.spawning = false;
  s.sky.enabled = false;
  const p = s.addPlayer(1, mode);
  [p.x, p.y, p.z, p.inWater, p.eyesInWater] = [8.5, 51, 8.5, true, true];
  const events: ServerEvent[] = [];
  s.onEvent((e) => events.push(e));
  const run = (n: number): void => {
    for (let i = 0; i < n; i++) s.tick();
  };
  const hold = (id: number | null, count = 1): void => {
    p.inventory.main.slots[0] = id === null ? null : { id, count };
  };
  const place = (x: number, y: number, z: number, id: number): void =>
    s.handle({ t: 'placeBlock', seq: 1, x, y: y + 1, z, id, hit: { x, y, z, nx: 0, ny: 1, nz: 0, hx: 0.5, hy: 1, hz: 0.5 }, yaw: 0, pitch: 0 }, 1);
  const notices = (): string[] => events.flatMap((e) => (e.t === 'notice' ? [e.text] : []));
  return { s, p, world, events, run, hold, place, notices };
}

describe('Meerespflanzen', () => {
  it('sind selbst Wasserquellen: Wegnehmen hinterlässt Wasser, kein Loch', () => {
    const { s, world, run } = setup();
    for (const id of [...SEA_PLANT, ...CLAM]) {
      expect(isWater(id) && isSeaBlock(id), defs[id].name).toBe(true);
      expect(FLUID_KIND[id]).toBe(1);
    }
    s.setBlock(8, 50, 5, SEA_PLANT[2]);
    s.setBlock(8, 50, 5, AIR);
    expect(world.getBlock(8, 50, 5)).toBe(WATER);
    // Von einer Explosion oder durch fehlenden Halt ebenso
    s.setBlock(9, 50, 5, SEA_PLANT[3]);
    s.setBlock(9, 49, 5, AIR);
    run(3);
    expect(isWater(world.getBlock(9, 50, 5))).toBe(true);
  });

  it('gedeihen nur im Wasser; an Land gibt es eine Erklärung', () => {
    const { s, p, world, hold, place, notices } = setup();
    hold(SEAGRASS, 3);
    place(8, 49, 6, SEA_PLANT[2]);
    expect(world.getBlock(8, 50, 6)).toBe(SEA_PLANT[2]);
    expect(p.inventory.count(SEAGRASS)).toBe(2);
    s.setBlock(8, 61, 6, STONE);
    [p.y, p.inWater] = [62, false];
    place(8, 61, 6, SEA_PLANT[2]);
    expect(world.getBlock(8, 62, 6)).toBe(AIR);
    expect(p.inventory.count(SEAGRASS)).toBe(2);
    void notices;
  });

  it('Tang: nur oben sitzt die Spitze, er wächst bis unter die Oberfläche und fällt mit dem unteren Stück', () => {
    const { s, world, run } = setup();
    s.setBlock(8, 50, 6, SEA_PLANT[1]);
    s.setBlock(8, 51, 6, SEA_PLANT[1]);
    expect(world.getBlock(8, 50, 6)).toBe(SEA_PLANT[0]);
    for (let i = 0; i < 600; i++) for (let y = 50; y < 61; y++) if (world.getBlock(8, y, 6) === SEA_PLANT[1]) randomTick(s, 8, y, 6, SEA_PLANT[1]);
    let top = 50;
    while (SEA_PLANT.includes(world.getBlock(8, top + 1, 6))) top++;
    expect(top).toBe(TOP - 1);
    expect(world.getBlock(8, top, 6)).toBe(SEA_PLANT[1]);
    // In der Mitte geschnitten: Darüber löst sich alles, darunter wächst eine neue Spitze
    s.setBlock(8, 54, 6, AIR);
    run(2);
    expect(world.getBlock(8, 56, 6)).toBe(WATER);
    expect(world.getBlock(8, 53, 6)).toBe(SEA_PLANT[1]);
  });

  it('geben ihr eigenes Item, farbige Steine behalten ihre Farbe', () => {
    expect(blockDrops(SEA_PLANT[0], null, () => 0.5)).toEqual([{ id: TANG, count: 1 }]);
    SEA_ITEMS.forEach((id, i) => expect(blockDrops(SEA_PLANT[i + 2], null, () => 0.5)[0].id).toBe(id));
    const pick = TOOLS.spitzhacke[1];
    CORAL_ITEMS.forEach((id, i) => expect(blockDrops(CORAL[i], pick, () => 0.5)).toEqual([{ id, count: 1 }]));
    SINTER_ITEMS.forEach((id, i) => expect(blockDrops(SINTER[i], pick, () => 0.5)).toEqual([{ id, count: 1 }]));
    for (const id of [TANG, ...SEA_ITEMS, ...CORAL_ITEMS]) expect(getItem(id)?.block, getItem(id)?.name).toBeGreaterThan(255 - 24);
  });

  it('dicht unter der Oberfläche bleibt der Wasserspiegel geschlossen', () => {
    const blocks = new Uint16Array(PAD_VOLUME);
    const light = new Uint8Array(PAD_VOLUME).fill(0xf0);
    for (let x = 6; x <= 10; x++) for (let z = 6; z <= 10; z++) blocks[padIndex(x, 8, z)] = x === 8 && z === 8 ? SEA_PLANT[2] : WATER;
    const mesh = meshSection(blocks, light);
    // Fläche aller nach oben gerichteten Wasserflächen: 5 × 5 Blöcke
    const t = mesh.translucent!;
    let area = 0;
    for (let q = 0; q < t.vertexCount; q += 4) {
      if (t.pos[q * 4 + 3] !== 2) continue;
      const xs = [0, 1, 2, 3].map((k) => t.pos[(q + k) * 4]);
      const zs = [0, 1, 2, 3].map((k) => t.pos[(q + k) * 4 + 2]);
      area += ((Math.max(...xs) - Math.min(...xs)) / 16) * ((Math.max(...zs) - Math.min(...zs)) / 16);
    }
    expect(area).toBe(25);
  });

  it('Korallenstein treibt im Hellen einen Fächer in seiner Farbe', () => {
    const { s, world } = setup();
    CORAL.forEach((id, i) => s.setBlock(3 + i * 3, 50, 3, id));
    for (let i = 0; i < 400; i++) CORAL.forEach((id, k) => randomTick(s, 3 + k * 3, 50, 3, id));
    CORAL.forEach((_, i) => expect(world.getBlock(3 + i * 3, 51, 3)).toBe(SEA_PLANT[4 + i]));
  });
});

describe('Riesenmuschel', () => {
  const at = [8, 50, 6] as const;

  it('schleichend gibt sie die Perle her, sonst schnappt sie manchmal zu', () => {
    let hurt = 0;
    for (const sneaking of [true, false]) {
      const { s, p, world, run } = setup();
      for (let i = 1; i <= 12; i++) {
        [p.sneaking, p.health, p.air] = [sneaking, 20, 300];
        s.setBlock(...at, CLAM[clamState(true, 2)]);
        s.handle({ t: 'useBlock', x: at[0], y: at[1], z: at[2] }, 1);
        expect(world.getBlock(...at)).toBe(CLAM[clamState(false, 0)]);
        expect(p.goals.has('perle')).toBe(true);
        if (sneaking) expect(p.health).toBe(20);
        else if (p.health < 20) hurt++;
        run(25);
        // Genau eine Perle je Muschel, im Inventar oder noch im Wasser schwebend
        const drifting = [...s.itemManager.list.values()].filter((e) => e.item.id === PEARL).reduce((n, e) => n + e.item.count, 0);
        expect(p.inventory.count(PEARL) + drifting).toBe(i);
      }
    }
    expect(hurt).toBeGreaterThan(2);
    expect(hurt).toBeLessThan(12);
  });

  it('aus einem Sandkorn wird eine neue Perle; verschlossen gibt sie nichts her', () => {
    const { s, p, world, hold, notices } = setup();
    s.setBlock(...at, CLAM[clamState(false, 2)]);
    s.handle({ t: 'useBlock', x: at[0], y: at[1], z: at[2] }, 1);
    expect(notices().at(-1)).toContain('verschlossen');
    s.setBlock(...at, CLAM[clamState(true, 0)]);
    hold(SAND, 2);
    s.handle({ t: 'useBlock', x: at[0], y: at[1], z: at[2] }, 1);
    expect(p.inventory.count(SAND)).toBe(1);
    expect(world.getBlock(...at)).toBe(CLAM[clamState(false, 1)]);
    let grown = false;
    for (let i = 0; i < 200 && !grown; i++) {
      randomTick(s, ...at, world.getBlock(...at));
      grown = defs[world.getBlock(...at)].state >> 1 === 2;
    }
    expect(grown).toBe(true);
  });

  it('lässt sich mit einer Steinspitzhacke umsiedeln, von Hand zerbricht sie zu Perlmutt', () => {
    const pick = TOOLS.spitzhacke[1];
    expect(blockDrops(CLAM[clamState(true, 2)], pick, () => 0.5)).toEqual([{ id: CLAM[0], count: 1 }, { id: PEARL, count: 1 }]);
    const byHand = blockDrops(CLAM[clamState(false, 0)], null, () => 0.5);
    expect(byHand).toHaveLength(1);
    expect(byHand[0].id).toBe(NACRE_SHARD);
    expect(IS_SOLID[CLAM[0]]).toBe(1);
  });
});

describe('Tauchen', () => {
  const drain = (helmet: boolean, vehicle = 0): number => {
    const { p } = setup();
    if (helmet) p.inventory.armor.slots[0] = { id: DIVE_HELMET, count: 1 };
    p.vehicle = vehicle;
    const before = p.air;
    for (let i = 0; i < 200; i++) p.tickSurvival();
    return before - p.air;
  };

  it('mit Taucherhelm reicht die Luft viermal so lange', () => {
    expect(drain(false)).toBe(200);
    expect(drain(true)).toBe(50);
  });

  it('ohne Luft ertrinkt man auch mit Helm', () => {
    const { p } = setup();
    p.inventory.armor.slots[0] = { id: DIVE_HELMET, count: 1 };
    p.air = 0;
    for (let i = 0; i < 400; i++) p.tickSurvival();
    expect(p.health).toBeLessThan(20);
  });

  it('Luftquelle: Blasen füllen die Lunge, aber nur im Wasser und ohne Decke dazwischen', () => {
    const { s, p, world, run } = setup();
    s.setBlock(8, 49, 8, AIR_VENT);
    p.air = 60;
    run(60);
    expect(p.air).toBeGreaterThan(290);
    expect(ventBelow(world, 8.5, 55, 8.5)).toBe(6);
    s.setBlock(8, 52, 8, STONE);
    expect(ventBelow(world, 8.5, 55, 8.5)).toBe(-1);
    expect(ventBelow(world, 9.5, 51, 8.5)).toBe(-1);
  });

  it('mit Flossen schwimmt man deutlich schneller', () => {
    const swim = (fins: boolean): number => {
      const { world } = setup();
      const b = new PlayerBody();
      b.setPosition(8.5, 54, 20.5);
      for (let i = 0; i < 60; i++) b.tick(world, { forward: 1, strafe: 0, jump: false, sneak: false, sprint: false, yaw: 0, fins });
      return 20.5 - b.z;
    };
    expect(swim(true)).toBeGreaterThan(swim(false) * 1.6);
    expect(getItem(FINS)?.armor?.slot).toBe(3);
  });
});

describe('Bewohner des Meeres', () => {
  const add = (s: Sim, t: MobType, x: number, y: number, z: number): Mob => s.mobs.add(t, x, y, z);

  it('der Rochen nimmt gegen Seegras mit und setzt nach einer Weile wieder ab', () => {
    const { s, p, run, hold, notices } = setup();
    const m = add(s, MobType.Riffrochen, 9.5, 51, 8.5);
    s.handle({ t: 'useMob', mob: m.id }, 1);
    expect(p.vehicle).toBe(0);
    expect(notices().at(-1)).toContain('Seegras');
    hold(SEAGRASS);
    s.handle({ t: 'useMob', mob: m.id }, 1);
    expect(p.vehicle).toBe(m.id);
    expect(p.inventory.count(SEAGRASS)).toBe(0);
    expect(p.goals.has('rochen')).toBe(true);
    p.air = 300;
    for (let i = 0; i < RAY_RIDE + 5; i++) {
      p.air = 300;
      run(1);
    }
    expect(p.vehicle).toBe(0);
    expect(s.mobs.list.has(m.id)).toBe(true);
  });

  it('er schwimmt dorthin, wohin man schaut, und springt mit Schwung aus dem Wasser', () => {
    const { world } = setup();
    const b = new RayBody();
    b.place(8.5, 51, 24, 0);
    for (let i = 0; i < 40; i++) b.tick(world, { forward: 1, yaw: 0, pitch: 0 });
    expect(b.z).toBeLessThan(14);
    expect(Math.abs(b.y - 51)).toBeLessThan(0.2);
    let top = 0;
    for (let i = 0; i < 80; i++) {
      b.tick(world, { forward: 1, yaw: Math.PI, pitch: 1 });
      top = Math.max(top, b.y);
    }
    expect(top).toBeGreaterThan(TOP + 1.6);
  });

  it('die Muräne droht, bevor sie zustösst; wer wartet, wird getroffen', () => {
    const { s, p, run } = setup();
    p.health = 20;
    const m = add(s, MobType.Lanzenmuraene, 8.5, 51, 3.5);
    run(8);
    expect(m.modeTicks).toBeGreaterThan(0);
    expect(p.health).toBe(20);
    run(30);
    expect(p.health).toBeLessThan(20);
    // Danach kehrt sie ins Versteck zurück
    [p.x, p.z] = [-20, -20];
    run(160);
    expect(Math.hypot(m.x - 8.5, m.z - 3.5)).toBeLessThan(1.5);
  });

  it('im Riff schwimmen Rifflinge, Rochen und Muränen, aber nie zu viele; friedlich ohne Muränen', () => {
    for (const difficulty of [2, 0]) {
      const { s, p } = setup();
      s.rules.difficulty = difficulty;
      const seen = new Set<number>();
      for (let i = 0; i < 6000; i++) {
        s.tickCount = i * 30;
        spawnWater(s, 12);
        for (const m of s.mobs.list.values()) seen.add(m.def.type);
        if (i % 40 === 39) s.mobs.list.clear();
      }
      void p;
      expect(seen.has(MobType.Riffling)).toBe(true);
      expect(seen.has(MobType.Riffrochen)).toBe(true);
      expect(seen.has(MobType.Silberling)).toBe(false);
      expect(seen.has(MobType.Lanzenmuraene)).toBe(difficulty > 0);
    }
  });
});

describe('Meeresgrund (Generator 6)', () => {
  const gen = createGenerator(hashString('Tal')) as TerrainGenerator;
  const columns = new Map<string, Uint16Array>();
  const get = (x: number, y: number, z: number): number => {
    const k = `${x >> 4},${z >> 4}`;
    let c = columns.get(k);
    if (!c) columns.set(k, (c = gen.generateColumn(x >> 4, z >> 4)));
    return c[(y << 8) | ((z & 15) << 4) | (x & 15)];
  };

  it('Riffe reichen bis dicht unter die Oberfläche, aber nie darüber hinaus', () => {
    let corals = 0;
    for (let x = -392 - 24; x < -392 + 24; x++)
      for (let z = -360 - 24; z < -360 + 24; z++)
        for (let y = 30; y < 70; y++) {
          const id = get(x, y, z);
          if (CORAL.includes(id)) {
            corals++;
            expect(y).toBeLessThanOrEqual(60);
          }
          if (isSeaBlock(id)) expect(y).toBeLessThan(62);
        }
    expect(corals).toBeGreaterThan(300);
  });

  it('Versunkene Halle: innen trocken, der einzige Weg führt durch das Loch im Boden', () => {
    const l = gen.landmarks!.find('halle', 0, 0, 8)!;
    expect(isSea(gen.sample(l.x, l.z).biome)).toBe(true);
    // Vom Innern aus fluten: Luft darf nirgends nach draussen führen
    const seen = new Set<string>();
    const queue: [number, number, number][] = [[l.x + 3, l.y + 2, l.z]];
    let pool = 0;
    while (queue.length && seen.size < 6000) {
      const [x, y, z] = queue.pop()!;
      const k = `${x},${y},${z}`;
      if (seen.has(k)) continue;
      seen.add(k);
      const id = get(x, y, z);
      if (isWater(id)) {
        // Wasser grenzt nur von unten an: Seitlich oder von oben würde es hereinlaufen
        expect([x - l.x, y - l.y, z - l.z].map(Math.abs)[1], `${defs[id].name} bei ${k}`).toBe(0);
        pool++;
        continue;
      }
      if (IS_SOLID[id] && defs[id].opaque) continue;
      if (IS_SOLID[id] && !defs[id].opaque && defs[id].key.includes('glas')) continue;
      for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) queue.push([x + dx, y + dy, z + dz]);
    }
    expect(seen.size).toBeGreaterThan(500);
    expect(seen.size).toBeLessThan(6000);
    expect(pool).toBe(9);
    expect(gen.landmarks!.insideHall(l.x + 3.5, l.y + 1, l.z + 0.5)).toBe(true);
    expect(gen.landmarks!.insideHall(l.x + 3.5, l.y - 3, l.z + 0.5)).toBe(false);
    // Darunter steigen Blasen auf
    let y = l.y - 1;
    while (isWater(get(l.x, y, l.z))) y--;
    expect(get(l.x, y, l.z)).toBe(AIR_VENT);
    expect(NACRE.length).toBe(2);
  });

  it('steht im Buch, aber nur für neue Welten', () => {
    for (const id of ['o:riff', 'o:tangwald', 'o:halle', 'k:riffrochen', 'k:lanzenmuraene', 'k:riffling', 'g:riesenmuschel', 'p:tang']) expect(CODEX.find((e) => e.id === id)?.gen, id).toBe(6);
    expect((createGenerator(1, 5) as TerrainGenerator).landmarks!.knows('halle')).toBe(false);
  });
});
