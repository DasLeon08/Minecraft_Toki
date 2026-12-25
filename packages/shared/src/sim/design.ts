/**
 * Selbst gewebte Muster für Fahne und Rundschild: 16 × 12 Felder in den acht Wollfarben,
 * gespeichert als Text am Gegenstand (je Zeichen zwei Felder, 96 Zeichen).
 */
export const DESIGN_W = 16;
export const DESIGN_H = 12;
const CELLS = DESIGN_W * DESIGN_H;
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const DIGIT = new Map([...ALPHABET].map((c, i) => [c, i]));

/** Farben des Garns, Reihenfolge wie `WOOL_COLORS`. */
export const YARN: readonly number[] = [0xf2efe6, 0x8c8a94, 0x2b2830, 0xc4382f, 0xf2c23a, 0x5aa83e, 0x3a6fd2, 0x8d4fc4];
export const YARN_NAMES = ['Weiss', 'Grau', 'Schwarz', 'Rot', 'Gelb', 'Grün', 'Blau', 'Violett'] as const;

export function encodeDesign(px: ArrayLike<number>): string {
  let s = '';
  for (let i = 0; i < CELLS; i += 2) s += ALPHABET[((px[i] ?? 0) & 7) * 8 + ((px[i + 1] ?? 0) & 7)];
  return s;
}

/** Farbnummer je Feld; Ungültiges ergibt eine weisse Fläche. */
export function decodeDesign(s: string | undefined): Uint8Array {
  const out = new Uint8Array(CELLS);
  if (!isDesign(s)) return out;
  for (let i = 0; i < CELLS / 2; i++) {
    const v = DIGIT.get(s[i])!;
    out[i * 2] = v >> 3;
    out[i * 2 + 1] = v & 7;
  }
  return out;
}

export function isDesign(s: unknown): s is string {
  if (typeof s !== 'string' || s.length !== CELLS / 2) return false;
  for (const c of s) if (!DIGIT.has(c)) return false;
  return true;
}

export const BLANK_DESIGN = encodeDesign(new Uint8Array(CELLS));

/** Vorlagen zum Weitermalen: [Name, Farbe je Feld]. */
const W = 0;
const S = 2;
const R = 3;
const Y = 4;
const G = 5;
const B = 6;
const V = 7;
const from = (f: (x: number, y: number) => number): string => encodeDesign(Array.from({ length: CELLS }, (_, i) => f(i % DESIGN_W, Math.floor(i / DESIGN_W))));
const art = (rows: string[], pal: Record<string, number>, bg: (x: number, y: number) => number): string => from((x, y) => pal[rows[y]?.[x] ?? '.'] ?? bg(x, y));
export const DESIGN_TEMPLATES: readonly { name: string; design: string }[] = [
  { name: 'Wellen', design: from((x, y) => (y < 3 ? Y : Math.sin(x * 0.8 + (y >> 1) * 1.4) + y / 4 > 1.6 ? B : W)) },
  { name: 'Sonne', design: from((x, y) => { const [dx, dy] = [x - 7.5, y - 5.5]; const d = Math.hypot(dx, dy); return d < 2.7 ? Y : d < 5.6 && d > 3.4 && Math.cos(Math.atan2(dy, dx) * 8) > 0.35 ? Y : R; }) },
  { name: 'Raute', design: from((x, y) => { const d = Math.abs(x - 7.5) / 1.35 + Math.abs(y - 5.5); return d < 2.2 ? W : d < 5 ? V : Y; }) },
  { name: 'Zielflagge', design: from((x, y) => ((x >> 1) + (y >> 1)) % 2 ? S : W) },
  { name: 'Baum', design: art(['................', '......ggg.......', '.....ggggg......', '....ggggggg.....', '....ggggggg.....', '...ggggggggg....', '....ggggggg.....', '......sss.......', '......sss.......', '......sss.......'], { g: G, s: S }, (_x, y) => (y > 9 ? G : W)) },
  { name: 'Komet', design: art(['................', '..w..........y..', '...........yyyy.', '.........y.yyyyy', '.w......yy.yyyyy', '......yy...yyyy.', '....yy.....yy...', '...y............', '.y.......w......', '................', '....w........w..'], { y: Y, w: W }, () => B) },
  { name: 'Fuchs', design: art(['................', '..r........r....', '..rr......rr....', '..rrrrrrrrrr....', '..rrrrrrrrrr....', '..rrsrrrrsrr....', '..rrrrrrrrrr....', '..wwwrrrrwww....', '...wwwsswww.....', '....wwwwww......', '......ww........'].map((r) => `.${r.slice(0, 15)}`), { r: R, w: W, s: S }, () => G) },
  { name: 'Ränke', design: from((x, y) => (y === 0 || y === 11 || x === 0 || x === 15 ? Y : (x + y) % 6 === 0 || (x - y + 24) % 6 === 0 ? G : V)) },
];
