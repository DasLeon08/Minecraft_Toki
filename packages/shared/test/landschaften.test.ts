import { describe, expect, it } from 'vitest';
import { Biome } from '../src/gen/biomes';
import { createGenerator, type TerrainGenerator } from '../src/gen/terrain';
import { MobType } from '../src/mobs/registry';
import { GEYSER_HEIGHT, geyserAt, geyserLift } from '../src/physics/geyser';
import { AIR, defs, GRASS, IS_OPAQUE, LAVA, LIGHT_CRYSTAL, STONE, WATER } from '../src/registry/blocks';
import { ASH, EMBER_STONE, GEYSER, LEAF_PILE, MAPLE_LEAVES, MAPLE_LOG, MAPLE_SAPLING, SINTER } from '../src/registry/blocksNacht';
import { BOTTLE, CHESTNUT, SYRUP, TOOLS } from '../src/registry/items';
import { blockDrops } from '../src/registry/mining';
import { TEXTURE_NAMES } from '../src/registry/textures';
import { CODEX } from '../src/sim/codexEntries';
import type { ServerEvent } from '../src/sim/protocol';
import { growSapling, randomTick } from '../src/sim/randomTicks';
import { Sim } from '../src/sim/Sim';
import { paintTexture } from '../src/textures/paint';
import { hashString } from '../src/util/hash';
import { makeWorld } from './helpers';

const DAY = 24000;

function setup(ground = GRASS, biome?: Biome) {
  const { world, light } = makeWorld(1, (_x, y) => (y < 69 ? STONE : y === 69 ? ground : AIR));
  const generator = biome === undefined ? undefined : ({ sample: () => ({ biome }) } as unknown as TerrainGenerator);
  const s = new Sim({ world, light, time: 6000, dayLengthTicks: DAY, seed: 7, generator });
  s.mobs.spawning = false;
  s.sky.enabled = false;
  const p = s.addPlayer(1, 'survival');
  [p.x, p.y, p.z, p.onGround] = [8.5, 70, 8.5, true];
  const events: ServerEvent[] = [];
  s.onEvent((e) => events.push(e));
  const run = (n: number): void => {
    for (let i = 0; i < n; i++) s.tick();
  };
  const move = (x: number, y: number, z: number, more: object = {}): void =>
    s.handle({ t: 'playerState', x, y, z, yaw: 0, pitch: 0, inWater: false, eyesInWater: false, sprinting: false, jumped: false, landedFrom: 0, ...more }, 1);
  return { s, p, world, events, run, move };
}

/** Nächste Zeit, zu der dieser Geysir gerade ausbricht. */
const eruption = (x: number, y: number, z: number, from = 0): number => {
  let t = from;
  while (geyserAt(x, y, z, t).phase !== 'ausbruch' || geyserAt(x, y, z, t).since !== 0) t++;
  return t;
};

describe('Generator 6', () => {
  const gen = createGenerator(hashString('Tal')) as TerrainGenerator;
  /** Spalten rund um den nächsten Ort mit dieser Landschaft. */
  const around = (biome: Biome, r = 3): { cx: number; cz: number; col: Uint16Array }[] => {
    for (let d = 0; d < 2600; d += 16)
      for (let a = 0; a < 24; a++) {
        const [x, z] = [Math.round(Math.cos(a / 3.82) * d), Math.round(Math.sin(a / 3.82) * d)];
        if (![[0, 0], [28, 0], [-28, 0], [0, 28], [0, -28]].every(([dx, dz]) => gen.sample(x + dx, z + dz).biome === biome)) continue;
        const out = [];
        for (let cx = (x >> 4) - r; cx <= (x >> 4) + r; cx++) for (let cz = (z >> 4) - r; cz <= (z >> 4) + r; cz++) out.push({ cx, cz, col: gen.generateColumn(cx, cz) });
        return out;
      }
    throw new Error('nicht gefunden');
  };
  const reader = (cols: { cx: number; cz: number; col: Uint16Array }[]) => {
    const map = new Map(cols.map((c) => [`${c.cx},${c.cz}`, c.col]));
    return (x: number, y: number, z: number): number => map.get(`${x >> 4},${z >> 4}`)?.[(y << 8) | ((z & 15) << 4) | (x & 15)] ?? -1;
  };

  it('Geysirfeld: Becken sind dicht, Geysire liegen frei, Türme sind massiv', () => {
    const cols = around(Biome.Geyser);
    const at = reader(cols);
    let [pools, vents, towers] = [0, 0, 0];
    for (const { cx, cz, col } of cols)
      for (let i = 64 << 8; i < 130 << 8; i++) {
        const [x, y, z] = [cx * 16 + (i & 15), i >> 8, cz * 16 + ((i >> 4) & 15)];
        if (col[i] === WATER && gen.sample(x, z).biome === Biome.Geyser) {
          pools++;
          for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) {
            const n = at(x + dx, y + dy, z + dz);
            expect(n === -1 || n === WATER || defs[n].solid, `Leck bei ${x} ${y} ${z}: ${defs[n]?.key}`).toBe(true);
          }
        }
        if (col[i] === GEYSER) {
          vents++;
          for (let k = 1; k <= GEYSER_HEIGHT; k++) expect(IS_OPAQUE[at(x, y + k, z)] === 1, 'verdeckt').toBe(false);
        }
        if (col[i] === LIGHT_CRYSTAL && SINTER.includes(at(x + 1, y - 2, z))) {
          towers++;
          for (let k = 3; k < 9; k++) for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) expect(defs[at(x + dx, y - k, z + dz)].solid).toBe(true);
        }
      }
    expect(pools).toBeGreaterThan(60);
    expect(vents).toBeGreaterThan(3);
    expect(towers).toBeGreaterThan(0);
  });

  it('Aschenland: Lava in den Spalten läuft nirgends aus, Glutstein liegt daneben', () => {
    const cols = around(Biome.Ash);
    const at = reader(cols);
    let [lava, ember, ash] = [0, 0, 0];
    for (const { cx, cz, col } of cols)
      for (let i = 62 << 8; i < 140 << 8; i++) {
        if (col[i] === EMBER_STONE) ember++;
        if (col[i] === ASH) ash++;
        if (col[i] !== LAVA) continue;
        lava++;
        const [x, y, z] = [cx * 16 + (i & 15), i >> 8, cz * 16 + ((i >> 4) & 15)];
        for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) {
          const n = at(x + dx, y + dy, z + dz);
          expect(n === -1 || n === LAVA || defs[n].solid, `Leck bei ${x} ${y} ${z}: ${defs[n]?.key}`).toBe(true);
        }
      }
    expect(lava).toBeGreaterThan(20);
    expect(ember).toBeGreaterThan(20);
    expect(ash).toBeGreaterThan(1000);
  });

  it('Herbstwald: Ahorne in allen drei Farben und Laubhaufen, in Generator 5 nichts davon', () => {
    const cols = around(Biome.Autumn);
    const seen = new Set<number>();
    for (const { col } of cols) for (const id of col) seen.add(id);
    for (const id of [...MAPLE_LEAVES, MAPLE_LOG[0], LEAF_PILE]) expect(seen.has(id), defs[id].name).toBe(true);
    const old = createGenerator(hashString('Tal'), 5) as TerrainGenerator;
    for (const { cx, cz } of cols.slice(0, 12)) for (const id of old.generateColumn(cx, cz)) expect(id >= 220 && id < 232).toBe(false);
  });

  it('jede neue Landschaft steht im Buch, aber erst ab Generator 6', () => {
    for (const b of [Biome.Autumn, Biome.Geyser, Biome.Ash]) expect(CODEX.find((e) => e.biome === b)?.gen).toBe(6);
  });
});

describe('Geysir', () => {
  it('Takt: Ruhe, Brodeln, Ausbruch, und das nicht überall gleichzeitig', () => {
    const phases: string[] = [];
    for (let t = 0; t < 700; t++) {
      const { phase } = geyserAt(3, 70, 5, t);
      if (phases[phases.length - 1] !== phase) phases.push(phase);
    }
    expect(phases.join(' ')).toContain('ruhe brodeln ausbruch');
    expect(eruption(3, 70, 5)).not.toBe(eruption(40, 70, 5));
  });

  it('trägt nur beim Ausbruch, nur bis 15 Blöcke und nicht durch eine Decke', () => {
    const { s, world } = setup();
    s.setBlock(3, 69, 5, GEYSER);
    const t = eruption(3, 69, 5);
    expect(geyserLift(world, 3.5, 70, 5.5, t - 1)).toBe(0);
    expect(geyserLift(world, 3.5, 75, 5.5, t + 1)).toBe(0); // Strahl ist noch nicht so hoch
    expect(geyserLift(world, 3.5, 75, 5.5, t + 20)).toBeGreaterThan(0.3);
    expect(geyserLift(world, 3.5, 90, 5.5, t + 20)).toBe(0);
    expect(geyserLift(world, 4.5, 75, 5.5, t + 20)).toBe(0);
    s.setBlock(3, 73, 5, STONE);
    expect(geyserLift(world, 3.5, 75, 5.5, t + 20)).toBe(0);
  });

  it('wirft Kreaturen in die Luft und lässt sich mit einer Steinspitzhacke mitnehmen', () => {
    const { s, run } = setup();
    s.setBlock(3, 69, 5, GEYSER);
    const m = s.mobs.add(MobType.Wollbock, 3.5, 70, 5.5);
    s.time = eruption(3, 69, 5) + 1;
    let top = 0;
    for (let i = 0; i < 40; i++) {
      run(1);
      top = Math.max(top, m.y);
    }
    expect(top).toBeGreaterThan(73);
    expect(blockDrops(GEYSER, TOOLS.spitzhacke[0], () => 0.5)).toEqual([]);
    for (const pick of [TOOLS.spitzhacke[1], TOOLS.spitzhacke[2]]) expect(blockDrops(GEYSER, pick, () => 0.5)).toEqual([{ id: GEYSER, count: 1 }]);
  });

  it('wer hochgetragen wird, erreicht das Ziel «Im Aufwind»', () => {
    const { p, move } = setup();
    move(8.5, 70.4, 8.5);
    expect(p.goals.has('geysir')).toBe(false);
    move(8.5, 71, 8.5, { steam: true, onGround: false });
    expect(p.goals.has('geysir')).toBe(true);
  });
});

describe('Herbst und Hitze', () => {
  it('Ahornsirup: eine Flasche je Stamm, der Saft fliesst nach', () => {
    const { s, p, world, events } = setup();
    s.setBlock(8, 70, 10, MAPLE_LOG[0]);
    p.inventory.main.slots[0] = { id: BOTTLE, count: 2 };
    const tap = (): void => s.handle({ t: 'useItem', hit: { x: 8, y: 70, z: 10, nx: 0, ny: 0, nz: -1, hx: 0.5, hy: 0.5, hz: 0 }, yaw: 0, pitch: 0 }, 1);
    tap();
    expect(p.inventory.count(SYRUP)).toBe(1);
    expect(world.getBlock(8, 70, 10)).toBe(MAPLE_LOG[1]);
    expect(p.goals.has('sirup')).toBe(true);
    tap();
    expect(p.inventory.count(SYRUP)).toBe(1);
    expect(p.inventory.count(BOTTLE)).toBe(1);
    expect(events.some((e) => e.t === 'notice' && e.text.includes('nachfliessen'))).toBe(true);
    for (let i = 0; i < 200; i++) randomTick(s, 8, 70, 10, world.getBlock(8, 70, 10));
    expect(world.getBlock(8, 70, 10)).toBe(MAPLE_LOG[0]);
    // Abgebaut gibt auch der angezapfte Stamm normales Holz
    expect(blockDrops(MAPLE_LOG[1], null, () => 0.5)).toEqual([{ id: MAPLE_LOG[0], count: 1 }]);
  });

  it('Sirup ist auch satt trinkbar, gibt Eile und die Flasche zurück', () => {
    const { p } = setup();
    p.inventory.main.slots[0] = { id: SYRUP, count: 1 };
    expect(p.eat()).toBe(true);
    expect(p.effects.size).toBe(1);
    expect(p.inventory.count(BOTTLE)).toBe(1);
  });

  it('ein Laubhaufen federt den Sturz ab', () => {
    const fall = (soft: boolean): number => {
      const { s, p, move } = setup();
      if (soft) s.setBlock(8, 70, 8, LEAF_PILE);
      move(8.5, 70, 8.5, { onGround: true, landedFrom: 14 });
      return 20 - p.health;
    };
    expect(fall(false)).toBeGreaterThan(6);
    expect(fall(true)).toBeLessThan(fall(false) / 2);
  });

  it('Glutstein verbrennt, ausser man schleicht', () => {
    const { p, run } = setup(EMBER_STONE);
    p.sneaking = true;
    run(30);
    expect(p.health).toBe(20);
    p.sneaking = false;
    run(30);
    expect(p.health).toBeLessThan(20);
  });

  it('warmes Wasser heilt nur im Geysirfeld', () => {
    for (const [biome, heals] of [[Biome.Geyser, true], [Biome.Plains, false]] as const) {
      const { s, p, run } = setup(GRASS, biome);
      for (const y of [69, 70, 71]) s.setBlock(8, y, 8, WATER);
      [p.health, p.hunger, p.saturation, p.inWater] = [10, 10, 0, true];
      run(210);
      expect(p.health > 10, Biome[biome]).toBe(heals);
    }
  });

  it('Ahornsetzling wächst, das Laub hält am Stamm und zerfällt ohne ihn', () => {
    const { s, world } = setup();
    s.setBlock(8, 70, 8, MAPLE_SAPLING);
    expect(growSapling(s, 8, 70, 8)).toBe(true);
    const leaves: [number, number, number][] = [];
    const logs: [number, number, number][] = [];
    for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) for (let y = 70; y < 90; y++) {
      const id = world.getBlock(x, y, z);
      if (MAPLE_LEAVES.includes(id)) leaves.push([x, y, z]);
      if (MAPLE_LOG.includes(id)) logs.push([x, y, z]);
    }
    expect(leaves.length).toBeGreaterThan(40);
    expect(logs.length).toBeGreaterThan(6);
    const tick = (): void => {
      for (let i = 0; i < 40; i++) for (const [x, y, z] of leaves) if (world.getBlock(x, y, z) !== AIR) randomTick(s, x, y, z, world.getBlock(x, y, z));
    };
    const left = (): number => leaves.filter(([x, y, z]) => MAPLE_LEAVES.includes(world.getBlock(x, y, z))).length;
    tick();
    expect(left()).toBe(leaves.length);
    for (const [x, y, z] of logs) s.setBlock(x, y, z, AIR);
    tick();
    expect(left()).toBe(0);
  });

  it('Laub gibt manchmal Setzlinge und Kastanien', () => {
    let r = 0;
    const seq = (): number => (r = (r * 16807 + 11) % 2147483647) / 2147483647;
    const got = new Set<number>();
    for (let i = 0; i < 600; i++) for (const d of blockDrops(MAPLE_LEAVES[i % 3], null, seq)) got.add(d.id);
    expect(got.has(MAPLE_SAPLING)).toBe(true);
    expect(got.has(CHESTNUT)).toBe(true);
  });
});

describe('Texturen', () => {
  it('passen in zwei Texturen zu je 256 Ebenen (mehr garantiert WebGL 2 nicht)', () => {
    expect(TEXTURE_NAMES.length).toBeLessThanOrEqual(512);
  });

  it('jede ist bemalt, keine hat schwarze Löcher', () => {
    for (const name of TEXTURE_NAMES) {
      const px = paintTexture(name);
      let [solid, black] = [0, 0];
      for (let i = 0; i < 1024; i += 4) {
        if (!px[i + 3]) continue;
        solid++;
        if (!px[i] && !px[i + 1] && !px[i + 2]) black++;
      }
      expect(solid, `${name} ist leer`).toBeGreaterThan(0);
      expect(black / solid, `${name} hat schwarze Flächen`).toBeLessThan(0.15);
    }
  });
});
