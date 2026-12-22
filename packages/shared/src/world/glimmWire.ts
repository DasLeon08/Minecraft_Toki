/** Verbindungen von Glimmstaub-Leitungen – eine Quelle für Darstellung (Mesher) und Logik (Simulation). */
import { defs, GLIMM_BLOCK, GLIMM_DUST, IS_OPAQUE, OPPOSITE } from '../registry/blocks';

const WIRE = new Uint8Array(4096);
for (const id of GLIMM_DUST) WIRE[id] = 1;

export function isWire(id: number): boolean {
  return id > 0 && WIRE[id] === 1;
}

/** Verbindet sich eine Leitung mit dem Block `id`, der in Richtung `dir` neben ihr liegt? */
function links(id: number, dir: number): boolean {
  if (id <= 0) return false;
  if (WIRE[id] || id === GLIMM_BLOCK) return true;
  const d = defs[id];
  switch (d.kind) {
    case 'hebel':
    case 'taster':
    case 'platte':
    case 'glimmfackel':
    case 'sonnenauge':
      return true;
    case 'verzoegerer':
      return (d.state & 1) === (dir & 1);
    case 'merker':
      return OPPOSITE[d.state % 6] === OPPOSITE[dir];
    default:
      return false;
  }
}

const DX = [0, 1, 0, -1];
const DZ = [-1, 0, 1, 0];

/** Je Himmelsrichtung: 0 = keine Verbindung, 1 = seitlich oder hinunter, 2 = die Wand hinauf. */
export function wireLinks(get: (dx: number, dy: number, dz: number) => number): [number, number, number, number] {
  const out: [number, number, number, number] = [0, 0, 0, 0];
  const above = get(0, 1, 0);
  const open = above >= 0 && !IS_OPAQUE[above];
  for (let d = 0; d < 4; d++) {
    const n = get(DX[d], 0, DZ[d]);
    if (n < 0) continue;
    if (links(n, d)) out[d] = 1;
    else if (IS_OPAQUE[n]) {
      if (open && isWire(get(DX[d], 1, DZ[d]))) out[d] = 2;
    } else if (isWire(get(DX[d], -1, DZ[d]))) out[d] = 1;
  }
  return out;
}

/** Richtungen (Bitmaske), in die eine Leitung zeigt und Blöcke mit Signal versorgt. */
export function wirePoints(l: readonly number[]): number {
  let m = 0;
  for (let d = 0; d < 4; d++) if (l[d]) m |= 1 << d;
  if (m === 0) return 15; // einzelner Punkt: in alle Richtungen
  if ((m & (m - 1)) === 0) m |= ((m << 2) | (m >> 2)) & 15; // nur eine Verbindung: gerade durch
  return m;
}
