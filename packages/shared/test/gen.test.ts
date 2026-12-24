import { describe, expect, it } from 'vitest';
import { Biome } from '../src/gen/biomes';
import { createGenerator, knownGenerator, TerrainGenerator } from '../src/gen/terrain';
import { TerrainGeneratorV2 } from '../src/gen/terrainV2';
import { hashString, mix32, seedFromInput } from '../src/util/hash';
import { AIR, BEDROCK, WATER } from '../src/registry/blocks';
import { SEA_LEVEL } from '../src/constants';

function hashColumn(data: Uint16Array): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < data.length; i++) {
    h ^= data[i];
    h = Math.imul(h, 0x01000193);
  }
  return mix32(h);
}

describe('Weltgenerierung', () => {
  it('ist deterministisch (gleicher Seed → gleiche Spalte)', () => {
    const a = new TerrainGenerator(hashString('BENCH'));
    const b = new TerrainGenerator(hashString('BENCH'));
    for (const [cx, cz] of [
      [0, 0],
      [3, -7],
      [-12, 40],
    ]) {
      expect(hashColumn(a.generateColumn(cx, cz))).toBe(hashColumn(b.generateColumn(cx, cz)));
    }
  });

  it('liefert für verschiedene Seeds verschiedene Welten', () => {
    const a = new TerrainGenerator(1).generateColumn(0, 0);
    const b = new TerrainGenerator(2).generateColumn(0, 0);
    expect(hashColumn(a)).not.toBe(hashColumn(b));
  });

  it('Golden Hash bleibt stabil (Änderung = bewusste Formatänderung)', () => {
    const gen = new TerrainGeneratorV2(hashString('BENCH'));
    const hashes = [
      [0, 0],
      [1, 0],
      [-5, 9],
    ].map(([cx, cz]) => hashColumn(gen.generateColumn(cx, cz)));
    expect(hashes).toMatchSnapshot();
  });

  it('Golden Hash (Generator 3) bleibt stabil – jede Änderung reisst Kanten in bestehende Welten', () => {
    const gen = new TerrainGenerator(hashString('BENCH'), 3);
    const hashes = [
      [0, 0],
      [1, 0],
      [-5, 9],
    ].map(([cx, cz]) => hashColumn(gen.generateColumn(cx, cz)));
    expect(hashes).toMatchSnapshot();
  });

  it('Golden Hash (Generator 4) bleibt stabil', () => {
    const gen = new TerrainGenerator(hashString('BENCH'), 4);
    expect([[0, 0], [5, -3], [-12, 40], [100, 100]].map(([cx, cz]) => hashColumn(gen.generateColumn(cx, cz)))).toMatchSnapshot();
  });

  it('Golden Hash (Generator 5 und 6) bleibt stabil', () => {
    for (const v of [5, 6]) {
      const gen = new TerrainGenerator(hashString('BENCH'), v);
      expect([[0, 0], [5, -3], [-12, 40], [100, 100]].map(([cx, cz]) => hashColumn(gen.generateColumn(cx, cz))), `Version ${v}`).toMatchSnapshot();
    }
  });

  it('alte Welten bekommen den alten Generator, neue den neuen', () => {
    expect(createGenerator(1, 2).version).toBe(2);
    expect(createGenerator(1, 3).version).toBe(3);
    expect(createGenerator(1, 3).landmarks).toBeUndefined();
    expect(createGenerator(1, 4).landmarks!.find('werkstatt', 0, 0)).toBeNull();
    expect(createGenerator(1).version).toBe(6);
    expect([undefined, 1, 7, 2.5, '3', 2, 3, 4, 5, 6].map(knownGenerator)).toEqual([false, false, false, false, false, true, true, true, true, true]);
  });

  it('hat Urgestein am Boden und kein Wasser über dem Meeresspiegel (ausser den Becken im Geysirfeld)', () => {
    const gen = new TerrainGenerator(42);
    for (let cx = -3; cx <= 3; cx++) {
      const col = gen.generateColumn(cx, 2);
      for (let z = 0; z < 16; z++)
        for (let x = 0; x < 16; x++) {
          expect(col[(z << 4) | x]).toBe(BEDROCK);
          if (gen.sample(cx * 16 + x, 32 + z).biome === Biome.Geyser) continue;
          for (let y = SEA_LEVEL + 1; y < 256; y++) expect(col[(y << 8) | (z << 4) | x]).not.toBe(WATER);
        }
    }
  });

  it('findet einen Spawn über dem Meeresspiegel', () => {
    const gen = new TerrainGenerator(hashString('Spawn-Test'));
    const s = gen.findSpawn();
    expect(s.y).toBeGreaterThan(SEA_LEVEL);
    const col = gen.generateColumn(Math.floor(s.x) >> 4, Math.floor(s.z) >> 4);
    const lx = Math.floor(s.x) & 15;
    const lz = Math.floor(s.z) & 15;
    expect(col[((s.y - 1) << 8) | (lz << 4) | lx]).not.toBe(AIR);
  });

  it('neue Welten beginnen auf ebenem Boden, alte behalten ihren Startpunkt', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const gen = createGenerator(seed) as TerrainGenerator;
      const s = gen.findSpawn();
      const [x, z] = [Math.floor(s.x), Math.floor(s.z)];
      expect(gen.sample(x, z).height, `Seed ${seed}`).toBeGreaterThan(SEA_LEVEL);
      for (const [dx, dz] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) expect(Math.abs(gen.sample(x + dx, z + dz).height - (s.y - 1)), `Seed ${seed}`).toBeLessThanOrEqual(1);
    }
    expect(createGenerator(hashString('Abenteuer'), 5).findSpawn()).toEqual({ x: -33.5, y: 67, z: 34.5 });
  });

  it('Seed-Eingabe: Zahlen bleiben Zahlen, Text wird gehasht', () => {
    expect(seedFromInput('12345')).toBe(12345);
    expect(seedFromInput('Hallo')).toBe(hashString('Hallo'));
    expect(seedFromInput('Hallo')).toBe(seedFromInput(' Hallo '));
  });
});
