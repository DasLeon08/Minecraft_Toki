import { describe, expect, it } from 'vitest';
import { MobType, MOBS } from '../src/mobs/registry';
import { defs, AIR, GRASS, OAK_LOG, STONE, SUNCUP } from '../src/registry/blocks';
import { getItemByKey, GOLD_COIN, SPYGLASS } from '../src/registry/items';
import { CHAPTERS, CODEX } from '../src/sim/codexEntries';
import { codexFor, codexReward, isCodexId, knows, lootOf, steps } from '../src/sim/codex';
import type { ServerEvent } from '../src/sim/protocol';
import { Sim } from '../src/sim/Sim';
import { makeWorld } from './helpers';

function setup(mode: 'survival' | 'creative' = 'survival') {
  const { world, light } = makeWorld(3, (_x, y) => (y < 60 ? STONE : AIR));
  const s = new Sim({ world, light, time: 6000, dayLengthTicks: 24000 });
  const p = s.addPlayer(1, mode);
  [p.x, p.y, p.z, p.yaw, p.pitch] = [0.5, 60, 0.5, 0, 0];
  s.mobs.spawning = false;
  const events: ServerEvent[] = [];
  s.onEvent((e) => events.push(e));
  const run = (n: number): void => {
    for (let i = 0; i < n; i++) {
      s.codex.tick();
      s.tickCount++;
    }
  };
  return { s, p, events, run };
}

describe('Naturkundebuch', () => {
  it('Einträge sind eindeutig, vollständig und haben ein Bild', () => {
    expect(new Set(CODEX.map((e) => e.id)).size).toBe(CODEX.length);
    const keys = new Set(defs.map((d) => d?.key.split('#')[0]));
    for (const e of CODEX) {
      expect(e.name && e.text && e.hint, e.id).toBeTruthy();
      expect(e.text, e.id).not.toContain(e.hint);
      for (const b of e.blocks ?? []) expect(keys.has(`bc:${b}`), `${e.id}: ${b}`).toBe(true);
      if (e.icon) expect(getItemByKey(e.icon), `${e.id}: ${e.icon}`).toBeDefined();
      expect(e.mob !== undefined || !!e.blocks || !!e.icon || !!e.sky, e.id).toBe(true);
    }
    for (const c of CHAPTERS) expect(getItemByKey(c.icon), c.id).toBeDefined();
    // Jede echte Kreatur steht drin (Kahn und Lore sind Fahrzeuge)
    for (const m of MOBS) expect(CODEX.some((e) => e.mob === m.type), m.name).toBe(m.brain !== 'gefaehrt');
  });

  it('kurzer Blick genügt nicht, ruhiges Hinsehen schon', () => {
    const { s, p, events, run } = setup();
    s.setBlock(0, 59, -3, GRASS);
    s.setBlock(0, 60, -3, SUNCUP);
    p.pitch = -0.35;
    run(8);
    expect(p.codex.size).toBe(0);
    run(16);
    expect([...p.codex]).toEqual(['p:sonnenkelch']);
    expect(events.filter((e) => e.t === 'found')).toHaveLength(1);
  });

  it('Kreaturen zählen aus der Nähe, mit dem Fernglas auch aus der Ferne, hinter Wänden nie', () => {
    const { s, p, run } = setup();
    const m = s.mobs.add(MobType.Wollbock, 0.5, 60.4, -40.5, {});
    run(40);
    expect(p.codex.size).toBe(0);
    p.inventory.main.slots[0] = { id: SPYGLASS, count: 1 };
    run(40);
    expect(p.codex.has('k:wollbock')).toBe(true);
    s.mobs.list.delete(m.id);
    s.mobs.add(MobType.Grunzel, 0.5, 60.6, -6.5, {});
    for (let y = 60; y < 64; y++) s.setBlock(0, y, -3, OAK_LOG);
    run(40);
    expect(p.codex.has('k:grunzel')).toBe(false);
    expect(p.codex.has('p:eiche')).toBe(true);
  });

  it('wer mit einer Kreatur zu tun hat, erfährt mehr; gespeichert wird beides', () => {
    const { s, p } = setup();
    s.codex.met(p, MobType.Moosfuchs);
    expect([...p.codex]).toEqual(['k:moosfuchs', knows('k:moosfuchs')]);
    const again = s.addPlayer(2, 'survival');
    again.restore({ ...p.persist(), codex: [...p.codex, 'unsinn', 7 as never, 'k:gibtsnicht+'] });
    expect([...again.codex]).toEqual(['k:moosfuchs', 'k:moosfuchs+']);
    expect(isCodexId('k:moosfuchs+')).toBe(true);
  });

  it('volle Kapitelteile geben je eine Belohnung, im Kreativmodus keine', () => {
    for (const mode of ['survival', 'creative'] as const) {
      const { s, p, events } = setup(mode);
      const list = codexFor(99).filter((e) => e.chapter === 'gestein');
      const [a, b, c] = steps(list.length);
      for (const e of list) s.codex.find(p, e.id);
      for (const e of list) s.codex.find(p, e.id); // nochmals: ändert nichts
      const got = events.filter((e) => e.t === 'chapter');
      expect(got).toHaveLength(mode === 'survival' ? 3 : 0);
      const coins = p.inventory.main.slots.reduce((n, x) => n + (x?.id === GOLD_COIN ? x.count : 0), 0);
      expect(coins).toBe(mode === 'survival' ? 22 : 0);
      expect(p.goals.has('kapitel')).toBe(mode === 'survival');
      expect(a).toBeLessThan(b);
      expect(c).toBe(list.length);
    }
    for (const c of CHAPTERS) for (const step of [0, 1, 2]) expect(codexReward(c.id, step).items.length).toBeGreaterThan(0);
  });

  it('ältere Welten verlangen nur, was es dort gibt', () => {
    expect(codexFor(2).length).toBeLessThan(codexFor(3).length);
    expect(codexFor(2).some((e) => e.landmark || e.cave)).toBe(false);
    expect(codexFor(5).length).toBeLessThan(codexFor(6).length);
    expect(codexFor(6).length).toBe(CODEX.length);
  });

  it('Steckbrief: Beute wird aus den Spieldaten gelesen', () => {
    expect(lootOf(MOBS[MobType.Hornrind].loot)).toContain(getItemByKey('leder')!.id);
  });
});
