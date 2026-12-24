/** Geysire: Takt und Auftrieb. Beides folgt nur aus Ort und Uhrzeit, darum sind sich Client und Server immer einig. */
import { defs, FLUID_KIND, IS_OPAQUE } from '../registry/blocks';
import { AIR_VENT, GEYSER } from '../registry/blocksNacht';
import { hashInts } from '../util/hash';
import type { World } from '../world/World';

/** So hoch trägt die Dampfsäule (Blöcke über dem Geysir). */
export const GEYSER_HEIGHT = 15;
const BLAST = 100;
const RUMBLE = 50;

export type GeyserPhase = 'ruhe' | 'brodeln' | 'ausbruch';

/** Zustand eines Geysirs und Ticks seit Beginn dieser Phase. */
export function geyserAt(x: number, y: number, z: number, time: number): { phase: GeyserPhase; since: number } {
  const h = hashInts(x, y, z, 9203);
  const period = 340 + (h % 220);
  const t = (time + (h >>> 9)) % period;
  if (t < BLAST) return { phase: 'ausbruch', since: t };
  if (t >= period - RUMBLE) return { phase: 'brodeln', since: t - (period - RUMBLE) };
  return { phase: 'ruhe', since: t - BLAST };
}

/** Auftrieb in der Dampfsäule: 0 = keiner, sonst angestrebtes Steigtempo. */
export function geyserLift(world: World, x: number, y: number, z: number, time: number): number {
  const [bx, bz] = [Math.floor(x), Math.floor(z)];
  for (let d = 0; d <= GEYSER_HEIGHT; d++) {
    const by = Math.floor(y - 0.05) - d;
    const id = world.getBlock(bx, by, bz);
    if (id === GEYSER) {
      const g = geyserAt(bx, by, bz, time);
      // Der Strahl steigt in einer halben Sekunde auf volle Höhe
      if (g.phase !== 'ausbruch' || d > (g.since / 10) * GEYSER_HEIGHT) return 0;
      return 0.2 + 0.62 * (1 - d / GEYSER_HEIGHT);
    }
    if (IS_OPAQUE[id] || defs[id]?.solid) return 0;
  }
  return 0;
}

/** So hoch steigen die Blasen einer Luftquelle. */
export const VENT_HEIGHT = 14;

/** Abstand zur Luftquelle senkrecht darunter (−1 = keine). Die Blasen steigen nur durch Wasser. */
export function ventBelow(world: World, x: number, y: number, z: number): number {
  const [bx, by, bz] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  for (let d = 0; d <= VENT_HEIGHT; d++) {
    const id = world.getBlock(bx, by - d, bz);
    if (id === AIR_VENT) return d;
    if (FLUID_KIND[id] !== 1) return -1;
  }
  return -1;
}
