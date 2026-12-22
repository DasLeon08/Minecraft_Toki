import { describe, expect, it } from 'vitest';
import { AIR, BRICKS, CHEST, OAK_PLANKS, STONE, TORCH } from '../src/registry/blocks';
import { createGenerator } from '../src/gen/terrain';
import { applyDiff, encodeDiff } from '../src/storage/columnDiff';
import { fromBase64, packWorld, toBase64, unpackWorld } from '../src/storage/worldPack';
import { MobType } from '../src/mobs/registry';
import { Sim } from '../src/sim/Sim';
import { makeWorld } from './helpers';

const at = (x: number, y: number, z: number) => (y << 8) | (z << 4) | x;

describe('Welt-Sicherung', () => {
  const gen = createGenerator(4242, 3);

  it('Unterschied zur Landschaft: verlustfrei und winzig', () => {
    const base = gen.generateColumn(3, -2);
    const now = base.slice();
    for (let y = 90; y < 95; y++) for (let x = 2; x < 9; x++) for (let z = 2; z < 9; z++) now[at(x, y, z)] = x === 2 || z === 2 || x === 8 || z === 8 ? OAK_PLANKS : AIR;
    now[at(5, 90, 5)] = CHEST;
    now[at(6, 91, 5)] = TORCH;
    for (let y = 5; y < 30; y++) now[at(12, y, 12)] = AIR;
    const chest = [{ i: at(5, 90, 5), type: 'chest' as const, items: [{ id: BRICKS, count: 12 }, null] }];
    const diff = encodeDiff(base, now, chest);
    expect(diff.length).toBeLessThan(700);
    const again = gen.generateColumn(3, -2);
    expect(applyDiff(again, diff)).toEqual(chest);
    expect(again).toEqual(now);
    // Ohne Änderung bleibt fast nichts übrig
    expect(encodeDiff(base, base).length).toBe(1);
  });

  it('zufällige Änderungen überstehen den Weg hin und zurück', () => {
    const base = gen.generateColumn(0, 0);
    const now = base.slice();
    let s = 1;
    const rnd = (n: number) => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) % n;
    for (let i = 0; i < 4000; i++) now[rnd(65536)] = [AIR, STONE, BRICKS, 512 + rnd(60)][rnd(4)];
    const out = gen.generateColumn(0, 0);
    applyDiff(out, encodeDiff(base, now));
    expect(out).toEqual(now);
  });

  it('ganze Welt als Text: Kopf und Spalten bleiben gleich, kaputte Daten werden abgelehnt', () => {
    const columns = Array.from({ length: 40 }, (_, i) => {
      const base = gen.generateColumn(i, 5);
      const now = base.slice();
      for (let k = 0; k < 200; k++) now[at(k % 16, 80 + (k >> 4), i % 16)] = BRICKS;
      return { cx: i - 20, cz: 5 - i, diff: encodeDiff(base, now) };
    });
    const head = { meta: { id: 'w1', name: 'Übung «ß»', seed: 7 }, mobs: [{ type: 'wollbock' }] };
    const text = packWorld(head, columns);
    expect(text.length).toBeLessThan(4000);
    const back = unpackWorld<typeof head>(text);
    expect(back.head).toEqual(head);
    expect(back.columns).toEqual(columns);
    expect(() => unpackWorld('Unsinn!')).toThrow();
    expect(() => unpackWorld(text.slice(0, text.length >> 1))).toThrow();
    expect(() => applyDiff(new Uint16Array(65536), new Uint8Array([1, 255, 255, 255, 255, 15, 5, 1]))).toThrow();
  });

  it('Base64 entspricht dem üblichen Format', () => {
    for (let n = 0; n < 70; n++) {
      const data = Uint8Array.from({ length: n }, (_, i) => (i * 37 + n) & 255);
      expect(toBase64(data)).toBe(Buffer.from(data).toString('base64'));
      expect(fromBase64(toBase64(data))).toEqual(data);
    }
  });
});

describe('Punkte und Tage', () => {
  const setup = (difficulty: 0 | 2 = 2) => {
    const { world, light } = makeWorld(1, (_x, y) => (y < 60 ? STONE : AIR));
    const s = new Sim({ world, light, time: 1000, dayLengthTicks: 400, mode: 'survival', seed: 1, spawnMobs: false, rules: { difficulty } });
    const p = s.addPlayer(1);
    [p.x, p.y, p.z] = [0.5, 60, 0.5];
    return { s, p };
  };
  const run = (s: Sim, n: number) => {
    for (let i = 0; i < n; i++) s.tick();
  };

  it('Erfahrung und Ziele geben Punkte, Tage zählen ab Beginn des Lebens', () => {
    const { s, p } = setup();
    p.addXp(30);
    s.goal(p, 'holz');
    run(s, 840);
    expect(p.snapshot()).toMatchObject({ score: 55, days: 2, ranked: true });
    // Speichern und Laden behält beides
    const q = setup();
    q.s.time = s.time;
    q.p.restore(JSON.parse(JSON.stringify(p.persist())));
    run(q.s, 20);
    expect(q.p.snapshot()).toMatchObject({ score: 55, days: 2 });
    // Ein neues Leben beginnt bei null
    s.hurtPlayer(p, 100, 'fall');
    run(s, 1);
    expect(p.snapshot().score).toBe(55);
    s.handle({ t: 'respawn' });
    run(s, 20);
    expect(p.snapshot()).toMatchObject({ score: 0, days: 0 });
  });

  it('Friedlich zählt keine Tage, Kreativ schliesst die Bestenliste aus', () => {
    const { s, p } = setup(0);
    run(s, 900);
    expect(p.days).toBe(0);
    s.setRules({ difficulty: 2 });
    run(s, 440);
    expect(p.days).toBe(1);
    s.handle({ t: 'setMode', mode: 'creative' });
    s.handle({ t: 'setMode', mode: 'survival' });
    expect(p.snapshot().ranked).toBe(false);
    expect(s.mobs.add(MobType.Grunzel, 3, 60, 3)).toBeTruthy();
  });
});
