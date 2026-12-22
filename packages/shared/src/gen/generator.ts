/** Gemeinsame Schnittstelle aller Generator-Versionen. */
import type { Biome } from './biomes';
import type { CaveLandscapes } from './caves';
import type { LandmarkPlanner } from './landmarks';
import type { StructurePlanner } from './structures';

export interface ColumnSample {
  height: number;
  biome: Biome;
  continentalness: number;
}

export interface WorldGenerator {
  readonly version: number;
  readonly seed: number;
  sample(x: number, z: number): ColumnSample;
  generateColumn(cx: number, cz: number): Uint16Array;
  findSpawn(): { x: number; y: number; z: number };
  /** Dörfer und Unterirdisches (ab Version 3), Wahrzeichen (ab Version 4). */
  readonly structures?: StructurePlanner;
  readonly landmarks?: LandmarkPlanner;
  /** Höhlenlandschaften (ab Version 5). */
  readonly caves?: CaveLandscapes;
}
