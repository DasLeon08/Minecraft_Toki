import { describe, expect, it } from 'vitest';
import {
  AIR,
  BED,
  CHEST,
  COBBLE_WALL,
  DIRT,
  FENCE_GATE,
  FURNACE,
  LADDER,
  OAK_DOOR,
  OAK_FENCE,
  SAND,
  SLABS,
  STAIRS,
  STONE,
  TORCH,
  WALL_TORCH,
} from '../src/registry/blocks';
import { CHESTS } from '../src/registry/blocksExtra';
import { AABB } from '../src/physics/aabb';
import { collides, moveBox } from '../src/physics/move';
import { PlayerBody } from '../src/physics/player';
import { Sim } from '../src/sim/Sim';
import { facingFromYaw, resolvePlacement, type PlaceHit } from '../src/sim/placement';
import { collisionBoxes, renderBoxes, topHeight } from '../src/world/shapes';
import { raycast } from '../src/world/raycast';
import { defs } from '../src/registry/blocks';
import { makeWorld } from './helpers';

const flat = () => makeWorld(1, (_x, y) => (y < 60 ? STONE : AIR));
const hit = (x: number, y: number, z: number, n: [number, number, number], at: [number, number, number] = [0.5, 0.5, 0.5]): PlaceHit => ({ x, y, z, nx: n[0], ny: n[1], nz: n[2], hx: at[0], hy: at[1], hz: at[2] });
const NORTH = 0; // Blick nach −Z
const EAST = -Math.PI / 2;

const INPUT = { forward: 0, strafe: 0, jump: false, sneak: false, sprint: false, yaw: 0 };

describe('Formen', () => {
  it('Stufe, Treppe, Zaun und offene Tür haben die richtigen Kollisionskörper', () => {
    const { world } = flat();
    const get = (x: number, y: number, z: number) => world.getBlock(x, y, z);
    world.setBlockRaw(0, 60, 0, SLABS[0][0]);
    expect(topHeight(SLABS[0][0], get, 0, 60, 0)).toBe(0.5);
    // Treppe: unten voll, oben halb
    const stair = collisionBoxes(STAIRS[0][0], get, 0, 60, 0);
    expect(stair.length).toBe(2);
    // Zaun ist für den Spieler höher als ein Block
    const fence = collisionBoxes(OAK_FENCE, get, 0, 60, 0);
    expect(Math.max(...fence.map((b) => b[4]))).toBe(24);
    // Tür ist dünn, offen gedreht
    const shut = collisionBoxes(OAK_DOOR[0], get, 0, 60, 0)[0];
    const open = collisionBoxes(OAK_DOOR[4], get, 0, 60, 0)[0];
    expect(shut).not.toEqual(open);
  });

  it('Zäune und Mauern verbinden sich mit Nachbarn', () => {
    expect(renderBoxes(defs[OAK_FENCE], 0, 0, 0, 0).length).toBeLessThan(renderBoxes(defs[OAK_FENCE], OAK_FENCE, 0, OAK_FENCE, 0).length);
    expect(renderBoxes(defs[COBBLE_WALL], 0, COBBLE_WALL, 0, 0)).not.toEqual(renderBoxes(defs[COBBLE_WALL], 0, 0, 0, 0));
  });

  it('Strahl trifft eine untere Stufe nur in der unteren Hälfte', () => {
    const { world } = flat();
    world.setBlockRaw(3, 60, 0, SLABS[0][0]);
    expect(raycast(world, 0.5, 60.8, 0.5, 1, 0, 0, 6)).toBeNull();
    const h = raycast(world, 0.5, 60.3, 0.5, 1, 0, 0, 6);
    expect(h && [h.x, h.y, h.z]).toEqual([3, 60, 0]);
  });
});

describe('Bewegung über Formen', () => {
  it('Spieler läuft Treppen und Stufen ohne Sprung hoch', () => {
    const { world } = flat();
    for (let i = 0; i < 4; i++) {
      for (let k = 0; k < i; k++) world.setBlockRaw(0, 60 + k, -3 - i, STONE);
      world.setBlockRaw(0, 60 + i, -3 - i, STAIRS[0][0]); // steigt nach Norden an
    }
    for (let z = -7; z > -12; z--) for (let y = 60; y < 64; y++) world.setBlockRaw(0, y, z, STONE);
    const body = new PlayerBody();
    body.setPosition(0.5, 60, 0.5);
    for (let i = 0; i < 90 && body.y < 64; i++) body.tick(world, { ...INPUT, forward: 1 });
    expect(body.y).toBeGreaterThanOrEqual(63.9);
  });

  it('volle Blöcke halten auf, Zäune lassen sich nicht überspringen', () => {
    const { world } = flat();
    for (let x = -3; x <= 3; x++) world.setBlockRaw(x, 60, -3, OAK_FENCE);
    const body = new PlayerBody();
    body.setPosition(0.5, 60, 0.5);
    for (let i = 0; i < 80; i++) body.tick(world, { ...INPUT, forward: 1, jump: true });
    expect(body.z).toBeGreaterThan(-2.5);
  });

  it('Leitern: hochklettern und langsam hinunterrutschen', () => {
    const { world } = flat();
    for (let y = 60; y < 70; y++) {
      world.setBlockRaw(0, y, -1, STONE);
      world.setBlockRaw(0, y, 0, LADDER[2]);
    }
    const body = new PlayerBody();
    body.setPosition(0.5, 60, 0.4);
    for (let i = 0; i < 40; i++) body.tick(world, { ...INPUT, forward: 1 });
    expect(body.y).toBeGreaterThan(62);
    const y0 = body.y;
    for (let i = 0; i < 10; i++) body.tick(world, INPUT);
    expect(y0 - body.y).toBeLessThan(2);
    expect(body.fallDistance).toBeLessThan(0.5);
  });

  it('niemand bleibt in einer zugehenden Tür stecken', () => {
    const { world } = flat();
    const box = AABB.fromFeet(0.5, 60, 0.5, 0.3, 1.8);
    world.setBlockRaw(0, 60, 0, OAK_DOOR[0]);
    world.setBlockRaw(0, 61, 0, OAK_DOOR[8]);
    const r = moveBox(world, box, 0, 0, 1, 0, true);
    expect(Number.isFinite(r.dz)).toBe(true);
    expect(collides(world, AABB.fromFeet(5.5, 60, 5.5, 0.3, 1.8))).toBe(false);
  });
});

describe('Platzieren mit Ausrichtung', () => {
  const setup = () => {
    const { world } = flat();
    return { world, get: (x: number, y: number, z: number) => world.getBlock(x, y, z) };
  };

  it('Blickrichtung: Norden, Osten, Süden, Westen', () => {
    expect([0, EAST, Math.PI, Math.PI / 2].map(facingFromYaw)).toEqual([0, 1, 2, 3]);
  });

  it('Stufen: unten, oben und zusammen ein ganzer Block', () => {
    const { world, get } = setup();
    expect(resolvePlacement(get, SLABS[0][0], hit(0, 59, 0, [0, 1, 0], [0.5, 1, 0.5]), 0)).toEqual([{ x: 0, y: 60, z: 0, id: SLABS[0][0] }]);
    world.setBlockRaw(1, 60, 0, STONE);
    expect(resolvePlacement(get, SLABS[0][0], hit(1, 60, 0, [-1, 0, 0], [0, 0.8, 0.5]), 0)).toEqual([{ x: 0, y: 60, z: 0, id: SLABS[0][1] }]);
    world.setBlockRaw(0, 60, 0, SLABS[0][0]);
    const full = resolvePlacement(get, SLABS[0][0], hit(0, 60, 0, [0, 1, 0], [0.5, 0.5, 0.5]), 0);
    expect(Array.isArray(full) && full[0].id < 256 && defs[full[0].id].opaque).toBe(true);
  });

  it('Treppen zeigen in Blickrichtung, an der Oberkante kopfüber', () => {
    const { world, get } = setup();
    const a = resolvePlacement(get, STAIRS[0][0], hit(0, 59, 0, [0, 1, 0], [0.5, 1, 0.5]), NORTH);
    const b = resolvePlacement(get, STAIRS[0][0], hit(0, 59, 0, [0, 1, 0], [0.5, 1, 0.5]), EAST);
    expect(a).not.toEqual(b);
    world.setBlockRaw(0, 62, 0, STONE);
    const c = resolvePlacement(get, STAIRS[0][0], hit(0, 62, 0, [0, -1, 0], [0.5, 0, 0.5]), NORTH);
    expect(Array.isArray(c) && defs[c[0].id].state >= 4).toBe(true);
  });

  it('Türen belegen zwei Felder und brauchen festen Boden', () => {
    const { world, get } = setup();
    const ok = resolvePlacement(get, OAK_DOOR[0], hit(0, 59, 0, [0, 1, 0], [0.5, 1, 0.5]), NORTH);
    expect(Array.isArray(ok) && ok.length).toBe(2);
    world.setBlockRaw(0, 61, 0, STONE);
    expect(typeof resolvePlacement(get, OAK_DOOR[0], hit(0, 59, 0, [0, 1, 0], [0.5, 1, 0.5]), NORTH)).toBe('string');
  });

  it('Betten liegen in Blickrichtung über zwei Felder', () => {
    const { get } = setup();
    const r = resolvePlacement(get, BED[0], hit(0, 59, 0, [0, 1, 0], [0.5, 1, 0.5]), NORTH);
    expect(Array.isArray(r) && r.map((c) => [c.x, c.y, c.z])).toEqual([
      [0, 60, 0],
      [0, 60, -1],
    ]);
  });

  it('Fackeln hängen an Wänden, stehen auf Böden und nicht an der Decke', () => {
    const { world, get } = setup();
    expect(resolvePlacement(get, TORCH, hit(0, 59, 0, [0, 1, 0]), 0)).toEqual([{ x: 0, y: 60, z: 0, id: TORCH }]);
    world.setBlockRaw(0, 62, 0, STONE);
    const wall = resolvePlacement(get, TORCH, hit(0, 62, 0, [1, 0, 0]), 0);
    expect(Array.isArray(wall) && WALL_TORCH.includes(wall[0].id)).toBe(true);
    expect(typeof resolvePlacement(get, TORCH, hit(0, 62, 0, [0, -1, 0]), 0)).toBe('string');
  });

  it('Truhen und Schmelzen schauen zum Spieler', () => {
    const { get } = setup();
    const chest = resolvePlacement(get, CHEST, hit(0, 59, 0, [0, 1, 0]), NORTH);
    const furnace = resolvePlacement(get, FURNACE, hit(0, 59, 0, [0, 1, 0]), EAST);
    expect(Array.isArray(chest) && defs[chest[0].id].state).toBe(2);
    expect(Array.isArray(furnace) && defs[furnace[0].id].state & 3).toBe(3);
  });
});

describe('Bauen in der Simulation', () => {
  function sim() {
    const { world, light } = flat();
    const s = new Sim({ world, light, time: 1000, dayLengthTicks: 24000, mode: 'survival', seed: 1, spawnMobs: false });
    const p = s.addPlayer(1);
    [p.x, p.y, p.z] = [0.5, 60, 3.5];
    return { s, p, world };
  }
  const place = (s: Sim, h: PlaceHit, id: number, yaw = 0) => s.handle({ t: 'placeBlock', seq: 1, x: h.x + h.nx, y: h.y + h.ny, z: h.z + h.nz, id, hit: h, yaw });

  it('Tür setzen, öffnen, abbauen gibt genau eine Tür zurück', () => {
    const { s, p, world } = sim();
    p.inventory.main.slots[0] = { id: OAK_DOOR[0], count: 1 };
    place(s, hit(0, 59, 0, [0, 1, 0], [0.5, 1, 0.5]), OAK_DOOR[0]);
    const lower = world.getBlock(0, 60, 0);
    expect(defs[lower].kind).toBe('door');
    expect(defs[world.getBlock(0, 61, 0)].kind).toBe('door');
    expect(p.inventory.main.slots[0]).toBeNull();
    s.handle({ t: 'useBlock', x: 0, y: 61, z: 0 });
    expect(world.getBlock(0, 60, 0)).not.toBe(lower);
    s.handle({ t: 'useBlock', x: 0, y: 60, z: 0 });
    expect(world.getBlock(0, 60, 0)).toBe(lower);
    s.handle({ t: 'startBreak', x: 0, y: 60, z: 0 });
    for (let i = 0; i < 100; i++) s.tick();
    s.handle({ t: 'breakBlock', seq: 2, x: 0, y: 60, z: 0 });
    s.tick();
    expect(world.getBlock(0, 61, 0)).toBe(AIR);
    const doors = s.serializeItems().filter((e) => e.item.id === OAK_DOOR[0]).length + p.inventory.count(OAK_DOOR[0]);
    expect(doors).toBe(1);
  });

  it('Tor öffnet, Fackel fällt ohne Wand, Sand fällt', () => {
    const { s, world } = sim();
    s.setBlock(1, 60, 0, FENCE_GATE[0]);
    s.handle({ t: 'useBlock', x: 1, y: 60, z: 0 });
    expect(world.getBlock(1, 60, 0)).toBe(FENCE_GATE[2]);
    s.setBlock(3, 62, 0, STONE);
    s.setBlock(4, 62, 0, WALL_TORCH[1]);
    s.setBlock(3, 62, 0, AIR);
    s.tick();
    expect(world.getBlock(4, 62, 0)).toBe(AIR);
    s.setBlock(-3, 66, 0, SAND);
    for (let i = 0; i < 40; i++) s.tick();
    expect(world.getBlock(-3, 66, 0)).toBe(AIR);
    expect(world.getBlock(-3, 60, 0)).toBe(SAND);
  });

  it('niemand baut einen Block in sich hinein', () => {
    const { s, p, world } = sim();
    p.inventory.main.slots[0] = { id: DIRT, count: 5 };
    place(s, hit(0, 59, 3, [0, 1, 0]), DIRT);
    expect(world.getBlock(0, 60, 3)).toBe(AIR);
    place(s, hit(0, 59, 1, [0, 1, 0]), DIRT);
    expect(world.getBlock(0, 60, 1)).toBe(DIRT);
    expect(p.inventory.count(DIRT)).toBe(4);
  });
});

describe('Sichtbares für andere', () => {
  it('Truhendeckel geht auf und erst zu, wenn niemand mehr hineinschaut', () => {
    const { world, light } = flat();
    const s = new Sim({ world, light, time: 6000, dayLengthTicks: 24000 });
    const a = s.addPlayer(1, 'survival');
    const b = s.addPlayer(2, 'survival');
    for (const p of [a, b]) [p.x, p.y, p.z] = [0.5, 60, 2.5];
    s.setBlock(0, 60, 0, CHESTS[2]);
    const lids: boolean[] = [];
    s.onEvent((ev) => {
      if (ev.t === 'lid') lids.push(ev.open);
    });
    s.handle({ t: 'useBlock', x: 0, y: 60, z: 0 }, 1);
    s.handle({ t: 'useBlock', x: 0, y: 60, z: 0 }, 2);
    expect(lids).toEqual([true, true]);
    s.handle({ t: 'closeWindow' }, 1);
    expect(lids).toEqual([true, true]);
    s.handle({ t: 'closeWindow' }, 2);
    expect(lids).toEqual([true, true, false]);
  });

  it('Armschläge zählen hoch, ohne den nächsten Angriff zu schwächen', () => {
    const { world, light } = flat();
    const s = new Sim({ world, light, time: 6000, dayLengthTicks: 24000 });
    const p = s.addPlayer(1, 'survival');
    const before = p.lastAttack;
    s.handle({ t: 'swing' }, 1);
    expect(p.swings).toBe(1);
    expect(p.lastAttack).toBe(before);
  });
});
