import { describe, expect, it } from 'vitest';
import {
  AIR,
  BLAST_BARREL,
  CHEST,
  COBBLESTONE,
  defs,
  DIR_X,
  DIR_Y,
  DIR_Z,
  DISPENSER,
  EMBER_GLASS,
  FURNACE,
  GLASS,
  GLIMM_BLOCK,
  GLIMM_DUST,
  GLIMM_LAMP,
  GLIMM_ORE,
  GLIMM_TORCH,
  GRASS,
  HOPPER,
  IRON_DOOR,
  LEVER,
  NOTE_BLOCK,
  OAK_DOOR,
  OBSERVER,
  PISTON,
  PISTON_HEAD,
  REPEATER,
  STICKY_PISTON,
  STONE,
  STONE_BUTTON,
  STONE_PLATE,
  SUN_EYE,
  TRAPDOOR,
  WATER,
  WOOD_PLATE,
} from '../src/registry/blocks';
import { ARROW, COAL, getItem, IRON_INGOT, TOOLS, WATER_BUCKET } from '../src/registry/items';
import { blockDrops } from '../src/registry/mining';
import { applyBlockEntities, decodeColumnFull, encodeColumn } from '../src/storage/columnCodec';
import { computeColumnLight } from '../src/light/light';
import { ChunkColumn } from '../src/world/ChunkColumn';
import { resolvePlacement, stateOf, type PlaceHit } from '../src/sim/placement';
import type { ServerEvent } from '../src/sim/protocol';
import { Sim } from '../src/sim/Sim';
import { Rng } from '../src/util/hash';
import { makeWorld } from './helpers';

const Y = 61;
function setup(seed = 3) {
  const { world, light } = makeWorld(1, (_x, y) => (y < 60 ? STONE : y === 60 ? GRASS : AIR));
  const s = new Sim({ world, light, time: 6000, dayLengthTicks: 24000, mode: 'survival', seed, spawnMobs: false });
  const p = s.addPlayer(1);
  [p.x, p.y, p.z] = [0.5, Y, 6.5];
  const events: ServerEvent[] = [];
  s.onEvent((e) => events.push(e));
  return { s, p, world, events };
}
const run = (s: Sim, n: number): void => {
  for (let i = 0; i < n; i++) s.tick();
};
const st = (s: Sim, x: number, y: number, z: number): number => defs[s.world.getBlock(x, y, z)].state;
const kind = (s: Sim, x: number, y: number, z: number): string => defs[s.world.getBlock(x, y, z)].kind;
const use = (s: Sim, x: number, y: number, z: number): void => {
  const p = s.players.get(1)!;
  [p.x, p.y, p.z] = [x + 0.5, y, z + 1.5];
  s.handle({ t: 'useBlock', x, y, z });
};
/** Leitung von x0 bis x1 in Reihe z. */
const wire = (s: Sim, x0: number, x1: number, z: number, y = Y): void => {
  for (let x = x0; x <= x1; x++) s.setBlock(x, y, z, GLIMM_DUST[0]);
};
const lit = (s: Sim, x: number, y: number, z: number): boolean => s.world.getBlock(x, y, z) === GLIMM_LAMP[1];

describe('Leitungen', () => {
  it('verlieren je Block eine Stufe und reichen 15 Blöcke weit', () => {
    const { s } = setup();
    s.setBlock(-15, Y, 0, LEVER[4]);
    wire(s, -14, 2, 0);
    expect(st(s, -14, Y, 0)).toBe(0);
    use(s, -15, Y, 0);
    for (let x = -14; x <= 2; x++) expect(st(s, x, Y, 0)).toBe(Math.max(0, 15 - (x + 14)));
    use(s, -15, Y, 0);
    for (let x = -14; x <= 2; x++) expect(st(s, x, Y, 0)).toBe(0);
  });

  it('steigen Stufen hinauf und hinunter, ein voller Block darüber trennt sie', () => {
    const { s } = setup();
    s.setBlock(0, Y, 0, GLIMM_BLOCK);
    s.setBlock(1, Y, 0, GLIMM_DUST[0]);
    s.setBlock(2, Y, 0, STONE);
    s.setBlock(2, Y + 1, 0, GLIMM_DUST[0]);
    s.setBlock(3, Y, 0, GLIMM_DUST[0]);
    expect([st(s, 1, Y, 0), st(s, 2, Y + 1, 0), st(s, 3, Y, 0)]).toEqual([15, 14, 13]);
    s.setBlock(1, Y + 1, 0, STONE);
    expect([st(s, 1, Y, 0), st(s, 2, Y + 1, 0), st(s, 3, Y, 0)]).toEqual([15, 0, 0]);
    s.setBlock(1, Y + 1, 0, GLASS);
    expect(st(s, 3, Y, 0)).toBe(13);
  });

  it('sind unabhängig von der Reihenfolge, in der sie gelegt werden', () => {
    const a = setup();
    const b = setup();
    const cells: [number, number][] = [];
    for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) if ((x * 7 + z * 13) % 5 !== 0) cells.push([x, z]);
    for (const [x, z] of cells) a.s.setBlock(x, Y, z, GLIMM_DUST[0]);
    a.s.setBlock(5, Y, 0, GLIMM_BLOCK);
    b.s.setBlock(5, Y, 0, GLIMM_BLOCK);
    for (const [x, z] of [...cells].reverse()) b.s.setBlock(x, Y, z, GLIMM_DUST[0]);
    for (const [x, z] of cells) expect(a.s.world.getBlock(x, Y, z)).toBe(b.s.world.getBlock(x, Y, z));
    // Quelle weg: alles dunkel, keine Restladung im Kreis
    a.s.setBlock(5, Y, 0, AIR);
    for (const [x, z] of cells) expect(st(a.s, x, Y, z)).toBe(0);
  });

  it('ohne Boden fällt der Staub herunter', () => {
    const { s } = setup();
    s.setBlock(0, Y, 0, STONE);
    s.setBlock(0, Y + 1, 0, GLIMM_DUST[0]);
    s.setBlock(0, Y, 0, AIR);
    expect(s.world.getBlock(0, Y + 1, 0)).toBe(AIR);
    expect([...s.items.values()].some((e) => e.item.id === GLIMM_DUST[0])).toBe(true);
  });
});

describe('Schalter und Lampe', () => {
  it('Hebel an der Wand lädt den Block dahinter auf', () => {
    const { s, p } = setup();
    s.setBlock(0, Y, 0, STONE);
    s.setBlock(1, Y, 0, LEVER[1]); // Wand im Westen
    s.setBlock(-1, Y, 0, GLIMM_LAMP[0]);
    use(s, 1, Y, 0);
    expect(lit(s, -1, Y, 0)).toBe(true);
    expect(p.goals.has('glimm')).toBe(true);
    use(s, 1, Y, 0);
    run(s, 5);
    expect(lit(s, -1, Y, 0)).toBe(false);
  });

  it('Leitungen laden Blöcke nur schwach auf: Lampe daneben ja, Leitung dahinter nein', () => {
    const { s } = setup();
    s.setBlock(-2, Y, 0, GLIMM_BLOCK);
    s.setBlock(-1, Y, 0, GLIMM_DUST[0]);
    s.setBlock(0, Y, 0, STONE);
    s.setBlock(1, Y, 0, GLIMM_DUST[0]);
    s.setBlock(0, Y + 1, 0, GLIMM_LAMP[0]);
    expect(st(s, 1, Y, 0)).toBe(0);
    expect(lit(s, 0, Y + 1, 0)).toBe(true);
  });

  it('Taster springt nach einer Sekunde zurück', () => {
    const { s } = setup();
    s.setBlock(0, Y, 0, STONE);
    s.setBlock(0, Y, 1, STONE_BUTTON[2]);
    s.setBlock(0, Y + 1, 0, GLIMM_LAMP[0]);
    use(s, 0, Y, 1);
    expect(lit(s, 0, Y + 1, 0)).toBe(true);
    run(s, 19);
    expect(lit(s, 0, Y + 1, 0)).toBe(true);
    run(s, 8);
    expect(lit(s, 0, Y + 1, 0)).toBe(false);
    expect(s.world.getBlock(0, Y, 1)).toBe(STONE_BUTTON[2]);
  });

  it('Druckplatten: Stein nur für Lebendiges, Holz auch für Items', () => {
    const { s, p } = setup();
    s.setBlock(0, Y, 0, STONE_PLATE[0]);
    s.setBlock(3, Y, 0, WOOD_PLATE[0]);
    s.spawnItem({ id: COAL, count: 1 }, 0.5, Y + 0.1, 0.5, false).pickupDelay = 9999;
    s.spawnItem({ id: COAL, count: 1 }, 3.5, Y + 0.1, 0.5, false).pickupDelay = 9999;
    run(s, 10);
    expect([st(s, 0, Y, 0), st(s, 3, Y, 0)]).toEqual([0, 1]);
    [p.x, p.y, p.z] = [0.5, Y, 0.5];
    run(s, 2);
    expect(st(s, 0, Y, 0)).toBe(1);
    p.x = 8.5;
    run(s, 40);
    expect(st(s, 0, Y, 0)).toBe(0);
  });
});

describe('Glimmfackel und Verzögerer', () => {
  it('Fackel kehrt das Signal um', () => {
    const { s } = setup();
    s.setBlock(0, Y, 0, STONE);
    s.setBlock(1, Y, 0, GLIMM_TORCH[2]); // zeigt nach Osten, Halt im Westen
    s.setBlock(2, Y, 0, GLIMM_LAMP[0]);
    expect(lit(s, 2, Y, 0)).toBe(true);
    s.setBlock(-1, Y, 0, GLIMM_BLOCK);
    run(s, 1);
    expect(st(s, 1, Y, 0)).toBe(2); // ein Glimmblock lädt den Stein daneben nicht auf
    s.setBlock(-1, Y, 0, AIR);
    s.setBlock(0, Y + 1, 0, LEVER[4]);
    use(s, 0, Y + 1, 0);
    run(s, 8);
    expect(st(s, 1, Y, 0)).toBe(7);
    expect(lit(s, 2, Y, 0)).toBe(false);
  });

  it('schnelles Flackern lässt sie kurz durchbrennen, statt ewig zu rechnen', () => {
    const { s, events } = setup();
    // Fackel lädt über den Block darüber und eine Leitung ihren eigenen Halt auf
    s.setBlock(0, Y, 0, STONE);
    s.setBlock(1, Y, 0, GLIMM_TORCH[2]);
    s.setBlock(1, Y + 1, 0, STONE);
    s.setBlock(1, Y + 2, 0, GLIMM_DUST[0]);
    s.setBlock(0, Y + 1, 0, GLIMM_DUST[0]);
    run(s, 200);
    expect(events.some((e) => e.t === 'sound' && e.name === 'fizz')).toBe(true);
  });

  it('Verzögerer leitet nur in eine Richtung, frischt auf und wartet je Stufe zwei Ticks', () => {
    const { s } = setup();
    s.setBlock(-3, Y, 0, LEVER[4]);
    s.setBlock(-2, Y, 0, GLIMM_DUST[0]);
    s.setBlock(-1, Y, 0, REPEATER[1]);
    s.setBlock(0, Y, 0, GLIMM_DUST[0]);
    for (let i = 0; i < 3; i++) use(s, -1, Y, 0); // Stufe 4 → 8 Ticks
    expect(st(s, -1, Y, 0)).toBe(1 + 12);
    use(s, -3, Y, 0);
    run(s, 7);
    expect(st(s, 0, Y, 0)).toBe(0);
    run(s, 2);
    expect(st(s, 0, Y, 0)).toBe(15);
    // Rückwärts kommt nichts durch
    use(s, -3, Y, 0);
    run(s, 12);
    s.setBlock(1, Y, 0, GLIMM_BLOCK);
    run(s, 12);
    expect(st(s, -2, Y, 0)).toBe(0);
  });
});

describe('Türen, Tore, Falltüren', () => {
  it('Eisentür öffnet nur mit Signal, Holztür auch von Hand', () => {
    const { s } = setup();
    s.placing = true;
    s.setBlock(0, Y, 0, IRON_DOOR[0]);
    s.setBlock(0, Y + 1, 0, stateOf(IRON_DOOR[0], 8));
    s.setBlock(4, Y, 0, OAK_DOOR[0]);
    s.setBlock(4, Y + 1, 0, stateOf(OAK_DOOR[0], 8));
    s.placing = false;
    use(s, 0, Y, 0);
    use(s, 4, Y, 0);
    expect(st(s, 0, Y, 0) & 4).toBe(0);
    expect(st(s, 4, Y, 0) & 4).toBe(4);
    s.setBlock(1, Y, 0, LEVER[4]);
    use(s, 1, Y, 0);
    expect(st(s, 0, Y, 0) & 4).toBe(4);
    expect(st(s, 0, Y + 1, 0) & 4).toBe(4);
    use(s, 1, Y, 0);
    expect(st(s, 0, Y, 0) & 4).toBe(0);
  });

  it('Falltür folgt dem Signal und lässt sich von Hand umstellen', () => {
    const { s } = setup();
    s.setBlock(0, Y, 0, TRAPDOOR[0]);
    use(s, 0, Y, 0);
    expect(st(s, 0, Y, 0)).toBe(4);
    use(s, 0, Y, 0);
    s.setBlock(1, Y, 0, GLIMM_BLOCK);
    expect(st(s, 0, Y, 0)).toBe(4);
    s.setBlock(1, Y, 0, AIR);
    expect(st(s, 0, Y, 0)).toBe(0);
  });
});

describe('Stösser', () => {
  it('schiebt bis zu zwölf Blöcke, dreizehn nicht', () => {
    for (const [n, ok] of [
      [12, true],
      [13, false],
    ] as const) {
      const { s } = setup();
      s.setBlock(-8, Y, 0, PISTON[1]);
      for (let i = 1; i <= n; i++) s.setBlock(-8 + i, Y, 0, i === 1 ? COBBLESTONE : STONE);
      s.setBlock(-8, Y + 1, 0, GLIMM_BLOCK);
      run(s, 4);
      expect(st(s, -8, Y, 0)).toBe(ok ? 7 : 1);
      expect(s.world.getBlock(-7, Y, 0)).toBe(ok ? PISTON_HEAD[1] : COBBLESTONE);
      expect(s.world.getBlock(-8 + n + 1, Y, 0)).toBe(ok ? STONE : AIR);
    }
  });

  it('Haftstösser zieht den Block zurück, der normale lässt ihn liegen', () => {
    for (const [base, back] of [
      [PISTON, false],
      [STICKY_PISTON, true],
    ] as const) {
      const { s, p } = setup();
      s.setBlock(0, Y, 0, base[1]);
      s.setBlock(1, Y, 0, COBBLESTONE);
      s.setBlock(-1, Y, 0, LEVER[4]);
      use(s, -1, Y, 0);
      run(s, 4);
      expect(s.world.getBlock(2, Y, 0)).toBe(COBBLESTONE);
      expect(p.goals.has('stoesser')).toBe(true);
      use(s, -1, Y, 0);
      run(s, 4);
      expect(s.world.getBlock(1, Y, 0)).toBe(back ? COBBLESTONE : AIR);
      expect(s.world.getBlock(2, Y, 0)).toBe(back ? AIR : COBBLESTONE);
      expect(st(s, 0, Y, 0)).toBe(1);
    }
  });

  it('Glutglas, Truhen und andere ausgefahrene Stösser bleiben stehen, Fackeln brechen ab', () => {
    for (const id of [EMBER_GLASS, CHEST, FURNACE]) {
      const { s } = setup();
      s.setBlock(0, Y, 0, PISTON[1]);
      s.setBlock(1, Y, 0, id);
      s.setBlock(0, Y + 1, 0, GLIMM_BLOCK);
      run(s, 4);
      expect(s.world.getBlock(1, Y, 0)).toBe(id);
    }
    const { s } = setup();
    s.setBlock(0, Y, 0, PISTON[1]);
    s.setBlock(1, Y, 0, GLIMM_TORCH[0]);
    s.setBlock(0, Y + 1, 0, GLIMM_BLOCK);
    run(s, 4);
    expect(s.world.getBlock(1, Y, 0)).toBe(PISTON_HEAD[1]);
    expect([...s.items.values()].some((e) => e.item.id === GLIMM_TORCH[0])).toBe(true);
  });

  it('schiebt Spieler und Kreaturen weg und lässt nichts doppelt entstehen', () => {
    const { s, p, events } = setup();
    s.setBlock(0, Y, 0, PISTON[4]); // nach oben
    [p.x, p.y, p.z] = [0.5, Y + 1, 0.5];
    s.setBlock(1, Y, 0, GLIMM_BLOCK);
    run(s, 4);
    expect(p.y).toBeGreaterThanOrEqual(Y + 2);
    expect(events.some((e) => e.t === 'teleport')).toBe(true);
  });

  it('Kopf und Unterteil verschwinden gemeinsam und geben genau einen Stösser zurück', () => {
    for (const hit of [0, 1]) {
      const { s, p } = setup();
      p.mode = 'survival';
      s.setBlock(0, Y, 0, STICKY_PISTON[1]);
      s.setBlock(0, Y + 1, 0, GLIMM_BLOCK);
      run(s, 4);
      expect(kind(s, 1, Y, 0)).toBe('stoesserkopf');
      s.breakNaturally(hit, Y, 0, s.world.getBlock(hit, Y, 0));
      expect([kind(s, 0, Y, 0), kind(s, 1, Y, 0)]).toEqual(['normal', 'normal']);
      const drops = [...s.items.values()].filter((e) => e.item.id === STICKY_PISTON[0]);
      expect(drops.reduce((a, e) => a + e.item.count, 0)).toBe(1);
    }
  });
});

describe('Maschinen', () => {
  it('Werfer schiesst Pfeile, giesst Wasser aus und zündet Fässer', () => {
    const { s } = setup();
    s.setBlock(0, Y, 0, DISPENSER[1]);
    const be = s.getBlockEntity(0, Y, 0)!;
    be.container.slots[0] = { id: ARROW, count: 2 };
    s.setBlock(-1, Y, 0, LEVER[4]);
    use(s, -1, Y, 0);
    run(s, 5);
    expect(s.objects.list.size).toBe(1);
    expect(be.container.slots[0]?.count).toBe(1);
    // Dauersignal löst nur einmal aus
    run(s, 40);
    expect(be.container.slots[0]?.count).toBe(1);
    be.container.slots[0] = { id: WATER_BUCKET, count: 1 };
    use(s, -1, Y, 0);
    use(s, -1, Y, 0);
    run(s, 5);
    expect(s.world.getBlock(1, Y, 0)).toBe(WATER);
    be.container.slots[0] = { id: BLAST_BARREL, count: 1 };
    s.setBlock(1, Y, 0, AIR);
    run(s, 40);
    use(s, -1, Y, 0);
    use(s, -1, Y, 0);
    run(s, 5);
    expect(be.container.isEmpty()).toBe(true);
  });

  it('Trichter: Truhe → Trichter → Schmelze → Trichter → Truhe', () => {
    const { s } = setup();
    // Eingang von oben, Brennstoff von der Seite, Ausgang nach unten
    s.setBlock(0, Y + 1, 0, HOPPER[0]);
    s.setBlock(0, Y, 0, FURNACE);
    s.setBlock(1, Y, 0, HOPPER[4]); // zeigt nach Westen in die Schmelze
    s.setBlock(0, Y - 1, 0, HOPPER[0]);
    s.setBlock(0, Y - 2, 0, CHEST);
    const rock = blockDrops(STONE, TOOLS.spitzhacke[0], () => 0.5)[0].id; // Bruchstein
    s.getBlockEntity(0, Y + 1, 0)!.container.slots[0] = { id: rock, count: 3 };
    s.getBlockEntity(1, Y, 0)!.container.slots[0] = { id: COAL, count: 1 };
    run(s, 720);
    const chest = s.getBlockEntity(0, Y - 2, 0)!.container;
    expect(chest.slots[0]).toEqual({ id: STONE, count: 3 });
  });

  it('Trichter saugt Items auf und lässt sich sperren', () => {
    const { s } = setup();
    s.setBlock(0, Y, 0, HOPPER[0]);
    s.setBlock(1, Y, 0, GLIMM_BLOCK);
    const e = s.spawnItem({ id: IRON_INGOT, count: 5 }, 0.5, Y + 1.2, 0.5, false);
    e.pickupDelay = 9999;
    run(s, 30);
    expect(s.getBlockEntity(0, Y, 0)!.container.isEmpty()).toBe(true);
    s.setBlock(1, Y, 0, AIR);
    run(s, 10);
    expect(s.getBlockEntity(0, Y, 0)!.container.slots[0]).toEqual({ id: IRON_INGOT, count: 5 });
    expect(s.items.size).toBe(0);
  });

  it('Klangstein spielt bei jeder Flanke einmal und merkt sich die Tonhöhe', () => {
    const { s, events } = setup();
    s.setBlock(0, Y, 0, NOTE_BLOCK[0]);
    for (let i = 0; i < 7; i++) use(s, 0, Y, 0);
    expect(st(s, 0, Y, 0)).toBe(7);
    events.length = 0;
    s.setBlock(1, Y, 0, GLIMM_BLOCK);
    run(s, 20);
    const notes = events.filter((e) => e.t === 'sound' && e.name === 'note');
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ pitch: 7, block: GRASS });
  });

  it('Sonnenauge misst Tag und Nacht, umgekehrt die Dunkelheit', () => {
    const { s } = setup();
    s.setBlock(0, Y, 0, SUN_EYE[0]);
    run(s, 20);
    expect(st(s, 0, Y, 0)).toBe(15);
    s.time = 18000;
    run(s, 20);
    expect(st(s, 0, Y, 0)).toBeLessThan(5);
    use(s, 0, Y, 0);
    expect(st(s, 0, Y, 0)).toBeGreaterThanOrEqual(16 + 10);
  });

  it('Merker gibt hinten einen kurzen Impuls, wenn sich vorne etwas ändert', () => {
    const { s } = setup();
    s.setBlock(0, Y, 0, OBSERVER[1]); // Auge nach Osten
    s.setBlock(-1, Y, 0, GLIMM_LAMP[0]);
    run(s, 6);
    expect(lit(s, -1, Y, 0)).toBe(false);
    s.setBlock(1, Y, 0, STONE);
    run(s, 3);
    expect(lit(s, -1, Y, 0)).toBe(true);
    run(s, 10);
    expect(lit(s, -1, Y, 0)).toBe(false);
  });

  it('ein Signal zündet Sprengfässer', () => {
    const { s } = setup();
    s.rules = { ...s.rules, blockDamage: false } as typeof s.rules;
    s.setBlock(0, Y, 0, BLAST_BARREL);
    s.setBlock(1, Y, 0, GLIMM_BLOCK);
    expect(s.world.getBlock(0, Y, 0)).toBe(AIR);
    expect(s.objects.list.size).toBe(1);
  });
});

describe('Speichern, Setzen, Abbauen', () => {
  it('Schaltungen laufen nach dem Laden weiter', () => {
    const { s } = setup();
    s.setBlock(1, Y, 1, STONE);
    s.setBlock(1, Y, 2, STONE_BUTTON[2]);
    s.setBlock(1, Y + 1, 1, GLIMM_LAMP[0]);
    use(s, 1, Y, 2);
    expect(lit(s, 1, Y + 1, 1)).toBe(true);
    const data = decodeColumnFull(encodeColumn(s.world.getColumn(0, 0)!));
    const b = setup();
    b.world.removeColumn(0, 0);
    const col = ChunkColumn.fromFlat(0, 0, data.blocks, computeColumnLight(data.blocks));
    applyBlockEntities(col, data.blockEntities);
    b.world.addColumn(col);
    run(b.s, 60);
    expect(b.s.world.getBlock(1, Y, 2)).toBe(STONE_BUTTON[2]);
    expect(lit(b.s, 1, Y + 1, 1)).toBe(false);
  });

  it('wird passend zur Blickrichtung gesetzt', () => {
    const { s } = setup();
    s.setBlock(3, Y, 3, STONE);
    const get = (x: number, y: number, z: number): number => s.world.getBlock(x, y, z);
    const hit = (x: number, y: number, z: number, n: [number, number, number]): PlaceHit => ({ x, y, z, nx: n[0], ny: n[1], nz: n[2], hx: 0.5, hy: 0.5, hz: 0.5 });
    const id = (base: number, h: PlaceHit, yaw = 0, pitch = 0): number => (resolvePlacement(get, base, h, yaw, pitch) as { id: number }[])[0].id;
    const floor = hit(0, Y - 1, 0, [0, 1, 0]);
    expect(id(PISTON[0], floor)).toBe(PISTON[2]); // Blick nach Norden: Kopf zum Spieler (Süden)
    expect(id(PISTON[0], floor, 0, -1.2)).toBe(PISTON[4]); // Blick nach unten: Kopf nach oben
    expect(id(OBSERVER[0], floor)).toBe(OBSERVER[0]);
    expect(id(REPEATER[0], floor)).toBe(REPEATER[0]);
    expect(id(LEVER[0], floor)).toBe(LEVER[4]);
    expect(id(LEVER[0], hit(3, Y, 3, [1, 0, 0]))).toBe(LEVER[1]);
    expect(id(GLIMM_TORCH[0], hit(3, Y, 3, [0, 0, 1]))).toBe(GLIMM_TORCH[3]);
    expect(id(HOPPER[0], hit(3, Y, 3, [1, 0, 0]))).toBe(HOPPER[4]); // zeigt nach Westen in den Stein
  });

  it('Glimmerz braucht eine Eisenspitzhacke und gibt Staub', () => {
    expect(blockDrops(GLIMM_ORE, TOOLS.spitzhacke[1], () => 0.5)).toEqual([]);
    const d = blockDrops(GLIMM_ORE, TOOLS.spitzhacke[2], () => 0.5);
    expect(d[0].id).toBe(GLIMM_DUST[0]);
    expect(d[0].count).toBeGreaterThanOrEqual(4);
    expect(getItem(GLIMM_DUST[0])?.name).toBe('Glimmstaub');
  });
});

describe('Zufällige Schaltungen', () => {
  it.each([1, 2, 3, 4])('bleiben stimmig (Seed %i)', (seed) => {
    const { s, p } = setup(seed);
    p.mode = 'creative';
    [p.x, p.y, p.z] = [0.5, Y + 9, 0.5];
    const rng = new Rng(seed * 7919);
    const pool = [GLIMM_DUST, GLIMM_DUST, GLIMM_DUST, LEVER, STONE_BUTTON, GLIMM_TORCH, REPEATER, GLIMM_LAMP, PISTON, STICKY_PISTON, DISPENSER, HOPPER, NOTE_BLOCK, SUN_EYE, OBSERVER, TRAPDOOR, [STONE], [STONE], [COBBLESTONE], [GLIMM_BLOCK], [AIR], [AIR], [CHEST], [GLASS]];
    const R = 5;
    let worst = 0;
    for (let step = 0; step < 900; step++) {
      const [x, y, z] = [rng.int(-R, R), Y + rng.int(0, 2), rng.int(-R, R)];
      const now = s.world.getBlock(x, y, z);
      if (rng.next() < 0.45 && defs[now].interactive) {
        [p.x, p.y, p.z] = [x + 0.5, Y + 4, z + 0.5];
        s.handle({ t: 'useBlock', x, y, z });
        s.handle({ t: 'closeWindow' });
      } else {
        const list = pool[rng.int(0, pool.length - 1)];
        const base = list[0];
        const hit: PlaceHit = { x, y, z, nx: 0, ny: 1, nz: 0, hx: 0.5, hy: 0.2, hz: 0.5 };
        if (now !== AIR) s.breakNaturally(x, y, z, now);
        if (base !== AIR) {
          const cells = resolvePlacement((a, b, c) => s.world.getBlock(a, b, c), base, hit, rng.next() * 6.28, rng.next() * 3 - 1.5);
          if (typeof cells !== 'string') s.setBlock(cells[0].x, cells[0].y, cells[0].z, cells[0].id);
        }
      }
      const t0 = performance.now();
      s.tick();
      worst = Math.max(worst, performance.now() - t0);
      if (step % 60 === 0) s.items.clear();
    }
    // Alle Quellen weg: nach kurzer Zeit darf nichts mehr leuchten
    const cells: [number, number, number][] = [];
    for (let y = Y; y <= Y + 14; y++) for (let z = -R - 14; z <= R + 14; z++) for (let x = -R - 14; x <= R + 14; x++) cells.push([x, y, z]);
    for (const [x, y, z] of cells) {
      const d = defs[s.world.getBlock(x, y, z)];
      if (d.kind === 'stoesser' && d.state >= 6) {
        const f = d.state - 6;
        const h = defs[s.world.getBlock(x + DIR_X[f], y + DIR_Y[f], z + DIR_Z[f])];
        expect([h.kind, h.state % 6]).toEqual(['stoesserkopf', f]);
      }
      if (d.kind === 'stoesserkopf') {
        const f = d.state % 6;
        const b = defs[s.world.getBlock(x - DIR_X[f], y - DIR_Y[f], z - DIR_Z[f])];
        expect([b.kind, b.state]).toEqual(['stoesser', f + 6]);
      }
    }
    for (const [x, y, z] of cells) if (['hebel', 'taster', 'glimmfackel', 'sonnenauge', 'merker'].includes(kind(s, x, y, z)) || s.world.getBlock(x, y, z) === GLIMM_BLOCK) s.setBlock(x, y, z, AIR);
    run(s, 80);
    for (const [x, y, z] of cells) {
      const d = defs[s.world.getBlock(x, y, z)];
      if (d.kind === 'glimmstaub') expect(d.state).toBe(0);
      if (d.kind === 'glimmlampe') expect(d.state).toBe(0);
      if (d.kind === 'stoesser') expect(d.state).toBeLessThan(6);
    }
    expect(worst).toBeLessThan(200);
  });
});
