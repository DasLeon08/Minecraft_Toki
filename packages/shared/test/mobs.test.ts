import { describe, expect, it } from 'vitest';
import { AIR, BED, GRASS, OAK_FENCE, STONE, TORCH, WATER, BLAST_BARREL } from '../src/registry/blocks';
import { ARMOR, ARROW, BOW, getItem, SHEARS, TOOLS, WHEAT_ITEM } from '../src/registry/items';
import { findPath } from '../src/mobs/pathfind';
import { MOBS, MobType } from '../src/mobs/registry';
import { Sim } from '../src/sim/Sim';
import type { ServerEvent } from '../src/sim/protocol';
import { makeWorld } from './helpers';

const NIGHT = 18000;

function setup(opts: { time?: number; radius?: number; fill?: (x: number, y: number, z: number) => number; difficulty?: 0 | 1 | 2 | 3; spawnMobs?: boolean; blast?: boolean } = {}) {
  const { world, light } = makeWorld(opts.radius ?? 2, opts.fill ?? ((_x, y) => (y < 60 ? STONE : y === 60 ? GRASS : AIR)));
  const s = new Sim({
    world,
    light,
    time: opts.time ?? 6000,
    dayLengthTicks: 24000,
    mode: 'survival',
    seed: 7,
    spawnMobs: opts.spawnMobs ?? false,
    rules: { difficulty: opts.difficulty ?? 2, blastBlocks: opts.blast ?? true, keepInventory: false, pvp: true },
  });
  const p = s.addPlayer(1);
  [p.x, p.y, p.z] = [0.5, 61, 0.5];
  const events: ServerEvent[] = [];
  s.onEvent((e) => events.push(e));
  return { s, p, world, events };
}
const run = (s: Sim, n: number, each?: (i: number) => void) => {
  for (let i = 0; i < n; i++) {
    each?.(i);
    s.tick();
  }
};
const layBed = (s: Sim, player: number, x: number, z: number) => {
  const p = s.getPlayer(player)!;
  p.inventory.main.slots[p.selected] = { id: BED[0], count: 1 };
  s.handle({ t: 'placeBlock', seq: 1, x, y: 61, z, id: BED[0], yaw: 0, hit: { x, y: 60, z, nx: 0, ny: 1, nz: 0, hx: 0.5, hy: 1, hz: 0.5 } }, player);
};

describe('Wegsuche', () => {
  const opt = { height: 2, maxNodes: 1200, maxDrop: 3 };
  it('findet um eine Mauer herum und meidet Zäune', () => {
    const { world } = setup();
    for (let z = -6; z <= 6; z++) for (let y = 61; y < 64; y++) world.setBlockRaw(4, y, z, STONE);
    const path = findPath(world, 0, 61, 0, 8, 61, 0, opt);
    expect(path).not.toBeNull();
    expect(path!.some(([, , z]) => Math.abs(z) >= 7)).toBe(true);
    for (const [x, y, z] of path!) expect(world.getBlock(x, y, z)).toBe(AIR);
  });

  it('steigt Stufen hoch und gibt bei eingemauertem Ziel nur eine Annäherung zurück', () => {
    const { world } = setup();
    for (let i = 0; i < 4; i++) for (let z = -2; z <= 2; z++) for (let y = 61; y <= 61 + i; y++) for (let x = 3 + i; x < 12; x++) world.setBlockRaw(x, y, z, STONE);
    const up = findPath(world, 0, 61, 0, 8, 65, 0, opt);
    expect(up?.at(-1)?.[1]).toBe(65);
    for (const [x, z] of [[-9, 0], [-11, 0], [-10, 1], [-10, -1], [-9, 1], [-9, -1], [-11, 1], [-11, -1]]) for (let y = 61; y < 65; y++) world.setBlockRaw(x, y, z, STONE);
    const shut = findPath(world, 0, 61, 0, -10, 61, 0, opt);
    expect(shut === null || shut.at(-1)![0] !== -10).toBe(true);
  });
});

describe('Spawnen', () => {
  it('nachts erscheinen Gegner im Dunkeln – nie nah am Spieler, nie im Fackelschein', () => {
    const { s, p } = setup({ time: NIGHT, radius: 4, spawnMobs: true });
    for (let x = -60; x <= 60; x += 9) for (let z = -60; z < 0; z += 9) if (s.world.getBlock(x, 61, z) === AIR) s.setBlock(x, 61, z, TORCH);
    s.tick();
    s.mobs.list.clear();
    const seen = new Set<number>();
    let hostile = 0;
    run(s, 900, () => {
      p.health = 20;
      s.time = NIGHT;
      for (const m of s.mobs.list.values()) {
        if (seen.has(m.id) || !m.def.hostile) continue;
        seen.add(m.id);
        hostile++;
        expect(Math.hypot(m.x - p.x, m.z - p.z)).toBeGreaterThan(20);
        expect(m.z).toBeGreaterThan(-9);
      }
    });
    expect(hostile).toBeGreaterThan(2);
    expect([...s.mobs.list.values()].filter((m) => m.def.hostile).length).toBeLessThanOrEqual(s.mobs.hostileCap);
  });

  it('niemals im Wasser, auch nicht am dunklen Meeresgrund', () => {
    const { s, p } = setup({ time: NIGHT, radius: 4, spawnMobs: true, fill: (_x, y) => (y < 40 ? STONE : y < 60 ? WATER : AIR) });
    p.y = 61;
    run(s, 600, () => ([p.health, p.y, s.time] = [20, 61, NIGHT]));
    expect([...s.mobs.list.values()].filter((m) => m.def.hostile).length).toBe(0);
  });

  it('friedlich: keine Gegner; tags draussen auch nicht', () => {
    for (const o of [{ time: NIGHT, difficulty: 0 as const }, { time: 6000 }]) {
      const { s } = setup({ ...o, radius: 4, spawnMobs: true });
      run(s, 400, () => (s.time = o.time));
      expect([...s.mobs.list.values()].filter((m) => m.def.hostile).length).toBe(0);
    }
  }, 20000);
});

describe('Kampf', () => {
  it('Waffen, Abklingzeit und kritische Treffer', () => {
    const { s, p } = setup();
    p.inventory.main.slots[0] = { id: TOOLS.schwert[2], count: 1 };
    p.lastAttack = -100;
    expect(s.meleeDamage(p)).toMatchObject({ damage: 6, crit: false, charge: 1 });
    expect(s.meleeDamage(p).damage).toBeLessThan(2); // sofort nochmals: schwach
    p.lastAttack = -100;
    p.onGround = false;
    p.fallSpeed = -0.4;
    expect(s.meleeDamage(p)).toMatchObject({ damage: 9, crit: true });
  });

  it('Moderling verfolgt und trifft, Rüstung dämpft, Spieler besiegt ihn und erhält Erfahrung', () => {
    const hitTaken = (armor: boolean): number => {
      const { s, p } = setup({ time: NIGHT });
      if (armor) ARMOR.eisen.forEach((id, i) => (p.inventory.armor.slots[i] = { id, count: 1 }));
      s.mobs.add(MobType.Moderling, 8.5, 61, 0.5);
      let lost = 0;
      run(s, 300, () => {
        s.time = NIGHT;
        if (!lost && p.health < 20) lost = 20 - p.health;
      });
      return lost;
    };
    const plain = hitTaken(false);
    expect(plain).toBeGreaterThan(0);
    const dressed = hitTaken(true);
    expect(dressed).toBeGreaterThan(0);
    expect(dressed).toBeLessThan(plain);

    const { s, p } = setup({ time: NIGHT });
    p.inventory.main.slots[0] = { id: TOOLS.schwert[2], count: 1 };
    const m = s.mobs.add(MobType.Moderling, 2.5, 61, 0.5);
    run(s, 200, (i) => {
      p.health = 20;
      s.time = NIGHT;
      if (i % 14 === 0) s.handle({ t: 'attack', mob: m.id });
    });
    expect(s.mobs.list.has(m.id)).toBe(false);
    run(s, 80);
    expect(p.level * 100 + p.xpPoints).toBeGreaterThan(0);
    expect(p.goals.has('kampf')).toBe(true);
  });

  it('Treffer stösst weg, kurz danach ist die Kreatur unverwundbar', () => {
    const { s, p } = setup();
    const m = s.mobs.add(MobType.Hornrind, 2.5, 61, 0.5);
    s.handle({ t: 'attack', mob: m.id });
    const h = m.health;
    expect(m.vx).toBeGreaterThan(0.1);
    s.handle({ t: 'attack', mob: m.id });
    expect(m.health).toBe(h);
    expect(p.lastAttack).toBe(s.tickCount);
  });

  it('Bogen: voll gespannt trifft, Pfeil wird verbraucht', () => {
    const { s, p } = setup();
    p.inventory.main.slots[0] = { id: BOW, count: 1 };
    p.inventory.main.slots[1] = { id: ARROW, count: 3 };
    const m = s.mobs.add(MobType.Hornrind, 0.5, 61, -9.5);
    p.yaw = 0; // −Z
    p.pitch = -0.05;
    s.handle({ t: 'drawBow' });
    run(s, 22, () => {
      [m.x, m.z] = [0.5, -9.5];
    });
    s.handle({ t: 'releaseBow' });
    run(s, 15);
    expect(m.health).toBeLessThan(m.def.health - 3);
    expect(p.inventory.count(ARROW)).toBe(2);
  });

  it('Moderling verbrennt am Tag, unter einem Dach nicht', () => {
    const { s, world } = setup({ time: 6000 });
    s.players.clear();
    const m = s.mobs.add(MobType.Moderling, 6.5, 61, 6.5);
    run(s, 300);
    expect(s.mobs.list.get(m.id)?.health ?? 0).toBeLessThan(m.def.health);
    expect(world.getBlock(6, 60, 6)).toBe(GRASS);
  });

  it('Tod: Inventar fällt, Wiedereinstieg am Bett', () => {
    const { s, p, events } = setup();
    p.inventory.main.slots[3] = { id: STONE, count: 12 };
    p.addXp(200);
    layBed(s, 1, 3, 3);
    s.handle({ t: 'useBlock', x: 3, y: 61, z: 2 }); // auch das Kopfteil zählt
    expect(p.spawn).toMatchObject({ x: 3.5, z: 3.5 });
    s.hurtPlayer(p, 100, 'fall');
    s.tick();
    expect(p.dead).toBe(true);
    expect(p.inventory.count(STONE)).toBe(0);
    expect(events.some((e) => e.t === 'death')).toBe(true);
    s.handle({ t: 'respawn' });
    expect([p.dead, p.x, p.z]).toEqual([false, 3.5, 3.5]);
  });

  it('Inventar behalten als Regel; Spieler gegen Spieler nur wenn erlaubt', () => {
    const { s, p } = setup();
    s.setRules({ keepInventory: true, pvp: false });
    p.inventory.main.slots[3] = { id: STONE, count: 12 };
    const q = s.addPlayer(2);
    [q.x, q.y, q.z] = [1.5, 61, 0.5];
    s.handle({ t: 'attackPlayer', player: 1 }, 2);
    expect(p.health).toBe(20);
    s.setRules({ pvp: true });
    s.handle({ t: 'attackPlayer', player: 1 }, 2);
    expect(p.health).toBeLessThan(20);
    s.hurtPlayer(p, 100, 'fall');
    run(s, 12);
    expect(p.inventory.count(STONE)).toBe(12);
  });
});

describe('Explosionen', () => {
  const holes = (blast: boolean) => {
    const { s, p, world } = setup({ blast });
    [p.x, p.z] = [3.5, 0.5];
    s.explode(0.5, 61.5, 0.5, 4, 'einem Test');
    let n = 0;
    for (let x = -6; x <= 6; x++) for (let z = -6; z <= 6; z++) for (let y = 55; y <= 60; y++) if (world.getBlock(x, y, z) === AIR) n++;
    return { n, health: p.health };
  };
  it('zerstören Blöcke nur, wenn die Regel an ist – Schaden gibt es immer', () => {
    const on = holes(true);
    const off = holes(false);
    expect(on.n).toBeGreaterThan(10);
    expect(off.n).toBe(0);
    expect(on.health).toBeLessThan(20);
    expect(off.health).toBeLessThan(20);
  });

  it('Sporling platzt neben dem Spieler, Sprengfässer lösen sich gegenseitig aus', () => {
    const { s, p } = setup({ time: NIGHT });
    const m = s.mobs.add(MobType.Sporling, 3.5, 61, 0.5);
    run(s, 160, () => (s.time = NIGHT));
    expect(s.mobs.list.has(m.id)).toBe(false);
    expect(p.health).toBeLessThan(20);

    const b = setup();
    [b.p.x, b.p.z] = [30.5, 30.5];
    for (let i = 0; i < 4; i++) b.s.setBlock(i * 2, 61, 0, BLAST_BARREL);
    b.s.objects.barrel(-2, 61, 0, 5);
    run(b.s, 160);
    for (let i = 0; i < 4; i++) expect(b.world.getBlock(i * 2, 61, 0)).not.toBe(BLAST_BARREL);
  });
});

describe('Tiere', () => {
  it('füttern, Nachwuchs, Jungtier wächst; Erfahrung und Ziel', () => {
    const { s, p } = setup();
    p.inventory.main.slots[0] = { id: WHEAT_ITEM, count: 5 };
    const a = s.mobs.add(MobType.Hornrind, 2.5, 61, 0.5);
    const b = s.mobs.add(MobType.Hornrind, 3.5, 61, 2.5);
    s.handle({ t: 'useMob', mob: a.id });
    s.handle({ t: 'useMob', mob: b.id });
    expect(p.inventory.count(WHEAT_ITEM)).toBe(3);
    run(s, 400);
    const young = [...s.mobs.list.values()].filter((m) => m.baby);
    expect(young.length).toBe(1);
    expect(p.goals.has('zucht')).toBe(true);
    young[0].age = -2;
    run(s, 4);
    expect(young[0].baby).toBe(false);
  });

  it('Scheren gibt Wolle, das Fell wächst nach dem Grasen nach', () => {
    const { s, p } = setup();
    p.inventory.main.slots[0] = { id: SHEARS, count: 1 };
    const m = s.mobs.add(MobType.Wollbock, 2.5, 61, 0.5, { variant: 0 });
    s.handle({ t: 'useMob', mob: m.id });
    expect(m.sheared).toBe(true);
    expect(s.items.size).toBeGreaterThan(0);
    run(s, 6000);
    expect(m.sheared).toBe(false);
  });

  it('Zäune halten Tiere fest, Speichern und Laden erhält sie', () => {
    const { s } = setup({ radius: 1 });
    for (let i = -3; i <= 3; i++) for (const [x, z] of [[i, -3], [i, 3], [-3, i], [3, i]]) s.setBlock(x, 61, z, OAK_FENCE);
    s.players.clear();
    const m = s.mobs.add(MobType.Pickhuhn, 0.5, 61, 0.5);
    const g = s.mobs.add(MobType.Grunzel, 1.5, 61, 1.5, { age: -5000 });
    run(s, 1500);
    for (const x of [m, g]) expect(Math.max(Math.abs(x.x - 0.5), Math.abs(x.z - 0.5))).toBeLessThan(3.2);
    const saved = JSON.parse(JSON.stringify(s.mobs.serialize()));
    const t = setup().s;
    t.mobs.load(saved);
    expect(t.mobs.serialize().map((x) => x.type).sort()).toEqual(['grunzel', 'pickhuhn']);
    expect([...t.mobs.list.values()].some((x) => x.baby)).toBe(true);
    t.mobs.load([{ type: 'gibtsnicht' }, null, { type: 'grunzel', x: 'a' }]);
    expect(t.mobs.list.size).toBe(2);
  });

  it('jede Kreatur hat Namen, Beute mit gültigen Items und passende Werte', () => {
    // Jeder Typ hat genau einen Eintrag an seiner Stelle (die Nummer steht in Nachrichten)
    expect(MOBS.map((d) => d.type)).toEqual(Object.values(MobType).filter((v) => typeof v === 'number'));
    expect(new Set(MOBS.map((d) => d.key)).size).toBe(MOBS.length);
    for (const d of MOBS) {
      expect(d.name.length).toBeGreaterThan(3);
      for (let i = 0; i < 20; i++) for (const l of d.loot(Math.random, { burning: i % 2 === 0, sheared: false, variant: 0 })) expect(getItem(l.id)).toBeTruthy();
    }
  });
});

describe('Schlafen', () => {
  it('nur nachts, nicht neben Gegnern, alle müssen liegen', () => {
    const { s, p } = setup({ time: 6000 });
    layBed(s, 1, 2, 1);
    const q = s.addPlayer(2);
    [q.x, q.y, q.z] = [4.5, 61, 3.5];
    layBed(s, 2, 4, 1);
    s.handle({ t: 'useBlock', x: 2, y: 61, z: 1 });
    expect(p.sleeping).toBeFalsy();
    s.time = NIGHT;
    const m = s.mobs.add(MobType.Moderling, 6.5, 61, 4.5);
    s.handle({ t: 'useBlock', x: 2, y: 61, z: 1 });
    expect(p.sleeping).toBeFalsy();
    s.mobs.list.delete(m.id);
    s.handle({ t: 'useBlock', x: 2, y: 61, z: 1 });
    expect(p.sleeping).toBeTruthy();
    run(s, 150);
    expect(s.isNight()).toBe(true);
    s.handle({ t: 'useBlock', x: 4, y: 61, z: 1 }, 2);
    run(s, 100);
    expect(s.isNight()).toBe(false);
    expect(p.sleeping).toBeFalsy();
  });
});

describe('Leistung', () => {
  it('40 aktive Kreaturen < 8 ms pro Tick', () => {
    const { s, p } = setup({ time: NIGHT, radius: 4 });
    for (let i = 0; i < 40; i++) s.mobs.add([MobType.Moderling, MobType.Dornling, MobType.Krabbler, MobType.Grunzel][i % 4], ((i * 7) % 50) - 25, 61, ((i * 13) % 50) - 25);
    run(s, 40, () => (p.health = 20));
    // Der schnellste von vier Blöcken zählt, weil andere Testdateien parallel rechnen
    let ms = Infinity;
    for (let b = 0; b < 4; b++) {
      const t0 = performance.now();
      run(s, 50, () => {
        p.health = 20;
        s.time = NIGHT;
      });
      ms = Math.min(ms, (performance.now() - t0) / 50);
    }
    console.log(`40 Kreaturen: ${ms.toFixed(2)} ms pro Tick`);
    expect(ms).toBeLessThan(8);
  });
});
