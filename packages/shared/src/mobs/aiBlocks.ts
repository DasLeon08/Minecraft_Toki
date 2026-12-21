/** Kleine Block-Helfer für die KI (hält die Importe übersichtlich). */
import { defs } from '../registry/blocks';

export { defs, DIRT, GRASS, IS_OPAQUE, isWater } from '../registry/blocks';

export function stateOfDoor(id: number): { open: boolean; upper: boolean } {
  const s = defs[id]?.state ?? 0;
  return { open: (s & 4) !== 0, upper: s >= 8 };
}
