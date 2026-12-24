/** Baumformen – genutzt von der Weltgenerierung und von wachsenden Setzlingen. */
import {
  ACACIA_LEAVES,
  ACACIA_LOG,
  BIRCH_LEAVES,
  BIRCH_LOG,
  JUNGLE_LEAVES,
  JUNGLE_LOG,
  OAK_LEAVES,
  OAK_LOG,
  SPRUCE_LEAVES,
  SPRUCE_LOG,
  SWAMP_LEAVES,
} from '../registry/blocks';
import { CHARRED_LOG, MAPLE_LEAVES, MAPLE_LOG } from '../registry/blocksNacht';
import type { Rng } from '../util/hash';

export type TreeKind = 'oak' | 'birch' | 'spruce' | 'acacia' | 'jungle' | 'swamp' | 'bigoak' | 'bush' | 'maple' | 'charred';
/** Setzling-Index → Baumart. */
export const SAPLING_TREES: TreeKind[] = ['oak', 'birch', 'spruce', 'acacia', 'jungle'];

/** Setzt einen Block relativ zum Baumfuss. `log` = Stamm (überschreibt Laub). */
export type TreePut = (dx: number, dy: number, dz: number, id: number, log: boolean) => void;

/** Kugelige Krone mit unregelmässigem Rand. */
function crown(put: TreePut, rng: Rng, cx: number, cy: number, cz: number, rx: number, ry: number, id: number): void {
  const R = Math.ceil(rx);
  const H = Math.ceil(ry);
  for (let y = -H; y <= H; y++)
    for (let z = -R; z <= R; z++)
      for (let x = -R; x <= R; x++) {
        const d = (x * x + z * z) / (rx * rx) + (y * y) / (ry * ry);
        if (d > 1.05 || (d > 0.75 && rng.next() < 0.22)) continue;
        put(cx + x, cy + y, cz + z, id, false);
      }
}

export function buildTree(kind: TreeKind, rng: Rng, put: TreePut): void {
  const trunk = (h: number, id: number): void => {
    for (let y = 0; y < h; y++) put(0, y, 0, id, true);
  };
  switch (kind) {
    case 'birch':
    case 'oak': {
      const birch = kind === 'birch';
      const h = (birch ? 6 : 5) + rng.int(0, 2);
      const leaf = birch ? BIRCH_LEAVES : OAK_LEAVES;
      crown(put, rng, 0, h - 1, 0, birch ? 2.1 : 2.6, birch ? 2.6 : 2.2, leaf);
      put(0, h + 1, 0, leaf, false);
      trunk(h, birch ? BIRCH_LOG : OAK_LOG);
      return;
    }
    case 'bigoak': {
      const h = 9 + rng.int(0, 4);
      // Äste mit eigenen Kronen
      const arms = 4 + rng.int(0, 2);
      const start = rng.next() * Math.PI * 2;
      for (let i = 0; i < arms; i++) {
        const a = start + (i / arms) * Math.PI * 2 + rng.next() * 0.5;
        const len = 3 + rng.next() * 2.2;
        const y0 = Math.floor(h * (0.45 + rng.next() * 0.3));
        let x = 0;
        let z = 0;
        let y = y0;
        const n = Math.ceil(len);
        for (let k = 1; k <= n; k++) {
          x = Math.round((Math.cos(a) * len * k) / n);
          z = Math.round((Math.sin(a) * len * k) / n);
          y = y0 + Math.round(k * 0.6);
          put(x, y, z, OAK_LOG, true);
        }
        crown(put, rng, x, y + 1, z, 2.4, 1.8, OAK_LEAVES);
      }
      crown(put, rng, 0, h, 0, 3, 2.4, OAK_LEAVES);
      trunk(h, OAK_LOG);
      return;
    }
    case 'swamp': {
      const h = 5 + rng.int(0, 2);
      crown(put, rng, 0, h, 0, 3.2, 1.6, SWAMP_LEAVES);
      // Herabhängendes Laub
      for (let i = 0; i < 7; i++) {
        const a = rng.next() * Math.PI * 2;
        const x = Math.round(Math.cos(a) * 2.8);
        const z = Math.round(Math.sin(a) * 2.8);
        const len = rng.int(1, 3);
        for (let k = 0; k < len; k++) put(x, h - 1 - k, z, SWAMP_LEAVES, false);
      }
      trunk(h, OAK_LOG);
      return;
    }
    case 'spruce': {
      const h = 8 + rng.int(0, 5);
      put(0, h + 1, 0, SPRUCE_LEAVES, false);
      put(0, h, 0, SPRUCE_LEAVES, false);
      let r = 0.8;
      for (let y = h - 1; y >= 2; y--) {
        const R = Math.ceil(r);
        for (let z = -R; z <= R; z++)
          for (let x = -R; x <= R; x++) if (Math.hypot(x, z) <= r + 0.25 && !(Math.hypot(x, z) > r - 0.4 && rng.next() < 0.18)) put(x, y, z, SPRUCE_LEAVES, false);
        // Stufenform: jede dritte Lage springt zurück
        r = (h - y) % 3 === 0 ? Math.max(1, r - 0.9) : Math.min(3.2, r + 0.75);
      }
      trunk(h, SPRUCE_LOG);
      return;
    }
    case 'acacia': {
      const h = 5 + rng.int(0, 2);
      const a = rng.next() * Math.PI * 2;
      const dx = Math.round(Math.cos(a));
      const dz = Math.round(Math.sin(a));
      const bend = 2 + rng.int(0, 1);
      let x = 0;
      let z = 0;
      for (let y = 0; y < h; y++) {
        if (y >= bend) {
          x = dx * (y - bend + 1 > 3 ? 3 : y - bend + 1);
          z = dz * (y - bend + 1 > 3 ? 3 : y - bend + 1);
        }
        put(x, y, z, ACACIA_LOG, true);
      }
      // Flache Schirmkrone
      const disc = (cx: number, cy: number, cz: number, r: number): void => {
        for (let k = -3; k <= 3; k++) for (let i = -3; i <= 3; i++) if (Math.hypot(i, k) <= r) put(cx + i, cy, cz + k, ACACIA_LEAVES, false);
      };
      disc(x, h, z, 3.1);
      disc(x, h + 1, z, 1.6);
      if (rng.next() < 0.6) {
        put(-dx, bend, -dz, ACACIA_LOG, true);
        put(-dx * 2, bend + 1, -dz * 2, ACACIA_LOG, true);
        disc(-dx * 2, bend + 2, -dz * 2, 2.1);
      }
      return;
    }
    case 'jungle': {
      const h = 8 + rng.int(0, 7);
      crown(put, rng, 0, h, 0, 3.2, 2, JUNGLE_LEAVES);
      if (h > 11) {
        const a = rng.next() * Math.PI * 2;
        const x = Math.round(Math.cos(a) * 2);
        const z = Math.round(Math.sin(a) * 2);
        put(Math.sign(x), h - 5, Math.sign(z), JUNGLE_LOG, true);
        put(x, h - 4, z, JUNGLE_LOG, true);
        crown(put, rng, x, h - 3, z, 2, 1.3, JUNGLE_LEAVES);
      }
      trunk(h, JUNGLE_LOG);
      return;
    }
    case 'maple': {
      const h = 6 + rng.int(0, 3);
      // Jeder Baum hat seine Farbe, einzelne Äste spielen in eine andere
      const main = rng.int(0, 2);
      const leaf = (): number => MAPLE_LEAVES[rng.next() < 0.16 ? rng.int(0, 2) : main];
      const ball = (cx: number, cy: number, cz: number, rx: number, ry: number): void => crown((x, y, z, _id, log) => put(x, y, z, leaf(), log), rng, cx, cy, cz, rx, ry, 0);
      ball(0, h, 0, 3, 2.6);
      const a = rng.next() * Math.PI * 2;
      for (const k of [0, 1]) {
        const [x, z] = [Math.round(Math.cos(a + k * 2.4) * 2.2), Math.round(Math.sin(a + k * 2.4) * 2.2)];
        put(Math.sign(x), h - 3 + k, Math.sign(z), MAPLE_LOG[0], true);
        put(x, h - 2 + k, z, MAPLE_LOG[0], true);
        ball(x, h - 1 + k, z, 2.1, 1.5);
      }
      put(0, h + 3, 0, leaf(), false);
      trunk(h + 1, MAPLE_LOG[0]);
      return;
    }
    case 'charred': {
      // Kahler Stumpf mit ein, zwei gebrochenen Ästen
      const h = 3 + rng.int(0, 4);
      trunk(h, CHARRED_LOG);
      const a = rng.int(0, 3);
      for (let k = 0; k < (h > 4 ? 2 : 1); k++) {
        const [dx, dz] = [[1, 0], [0, 1], [-1, 0], [0, -1]][(a + k * 2 + (k ? 1 : 0)) & 3];
        put(dx, h - 2 - k, dz, CHARRED_LOG, true);
        if (rng.next() < 0.6) put(dx, h - 1 - k, dz, CHARRED_LOG, true);
      }
      return;
    }
    case 'bush': {
      put(0, 0, 0, JUNGLE_LOG, true);
      crown(put, rng, 0, 0, 0, 2, 1.4, JUNGLE_LEAVES);
      return;
    }
  }
}
