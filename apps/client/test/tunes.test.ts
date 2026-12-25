import { describe, expect, it } from 'vitest';
import { decodeTune, TEMPO_TICKS, TUNE_BAR, TUNES, tuneStep } from '@blockcraft/shared';
import { TunePlayer } from '../src/audio/TunePlayer';

/** Spielt eine Melodie mit festem Bildabstand und liefert, wann welcher Ton erklingt. */
function play(tune: string, frame: number, pauseAt = -1): { at: number; row: number }[] {
  let now = 100;
  const heard: { at: number; row: number }[] = [];
  const p = new TunePlayer({ chime: (_v, row, delay) => heard.push({ at: now + delay - 100, row }) }, () => now);
  p.update(0);
  p.start('x', tune, null);
  for (let i = 0; now < 125; i++) {
    now += i === pauseAt ? 5 : frame;
    p.update(Math.min(0.25, frame));
  }
  return heard;
}

describe('Spieldose im Takt', () => {
  const { tune } = TUNES[1];
  const t = decodeTune(tune);
  const seconds = TEMPO_TICKS[t.tempo] / 20;
  const expected = Array.from({ length: t.bars * TUNE_BAR }, (_, i) => tuneStep(t, i).map(([, row]) => ({ at: i * seconds, row }))).flat();

  it('spielt bei 60 und bei nur 3 Bildern pro Sekunde jeden Ton zur rechten Zeit', () => {
    for (const fps of [60, 20, 8, 3]) {
      const heard = play(tune, 1 / fps);
      expect(heard.length, `${fps} Bilder/s`).toBe(expected.length);
      // Nur ganz am Anfang darf ein Ton um einen Bildabstand zu spät kommen
      heard.forEach((h, i) => {
        expect(h.row).toBe(expected[i].row);
        expect(Math.abs(h.at - expected[i].at), `${fps} Bilder/s, Ton ${i}`).toBeLessThan(expected[i].at < 1 ? 1 / fps + 0.02 : 0.03);
      });
    }
  });

  it('holt nach einer Pause des Spiels nicht alles auf einmal nach', () => {
    const heard = play(tune, 1 / 30, 60);
    expect(heard.length).toBe(expected.length);
    const burst = heard.filter((h) => h.at > 6.9 && h.at < 7.1).length;
    expect(burst).toBeLessThan(6);
  });
});
