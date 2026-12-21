import { FLUID_KIND, getBlock, isLava, isWater, LAVA_LEVEL, WATER_LEVEL } from '../registry/blocks';
import { FULL_BOX, selectionBoxes } from './shapes';
import type { World } from './World';

export interface RayHit {
  x: number;
  y: number;
  z: number;
  /** Normale der getroffenen Fläche. */
  nx: number;
  ny: number;
  nz: number;
  id: number;
  distance: number;
  /** Trefferpunkt innerhalb des Blocks (0–1), für die Ausrichtung beim Platzieren. */
  hx: number;
  hy: number;
  hz: number;
}

/** DDA-Raycast durch das Blockgitter (Amanatides & Woo). */
export function raycast(
  world: World,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDist: number,
  /** Auch Flüssigkeitsquellen treffen (für Eimer). */
  fluids = false,
): RayHit | null {
  const len = Math.hypot(dx, dy, dz);
  if (len === 0) return null;
  dx /= len;
  dy /= len;
  dz /= len;
  let x = Math.floor(ox);
  let y = Math.floor(oy);
  let z = Math.floor(oz);
  const stepX = dx > 0 ? 1 : -1;
  const stepY = dy > 0 ? 1 : -1;
  const stepZ = dz > 0 ? 1 : -1;
  const tDeltaX = dx !== 0 ? Math.abs(1 / dx) : Infinity;
  const tDeltaY = dy !== 0 ? Math.abs(1 / dy) : Infinity;
  const tDeltaZ = dz !== 0 ? Math.abs(1 / dz) : Infinity;
  let tMaxX = dx !== 0 ? (dx > 0 ? x + 1 - ox : ox - x) * tDeltaX : Infinity;
  let tMaxY = dy !== 0 ? (dy > 0 ? y + 1 - oy : oy - y) * tDeltaY : Infinity;
  let tMaxZ = dz !== 0 ? (dz > 0 ? z + 1 - oz : oz - z) * tDeltaZ : Infinity;
  let nx = 0;
  let ny = 0;
  let nz = 0;
  let t = 0;
  const get = (a: number, b: number, c: number): number => world.getBlock(a, b, c);
  while (t <= maxDist) {
    const id = get(x, y, z);
    const source = fluids && FLUID_KIND[id] !== 0 && (isWater(id) ? WATER_LEVEL[id] === 0 : isLava(id) && LAVA_LEVEL[id] === 0);
    if (source || getBlock(id).selectable) {
      const boxes = source ? FULL_BOX : selectionBoxes(id, get, x, y, z);
      if (boxes === FULL_BOX) {
        return { x, y, z, nx, ny, nz, id, distance: t, hx: ox + dx * t - x, hy: oy + dy * t - y, hz: oz + dz * t - z };
      }
      // Genau gegen die Quader des Blocks prüfen
      let best = Infinity;
      let bn: [number, number, number] = [0, 0, 0];
      for (const b of boxes) {
        const h = rayBox(ox, oy, oz, dx, dy, dz, x + b[0] / 16, y + b[1] / 16, z + b[2] / 16, x + b[3] / 16, y + b[4] / 16, z + b[5] / 16);
        if (h && h.t < best && h.t <= maxDist) {
          best = h.t;
          bn = h.n;
        }
      }
      if (best < Infinity)
        return { x, y, z, nx: bn[0], ny: bn[1], nz: bn[2], id, distance: best, hx: ox + dx * best - x, hy: oy + dy * best - y, hz: oz + dz * best - z };
    }
    if (tMaxX < tMaxY && tMaxX < tMaxZ) {
      x += stepX;
      t = tMaxX;
      tMaxX += tDeltaX;
      nx = -stepX;
      ny = 0;
      nz = 0;
    } else if (tMaxY < tMaxZ) {
      y += stepY;
      t = tMaxY;
      tMaxY += tDeltaY;
      nx = 0;
      ny = -stepY;
      nz = 0;
    } else {
      z += stepZ;
      t = tMaxZ;
      tMaxZ += tDeltaZ;
      nx = 0;
      ny = 0;
      nz = -stepZ;
    }
  }
  return null;
}

/** Schnitt eines Strahls mit einem Quader (Slab-Verfahren). Richtung muss normiert sein. */
export function rayBox(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
): { t: number; n: [number, number, number] } | null {
  let tNear = -Infinity;
  let tFar = Infinity;
  const n: [number, number, number] = [0, 0, 0];
  const axis = (o: number, d: number, a: number, b: number, i: 0 | 1 | 2): boolean => {
    if (Math.abs(d) < 1e-9) return o >= a && o <= b;
    let t0 = (a - o) / d;
    let t1 = (b - o) / d;
    if (t0 > t1) [t0, t1] = [t1, t0];
    if (t0 > tNear) {
      tNear = t0;
      n[0] = n[1] = n[2] = 0;
      n[i] = d > 0 ? -1 : 1;
    }
    tFar = Math.min(tFar, t1);
    return tNear <= tFar;
  };
  if (!axis(ox, dx, x0, x1, 0) || !axis(oy, dy, y0, y1, 1) || !axis(oz, dz, z0, z1, 2)) return null;
  if (tFar < 0) return null;
  return { t: Math.max(0, tNear), n };
}
