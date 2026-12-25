import { describe, expect, it } from 'vitest';
import { WORLD_HEIGHT } from '../src/constants';
import { Biome, isSea } from '../src/gen/biomes';
import { AIR_VENT, FORGE_HEARTH, QUENCH_BUCKET, RIDDLE, Riddle } from '../src/registry/blocksNacht';
import { LANDMARK_KINDS, type Landmark, type LandmarkKind } from '../src/gen/landmarks';
import { TerrainGenerator } from '../src/gen/terrain';
import { AIR, ANVIL, BED, DEEP_GLIMM_ORE, defs, GLIMM_ORE, KETTLE, LADDER, LOOT_CHEST, SANDSTONE, SPAWNER, STAR_LENS, WATER } from '../src/registry/blocks';
import { canStay } from '../src/sim/placement';
import { getItem } from '../src/registry/items';
import { Container } from '../src/sim/inventory';
import { fillLoot } from '../src/sim/loot';

const SEEDS = [1, 7, 42, 2024];

/** Gelände rund um ein Wahrzeichen, Spalte für Spalte erzeugt. */
function area(gen: TerrainGenerator, l: Landmark, reverse = false): (x: number, y: number, z: number) => number {
  const cols = new Map<string, Uint16Array>();
  const list: [number, number][] = [];
  for (let cx = (l.x - 14) >> 4; cx <= (l.x + 14) >> 4; cx++) for (let cz = (l.z - 14) >> 4; cz <= (l.z + 14) >> 4; cz++) list.push([cx, cz]);
  if (reverse) list.reverse();
  for (const [cx, cz] of list) cols.set(`${cx},${cz}`, gen.generateColumn(cx, cz));
  return (x, y, z) => (y < 0 || y >= WORLD_HEIGHT ? AIR : (cols.get(`${x >> 4},${z >> 4}`)?.[(y << 8) | ((z & 15) << 4) | (x & 15)] ?? -1));
}

function* cells(l: Landmark): Generator<[number, number, number]> {
  for (let y = Math.max(1, l.y - 18); y <= l.y + 24; y++) for (let z = l.z - 11; z <= l.z + 11; z++) for (let x = l.x - 11; x <= l.x + 11; x++) yield [x, y, z];
}

function nearest(kind: LandmarkKind): { gen: TerrainGenerator; l: Landmark } {
  for (const seed of SEEDS) {
    const gen = new TerrainGenerator(seed);
    const l = gen.landmarks!.find(kind, 0, 0, 5);
    if (l) return { gen, l };
  }
  throw new Error(`Kein ${kind} gefunden`);
}

describe('Wahrzeichen (Generator 4)', () => {
  it('kommen in jeder Welt vor, aber nicht zu dicht', () => {
    for (const kind of LANDMARK_KINDS) {
      let found = 0;
      for (const seed of SEEDS) {
        const gen = new TerrainGenerator(seed);
        const list: Landmark[] = [];
        for (let rx = -4; rx <= 4; rx++) for (let rz = -4; rz <= 4; rz++) {
          const l = gen.landmarks!.inRegion(kind, rx, rz);
          if (l) list.push(l);
        }
        found += list.length;
        for (const a of list) for (const b of list) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(30);
      }
      expect(found, kind).toBeGreaterThan(6);
    }
  }, 30000);

  it('stehen im passenden Biom', () => {
    const { gen, l } = nearest('brunnen');
    expect(gen.sample(l.x, l.z).biome).toBe(Biome.Desert);
    const w = nearest('wrack');
    expect(isSea(w.gen.sample(w.l.x, w.l.z).biome)).toBe(true);
    const h = nearest('halle');
    expect(isSea(h.gen.sample(h.l.x, h.l.z).biome)).toBe(true);
  });

  // Die Werkstatt hat ihre eigenen Tests (werkstatt.test.ts)
  for (const kind of LANDMARK_KINDS.filter((k) => k !== 'werkstatt'))
    it(`${kind}: über Spaltengrenzen hinweg gleich, unabhängig von der Reihenfolge, alles hat Halt`, () => {
      const { gen, l } = nearest(kind);
      const a = area(gen, l);
      const b = area(new TerrainGenerator(gen.seed), l, true);
      const count = new Map<number, number>();
      const loose: string[] = [];
      for (const [x, y, z] of cells(l)) {
        const id = a(x, y, z);
        if (id !== b(x, y, z)) throw new Error(`Unterschied bei ${x},${y},${z}`);
        count.set(id, (count.get(id) ?? 0) + 1);
        if (id && !canStay(a, x, y, z, id)) loose.push(`${defs[id].key} ${x - l.x},${y - l.y},${z - l.z}`);
      }
      expect(loose).toEqual([]);
      const has = (ids: readonly number[]): number => ids.reduce((n, id) => n + (count.get(id) ?? 0), 0);
      expect(has([LOOT_CHEST])).toBe({ wrack: 2, huette: 1, brunnen: 2, sternwarte: 3, halle: 2, schmiede: 2, eisturm: 0, echotempel: 0 }[kind]);
      if (kind === 'eisturm') expect([has([RIDDLE[Riddle.LichtAus], RIDDLE[Riddle.LichtAn]]), has([RIDDLE[Riddle.Siegel]]), has(LADDER)]).toEqual([16, 2, 10]);
      if (kind === 'echotempel') expect([has(RIDDLE.slice(Riddle.Echo, Riddle.EchoKlingt)), has([RIDDLE[Riddle.Lauschstein]])]).toEqual([5, 1]);
      if (kind === 'schmiede') expect([has([QUENCH_BUCKET[0]]), has([FORGE_HEARTH[0]]), has([ANVIL])]).toEqual([4, 1, 1]);
      if (kind === 'halle') expect([has(BED), has(KETTLE), has([AIR_VENT]) > 0]).toEqual([2, 1, true]);
      if (kind === 'sternwarte') expect([has(STAR_LENS), has(BED), has(KETTLE), has(LADDER)]).toEqual([1, 2, 1, 12]);
      if (kind === 'huette') expect([has(BED), has(KETTLE)]).toEqual([2, 1]);
      if (kind === 'brunnen') expect([has([SPAWNER]), has(LADDER)]).toEqual([1, 14]);
      if (kind === 'wrack') expect(count.get(WATER)).toBeGreaterThan(500);
    });

  it('der Weg nach oben ist frei: Leiter führt durch beide Böden zur Linse, im Brunnen bis in die Kammer', () => {
    const s = nearest('sternwarte');
    let g = area(s.gen, s.l);
    const at = (l: Landmark, u: number, t: number): [number, number] => {
      const [ix, iz] = [[0, -1], [1, 0], [0, 1], [-1, 0]][l.rot];
      return [l.x - iz * u + ix * t, l.z + ix * u + iz * t];
    };
    const [lx, lz] = at(s.l, 0, 5);
    for (let y = 1; y <= 12; y++) expect(LADDER).toContain(g(lx, s.l.y + y, lz));
    for (let y = 13; y <= 14; y++) expect(g(lx, s.l.y + y, lz)).toBe(AIR);
    const w = nearest('brunnen');
    g = area(w.gen, w.l);
    const [wx, wz] = at(w.l, 0, -1);
    for (let y = -13; y <= 0; y++) expect(LADDER).toContain(g(wx, w.l.y + y, wz));
    expect(g(wx, w.l.y + 1, wz)).toBe(AIR);
    const [bx, bz] = at(w.l, 0, 1);
    expect([g(bx, w.l.y - 13, bz), g(bx, w.l.y - 14, bz)]).toEqual([SPAWNER, SANDSTONE]);
  });

  it('Landschaft bleibt wie in Generator 3, nur Glimmerz und Wahrzeichen kommen dazu', () => {
    const [g3, g4] = [new TerrainGenerator(99, 3), new TerrainGenerator(99, 4)];
    let ore = 0;
    let other = 0;
    for (let cx = 0; cx < 6; cx++)
      for (let cz = 0; cz < 6; cz++) {
        const near = LANDMARK_KINDS.some((k) => {
          const l = g4.landmarks!.find(k, cx * 16 + 8, cz * 16 + 8, 1);
          return l && Math.abs(l.x - cx * 16 - 8) < 40 && Math.abs(l.z - cz * 16 - 8) < 40;
        });
        if (near) continue;
        const [a, b] = [g3.generateColumn(cx, cz), g4.generateColumn(cx, cz)];
        for (let i = 0; i < a.length; i++) {
          if (a[i] === b[i]) continue;
          if (b[i] === GLIMM_ORE || b[i] === DEEP_GLIMM_ORE) ore++;
          else other++;
        }
      }
    expect(other).toBe(0);
    expect(ore).toBeGreaterThan(100);
  });

  it('Beute passt zum Bauwerk und enthält nur gültige Items', () => {
    for (const kind of [undefined, ...LANDMARK_KINDS])
      for (let i = 0; i < 30; i++) {
        const c = new Container(27);
        fillLoot(c, i, i * 3, 60, -i, kind);
        const got = c.slots.filter(Boolean);
        expect(got.length).toBeGreaterThan(kind ? 5 : 4);
        for (const s of got) expect(getItem(s!.id)).toBeTruthy();
      }
    // Ohne Wahrzeichen bleibt die Auslosung wie bisher
    const [a, b] = [new Container(27), new Container(27)];
    fillLoot(a, 5, 1, 2, 3);
    fillLoot(b, 5, 1, 2, 3, 'wrack');
    for (let i = 0; i < 27; i++) if (a.slots[i]) expect(b.slots[i]).toEqual(a.slots[i]);
  });
});
