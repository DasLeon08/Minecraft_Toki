import { describe, expect, it } from 'vitest';
import { Biome } from '../src/gen/biomes';
import { ruinAt, TEMPLE_CHEST, TEMPLE_LISTENER, TEMPLE_STONES, towerStart, TOWER_LADDER, TOWER_RINGS, TOWER_STOREY } from '../src/gen/ruins';
import { LANDMARK_KINDS, type Landmark, type LandmarkKind } from '../src/gen/landmarks';
import { TerrainGenerator } from '../src/gen/terrain';
import { meshSection } from '../src/mesh/mesher';
import { MobType } from '../src/mobs/registry';
import { onIce, PlayerBody } from '../src/physics/player';
import { AIR, CHESTS, COAL_ORE, defs, LADDER, LOOT_CHEST, STONE, WATER } from '../src/registry/blocks';
import { ICE, RIDDLE, Riddle } from '../src/registry/blocksNacht';
import { ECHO_STONES, FROST_LAMP, FROST_STAFF, getItem, SINGING_BOWL } from '../src/registry/items';
import { blockDrops } from '../src/registry/mining';
import { Container } from '../src/sim/inventory';
import { fillLoot } from '../src/sim/loot';
import type { ServerEvent } from '../src/sim/protocol';
import { ECHO_WAIT, FREEZE_TICKS, FROST_WAIT } from '../src/sim/relics';
import { echoSong } from '../src/sim/riddles';
import { Sim } from '../src/sim/Sim';
import { computeColumnLight, LightEngine } from '../src/light/light';
import { ChunkColumn } from '../src/world/ChunkColumn';
import { World } from '../src/world/World';
import { makeWorld } from './helpers';

const gens = new Map<number, TerrainGenerator>();
const genFor = (seed: number): TerrainGenerator => gens.get(seed) ?? gens.set(seed, new TerrainGenerator(seed)).get(seed)!;

function nearest(kind: LandmarkKind): { gen: TerrainGenerator; l: Landmark } {
  for (const seed of [42, 7, 2024, 1]) {
    const l = genFor(seed).landmarks!.find(kind, 0, 0, 4);
    if (l) return { gen: genFor(seed), l };
  }
  throw new Error(`Kein ${kind}`);
}

/** Echte Welt rund um die nächste Ruine, mit echtem Generator. */
function ruin(kind: LandmarkKind) {
  const { gen, l: site } = nearest(kind);
  const world = new World();
  const light = new LightEngine(world);
  for (let cz = (site.z >> 4) - 2; cz <= (site.z >> 4) + 2; cz++)
    for (let cx = (site.x >> 4) - 2; cx <= (site.x >> 4) + 2; cx++) {
      const flat = gen.generateColumn(cx, cz);
      world.addColumn(ChunkColumn.fromFlat(cx, cz, flat, computeColumnLight(flat)));
      light.stitchColumn(cx, cz);
    }
  const sim = new Sim({ world, light, time: 6000, dayLengthTicks: 24000, seed: gen.seed, generator: gen });
  sim.mobs.spawning = false;
  const p = sim.addPlayer(1, 'survival');
  const events: ServerEvent[] = [];
  sim.onEvent((e) => events.push(e));
  const stand = (q: readonly number[]): void => {
    [p.x, p.y, p.z, p.onGround] = [q[0] + 0.5, q[1], q[2] + 0.5, true];
  };
  const get = (q: readonly number[]): number => world.getBlock(q[0], q[1], q[2]);
  const use = (q: readonly number[]): void => sim.handle({ t: 'useBlock', x: q[0], y: q[1], z: q[2] }, 1);
  const run = (n: number): void => {
    for (let i = 0; i < n; i++) sim.tick();
  };
  const notices = (): string[] => events.flatMap((e) => (e.t === 'notice' ? [e.text] : []));
  return { sim, p, site, stand, get, use, run, notices, events };
}

describe('Rätselruinen: Bauplan', () => {
  it('stehen im passenden Biom', () => {
    const a = nearest('eisturm');
    expect(a.gen.sample(a.l.x, a.l.z).biome).toBe(Biome.Snowfields);
    const b = nearest('echotempel');
    expect(b.gen.sample(b.l.x, b.l.z).biome).toBe(Biome.Jungle);
  });

  it('stehen nie in einem anderen Bauwerk', () => {
    let seen = 0;
    for (const seed of [42, 7, 2024, 1, 99, 1234])
      for (const kind of ['eisturm', 'echotempel'] as const)
        for (let rx = -3; rx <= 3; rx++)
          for (let rz = -3; rz <= 3; rz++) {
            const l = genFor(seed).landmarks!.inRegion(kind, rx, rz);
            if (!l) continue;
            seen++;
            for (const other of LANDMARK_KINDS) {
              if (other === 'eisturm' || other === 'echotempel') continue;
              const o = genFor(seed).landmarks!.find(other, l.x, l.z, 1);
              if (o) expect(Math.hypot(o.x - l.x, o.z - l.z), `${kind} ${l.x}/${l.z} und ${other}`).toBeGreaterThan(other === 'werkstatt' ? 18 : 20);
            }
          }
    expect(seen).toBeGreaterThan(60);
  }, 60000);

  it('jede Stellung der Ringe ist lösbar, und keine ist schon gelöst', () => {
    for (const [k, ring] of TOWER_RINGS.entries()) {
      const n = ring.length;
      const reach = new Set<number>([(1 << n) - 1]);
      const list = [...reach];
      const press = (v: number, i: number): number => [i, (i + 1) % n, (i + n - 1) % n].reduce((a, j) => a ^ (1 << j), v);
      for (let i = 0; i < list.length; i++) for (let j = 0; j < n; j++) {
        const v = press(list[i], j);
        if (!reach.has(v)) {
          reach.add(v);
          list.push(v);
        }
      }
      expect(reach.size, `Ring ${k}`).toBe(1 << n);
      for (let seed = 0; seed < 400; seed++) expect(towerStart(seed, k).every(Boolean)).toBe(false);
    }
  });

  it('Melodien sind verschieden lang, gleich bei jedem Aufruf und nie eintönig', () => {
    for (let seed = 1; seed < 200; seed++)
      for (let r = 0; r < 3; r++) {
        const song = echoSong(seed, r);
        expect(song).toHaveLength(3 + r);
        expect(echoSong(seed, r)).toEqual(song);
        for (let i = 2; i < song.length; i++) expect(song[i] === song[i - 1] && song[i] === song[i - 2]).toBe(false);
      }
  });

  it('das Fundstück liegt immer in der Truhe', () => {
    for (const [theme, item] of [['eisturm', FROST_STAFF], ['echotempel', SINGING_BOWL]] as const)
      for (let i = 0; i < 40; i++) {
        const c = new Container(27);
        fillLoot(c, 5, i, 70, 3, theme);
        expect(c.slots.filter((k) => k?.id === item)).toHaveLength(1);
      }
  });
});

describe('Eisturm', () => {
  it('Lichterkreis für Lichterkreis nach oben bis zur Truhe', () => {
    const { p, site, stand, get, use, run, notices } = ruin('eisturm');
    const lights = (k: number) => TOWER_RINGS[k].map(([u, t]) => ruinAt(site, u, k * TOWER_STOREY + 1, t));
    const isLit = (q: readonly number[]): boolean => [Riddle.LichtAn, Riddle.LampeAn].includes(defs[get(q)].state as 1 | 3);
    const chest = ruinAt(site, 0, 2 * TOWER_STOREY + 1, 0);
    for (let k = 0; k < 3; k++) {
      const ring = lights(k);
      const n = ring.length;
      expect(ring.map(isLit)).toEqual(towerStart(site.seed, k));
      expect(ring.every((q) => defs[get(q)].kind === 'raetsel' && defs[get(q)].hardness < 0)).toBe(true);
      const seal = ruinAt(site, TOWER_LADDER[0], (k + 1) * TOWER_STOREY, TOWER_LADDER[1]);
      if (k < 2) expect(get(seal)).toBe(RIDDLE[Riddle.Siegel]);
      // Kürzeste Lösung durch Ausprobieren
      let best = -1;
      const start = ring.map(isLit);
      for (let mask = 1; mask < 1 << n; mask++) {
        const v = [...start];
        for (let i = 0; i < n; i++) if (mask & (1 << i)) for (const j of [i, (i + 1) % n, (i + n - 1) % n]) v[j] = !v[j];
        const bits = (m: number): number => m.toString(2).replaceAll('0', '').length;
        if (v.every(Boolean) && (best < 0 || bits(mask) < bits(best))) best = mask;
      }
      expect(best.toString(2).replaceAll('0', '').length).toBeLessThanOrEqual(k + 1);
      stand(ruinAt(site, 0, k * TOWER_STOREY + 1, 0));
      expect(get(chest)).toBe(AIR);
      for (let i = 0; i < n; i++) if (best & (1 << i)) use(ring[i]);
      run(1);
      // Gelöst: Die Lichter bleiben an und lassen sich mitnehmen, der Weg ist frei
      for (const q of ring) expect(get(q)).toBe(RIDDLE[Riddle.LampeAn]);
      if (k < 2) expect(LADDER).toContain(get(seal));
    }
    expect(get(chest)).toBe(LOOT_CHEST);
    expect(p.goals.has('eisturm')).toBe(true);
    expect(notices().some((n) => n.includes('Nachbarn'))).toBe(true);
    expect(blockDrops(RIDDLE[Riddle.LampeAn], null, () => 0.5)).toEqual([{ id: FROST_LAMP, count: 1 }]);
  });
});

describe('Echotempel', () => {
  it('singt vor, verzeiht Fehler und öffnet nach drei Melodien die Wand', () => {
    const { p, site, stand, get, use, run, notices, events } = ruin('echotempel');
    const listener = ruinAt(site, ...TEMPLE_LISTENER);
    const stones = TEMPLE_STONES.map(([u, t]) => ruinAt(site, u, 2, t));
    const chest = ruinAt(site, ...TEMPLE_CHEST);
    stand(ruinAt(site, 1, 1, 1));
    expect(get(listener)).toBe(RIDDLE[Riddle.Lauschstein]);
    expect(defs[get(chest)].hardness).toBeGreaterThan(0);
    const played = (): number[] => events.flatMap((e) => (e.t === 'sound' && e.name === 'note' ? [e.pitch!] : []));
    const order = [3, 7, 10, 15, 19];
    use(listener);
    for (let r = 0; r < 3; r++) {
      const song = echoSong(site.seed, r);
      events.length = 0;
      run(10 + song.length * 13 + 40);
      // Vorgesungen wird genau diese Melodie, und danach ist es wieder still und dunkel
      expect(played().map((n) => order.indexOf(n))).toEqual(song);
      for (const [i, q] of stones.entries()) expect(get(q)).toBe(RIDDLE[Riddle.Echo + i]);
      if (r === 1) {
        // Ein falscher Ton: noch einmal zuhören, die Runde bleibt
        use(stones[(song[0] + 1) % 5]);
        expect(notices().at(-1)).toContain('anderer Ton');
        run(36 + 10 + song.length * 13 + 12);
      }
      for (const n of song) {
        use(stones[n]);
        expect(get(stones[n])).toBe(RIDDLE[Riddle.EchoKlingt + n]);
        run(4);
      }
      if (r < 2) {
        expect(get(chest)).not.toBe(LOOT_CHEST);
        run(28);
      }
    }
    run(20);
    expect(get(chest)).toBe(LOOT_CHEST);
    expect(get(listener)).toBe(RIDDLE[Riddle.LauschGeloest]);
    for (const [i, q] of stones.entries()) expect(blockDrops(get(q), null, () => 0.5)).toEqual([{ id: ECHO_STONES[i], count: 1 }]);
    expect(p.goals.has('echotempel')).toBe(true);
    // Der Weg zur Truhe ist frei
    for (const t of [5, 6, 7]) for (const u of [-1, 0, 1]) for (const h of [1, 2]) expect(defs[get(ruinAt(site, u, h, t))].solid && get(ruinAt(site, u, h, t)) !== LOOT_CHEST).toBe(false);
  });

  it('mitgenommene Steine klingen überall, auch ohne Tempel', () => {
    const { world, light } = makeWorld(1, (_x, y) => (y <= 60 ? STONE : AIR));
    const s = new Sim({ world, light, time: 6000, dayLengthTicks: 24000, seed: 5 });
    const p = s.addPlayer(1, 'survival');
    [p.x, p.y, p.z] = [2.5, 61, 2.5];
    const events: ServerEvent[] = [];
    s.onEvent((e) => events.push(e));
    s.setBlock(4, 61, 2, RIDDLE[Riddle.Klang + 2]);
    s.handle({ t: 'useBlock', x: 4, y: 61, z: 2 }, 1);
    expect(events.some((e) => e.t === 'sound' && e.name === 'note' && e.pitch === 10)).toBe(true);
    expect(world.getBlock(4, 61, 2)).toBe(RIDDLE[Riddle.KlangKlingt + 2]);
    for (let i = 0; i < 12; i++) s.tick();
    expect(world.getBlock(4, 61, 2)).toBe(RIDDLE[Riddle.Klang + 2]);
    s.setBlock(4, 61, 2, RIDDLE[Riddle.LampeAn]);
    s.handle({ t: 'useBlock', x: 4, y: 61, z: 2 }, 1);
    expect(world.getBlock(4, 61, 2)).toBe(RIDDLE[Riddle.LampeAus]);
  });
});

describe('Froststab, Klangschale und Eis', () => {
  function open() {
    const { world, light } = makeWorld(2, (x, y, z) => (y < 60 ? STONE : y === 60 ? (z < -3 ? WATER : STONE) : AIR));
    const s = new Sim({ world, light, time: 6000, dayLengthTicks: 24000, seed: 5 });
    s.mobs.spawning = false;
    const p = s.addPlayer(1, 'survival');
    [p.x, p.y, p.z, p.yaw] = [0.5, 61, -2.5, 0];
    const events: ServerEvent[] = [];
    s.onEvent((e) => events.push(e));
    const use = (item: number): void => {
      p.inventory.main.slots[0] = { id: item, count: 1 };
      s.handle({ t: 'throwItem' }, 1);
    };
    return { s, p, world, events, use };
  }

  it('Gegner erstarren, der erste Treffer sitzt tiefer, Tiere bleiben verschont', () => {
    const { s, p, use, events } = open();
    const foe = s.mobs.add(MobType.Moderling, 3.5, 61, -1.5);
    const cow = s.mobs.add(MobType.Hornrind, -3.5, 61, -1.5);
    use(FROST_STAFF);
    expect(foe.frozen).toBe(FREEZE_TICKS);
    expect(cow.frozen).toBe(0);
    const [x, z] = [foe.x, foe.z];
    for (let i = 0; i < 60; i++) s.tick();
    expect(Math.hypot(foe.x - x, foe.z - z)).toBeLessThan(0.05);
    // Auch die Sonne zündet ihn nicht an, solange das Eis hält
    expect([foe.fire, foe.health]).toEqual([0, foe.def.health]);
    expect(p.health).toBe(20);
    const before = foe.health;
    s.mobs.hurt(foe, 4, p);
    expect(before - foe.health).toBe(6);
    expect(foe.frozen).toBe(0);
    // Pause bis zum nächsten Einsatz
    use(FROST_STAFF);
    expect(foe.frozen).toBe(0);
    expect(events.filter((e) => e.t === 'cooldown')).toHaveLength(1);
    for (let i = 60; i < FROST_WAIT; i++) {
      p.health = 20;
      s.tick();
    }
    const next = s.mobs.add(MobType.Moderling, p.x + 3, p.y, p.z);
    use(FROST_STAFF);
    expect(next.frozen).toBe(FREEZE_TICKS);
  });

  it('friert einen Steg übers Wasser', () => {
    const { p, world, use } = open();
    use(FROST_STAFF);
    for (let z = -4; z >= -14; z--) expect([-1, 0, 1].map((x) => world.getBlock(x, 60, z))).toEqual([ICE[0], ICE[0], ICE[0]]);
    expect(world.getBlock(3, 60, -8)).toBe(WATER);
    expect(world.getBlock(0, 59, -8)).toBe(STONE);
    expect(p.inventory.count(FROST_STAFF)).toBe(1);
  });

  it('die Klangschale findet Erze und Truhen, nächste zuerst, und braucht dann Ruhe', () => {
    const { s, use, events } = open();
    s.setBlock(3, 55, 0, COAL_ORE);
    s.setBlock(1, 58, 0, LOOT_CHEST);
    s.setBlock(1, 58, 3, CHESTS[0]);
    s.setBlock(0, 40, 0, COAL_ORE);
    use(SINGING_BOWL);
    const echo = events.find((e) => e.t === 'echo');
    expect(echo).toMatchObject({ list: [[1, 58, 0, LOOT_CHEST], [3, 55, 0, COAL_ORE]] });
    use(SINGING_BOWL);
    expect(events.filter((e) => e.t === 'echo')).toHaveLength(1);
    expect(events.find((e) => e.t === 'cooldown')).toMatchObject({ item: SINGING_BOWL, ticks: ECHO_WAIT });
    expect(getItem(SINGING_BOWL)!.maxStack).toBe(1);
  });

  it('unter Eis wird keine Wasseroberfläche gezeichnet', () => {
    const quads = (top: number): number => {
      const blocks = new Uint16Array(18 * 18 * 18);
      for (let y = 0; y < 18; y++) for (let k = 0; k < 18 * 18; k++) blocks[y * 18 * 18 + k] = y < 5 ? STONE : y < 9 ? WATER : y === 9 ? top : AIR;
      return meshSection(blocks, new Uint8Array(18 * 18 * 18).fill(0xf0)).translucent!.vertexCount / 4;
    };
    // Eis oben und unten, sonst nichts; offenes Wasser hat nur seine Oberfläche
    expect([quads(ICE[0]), quads(WATER)]).toEqual([2, 1]);
  });

  it('auf Eis rutscht man weiter und bremst schlechter', () => {
    const slide = (floor: number): number => {
      const { world } = makeWorld(2, (_x, y) => (y <= 60 ? floor : AIR));
      const b = new PlayerBody();
      b.setPosition(0.5, 61, 20.5);
      const input = { forward: 1, strafe: 0, jump: false, sneak: false, sprint: false, yaw: 0, fly: false };
      for (let i = 0; i < 40; i++) b.tick(world, input as never);
      const z = b.z;
      expect(onIce(world, b.x, b.y, b.z)).toBe(floor === ICE[0]);
      for (let i = 0; i < 40; i++) b.tick(world, { ...input, forward: 0 } as never);
      return Math.abs(b.z - z);
    };
    expect(slide(STONE)).toBeLessThan(0.4);
    expect(slide(ICE[0])).toBeGreaterThan(1.2);
  });
});
