/**
 * Der Sternenrand: schwebende Inseln unter ewigem Sternenhimmel. Er liegt in derselben Welt, nur weit draussen
 * (ab x = 48 000). So gelten Speichern, Sicherung und Mehrspieler dort ohne Sonderfälle. Hin kommt man durch
 * eine wache Sternenlinse – oder, mit viel Geduld, zu Fuss.
 */
import { COLUMN_VOLUME, WORLD_HEIGHT } from '../constants';
import { AIR, COCOON, GLOW_FERN, LOOT_CHEST, RIM_BRICK, RIM_STONE, SILVER_LEAVES, SILVER_LOG, STAR_GLASS, STAR_LANTERN, STAR_LENS, STAR_MOSS } from '../registry/blocks';
import { hashInts, Rng } from '../util/hash';
import { Biome } from './biomes';
import type { ColumnSample, WorldGenerator } from './generator';
import type { CaveLandscapes } from './caves';
import type { LandmarkPlanner } from './landmarks';
import { SimplexNoise } from './noise';
import type { StructurePlanner } from './structures';

/** Ab dieser Spalte beginnt der Sternenrand. */
export const RIM_CX = 3000;
export const RIM_X = RIM_CX * 16;
/** Mitte der Hauptinsel mit dem Kokon. */
export const RIM_CENTER = { x: RIM_X + 8008, y: 100, z: 8 } as const;
/** Ankunft: Plattform mit wacher Linse südlich des Kokons. */
export const RIM_ARRIVAL = { x: RIM_CENTER.x + 0.5, y: RIM_CENTER.y + 1, z: RIM_CENTER.z + 31.5 } as const;
export const RIM_LANTERNS = 6;
/** Abstand der Sternlaternen vom Kokon und ihre Höhe über dem Boden. */
export const LANTERN_RING = 15;
export const LANTERN_UP = 3;

/** Anteil der normalen Schwerkraft für Spieler: hohe Sprünge von Insel zu Insel. */
export const RIM_GRAVITY = 0.42;

export const inRim = (x: number): boolean => x >= RIM_X;

/** Stellen der Sternlaternen rund um einen Kokon. */
export function lanternSpots(x: number, y: number, z: number): [number, number, number][] {
  return Array.from({ length: RIM_LANTERNS }, (_, i) => {
    const a = (i / RIM_LANTERNS) * Math.PI * 2;
    return [x + Math.round(Math.cos(a) * LANTERN_RING), y - 1 + LANTERN_UP, z + Math.round(Math.sin(a) * LANTERN_RING)];
  });
}

interface Island {
  x: number;
  y: number;
  z: number;
  r: number;
  seed: number;
  main: boolean;
}

const BIG = 112;
const SMALL = 52;
/** So weit reicht eine Insel samt Bewuchs höchstens über ihren Radius hinaus. */
const MARGIN = 5;

export class RimGenerator {
  private readonly edge: SimplexNoise;
  private readonly relief: SimplexNoise;
  private readonly cache = new Map<string, Island | null>();

  constructor(readonly seed: number) {
    this.edge = new SimplexNoise(hashInts(seed, 2001));
    this.relief = new SimplexNoise(hashInts(seed, 2002));
  }

  private island(size: number, i: number, j: number): Island | null {
    const key = `${size},${i},${j}`;
    const hit = this.cache.get(key);
    if (hit !== undefined) return hit;
    if (this.cache.size > 3000) this.cache.clear();
    const h = hashInts(this.seed, i, j, 2100 + size);
    const rng = new Rng(h);
    const big = size === BIG;
    const r = big ? rng.int(17, 38) : rng.int(5, 10);
    const pad = r + MARGIN;
    const x = i * size + rng.int(pad, Math.max(pad, size - pad));
    const z = j * size + rng.int(pad, Math.max(pad, size - pad));
    const y = big ? rng.int(84, 128) : rng.int(82, 140);
    let l: Island | null = { x, y, z, r, seed: h, main: false };
    // Rund um die Hauptinsel bleibt der Himmel frei; im Randstreifen beginnt noch nichts
    if (rng.next() > (big ? 0.78 : 0.42) || Math.hypot(x - RIM_CENTER.x, z - RIM_CENTER.z) < 58 + r || x - pad < RIM_X + 8) l = null;
    this.cache.set(key, l);
    return l;
  }

  /** Inseln, die eine Spalte (oder einen Punkt) berühren können. */
  private *near(x0: number, z0: number, x1: number, z1: number): Generator<Island> {
    const m = RIM_CENTER;
    if (x1 >= m.x - 52 && x0 <= m.x + 52 && z1 >= m.z - 52 && z0 <= m.z + 52) yield { x: m.x, y: m.y, z: m.z, r: 45, seed: hashInts(this.seed, 2099), main: true };
    for (const size of [BIG, SMALL])
      for (let j = Math.floor((z0 - MARGIN) / size); j <= Math.floor((z1 + MARGIN) / size); j++)
        for (let i = Math.floor((x0 - MARGIN) / size); i <= Math.floor((x1 + MARGIN) / size); i++) {
          const l = this.island(size, i, j);
          if (l && x1 >= l.x - l.r - MARGIN && x0 <= l.x + l.r + MARGIN && z1 >= l.z - l.r - MARGIN && z0 <= l.z + l.r + MARGIN) yield l;
        }
  }

  /** Ober- und Unterkante einer Insel an einer Stelle (null = daneben). */
  private body(l: Island, x: number, z: number): [number, number] | null {
    const d = Math.hypot(x - l.x, z - l.z) / l.r;
    const t = d / (1 + this.edge.noise2(x / 15, z / 15) * 0.2);
    if (t >= 1) return null;
    const flat = l.main ? Math.max(0, Math.min(1, (d * l.r - 36) / 6)) : 1;
    const top = l.y + Math.round(((this.relief.noise2(x / 19, z / 19) + 0.4) * Math.min(4, l.r * 0.12) - (t > 0.85 ? 1 : 0)) * flat);
    const depth = Math.pow(1 - t * t, 0.75) * l.r * 0.72 + this.edge.noise2(x / 5 + 60, z / 5) * 2.6;
    return [top, top - 1 - Math.max(1, Math.round(depth))];
  }

  sample(x: number, z: number): ColumnSample {
    let height = 0;
    for (const l of this.near(x, z, x, z)) {
      const b = this.body(l, x, z);
      if (b && b[0] > height) height = b[0];
    }
    return { height, biome: Biome.Rim, continentalness: 0 };
  }

  generateColumn(cx: number, cz: number): Uint16Array {
    const out = new Uint16Array(COLUMN_VOLUME);
    const x0 = cx * 16;
    const z0 = cz * 16;
    const put = (x: number, y: number, z: number, id: number, soft = false): void => {
      const [lx, lz] = [x - x0, z - z0];
      if (lx < 0 || lx > 15 || lz < 0 || lz > 15 || y < 1 || y >= WORLD_HEIGHT) return;
      const i = (y << 8) | (lz << 4) | lx;
      if (!soft || out[i] === AIR || out[i] === GLOW_FERN) out[i] = id;
    };
    const list = [...this.near(x0, z0, x0 + 15, z0 + 15)];
    for (const l of list)
      for (let z = z0; z < z0 + 16; z++)
        for (let x = x0; x < x0 + 16; x++) {
          const b = this.body(l, x, z);
          if (!b) continue;
          const [top, bottom] = b;
          for (let y = bottom; y <= top; y++) put(x, y, z, y === top ? STAR_MOSS : hashInts(this.seed, x >> 1, y >> 1, z >> 1) % 97 === 0 ? STAR_GLASS : RIM_STONE);
          const h = hashInts(this.seed, x, z, 2200);
          // Kristallzapfen an der Unterseite, Farne und einzelne Kristalle oben
          if (h % 23 === 0) for (let k = 1; k <= 1 + ((h >>> 8) % 4); k++) put(x, bottom - k, z, STAR_GLASS);
          const quiet = l.main && Math.hypot(x - l.x, z - l.z) < 20;
          if (!quiet && (h >>> 12) % 100 < 9) put(x, top + 1, z, GLOW_FERN, true);
          else if (!quiet && (h >>> 12) % 400 === 399) for (let k = 1; k <= 1 + ((h >>> 4) % 3); k++) put(x, top + k, z, STAR_GLASS, true);
        }
    for (const l of list) {
      this.trees(l, put);
      if (l.main) this.altar(put);
      else if (l.r >= 17 && l.seed % 3 === 0) this.shrine(l, put);
    }
    return out;
  }

  /** Silberbäume: schlanker Stamm, flache Krone in zwei Schirmen. */
  private trees(l: Island, put: (x: number, y: number, z: number, id: number, soft?: boolean) => void): void {
    if (l.r < 9) return;
    const rng = new Rng(hashInts(l.seed, 7));
    const n = l.main ? 9 : Math.round(l.r / 5);
    for (let k = 0; k < n; k++) {
      const a = rng.next() * Math.PI * 2;
      const d = l.main ? 24 + rng.next() * 11 : (0.25 + rng.next() * 0.5) * l.r;
      const [x, z] = [Math.round(l.x + Math.cos(a) * d), Math.round(l.z + Math.sin(a) * d)];
      const h = rng.int(4, 7);
      // Platz für Ankunft und Schrein
      if (l.main && Math.abs(x - l.x) < 7 && z > l.z) continue;
      if (!l.main && l.seed % 3 === 0 && Math.hypot(x - l.x, z - l.z) < 6) continue;
      const b = this.body(l, x, z);
      if (!b) continue;
      for (const [up, r] of [[h - 1, 2], [h, 1], [h + 1, 2], [h + 2, 1]] as const)
        for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) if (Math.abs(dx) + Math.abs(dz) <= r + (r === 2 ? 1 : 0)) put(x + dx, b[0] + up, z + dz, SILVER_LEAVES, true);
      for (let y = 1; y <= h; y++) put(x, b[0] + y, z, SILVER_LOG);
    }
  }

  /** Kokon in der Mitte, sechs dunkle Laternen auf Säulen, im Süden die Ankunft. */
  private altar(put: (x: number, y: number, z: number, id: number) => void): void {
    const { x, y, z } = RIM_CENTER;
    /** Gepflasterte Stelle ohne Bewuchs. */
    const pave = (px: number, pz: number, id: number): void => {
      put(px, y, pz, id);
      for (let k = 1; k <= 4; k++) put(px, y + k, pz, AIR);
    };
    for (let dz = -6; dz <= 6; dz++)
      for (let dx = -6; dx <= 6; dx++) {
        const d = Math.hypot(dx, dz);
        if (d <= 6.2) pave(x + dx, z + dz, d > 5.2 || (d > 2.2 && d < 3.2) ? RIM_BRICK : RIM_STONE);
      }
    put(x, y + 1, z, COCOON[0]);
    for (const [lx, ly, lz] of lanternSpots(x, y + 1, z)) {
      for (let k = y; k < ly; k++) put(lx, k, lz, RIM_BRICK);
      put(lx, ly, lz, STAR_LANTERN[0]);
    }
    const az = Math.floor(RIM_ARRIVAL.z);
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) if (Math.abs(dx) + Math.abs(dz) < 6) pave(x + dx, az + dz, (dx + dz) & 1 ? RIM_BRICK : RIM_STONE);
    // Weg zum Kokon
    for (let k = z + 7; k < az - 3; k++) for (let dx = -1; dx <= 1; dx++) pave(x + dx, k, hashInts(this.seed, x + dx, k, 2300) % 4 ? RIM_BRICK : STAR_MOSS);
    put(x, y + 1, az + 2, STAR_LENS[4 + 2]);
    for (const dx of [-3, 3]) {
      put(x + dx, y + 1, az, RIM_BRICK);
      put(x + dx, y + 2, az, STAR_GLASS);
    }
  }

  /** Kleiner Schrein mit Schatztruhe. */
  private shrine(l: Island, put: (x: number, y: number, z: number, id: number) => void): void {
    const b = this.body(l, l.x, l.z);
    if (!b) return;
    const y = b[0];
    for (let dz = -3; dz <= 3; dz++)
      for (let dx = -3; dx <= 3; dx++) {
        for (let k = 1; k <= 5; k++) put(l.x + dx, y + k, l.z + dz, AIR);
        for (let k = 0; k < 3; k++) put(l.x + dx, y - k, l.z + dz, RIM_BRICK);
        const corner = Math.abs(dx) === 3 && Math.abs(dz) === 3;
        if (corner) for (let k = 1; k <= 2 + ((l.seed >>> (dx + 3 + (dz + 3) * 2)) & 1); k++) put(l.x + dx, y + k, l.z + dz, RIM_BRICK);
      }
    put(l.x, y + 1, l.z, LOOT_CHEST);
    put(l.x + 1, y + 1, l.z, STAR_GLASS);
  }
}

/** Ergänzt einen Generator um den Sternenrand; alles andere bleibt, wie es ist. */
export class RimWorld implements WorldGenerator {
  readonly rim: RimGenerator;
  readonly version: number;
  readonly seed: number;
  readonly structures?: StructurePlanner;
  readonly landmarks?: LandmarkPlanner;
  readonly caves?: CaveLandscapes;

  constructor(private readonly base: WorldGenerator) {
    this.version = base.version;
    this.seed = base.seed;
    this.structures = base.structures;
    this.landmarks = base.landmarks;
    this.caves = base.caves;
    this.rim = new RimGenerator(base.seed);
  }

  sample(x: number, z: number): ColumnSample {
    return inRim(x) ? this.rim.sample(x, z) : this.base.sample(x, z);
  }

  generateColumn(cx: number, cz: number): Uint16Array {
    return cx >= RIM_CX ? this.rim.generateColumn(cx, cz) : this.base.generateColumn(cx, cz);
  }

  findSpawn(): { x: number; y: number; z: number } {
    return this.base.findSpawn();
  }
}
