/**
 * Finger-Gesten im Spielfeld: ziehen = umschauen, tippen = benutzen oder zuschlagen,
 * halten = abbauen (bzw. essen, Bogen spannen, Schild heben). Ohne Bezug zum Browser, damit sie sich testen lassen.
 */

/** Ab diesem Weg (CSS-Pixel) ist es Umschauen statt Tippen. */
const SLOP = 11;
/** Ab dieser Dauer (ms) gilt Halten. */
export const HOLD_MS = 230;
/** Ein Finger dreht die Kamera je Pixel stärker als eine Maus. */
const LOOK = 2.6;

export interface TouchTarget {
  /** Kamera drehen (Maus-Pixel). */
  look(dx: number, dy: number): void;
  /** Kurz getippt an Bildstelle (−1 … 1). */
  tap(x: number, y: number): void;
  /** Halten beginnt bzw. endet; `x`/`y` folgen dem Finger. */
  hold(on: boolean, x: number, y: number): void;
  /** Finger bewegt sich beim Halten. */
  aim(x: number, y: number): void;
}

type Phase = 'neu' | 'schauen' | 'halten';

/** Verfolgt den Finger, der umschaut und handelt. Ein zweiter Finger im Feld schaut nur mit um. */
export class TouchGestures {
  private id: number | null = null;
  private phase: Phase = 'neu';
  private startX = 0;
  private startY = 0;
  private x = 0;
  private y = 0;
  private since = 0;
  /** Die Zeit fürs Halten war beim letzten Bild schon um. */
  private ripe = false;

  constructor(
    private readonly target: TouchTarget,
    /** Rechnet Bildschirm-Pixel in −1 … 1 um. */
    private readonly toView: (x: number, y: number) => { x: number; y: number },
  ) {}

  get active(): boolean {
    return this.id !== null;
  }

  start(id: number, x: number, y: number, now: number): void {
    if (this.id !== null) return;
    this.id = id;
    this.phase = 'neu';
    this.startX = this.x = x;
    this.startY = this.y = y;
    this.since = now;
    this.ripe = false;
  }

  move(id: number, x: number, y: number): void {
    if (id !== this.id) return;
    const dx = x - this.x;
    const dy = y - this.y;
    this.x = x;
    this.y = y;
    if (this.phase === 'neu') {
      if (Math.hypot(x - this.startX, y - this.startY) < SLOP) return;
      this.phase = 'schauen';
      // Der bis hier aufgelaufene Weg zählt nicht, sonst ruckt das Bild
      return;
    }
    this.target.look(dx * LOOK, dy * LOOK);
    if (this.phase === 'halten') {
      const v = this.toView(x, y);
      this.target.aim(v.x, v.y);
    }
  }

  /**
   * Pro Bild: Aus Stillhalten wird nach kurzer Zeit «Halten». Erst das zweite Bild nach Ablauf der Zeit zählt:
   * Nach einem Ruckler wartet das Loslassen oft schon in der Schlange, und dazwischen kommt es an.
   * Sonst schlüge ein kurzes Tippen zu und benutzte zugleich.
   */
  update(now: number): void {
    if (this.id === null || this.phase !== 'neu' || now - this.since < HOLD_MS) return;
    if (!this.ripe) {
      this.ripe = true;
      return;
    }
    this.phase = 'halten';
    const v = this.toView(this.x, this.y);
    this.target.hold(true, v.x, v.y);
  }

  /** Finger weg: Entweder endet das Halten, oder es war ein Tippen, nie beides. */
  end(id: number, cancelled = false): void {
    if (id !== this.id) return;
    this.id = null;
    const v = this.toView(this.x, this.y);
    if (this.phase === 'halten') this.target.hold(false, v.x, v.y);
    else if (this.phase === 'neu' && !cancelled) this.target.tap(v.x, v.y);
    this.phase = 'neu';
  }

  /** Alles loslassen (Pause, Fenster). */
  reset(): void {
    if (this.id !== null) this.end(this.id, true);
  }
}

export interface Stick {
  /** Rechts bzw. vorwärts positiv, −1 … 1. */
  x: number;
  y: number;
  /** Über den Rand hinaus nach vorn gedrückt. */
  sprint: boolean;
}

/** Auslenkung des Steuerknüppels: kleine Mitte ohne Wirkung, am Rand volle Kraft. */
export function stickValue(dx: number, dy: number, radius: number): Stick {
  const len = Math.hypot(dx, dy) / radius;
  if (len < 0.18) return { x: 0, y: 0, sprint: false };
  const force = Math.min(1, (len - 0.18) / 0.62);
  const nx = dx / radius / len;
  const ny = -dy / radius / len;
  return { x: nx * force, y: ny * force, sprint: len > 1.25 && ny > 0.8 };
}
