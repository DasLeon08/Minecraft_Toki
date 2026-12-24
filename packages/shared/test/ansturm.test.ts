import { describe, expect, it } from 'vitest';
import { AIR, GRASS, STONE, VILLAGE_STONE } from '../src/registry/blocks';
import { GOLD_COIN, VOGT_HORN } from '../src/registry/items';
import { MobType } from '../src/mobs/registry';
import type { ServerEvent } from '../src/sim/protocol';
import { raidNight, type RaidView } from '../src/sim/raids';
import { Sim } from '../src/sim/Sim';
import { makeWorld } from './helpers';

const DAY = 24000;
/** Tag, an dem das Dorf bei (8, 8) angegriffen wird. */
const raidDay = (seed: number): number => {
  for (let d = 2; d < 200; d++) if (raidNight(seed, 8, 8, d)) return d;
  throw new Error('kein Ansturm');
};

function setup(o: { fraction?: number; fame?: number; difficulty?: number } = {}) {
  const { world, light } = makeWorld(3, (x, y, z) => (x === 8 && y === 60 && z === 8 ? VILLAGE_STONE[1] : y < 59 ? STONE : y === 59 ? GRASS : AIR));
  const time = Math.round(DAY * (raidDay(7) + (o.fraction ?? 0.6)));
  const s = new Sim({ world, light, time, dayLengthTicks: DAY, seed: 7, rules: { difficulty: (o.difficulty ?? 2) as 2 } });
  s.mobs.spawning = false;
  const p = s.addPlayer(1, 'survival');
  [p.x, p.y, p.z] = [12.5, 60, 8.5];
  p.fame.set('8,8', o.fame ?? 5);
  const settler = s.mobs.add(MobType.Siedler, 4.5, 60, 4.5, { home: [4, 60, 4], village: [8, 8] });
  const events: ServerEvent[] = [];
  s.onEvent((e) => events.push(e));
  const run = (n: number): void => {
    for (let i = 0; i < n; i++) s.tick();
  };
  /** Zeit läuft im Test schneller, damit eine Nacht nicht endet: nur Uhr zurückdrehen. */
  const hold = (n: number): void => {
    for (let i = 0; i < n; i++) {
      s.tick();
      s.time = time;
      p.health = 20;
    }
  };
  const raiders = () => [...s.mobs.list.values()].filter((m) => m.raid && m.dying === 0);
  const view = (): RaidView | null => (events.filter((e) => e.t === 'raid').at(-1) as { raid: RaidView | null } | undefined)?.raid ?? null;
  const said = (t: string): boolean => events.some((e) => e.t === 'notice' && e.text.includes(t));
  const slay = (): void => {
    for (const m of raiders()) {
      m.hurtTime = 0;
      s.mobs.hurt(m, 500, p);
    }
  };
  return { s, p, world, settler, events, run, hold, raiders, view, said, slay };
}

/** Ein paar Sekunden warten: Dorfsteine werden beim Durchsehen der geladenen Spalten gefunden. */
const known = (t: ReturnType<typeof setup>): void => {
  t.hold(120);
  expect(t.s.villageStones()).toEqual([[8, 60, 8]]);
};

describe('Nachtansturm', () => {
  it('kommt nur manchmal, nie in den ersten Nächten', () => {
    let n = 0;
    for (let d = 0; d < 1000; d++) if (raidNight(3, 100, -40, d)) n++;
    expect(n).toBeGreaterThan(140);
    expect(n).toBeLessThan(260);
    expect(raidNight(3, 100, -40, 0) || raidNight(3, 100, -40, 1)).toBe(false);
  });

  it('warnt am Abend und beginnt in der Nacht, aber nur für Bekannte und nicht bei «Friedlich»', () => {
    const dusk = setup({ fraction: 0.42 });
    known(dusk);
    expect(dusk.said('verriegeln ihre Türen')).toBe(true);
    expect(dusk.s.raids.active).toBeNull();
    const night = setup();
    known(night);
    expect(night.s.raids.active?.phase).toBe('warnung');
    expect(night.settler.panic).toBeGreaterThan(1000);
    const stranger = setup({ fame: 0 });
    known(stranger);
    expect(stranger.s.raids.active).toBeNull();
    const calm = setup({ difficulty: 0 });
    known(calm);
    expect(calm.s.raids.active).toBeNull();
  });

  it('drei Wellen, die letzte mit dem Nachtvogt; am Ende gibt es Münzen, Ansehen und das Ziel', () => {
    const t = setup();
    known(t);
    const types: Set<number>[] = [];
    for (let w = 1; w <= 3; w++) {
      t.hold(300);
      expect(t.s.raids.active?.wave).toBe(w);
      expect(t.raiders().length).toBeGreaterThan(3);
      expect(t.view()).toMatchObject({ wave: w, waves: 3, phase: 'welle', left: t.raiders().length });
      types.push(new Set(t.raiders().map((m) => m.def.type)));
      t.slay();
      t.hold(30);
      if (w < 3) expect(t.s.raids.active?.phase).toBe('pause');
    }
    expect(types[1].has(MobType.Schattling)).toBe(true);
    expect(types[2].has(MobType.Nachtvogt)).toBe(true);
    expect(t.s.raids.active).toBeNull();
    expect(t.view()).toBeNull();
    expect(t.said('ist gerettet')).toBe(true);
    expect(t.p.inventory.count(GOLD_COIN)).toBeGreaterThanOrEqual(14);
    expect(t.p.fame.get('8,8')).toBe(11);
    expect(t.p.goals.has('ansturm')).toBe(true);
    expect(t.settler.panic).toBeLessThan(5);
    expect(t.s.itemSnapshots().some((i) => i.item.id === VOGT_HORN)).toBe(true);
    // Dieselbe Nacht greift niemand noch einmal an
    t.hold(300);
    expect(t.s.raids.active).toBeNull();
  });

  it('wer niemanden aufhält, verliert: Die Angreifer erreichen den Stein, der Mut schwindet', () => {
    const t = setup();
    known(t);
    t.p.x = 48; // zuschauen aus der Ferne
    let reached = false;
    let arrived = 0;
    let lost = 0;
    for (let i = 0; i < 60 && t.s.raids.active; i++) {
      t.hold(100);
      if (t.raiders().some((m) => Math.hypot(m.x - 8.5, m.z - 8.5) < 4)) reached = true;
      if (reached && !arrived) arrived = i;
      lost = i;
    }
    // Selbst ohne Gegenwehr bleibt nach der Ankunft mindestens eine halbe Minute
    expect((lost - arrived) * 5).toBeGreaterThan(30);
    expect(reached).toBe(true);
    expect(t.s.raids.active).toBeNull();
    expect(t.said('ist verstummt')).toBe(true);
    expect(t.p.fame.get('8,8')).toBe(3);
    expect(t.raiders()).toHaveLength(0);
    expect(t.settler.dying).toBe(0); // Siedler bleiben am Leben
    expect(t.settler.panic).toBeGreaterThan(1000);
  });

  it('mit dem Morgen fliehen die Angreifer', () => {
    const t = setup({ fraction: 0.74 });
    known(t);
    t.hold(300);
    expect(t.raiders().length).toBeGreaterThan(0);
    t.s.time = Math.ceil(t.s.time / DAY) * DAY + 800;
    t.run(12);
    expect(t.s.raids.active).toBeNull();
    expect(t.said('erste Licht')).toBe(true);
    expect(t.p.fame.get('8,8')).toBe(8);
  });

  it('gehen alle weg, verläuft sich der Ansturm ohne Folgen', () => {
    const t = setup();
    known(t);
    t.hold(300);
    t.p.x = 400;
    t.hold(1000);
    expect(t.s.raids.active).toBeNull();
    expect(t.p.fame.get('8,8')).toBe(5);
    expect(t.view()).toBeNull();
  });

  it('das Horn vertreibt Gegner, braucht Pause und fordert nachts im Dorf einen Ansturm heraus', () => {
    const t = setup({ fame: 0 });
    known(t);
    t.p.inventory.main.slots[0] = { id: VOGT_HORN, count: 1 };
    // Ausserhalb des Dorfs: Gegner fliehen
    t.p.x = 51;
    const m = t.s.mobs.add(MobType.Moderling, 48, 60, 8.5, { persistent: true });
    t.s.handle({ t: 'throwItem' }, 1);
    expect(m.panic).toBeGreaterThan(100);
    const d0 = Math.abs(m.x - t.p.x);
    t.hold(60);
    expect(Math.abs(m.x - t.p.x)).toBeGreaterThan(d0 + 2);
    t.s.handle({ t: 'throwItem' }, 1);
    expect(t.said('fehlt noch die Luft')).toBe(true);
    // Im Dorf
    t.p.x = 12;
    t.p.hornAt = -10000;
    t.s.handle({ t: 'throwItem' }, 1);
    expect(t.s.raids.active?.phase).toBe('warnung');
  });

  it('der Nachtvogt treibt die anderen an, Schattlinge weichen aus', () => {
    const t = setup({ fame: 0 });
    known(t);
    const boss = t.s.mobs.add(MobType.Nachtvogt, 16.5, 60, 8.5, { persistent: true });
    const other = t.s.mobs.add(MobType.Moderling, 18.5, 60, 10.5, { persistent: true, health: 8 });
    t.hold(80);
    expect(boss.special).toBeGreaterThan(0);
    expect(other.health).toBeGreaterThan(8);
    expect(t.events.some((e) => e.t === 'sound' && e.name === 'horn')).toBe(true);
    t.s.mobs.list.clear();
    const shade = t.s.mobs.add(MobType.Schattling, 14.5, 60, 8.5, { persistent: true });
    let dodged = false;
    for (let i = 0; i < 200 && !dodged; i++) {
      t.hold(1);
      if (shade.special > 30) dodged = true;
    }
    expect(dodged).toBe(true);
  });
});
