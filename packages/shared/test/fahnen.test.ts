import { describe, expect, it } from 'vitest';
import { AIR, defs, OAK_FENCE, STONE } from '../src/registry/blocks';
import { FLAG, LOOM } from '../src/registry/blocksNacht';
import { SHIELD, THREAD, TOOLS } from '../src/registry/items';
import { decodeColumnFull, encodeColumn } from '../src/storage/columnCodec';
import { BLANK_DESIGN, decodeDesign, DESIGN_H, DESIGN_TEMPLATES, DESIGN_W, encodeDesign, isDesign, YARN } from '../src/sim/design';
import { exhibitAt, knockable } from '../src/sim/exhibits';
import { cleanStack, sameItem } from '../src/sim/inventory';
import { resolvePlacement } from '../src/sim/placement';
import type { ServerEvent } from '../src/sim/protocol';
import { Sim } from '../src/sim/Sim';
import { combineAnvil } from '../src/sim/windows';
import { raycast } from '../src/world/raycast';
import { makeWorld } from './helpers';

const RED = encodeDesign(new Uint8Array(DESIGN_W * DESIGN_H).fill(3));

function setup(mode: 'survival' | 'creative' = 'survival') {
  const { world, light } = makeWorld(1, (_x, y) => (y < 60 ? STONE : AIR));
  const s = new Sim({ world, light, time: 6000, dayLengthTicks: 24000, seed: 5 });
  s.mobs.spawning = false;
  const p = s.addPlayer(1, mode);
  [p.x, p.y, p.z, p.onGround] = [8.5, 60, 8.5, true];
  s.setBlock(8, 60, 10, LOOM[0]);
  const events: ServerEvent[] = [];
  s.onEvent((e) => events.push(e));
  const weave = (slot: number, design: string, z = 10): void => s.handle({ t: 'weave', x: 8, y: 60, z, slot, design }, 1);
  const lying = (): { id: number; design?: string }[] => [...s.itemManager.list.values()].map((e) => e.item);
  return { s, p, world, events, weave, lying };
}

describe('Muster', () => {
  it('jedes Muster übersteht Text und zurück, Vorlagen sind gültig und verschieden', () => {
    const px = Uint8Array.from({ length: DESIGN_W * DESIGN_H }, (_, i) => (i * 7 + (i >> 3)) % YARN.length);
    expect([...decodeDesign(encodeDesign(px))]).toEqual([...px]);
    expect(encodeDesign(px)).toHaveLength(96);
    expect(new Set(DESIGN_TEMPLATES.map((t) => t.design)).size).toBe(DESIGN_TEMPLATES.length);
    for (const t of DESIGN_TEMPLATES) {
      expect(isDesign(t.design), t.name).toBe(true);
      expect(new Set(decodeDesign(t.design)).size, t.name).toBeGreaterThan(1);
    }
  });

  it('fremde Daten: kaputte Muster fallen weg, an falschen Gegenständen auch', () => {
    for (const bad of [undefined, null, 5, '', 'A'.repeat(95), 'A'.repeat(97), `${'A'.repeat(95)}!`, 'Ä'.repeat(96)]) expect(isDesign(bad), String(bad)).toBe(false);
    expect(cleanStack({ id: FLAG[0], count: 1, design: 'kaputt' })).toEqual({ id: FLAG[0], count: 1 });
    expect(cleanStack({ id: STONE, count: 1, design: RED })).toEqual({ id: STONE, count: 1 });
    expect(cleanStack({ id: SHIELD, count: 1, design: RED })).toEqual({ id: SHIELD, count: 1, design: RED });
    expect(sameItem({ id: FLAG[0], count: 1, design: RED }, { id: FLAG[0], count: 1 })).toBe(false);
  });
});

describe('Webstuhl', () => {
  it('webt eine Fahne aus dem Stapel, kostet einen Faden, Weiss macht sie wieder schlicht', () => {
    const { p, weave } = setup();
    p.inventory.main.slots[0] = { id: FLAG[0], count: 3 };
    p.inventory.main.slots[1] = { id: THREAD, count: 2 };
    weave(0, RED);
    expect(p.inventory.main.slots[0]).toEqual({ id: FLAG[0], count: 2 });
    const i = p.inventory.main.slots.findIndex((s) => s?.design === RED);
    expect(p.inventory.main.slots[i]).toEqual({ id: FLAG[0], count: 1, design: RED });
    expect(p.inventory.count(THREAD)).toBe(1);
    weave(i, RED);
    expect(p.inventory.count(THREAD)).toBe(1);
    weave(i, BLANK_DESIGN);
    expect(p.inventory.main.slots[i]).toEqual({ id: FLAG[0], count: 1 });
    weave(i, RED);
    expect(p.inventory.main.slots[i]?.design).toBeUndefined();
  });

  it('Schilde behalten Abnutzung und Runen, am Amboss bleibt das Muster', () => {
    const { p, weave } = setup('creative');
    p.inventory.main.slots[0] = { id: SHIELD, count: 1, damage: 40, runes: [[2, 1]] };
    weave(0, RED);
    expect(p.inventory.main.slots[0]).toEqual({ id: SHIELD, count: 1, damage: 40, runes: [[2, 1]], design: RED });
    expect(combineAnvil(p.inventory.main.slots[0], { id: SHIELD, count: 1, damage: 10 })!.result.design).toBe(RED);
  });

  it('lehnt alles Ungültige ab', () => {
    const { s, p, weave, events } = setup();
    p.inventory.main.slots[0] = { id: TOOLS.schwert[2], count: 1 };
    p.inventory.main.slots[1] = { id: FLAG[0], count: 1 };
    weave(1, RED);
    expect(events.filter((e) => e.t === 'notice').at(-1)).toMatchObject({ text: expect.stringContaining('Faden') });
    p.inventory.main.slots[2] = { id: THREAD, count: 9 };
    weave(0, RED);
    weave(1, 'Unsinn');
    weave(1, RED, 11);
    weave(-1, RED);
    weave(99, RED);
    [p.x, p.z] = [90, 90];
    weave(1, RED);
    expect(p.inventory.count(THREAD)).toBe(9);
    expect(p.inventory.main.slots[1]).toEqual({ id: FLAG[0], count: 1 });
    [p.x, p.z] = [8.5, 8.5];
    s.handle({ t: 'useBlock', x: 8, y: 60, z: 10 }, 1);
    expect(events.at(-1)).toEqual({ t: 'loom', x: 8, y: 60, z: 10 });
  });
});

describe('Fahne', () => {
  const place = (s: Sim, x: number, z: number, hit: { nx: number; ny: number; nz: number }): void => s.handle({ t: 'placeBlock', seq: 1, x, y: 60, z, id: FLAG[0], hit: { x: x - hit.nx, y: 60 - hit.ny, z: z - hit.nz, ...hit, hx: 0.5, hy: 0.5, hz: 0.5 } }, 1);

  it('trägt ihr Muster in die Welt, ins Speichern und zurück in die Tasche', () => {
    const { s, p, world, lying, events } = setup();
    p.inventory.main.slots[0] = { id: FLAG[0], count: 2, design: RED };
    place(s, 9, 9, { nx: 0, ny: 1, nz: 0 });
    expect(world.getBlock(9, 60, 9)).toBe(FLAG[0]);
    expect(exhibitAt(world, 9, 60, 9)!.container.slots[0]).toEqual({ id: FLAG[0], count: 1, design: RED });
    expect(events.find((e) => e.t === 'show')).toMatchObject({ items: [{ design: RED }] });
    expect(p.inventory.main.slots[0]!.count).toBe(1);
    expect(p.goals.has('fahne')).toBe(true);
    expect(decodeColumnFull(encodeColumn(world.getColumn(0, 0)!)).blockEntities.find((e) => e.type === 'fahne')!.items[0]).toEqual({ id: FLAG[0], count: 1, design: RED });
    s.setBlock(9, 59, 9, AIR);
    expect(world.getBlock(9, 60, 9)).toBe(AIR);
    expect(lying()).toEqual([{ id: FLAG[0], count: 1, design: RED }]);
  });

  it('steht auf Boden und Zaun, hängt an der Wand, nicht an der Decke', () => {
    const { s, world } = setup();
    const get = (x: number, y: number, z: number): number => world.getBlock(x, y, z);
    const at = (nx: number, ny: number, nz: number) => resolvePlacement(get, FLAG[0], { x: 5, y: 62, z: 5, nx, ny, nz, hx: 0.5, hy: 0.5, hz: 0.5 }, 0, 0);
    s.setBlock(5, 62, 5, STONE);
    expect(at(0, -1, 0)).toBeTypeOf('string');
    for (const [nx, nz] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      const c = at(nx, 0, nz);
      if (typeof c === 'string') throw new Error(c);
      expect(defs[c[0].id].state).toBe(1 + [[0, -1], [1, 0], [0, 1], [-1, 0]].findIndex(([a, b]) => a === nx && b === nz));
    }
    s.setBlock(5, 62, 5, OAK_FENCE);
    const top = at(0, 1, 0);
    expect(typeof top === 'string' ? top : top[0].id).toBe(FLAG[0]);
  });

  it('abgebaut fällt genau eine Fahne, im Kreativmodus keine', () => {
    for (const mode of ['survival', 'creative'] as const) {
      const { s, p, lying } = setup(mode);
      p.inventory.main.slots[0] = { id: FLAG[0], count: 1, design: RED };
      place(s, 9, 9, { nx: 0, ny: 1, nz: 0 });
      p.inventory.main.slots.fill(null);
      s.handle({ t: 'startBreak', x: 9, y: 60, z: 9 }, 1);
      for (let i = 0; i < 40; i++) s.tick();
      s.handle({ t: 'breakBlock', seq: 2, x: 9, y: 60, z: 9 }, 1);
      expect(lying().filter((i) => i.id === FLAG[0]), mode).toHaveLength(mode === 'survival' ? 1 : 0);
    }
  });

  it('ohne Muster gesetzt (Bauplan, Kreativmodus) kommt eine schlichte Fahne zurück', () => {
    const { s, lying } = setup();
    s.setBlock(9, 60, 9, FLAG[0]);
    s.breakNaturally(9, 60, 9, FLAG[0]);
    expect(lying()).toEqual([{ id: FLAG[0], count: 1 }]);
  });
});

describe('Anklicken', () => {
  it('ein Schlag auf die Fahne ist Abbauen, nicht Herausnehmen', () => {
    const { s, p, world } = setup();
    s.setBlock(9, 60, 9, FLAG[0]);
    expect(knockable(exhibitAt(world, 9, 60, 9))).toBe(false);
    expect(s.exhibits.knock(p, 9, 60, 9)).toBe(false);
  });


  it('der Mast lässt sich auch knapp daneben treffen, der Behang auf seiner ganzen Fläche', () => {
    const { s, world } = setup();
    s.setBlock(9, 60, 9, FLAG[0]);
    expect(raycast(world, 6, 60.5, 9.35, 1, 0, 0, 6)).toMatchObject({ x: 9, y: 60, z: 9 });
    // Behang schaut nach Süden, die Wand steht im Norden
    s.setBlock(5, 62, 5, STONE);
    s.setBlock(5, 62, 6, FLAG[3]);
    expect(raycast(world, 5.5, 62.2, 9, 0, 0, -1, 6)).toMatchObject({ x: 5, y: 62, z: 6 });
  });
});
