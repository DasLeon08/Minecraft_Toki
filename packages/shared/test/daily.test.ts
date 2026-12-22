import { describe, expect, it } from 'vitest';
import { STONE } from '../src/registry/blocks';
import { getItemByKey } from '../src/registry/items';
import { createGenerator } from '../src/gen/terrain';
import { DAILY_TICKS, dailyDay, dailyIcon, DailyRun, dailySeed, dailyTasks } from '../src/sim/daily';
import { Sim } from '../src/sim/Sim';
import { makeWorld } from './helpers';

function setup() {
  const { world, light } = makeWorld(1, (_x, y) => (y <= 60 ? STONE : 0));
  const s = new Sim({ world, light, time: 1000, dayLengthTicks: 24000, mode: 'survival', spawnMobs: false });
  const p = s.addPlayer(1, 'survival');
  [p.x, p.y, p.z] = [0.5, 61, 0.5];
  return { s, p };
}

describe('Tagesaufgabe', () => {
  it('wechselt um Mitternacht UTC und ist für alle gleich', () => {
    const before = dailyDay(Date.UTC(2027, 0, 5, 23, 59, 59, 999));
    const after = dailyDay(Date.UTC(2027, 0, 6, 0, 0, 0));
    expect(after).toBe(before + 1);
    expect(dailySeed(before)).toBe(dailySeed(before));
    expect(new Set(Array.from({ length: 200 }, (_, i) => dailySeed(before + i))).size).toBe(200);
    expect(dailyTasks(before).map((t) => t.id)).toEqual(dailyTasks(before).map((t) => t.id));
    const seen = new Set<string>();
    for (let d = 0; d < 80; d++) {
      const t = dailyTasks(before + d);
      expect(new Set(t.map((x) => x.id)).size).toBe(3);
      for (const x of t) {
        seen.add(x.id);
        expect(dailyIcon(x), x.icon).toBeGreaterThan(0);
      }
    }
    expect(seen.size).toBe(13); // jede Aufgabe kommt vor
  });

  it('der Startpunkt liegt immer an Land', () => {
    for (let d = 20800; d < 20812; d++) expect(createGenerator(dailySeed(d)).findSpawn().y).toBeGreaterThan(62);
  });

  it('jede Aufgabe ist erfüllbar und zählt einmal; Tod oder Zeitablauf beenden den Lauf', () => {
    const { p } = setup();
    const seen = new Map<string, number>();
    for (let d = 0; d < 120 && seen.size < 13; d++) for (const t of dailyTasks(d)) seen.set(t.id, d);
    for (const [id, day] of seen) {
      const { p: q } = setup();
      const run = new DailyRun(day, { x: 0, z: 0 });
      const t = run.tasks.find((x) => x.id === id)!;
      expect(t.done(q, { x: 0, z: 0 }), id).toBe(false);
      // Alles erfüllen, was es gibt
      for (const k of ['eichenstamm', 'bruchstein', 'fackel', 'eichenbretter', 'kohle', 'kupferbarren', 'goldbarren', 'runenkristall']) q.inventory.add({ id: getItemByKey(k)!.id, count: 64 });
      q.goals.add('schmelze').add('eisen');
      [q.kills, q.y, q.x] = [4, 12, 400];
      expect(run.tick(q).length, id).toBe(3);
      const points = run.points;
      for (let i = 0; i < 30; i++) expect(run.tick(q)).toEqual([]);
      expect(run.points).toBe(points);
      q.dead = true;
      run.tick(q);
      expect(run.over).toBe(true);
      expect(run.points).toBe(points);
    }
    const run = new DailyRun(5, { x: 0, z: 0 });
    for (let i = 0; i < DAILY_TICKS; i++) run.tick(p);
    expect(run.over).toBe(true);
  });
});
