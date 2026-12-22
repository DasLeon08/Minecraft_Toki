/**
 * Höhlenlandschaften (Generator 5): Moosgrotte, Kristallgrotte und Tropfsteinhöhle.
 * Die Landschaft folgt nur aus Seed und Lage. Jede Spalte schmückt sich selbst; am Spaltenrand gelten Wände
 * als sichtbar, damit keine Naht entsteht.
 */
import { WORLD_HEIGHT } from '../constants';
import { AIR, CAVE_LEAF, CAVE_MOSS, CLUSTERS, CONES, CRYSTALS, DEEPSTONE, DIRT, DRIPSTONE, GLITTER_STONE, GRAVEL, IS_OPAQUE, LAVA, MOSSY_COBBLE, SPOT_MUSHROOM, STONE, VINE, WATER } from '../registry/blocks';
import { hashInts } from '../util/hash';
import { SimplexNoise } from './noise';

export enum CaveZone {
  Keine = 0,
  Moosgrotte = 1,
  Kristallgrotte = 2,
  Tropfsteinhoehle = 3,
}
export const CAVE_ZONE_NAMES = ['', 'Moosgrotte', 'Kristallgrotte', 'Tropfsteinhöhle'] as const;

const idx = (x: number, y: number, z: number): number => (y << 8) | (z << 4) | x;
const ROCK = new Set([STONE, DEEPSTONE, DIRT, GRAVEL, MOSSY_COBBLE]);
/** Höhenbereich je Landschaft: unten, Abstand zur Oberfläche, oben. */
const RANGE: [number, number, number][] = [
  [0, 0, 0],
  [11, 10, 62],
  [10, 14, 42],
  [10, 9, 70],
];

/** Hängt an der Decke bzw. steht am Boden (2 = darf auf seinesgleichen stehen). */
const HANGS = new Uint8Array(4096);
const STANDS = new Uint8Array(4096);
for (const id of [...VINE, ...CONES.slice(0, 3), ...CLUSTERS.map((c) => c[1])]) HANGS[id] = 1;
for (const id of [CAVE_LEAF, SPOT_MUSHROOM, ...CLUSTERS.map((c) => c[0])]) STANDS[id] = 1;
for (const id of CONES.slice(3)) STANDS[id] = 2;

export class CaveLandscapes {
  private readonly main: SimplexNoise;
  private readonly side: SimplexNoise;
  private readonly patch: SimplexNoise;

  constructor(private readonly seed: number) {
    this.main = new SimplexNoise(hashInts(seed, 501));
    this.side = new SimplexNoise(hashInts(seed, 502));
    this.patch = new SimplexNoise(hashInts(seed, 503));
  }

  /** Landschaft und Stärke (0 am Rand, 1 im Kern) an einer Stelle. */
  at(x: number, z: number): { zone: CaveZone; core: number } {
    const a = this.main.noise2(x / 170, z / 170);
    if (Math.abs(a) > 0.36) return { zone: a > 0 ? CaveZone.Moosgrotte : CaveZone.Kristallgrotte, core: Math.min(1, (Math.abs(a) - 0.36) / 0.2) };
    const b = this.side.noise2(x / 150, z / 150);
    return b > 0.3 ? { zone: CaveZone.Tropfsteinhoehle, core: Math.min(1, (b - 0.3) / 0.2) } : { zone: CaveZone.Keine, core: 0 };
  }

  /** Landschaft an einer Stelle im Fels (für Kreaturen und Anzeige). */
  zoneAt(x: number, y: number, z: number, surface: number): CaveZone {
    const { zone } = this.at(x, z);
    const [lo, gap, hi] = RANGE[zone];
    return zone && y >= lo && y <= Math.min(hi, surface - gap) ? zone : CaveZone.Keine;
  }

  decorate(out: Uint16Array, cx: number, cz: number, heights: Int16Array): void {
    const x0 = cx * 16;
    const z0 = cz * 16;
    for (let z = 0; z < 16; z++)
      for (let x = 0; x < 16; x++) {
        const [wx, wz] = [x0 + x, z0 + z];
        const { zone, core } = this.at(wx, wz);
        if (!zone) continue;
        const [lo, gap, hi] = RANGE[zone];
        const top = Math.min(hi, heights[(z << 4) | x] - gap);
        // Am Rand der Landschaft löst sie sich in Flecken auf
        const fade = core >= 0.4 ? 1 : 0.35 + core * 1.6;
        const edge = x === 0 || x === 15 || z === 0 || z === 15;
        for (let y = lo; y <= top; y++) {
          const i = idx(x, y, z);
          if (!ROCK.has(out[i])) continue;
          const up = out[i + 256];
          const down = out[i - 256];
          const open = edge || up === AIR || down === AIR || out[i - 1] === AIR || out[i + 1] === AIR || out[i - 16] === AIR || out[i + 16] === AIR;
          if (!open) continue;
          const n = this.patch.noise3(wx / 9, y / 6, wz / 9);
          if (hashInts(this.seed, wx, y, wz, 505) / 4294967296 > fade) continue;
          if (zone === CaveZone.Moosgrotte) {
            if (up === AIR && n > -0.55) out[i] = CAVE_MOSS;
            else if (n > 0.05) out[i] = MOSSY_COBBLE;
            else if (n < -0.62) out[i] = CAVE_MOSS;
          } else if (zone === CaveZone.Kristallgrotte) {
            if (n > -0.3) out[i] = GLITTER_STONE;
          } else if (n > -0.45) out[i] = DRIPSTONE;
        }
      }
    this.ponds(out, x0, z0, heights);
    this.growth(out, x0, z0, heights);
  }

  /** Kleine Teiche: Der Boden wird nur dort zu Wasser, wo ringsum fester Boden oder Teich ist. */
  private ponds(out: Uint16Array, x0: number, z0: number, heights: Int16Array): void {
    for (let z = 1; z < 15; z++)
      for (let x = 1; x < 15; x++) {
        const [wx, wz] = [x0 + x, z0 + z];
        const { zone, core } = this.at(wx, wz);
        if ((zone !== CaveZone.Moosgrotte && zone !== CaveZone.Tropfsteinhoehle) || core < 0.15) continue;
        if (this.patch.noise2(wx / 11 + 70, wz / 11 - 40) < (zone === CaveZone.Moosgrotte ? 0.12 : 0.34)) continue;
        const [lo, gap, hi] = RANGE[zone];
        const top = Math.min(hi, heights[(z << 4) | x] - gap);
        for (let y = lo + 1; y <= top; y++) {
          const i = idx(x, y, z);
          if (out[i + 256] !== AIR || out[i + 512] !== AIR || !IS_OPAQUE[out[i]] || !IS_OPAQUE[out[i - 256]]) continue;
          if ([i - 1, i + 1, i - 16, i + 16].every((k) => out[k] === WATER || IS_OPAQUE[out[k]])) out[i] = WATER;
        }
      }
  }

  private growth(out: Uint16Array, x0: number, z0: number, heights: Int16Array): void {
    for (let z = 0; z < 16; z++)
      for (let x = 0; x < 16; x++) {
        const [wx, wz] = [x0 + x, z0 + z];
        const { zone, core } = this.at(wx, wz);
        if (!zone) continue;
        const [lo, gap, hi] = RANGE[zone];
        const top = Math.min(hi, heights[(z << 4) | x] - gap);
        for (let y = lo + 1; y <= top; y++) {
          const i = idx(x, y, z);
          if (out[i] !== AIR) continue;
          const floor = out[i - 256];
          const roof = out[i + 256];
          const isFloor = IS_OPAQUE[floor] === 1;
          const isRoof = IS_OPAQUE[roof] === 1;
          if (isFloor === isRoof) continue; // freie Luft oder zu eng
          const r = hashInts(this.seed, wx, y, wz, 506) >>> 0;
          const p = (r % 10000) / 10000;
          const q = (r >>> 16) % 97;
          if (zone === CaveZone.Moosgrotte) {
            if (isFloor && floor === CAVE_MOSS) out[i] = p < 0.16 ? CAVE_LEAF : p < 0.19 ? SPOT_MUSHROOM : AIR;
            else if (isRoof && p < 0.13 + core * 0.06) this.vine(out, x, y, z, 1 + (q % 7), r);
          } else if (zone === CaveZone.Kristallgrotte) {
            // Farben in Gruppen, ab und zu ein grosser Kristall
            const n = this.patch.noise2(wx / 14 - 20, wz / 14 + y / 9);
            const color = n > 0.25 ? 0 : n > -0.25 ? 1 : 2;
            if (p < 0.11 + core * 0.06) out[i] = CLUSTERS[color][isRoof ? 1 : 0];
            else if (p > 0.985) this.shard(out, x, y, z, isFloor ? 1 : -1, 2 + (q % 3), CRYSTALS[color]);
          } else if (p < 0.2 + core * 0.1) this.cone(out, x, y, z, isRoof, 1 + (q % 4));
        }
      }
  }

  /** Bauwerke haben Decken und Böden weggeschnitten: Was keinen Halt mehr hat, verschwindet. */
  prune(out: Uint16Array): void {
    const top = 72 << 8;
    for (let i = top; i >= 256; i--) {
      const id = out[i];
      if (id < 200 || !HANGS[id]) continue;
      const up = out[i + 256];
      if (!IS_OPAQUE[up] && !HANGS[up]) out[i] = AIR;
    }
    for (let i = 256; i <= top; i++) {
      const id = out[i];
      if (id < 200 || !STANDS[id]) continue;
      const down = out[i - 256];
      if (!IS_OPAQUE[down] && !(STANDS[down] === 2 && STANDS[id] === 2)) out[i] = AIR;
    }
  }

  private room(out: Uint16Array, x: number, y: number, z: number, dir: number, max: number): number {
    let n = 0;
    while (n < max && y + dir * n > 1 && y + dir * n < WORLD_HEIGHT - 1 && out[idx(x, y + dir * n, z)] === AIR) n++;
    return n;
  }

  private vine(out: Uint16Array, x: number, y: number, z: number, want: number, r: number): void {
    const n = Math.min(want, this.room(out, x, y, z, -1, want + 2) - 2);
    for (let k = 0; k < n; k++) out[idx(x, y - k, z)] = VINE[(k === n - 1 ? 1 : 0) + ((r >>> (k + 3)) % 5 === 0 ? 2 : 0)];
  }

  private shard(out: Uint16Array, x: number, y: number, z: number, dir: number, want: number, id: number): void {
    const n = Math.min(want, this.room(out, x, y, z, dir, want + 1) - 1);
    for (let k = 0; k < n; k++) out[idx(x, y + dir * k, z)] = id;
  }

  /** Zapfen von der Decke, darunter manchmal ein Gegenstück am Boden. */
  private cone(out: Uint16Array, x: number, y: number, z: number, hanging: boolean, want: number): void {
    const dir = hanging ? -1 : 1;
    const n = Math.min(want, this.room(out, x, y, z, dir, want + 2) - 2);
    for (let k = 0; k < n; k++) out[idx(x, y + dir * k, z)] = CONES[(hanging ? 0 : 3) + Math.min(2, n - 1 - k)];
  }
}

/** Lava und Wasser zählen nicht als Boden (für Tests). */
export const isCaveFluid = (id: number): boolean => id === WATER || id === LAVA;
