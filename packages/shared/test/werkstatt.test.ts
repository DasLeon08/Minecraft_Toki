import { describe, expect, it } from 'vitest';
import { defs, IRON_DOOR, LADDER, LOOT_CHEST, OAK_PLANKS, SENSOR_RAIL, STONE_BUTTON, GLIMM_DUST, RAIL } from '../src/registry/blocks';
import { CART } from '../src/registry/items';
import { TerrainGenerator, createGenerator } from '../src/gen/terrain';
import { workshopAt, workshopCombo, workshopFloor, workshopLocal, type WorkshopSite } from '../src/gen/workshop';
import type { Landmark } from '../src/gen/landmarks';
import { LightEngine, computeColumnLight } from '../src/light/light';
import { ChunkColumn } from '../src/world/ChunkColumn';
import { World } from '../src/world/World';
import { canStay } from '../src/sim/placement';
import { Sim } from '../src/sim/Sim';

/** Werkstätten aller vier Drehungen und aller Hebelstellungen. */
function sites(): { gen: TerrainGenerator; l: Landmark }[] {
  const out: { gen: TerrainGenerator; l: Landmark }[] = [];
  const seen = new Set<string>();
  for (let seed = 1; seed < 40 && seen.size < 10; seed++) {
    const gen = new TerrainGenerator(seed);
    for (let rx = -2; rx <= 2; rx++)
      for (let rz = -2; rz <= 2; rz++) {
        const l = gen.landmarks!.inRegion('werkstatt', rx, rz);
        if (!l) continue;
        const [r, c] = [`r${l.rot}`, `c${workshopCombo(l)}`];
        if (seen.has(r) && seen.has(c)) continue;
        seen.add(r).add(c);
        out.push({ gen, l });
      }
  }
  expect(seen.size).toBe(10);
  return out;
}

function load(gen: TerrainGenerator, l: Landmark) {
  const world = new World();
  const light = new LightEngine(world);
  const pts = [[-8, -2], [8, -2], [-8, 44], [8, 44]].map(([u, t]) => workshopAt(l, u, t));
  const [x0, x1] = [Math.min(...pts.map((p) => p[0])) >> 4, Math.max(...pts.map((p) => p[0])) >> 4];
  const [z0, z1] = [Math.min(...pts.map((p) => p[1])) >> 4, Math.max(...pts.map((p) => p[1])) >> 4];
  for (let cz = z0 - 1; cz <= z1 + 1; cz++)
    for (let cx = x0 - 1; cx <= x1 + 1; cx++) {
      const flat = gen.generateColumn(cx, cz);
      world.addColumn(ChunkColumn.fromFlat(cx, cz, flat, computeColumnLight(flat)));
      light.stitchColumn(cx, cz);
    }
  const s = new Sim({ world, light, time: 1000, dayLengthTicks: 24000, mode: 'survival', spawnMobs: false, seed: gen.seed, generator: createGenerator(gen.seed) });
  const p = s.addPlayer(1, 'survival');
  const y = workshopFloor(l);
  const cell = (u: number, t: number, h: number): [number, number, number] => {
    const [x, z] = workshopAt(l, u, t);
    return [x, y + h, z];
  };
  const get = (u: number, t: number, h: number): number => world.getBlock(...cell(u, t, h));
  const go = (u: number, t: number): void => {
    const [x, , z] = cell(u, t, 1);
    [p.x, p.y, p.z] = [x + 0.5, y + 1, z + 0.5];
  };
  const run = (n: number): void => {
    for (let i = 0; i < n; i++) s.tick();
  };
  const open = (u: number, t: number): boolean => IRON_DOOR.includes(get(u, t, 1)) && (defs[get(u, t, 1)].state & 4) !== 0;
  const use = (u: number, t: number, h: number): void => {
    const [x, by, z] = cell(u, t, h);
    s.handle({ t: 'useBlock', x, y: by, z });
  };
  return { s, p, get, cell, go, run, open, use };
}

describe('Versunkene Werkstatt', () => {
  const all = sites();

  it('jedes Bauteil hat Halt, der Schacht ist durchgehend, alle Leitungen stimmen schon beim Laden', () => {
    for (const { gen, l } of all) {
      const g = load(gen, l);
      const w = g.s.world;
      const at = (x: number, y: number, z: number): number => (y < 0 || y > 255 ? 0 : w.getBlockOrUnloaded(x, y, z));
      let chests = 0;
      const wires: number[] = [];
      for (let u = -7; u <= 7; u++)
        for (let t = -1; t <= 43; t++)
          for (let h = 0; h <= 6; h++) {
            const id = g.get(u, t, h);
            if (id && !canStay(at, ...g.cell(u, t, h), id)) throw new Error(`${defs[id].key} ohne Halt bei ${u},${t},${h} (Drehung ${l.rot})`);
            if (id === LOOT_CHEST) chests++;
            if (GLIMM_DUST.includes(id)) wires.push(id);
          }
      expect(chests).toBe(4);
      const [sx, sz] = workshopAt(l, 0, 0);
      for (let y = workshopFloor(l) + 1; y <= l.y + 1; y++) expect(LADDER).toContain(w.getBlock(sx, y, sz));
      g.run(60);
      const after: number[] = [];
      for (let u = -7; u <= 7; u++) for (let t = -1; t <= 43; t++) for (let h = 0; h <= 6; h++) if (GLIMM_DUST.includes(g.get(u, t, h))) after.push(g.get(u, t, h));
      expect(after).toEqual(wires); // nichts hat gezuckt
      expect([g.open(0, 8), g.open(5, 19), g.open(0, 35)]).toEqual([false, false, false]);
    }
  }, 60000);

  it('alle drei Rätsel lassen sich ohne Abbauen lösen, falsche Hebel öffnen nichts', () => {
    for (const { gen, l } of all) {
      const g = load(gen, l);
      const tag = `Drehung ${l.rot}, Hebel ${workshopCombo(l).toString(2)}`;
      g.run(40);
      // 1) Item durchs Fenster werfen, wie ein Spieler
      g.go(4, 7);
      const [wx, , wz] = g.cell(4, 9, 2);
      g.p.yaw = Math.atan2(-(wx + 0.5 - g.p.x), -(wz + 0.5 - g.p.z));
      g.p.pitch = 0;
      g.p.inventory.main.slots[0] = { id: OAK_PLANKS, count: 3 };
      g.p.selected = 0;
      g.s.handle({ t: 'drop', all: false });
      g.run(50);
      expect(g.open(0, 8), tag).toBe(true);
      // 2) Hebel: alle acht Stellungen, nur eine öffnet
      g.go(0, 16);
      const want = workshopCombo(l);
      let state = 0;
      for (let code = 1; code < 8; code++) {
        [-2, 0, 2].forEach((u, i) => {
          if (((code ^ state) >> i) & 1) g.use(u, 18, 2);
        });
        state = code;
        g.run(12);
        expect(g.open(5, 19), `${tag}, Stellung ${code.toString(2)}`).toBe(code === want);
      }
      [-2, 0, 2].forEach((u, i) => {
        if (((want ^ state) >> i) & 1) g.use(u, 18, 2);
      });
      g.run(12);
      expect(g.open(5, 19), tag).toBe(true);
      // 3) Schienen und Lore liegen in der Truhe; Lücke schliessen, Lore aufstellen
      g.go(-4, 29);
      g.use(-5, 28, 1);
      const w = g.p.window!.win;
      const stock = w.snapshot().slice(0, 27);
      expect(stock.reduce((n, i) => n + (i?.id === RAIL[0] ? i.count : 0), 0)).toBeGreaterThanOrEqual(2);
      expect(stock.some((i) => i?.id === CART)).toBe(true);
      for (let i = 0; i < 27; i++) g.s.handle({ t: 'windowClick', slot: i, button: 0, shift: true });
      g.s.handle({ t: 'closeWindow' });
      g.go(-1, 29);
      for (const u of [-1, 0]) {
        g.p.selected = g.p.inventory.main.slots.findIndex((i) => i?.id === RAIL[0]);
        const [x, y, z] = g.cell(u, 31, 1);
        g.s.handle({ t: 'placeBlock', seq: 1, x, y, z, id: RAIL[0], yaw: 0, hit: { x, y: y - 1, z, nx: 0, ny: 1, nz: 0, hx: 0.5, hy: 1, hz: 0.5 } });
        expect(RAIL, tag).toContain(g.get(u, 31, 1));
      }
      expect(g.open(0, 35)).toBe(false);
      g.go(-4, 29);
      g.p.selected = g.p.inventory.main.slots.findIndex((i) => i?.id === CART);
      const [cx, cy, cz] = g.cell(-5, 31, 1);
      g.s.handle({ t: 'useItem', hit: { x: cx, y: cy, z: cz, nx: 0, ny: 1, nz: 0, hx: 0.5, hy: 0.1, hz: 0.5 } });
      g.go(0, 33);
      g.run(140);
      expect(SENSOR_RAIL.indexOf(g.get(5, 31, 1)), tag).toBeGreaterThanOrEqual(6);
      expect(g.open(0, 35), tag).toBe(true);
      // Schatzkammer
      g.go(0, 38);
      g.run(25);
      expect(g.p.goals.has('werkstatt')).toBe(true);
      g.use(0, 42, 1);
      expect(g.p.window?.win.snapshot().slice(0, 27).filter(Boolean).length).toBeGreaterThan(5);
    }
  }, 60000);

  it('niemand wird eingesperrt: Von innen öffnet ein Taster jede Tür', () => {
    const { gen, l } = all[0];
    const g = load(gen, l);
    g.run(40);
    for (const [u, t, bu, bt] of [[0, 8, -1, 9], [5, 19, 6, 20], [0, 35, -1, 36]]) {
      expect(STONE_BUTTON).toContain(g.get(bu, bt, 2));
      g.go(bu, bt + 1);
      g.use(bu, bt, 2);
      g.run(5);
      expect(g.open(u, t)).toBe(true);
      g.run(40);
      expect(g.open(u, t)).toBe(false);
    }
  }, 30000);

  it('lokale und Weltkoordinaten passen zusammen; alte Welten haben keine Werkstatt', () => {
    for (let rot = 0; rot < 4; rot++) {
      const s: WorkshopSite = { x: 100, y: 70, z: -40, rot, seed: 5 };
      for (const [u, t] of [[0, 0], [3, 17], [-6, 40]]) {
        const [x, z] = workshopAt(s, u, t);
        expect(workshopLocal(s, x, workshopFloor(s) + 1, z)).toMatchObject({ h: 1 });
        const p = workshopLocal(s, x, workshopFloor(s) + 1, z)!;
        expect([p.u + 0, p.t + 0]).toEqual([u, t]);
      }
    }
    const g4 = new TerrainGenerator(3, 4);
    expect(g4.landmarks!.find('werkstatt', 0, 0, 5)).toBeNull();
  });
});
