/** Zeichenfläche und Werkzeuge für die prozedurale Pixel-Art (16×16, kachelbar). */
import { TEXTURE_SIZE } from '../registry/textures';
import type { Rng } from '../util/hash';

export const S = TEXTURE_SIZE;
export type Pixels = Uint8ClampedArray;
export type Painter = (c: Canvas, rng: Rng) => void;

const wrap = (v: number): number => ((v % S) + S) % S;

export class Canvas {
  readonly data: Pixels = new Uint8ClampedArray(S * S * 4);

  set(x: number, y: number, rgb: number, a = 255): void {
    const o = (wrap(y) * S + wrap(x)) * 4;
    this.data[o] = (rgb >> 16) & 255;
    this.data[o + 1] = (rgb >> 8) & 255;
    this.data[o + 2] = rgb & 255;
    this.data[o + 3] = a;
  }

  /** Wie `set`, aber ohne Kacheln: ausserhalb wird nichts gezeichnet. */
  put(x: number, y: number, rgb: number, a = 255): void {
    if (x >= 0 && y >= 0 && x < S && y < S) this.set(x, y, rgb, a);
  }

  get(x: number, y: number): number {
    const o = (wrap(y) * S + wrap(x)) * 4;
    return (this.data[o] << 16) | (this.data[o + 1] << 8) | this.data[o + 2];
  }

  alpha(x: number, y: number): number {
    return this.data[(wrap(y) * S + wrap(x)) * 4 + 3];
  }

  fill(fn: (x: number, y: number) => number | null): void {
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const c = fn(x, y);
        if (c !== null) this.set(x, y, c);
      }
  }

  rect(x0: number, y0: number, w: number, h: number, rgb: number): void {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) this.put(x, y, rgb);
  }

  clear(): void {
    this.data.fill(0);
  }
}

/** Kachelbares Wertrauschen (Periode 16) mit Zellgrösse `cell`. */
export function tileNoise(rng: Rng, cell: number): (x: number, y: number) => number {
  const n = S / cell;
  const grid = new Float32Array(n * n);
  for (let i = 0; i < grid.length; i++) grid[i] = rng.next();
  const g = (ix: number, iy: number): number => grid[(((iy % n) + n) % n) * n + (((ix % n) + n) % n)];
  return (x, y) => {
    const fx = x / cell;
    const fy = y / cell;
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const tx = fx - ix;
    const ty = fy - iy;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const a = g(ix, iy) + (g(ix + 1, iy) - g(ix, iy)) * sx;
    const b = g(ix, iy + 1) + (g(ix + 1, iy + 1) - g(ix, iy + 1)) * sx;
    return a + (b - a) * sy;
  };
}

export function ramp(colors: readonly number[], t: number): number {
  return colors[Math.max(0, Math.min(colors.length - 1, Math.floor(t * colors.length)))];
}

export function shade(rgb: number, f: number): number {
  const ch = (v: number): number => Math.max(0, Math.min(255, Math.round(v * f)));
  return (ch((rgb >> 16) & 255) << 16) | (ch((rgb >> 8) & 255) << 8) | ch(rgb & 255);
}

export function mix(a: number, b: number, t: number): number {
  const ch = (s: number): number => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/**
 * Ruhige Farbflächen: zwei Lagen weiches Rauschen, auf wenige Stufen gerundet.
 * Ergibt klar umrissene Flecken statt einzelner Störpixel.
 */
export function patches(c: Canvas, rng: Rng, colors: readonly number[], cell = 8, detail = 0.35): void {
  const a = tileNoise(rng, cell);
  const b = tileNoise(rng, Math.max(2, cell / 2));
  const v = new Float32Array(S * S);
  let lo = 1;
  let hi = 0;
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const t = a(x, y) * (1 - detail) + b(x, y) * detail;
      v[y * S + x] = t;
      lo = Math.min(lo, t);
      hi = Math.max(hi, t);
    }
  c.fill((x, y) => ramp(colors, ((v[y * S + x] - lo) / (hi - lo || 1)) * 0.999));
}

export interface Cells {
  id: Int8Array;
  /** Abstand zur Zellgrenze. */
  edge: Float32Array;
}

/** Kachelbares Voronoi-Muster (Steine, Platten). `sy` > 1 = breite, flache Zellen. */
export function cells(rng: Rng, count: number, sy = 1): Cells {
  // Punkte mit Mindestabstand, damit keine Splitter entstehen
  const pts: [number, number][] = [];
  const min = (S / Math.sqrt(count)) * 0.72;
  for (let t = 0; t < 400 && pts.length < count; t++) {
    const p: [number, number] = [rng.next() * S, rng.next() * S];
    const ok = pts.every(([x, y]) => {
      const dx = Math.min(Math.abs(p[0] - x), S - Math.abs(p[0] - x));
      const dy = Math.min(Math.abs(p[1] - y), S - Math.abs(p[1] - y)) * sy;
      return Math.hypot(dx, dy) > min;
    });
    if (ok) pts.push(p);
  }
  const id = new Int8Array(S * S);
  const edge = new Float32Array(S * S);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      let d1 = 1e9;
      let d2 = 1e9;
      let best = 0;
      pts.forEach(([px, py], i) => {
        for (let oy = -S; oy <= S; oy += S)
          for (let ox = -S; ox <= S; ox += S) {
            const d = Math.hypot(x + 0.5 - px - ox, (y + 0.5 - py - oy) * sy);
            if (d < d1) {
              if (i !== best) d2 = d1;
              d1 = d;
              best = i;
            } else if (d < d2 && i !== best) d2 = d;
          }
      });
      id[y * S + x] = best;
      edge[y * S + x] = d2 - d1;
    }
  return { id, edge };
}

/** Kleiner Stein mit Glanz oben und Schatten unten. */
export function pebble(c: Canvas, x: number, y: number, w: number, base: number): void {
  for (let i = 0; i < w; i++) {
    c.set(x + i, y, shade(base, 1.16));
    c.set(x + i, y + 1, shade(base, 0.78));
  }
}

/** Rahmen um die ganze Fläche: oben/links hell, unten/rechts dunkel. */
export function bevel(c: Canvas, light: number, dark: number): void {
  for (let i = 0; i < S; i++) {
    c.set(i, 0, light);
    c.set(0, i, light);
  }
  for (let i = 0; i < S; i++) {
    c.set(i, S - 1, dark);
    c.set(S - 1, i, dark);
  }
}

/** Sprite aus Zeichen ('.' = durchsichtig). */
export function sprite(rows: readonly string[], palette: Readonly<Record<string, number>>, background?: Painter): Painter {
  return (c, rng) => {
    if (background) background(c, rng);
    else c.clear();
    for (let y = 0; y < S; y++) {
      const row = rows[y] ?? '';
      for (let x = 0; x < S; x++) {
        const col = palette[row[x] ?? '.'];
        if (col !== undefined) c.set(x, y, col);
      }
    }
  };
}

/** Malt auf leerem (durchsichtigem) Grund. */
export const cut = (draw: Painter): Painter => (c, rng) => {
  c.clear();
  draw(c, rng);
};
