/** A*-Wegfindung auf dem Blockgitter für Kreaturen. */
import { CACTUS, FLUID_KIND, defs } from '../registry/blocks';
import { collisionBoxes } from '../world/shapes';
import type { World } from '../world/World';

export interface PathOptions {
  /** Benötigte freie Höhe in Blöcken (1 oder 2, Steinhüter 3). */
  height: number;
  maxNodes: number;
  maxDrop: number;
  /** Darf geschlossene Türen benutzen (Siedler). */
  doors?: boolean;
}

export type PathNode = [number, number, number];

/** Oberkante der Kollision in einer Zelle (0 = frei, >1 = Zaun). */
function top(world: World, x: number, y: number, z: number, doors: boolean): number {
  const id = world.getBlockOrUnloaded(x, y, z);
  if (id === 0) return 0;
  if (id < 0) return 2;
  if (doors && defs[id].kind === 'door') return 0;
  let t = 0;
  for (const b of collisionBoxes(id, (a, b2, c) => world.getBlockOrUnloaded(a, b2, c), x, y, z)) t = Math.max(t, b[4] / 16);
  return t;
}

/** Kann eine Kreatur der Höhe `h` in dieser Zelle stehen? */
export function canStand(world: World, x: number, y: number, z: number, h: number, doors = false): boolean {
  if (y < 1) return false;
  const feet = top(world, x, y, z, doors);
  if (feet > 0.6) return false;
  for (let i = 1; i < h; i++) if (top(world, x, y + i, z, doors) > 0) return false;
  const fluid = FLUID_KIND[world.getBlock(x, y, z)];
  if (fluid === 2) return false;
  if (fluid === 1) return true;
  if (feet > 0) return true;
  const below = world.getBlockOrUnloaded(x, y - 1, z);
  if (below < 0 || below === CACTUS || FLUID_KIND[below] === 2) return false;
  const t = top(world, x, y - 1, z, false);
  return (t > 0.6 && t <= 1) || FLUID_KIND[below] === 1;
}

const DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
] as const;

interface Node {
  x: number;
  y: number;
  z: number;
  g: number;
  f: number;
  parent: Node | null;
  closed: boolean;
}

const key = (x: number, y: number, z: number): number => ((x & 0xfff) * 4096 + (z & 0xfff)) * 256 + (y & 255);

/** Besuchte Zellen der letzten Suche: Lange Suchen kosten mehr vom Tageslimit eines Ticks. */
export const pathWork = { nodes: 0 };

/**
 * Sucht einen Weg. Findet sich keiner bis zum Ziel, wird der Weg zum nächstgelegenen
 * erreichbaren Punkt geliefert (oder null, wenn die Kreatur feststeckt).
 */
export function findPath(world: World, sx: number, sy: number, sz: number, tx: number, ty: number, tz: number, opt: PathOptions): PathNode[] | null {
  const doors = !!opt.doors;
  const h = (x: number, y: number, z: number): number => Math.hypot(x - tx, z - tz) + Math.abs(y - ty) * 0.8;
  // Jede Zelle wird von mehreren Seiten geprüft: Ergebnis merken
  const known = new Map<number, boolean>();
  const stand = (x: number, y: number, z: number): boolean => {
    const k = key(x, y, z);
    let v = known.get(k);
    if (v === undefined) known.set(k, (v = canStand(world, x, y, z, opt.height, doors)));
    return v;
  };
  // Start: ggf. eine Zelle tiefer/höher beginnen
  let y0 = sy;
  if (!stand(sx, y0, sz)) {
    if (stand(sx, y0 - 1, sz)) y0--;
    else if (stand(sx, y0 + 1, sz)) y0++;
  }
  const start: Node = { x: sx, y: y0, z: sz, g: 0, f: h(sx, y0, sz), parent: null, closed: false };
  const nodes = new Map<number, Node>([[key(sx, y0, sz), start]]);
  const heap: Node[] = [start];
  let best = start;
  let bestH = start.f;
  let expanded = 0;
  const push = (n: Node): void => {
    heap.push(n);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p].f <= heap[i].f) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = (): Node => {
    const r = heap[0];
    const l = heap.pop()!;
    if (heap.length) {
      heap[0] = l;
      let i = 0;
      for (;;) {
        let m = i;
        const a = i * 2 + 1;
        const b = a + 1;
        if (a < heap.length && heap[a].f < heap[m].f) m = a;
        if (b < heap.length && heap[b].f < heap[m].f) m = b;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return r;
  };
  while (heap.length && expanded < opt.maxNodes) {
    const c = pop();
    if (c.closed) continue;
    c.closed = true;
    expanded++;
    const hc = h(c.x, c.y, c.z);
    if (hc < bestH) {
      bestH = hc;
      best = c;
    }
    if (c.x === tx && c.z === tz && Math.abs(c.y - ty) <= 1) {
      best = c;
      break;
    }
    const headroom = top(world, c.x, c.y + opt.height, c.z, doors) === 0;
    for (const [dx, dz] of DIRS) {
      const nx = c.x + dx;
      const nz = c.z + dz;
      const diagonal = dx !== 0 && dz !== 0;
      let ny = c.y;
      let cost = diagonal ? 1.414 : 1;
      if (stand(nx, ny, nz)) {
        // Diagonal nur, wenn beide Ecken frei sind
        if (diagonal && (!stand(c.x + dx, ny, c.z) || !stand(c.x, ny, c.z + dz))) continue;
      } else if (diagonal) continue;
      else if (headroom && stand(nx, ny + 1, nz)) {
        ny++;
        cost = 1.6;
      } else {
        // Hinunterfallen: Zelle vor uns muss frei sein
        let free = true;
        for (let i = 0; i < opt.height; i++) if (top(world, nx, ny + i, nz, doors) > 0) free = false;
        if (!free) continue;
        let found = false;
        for (let d = 1; d <= opt.maxDrop; d++) {
          if (stand(nx, ny - d, nz)) {
            ny -= d;
            cost = 1 + d * 0.5;
            found = true;
            break;
          }
          if (top(world, nx, ny - d, nz, doors) > 0) break;
        }
        if (!found) continue;
      }
      if (FLUID_KIND[world.getBlock(nx, ny, nz)] === 1) cost += 3;
      const g = c.g + cost;
      const k = key(nx, ny, nz);
      const old = nodes.get(k);
      if (old && (old.closed || old.g <= g)) continue;
      const n: Node = { x: nx, y: ny, z: nz, g, f: g + h(nx, ny, nz), parent: c, closed: false };
      nodes.set(k, n);
      push(n);
    }
  }
  pathWork.nodes = expanded;
  if (best === start) return null;
  const path: PathNode[] = [];
  for (let n: Node | null = best; n && n !== start; n = n.parent) path.push([n.x, n.y, n.z]);
  return path.reverse();
}
