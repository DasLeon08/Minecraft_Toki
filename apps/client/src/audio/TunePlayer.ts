/** Spielt gestanzte Melodien: mehrere Spieldosen in der Welt oder das Vorhören im Stanzfenster. */
import { decodeTune, TEMPO_TICKS, TICKS_PER_SECOND, TUNE_BAR, tuneStep, type Tune } from '@blockcraft/shared';
import type { Sound } from './Sound';

/** So weit voraus werden Töne eingeplant, damit Ruckler im Bild nicht zu hören sind (Sekunden); auf langsamen Geräten mehr. */
const AHEAD = 0.14;
const AHEAD_MAX = 1.2;
/** Längere Lücken sind keine Ruckler, sondern eine Pause des Spiels. */
const GAP = 1.5;

interface Playing {
  tune: Tune;
  pos: [number, number, number] | null;
  /** Gespielte Zeit in Sekunden und der nächste einzuplanende Schritt. */
  t: number;
  step: number;
  seconds: number;
}

export class TunePlayer {
  private readonly list = new Map<string, Playing>();
  /** Ein Schritt mit Tönen ist dran (Noten steigen auf). */
  onStep: ((pos: [number, number, number], rows: number[]) => void) | null = null;

  private last = 0;
  /** Längster Bildabstand der letzten Zeit. */
  private slow = 0;

  constructor(
    private readonly sound: Pick<Sound, 'chime'>,
    private readonly clock: () => number = () => performance.now() / 1000,
  ) {}

  start(key: string, tune: Tune | string, pos: [number, number, number] | null): void {
    const t = typeof tune === 'string' ? decodeTune(tune) : tune;
    this.list.set(key, { tune: t, pos, t: 0, step: 0, seconds: TEMPO_TICKS[t.tempo] / TICKS_PER_SECOND });
  }

  stop(key: string): void {
    this.list.delete(key);
  }

  stopAll(): void {
    this.list.clear();
  }

  /** `dt` ist auf kurze Schritte begrenzt; für den Takt zählt die wirklich vergangene Zeit. */
  update(dt: number): void {
    const now = this.clock();
    const real = now - this.last;
    this.last = now;
    const passed = real < GAP ? real : dt;
    this.slow = Math.max(passed, this.slow * 0.92);
    const ahead = Math.min(AHEAD_MAX, Math.max(AHEAD, this.slow * 2.2));
    for (const [key, p] of this.list) {
      p.t += passed;
      const total = p.tune.bars * TUNE_BAR;
      while (p.step < total && p.t + ahead >= p.step * p.seconds) {
        const notes = tuneStep(p.tune, p.step);
        const when = p.step * p.seconds - p.t;
        // Nach einem langen Ruckler nicht alles Verpasste auf einmal nachholen
        if (notes.length && when > -Math.max(0.2, this.slow * 1.1)) {
          for (const [voice, row] of notes) this.sound.chime(voice, row, Math.max(0, when), ...(p.pos ?? []));
          if (p.pos) this.onStep?.(p.pos, notes.map((n) => n[1]));
        }
        p.step++;
      }
      if (p.t > total * p.seconds + 0.4) this.list.delete(key);
    }
  }

  /** Laufender Schritt (für den Zeiger im Stanzfenster), −1 = still. */
  stepOf(key: string): number {
    const p = this.list.get(key);
    return p ? Math.floor(p.t / p.seconds) : -1;
  }

  /** Klingende Spieldosen mit ihrem Takt (ganze Zahl = Schlag). */
  beats(): { x: number; y: number; z: number; beat: number }[] {
    const out: { x: number; y: number; z: number; beat: number }[] = [];
    for (const p of this.list.values()) if (p.pos) out.push({ x: p.pos[0], y: p.pos[1], z: p.pos[2], beat: p.t / p.seconds / 4 });
    return out;
  }
}
