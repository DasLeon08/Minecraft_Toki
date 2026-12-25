/**
 * Weltgenerierung (Generator 3 und 4). Version 4 hat dieselbe Landschaft, dazu Glimmerz und Wahrzeichen. Alle Funktionen sind rein und deterministisch:
 * gleicher Seed + gleiche Koordinaten → gleiche Blöcke (Client wie Server).
 */
import { CHUNK_SIZE, COLUMN_VOLUME, SEA_LEVEL, WORLD_HEIGHT } from '../constants';
import {
  ACACIA_LEAVES,
  AIR,
  BEDROCK,
  BERRY_BUSH,
  BIRCH_LEAVES,
  BROWN_MUSHROOM,
  CACTUS,
  CLAY,
  COAL_ORE,
  COPPER_ORE,
  DAISY,
  DEEP_GLIMM_ORE,
  DEEP_GOLD_ORE,
  DEEP_IRON_ORE,
  DEEP_LUMIT_ORE,
  DEEP_RUNE_ORE,
  DEEPSTONE,
  DIRT,
  DRY_SHRUB,
  EMBER_POPPY,
  FERN,
  GLIMM_ORE,
  GOLD_ORE,
  GRASS,
  GRAVEL,
  IRON_ORE,
  JUNGLE_LEAVES,
  LAVA,
  LAVENDER,
  LIGHT_CRYSTAL,
  LILY_PAD,
  LUMIT_ORE,
  MOSSY_COBBLE,
  OAK_LEAVES,
  PUMPKIN,
  REED,
  RUNE_ORE,
  SAND,
  SANDSTONE,
  SNOW,
  SNOW_LAYER,
  SNOWY_GRASS,
  SPOT_MUSHROOM,
  SPRUCE_LEAVES,
  STAR_FLOWER,
  STONE,
  SUNCUP,
  SWAMP_LEAVES,
  TALL_GRASS,
  WATER,
  isSeaBlock,
  IS_OPAQUE,
  FLUID_KIND,
} from '../registry/blocks';
import { AIR_VENT, CLAM, clamState, CORAL, SEA_PLANT, ASH, ASH_BLOOM, BASALT, EMBER_STONE, GEYSER, ICE, LEAF_PILE, MAPLE_LEAVES, SINTER } from '../registry/blocksNacht';
import { hashInts, Rng } from '../util/hash';
import { Biome, GENERATOR_VERSION, isSea } from './biomes';
import type { ColumnSample, WorldGenerator } from './generator';
import { CaveLandscapes } from './caves';
import { LandmarkPlanner } from './landmarks';
import { SimplexNoise } from './noise';
import { RimWorld } from './rim';
import { StructurePlanner } from './structures';
import { TerrainGeneratorV2 } from './terrainV2';
import { buildTree, type TreeKind } from './trees';

export type { ColumnSample, WorldGenerator } from './generator';

const idx = (x: number, y: number, z: number): number => (y << 8) | (z << 4) | x;

/** Pflanzen, die von Bäumen und Bauwerken überschrieben werden dürfen. */
const SOFT = new Set<number>([...SEA_PLANT, LEAF_PILE, ASH_BLOOM, TALL_GRASS, SUNCUP, EMBER_POPPY, DRY_SHRUB, BERRY_BUSH, FERN, LAVENDER, STAR_FLOWER, DAISY, BROWN_MUSHROOM, SPOT_MUSHROOM, SNOW_LAYER, REED]);
const LEAVES = new Set<number>([...MAPLE_LEAVES, OAK_LEAVES, BIRCH_LEAVES, SPRUCE_LEAVES, SWAMP_LEAVES, ACACIA_LEAVES, JUNGLE_LEAVES]);

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
function clamp01(t: number): number {
  return t < 0 ? 0 : t > 1 ? 1 : t;
}
function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

/** Stützpunkte: Kontinentalität → Grundhöhe. */
const HEIGHT_SPLINE: [number, number][] = [
  [-1.0, 24],
  [-0.5, 38],
  [-0.3, 52],
  [-0.2, 60],
  [-0.13, 64],
  [0.02, 67],
  [0.25, 73],
  [0.55, 82],
  [1.0, 94],
];

function spline(points: [number, number][], x: number): number {
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i];
    if (x <= x1) {
      const [x0, y0] = points[i - 1];
      return lerp(y0, y1, (x - x0) / (x1 - x0));
    }
  }
  return points[points.length - 1][1];
}

/** Schwellen der vulkanischen Hitze. */
const HOT = { field: 0.42, ash: 0.62, cone: 0.7, crater: 0.92 };
const CRATER_FLOOR = 80;
/** Lavaspiegel im Krater. */
const CRATER_LAVA = 88;

/** Erweiterte Stichprobe für die Generierung. */
export interface TerrainSample extends ColumnSample {
  /** 0–1: wie gebirgig (für Überhänge und Fels). */
  mountain: number;
  /** 0–1: Nähe zum Flusslauf. */
  river: number;
  /** Vulkanische Hitze (ab Generator 6): über 0,42 Geysirfeld, darüber Aschenland, Kegel und Krater. */
  hot: number;
  /** So kalt, dass flaches Wasser und Flüsse zufrieren (ab Generator 6). */
  icy: boolean;
}

export class TerrainGenerator implements WorldGenerator {
  private readonly continental: SimplexNoise;
  private readonly erosion: SimplexNoise;
  private readonly detail: SimplexNoise;
  private readonly ridge: SimplexNoise;
  private readonly temperature: SimplexNoise;
  private readonly humidity: SimplexNoise;
  private readonly cheese: SimplexNoise;
  private readonly spaghettiA: SimplexNoise;
  private readonly spaghettiB: SimplexNoise;
  private readonly riverNoise: SimplexNoise;
  private readonly variety: SimplexNoise;
  private readonly cliff: SimplexNoise;
  readonly structures: StructurePlanner;
  readonly landmarks?: LandmarkPlanner;
  readonly caves?: CaveLandscapes;
  /** Vulkanische Gegenden und ihre Becken (ab Version 6). */
  private readonly fire?: SimplexNoise;
  private readonly pools?: SimplexNoise;

  constructor(
    readonly seed: number,
    readonly version: number = GENERATOR_VERSION,
  ) {
    const n = (salt: number): SimplexNoise => new SimplexNoise(hashInts(seed, salt));
    this.continental = n(1);
    this.erosion = n(2);
    this.detail = n(3);
    this.ridge = n(4);
    this.temperature = n(5);
    this.humidity = n(6);
    this.cheese = n(7);
    this.spaghettiA = n(8);
    this.spaghettiB = n(9);
    this.riverNoise = n(10);
    this.variety = n(11);
    this.cliff = n(12);
    this.structures = new StructurePlanner(this);
    if (version >= 4) this.landmarks = new LandmarkPlanner(this);
    if (version >= 5) this.caves = new CaveLandscapes(seed);
    if (version >= 6) {
      this.fire = n(13);
      this.pools = n(14);
    }
  }

  /** Höhe, Biom und Zusatzwerte an einer Weltposition (rein, ohne Höhlen und Überhänge). */
  sample(x: number, z: number): TerrainSample {
    const c = this.continental.fbm2(x / 1100, z / 1100, 4);
    const e = this.erosion.fbm2(x / 560, z / 560, 3);
    const d = this.detail.fbm2(x / 110, z / 110, 4);
    const base = spline(HEIGHT_SPLINE, c * 1.6);
    const r = 1 - Math.abs(this.ridge.fbm2(x / 330, z / 330, 4));
    const mountain = smoothstep(0.02, 0.32, c) * smoothstep(0.12, -0.3, e);
    // Scharfe Grate: hohe Potenz des Kammrauschens
    const peaks = mountain * (r * r * 34 + Math.pow(r, 7) * 74);
    const hills = d * (3 + 10 * smoothstep(-0.1, 0.5, c)) * (1 - mountain * 0.4);
    let raw = base + hills + peaks;

    const t = this.temperature.fbm2(x / 1500, z / 1500, 3);
    const h = this.humidity.fbm2(x / 1250, z / 1250, 3);

    // Sumpf: feucht, gemässigt und tief gelegen → flach um den Meeresspiegel
    const swampness = smoothstep(0.3, 0.42, h) * smoothstep(-0.2, -0.08, t) * smoothstep(0.32, 0.2, t) * smoothstep(SEA_LEVEL + 16, SEA_LEVEL + 6, raw);
    if (swampness > 0) raw = lerp(raw, SEA_LEVEL - 0.4 + d * 2.2, swampness);

    // Flüsse folgen den Nulllinien eines eigenen Rauschens und schneiden Täler ins Land
    const rv = Math.abs(this.riverNoise.fbm2(x / 680, z / 680, 2)) + Math.abs(d) * 0.006;
    const land = smoothstep(-0.17, -0.1, c * 1.6) * (1 - smoothstep(0.35, 0.8, mountain)) * (1 - swampness);
    const valley = smoothstep(0.1, 0.024, rv) * land;
    const river = smoothstep(0.027, 0.014, rv) * land;
    if (valley > 0) raw = lerp(raw, Math.min(raw, SEA_LEVEL + 2 + (raw - SEA_LEVEL) * 0.18), valley);
    if (river > 0) raw = lerp(raw, SEA_LEVEL - 4.5 + d * 1.5, river);
    // Vulkanische Gegend: aussen flache Sinterterrassen, innen Asche, im Kern ein Kegel mit Krater
    let hot = 0;
    let steep = mountain;
    if (this.fire) {
      hot = this.fire.fbm2(x / 820, z / 820, 3) * 1.32 * smoothstep(-0.02, 0.1, c * 1.6) * (1 - swampness) * (1 - river);
      const zone = smoothstep(HOT.field - 0.1, HOT.field, hot);
      if (zone > 0) {
        steep *= 1 - zone;
        const ashy = smoothstep(HOT.ash - 0.03, HOT.ash + 0.03, hot);
        let flat = 71 + d * lerp(9, 6, ashy) + ashy * 2;
        // Stufen: im Geysirfeld drei Blöcke hoch, in der Asche zwei
        const tread = ashy > 0.5 ? 2 : 3;
        flat = Math.floor(flat / tread) * tread + 0.5;
        const cone = smoothstep(HOT.cone, HOT.crater, hot);
        flat += Math.pow(cone, 1.35) * 44;
        flat = lerp(flat, CRATER_FLOOR, smoothstep(HOT.crater, HOT.crater + 0.05, hot));
        raw = lerp(raw, flat, zone);
      }
    }
    // Meer: Im warmen Wasser wachsen Riffe bis dicht unter die Oberfläche, im kühlen stehen Tangwälder
    let sea: Biome = Biome.Ocean;
    if (this.pools && raw < SEA_LEVEL - 6 && river < 0.1) {
      const n = this.pools.noise2(x / 190 - 900, z / 190 + 700) + this.pools.noise2(x / 47 - 90, z / 47 + 40) * 0.22;
      const depth = SEA_LEVEL - raw;
      if (t > -0.1) {
        const reef = smoothstep(0.3, 0.52, n) * smoothstep(6, 11, depth);
        if (reef > 0) {
          raw = lerp(raw, SEA_LEVEL - 10 + d * 4 + this.pools.noise2(x / 14, z / 14) * 2.4, reef);
          if (reef > 0.35) sea = Biome.Reef;
        }
      } else if (n > 0.3 && depth > 7) sea = Biome.Kelp;
      if (sea === Biome.Ocean && t < 0.16 && n < -0.42 && depth > 7) sea = Biome.Kelp;
    }
    const height = Math.max(4, Math.min(WORLD_HEIGHT - 24, Math.floor(raw)));

    let biome: Biome;
    if (river > 0.5 && height < SEA_LEVEL) biome = Biome.River;
    else if (swampness > 0.5 && height >= SEA_LEVEL - 3) biome = Biome.Swamp;
    else if (height < SEA_LEVEL - 1) biome = sea;
    else if (height <= SEA_LEVEL + 2 && c * 1.6 < -0.1) biome = Biome.Beach;
    else if (hot > HOT.field) biome = hot > HOT.ash ? Biome.Ash : Biome.Geyser;
    else if (height > 102 || (mountain > 0.75 && height > 94)) biome = Biome.Mountains;
    else if (t > 0.2) biome = h < -0.06 ? Biome.Desert : h < 0.16 ? Biome.Savanna : Biome.Jungle;
    else if (t < -0.36) biome = Biome.Snowfields;
    else if (t < -0.15 && h > -0.2) biome = Biome.Taiga;
    else {
      const v = this.variety.fbm2(x / 600, z / 600, 2);
      if (this.fire && h > -0.02 && v < -0.12) biome = Biome.Autumn;
      else if (h > 0.04) biome = v > 0.24 ? Biome.BirchGrove : Biome.Forest;
      else biome = v > 0.18 ? Biome.Meadow : Biome.Plains;
    }
    return { height, biome, continentalness: c, mountain: steep, river, hot, icy: !!this.fire && t < -0.36 && (biome === Biome.River || biome === Biome.Snowfields || (height >= SEA_LEVEL - 6 && height < SEA_LEVEL)) };
  }

  /** Bereiche, in denen Höhlen bis an die Oberfläche reichen dürfen (dort stehen keine Bäume). */
  private entrance(x: number, z: number): number {
    return this.variety.noise2(x / 90 + 500, z / 90 - 300);
  }

  generateColumn(cx: number, cz: number): Uint16Array {
    const out = new Uint16Array(COLUMN_VOLUME);
    const heights = new Int16Array(256);
    const biomes = new Uint8Array(256);
    const icy = new Uint8Array(256);
    const x0 = cx * CHUNK_SIZE;
    const z0 = cz * CHUNK_SIZE;
    let maxHeight = 0;

    // 1) Grundgelände + Oberfläche
    for (let z = 0; z < 16; z++)
      for (let x = 0; x < 16; x++) {
        const s = this.sample(x0 + x, z0 + z);
        const i2 = (z << 4) | x;
        biomes[i2] = s.biome;
        icy[i2] = s.icy ? 1 : 0;
        heights[i2] = this.fillColumn(out, x, z, s, x0 + x, z0 + z);
        if (heights[i2] > maxHeight) maxHeight = heights[i2];
      }

    // 2) Höhlen, 3) Erze und Taschen
    this.carveCaves(out, cx, cz, heights, biomes, maxHeight);
    this.placeOres(out, cx, cz);
    this.caves?.decorate(out, cx, cz, heights);

    // 4) Wasser bis zum Meeresspiegel
    for (let z = 0; z < 16; z++)
      for (let x = 0; x < 16; x++)
        for (let y = heights[(z << 4) | x] + 1; y <= SEA_LEVEL; y++) {
          const i = idx(x, y, z);
          if (out[i] === AIR) out[i] = y === SEA_LEVEL && icy[(z << 4) | x] ? ICE[0] : WATER;
        }

    if (this.fire) {
      this.decorateHot(out, cx, cz, heights, biomes);
      this.decorateSea(out, cx, cz, heights, biomes);
    }

    // 5) Unterirdische Bauwerke, 6) Pflanzen, 7) Bäume, 8) Dörfer
    const put = this.writer(out, cx, cz);
    this.structures.applyUnderground(put, cx, cz);
    this.placePlants(out, cx, cz, heights, biomes);
    for (let nz = cz - 1; nz <= cz + 1; nz++) for (let nx = cx - 1; nx <= cx + 1; nx++) this.placeTrees(out, cx, cz, nx, nz);
    this.structures.applySurface(put, cx, cz);
    this.landmarks?.apply(put);
    this.caves?.prune(out);
    if (this.fire && biomes.some((b) => isSea(b))) this.pruneSea(out);
    return out;
  }

  /** Wrack und Halle ersetzen Boden und schneiden Tang ab: Loses verschwindet, Stängel bekommen ihre Spitze zurück. */
  private pruneSea(out: Uint16Array): void {
    const [stem, tip] = SEA_PLANT;
    for (let i = 256; i < (SEA_LEVEL + 1) << 8; i++) {
      const id = out[i];
      if (!isSeaBlock(id)) continue;
      const below = out[i - 256];
      const tang = id === stem || id === tip;
      if (!IS_OPAQUE[below] && !(tang && (below === stem || below === tip))) out[i] = WATER;
      else if (tang) out[i] = out[i + 256] === stem || out[i + 256] === tip ? stem : tip;
    }
  }

  /** Becken im Geysirfeld: je höher, desto näher an der Mitte. */
  private pool(x: number, z: number): number {
    return this.pools!.noise2(x / 15, z / 15) + this.pools!.noise2(x / 5.5 + 70, z / 5.5) * 0.16;
  }

  /** Abstand zur nächsten Glutspalte im Aschenland (klein = mittendrin). */
  private crack(x: number, z: number): number {
    return Math.abs(this.pools!.noise2(x / 38 + 300, z / 38 - 120) + this.pools!.noise2(x / 11 - 40, z / 11 + 40) * 0.1);
  }

  /** Warme Becken und Geysire im Geysirfeld, Glutspalten und Lavasee im Aschenland. */
  private decorateHot(out: Uint16Array, cx: number, cz: number, heights: Int16Array, biomes: Uint8Array): void {
    if (!biomes.some((b) => b === Biome.Geyser || b === Biome.Ash)) return;
    const [x0, z0] = [cx * 16, cz * 16];
    // Höhen samt Rand, damit Becken an der Spaltengrenze dicht bleiben
    const h = new Int16Array(18 * 18);
    const hotAt = new Float32Array(256);
    for (let z = -1; z <= 16; z++)
      for (let x = -1; x <= 16; x++) {
        const s = this.sample(x0 + x, z0 + z);
        h[(z + 1) * 18 + x + 1] = s.height;
        if (x >= 0 && x < 16 && z >= 0 && z < 16) hotAt[(z << 4) | x] = s.hot;
      }
    const level = (x: number, z: number): boolean => {
      const y = h[(z + 1) * 18 + x + 1];
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (h[(z + dz + 1) * 18 + x + dx + 1] !== y) return false;
      return true;
    };
    const set = (x: number, y: number, z: number, id: number): void => {
      if (x >= 0 && x < 16 && z >= 0 && z < 16) out[idx(x, y, z)] = id;
    };
    // Bauwerke räumen den Boden rundherum frei: dort weder Becken noch Spalten
    const built = (x: number, z: number): boolean => {
      for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]])
        if (this.structures.blocksTrees(x0 + x + dx, z0 + z + dz) || this.landmarks?.blocksTrees(x0 + x + dx, z0 + z + dz)) return true;
      return false;
    };
    const wet = new Uint8Array(256);
    for (let z = 0; z < 16; z++)
      for (let x = 0; x < 16; x++) {
        const i2 = (z << 4) | x;
        const y = heights[i2];
        if (out[idx(x, y, z)] === AIR || y !== h[(z + 1) * 18 + x + 1]) continue;
        if (biomes[i2] === Biome.Geyser) {
          const p = this.pool(x0 + x, z0 + z);
          if (p < 0.12 || out[idx(x, y, z)] === GRASS) continue;
          // Abstand zum Aschenland, sonst läuft ein Becken in eine Glutspalte
          if (p > 0.36 && hotAt[i2] < HOT.ash - 0.012 && level(x, z) && !built(x, z)) {
            wet[i2] = 1;
            for (let k = 0; k < 2; k++) out[idx(x, y - k, z)] = WATER;
            out[idx(x, y - 2, z)] = SINTER[p > 0.5 ? 2 : 1];
            out[idx(x, y - 3, z)] = SINTER[0];
            heights[i2] = y - 2;
          } else out[idx(x, y, z)] = SINTER[p > 0.24 ? 1 : p > 0.18 ? 2 : 0];
        } else if (biomes[i2] === Biome.Ash) {
          const heat = hotAt[i2];
          if (heat > HOT.crater) {
            // Kratersee
            for (let k = y + 1; k <= CRATER_LAVA; k++) if (out[idx(x, k, z)] === AIR) out[idx(x, k, z)] = LAVA;
            continue;
          }
          if (heat > HOT.cone) continue;
          const c = this.crack(x0 + x, z0 + z);
          if (c < 0.05 && heat > HOT.ash + 0.012 && level(x, z) && !built(x, z)) {
            out[idx(x, y, z)] = out[idx(x, y - 1, z)] = AIR;
            out[idx(x, y - 2, z)] = LAVA;
            out[idx(x, y - 3, z)] = EMBER_STONE;
            heights[i2] = y - 2;
          } else if (c < 0.1 && (hashInts(this.seed, x0 + x, z0 + z, 902) & 3) !== 0) out[idx(x, y, z)] = c < 0.075 ? EMBER_STONE : BASALT;
        }
      }
    // Geysire auf ebenem Sinter, manchmal mit einem Sinterturm daneben
    const rng = new Rng(hashInts(this.seed, cx, cz, 901));
    for (let a = 0; a < 5; a++) {
      const [x, z] = [rng.int(2, 13), rng.int(2, 13)];
      const tower = rng.next();
      const turn = rng.int(0, 3);
      const y = heights[(z << 4) | x];
      if (biomes[(z << 4) | x] !== Biome.Geyser || wet[(z << 4) | x] || !level(x, z) || y !== h[(z + 1) * 18 + x + 1] || !SINTER.includes(out[idx(x, y, z)])) continue;
      if (this.structures.blocksTrees(x0 + x, z0 + z) || this.landmarks?.blocksTrees(x0 + x, z0 + z)) continue;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (!wet[((z + dz) << 4) | (x + dx)]) set(x + dx, y, z + dz, SINTER[dx && dz ? 1 : 2]);
      out[idx(x, y, z)] = GEYSER;
      if (tower < 0.6) {
        const [tx, tz] = [x + [5, 0, -5, 0][turn], z + [0, 5, 0, -5][turn]];
        if (tx < 2 || tx > 13 || tz < 2 || tz > 13) break;
        const base = heights[(tz << 4) | tx];
        const top = y + 8 + rng.int(0, 4);
        for (let k = Math.min(base, y) - 1; k <= top; k++) {
          // Unten breit, oben ein Hut, dazwischen ein voller Kern
          const r = k > top - 3 || k < y + 3 ? 1.9 : 1.5;
          for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) if (Math.hypot(dx, dz) <= r) set(tx + dx, k, tz + dz, SINTER[k % 4 === 0 ? 1 : k === top ? 2 : 0]);
        }
        set(tx, top + 1, tz, LIGHT_CRYSTAL);
        set(tx, top, tz, RUNE_ORE);
        set(tx, top - 1, tz, rng.next() < 0.3 ? LUMIT_ORE : RUNE_ORE);
      }
      break;
    }
  }

  /** Bewuchs am Meeresgrund: Korallenköpfe, Fächer, Tang, Seegras, Muscheln und Luftquellen. */
  private decorateSea(out: Uint16Array, cx: number, cz: number, heights: Int16Array, biomes: Uint8Array): void {
    if (!biomes.some((b) => isSea(b))) return;
    const [x0, z0] = [cx * 16, cz * 16];
    const pools = this.pools!;
    const rng = new Rng(hashInts(this.seed, cx, cz, 911));
    const wet = (x: number, y: number, z: number): boolean => x >= 0 && x < 16 && z >= 0 && z < 16 && out[idx(x, y, z)] === WATER;
    const color = (wx: number, wz: number): number => ((Math.floor((pools.noise2(wx / 34 + 60, wz / 34 - 20) + 1) * 4.2) % 4) + 4) % 4;
    for (let z = 0; z < 16; z++)
      for (let x = 0; x < 16; x++) {
        const r = rng.next();
        const r2 = rng.next();
        const biome = biomes[(z << 4) | x] as Biome;
        const y = heights[(z << 4) | x];
        const depth = SEA_LEVEL - y;
        if (!isSea(biome) || depth < 3 || !wet(x, y + 1, z) || !IS_OPAQUE[out[idx(x, y, z)]]) continue;
        const [wx, wz] = [x0 + x, z0 + z];
        const plant = (dy: number, state: number): void => {
          out[idx(x, y + dy, z)] = SEA_PLANT[state];
        };
        if (biome === Biome.Reef) {
          const c = pools.noise2(wx / 6.5 + 33, wz / 6.5 - 12) + pools.noise2(wx / 2.9, wz / 2.9 + 50) * 0.35;
          if (c > 0.2) {
            // Zwei Wuchsformen, oben bleiben immer zwei Blöcke Wasser frei. Kopf: in der Mitte am höchsten.
            // Tisch: flache Platte auf einem dünnen Fuss, darunter kann man hindurchtauchen
            const k = color(wx, wz);
            const table = pools.noise2(wx / 24 - 8, wz / 24 + 90);
            const flat = table > 0.12;
            const top = Math.min(depth - 3, flat ? 2 + Math.floor(table * 4) : 1 + Math.floor((c - 0.2) * 6));
            const from = flat && c < 0.42 && top > 1 ? top : 0;
            for (let h = from; h <= top; h++) out[idx(x, y + h, z)] = CORAL[r2 < 0.05 ? (k + 1) & 3 : k];
            if (from > 0 && r2 > 0.7) plant(1, 2);
            if (depth - top > 2 && r < 0.42) out[idx(x, y + top + 1, z)] = SEA_PLANT[k === 3 ? 7 : 4 + k];
          } else if (r < 0.16) plant(1, 2);
          else if (r < 0.2) plant(1, 7);
          else if (r < 0.25) plant(1, 4 + Math.floor(r2 * 3));
        } else if (biome === Biome.Kelp) {
          if (r < 0.3 && depth > 5) {
            const tall = 2 + Math.floor(r2 * (depth - 4));
            for (let h = 1; h < tall; h++) plant(h, 0);
            plant(tall, 1);
          } else if (r < 0.55) plant(1, 2);
        } else if (depth > 20) {
          if (r < 0.014 && pools.noise2(wx / 40, wz / 40) > -0.1) plant(1, 3);
        } else if (r < 0.14 && pools.noise2(wx / 22 + 7, wz / 22) > 0.1) plant(1, 2);
      }
    // Riesenmuscheln und Luftquellen (höchstens je eine pro Spalte)
    const [mx, mz, vx, vz] = [rng.int(1, 14), rng.int(1, 14), rng.int(2, 13), rng.int(2, 13)];
    const [luck, inside, open, luck2] = [rng.next(), rng.next(), rng.next(), rng.next()];
    const ground = (x: number, z: number): number => (isSea(biomes[(z << 4) | x]) && heights[(z << 4) | x] < SEA_LEVEL - 4 ? heights[(z << 4) | x] : -1);
    const my = ground(mx, mz);
    if (my > 0 && luck < (biomes[(mz << 4) | mx] === Biome.Reef ? 0.3 : 0.05) && IS_OPAQUE[out[idx(mx, my, mz)]] && !CORAL.includes(out[idx(mx, my, mz)]) && FLUID_KIND[out[idx(mx, my + 1, mz)]] === 1)
      out[idx(mx, my + 1, mz)] = CLAM[clamState(open < 0.5, inside < 0.4 ? 2 : 0)];
    const vy = ground(vx, vz);
    if (vy > 0 && luck2 < 0.09 && SEA_LEVEL - vy > 7) {
      // Schornstein aus Basalt, darum herum ist alles frei
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++) {
          const gy = heights[((vz + dz) << 4) | (vx + dx)];
          for (let y = gy + 1; y <= SEA_LEVEL; y++) if (y > vy - 2) out[idx(vx + dx, y, vz + dz)] = WATER;
          if (Math.abs(gy - vy) < 3) out[idx(vx + dx, gy, vz + dz)] = BASALT;
        }
      out[idx(vx, vy, vz)] = AIR_VENT;
    }
  }

  /** Schreibt Weltkoordinaten, sofern sie in dieser Spalte liegen. */
  private writer(out: Uint16Array, cx: number, cz: number): BlockWriter {
    const x0 = cx * 16;
    const z0 = cz * 16;
    return {
      x0,
      z0,
      set: (x, y, z, id) => {
        const lx = x - x0;
        const lz = z - z0;
        if (lx < 0 || lx > 15 || lz < 0 || lz > 15 || y < 1 || y >= WORLD_HEIGHT) return;
        out[idx(lx, y, lz)] = id;
      },
      get: (x, y, z) => {
        const lx = x - x0;
        const lz = z - z0;
        if (lx < 0 || lx > 15 || lz < 0 || lz > 15 || y < 0 || y >= WORLD_HEIGHT) return -1;
        return out[idx(lx, y, lz)];
      },
    };
  }

  /** Füllt eine Säule und gibt die tatsächliche Oberkante zurück. */
  private fillColumn(out: Uint16Array, x: number, z: number, s: TerrainSample, wx: number, wz: number): number {
    const local = hashInts(this.seed, wx, wz, 101);
    const { height, biome } = s;
    out[idx(x, 0, z)] = BEDROCK;
    const underwater = height < SEA_LEVEL;
    let top = GRASS;
    let filler = DIRT;
    let fillerDepth = 3 + (local & 1);
    let deep = STONE;
    let deepDepth = 0;
    switch (biome) {
      case Biome.Reef:
        top = filler = SAND;
        fillerDepth = 3;
        break;
      case Biome.Ocean:
      case Biome.Kelp:
        top = height > 48 ? SAND : (local & 3) === 0 ? CLAY : GRAVEL;
        filler = top;
        fillerDepth = 2;
        break;
      case Biome.River:
        top = height > SEA_LEVEL - 3 ? SAND : (local & 7) === 0 ? CLAY : GRAVEL;
        filler = top;
        fillerDepth = 2;
        break;
      case Biome.Beach:
        top = filler = SAND;
        deep = SANDSTONE;
        deepDepth = 2;
        break;
      case Biome.Desert:
        top = filler = SAND;
        fillerDepth = 4;
        deep = SANDSTONE;
        deepDepth = 5;
        break;
      case Biome.Mountains: {
        // Hoch oben Schnee, an Hängen Fels, in flachen Lagen Gras
        const snowline = 124 + (local & 3) - 2;
        top = height > snowline ? SNOW : height > 112 || (local & 7) > 4 ? STONE : GRASS;
        filler = top === GRASS ? DIRT : top === SNOW ? SNOW : STONE;
        fillerDepth = top === SNOW ? 1 : 2;
        break;
      }
      case Biome.Snowfields:
      case Biome.Taiga:
        top = underwater ? GRAVEL : biome === Biome.Snowfields ? SNOWY_GRASS : GRASS;
        break;
      case Biome.Swamp:
        top = underwater ? ((local & 3) === 0 ? CLAY : DIRT) : GRASS;
        break;
      case Biome.Geyser:
        // Am Rand noch Wiese, weiter innen nur Sinter
        top = s.hot < HOT.field + 0.05 + (local & 15) * 0.003 ? GRASS : SINTER[0];
        filler = SINTER[0];
        fillerDepth = 3;
        break;
      case Biome.Ash: {
        const cone = smoothstep(HOT.cone, HOT.crater, s.hot);
        top = cone > 0.35 + (local & 7) * 0.03 ? ((local & 31) < cone * 7 ? EMBER_STONE : BASALT) : ASH;
        filler = cone > 0.35 ? BASALT : ASH;
        fillerDepth = 2;
        deep = BASALT;
        deepDepth = 7;
        break;
      }
      default:
        if (underwater) top = filler = height < SEA_LEVEL - 3 ? GRAVEL : SAND;
        break;
    }
    // Überhänge und Felsvorsprünge im Gebirge
    const rough = s.mountain > 0.35 && height > 84 ? smoothstep(0.35, 0.8, s.mountain) : 0;
    let surface = height;
    if (rough > 0) {
      const reach = Math.round(16 * rough);
      for (let y = height + reach; y > height - reach; y--) {
        const n = this.cliff.noise3(wx / 26, y / 17, wz / 26) + this.cliff.noise3(wx / 11, y / 9, wz / 11) * 0.35;
        if ((height - y) / (12 * rough) + n > 0.08) {
          surface = y;
          break;
        }
      }
    }
    const deepLine = 22 + ((local >>> 8) & 3) + Math.round(this.variety.noise2(wx / 60, wz / 60) * 3);
    let run = 0;
    for (let y = surface; y >= 1; y--) {
      if (rough > 0 && y < surface && y > height - 16 * rough) {
        const n = this.cliff.noise3(wx / 26, y / 17, wz / 26) + this.cliff.noise3(wx / 11, y / 9, wz / 11) * 0.35;
        if ((height - y) / (12 * rough) + n <= 0.08) {
          run = 0;
          continue;
        }
      }
      let id: number;
      if (y <= 3 && ((local >>> (y * 3)) & 7) < 4 - y) id = BEDROCK;
      else if (run === 0) id = top;
      else if (run <= fillerDepth) id = filler;
      else if (run <= fillerDepth + deepDepth) id = deep;
      else id = y < deepLine ? DEEPSTONE : STONE;
      out[idx(x, y, z)] = id;
      run++;
    }
    return surface;
  }

  private carveCaves(out: Uint16Array, cx: number, cz: number, heights: Int16Array, biomes: Uint8Array, maxHeight: number): void {
    const STEP = 4;
    const NX = 16 / STEP + 1;
    const ny = Math.ceil(Math.min(WORLD_HEIGHT, maxHeight + 8) / STEP + 1);
    const grid = new Float32Array(NX * NX * ny * 2);
    const x0 = cx * 16;
    const z0 = cz * 16;
    for (let gy = 0; gy < ny; gy++)
      for (let gz = 0; gz < NX; gz++)
        for (let gx = 0; gx < NX; gx++) {
          const wx = x0 + gx * STEP;
          const wy = gy * STEP;
          const wz = z0 + gz * STEP;
          const g = ((gy * NX + gz) * NX + gx) * 2;
          grid[g] = this.cheese.noise3(wx / 64, wy / 34, wz / 64);
          const a = this.spaghettiA.noise3(wx / 74, wy / 46, wz / 74);
          const b = this.spaghettiB.noise3(wx / 74, wy / 46, wz / 74);
          grid[g + 1] = a * a + b * b;
        }
    const at = (gx: number, gy: number, gz: number, ch: number): number => grid[((gy * NX + gz) * NX + gx) * 2 + ch];
    const sampleGrid = (x: number, y: number, z: number, ch: number): number => {
      const ix = Math.min(NX - 2, x >> 2);
      const iy = Math.min(ny - 2, y >> 2);
      const iz = Math.min(NX - 2, z >> 2);
      const tx = x / STEP - ix;
      const ty = y / STEP - iy;
      const tz = z / STEP - iz;
      const c00 = lerp(at(ix, iy, iz, ch), at(ix + 1, iy, iz, ch), tx);
      const c10 = lerp(at(ix, iy + 1, iz, ch), at(ix + 1, iy + 1, iz, ch), tx);
      const c01 = lerp(at(ix, iy, iz + 1, ch), at(ix + 1, iy, iz + 1, ch), tx);
      const c11 = lerp(at(ix, iy + 1, iz + 1, ch), at(ix + 1, iy + 1, iz + 1, ch), tx);
      return lerp(lerp(c00, c10, ty), lerp(c01, c11, ty), tz);
    };

    for (let z = 0; z < 16; z++)
      for (let x = 0; x < 16; x++) {
        const i2 = (z << 4) | x;
        const h = heights[i2];
        const biome = biomes[i2] as Biome;
        const nearWater = isSea(biome) || biome === Biome.River || biome === Biome.Beach || biome === Biome.Swamp || biome === Biome.Geyser || biome === Biome.Ash || h < SEA_LEVEL + 4;
        const open = !nearWater && this.entrance(x0 + x, z0 + z) > 0.42;
        const spaghettiTop = nearWater ? h - 7 : open ? h : h - 5;
        const cheeseTop = h - 12;
        // Höhlenlandschaften haben weitere Hallen
        const wide = this.caves ? this.caves.at(x0 + x, z0 + z).core * 0.13 : 0;
        for (let y = 4; y <= spaghettiTop; y++) {
          const i = idx(x, y, z);
          const id = out[i];
          if (id === AIR || id === BEDROCK) continue;
          // Grosse Hallen werden nach unten weiter und höher
          const hall = y <= cheeseTop && sampleGrid(x, y, z, 0) > 0.56 - smoothstep(56, 10, y) * 0.16 - wide;
          if (!hall && sampleGrid(x, y, z, 1) >= 0.0042) continue;
          out[i] = y <= 9 ? LAVA : AIR;
        }
      }
  }

  private placeOres(out: Uint16Array, cx: number, cz: number): void {
    // [Erz, Variante im Tiefenstein, Adern, minY, maxY, min. Grösse, max. Grösse, Salz]
    const veins: [number, number, number, number, number, number, number, number][] = [
      [COAL_ORE, 0, 18, 24, 136, 5, 13, 201],
      [COPPER_ORE, 0, 11, 26, 96, 5, 11, 206],
      [IRON_ORE, DEEP_IRON_ORE, 13, 5, 76, 4, 9, 202],
      [GOLD_ORE, DEEP_GOLD_ORE, 4, 5, 34, 4, 8, 207],
      [LUMIT_ORE, DEEP_LUMIT_ORE, 3, 5, 18, 2, 6, 205],
      [RUNE_ORE, DEEP_RUNE_ORE, 4, 5, 26, 3, 6, 208],
      [GRAVEL, GRAVEL, 5, 5, 100, 10, 24, 203],
      [DIRT, 0, 6, 24, 100, 10, 24, 204],
      [MOSSY_COBBLE, 0, 1, 24, 60, 6, 14, 209],
    ];
    if (this.version >= 4) veins.push([GLIMM_ORE, DEEP_GLIMM_ORE, 6, 5, 32, 3, 7, 210]);
    for (const [id, deepId, count, minY, maxY, minSize, maxSize, salt] of veins) {
      const rng = new Rng(hashInts(this.seed, cx, cz, salt));
      for (let v = 0; v < count; v++) {
        let x = rng.next() * 16;
        let y = minY + rng.next() * (maxY - minY);
        let z = rng.next() * 16;
        const size = rng.int(minSize, maxSize);
        for (let s = 0; s < size; s++) {
          const bx = Math.floor(x);
          const by = Math.floor(y);
          const bz = Math.floor(z);
          if (bx >= 0 && bx < 16 && bz >= 0 && bz < 16 && by > 0 && by < WORLD_HEIGHT) {
            const i = idx(bx, by, bz);
            if (out[i] === STONE) out[i] = id;
            else if (out[i] === DEEPSTONE && deepId) out[i] = deepId;
          }
          x += rng.next() * 2 - 1;
          y += rng.next() * 1.4 - 0.7;
          z += rng.next() * 2 - 1;
        }
      }
    }
  }

  private placePlants(out: Uint16Array, cx: number, cz: number, heights: Int16Array, biomes: Uint8Array): void {
    const x0 = cx * 16;
    const z0 = cz * 16;
    for (let z = 0; z < 16; z++)
      for (let x = 0; x < 16; x++) {
        const i2 = (z << 4) | x;
        const h = heights[i2];
        if (h + 1 >= WORLD_HEIGHT) continue;
        const ground = out[idx(x, h, z)];
        const above = idx(x, h + 1, z);
        const biome = biomes[i2] as Biome;
        const r = hashInts(this.seed, x0 + x, z0 + z, 301) / 4294967296;
        // Schneedecke in kalten Biomen und auf Bergen
        if (out[above] === AIR && (biome === Biome.Snowfields || (biome === Biome.Taiga && r > 0.35) || (biome === Biome.Mountains && h > 116))) {
          if (ground === SNOWY_GRASS || ground === GRASS || ground === STONE) out[above] = SNOW_LAYER;
        }
        if (biome === Biome.Swamp && out[idx(x, SEA_LEVEL, z)] === WATER && r < 0.07) {
          if (out[idx(x, SEA_LEVEL + 1, z)] === AIR) out[idx(x, SEA_LEVEL + 1, z)] = LILY_PAD;
          continue;
        }
        if (out[above] !== AIR) continue;
        // Schilf direkt am Wasser
        if ((ground === GRASS || ground === SAND || ground === DIRT) && h === SEA_LEVEL && r > 0.72 && biome !== Biome.Snowfields) {
          const wet = [
            [x - 1, z],
            [x + 1, z],
            [x, z - 1],
            [x, z + 1],
          ].some(([a, b]) => a >= 0 && a < 16 && b >= 0 && b < 16 && out[idx(a, h, b)] === WATER);
          if (wet) {
            const n = 1 + ((hashInts(this.seed, x0 + x, z0 + z, 302) >>> 4) % 3);
            for (let k = 0; k < n; k++) out[idx(x, h + 1 + k, z)] = REED;
            continue;
          }
        }
        if (ground === ASH) {
          if (biome === Biome.Ash) out[above] = r < 0.012 ? ASH_BLOOM : r > 0.99 ? DRY_SHRUB : AIR;
          continue;
        }
        if (ground === SAND) {
          if (biome === Biome.Desert && r < 0.01) out[above] = DRY_SHRUB;
          continue;
        }
        if (ground !== GRASS) continue;
        // Blumen wachsen in Gruppen: ein eigenes Rauschen bestimmt Art und Dichte
        const patch = this.variety.noise2((x0 + x) / 22 + 90, (z0 + z) / 22 + 90);
        const flower = patch > 0.3 ? SUNCUP : patch > 0 ? DAISY : patch > -0.3 ? EMBER_POPPY : STAR_FLOWER;
        out[above] = this.plantFor(biome, r, flower, patch);
      }
    // Kürbisfeld, selten
    const rng = new Rng(hashInts(this.seed, cx, cz, 303));
    if (rng.next() < 0.018) {
      for (let k = 0; k < 9; k++) {
        const x = rng.int(3, 12);
        const z = rng.int(3, 12);
        const h = heights[(z << 4) | x];
        const i = idx(x, h + 1, z);
        if (out[idx(x, h, z)] === GRASS && (out[i] === AIR || SOFT.has(out[i]))) out[i] = PUMPKIN;
      }
    }
  }

  private plantFor(biome: Biome, r: number, flower: number, patch: number): number {
    switch (biome) {
      case Biome.Meadow:
        return r < 0.2 ? TALL_GRASS : r < 0.36 ? flower : r < 0.4 && patch > 0.1 ? LAVENDER : AIR;
      case Biome.Plains:
        return r < 0.17 ? TALL_GRASS : r < 0.195 ? flower : AIR;
      case Biome.Savanna:
        return r < 0.26 ? TALL_GRASS : r > 0.997 ? DRY_SHRUB : AIR;
      case Biome.BirchGrove:
        return r < 0.09 ? TALL_GRASS : r < 0.13 ? LAVENDER : r < 0.145 ? flower : AIR;
      case Biome.Forest:
        return r < 0.08 ? TALL_GRASS : r < 0.13 ? FERN : r < 0.145 ? flower : r > 0.994 ? BERRY_BUSH : r > 0.989 ? BROWN_MUSHROOM : AIR;
      case Biome.Autumn:
        return r < 0.06 ? TALL_GRASS : r < 0.09 ? FERN : r < 0.3 ? LEAF_PILE : r > 0.992 ? BERRY_BUSH : r > 0.984 ? BROWN_MUSHROOM : r > 0.98 ? SPOT_MUSHROOM : AIR;
      case Biome.Geyser:
        return r < 0.12 ? TALL_GRASS : r < 0.14 ? DAISY : AIR;
      case Biome.Taiga:
        return r < 0.16 ? FERN : r < 0.18 ? TALL_GRASS : r > 0.99 ? BERRY_BUSH : r > 0.982 ? BROWN_MUSHROOM : AIR;
      case Biome.Jungle:
        return r < 0.24 ? TALL_GRASS : r < 0.4 ? FERN : r < 0.412 ? flower : AIR;
      case Biome.Swamp:
        return r < 0.1 ? TALL_GRASS : r < 0.13 ? BROWN_MUSHROOM : r < 0.15 ? SPOT_MUSHROOM : AIR;
      case Biome.Mountains:
        return r < 0.06 ? TALL_GRASS : r < 0.07 ? STAR_FLOWER : AIR;
      default:
        return r < 0.05 ? TALL_GRASS : AIR;
    }
  }

  private placeTrees(out: Uint16Array, cx: number, cz: number, ox: number, oz: number): void {
    const rng = new Rng(hashInts(this.seed, ox, oz, 401));
    const placed: [number, number][] = [];
    for (let a = 0; a < 18; a++) {
      const wx = ox * 16 + rng.int(0, 15);
      const wz = oz * 16 + rng.int(0, 15);
      const roll = rng.next();
      const pick = rng.next();
      const treeSeed = hashInts(this.seed, wx, wz, 402);
      if (placed.some(([x, z]) => Math.abs(x - wx) < 3 && Math.abs(z - wz) < 3)) continue;
      const s = this.sample(wx, wz);
      if (s.height < SEA_LEVEL || s.height > WORLD_HEIGHT - 40 || s.river > 0.2) continue;
      let kind: TreeKind | 'cactus' | null = null;
      switch (s.biome) {
        case Biome.Forest:
          if (roll < 0.62) kind = pick < 0.2 ? 'birch' : pick > 0.9 ? 'bigoak' : 'oak';
          break;
        case Biome.Autumn:
          if (roll < 0.55) kind = pick < 0.86 ? 'maple' : pick < 0.94 ? 'birch' : 'oak';
          break;
        case Biome.Ash:
          if (roll < 0.14 && s.hot < HOT.cone + 0.05 && this.crack(wx, wz) > 0.12) kind = 'charred';
          break;
        case Biome.BirchGrove:
          if (roll < 0.5) kind = pick < 0.92 ? 'birch' : 'oak';
          break;
        case Biome.Plains:
          if (roll < 0.03) kind = pick < 0.35 ? 'bigoak' : 'oak';
          break;
        case Biome.Meadow:
          if (roll < 0.018) kind = pick < 0.5 ? 'bigoak' : 'birch';
          break;
        case Biome.Snowfields:
          if (roll < 0.05) kind = 'spruce';
          break;
        case Biome.Taiga:
          if (roll < 0.52) kind = 'spruce';
          break;
        case Biome.Swamp:
          if (roll < 0.2 && s.height >= SEA_LEVEL) kind = 'swamp';
          break;
        case Biome.Savanna:
          if (roll < 0.09) kind = 'acacia';
          break;
        case Biome.Jungle:
          if (roll < 0.85) kind = pick < 0.45 ? 'bush' : 'jungle';
          break;
        case Biome.Desert:
          if (roll < 0.08) kind = 'cactus';
          break;
        case Biome.Mountains:
          if (roll < 0.06 && s.height < 112 && s.mountain < 0.35) kind = 'spruce';
          break;
        default:
          break;
      }
      if (!kind || s.mountain > 0.35 || (kind !== 'cactus' && s.hot < HOT.field && this.entrance(wx, wz) > 0.36) || this.structures.blocksTrees(wx, wz) || this.landmarks?.blocksTrees(wx, wz)) continue;
      placed.push([wx, wz]);
      const lx = wx - cx * 16;
      const lz = wz - cz * 16;
      const base = s.height + 1;
      if (kind === 'cactus') {
        const n = 1 + (treeSeed % 3);
        for (let y = 0; y < n; y++) this.put(out, lx, base + y, lz, CACTUS, true);
        continue;
      }
      buildTree(kind, new Rng(treeSeed), (dx, dy, dz, id, log) => this.put(out, lx + dx, base + dy, lz + dz, id, log));
      if (lx >= 0 && lx < 16 && lz >= 0 && lz < 16) {
        const g = idx(lx, base - 1, lz);
        if (out[g] === GRASS || out[g] === SNOWY_GRASS) out[g] = DIRT;
      }
    }
  }

  /** Schreibt einen Baumblock, sofern er in der aktuellen Spalte liegt. */
  private put(out: Uint16Array, x: number, y: number, z: number, id: number, force: boolean): void {
    if (x < 0 || x > 15 || z < 0 || z > 15 || y <= 0 || y >= WORLD_HEIGHT) return;
    const i = idx(x, y, z);
    const cur = out[i];
    if (cur === AIR || SOFT.has(cur) || (force && (LEAVES.has(cur) || cur === WATER))) out[i] = id;
  }

  /** Sucht eine trockene Startposition in der Nähe des Ursprungs. */
  /** Steigt das Gelände in der Nähe höchstens einen Block je paar Schritte? */
  private isFlat(x: number, z: number, height: number): boolean {
    for (const [r, most] of [[3, 1], [8, 3]] as const)
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const h = this.sample(Math.round(x + Math.cos(a) * r), Math.round(z + Math.sin(a) * r)).height;
        if (Math.abs(h - height) > most || h <= SEA_LEVEL) return false;
      }
    return true;
  }

  findSpawn(): { x: number; y: number; z: number } {
    const good = new Set([Biome.Plains, Biome.Forest, Biome.Meadow, Biome.BirchGrove, Biome.Savanna, ...(this.version < 6 ? [] : [Biome.Autumn])]);
    let hillside: { x: number; y: number; z: number } | undefined;
    for (let r = 0; r < 64; r++) {
      const steps = r === 0 ? 1 : r * 8;
      for (let i = 0; i < steps; i++) {
        const angle = (i / steps) * Math.PI * 2;
        const x = Math.round(Math.cos(angle) * r * 24);
        const z = Math.round(Math.sin(angle) * r * 24);
        const s = this.sample(x, z);
        if (!good.has(s.biome) || s.height <= SEA_LEVEL || s.mountain >= 0.3 || this.entrance(x, z) >= 0.3 || this.structures.blocksTrees(x, z) || this.landmarks?.blocksTrees(x, z)) continue;
        const spot = { x: x + 0.5, y: s.height + 1, z: z + 0.5 };
        // Neue Welten beginnen auf ebenem Boden, nicht am Hang (alte behalten ihren Startpunkt)
        if (this.version < 6 || this.isFlat(x, z, s.height)) return spot;
        hillside ??= spot;
      }
      if (hillside && r > 20) return hillside;
    }
    if (hillside) return hillside;
    const s = this.sample(0, 0);
    return { x: 0.5, y: Math.max(s.height, SEA_LEVEL) + 1, z: 0.5 };
  }
}

/** Zugriff auf die gerade erzeugte Spalte in Weltkoordinaten (ausserhalb: −1 bzw. ohne Wirkung). */
export interface BlockWriter {
  readonly x0: number;
  readonly z0: number;
  set(x: number, y: number, z: number, id: number): void;
  get(x: number, y: number, z: number): number;
}

/** Kennt diese Spielversion den Generator einer Welt? */
export function knownGenerator(version: unknown): version is number {
  return Number.isInteger(version) && (version as number) >= 2 && (version as number) <= GENERATOR_VERSION;
}

/** Erstellt den passenden Generator; bestehende Welten behalten ihre Landschaft. */
export function createGenerator(seed: number, version: number | undefined = GENERATOR_VERSION): WorldGenerator {
  return new RimWorld(version < 3 ? new TerrainGeneratorV2(seed) : new TerrainGenerator(seed, Math.min(version, GENERATOR_VERSION)));
}
