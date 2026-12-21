/** Gras- und Laubfarben je Ort: weich zwischen den Biomen überblendet. */
import { BIOME_TINT } from './biomes';
import type { WorldGenerator } from './generator';

/** Farbfaktoren an den Blockecken einer Spalte (17 × 17), je 5/6/5 Bit (1,0 = 16/32/16). */
export interface TintMap {
  grass: Uint16Array;
  leaves: Uint16Array;
}

export const TINT_STRIDE = 17;
const STEP = 4;
/** Stützpunkte von −8 bis 24 im Abstand von 4 Blöcken. */
const N = 9;

export function packTint(r: number, g: number, b: number): number {
  const q = (v: number, one: number, max: number): number => Math.max(0, Math.min(max, Math.round(v * one)));
  return (q(r, 16, 31) << 11) | (q(g, 32, 63) << 5) | q(b, 16, 31);
}

export function tintMap(gen: WorldGenerator, cx: number, cz: number): TintMap {
  const raw = new Float32Array(N * N * 6);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const t = BIOME_TINT[gen.sample(cx * 16 + (i - 2) * STEP, cz * 16 + (j - 2) * STEP).biome];
      raw.set([...t.grass, ...t.leaves], (j * N + i) * 6);
    }
  // Weichzeichnen (3 × 3), danach zwischen den Stützpunkten mitteln
  const soft = new Float32Array(raw.length);
  for (let j = 1; j < N - 1; j++)
    for (let i = 1; i < N - 1; i++)
      for (let k = 0; k < 6; k++) {
        let s = 0;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) s += raw[((j + dj) * N + i + di) * 6 + k] * (di && dj ? 1 : di || dj ? 2 : 4);
        soft[(j * N + i) * 6 + k] = s / 16;
      }
  const out: TintMap = { grass: new Uint16Array(TINT_STRIDE * TINT_STRIDE), leaves: new Uint16Array(TINT_STRIDE * TINT_STRIDE) };
  const c = [0, 0, 0, 0, 0, 0];
  for (let z = 0; z <= 16; z++)
    for (let x = 0; x <= 16; x++) {
      const i = 2 + (x >> 2);
      const j = 2 + (z >> 2);
      const fx = (x & 3) / STEP;
      const fz = (z & 3) / STEP;
      for (let k = 0; k < 6; k++) {
        const at = (a: number, b: number): number => soft[(Math.min(N - 2, b) * N + Math.min(N - 2, a)) * 6 + k];
        c[k] = (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fz) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fz;
      }
      out.grass[z * TINT_STRIDE + x] = packTint(c[0], c[1], c[2]);
      out.leaves[z * TINT_STRIDE + x] = packTint(c[3], c[4], c[5]);
    }
  return out;
}
