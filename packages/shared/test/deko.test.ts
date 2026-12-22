import { describe, expect, it } from 'vitest';
import {
  AIR,
  CARPETS,
  DAISY,
  defs,
  EMBER_POPPY,
  FLOWER_POT,
  GLIMM_DUST,
  GRASS,
  HOPPER,
  KETTLE,
  LAVENDER,
  POT_PLANTS,
  SIGN,
  STAINED_GLASS,
  STONE,
  SUNCUP,
  TORCH,
  WATER,
} from '../src/registry/blocks';
import { BOTTLE, COAL, ELIXIRS, getItem, MILK_BUCKET, RUNE_CRYSTAL, SHIELD, TOOLS, WATER_BOTTLE } from '../src/registry/items';
import { blockDrops } from '../src/registry/mining';
import { applyBlockEntities, decodeColumnFull, encodeColumn } from '../src/storage/columnCodec';
import { PlayerBody } from '../src/physics/player';
import { ChunkColumn } from '../src/world/ChunkColumn';
import { computeColumnLight } from '../src/light/light';
import { columnIndex } from '../src/world/coords';
import { cleanSign, SIGN_CHARS } from '../src/sim/blockEntities';
import { brewResult, Effect } from '../src/sim/effects';
import type { PlaceHit } from '../src/sim/placement';
import { PlayerState } from '../src/sim/PlayerState';
import type { ServerEvent } from '../src/sim/protocol';
import { matchRecipe, RECIPES } from '../src/sim/recipes';
import { Sim } from '../src/sim/Sim';
import { makeWorld } from './helpers';

const Y = 61;
function setup(mode: 'survival' | 'creative' = 'survival') {
  const { world, light } = makeWorld(1, (_x, y) => (y < 60 ? STONE : y === 60 ? GRASS : AIR));
  const s = new Sim({ world, light, time: 6000, dayLengthTicks: 24000, mode, seed: 4, spawnMobs: false });
  const p = s.addPlayer(1);
  [p.x, p.y, p.z] = [0.5, Y, 2.5];
  const events: ServerEvent[] = [];
  s.onEvent((e) => events.push(e));
  return { s, p, world, events };
}
const run = (s: Sim, n: number): void => {
  for (let i = 0; i < n; i++) s.tick();
};
const top = (x: number, y: number, z: number): PlaceHit => ({ x, y, z, nx: 0, ny: 1, nz: 0, hx: 0.5, hy: 1, hz: 0.5 });

describe('Kräuterkessel', () => {
  it('Brautabelle: Pflanze bestimmt die Wirkung, Zutat verlängert oder verstärkt', () => {
    expect(brewResult(WATER_BOTTLE, SUNCUP, null)).toBe(ELIXIRS.eile.normal);
    expect(brewResult(WATER_BOTTLE, SUNCUP, GLIMM_DUST[0])).toBe(ELIXIRS.eile.lang);
    expect(brewResult(ELIXIRS.eile.normal!, null, RUNE_CRYSTAL)).toBe(ELIXIRS.eile.stark);
    expect(brewResult(WATER_BOTTLE, LAVENDER, RUNE_CRYSTAL)).toBeNull(); // Nachtsicht gibt es nicht stärker
    expect(brewResult(WATER_BOTTLE, null, GLIMM_DUST[0])).toBeNull();
    expect(brewResult(ELIXIRS.eile.lang!, null, RUNE_CRYSTAL)).toBeNull();
    expect(brewResult(BOTTLE, SUNCUP, null)).toBeNull();
    expect(brewResult(WATER_BOTTLE, STONE, null)).toBeNull();
  });

  it('braut drei Flaschen auf einmal, brodelt dabei und braucht Brennstoff', () => {
    const { s, p } = setup();
    s.setBlock(0, Y, 0, KETTLE[0]);
    const be = s.getBlockEntity(0, Y, 0)!;
    be.container.slots[0] = { id: EMBER_POPPY, count: 2 };
    for (const i of [3, 4, 5]) be.container.slots[i] = { id: WATER_BOTTLE, count: 1 };
    run(s, 300);
    expect(be.container.slots[3]?.id).toBe(WATER_BOTTLE); // ohne Feuer passiert nichts
    be.container.slots[2] = { id: COAL, count: 1 };
    run(s, 5);
    expect(s.world.getBlock(0, Y, 0)).toBe(KETTLE[1]);
    run(s, 262);
    expect([3, 4, 5].map((i) => be.container.slots[i]?.id)).toEqual(Array(3).fill(ELIXIRS.heilung.normal));
    expect(be.container.slots[0]).toEqual({ id: EMBER_POPPY, count: 1 });
    expect(p.goals.has('elixier')).toBe(true);
    run(s, 3);
    expect(s.world.getBlock(0, Y, 0)).toBe(KETTLE[0]);
  });

  it('Fenster nimmt nur Passendes an, Flaschen einzeln', () => {
    const { s, p } = setup();
    s.setBlock(0, Y, 0, KETTLE[0]);
    const inv = p.inventory.main.slots;
    inv[0] = { id: WATER_BOTTLE, count: 5 };
    inv[1] = { id: SUNCUP, count: 4 };
    inv[2] = { id: STONE, count: 4 };
    inv[3] = { id: RUNE_CRYSTAL, count: 2 };
    s.handle({ t: 'useBlock', x: 0, y: Y, z: 0 });
    expect(p.window?.win.kind).toBe('kessel');
    for (const i of [0, 1, 2, 3]) s.handle({ t: 'windowClick', slot: 6 + 27 + i, button: 0, shift: true });
    const c = s.getBlockEntity(0, Y, 0)!.container.slots;
    expect([c[0]?.id, c[1]?.id, c[2], c[3]?.count, c[4]?.count, c[5]?.count]).toEqual([SUNCUP, RUNE_CRYSTAL, null, 1, 1, 1]);
    expect(inv[0]?.count).toBe(2);
    expect(inv[2]?.count).toBe(4);
  });

  it('Trichter füllen und leeren den Kessel', () => {
    const { s } = setup();
    s.setBlock(0, Y + 1, 0, HOPPER[0]);
    s.setBlock(0, Y, 0, KETTLE[0]);
    s.setBlock(1, Y, 0, HOPPER[4]);
    s.setBlock(0, Y - 1, 0, HOPPER[0]);
    s.getBlockEntity(0, Y + 1, 0)!.container.slots[0] = { id: SUNCUP, count: 1 };
    s.getBlockEntity(1, Y, 0)!.container.slots[0] = { id: WATER_BOTTLE, count: 2 };
    s.getBlockEntity(1, Y, 0)!.container.slots[1] = { id: COAL, count: 1 };
    run(s, 420);
    const out = s.getBlockEntity(0, Y - 1, 0)!.container.slots.filter(Boolean);
    expect(out.reduce((a, o) => a + (o!.id === ELIXIRS.eile.normal ? o!.count : 0), 0)).toBeGreaterThan(0);
  });
});

describe('Elixiere', () => {
  it('wirken, laufen ab und lassen die Flasche zurück; Milch hebt sie auf', () => {
    const { s, p } = setup();
    p.inventory.main.slots[0] = { id: ELIXIRS.kraft.stark!, count: 1 };
    s.handle({ t: 'eat' });
    expect(p.effect(Effect.Kraft)).toBe(2);
    expect(p.held()).toEqual({ id: BOTTLE, count: 1 });
    const strong = s.meleeDamage(p).damage;
    p.lastAttack = -100;
    run(s, 60 * 20 + 1);
    expect(p.effect(Effect.Kraft)).toBe(0);
    p.lastAttack = -100;
    expect(s.meleeDamage(p).damage).toBeLessThan(strong - 4);
    p.addEffect(Effect.Eile, 1, 500);
    p.inventory.main.slots[0] = { id: MILK_BUCKET, count: 1 };
    s.handle({ t: 'eat' });
    expect(p.effects.size).toBe(0);
  });

  it('schwächere Wirkung verdrängt keine stärkere', () => {
    const p = new PlayerState(1, 'survival');
    p.addEffect(Effect.Eile, 2, 100);
    p.addEffect(Effect.Eile, 1, 9000);
    expect(p.effects.get(Effect.Eile)).toEqual({ level: 2, ticks: 100 });
  });

  it('Heilung, Feuerschutz, Federleicht und Wasseratmung', () => {
    const { s, p } = setup();
    p.health = 5;
    p.inventory.main.slots[0] = { id: ELIXIRS.heilung.normal!, count: 1 };
    s.handle({ t: 'eat' });
    expect(p.health).toBe(11);
    p.addEffect(Effect.Feuerschutz, 1, 400);
    expect(s.hurtPlayer(p, 4, 'lava')).toBe(false);
    p.addEffect(Effect.Federleicht, 1, 400);
    expect(s.hurtPlayer(p, 9, 'fall')).toBe(false);
    p.addEffect(Effect.Wasseratmung, 1, 400);
    p.eyesInWater = true;
    const air = p.air;
    run(s, 50);
    expect(p.air).toBe(air);
  });

  it('Eile und Sprungkraft ändern die Bewegung, Federleicht bremst den Fall', () => {
    const { world } = setup();
    const go = (extra: object, ticks: number): PlayerBody => {
      const b = new PlayerBody();
      b.setPosition(0.5, Y, 0.5);
      b.canFly = false;
      for (let i = 0; i < ticks; i++) b.tick(world, { forward: 1, strafe: 0, jump: false, sneak: false, sprint: false, yaw: 0, ...extra });
      return b;
    };
    expect(-go({ haste: 2 }, 40).z).toBeGreaterThan(-go({}, 40).z * 1.25);
    const peak = (leap: number): number => {
      const b = new PlayerBody();
      b.setPosition(0.5, Y, 0.5);
      let h = 0;
      for (let i = 0; i < 25; i++) {
        b.tick(world, { forward: 0, strafe: 0, jump: true, sneak: false, sprint: false, yaw: 0, leap });
        h = Math.max(h, b.y - Y);
      }
      return h;
    };
    expect(peak(0)).toBeLessThan(1.4);
    expect(peak(2)).toBeGreaterThan(2);
    const f = new PlayerBody();
    f.setPosition(0.5, Y + 30, 0.5);
    let landed = 0;
    for (let i = 0; i < 400 && !f.onGround; i++) landed = f.tick(world, { forward: 0, strafe: 0, jump: false, sneak: false, sprint: false, yaw: 0, glide: true }).landedFrom;
    expect(f.onGround).toBe(true);
    expect(landed).toBeLessThan(1);
  });
});

describe('Nebenhand und Schild', () => {
  it('tauschen, speichern, laden; alte Spielstände ohne Nebenhand gehen weiter', () => {
    const { s, p } = setup();
    p.inventory.main.slots[0] = { id: SHIELD, count: 1 };
    s.handle({ t: 'swapHands' });
    expect([p.held(), p.inventory.offhand.slots[0]?.id]).toEqual([null, SHIELD]);
    p.addEffect(Effect.Eile, 1, 777);
    const saved = JSON.parse(JSON.stringify(p.persist()));
    const q = new PlayerState(2, 'survival');
    q.restore(saved);
    expect(q.inventory.offhand.slots[0]?.id).toBe(SHIELD);
    expect(q.effects.get(Effect.Eile)?.ticks).toBe(777);
    delete saved.offhand;
    delete saved.effects;
    q.restore(saved);
    expect([q.inventory.offhand.slots[0], q.effects.size]).toEqual([null, 0]);
    q.restore({ ...saved, effects: [[99, 1, 5], 'x', [0, 9, 1e9]] });
    expect([...q.effects]).toEqual([[0, { level: 2, ticks: 12000 }]]);
  });

  it('hält Treffer von vorn auf, nicht von hinten, und nutzt sich ab', () => {
    const { s, p } = setup();
    p.inventory.offhand.slots[0] = { id: SHIELD, count: 1 };
    p.yaw = 0; // Blick nach Norden (−Z)
    s.handle({ t: 'block', on: true });
    const hit = (z: number): boolean => s.hurtPlayer(p, 6, 'mob', { x: p.x, z: p.z + z, strength: 0.4 });
    expect(hit(-2)).toBe(true); // gerade erst gehoben
    p.hurtCooldown = 0;
    p.health = 20;
    run(s, 5);
    expect(hit(-2)).toBe(false);
    expect(p.health).toBe(20);
    expect(p.inventory.offhand.slots[0]?.damage).toBeGreaterThan(0);
    expect(p.goals.has('schild')).toBe(true);
    expect(hit(2)).toBe(true);
    p.hurtCooldown = 0;
    s.handle({ t: 'block', on: false });
    expect(hit(-2)).toBe(true);
  });

  it('setzt Blöcke aus der Nebenhand', () => {
    const { s, p } = setup();
    p.inventory.main.slots[0] = { id: TOOLS.spitzhacke[0], count: 1 };
    p.inventory.offhand.slots[0] = { id: TORCH, count: 2 };
    s.handle({ t: 'placeBlock', seq: 1, x: 0, y: Y, z: 0, id: TORCH, hit: top(0, Y - 1, 0), off: true });
    expect(s.world.getBlock(0, Y, 0)).toBe(TORCH);
    expect(p.inventory.offhand.slots[0]?.count).toBe(1);
    s.handle({ t: 'placeBlock', seq: 2, x: 1, y: Y, z: 0, id: TORCH, hit: top(1, Y - 1, 0) });
    expect(s.world.getBlock(1, Y, 0)).toBe(AIR); // ohne `off` zählt die Haupthand
  });

  it('beim Tod fällt auch die Nebenhand heraus', () => {
    const { s, p } = setup();
    p.inventory.offhand.slots[0] = { id: SHIELD, count: 1 };
    s.hurtPlayer(p, 99, 'generic');
    expect([...s.items.values()].some((e) => e.item.id === SHIELD)).toBe(true);
    expect(p.inventory.offhand.slots[0]).toBeNull();
  });
});

describe('Einrichtung', () => {
  it('Schrifttafel: Eingabe öffnet sich, Text wird gesäubert, gemeldet und gespeichert', () => {
    const { s, p, events } = setup();
    p.inventory.main.slots[0] = { id: SIGN[0], count: 1 };
    s.handle({ t: 'placeBlock', seq: 1, x: 0, y: Y, z: 0, id: SIGN[0], hit: top(0, Y - 1, 0), yaw: 0 });
    expect(s.world.getBlock(0, Y, 0)).toBe(SIGN[2]); // zeigt zum Spieler im Süden
    expect(events.some((e) => e.t === 'editText')).toBe(true);
    s.handle({ t: 'setText', x: 0, y: Y, z: 0, lines: ['Hallo\u0007 Welt\n!', 'x'.repeat(99), 7 as unknown as string] });
    const be = s.getBlockEntity(0, Y, 0);
    expect(be?.type === 'tafel' && be.lines).toEqual(['Hallo Welt!', 'x'.repeat(SIGN_CHARS), '', '']);
    expect(events.find((e) => e.t === 'text')).toMatchObject({ x: 0, y: Y, z: 0 });
    const data = decodeColumnFull(encodeColumn(s.world.getColumn(0, 0)!));
    const col = ChunkColumn.fromFlat(0, 0, data.blocks, computeColumnLight(data.blocks));
    applyBlockEntities(col, data.blockEntities);
    const back = col.blockEntities.get(columnIndex(0, Y, 0));
    expect(back?.type === 'tafel' && back.lines[0]).toBe('Hallo Welt!');
    // Zu weit weg oder kein Schild: keine Wirkung
    p.x = 40;
    s.handle({ t: 'setText', x: 0, y: Y, z: 0, lines: ['fremd'] });
    expect(be?.type === 'tafel' && be.lines[0]).toBe('Hallo Welt!');
    expect(cleanSign('quatsch')).toEqual(['', '', '', '']);
  });

  it('Blumentopf: einpflanzen, herausnehmen, Drops', () => {
    const { s, p } = setup();
    s.setBlock(0, Y, 0, FLOWER_POT[0]);
    p.inventory.main.slots[0] = { id: DAISY, count: 1 };
    s.handle({ t: 'useBlock', x: 0, y: Y, z: 0 });
    const planted = s.world.getBlock(0, Y, 0);
    expect(planted).toBe(FLOWER_POT[POT_PLANTS.indexOf(DAISY) + 1]);
    expect(p.held()).toBeNull();
    expect(blockDrops(planted, null, () => 0.5).map((d) => d.id)).toEqual([FLOWER_POT[0], DAISY]);
    s.handle({ t: 'useBlock', x: 0, y: Y, z: 0 });
    expect(s.world.getBlock(0, Y, 0)).toBe(FLOWER_POT[0]);
    expect(p.held()?.id).toBe(DAISY);
  });

  it('Teppich braucht Boden, buntes Glas zerbricht, Flasche füllt sich am Wasser', () => {
    const { s, p } = setup();
    s.setBlock(0, Y, 0, STONE);
    s.setBlock(0, Y + 1, 0, CARPETS[3]);
    s.setBlock(0, Y, 0, AIR);
    expect(s.world.getBlock(0, Y + 1, 0)).toBe(AIR);
    expect(blockDrops(STAINED_GLASS[2], null, () => 0.5)).toEqual([]);
    s.setBlock(1, Y, 0, WATER);
    p.inventory.main.slots[0] = { id: BOTTLE, count: 2 };
    s.handle({ t: 'useItem', hit: top(1, Y, 0) });
    expect(p.inventory.count(WATER_BOTTLE)).toBe(1);
    expect(p.inventory.count(BOTTLE)).toBe(1);
  });

  it('jedes Rezept ergibt genau sein Ergebnis (keine Überschneidungen)', () => {
    for (const r of RECIPES) {
      const grid = Array.from({ length: 9 }, () => null as { id: number; count: number } | null);
      if (r.type === 'shaped') r.pattern.forEach((row, y) => [...row].forEach((ch, x) => ch !== ' ' && (grid[y * 3 + x] = { id: r.keys[ch][0], count: 1 })));
      else r.ingredients.forEach((o, i) => (grid[i] = { id: o[o.length > 1 ? 1 : 0], count: 1 }));
      const got = matchRecipe(grid, 3, 3);
      expect(getItem(got?.id ?? 0)?.key, `Rezept für ${getItem(r.result.id)?.name}`).toBe(getItem(r.result.id)?.key);
    }
    expect(defs[KETTLE[0]].interactive).toBe(true);
  });
});
