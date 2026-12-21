/** Gemeinsame Schnittstelle aller Generator-Versionen. */
import type { Biome } from './biomes';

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
}
