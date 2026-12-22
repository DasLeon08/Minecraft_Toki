import { describe, expect, it } from 'vitest';
import { defs, GLIMM_BLOCK, GLIMM_LAMP, LEVER, OAK_PLANKS, POWER_RAIL, RAIL, SENSOR_RAIL, STONE } from '../src/registry/blocks';
import { CART } from '../src/registry/items';
import { MobType } from '../src/mobs/registry';
import { Sim } from '../src/sim/Sim';
import { rotateBlock } from '../src/sim/blueprint';
import { railShape } from '../src/world/rails';
import { makeWorld } from './helpers';

function setup(mode: 'survival' | 'creative' = 'creative') {
  const { world, light } = makeWorld(3, (_x, y) => (y <= 60 ? STONE : 0));
  const s = new Sim({ world, light, time: 1000, dayLengthTicks: 24000, mode, spawnMobs: false });
  const p = s.addPlayer(1, mode);
  [p.x, p.y, p.z] = [0.5, 61, 30.5];
  return { s, p };
}
type S = ReturnType<typeof setup>['s'];
const run = (s: S, n: number) => {
  for (let i = 0; i < n; i++) s.tick();
};
const shape = (s: S, x: number, y: number, z: number) => railShape(s.world.getBlock(x, y, z));
/** Setzt eine Schiene wie ein Spieler (Blick nach `yaw`). */
function lay(s: S, p: ReturnType<typeof setup>['p'], x: number, y: number, z: number, id = RAIL[0], yaw = 0) {
  [p.x, p.y, p.z] = [x + 0.5, y, z + 2.5];
  s.handle({ t: 'placeBlock', seq: 1, x, y, z, id, yaw, hit: { x, y: y - 1, z, nx: 0, ny: 1, nz: 0, hx: 0.5, hy: 1, hz: 0.5 } });
  expect(defs[s.world.getBlock(x, y, z)].base).toBe(id);
  [p.x, p.z] = [0.5, 40.5];
}
const cart = (s: S, x: number, y: number, z: number) => s.mobs.add(MobType.Lore, x + 0.5, y + 0.1, z + 0.5, { yaw: 0 });

describe('Schienen', () => {
  it('verbinden sich zu Geraden, Kurven und Steigungen', () => {
    const { s, p } = setup();
    lay(s, p, 0, 61, 0);
    expect(shape(s, 0, 61, 0)).toBe(0);
    lay(s, p, 1, 61, 0); // östlich daneben: beide drehen sich nach Ost–West
    expect([shape(s, 0, 61, 0), shape(s, 1, 61, 0)]).toEqual([1, 1]);
    lay(s, p, 1, 61, 1); // südlich vom Ende: Kurve Süd–West
    expect(shape(s, 1, 61, 0)).toBe(7);
    expect(shape(s, 1, 61, 1)).toBe(0);
    s.setBlock(1, 61, 2, STONE);
    lay(s, p, 1, 62, 2);
    expect(shape(s, 1, 61, 1)).toBe(4); // bergauf nach Süden
    // Ein paralleles zweites Gleis stört das erste nicht
    const before = [shape(s, 0, 61, 0), shape(s, 1, 61, 0), shape(s, 1, 61, 1)];
    lay(s, p, 2, 61, 0);
    lay(s, p, 2, 61, 1);
    expect([shape(s, 0, 61, 0), shape(s, 1, 61, 0), shape(s, 1, 61, 1)]).toEqual(before);
  });

  it('fallen ohne Boden ab und drehen sich im Bauplan mit', () => {
    const { s, p } = setup('survival');
    s.setBlock(3, 61, 3, OAK_PLANKS);
    s.setBlock(3, 62, 3, RAIL[0]);
    s.setBlock(3, 61, 3, 0);
    expect(s.world.getBlock(3, 62, 3)).toBe(0);
    expect([...s.items.values()].some((e) => e.item.id === RAIL[0])).toBe(true);
    for (const id of [...RAIL, ...POWER_RAIL]) {
      expect(rotateBlock(id, 4)).toBe(id);
      expect(rotateBlock(rotateBlock(id, 1), 3)).toBe(id);
    }
    expect(rotateBlock(RAIL[6], 1)).toBe(RAIL[7]);
    expect(rotateBlock(RAIL[2], 1)).toBe(RAIL[3]);
    void p;
  });

  it('Triebschienen tragen das Signal acht Felder weit, Unterbrechungen trennen', () => {
    const { s } = setup();
    for (let x = 0; x < 12; x++) s.setBlock(x, 61, 0, POWER_RAIL[1]);
    s.setBlock(0, 61, 1, LEVER[4]);
    s.handle({ t: 'useBlock', x: 0, y: 61, z: 1 });
    s.glimm.use(s.getPlayer(1)!, 0, 61, 1, defs[LEVER[4]]);
    run(s, 4);
    const on = () => Array.from({ length: 12 }, (_, x) => (defs[s.world.getBlock(x, 61, 0)].state >= 6 ? 1 : 0)).join('');
    expect(on()).toBe('111111111000');
    s.setBlock(4, 61, 0, 0);
    run(s, 2);
    expect(on()).toBe('111100000000'.replace(/^(.{4})./, '$10'));
  });
});

describe('Lore', () => {
  it('rollt angeschoben über Geraden, Kurven und Spaltengrenzen und bleibt auf dem Gleis', () => {
    const { s } = setup();
    // Rundkurs 24 × 10 mit Triebschienen, quer über mehrere Spalten
    const [x0, x1, z0, z1] = [-12, 12, -5, 5];
    for (let x = x0 + 1; x < x1; x++) for (const z of [z0, z1]) s.setBlock(x, 61, z, x % 6 === 0 ? POWER_RAIL[7] : RAIL[1]);
    for (let z = z0 + 1; z < z1; z++) for (const x of [x0, x1]) s.setBlock(x, 61, z, RAIL[0]);
    s.setBlock(x0, 61, z0, RAIL[6]);
    s.setBlock(x1, 61, z0, RAIL[7]);
    s.setBlock(x1, 61, z1, RAIL[8]);
    s.setBlock(x0, 61, z1, RAIL[9]);
    for (let x = x0 + 1; x < x1; x++) for (const z of [z0, z1]) if (x % 6 === 0) s.setBlock(x, 60, z, GLIMM_BLOCK);
    const m = cart(s, 1, 61, z0);
    s.tick();
    m.vx = 0.3;
    let far = 0;
    const seen = new Set<string>();
    for (let i = 0; i < 900; i++) {
      const [ox, oz] = [m.x, m.z];
      s.tick();
      far += Math.hypot(m.x - ox, m.z - oz);
      expect(Math.hypot(m.x - ox, m.z - oz)).toBeLessThan(0.45);
      expect(m.y).toBeCloseTo(61.0625, 3);
      expect(railShape(s.world.getBlock(Math.floor(m.x), 61, Math.floor(m.z)))).toBeGreaterThanOrEqual(0);
      seen.add(`${Math.floor(m.x)},${Math.floor(m.z)}`);
    }
    expect(far).toBeGreaterThan(150);
    expect(seen.size).toBeGreaterThan(60); // ganz herum
  });

  it('hält auf stromlosen Triebschienen, fährt mit Strom vom Prellbock weg und rollt bergab', () => {
    const { s } = setup();
    for (let x = 0; x < 10; x++) s.setBlock(x, 61, 0, x < 2 ? POWER_RAIL[1] : RAIL[1]);
    s.setBlock(-1, 61, 0, STONE);
    const m = cart(s, 0, 61, 0);
    run(s, 40);
    expect(m.x).toBeCloseTo(0.5, 1);
    s.setBlock(0, 61, 1, LEVER[10]);
    run(s, 60);
    expect(m.x).toBeGreaterThan(4);
    // Hang: oben losgelassen rollt sie von selbst
    for (let i = 0; i < 4; i++) {
      for (let y = 61; y < 61 + i; y++) s.setBlock(20 + i, y, 8, STONE);
      s.setBlock(20 + i, 61 + i, 8, RAIL[3]);
    }
    for (let x = -30; x < 20; x++) s.setBlock(x, 61, 8, RAIL[1]);
    const h = cart(s, 22, 63, 8);
    run(s, 80);
    expect(h.x).toBeLessThan(19);
    expect(h.y).toBeCloseTo(61.0625, 3);
  });

  it('entgleist am offenen Ende, stoppt vor Wänden und fällt nicht durch den Boden', () => {
    const { s } = setup();
    for (let x = 0; x < 4; x++) s.setBlock(x, 61, 0, RAIL[1]);
    const m = cart(s, 0, 61, 0);
    s.tick();
    m.vx = 0.8;
    run(s, 60);
    expect(m.x).toBeGreaterThan(4);
    expect(m.y).toBeGreaterThanOrEqual(60.99);
    expect(m.y).toBeLessThan(61.2);
    for (let x = 0; x < 4; x++) s.setBlock(x, 61, 6, RAIL[1]);
    s.setBlock(4, 61, 6, STONE);
    const w = cart(s, 0, 61, 6);
    s.tick();
    w.vx = 0.8;
    run(s, 60);
    expect(w.x).toBeLessThanOrEqual(4);
  });

  it('einsteigen, anschieben, aussteigen neben dem Gleis; abgebaut bleibt die Lore übrig', () => {
    const { s, p } = setup('survival');
    for (let x = 0; x < 90; x++) if (x < 60) s.setBlock(x - 30, 61, 0, RAIL[1]);
    p.inventory.main.slots[0] = { id: CART, count: 1 };
    [p.x, p.y, p.z] = [-28.5, 61, 1.7];
    s.handle({ t: 'useItem', hit: { x: -29, y: 61, z: 0, nx: 0, ny: 1, nz: 0, hx: 0.5, hy: 0.1, hz: 0.5 } });
    const m = [...s.mobs.list.values()].find((k) => k.def.type === MobType.Lore)!;
    expect(m).toBeTruthy();
    expect(p.inventory.count(CART)).toBe(0);
    s.handle({ t: 'useMob', mob: m.id });
    expect(p.vehicle).toBe(m.id);
    for (let i = 0; i < 600; i++) {
      s.handle({ t: 'playerState', x: p.x, y: p.y, z: p.z, yaw: -Math.PI / 2, pitch: 0, inWater: false, eyesInWater: false, sprinting: false, jumped: false, landedFrom: 0, drive: 1 });
      s.tick();
    }
    expect(m.x).toBeGreaterThan(28);
    expect(p.goals.has('lore')).toBe(false); // knapp zu kurz
    s.handle({ t: 'dismount' });
    expect(p.vehicle).toBe(0);
    expect(Math.abs(p.z - 0.5)).toBeGreaterThan(0.5);
    p.lastAttack = -100;
    for (let i = 0; i < 12 && s.mobs.list.has(m.id); i++) {
      run(s, 12);
      s.handle({ t: 'attack', mob: m.id });
    }
    expect(s.mobs.list.has(m.id)).toBe(false);
    run(s, 30);
    expect([...s.items.values()].some((e) => e.item.id === CART) || p.inventory.count(CART) === 1).toBe(true);
  });

  it('Meldeschiene schaltet eine Lampe, Weiche lenkt mit Signal ab', () => {
    const { s } = setup();
    for (let x = 0; x < 8; x++) s.setBlock(x, 61, 0, x === 4 ? SENSOR_RAIL[1] : RAIL[1]);
    s.setBlock(4, 61, 1, GLIMM_LAMP[0]);
    const m = cart(s, 0, 61, 0);
    s.tick();
    m.vx = 0.5;
    let lit = false;
    for (let i = 0; i < 80; i++) {
      s.tick();
      if (s.world.getBlock(4, 61, 1) === GLIMM_LAMP[1]) lit = true;
    }
    expect(lit).toBe(true);
    run(s, 40);
    expect(s.world.getBlock(4, 61, 1)).toBe(GLIMM_LAMP[0]);
    // Weiche: Hauptgleis Ost–West, Abzweig nach Süden
    for (let x = 0; x < 8; x++) s.setBlock(x, 61, 8, RAIL[1]);
    for (let z = 9; z < 14; z++) s.setBlock(4, 61, z, RAIL[0]);
    expect(shape(s, 4, 61, 8)).toBe(1);
    s.setBlock(4, 61, 7, LEVER[10]);
    run(s, 3);
    expect(shape(s, 4, 61, 8)).toBe(7); // Süd–West
    const w = cart(s, 1, 61, 8);
    s.tick();
    w.vx = 0.6;
    run(s, 80);
    expect(w.z).toBeGreaterThan(9);
    s.setBlock(4, 61, 7, 0);
    run(s, 3);
    expect(shape(s, 4, 61, 8)).toBe(1);
  });

  it('wird gespeichert und steht danach wieder auf dem Gleis', () => {
    const { s } = setup();
    for (let x = 0; x < 8; x++) s.setBlock(x, 61, 0, RAIL[1]);
    cart(s, 3, 61, 0);
    run(s, 5);
    const saved = JSON.parse(JSON.stringify(s.mobs.serialize()));
    s.mobs.list.clear();
    s.mobs.load(saved);
    run(s, 5);
    const m = [...s.mobs.list.values()][0];
    expect(m.def.type).toBe(MobType.Lore);
    expect([m.x, m.y, m.z].map((v) => Math.round(v * 100) / 100)).toEqual([3.5, 61.06, 0.5]);
  });
});
