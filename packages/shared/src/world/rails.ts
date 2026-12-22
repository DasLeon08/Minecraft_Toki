/** Geometrie der Schienen: Wer ist mit wem verbunden, und welche Form passt an eine Stelle? */
import { defs, DIR_X, DIR_Z, RAIL, RAIL_ENDS, RAIL_UP } from '../registry/blocks';

type Get = (x: number, y: number, z: number) => number;

const RAILS = new Uint8Array(4096);
for (const d of defs) if (d && (d.kind === 'schiene' || d.kind === 'triebschiene' || d.kind === 'meldeschiene')) RAILS[d.id] = 1;

export const isRail = (id: number): boolean => id > 0 && RAILS[id] === 1;
/** Form (0–9, siehe `RAIL_ENDS`). */
export const railShape = (id: number): number => (defs[id].base === RAIL[0] ? defs[id].state : defs[id].state % 6);
const opposite = (d: number): number => (d + 2) & 3;
const hasEnd = (shape: number, d: number): boolean => RAIL_ENDS[shape][0] === d || RAIL_ENDS[shape][1] === d;

export interface RailCell {
  x: number;
  y: number;
  z: number;
  id: number;
}

/** Schiene, an die man gelangt, wenn man eine Schiene der Form `shape` in Richtung `d` verlässt (egal ob sie zurückführt). */
export function railAhead(get: Get, x: number, y: number, z: number, shape: number, d: number): RailCell | null {
  const [nx, nz] = [x + DIR_X[d], z + DIR_Z[d]];
  const ny = y + (RAIL_UP[shape] === d ? 1 : 0);
  const level = get(nx, ny, nz);
  if (isRail(level)) return RAIL_UP[railShape(level)] === opposite(d) ? null : { x: nx, y: ny, z: nz, id: level };
  const down = get(nx, ny - 1, nz);
  return isRail(down) && RAIL_UP[railShape(down)] === opposite(d) ? { x: nx, y: ny - 1, z: nz, id: down } : null;
}

/** Wie `railAhead`, aber nur, wenn die Verbindung in beide Richtungen besteht. */
export function railLink(get: Get, x: number, y: number, z: number, shape: number, d: number): RailCell | null {
  if (!hasEnd(shape, d)) return null;
  const n = railAhead(get, x, y, z, shape, d);
  return n && hasEnd(railShape(n.id), opposite(d)) ? n : null;
}

/** Benachbarte Schiene in Richtung `d`, auf gleicher Höhe, eins höher oder eins tiefer. */
function near(get: Get, x: number, y: number, z: number, d: number): (RailCell & { dy: number }) | null {
  for (const dy of [0, 1, -1]) {
    const id = get(x + DIR_X[d], y + dy, z + DIR_Z[d]);
    if (isRail(id)) return { x: x + DIR_X[d], y: y + dy, z: z + DIR_Z[d], id, dy };
  }
  return null;
}

const CURVES: Record<string, number> = { '1,2': 6, '2,3': 7, '0,3': 8, '0,1': 9 };

/** Form zu den gewünschten Richtungen; `up` = Richtungen, in denen der Nachbar höher liegt. */
function shapeFor(dirs: readonly number[], up: ReadonlySet<number>, straight: boolean, look: number): number {
  const has = (d: number): boolean => dirs.includes(d);
  let axis = look & 1;
  if (dirs.length === 1) axis = dirs[0] & 1;
  else if (dirs.length > 1) {
    if (has(0) && has(2)) axis = 0;
    else if (has(1) && has(3)) axis = 1;
    else {
      const pair = [...dirs].sort().slice(0, 2);
      if (!straight && !pair.some((d) => up.has(d))) return CURVES[pair.join(',')];
      axis = (pair.find((d) => up.has(d)) ?? pair[0]) & 1;
    }
  }
  for (const d of axis ? [1, 3] : [0, 2]) if (has(d) && up.has(d)) return 2 + d;
  return axis;
}

/** Bestehende beidseitige Verbindungen einer Schiene. */
function links(get: Get, c: RailCell): number[] {
  const s = railShape(c.id);
  return RAIL_ENDS[s].filter((d) => railLink(get, c.x, c.y, c.z, s, d));
}

/** Nimmt die Schiene `c` noch eine Verbindung in Richtung `d` auf? */
function accepts(get: Get, c: RailCell, d: number): boolean {
  const l = links(get, c);
  if (l.includes(d)) return true;
  if (l.length >= 2) return false;
  return defs[c.id].kind === 'schiene' || !l.length || (l[0] & 1) === (d & 1);
}

/** Beste Form für eine neue Schiene an dieser Stelle; `look` = Blickrichtung beim Setzen. */
export function placedShape(get: Get, x: number, y: number, z: number, base: number, look: number): number {
  const dirs: number[] = [];
  const up = new Set<number>();
  for (let d = 0; d < 4; d++) {
    const n = near(get, x, y, z, d);
    if (!n || !accepts(get, n, opposite(d))) continue;
    dirs.push(d);
    if (n.dy === 1) up.add(d);
  }
  return shapeFor(dirs, up, defs[base].kind !== 'schiene', look);
}

/** Neue Form einer Nachbarschiene, damit sie an die Schiene bei (x, y, z) anschliesst – oder null, wenn alles bleibt. */
export function adaptedShape(get: Get, x: number, y: number, z: number, d: number): { cell: RailCell; shape: number } | null {
  const own = railShape(get(x, y, z));
  const n = near(get, x, y, z, d);
  if (!n || !hasEnd(own, d)) return null;
  const s = railShape(n.id);
  const back = opposite(d);
  if (railLink(get, x, y, z, own, d) || !accepts(get, n, back)) return null;
  const dirs = [...new Set([...links(get, n), back])];
  const up = new Set<number>(RAIL_UP[s] >= 0 && dirs.includes(RAIL_UP[s]) ? [RAIL_UP[s]] : []);
  if (n.dy === -1) up.add(back);
  const shape = shapeFor(dirs, up, defs[n.id].kind !== 'schiene', back);
  return shape === s ? null : { cell: n, shape };
}

/**
 * Weiche: Zeigen drei Nachbarn auf eine einfache Schiene, führt sie ohne Signal geradeaus
 * und mit Signal vom Abzweig in die Richtung rechts davon. Null = keine Weiche.
 */
export function switchShape(get: Get, x: number, y: number, z: number, on: boolean): number | null {
  const dirs: number[] = [];
  for (let d = 0; d < 4; d++) {
    const id = get(x + DIR_X[d], y, z + DIR_Z[d]);
    if (isRail(id) && hasEnd(railShape(id), opposite(d)) && RAIL_UP[railShape(id)] !== opposite(d)) dirs.push(d);
  }
  if (dirs.length !== 3) return null;
  const branch = dirs.find((d) => !dirs.includes(opposite(d)))!;
  if (!on) return (branch & 1) ^ 1;
  return CURVES[[branch, (branch + 1) & 3].sort().join(',')];
}
