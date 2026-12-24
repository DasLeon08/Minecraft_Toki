import { describe, expect, it } from 'vitest';
import { AIR, defs, STONE } from '../src/registry/blocks';
import { PULLEY, ROPE } from '../src/registry/blocksNacht';
import { getItem } from '../src/registry/items';
import { PlayerBody } from '../src/physics/player';
import { onward, ropeEnd, ropePoint, ZipBody, ZIP_HANG } from '../src/physics/zip';
import { rotateBlock } from '../src/sim/blueprint';
import type { ServerEvent } from '../src/sim/protocol';
import { ropeCost } from '../src/sim/ropes';
import { Sim } from '../src/sim/Sim';
import { decodeColumnFull, encodeColumn } from '../src/storage/columnCodec';
import { makeWorld } from './helpers';

/** Klippe: für x < 0 ist der Boden 20 Blöcke höher. */
function setup(mode: 'survival' | 'creative' = 'survival') {
  const { world, light } = makeWorld(4, (x, y) => (y < (x < 0 ? 80 : 60) ? STONE : AIR));
  const s = new Sim({ world, light, time: 6000, dayLengthTicks: 24000 });
  s.mobs.spawning = false;
  const p = s.addPlayer(1, mode);
  const events: ServerEvent[] = [];
  s.onEvent((e) => events.push(e));
  const at = (x: number, y: number, z: number): void => {
    [p.x, p.y, p.z] = [x, y, z];
  };
  const hold = (id: number | null, count = 1): void => {
    p.inventory.main.slots[0] = id === null ? null : { id, count };
  };
  const run = (n: number): void => {
    for (let i = 0; i < n; i++) s.tick();
  };
  const place = (x: number, y: number, z: number, nx: number, ny: number, nz: number, id = ROPE[0]): void =>
    s.handle({ t: 'placeBlock', seq: 1, x: x + nx, y: y + ny, z: z + nz, id, hit: { x, y, z, nx, ny, nz, hx: 0.5, hy: 0.5, hz: 0.5 }, yaw: 0, pitch: 0 }, 1);
  const pulley = (x: number, y: number, z: number, state = 0): void => {
    if (state === 0) s.setBlock(x, y - 1, z, STONE);
    s.setBlock(x, y, z, PULLEY[state]);
  };
  const use = (x: number, y: number, z: number): void => {
    at(x + 0.5, y, z + 1.5);
    s.handle({ t: 'useBlock', x, y, z }, 1);
  };
  const links = (x: number, y: number, z: number) => {
    const be = s.getBlockEntity(x, y, z);
    return be?.type === 'seilrolle' ? be.links : [];
  };
  return { s, p, world, events, at, hold, run, place, pulley, use, links };
}

describe('Kletterseil', () => {
  it('an der Kante aufgehängt rollt es sich bis zum Boden ab und verbraucht ein Seil je Block', () => {
    const { p, world, at, hold, run, place } = setup();
    at(1.5, 78, 0.5);
    hold(ROPE[0], 40);
    place(-1, 79, 0, 1, 0, 0);
    expect(world.getBlock(0, 79, 0)).toBe(ROPE[1]); // Haken, Wand im Westen
    run(60);
    for (let y = 61; y < 79; y++) expect(world.getBlock(0, y, 0), String(y)).toBe(ROPE[5]);
    expect(world.getBlock(0, 60, 0)).toBe(ROPE[6]);
    expect(p.inventory.count(ROPE[0])).toBe(20);
  });

  it('reicht das Seil nicht, hört es auf; mit weiterem Seil lässt es sich verlängern', () => {
    const { p, world, events, at, hold, run, place } = setup();
    at(1.5, 78, 0.5);
    hold(ROPE[0], 5);
    place(-1, 79, 0, 1, 0, 0);
    run(30);
    expect(world.getBlock(0, 75, 0)).toBe(ROPE[6]);
    expect(world.getBlock(0, 74, 0)).toBe(AIR);
    expect(events.some((e) => e.t === 'notice' && e.text.includes('Mehr Seil'))).toBe(true);
    hold(ROPE[0], 8);
    s2(place);
    run(30);
    expect(world.getBlock(0, 75, 0)).toBe(ROPE[5]);
    expect(world.getBlock(0, 67, 0)).toBe(ROPE[6]);
    expect(p.inventory.count(ROPE[0])).toBe(0);
    function s2(pl: typeof place): void {
      pl(0, 77, 0, 1, 0, 0);
    }
  });

  it('oben gekappt fällt alles herunter, in der Mitte gekappt bleibt der obere Teil hängen', () => {
    const { s, world, at, hold, run, place } = setup();
    at(1.5, 78, 0.5);
    hold(ROPE[0], 64);
    place(-1, 79, 0, 1, 0, 0);
    run(60);
    s.setBlock(0, 70, 0, AIR);
    s.ropes.cut(0, 70, 0);
    expect(world.getBlock(0, 71, 0)).toBe(ROPE[6]);
    expect(world.getBlock(0, 69, 0)).toBe(AIR);
    expect(world.getBlock(0, 60, 0)).toBe(AIR);
    const got = (): number => s.itemSnapshots().filter((i) => i.item.id === ROPE[0]).reduce((a, i) => a + i.item.count, 0);
    expect(got()).toBe(10);
    s.setBlock(-1, 79, 0, AIR); // die Wand hinter dem Haken
    expect(world.getBlock(0, 79, 0)).toBe(AIR);
    expect(got()).toBe(19);
  });

  it('man kann daran hinaufklettern, sich festhalten und hinuntergleiten', () => {
    const { world, at, hold, run, place } = setup();
    at(1.5, 78, 0.5);
    hold(ROPE[0], 64);
    place(-1, 79, 0, 1, 0, 0);
    run(60);
    const b = new PlayerBody();
    b.canFly = false;
    b.setPosition(0.5, 60, 0.5);
    const move = { forward: 0, strafe: 0, jump: true, sneak: false, sprint: false, yaw: 0 };
    for (let i = 0; i < 60; i++) b.tick(world, move);
    expect(b.y).toBeGreaterThan(65);
    const y = b.y;
    for (let i = 0; i < 40; i++) b.tick(world, { ...move, jump: false, sneak: true });
    expect(Math.abs(b.y - y)).toBeLessThan(0.4);
    for (let i = 0; i < 20; i++) b.tick(world, { ...move, jump: false });
    expect(y - b.y).toBeGreaterThan(2);
    expect(y - b.y).toBeLessThan(3.4);
    expect(b.fallDistance).toBeLessThan(0.3);
  });
});

describe('Wurfhaken', () => {
  const throwAt = (yaw: number, pitch: number, x = 8.5, y = 60) => {
    const t = setup();
    t.at(x, y, 0.5);
    [t.p.yaw, t.p.pitch] = [yaw, pitch];
    t.hold(ROPE[0], 40);
    t.run(10);
    t.s.handle({ t: 'throwItem' }, 1);
    t.run(140);
    return t;
  };

  it('bleibt an der Wand hängen und das Seil fällt bis zum Boden', () => {
    const { world, p } = throwAt(Math.PI / 2, 0.7);
    const hooks = Array.from({ length: 25 }, (_, i) => 60 + i).filter((y) => defs[world.getBlock(0, y, 0)].kind === 'seil');
    expect(hooks.length).toBeGreaterThan(4);
    expect(hooks[0]).toBe(60);
    expect(world.getBlock(0, hooks[hooks.length - 1], 0)).toBe(ROPE[1]);
    expect(p.inventory.count(ROPE[0])).toBe(40 - hooks.length);
    expect(p.goals.has('seil')).toBe(true);
  });

  it('über die Kante geworfen hakt er an der Kante ein', () => {
    const { world } = throwAt(Math.PI / 2, 1.25, 7.5);
    expect(world.getBlock(0, 79, 0)).toBe(ROPE[1]);
    expect(world.getBlock(0, 60, 0)).toBe(ROPE[6]);
  });

  it('ohne Halt kommt das Seil zurück', () => {
    const { s, events } = throwAt(-Math.PI / 2, 0);
    expect(s.itemSnapshots().some((i) => i.item.id === ROPE[0])).toBe(true);
    expect(events.some((e) => e.t === 'notice' && e.text.includes('Halt'))).toBe(true);
  });
});

describe('Seilrutsche', () => {
  it('verbinden kostet Seil nach Länge, beide Rollen kennen sich, Speichern erhält es', () => {
    const { p, world, hold, pulley, use, links } = setup();
    pulley(-1, 81, 0);
    pulley(24, 61, 0);
    hold(ROPE[0], 30);
    use(-1, 81, 0);
    expect(p.ropeFrom).toEqual([-1, 81, 0]);
    use(24, 61, 0);
    expect(p.ropeFrom).toBeNull();
    expect(links(-1, 81, 0)).toEqual([[24, 61, 0]]);
    expect(links(24, 61, 0)).toEqual([[-1, 81, 0]]);
    expect(p.inventory.count(ROPE[0])).toBe(30 - ropeCost(Math.hypot(25, 20)));
    const d = decodeColumnFull(encodeColumn(world.getColumn(1, 0)!));
    expect(d.blockEntities.find((b) => b.type === 'seilrolle')?.links).toEqual([[-1, 81, 0]]);
  });

  it('zu weit, im Weg oder zu wenig Seil: abgelehnt mit Grund', () => {
    const { p, s, events, hold, pulley, use, links } = setup();
    const said = (t: string): boolean => events.some((e) => e.t === 'notice' && e.text.includes(t));
    pulley(3, 61, 0);
    pulley(30, 61, 0);
    hold(ROPE[0], 2);
    use(3, 61, 0);
    use(30, 61, 0);
    expect(said('Dafür brauchst du')).toBe(true);
    hold(ROPE[0], 64);
    for (let y = 60; y < 66; y++) s.setBlock(15, y, 0, STONE);
    use(30, 61, 0);
    expect(said('im Weg: Stein')).toBe(true);
    expect(links(3, 61, 0)).toEqual([]);
    expect(p.inventory.count(ROPE[0])).toBe(64);
  });

  it('mit leerer Hand geht die Fahrt los, abbauen löst die Verbindung und gibt Seil zurück', () => {
    const { s, events, hold, pulley, use, links } = setup();
    pulley(-1, 81, 0);
    pulley(24, 61, 0);
    hold(ROPE[0], 30);
    use(-1, 81, 0);
    use(24, 61, 0);
    hold(null);
    use(-1, 81, 0);
    const zip = events.find((e) => e.t === 'zip');
    expect(zip).toMatchObject({ at: [-1, 81, 0], to: [24, 61, 0] });
    s.setBlock(24, 61, 0, AIR);
    expect(links(-1, 81, 0)).toEqual([]);
    expect(s.itemSnapshots().filter((i) => i.item.id === ROPE[0]).reduce((a, i) => a + i.item.count, 0)).toBe(ropeCost(Math.hypot(25, 20)));
  });

  it('bergab wird es schnell, bergauf rollt man zurück, eben zieht man sich hinüber', () => {
    const { world } = makeWorld(5, (_x, y) => (y < 40 ? STONE : AIR));
    const ride = (dy: number, push: number, max = 900): { ticks: number; end: string | null; top: number } => {
      const b = new ZipBody([0, 80, 0], [50, 80 + dy, 0]);
      let top = 0;
      for (let i = 1; i <= max; i++) {
        const e = b.tick(world, push);
        top = Math.max(top, b.v);
        if (e) return { ticks: i, end: e, top };
      }
      return { ticks: max, end: null, top };
    };
    const down = ride(-20, 0);
    expect(down.end).toBe('ziel');
    expect(down.top).toBeGreaterThan(0.7);
    expect(down.top).toBeLessThanOrEqual(1.15);
    expect(ride(18, 0).end).toBe('start');
    const flat = ride(0, 1);
    expect(flat.end).toBe('ziel');
    expect(flat.ticks).toBeGreaterThan(250);
    expect(ride(0, 0).end).toBeNull(); // ohne Ziehen bleibt man in der Mitte hängen
  });

  it('man hängt unter dem Seil, zieht vor Hindernissen die Beine an und prallt an Wänden ab', () => {
    const low = makeWorld(3, (x, y) => (y < (x > 10 ? 79 : 70) ? STONE : AIR)).world;
    const b = new ZipBody([0, 82, 0.5], [40, 82, 0.5]);
    expect(b.feet(low)![1]).toBeCloseTo(82 - ZIP_HANG, 1);
    b.t = 12 / 40;
    expect(b.feet(low)![1]).toBeGreaterThanOrEqual(79);
    expect(b.feet(low)![1]).toBeLessThan(79.5);
    const wall = makeWorld(3, (x, y) => (y < 70 || (x === 20 && y < 90) ? STONE : AIR)).world;
    const c = new ZipBody([0, 80, 0.5], [40, 74, 0.5]);
    let hit: string | null = null;
    for (let i = 0; i < 400 && !hit; i++) hit = c.tick(wall, 0);
    expect(hit).toBe('wand');
    expect(ropePoint(c.from, c.to, c.t)[0]).toBeLessThan(20);
  });

  it('von Pfosten zu Pfosten: einsteigen, fahren und drüben ankommen, ohne in den Boden zu geraten', () => {
    const { world, pulley } = setup();
    pulley(-1, 81, 0);
    pulley(24, 61, 0);
    const [a, b] = [ropeEnd(PULLEY[0], -1, 81, 0), ropeEnd(PULLEY[0], 24, 61, 0)];
    const z = new ZipBody(a, b);
    let end: string | null = null;
    for (let i = 0; i < 400 && !end; i++) {
      end = z.tick(world, 0);
      const f = z.feet(world)!;
      expect(f, `t=${z.t}`).not.toBeNull();
    }
    expect(end).toBe('ziel');
  });

  it('hinter einer Rolle geht es nur etwa geradeaus weiter', () => {
    const { s, world, hold, pulley, use } = setup('creative');
    pulley(3, 70, 0);
    pulley(20, 66, 0);
    pulley(40, 62, 4);
    pulley(20, 64, 20);
    hold(ROPE[0]);
    for (const [a, b] of [[[3, 70, 0], [20, 66, 0]], [[20, 66, 0], [40, 62, 4]], [[20, 66, 0], [20, 64, 20]]] as const) {
      use(...a);
      use(...b);
    }
    expect(onward(world, [20, 66, 0], [3, 70, 0])).toEqual([40, 62, 4]);
    expect(onward(world, [40, 62, 4], [20, 66, 0])).toBeNull();
    s.setBlock(40, 62, 4, AIR);
    expect(onward(world, [20, 66, 0], [3, 70, 0])).toBeNull();
  });

  it('Formen: Haken und Rollen drehen sich mit, Seilenden liegen im Block, Item heisst Kletterseil', () => {
    for (let r = 0; r < 4; r++) expect(rotateBlock(ROPE[0], r)).toBe(ROPE[r]);
    expect(rotateBlock(ROPE[5], 1)).toBe(ROPE[5]);
    expect(rotateBlock(PULLEY[1], 1)).toBe(PULLEY[2]);
    expect(rotateBlock(PULLEY[0], 1)).toBe(PULLEY[0]);
    for (const id of PULLEY) {
      const [x, y, z] = ropeEnd(id, 5, 60, 5);
      expect(x > 5 && x < 6 && y > 60 && y < 61 && z > 5 && z < 6).toBe(true);
    }
    expect(getItem(ROPE[0])?.name).toBe('Kletterseil');
    for (const id of [...ROPE, ...PULLEY]) for (const b of defs[id].boxes) for (let i = 0; i < 3; i++) expect(b[i] >= 0 && b[i + 3] <= 16 && b[i] < b[i + 3], `${id}: ${b.join()}`).toBe(true);
  });
});
