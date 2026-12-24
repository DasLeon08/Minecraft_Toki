import { describe, expect, it } from 'vitest';
import { AIR, BRICKS, CACTUS, GRASS, STONE, SUNCUP, WATER } from '../src/registry/blocks';
import { createGenerator } from '../src/gen/terrain';
import { Sim } from '../src/sim/Sim';
import { standHeight } from '../src/world/stand';
import { makeWorld } from './helpers';

describe('Sichere Standorte', () => {
  const world = (blocks: Record<number, number>) => (_x: number, y: number, _z: number): number => blocks[y] ?? AIR;

  it('nimmt die nächste freie Höhe über festem Boden', () => {
    expect(standHeight(world({ 59: STONE }), 0, 60, 0)).toBe(60);
    expect(standHeight(world({ 59: STONE, 60: STONE, 61: STONE }), 0, 60, 0)).toBe(62);
    expect(standHeight(world({ 56: STONE }), 0, 60, 0)).toBe(57);
    expect(standHeight(world({ 59: GRASS, 60: SUNCUP }), 0, 60, 0)).toBe(60); // Blumen stören nicht
  });

  it('meidet Wasser, Kaktus und zu niedrige Decken', () => {
    expect(standHeight(world({ 58: STONE, 59: WATER, 60: WATER }), 0, 60, 0)).toBeNull();
    expect(standHeight(world({ 59: CACTUS }), 0, 60, 0)).toBeNull();
    expect(standHeight(world({ 59: STONE, 61: STONE }), 0, 60, 0)).toBe(62);
    expect(standHeight(() => AIR, 0, 60, 0)).toBeNull();
  });

  it('rund um den Startpunkt echter Welten findet sich fast überall ein Platz', () => {
    let found = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const g = createGenerator(seed);
      const s = g.findSpawn();
      const cols = new Map<string, Uint16Array>();
      const get = (x: number, y: number, z: number): number => {
        const k = `${x >> 4},${z >> 4}`;
        if (!cols.has(k)) cols.set(k, g.generateColumn(x >> 4, z >> 4));
        return cols.get(k)![(y << 8) | ((z & 15) << 4) | (x & 15)];
      };
      for (const [dx, dz] of [[2, 1], [-2, 1], [1, -2], [-1, -2]]) if (standHeight(get, Math.floor(s.x) + dx, s.y, Math.floor(s.z) + dz, 4) !== null) found++;
    }
    expect(found).toBeGreaterThan(40);
  });

  it('wer am zugebauten Startpunkt neu beginnt, steht obenauf statt in der Wand', () => {
    const { world: w, light } = makeWorld(2, (_x, y) => (y < 60 ? STONE : AIR));
    const s = new Sim({ world: w, light, time: 6000, dayLengthTicks: 24000 });
    s.mobs.spawning = false;
    s.spawn = { x: 0.5, y: 60, z: 0.5 };
    for (let y = 60; y < 64; y++) s.setBlock(0, y, 0, BRICKS);
    const p = s.addPlayer(1, 'survival');
    [p.x, p.y, p.z] = [5.5, 60, 5.5];
    p.damage(100, 'generic');
    s.tick();
    s.handle({ t: 'respawn' }, 1);
    expect([p.x, p.y, p.z]).toEqual([0.5, 64, 0.5]);
  });
});
