import { describe, expect, it } from 'vitest';
import { AIR, CAVE_LEAF, CAVE_MOSS, CLUSTERS, CONES, CRYSTALS, defs, DRIPSTONE, GLIMM_LAMP, GLITTER_STONE, IS_OPAQUE, LISTEN_STONE, STONE, VINE, WATER } from '../src/registry/blocks';
import { CRYSTAL_SHARD, GLOW_BERRY, MINER_HELMET } from '../src/registry/items';
import { CaveZone } from '../src/gen/caves';
import { createGenerator, TerrainGenerator } from '../src/gen/terrain';
import { MobType } from '../src/mobs/registry';
import { canStay } from '../src/sim/placement';
import { Effect } from '../src/sim/effects';
import { randomTick } from '../src/sim/randomTicks';
import { Sim } from '../src/sim/Sim';
import { makeWorld } from './helpers';

function setup(fill: (x: number, y: number, z: number) => number = (_x, y) => (y <= 60 ? STONE : 0)) {
  const { world, light } = makeWorld(2, fill);
  const s = new Sim({ world, light, time: 18000, dayLengthTicks: 24000, mode: 'survival', spawnMobs: false });
  const p = s.addPlayer(1, 'survival');
  [p.x, p.y, p.z] = [0.5, 61, 0.5];
  return { s, p };
}
const run = (s: Sim, n: number, each?: () => void) => {
  for (let i = 0; i < n; i++) {
    each?.();
    s.tick();
  }
};
const walk = (s: Sim, p: ReturnType<typeof setup>['p'], dx: number, sneaking: boolean) =>
  s.handle({ t: 'playerState', x: p.x + dx, y: p.y, z: p.z, yaw: 0, pitch: 0, inWater: false, eyesInWater: false, sprinting: false, jumped: false, landedFrom: 0, onGround: true, sneaking });

describe('Höhlenlandschaften (Generator 5)', () => {
  /** Mitte einer Landschaft (Kern) in einer Testwelt. */
  function centre(gen: TerrainGenerator, zone: CaveZone): [number, number] {
    for (let r = 0; r < 3000; r += 16) for (let a = 0; a < 6.28; a += 0.3) {
      const [x, z] = [Math.round(Math.cos(a) * r), Math.round(Math.sin(a) * r)];
      const c = gen.caves!.at(x, z);
      if (c.zone === zone && c.core > 0.9 && gen.sample(x, z).height > 66) return [x >> 4, z >> 4];
    }
    throw new Error('nicht gefunden');
  }

  for (const zone of [CaveZone.Moosgrotte, CaveZone.Kristallgrotte, CaveZone.Tropfsteinhoehle])
    it(`${CaveZone[zone]}: geschmückt, alles hat Halt, Teiche laufen nicht aus`, () => {
      const gen = new TerrainGenerator(4242);
      const [cx, cz] = centre(gen, zone);
      const cols = new Map<string, Uint16Array>();
      for (let x = cx - 3; x <= cx + 3; x++) for (let z = cz - 3; z <= cz + 3; z++) cols.set(`${x},${z}`, gen.generateColumn(x, z));
      const get = (x: number, y: number, z: number): number => cols.get(`${x >> 4},${z >> 4}`)?.[(y << 8) | ((z & 15) << 4) | (x & 15)] ?? -1;
      const count = new Map<number, number>();
      const bad: string[] = [];
      for (let x = (cx - 2) * 16; x < (cx + 3) * 16; x++)
        for (let z = (cz - 2) * 16; z < (cz + 3) * 16; z++)
          for (let y = 5; y < 70; y++) {
            const id = get(x, y, z);
            if (id === AIR || id === STONE) continue;
            count.set(id, (count.get(id) ?? 0) + 1);
            const kind = defs[id].kind;
            if (['ranke', 'druse', 'zapfen', 'grottenpflanze'].includes(kind) && !canStay(get, x, y, z, id)) bad.push(`${defs[id].key} ${x},${y},${z}`);
            // Teich: ringsum und unten dicht (tief unten, weit weg von Seen und Meer)
            if (id === WATER && y < 45 && get(x, y + 1, z) === AIR && gen.sample(x, z).height > 70)
              for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) {
                const n = get(x + dx, y + dy, z + dz);
                if (n !== WATER && !IS_OPAQUE[n]) bad.push(`Teich offen ${x},${y},${z} → ${defs[n]?.key}`);
              }
          }
      expect(bad.slice(0, 5)).toEqual([]);
      const has = (ids: readonly number[]): number => ids.reduce((n, id) => n + (count.get(id) ?? 0), 0);
      if (zone === CaveZone.Moosgrotte) expect([has([CAVE_MOSS]) > 200, has(VINE) > 20, has([CAVE_LEAF]) > 10]).toEqual([true, true, true]);
      if (zone === CaveZone.Kristallgrotte) expect([has([GLITTER_STONE]) > 200, has(CLUSTERS.flat()) > 20, has(CRYSTALS) >= 0]).toEqual([true, true, true]);
      if (zone === CaveZone.Tropfsteinhoehle) expect([has([DRIPSTONE]) > 200, has(CONES) > 30]).toEqual([true, true]);
    });

  it('alte Welten bleiben ohne Höhlenlandschaften', () => {
    const g = createGenerator(4242, 4);
    expect(g.caves).toBeUndefined();
    const { s } = setup();
    expect(s.caveZone(0, 30, 0)).toBe(CaveZone.Keine);
  });
});

describe('Lauscher', () => {
  it('läuft zu Geräuschen, bemerkt Schleichende nicht und verliert bei Stille das Interesse', () => {
    const { s, p } = setup();
    const m = s.mobs.add(MobType.Lauscher, 9.5, 61, 0.5);
    // Schleichen in seiner Nähe: keine Reaktion
    run(s, 60, () => walk(s, p, 0.03, true));
    expect(m.angry).toBeLessThanOrEqual(0);
    [m.x, m.z, m.path] = [p.x + 7, p.z, null];
    // Normale Schritte: Er kommt
    const d0 = Math.hypot(m.x - p.x, m.z - p.z);
    let hurt = false;
    s.onEvent((e) => e.t === 'hurt' && (hurt = true));
    run(s, 120, () => walk(s, p, s.tickCount % 2 ? 0.1 : -0.1, false));
    expect(Math.hypot(m.x - p.x, m.z - p.z)).toBeLessThan(d0 - 4);
    expect(hurt).toBe(true);
    // Weggehen (leise) und warten: Er beruhigt sich
    p.health = 20;
    [p.x, p.z] = [-14.5, -14.5];
    run(s, 260, () => walk(s, p, 0, true));
    expect(m.angry).toBeLessThanOrEqual(0);
  });

  it('lässt sich mit Lärm weglocken und schont Spieler im Kreativmodus', () => {
    const { s, p } = setup();
    const m = s.mobs.add(MobType.Lauscher, 0.5, 61, 6.5);
    p.mode = 'creative';
    run(s, 80, () => walk(s, p, s.tickCount % 2 ? 0.1 : -0.1, false));
    expect(p.health).toBe(20);
    [m.x, m.z, m.path] = [0.5, 6.5, null];
    s.noise(14, 61, 14, 20, 99);
    run(s, 80);
    expect(Math.hypot(m.x - 14, m.z - 14)).toBeLessThan(5);
  });
});

describe('Zapfen, Ranken, Horchstein', () => {
  const roof = (x: number, y: number, z: number): number => (y <= 60 || (y >= 70 && y <= 72) ? STONE : ((x + z) & 0) as number);

  it('ein loser Zapfen stürzt herab, verletzt und zerspringt; der Rest der Kette fällt mit', () => {
    const { s, p } = setup(roof);
    s.setBlock(0, 69, 0, CONES[1]);
    s.setBlock(0, 68, 0, CONES[0]);
    s.setBlock(0, 70, 0, AIR); // Halt weg
    expect([s.world.getBlock(0, 69, 0), s.world.getBlock(0, 68, 0)]).toEqual([AIR, AIR]);
    run(s, 60);
    expect(p.health).toBeLessThan(18);
    expect(p.health).toBeGreaterThan(0);
    expect(s.world.getBlock(0, 61, 0)).toBe(AIR);
    const left = [...s.items.values()].filter((e) => e.item.id === CONES[0]).reduce((n, e) => n + e.item.count, 0) + p.inventory.count(CONES[0]);
    expect(left).toBe(2);
  });

  it('Lärm löst Zapfen, Schleichen nicht', () => {
    const { s, p } = setup(roof);
    for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) s.setBlock(x, 69, z, CONES[0]);
    const left = () => {
      let n = 0;
      for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) if (s.world.getBlock(x, 69, z) === CONES[0]) n++;
      return n;
    };
    run(s, 100, () => walk(s, p, s.tickCount % 2 ? 0.1 : -0.1, true));
    expect(left()).toBe(81);
    s.noise(0.5, 61, 0.5, 48);
    expect(left()).toBeLessThan(40);
    p.health = 20;
  });

  it('Ranken wachsen, tragen Leuchtbeeren und lassen sich ernten; ohne Decke fallen sie ab', () => {
    const { s, p } = setup(roof);
    s.setBlock(1, 69, 0, VINE[1]);
    for (let i = 0; i < 400; i++) for (let y = 69; y > 61; y--) if (defs[s.world.getBlock(1, y, 0)].kind === 'ranke') randomTick(s, 1, y, 0, s.world.getBlock(1, y, 0));
    let len = 0;
    while (defs[s.world.getBlock(1, 69 - len, 0)].kind === 'ranke') len++;
    expect(len).toBeGreaterThan(3);
    expect(VINE.indexOf(s.world.getBlock(1, 70 - len, 0)) & 1).toBe(1); // unten ist die Spitze
    s.setBlock(1, 63, 0, VINE[3]);
    s.handle({ t: 'useBlock', x: 1, y: 63, z: 0 });
    expect(s.world.getBlock(1, 63, 0)).toBe(VINE[1]);
    run(s, 40);
    expect(p.inventory.count(GLOW_BERRY) + [...s.items.values()].filter((e) => e.item.id === GLOW_BERRY).length).toBeGreaterThan(0);
    s.setBlock(1, 70, 0, AIR);
    expect(s.world.getBlock(1, 69, 0)).toBe(AIR);
    expect(s.world.getBlock(1, 68, 0)).toBe(AIR);
  });

  it('der Horchstein schaltet eine Lampe bei Schritten, nicht beim Schleichen', () => {
    const { s, p } = setup();
    s.setBlock(3, 61, 0, LISTEN_STONE[0]);
    s.setBlock(4, 61, 0, GLIMM_LAMP[0]);
    run(s, 40, () => walk(s, p, s.tickCount % 2 ? 0.1 : -0.1, true));
    expect(s.world.getBlock(4, 61, 0)).toBe(GLIMM_LAMP[0]);
    run(s, 10, () => walk(s, p, s.tickCount % 2 ? 0.1 : -0.1, false));
    expect(s.world.getBlock(3, 61, 0)).toBe(LISTEN_STONE[1]);
    expect(s.world.getBlock(4, 61, 0)).toBe(GLIMM_LAMP[1]);
    run(s, 60, () => walk(s, p, 0, true));
    expect([s.world.getBlock(3, 61, 0), s.world.getBlock(4, 61, 0)]).toEqual([LISTEN_STONE[0], GLIMM_LAMP[0]]);
  });
});

describe('Höhlenbewohner und Grubenhelm', () => {
  it('Krabben wehren sich und lassen Splitter fallen, Grottlinge danken für Leuchtbeeren', () => {
    const { s, p } = setup();
    const c = s.mobs.add(MobType.Kristallkrabbe, 2.5, 61, 0.5, { variant: 1 });
    s.mobs.hurt(c, 2, p);
    expect(c.angry).toBeGreaterThan(0);
    run(s, 80);
    expect(p.health).toBeLessThan(20);
    c.hurtTime = 0;
    s.mobs.hurt(c, 99, p);
    run(s, 30);
    expect([...s.items.values()].some((e) => e.item.id === CRYSTAL_SHARD) || p.inventory.count(CRYSTAL_SHARD) > 0).toBe(true);
    for (let x = 4; x < 8; x++) for (let z = 0; z < 4; z++) s.setBlock(x, 60, z, WATER);
    const g = s.mobs.add(MobType.Grottling, 5.5, 60.2, 1.5);
    run(s, 40);
    expect(g.health).toBe(5);
    p.inventory.main.slots[0] = { id: GLOW_BERRY, count: 2 };
    p.selected = 0;
    [p.x, p.z] = [g.x - 1, g.z];
    s.handle({ t: 'useMob', mob: g.id });
    expect(p.effect(Effect.Wasseratmung)).toBe(1);
    expect(p.inventory.count(GLOW_BERRY)).toBe(1);
    expect(p.goals.has('grottling')).toBe(true);
  });

  it('der Grubenhelm gibt Nachtsicht, solange man ihn trägt', () => {
    const { s, p } = setup();
    p.inventory.armor.slots[0] = { id: MINER_HELMET, count: 1 };
    run(s, 45);
    expect(p.effect(Effect.Nachtsicht)).toBe(1);
    p.inventory.armor.slots[0] = null;
    run(s, 420);
    expect(p.effect(Effect.Nachtsicht)).toBe(0);
  });
});
