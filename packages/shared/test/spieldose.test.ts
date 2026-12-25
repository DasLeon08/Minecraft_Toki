import { describe, expect, it } from 'vitest';
import { peddlerTrades } from '../src/mobs/peddler';
import { AIR, LEVER, STONE } from '../src/registry/blocks';
import { MUSIC_BOX } from '../src/registry/blocksNacht';
import { NOTE_ROLL, PAPER } from '../src/registry/items';
import { decodeColumnFull, encodeColumn } from '../src/storage/columnCodec';
import { cleanStack, Container, sameItem } from '../src/sim/inventory';
import { fillLoot } from '../src/sim/loot';
import { WINDINGS } from '../src/sim/musicbox';
import type { ServerEvent } from '../src/sim/protocol';
import { Sim } from '../src/sim/Sim';
import { decodeTune, emptyTune, encodeTune, isTune, ROW_SEMITONES, TEMPO_TICKS, tuneIsEmpty, tuneName, TUNE_BAR, TUNE_CELLS, TUNE_ROWS, TUNES, tuneStep, tuneTicks } from '../src/sim/tunes';
import { makeWorld } from './helpers';

const SONG = TUNES[0].tune;

function setup() {
  const { world, light } = makeWorld(1, (_x, y) => (y < 60 ? STONE : AIR));
  const s = new Sim({ world, light, time: 6000, dayLengthTicks: 24000, seed: 5 });
  s.mobs.spawning = false;
  const p = s.addPlayer(1, 'survival');
  [p.x, p.y, p.z, p.onGround] = [8.5, 60, 8.5, true];
  s.setBlock(8, 60, 10, MUSIC_BOX[0]);
  const events: ServerEvent[] = [];
  s.onEvent((e) => events.push(e));
  const use = (): void => s.handle({ t: 'useBlock', x: 8, y: 60, z: 10 }, 1);
  const starts = (): number => events.filter((e) => e.t === 'tune' && e.tune).length;
  const run = (n: number): void => {
    for (let i = 0; i < n; i++) s.tick();
  };
  return { s, p, world, events, use, starts, run };
}

describe('Melodien', () => {
  it('jede Melodie übersteht Text und zurück, kurze bleiben kurz', () => {
    const t = emptyTune();
    t.cells = Uint8Array.from({ length: TUNE_CELLS }, (_, i) => (i * 5 + (i >> 4)) % 4);
    [t.tempo, t.bars] = [4, 3];
    expect(decodeTune(encodeTune(t))).toEqual(t);
    expect(encodeTune(t).length).toBeLessThanOrEqual(257);
    expect(tuneIsEmpty(decodeTune(encodeTune(emptyTune())))).toBe(true);
    const one = emptyTune();
    one.cells[3] = 2;
    expect(encodeTune(one).length).toBeLessThan(5);
  });

  it('fremde Daten werden abgelehnt', () => {
    for (const bad of [undefined, null, 7, '', '!', 'A'.repeat(258), 'zAAA', 'Ä']) expect(isTune(bad), String(bad)).toBe(false);
    expect(cleanStack({ id: NOTE_ROLL, count: 1, tune: '???' })).toEqual({ id: NOTE_ROLL, count: 1 });
    expect(cleanStack({ id: PAPER, count: 1, tune: SONG })).toEqual({ id: PAPER, count: 1 });
    expect(cleanStack({ id: NOTE_ROLL, count: 1, tune: SONG })).toEqual({ id: NOTE_ROLL, count: 1, tune: SONG });
    expect(sameItem({ id: NOTE_ROLL, count: 1, tune: SONG }, { id: NOTE_ROLL, count: 1 })).toBe(false);
  });

  it('die mitgelieferten Melodien klingen: verschieden, dicht genug, auf den Schlägen ohne Reibung', () => {
    expect(new Set(TUNES.map((t) => t.tune)).size).toBe(TUNES.length);
    for (const { name, tune } of TUNES) {
      const t = decodeTune(tune);
      expect(tuneName(tune)).toBe(name);
      const steps = t.bars * TUNE_BAR;
      let sounding = 0;
      for (let i = 0; i < steps; i++) {
        const notes = tuneStep(t, i).filter(([v]) => v < 3);
        if (tuneStep(t, i).length) sounding++;
        if (i % 4 || notes.length < 2) continue;
        // Keine Halbtöne und kein Tritonus zwischen Tönen, die auf einem Schlag zusammenfallen
        for (const [, a] of notes) for (const [, b] of notes) expect([1, 6, 11], `${name} Schritt ${i}`).not.toContain(Math.abs(ROW_SEMITONES[a] - ROW_SEMITONES[b]) % 12);
      }
      expect(sounding / steps, name).toBeGreaterThan(0.35);
      // Nach dem Ende ist nichts versteckt
      expect(t.cells.slice(steps * TUNE_ROWS).some((c) => c), name).toBe(false);
    }
    // Im Grubenlied beginnt die Melodie auf der Eins (A mit dem Kamm), auch wenn der Bass dasselbe Loch wollte
    expect(tuneStep(decodeTune(TUNES[1].tune), 0)).toContainEqual([1, 5]);
    expect(tuneName(encodeTune({ ...emptyTune(), cells: new Uint8Array(TUNE_CELLS).fill(1) }))).toBe('Eigene Melodie');
  });
});

describe('Spieldose', () => {
  it('Rolle einlegen spielt, Rechtsklick hält an und startet, schleichend kommt sie heraus', () => {
    const { p, world, events, use, starts } = setup();
    use();
    expect(events.at(-1)).toMatchObject({ t: 'notice' });
    p.inventory.main.slots[0] = { id: NOTE_ROLL, count: 2, tune: SONG };
    use();
    expect(world.getBlock(8, 60, 10)).toBe(MUSIC_BOX[4]);
    expect(events.filter((e) => e.t === 'tune')).toEqual([{ t: 'tune', x: 8, y: 60, z: 10, tune: SONG }]);
    expect(p.inventory.count(NOTE_ROLL)).toBe(1);
    expect(p.goals.has('melodie')).toBe(true);
    p.inventory.main.slots[0] = null;
    use();
    expect(world.getBlock(8, 60, 10)).toBe(MUSIC_BOX[0]);
    expect(events.filter((e) => e.t === 'tune').at(-1)).toMatchObject({ tune: '' });
    use();
    expect(starts()).toBe(2);
    p.sneaking = true;
    use();
    expect(world.getBlock(8, 60, 10)).toBe(MUSIC_BOX[0]);
    expect(p.inventory.main.slots.find((i) => i?.id === NOTE_ROLL)).toEqual({ id: NOTE_ROLL, count: 1, tune: SONG });
  });

  it('meldet jeden Durchgang, läuft ab, und mit Signal endlos', () => {
    const { s, p, world, use, starts, run } = setup();
    p.inventory.main.slots[0] = { id: NOTE_ROLL, count: 1, tune: SONG };
    use();
    const ticks = tuneTicks(decodeTune(SONG));
    expect(ticks).toBe(4 * TUNE_BAR * TEMPO_TICKS[2]);
    run(ticks * WINDINGS - 2);
    expect(starts()).toBe(WINDINGS);
    expect(s.boxes.isPlaying(8, 60, 10)).toBe(true);
    run(4);
    expect(s.boxes.isPlaying(8, 60, 10)).toBe(false);
    expect(world.getBlock(8, 60, 10)).toBe(MUSIC_BOX[0]);
    // Hebel an: beginnt von vorn und hört nicht mehr auf
    s.setBlock(9, 60, 10, LEVER[4]);
    s.handle({ t: 'useBlock', x: 9, y: 60, z: 10 }, 1);
    run(4);
    expect(s.boxes.isPlaying(8, 60, 10)).toBe(true);
    run(ticks * (WINDINGS + 2));
    expect(s.boxes.isPlaying(8, 60, 10)).toBe(true);
    s.handle({ t: 'useBlock', x: 9, y: 60, z: 10 }, 1);
    run(4);
    expect(s.boxes.isPlaying(8, 60, 10)).toBe(false);
  });

  it('hört auf, wenn sie abgebaut oder die Rolle herausgeschlagen wird', () => {
    for (const how of ['knock', 'weg'] as const) {
      const { s, p, events, use, run } = setup();
      p.inventory.main.slots[0] = { id: NOTE_ROLL, count: 1, tune: SONG };
      use();
      if (how === 'knock') s.handle({ t: 'knock', x: 8, y: 60, z: 10 }, 1);
      else s.setBlock(8, 60, 10, AIR);
      run(2);
      expect(s.boxes.isPlaying(8, 60, 10), how).toBe(false);
      expect(events.filter((e) => e.t === 'tune').at(-1), how).toMatchObject({ tune: '' });
    }
  });

  it('spielt nach dem Laden weiter, die Melodie steht im Spielstand', () => {
    const { s, p, world, use, run } = setup();
    p.inventory.main.slots[0] = { id: NOTE_ROLL, count: 1, tune: SONG };
    use();
    expect(decodeColumnFull(encodeColumn(world.getColumn(0, 0)!)).blockEntities.find((e) => e.type === 'spieldose')!.items[0]).toMatchObject({ tune: SONG });
    const fresh = new Sim({ world, light: s.light, time: 6000, dayLengthTicks: 24000, seed: 5 });
    fresh.mobs.spawning = false;
    const q = fresh.addPlayer(2, 'survival');
    [q.x, q.y, q.z] = [8.5, 60, 8.5];
    expect(fresh.boxes.isPlaying(8, 60, 10)).toBe(false);
    for (let i = 0; i < 45; i++) fresh.tick();
    expect(fresh.boxes.isPlaying(8, 60, 10)).toBe(true);
    run(1);
  });

  it('stanzen: ein Stück aus dem Stapel, Unsinn bleibt ohne Folgen, leer wird sie wieder glatt', () => {
    const { s, p } = setup();
    p.inventory.main.slots[2] = { id: NOTE_ROLL, count: 3 };
    p.inventory.main.slots[3] = { id: PAPER, count: 1 };
    const punch = (slot: number, tune: string): void => s.handle({ t: 'punch', slot, tune }, 1);
    for (const [slot, tune] of [[2, '???'], [3, SONG], [-1, SONG], [99, SONG], [1.5, SONG]] as const) punch(slot, tune);
    expect(p.inventory.main.slots[2]).toEqual({ id: NOTE_ROLL, count: 3 });
    punch(2, SONG);
    expect(p.inventory.main.slots[2]).toEqual({ id: NOTE_ROLL, count: 2 });
    const i = p.inventory.main.slots.findIndex((x) => x?.tune);
    punch(i, encodeTune(emptyTune()));
    expect(p.inventory.main.slots[i]).toEqual({ id: NOTE_ROLL, count: 1 });
  });
});

describe('Rollen finden', () => {
  it('Truhen und der Wanderkrämer führen fertige Melodien', () => {
    const names = new Set<string>();
    for (let i = 0; i < 400; i++) {
      const c = new Container(27);
      fillLoot(c, i, i * 3, 60, -i, 'huette');
      for (const s of c.slots) if (s?.id === NOTE_ROLL) names.add(tuneName(s.tune));
    }
    expect(names.size).toBe(TUNES.length);
    expect(names.has('Eigene Melodie')).toBe(false);
    const sold = new Set(Array.from({ length: 12 }, (_, day) => peddlerTrades(7, day).find((o) => o.result.id === NOTE_ROLL)!.result.tune));
    expect(sold.size).toBe(TUNES.length);
  });
});
