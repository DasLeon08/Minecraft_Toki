/**
 * Eine Quelle für alle Blockformen: Kollision, Auswahl und Darstellung nutzen dieselben Quader.
 * Zäune, Mauern und Tore verbinden sich nach ihren Nachbarn.
 */
import { IS_OPAQUE, IS_SOLID, Shape, defs, type BlockDef, type Box } from '../registry/blocks';

export const FULL_BOX: readonly Box[] = [[0, 0, 0, 16, 16, 16]];
const NONE: readonly Box[] = [];
const PLANT_BOX: readonly Box[] = [[2, 0, 2, 14, 13, 14]];
const TORCH_BOX: readonly Box[] = [[6, 0, 6, 10, 11, 10]];
const WALL_TORCH_BOX: readonly (readonly Box[])[] = [
  [[6, 3, 10, 10, 14, 16]],
  [[0, 3, 6, 6, 14, 10]],
  [[6, 3, 0, 10, 14, 6]],
  [[10, 3, 6, 16, 14, 10]],
];

type GetBlock = (x: number, y: number, z: number) => number;

/** Arme eines Zauns/einer Mauer: Bit 0 = −Z, 1 = +X, 2 = +Z, 3 = −X. */
function armBoxes(mask: number, half: number, y0: number, y1: number): Box[] {
  const a = 8 - half;
  const b = 8 + half;
  const out: Box[] = [];
  if (mask & 1) out.push([a, y0, 0, b, y1, 8]);
  if (mask & 2) out.push([8, y0, a, 16, y1, b]);
  if (mask & 4) out.push([a, y0, 8, b, y1, 16]);
  if (mask & 8) out.push([0, y0, a, 8, y1, b]);
  return out;
}

const fenceRender: Box[][] = [];
const fenceCollide: Box[][] = [];
const wallRender: Box[][] = [];
const wallCollide: Box[][] = [];
for (let m = 0; m < 16; m++) {
  fenceRender.push([[6, 0, 6, 10, 16, 10], ...armBoxes(m, 1, 6, 9), ...armBoxes(m, 1, 12, 15)]);
  fenceCollide.push([[6, 0, 6, 10, 24, 10], ...armBoxes(m, 2, 0, 24)]);
  // Gerade Mauerstücke ohne Pfosten in der Mitte
  const straight = m === 5 || m === 10;
  wallRender.push([...(straight ? [] : ([[4, 0, 4, 12, 16, 12]] as Box[])), ...armBoxes(m, 3, 0, 14)]);
  wallCollide.push([[4, 0, 4, 12, 24, 12], ...armBoxes(m, 3, 0, 24)]);
}

function connects(self: BlockDef, id: number, side: number): boolean {
  if (id <= 0) return false;
  const d = defs[id];
  if (!d) return false;
  if (d.kind === 'fence' || d.kind === 'wall') return true;
  // Tore nur quer zu ihrer Durchgangsrichtung
  if (d.kind === 'gate') return ((d.state & 1) === 0) === (side === 1 || side === 3);
  void self;
  return IS_OPAQUE[id] === 1;
}

/** Verbindungsmaske aus den vier seitlichen Nachbarn (−Z, +X, +Z, −X). */
export function connectionMask(def: BlockDef, n: number, e: number, s: number, w: number): number {
  return (connects(def, n, 0) ? 1 : 0) | (connects(def, e, 1) ? 2 : 0) | (connects(def, s, 2) ? 4 : 0) | (connects(def, w, 3) ? 8 : 0);
}

/** Quader für die Darstellung (nur Shape.Box); Nachbarn als IDs. */
export function renderBoxes(def: BlockDef, n: number, e: number, s: number, w: number): readonly Box[] {
  if (def.kind === 'fence') return fenceRender[connectionMask(def, n, e, s, w)];
  if (def.kind === 'wall') return wallRender[connectionMask(def, n, e, s, w)];
  return def.boxes ?? NONE;
}

/** Kollisions-Quader in 1/16-Block relativ zum Block. */
export function collisionBoxes(id: number, get: GetBlock, x: number, y: number, z: number): readonly Box[] {
  if (id < 0) return FULL_BOX; // nicht geladen
  if (!IS_SOLID[id]) return NONE;
  const d = defs[id];
  if (d.shape !== Shape.Box) return FULL_BOX;
  if (d.kind === 'fence' || d.kind === 'wall') {
    const m = connectionMask(d, get(x, y, z - 1), get(x + 1, y, z), get(x, y, z + 1), get(x - 1, y, z));
    return d.kind === 'fence' ? fenceCollide[m] : wallCollide[m];
  }
  if (d.kind === 'gate') return GATE_COLLIDE[d.state & 1];
  return d.boxes ?? FULL_BOX;
}
const GATE_COLLIDE: readonly (readonly Box[])[] = [[[0, 0, 6, 16, 24, 10]], [[6, 0, 0, 10, 24, 16]]];

/** Fahnen: Der Mast ist dünn und das Tuch kein Block, darum zählt zum Anklicken etwas mehr. */
const FLAG_BOX: readonly (readonly Box[])[] = [[[5, 0, 5, 11, 16, 11]], [[0, 0, 13, 16, 16, 16]], [[0, 0, 0, 3, 16, 16]], [[0, 0, 0, 16, 16, 3]], [[13, 0, 0, 16, 16, 16]]];

const CANDLE_BOX: readonly Box[] = [[4, 0, 3, 12, 9, 12]];

/** Quader, die mit dem Fadenkreuz getroffen werden. */
export function selectionBoxes(id: number, get: GetBlock, x: number, y: number, z: number): readonly Box[] {
  const d = defs[id];
  if (!d || !d.selectable) return NONE;
  switch (d.shape) {
    case Shape.Cross:
      return PLANT_BOX;
    case Shape.Torch:
      if (d.kind === 'glimmfackel') return d.state % 5 === 0 ? TORCH_BOX : WALL_TORCH_BOX[(d.state % 5) - 1];
      return d.kind === 'torch' ? WALL_TORCH_BOX[d.state] : TORCH_BOX;
    case Shape.Box:
      if (d.kind === 'fahne') return FLAG_BOX[d.state];
      if (d.kind === 'kerze') return CANDLE_BOX;
      return renderBoxes(d, get(x, y, z - 1), get(x + 1, y, z), get(x, y, z + 1), get(x - 1, y, z));
    case Shape.Crop:
    case Shape.Rail:
    case Shape.Pennant:
      return d.boxes ?? PLANT_BOX;
    default:
      return FULL_BOX;
  }
}

/** Höhe der begehbaren Oberfläche eines Blocks (0 = keine). */
export function topHeight(id: number, get: GetBlock, x: number, y: number, z: number): number {
  let h = 0;
  for (const b of collisionBoxes(id, get, x, y, z)) h = Math.max(h, b[4]);
  return h / 16;
}
