/**
 * Selbst gestanzte Melodien: 64 Schritte × 12 Töne, je Feld eine von drei Stimmen, dazu Tempo und Länge.
 * Gespeichert als Text am Gegenstand (je Zeichen drei Felder, leeres Ende weggelassen).
 */
import { itemName } from '../registry/items';

export const TUNE_BAR = 16;
export const TUNE_BARS = 4;
export const TUNE_STEPS = TUNE_BAR * TUNE_BARS;
export const TUNE_ROWS = 12;
export const TUNE_CELLS = TUNE_STEPS * TUNE_ROWS;
export const VOICES = ['Kamm', 'Flöte', 'Schlagwerk'] as const;
/** Ticks je Schritt und ihre Namen. */
export const TEMPO_TICKS = [6, 5, 4, 3, 2] as const;
export const TEMPO_NAMES = ['Gemächlich', 'Ruhig', 'Mittel', 'Flott', 'Rasant'] as const;
/** Halbtöne der zwölf Reihen über dem Grundton (Dur-Tonleiter). */
export const ROW_SEMITONES = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19] as const;
export const ROW_NAMES = ['C', 'D', 'E', 'F', 'G', 'A', 'H', 'C′', 'D′', 'E′', 'F′', 'G′'] as const;

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const DIGIT = new Map([...ALPHABET].map((c, i) => [c, i]));
const MAX_LENGTH = 1 + TUNE_CELLS / 3;

export interface Tune {
  /** Index in `TEMPO_TICKS`. */
  tempo: number;
  /** Gespielte Takte (1–4). */
  bars: number;
  /** Je Feld 0 = Pause, 1–3 = Stimme; Feld = Schritt × 12 + Reihe. */
  cells: Uint8Array;
}

export const emptyTune = (): Tune => ({ tempo: 2, bars: TUNE_BARS, cells: new Uint8Array(TUNE_CELLS) });

export function encodeTune(t: Tune): string {
  let s = ALPHABET[Math.max(0, Math.min(TEMPO_TICKS.length - 1, t.tempo)) * 4 + Math.max(0, Math.min(TUNE_BARS - 1, t.bars - 1))];
  for (let i = 0; i < TUNE_CELLS; i += 3) s += ALPHABET[(t.cells[i] & 3) * 16 + (t.cells[i + 1] & 3) * 4 + (t.cells[i + 2] & 3)];
  return s.replace(/A+$/, '') || 'A';
}

export function isTune(s: unknown): s is string {
  if (typeof s !== 'string' || s.length < 1 || s.length > MAX_LENGTH) return false;
  for (const c of s) if (!DIGIT.has(c)) return false;
  return DIGIT.get(s[0])! < TEMPO_TICKS.length * 4;
}

/** Ungültiges ergibt eine leere Rolle. */
export function decodeTune(s: string | undefined): Tune {
  const t = emptyTune();
  if (!isTune(s)) return t;
  const head = DIGIT.get(s[0])!;
  t.tempo = head >> 2;
  t.bars = (head & 3) + 1;
  for (let i = 1; i < s.length; i++) {
    const v = DIGIT.get(s[i])!;
    const o = (i - 1) * 3;
    t.cells[o] = v >> 4;
    t.cells[o + 1] = (v >> 2) & 3;
    t.cells[o + 2] = v & 3;
  }
  return t;
}

export const tuneIsEmpty = (t: Tune): boolean => !t.cells.some((c) => c);
/** Dauer eines Durchgangs in Ticks. */
export const tuneTicks = (t: Tune): number => t.bars * TUNE_BAR * TEMPO_TICKS[t.tempo];

/** Töne eines Schritts: [Stimme 1–3, Reihe]. */
export function tuneStep(t: Tune, step: number): [number, number][] {
  const out: [number, number][] = [];
  for (let row = 0; row < TUNE_ROWS; row++) {
    const v = t.cells[step * TUNE_ROWS + row];
    if (v) out.push([v, row]);
  }
  return out;
}

/** Notenschrift für die mitgelieferten Melodien: je Zeichen ein Schritt, 0–b = Reihe, Punkt = Pause. */
function compose(tempo: number, bars: number, voices: [string[], string[], string[]]): string {
  const t: Tune = { tempo, bars, cells: new Uint8Array(TUNE_CELLS) };
  // Die Melodie (Kamm) hat Vorrang; das Schlagwerk weicht auf ein freies Loch derselben Trommel aus
  voices.forEach((lines, v) =>
    lines.forEach((line) =>
      [...line.replace(/[| ]/g, '')].forEach((c, step) => {
        if (c === '.' || step >= TUNE_STEPS) return;
        const row = parseInt(c, 16);
        const drum = row - (row % 4);
        const free = [row, ...(v === 2 ? [drum, drum + 1, drum + 2, drum + 3] : [])].find((r) => !t.cells[step * TUNE_ROWS + r]);
        if (free !== undefined) t.cells[step * TUNE_ROWS + free] = v + 1;
      }),
    ),
  );
  return encodeTune(t);
}

/** Eigene Kompositionen. Sie liegen als Rollen in Truhen und beim Wanderkrämer. */
export const TUNES: readonly { name: string; tune: string }[] = [
  {
    name: 'Morgentau',
    tune: compose(2, 4, [['2.4.7.4.9.7.4.7.|5.7.9.7.a.9.7.5.|3.5.7.5.8.6.4.6.|7...4.2.0...4...'], ['0.......4.......|5.......3.......|3.......4.......|0.......0.......'], []]),
  },
  {
    name: 'Grubenlied',
    tune: compose(2, 4, [['5.5.7.5.9...7...|6.6.8.6.4...6...|5.5.7.9.a.9.7.5.|6.4.6.8.5.......'], ['5...2...5...2...|4...1...4...1...|3...0...3...5...|4...4...5.......'], ['0...5...0.0.5...|0...5...0.0.5...|0...5...0.0.5...|0...5...0.......', '9.9.9.9.9.9.9.9.|9.9.9.9.9.9.9.9.|9.9.9.9.9.9.9.9.|9.9.9.9.........']]),
  },
  {
    name: 'Kahnfahrt',
    tune: compose(3, 3, [['7...4.5.2...|5...7.9.a...|9.8.6.7.4...|7.4...2.4.5.', '....2...4...|....5...7...|....6...8...|....2...4...'], ['0...........|3...........|4...........|0...........'], []]),
  },
  {
    name: 'Sternenwacht',
    tune: compose(1, 4, [['0.2.4.7.4.2.4.7.|1.4.6.8.6.4.6.8.|0.3.5.7.5.3.5.7.|0.2.4.7.4.2.0...'], ['4.......9.......|8.......6.......|7.......a.......|9.......4.......'], []]),
  },
  {
    name: 'Erntetanz',
    tune: compose(3, 4, [['7.7.9.7.5.7.4...|5.5.7.5.3.5.2...|4.5.6.7.8.9.a.8.|7.4.2.4.7...7...'], ['0...4...0...4...|3...0...3...0...|4...1...4...1...|0...4...0.......'], ['0..5.0.50..5.0.5|0..5.0.50..5.0.5|0..5.0.50..5.0.5|0..5.0.50...0...']]),
  },
  {
    name: 'Krötenwalzer',
    tune: compose(3, 3, [['4...4.5.6.7.|8...6...4.6.|5...5.6.7.8.|9.8.7...7...'], ['0...........|4...........|3...........|0...........'], ['0...6...6...|0...6...6...|0...6...6...|0...6.......']]),
  },
];

const NAMES = new Map(TUNES.map((t) => [t.tune, t.name]));
/** Name einer mitgelieferten Melodie, sonst «Eigene Melodie». */
export const tuneName = (tune: string | undefined): string => (tune ? (NAMES.get(tune) ?? 'Eigene Melodie') : '');
/** Name eines Stapels samt Melodie: «Notenrolle «Morgentau»». */
export const stackName = (s: { id: number; tune?: string }): string => `${itemName(s.id)}${s.tune ? ` «${tuneName(s.tune)}»` : ''}`;
