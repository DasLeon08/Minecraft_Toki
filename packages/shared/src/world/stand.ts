/** Sichere Standorte: fester Boden, zwei freie Blöcke, kein Wasser, kein Kaktus. */
import { CACTUS, defs, FLUID_KIND } from '../registry/blocks';
import { collisionBoxes } from './shapes';

type GetBlock = (x: number, y: number, z: number) => number;

/** Passt hier ein Spieler hinein (Füsse und Kopf)? */
export const roomAt = (get: GetBlock, x: number, y: number, z: number): boolean => passable(get, x, y, z) && passable(get, x, y + 1, z);
const passable = (get: GetBlock, x: number, y: number, z: number): boolean => {
  const id = get(x, y, z);
  return FLUID_KIND[id] === 0 && collisionBoxes(id, get, x, y, z).length === 0;
};

/** Nächste Höhe (Füsse) um `y`, auf der man in dieser Säule stehen kann; sonst null. */
export function standHeight(get: GetBlock, x: number, y: number, z: number, range = 8): number | null {
  for (let d = 0; d <= range * 2; d++) {
    // y, y+1, y−1, y+2, y−2 …
    const fy = y + (d % 2 ? (d + 1) / 2 : -d / 2);
    const under = defs[get(x, fy - 1, z)];
    if (!under || FLUID_KIND[under.id] !== 0 || under.id === CACTUS || !collisionBoxes(under.id, get, x, fy - 1, z).some((b) => b[4] === 16)) continue;
    if (roomAt(get, x, fy, z)) return fy;
  }
  return null;
}
