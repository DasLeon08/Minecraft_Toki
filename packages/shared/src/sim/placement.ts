/**
 * Platzier-Regeln: Welche Zellen bekommen welchen Zustand, wenn ein Block-Item benutzt wird?
 * Wird vom Server (autoritativ) und vom Client (Vorhersage) genutzt.
 */
import { ASH, ASH_BLOOM, SEA_PLANT } from '../registry/blocksNacht';
import {
  BED,
  CACTUS,
  CHEST,
  CHESTS,
  defs,
  DIR_X,
  DIR_Y,
  DIR_Z,
  DIRT,
  DRY_SHRUB,
  FARMLAND,
  FENCE_GATE,
  FURNACE,
  FURNACES,
  GLASS,
  GRASS,
  IS_OPAQUE,
  isWater,
  LADDER,
  LILY_PAD,
  PART_MATERIALS,
  REED,
  SAND,
  Shape,
  SLABS,
  SNOWY_GRASS,
  STAR_MOSS,
  VINE,
  CAVE_MOSS,
  CONES,
  TORCH,
  WALL_TORCH,
  WATER_LEVEL,
  type Facing, FLUID_KIND } from '../registry/blocks';
import { WORLD_HEIGHT } from '../constants';
import { placedShape } from '../world/rails';
import { frameAxes } from './exhibits';

export type GetBlock = (x: number, y: number, z: number) => number;

/** Angeklickter Block samt Fläche und Trefferpunkt. */
export interface PlaceHit {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  hx: number;
  hy: number;
  hz: number;
}

export interface Cell {
  x: number;
  y: number;
  z: number;
  id: number;
}

/** Himmelsrichtung, in die ein Spieler mit diesem Yaw schaut. */
export function facingFromYaw(yaw: number): Facing {
  const dx = -Math.sin(yaw);
  const dz = -Math.cos(yaw);
  if (Math.abs(dx) > Math.abs(dz)) return dx > 0 ? 1 : 3;
  return dz > 0 ? 2 : 0;
}

export const FDX = [0, 1, 0, -1];
export const FDZ = [-1, 0, 1, 0];

/** Richtung (0–3) einer seitlichen Flächennormale. */
export function facingOf(nx: number, nz: number): Facing {
  return nx > 0 ? 1 : nx < 0 ? 3 : nz > 0 ? 2 : 0;
}

/** Trägt der Block etwas auf seiner Oberseite (Fackel, Tür, Schnee …)? */
export function supportsTop(id: number): boolean {
  if (IS_OPAQUE[id]) return true;
  const d = defs[id];
  if (!d || !d.solid) return false;
  if (d.kind === 'fence' || d.kind === 'wall' || id === GLASS) return true;
  if (d.kind === 'slab') return d.state === 1;
  if (d.kind === 'stairs') return d.state >= 4;
  if (d.kind === 'farmland') return true;
  if (d.kind === 'trichter' || (d.kind === 'falltuer' && d.state >= 8 && !(d.state & 4))) return true;
  return d.shape === Shape.Cube;
}

/** Lässt sich etwas an die Unterseite hängen? */
const holdsBelow = (id: number): boolean => IS_OPAQUE[id] === 1 || (defs[id]?.solid === true && defs[id].shape === Shape.Cube);

/** Stängel oder Spitze einer Tangpflanze. */
export const isTang = (id: number): boolean => id === SEA_PLANT[0] || id === SEA_PLANT[1];

const isSoil = (id: number): boolean => id === GRASS || id === DIRT || id === SNOWY_GRASS || id === STAR_MOSS || id === CAVE_MOSS || FARMLAND.includes(id);

/** Kann der Block `id` an dieser Stelle stehen (Boden, Wand, Partnerhälfte)? */
export function canStay(get: GetBlock, x: number, y: number, z: number, id: number): boolean {
  const d = defs[id];
  if (!d) return true;
  const below = y > 0 ? get(x, y - 1, z) : 1;
  if (below < 0) return true; // Nachbar nicht geladen
  switch (d.kind) {
    case 'crop':
      return FARMLAND.includes(below);
    case 'sapling':
      return isSoil(below);
    case 'torch': {
      const w = get(x - FDX[d.state], y, z - FDZ[d.state]);
      return w < 0 || IS_OPAQUE[w] === 1;
    }
    case 'ladder': {
      const w = get(x - FDX[d.state], y, z - FDZ[d.state]);
      return w < 0 || IS_OPAQUE[w] === 1;
    }
    case 'door': {
      if (d.state >= 8) return defs[below]?.base === d.base && defs[below].state < 8;
      const up = get(x, y + 1, z);
      return supportsTop(below) && defs[up]?.base === d.base && defs[up].state >= 8;
    }
    case 'staender': {
      if (d.state >= 4) return defs[below]?.base === d.base && defs[below].state < 4;
      const up = get(x, y + 1, z);
      return supportsTop(below) && (up < 0 || (defs[up]?.base === d.base && defs[up].state >= 4));
    }
    case 'kerze':
      return supportsTop(below);
    case 'fahne': {
      if (d.state === 0) return supportsTop(below);
      const w = get(x - FDX[d.state - 1], y, z - FDZ[d.state - 1]);
      return w < 0 || defs[w].solid;
    }
    case 'rahmen': {
      const o = frameAxes(d.state).out;
      if (y - o[1] < 0 || y - o[1] >= WORLD_HEIGHT) return false;
      const w = get(x - o[0], y - o[1], z - o[2]);
      return w < 0 || defs[w].solid;
    }
    case 'glimmstaub':
    case 'platte':
    case 'verzoegerer':
      return supportsTop(below);
    case 'hebel':
    case 'taster':
    case 'glimmfackel': {
      // Wandseite: die Zelle hinter dem Bauteil muss ein voller Block sein
      const wall = d.kind === 'glimmfackel' ? (d.state % 5) - 1 : d.state % (d.kind === 'hebel' ? 6 : 5);
      if (wall < 0 || wall > 3) return supportsTop(below);
      const w = get(x - FDX[wall], y, z - FDZ[wall]);
      return w < 0 || IS_OPAQUE[w] === 1;
    }
    case 'stoesser': {
      if (d.state < 6) return true;
      const f = d.state - 6;
      const h = get(x + DIR_X[f], y + DIR_Y[f], z + DIR_Z[f]);
      return h < 0 || (defs[h]?.kind === 'stoesserkopf' && defs[h].state % 6 === f);
    }
    case 'schiene':
    case 'triebschiene':
    case 'meldeschiene':
      return supportsTop(below);
    case 'ranke': {
      const up = y + 1 < WORLD_HEIGHT ? get(x, y + 1, z) : 0;
      return up < 0 || holdsBelow(up) || defs[up]?.kind === 'ranke';
    }
    case 'druse': {
      if (d.state === 0) return supportsTop(below);
      const up = y + 1 < WORLD_HEIGHT ? get(x, y + 1, z) : 0;
      return up < 0 || holdsBelow(up);
    }
    case 'zapfen': {
      if (d.state >= 3) return supportsTop(below) || (defs[below]?.kind === 'zapfen' && defs[below].state >= 3);
      const up = y + 1 < WORLD_HEIGHT ? get(x, y + 1, z) : 0;
      return up < 0 || holdsBelow(up) || (defs[up]?.kind === 'zapfen' && defs[up].state < 3);
    }
    case 'seil': {
      if (d.state < 4) {
        const w = get(x - FDX[d.state], y, z - FDZ[d.state]);
        return w < 0 || defs[w].solid;
      }
      const up = y + 1 < WORLD_HEIGHT ? get(x, y + 1, z) : 0;
      return up < 0 || (d.state === 4 ? holdsBelow(up) : defs[up]?.kind === 'seil');
    }
    case 'seilrolle': {
      if (d.state === 0) return supportsTop(below);
      if (d.state < 5) {
        const w = get(x - FDX[d.state - 1], y, z - FDZ[d.state - 1]);
        return w < 0 || defs[w].solid;
      }
      const up = y + 1 < WORLD_HEIGHT ? get(x, y + 1, z) : 0;
      return up < 0 || holdsBelow(up);
    }
    case 'meerespflanze':
      // Tang steht auf Tang, alles andere auf festem Grund
      return supportsTop(below) || (d.state < 2 && isTang(below));
    case 'riesenmuschel':
      return supportsTop(below);
    case 'teppich':
      return below !== 0;
    case 'topf':
      return supportsTop(below);
    case 'tafel': {
      if (d.state < 4) return supportsTop(below);
      const w = get(x - FDX[d.state - 4], y, z - FDZ[d.state - 4]);
      return w < 0 || defs[w].solid;
    }
    case 'stoesserkopf': {
      const f = d.state % 6;
      const b = get(x - DIR_X[f], y - DIR_Y[f], z - DIR_Z[f]);
      return b < 0 || (defs[b]?.kind === 'stoesser' && defs[b].state === f + 6);
    }
    case 'bed': {
      const f = d.state & 3;
      const s = d.state >= 4 ? -1 : 1;
      const o = get(x + FDX[f] * s, y, z + FDZ[f] * s);
      return o < 0 || (defs[o]?.base === d.base && defs[o].state === (d.state ^ 4));
    }
    default:
      break;
  }
  if (id === CACTUS) return below === SAND || below === CACTUS;
  if (id === REED) {
    if (below === REED) return true;
    if (!isSoil(below) && below !== SAND) return false;
    for (let f = 0; f < 4; f++) {
      const n = get(x + FDX[f], y - 1, z + FDZ[f]);
      if (n < 0 || isWater(n)) return true;
    }
    return false;
  }
  if (id === LILY_PAD) return isWater(below) && WATER_LEVEL[below] === 0;
  if (d.shape === Shape.Torch) return supportsTop(below);
  if (d.shape === Shape.Cross) {
    if (id === ASH_BLOOM) return below === ASH || isSoil(below);
    if (id === DRY_SHRUB) return below === SAND || below === ASH || isSoil(below);
    if (d.key.endsWith('pilz')) return supportsTop(below);
    return isSoil(below);
  }
  if (d.key === 'bc:schneedecke' || d.key === 'bc:laubhaufen' || d.key === 'bc:laterne' || d.key === 'bc:falterglas') return supportsTop(below);
  return true;
}

const SUPPORTED = new Set(['glimmstaub', 'platte', 'verzoegerer', 'hebel', 'taster', 'stoesser', 'stoesserkopf', 'teppich', 'topf', 'tafel', 'schiene', 'triebschiene', 'meldeschiene', 'ranke', 'druse', 'zapfen', 'seil', 'seilrolle', 'riesenmuschel', 'rahmen', 'staender', 'fahne', 'kerze']);

/** Blöcke mit eigenen Regeln für `canStay` (sonst muss nichts geprüft werden). */
export function needsSupport(id: number): boolean {
  const d = defs[id];
  if (!d || id === 0) return false;
  return (
    d.shape === Shape.Cross ||
    d.shape === Shape.Torch ||
    d.shape === Shape.Crop ||
    d.kind === 'ladder' ||
    d.kind === 'door' ||
    d.kind === 'bed' ||
    SUPPORTED.has(d.kind) ||
    id === CACTUS ||
    id === LILY_PAD ||
    d.key === 'bc:schneedecke' ||
    d.key === 'bc:laubhaufen' ||
    d.key === 'bc:laterne' ||
    d.key === 'bc:falterglas'
  );
}

/**
 * Bestimmt die zu setzenden Zellen für ein Block-Item (`base` = Grundblock).
 * Gibt bei Misserfolg eine Begründung zurück.
 */
export function resolvePlacement(get: GetBlock, base: number, hit: PlaceHit, yaw: number, pitch = 0): Cell[] | string {
  const def = defs[base];
  if (!def) return 'Unbekannter Block';
  const clicked = get(hit.x, hit.y, hit.z);
  if (clicked < 0) return 'Chunk nicht geladen';
  // Halbe Stufe zu einem vollen Block ergänzen
  if (def.kind === 'slab') {
    const m = SLABS.findIndex((s) => s[0] === def.base);
    if ((clicked === SLABS[m][0] && hit.ny === 1) || (clicked === SLABS[m][1] && hit.ny === -1)) return [{ x: hit.x, y: hit.y, z: hit.z, id: PART_MATERIALS[m].source }];
  }
  // Seil an Seil: unten verlängern
  if (def.kind === 'seil' && defs[clicked]?.kind === 'seil') {
    let y = hit.y;
    while (y > 0 && defs[get(hit.x, y - 1, hit.z)]?.kind === 'seil') y--;
    const below = y > 0 ? get(hit.x, y - 1, hit.z) : -1;
    if (below < 0 || !defs[below].replaceable || FLUID_KIND[below]) return 'Hier geht es nicht tiefer';
    return [{ x: hit.x, y: y - 1, z: hit.z, id: stateOf(def.base, 6) }];
  }
  const inPlace = defs[clicked]?.replaceable === true;
  const x = hit.x + (inPlace ? 0 : hit.nx);
  const y = hit.y + (inPlace ? 0 : hit.ny);
  const z = hit.z + (inPlace ? 0 : hit.nz);
  if (y < 0 || y >= WORLD_HEIGHT) return 'Ausserhalb der Welt';
  const at = get(x, y, z);
  if (at < 0) return 'Chunk nicht geladen';
  if (def.kind === 'slab') {
    const m = SLABS.findIndex((s) => s[0] === def.base);
    if (SLABS[m].includes(at)) return [{ x, y, z, id: PART_MATERIALS[m].source }];
  }
  if (!defs[at]?.replaceable) return 'Platz belegt';
  if ((def.kind === 'meerespflanze' || def.kind === 'riesenmuschel') && !(isWater(at) && WATER_LEVEL[at] === 0)) return 'Das gedeiht nur im Wasser';
  const look = facingFromYaw(yaw);
  const upper = hit.ny === -1 || (hit.ny === 0 && !inPlace && hit.hy > 0.5);
  let id = base;
  switch (def.kind) {
    case 'slab':
      id = SLABS[SLABS.findIndex((s) => s[0] === def.base)][upper ? 1 : 0];
      break;
    case 'stairs':
      id = stateOf(def.base, look + (upper ? 4 : 0));
      break;
    case 'gate':
      id = FENCE_GATE[look === 0 || look === 2 ? 0 : 1];
      break;
    case 'ladder':
      if (hit.ny !== 0 || inPlace) {
        const f = ([0, 1, 2, 3] as Facing[]).find((k) => canStay(get, x, y, z, LADDER[k]));
        if (f === undefined) return 'Braucht eine Wand';
        id = LADDER[f];
      } else id = LADDER[facingOf(hit.nx, hit.nz)];
      break;
    case 'door': {
      const up = get(x, y + 1, z);
      if (y + 1 >= WORLD_HEIGHT || !defs[up]?.replaceable) return 'Kein Platz für die Tür';
      if (!supportsTop(get(x, y - 1, z))) return 'Braucht festen Boden';
      return [
        { x, y, z, id: stateOf(def.base, look) },
        { x, y: y + 1, z, id: stateOf(def.base, look + 8) },
      ];
    }
    case 'staender': {
      const up = get(x, y + 1, z);
      if (y + 1 >= WORLD_HEIGHT || !defs[up]?.replaceable) return 'Kein Platz für den Rüstungsständer';
      if (!supportsTop(get(x, y - 1, z))) return 'Braucht festen Boden';
      const f = (look + 2) & 3;
      return [
        { x, y, z, id: stateOf(def.base, f) },
        { x, y: y + 1, z, id: stateOf(def.base, f + 4) },
      ];
    }
    case 'wabenkorb':
      id = stateOf(def.base, ((look + 2) & 3) * 5);
      break;
    case 'webstuhl':
    case 'spieldose':
      id = stateOf(def.base, (look + 2) & 3);
      break;
    case 'fahne':
      if (hit.ny === -1) return 'Fahnen brauchen einen Boden, einen Zaun oder eine Wand';
      id = hit.ny === 1 || inPlace ? def.base : stateOf(def.base, 1 + facingOf(hit.nx, hit.nz));
      break;
    case 'rahmen':
      id = stateOf(def.base, hit.ny === 1 || inPlace ? 4 : hit.ny === -1 ? 5 : facingOf(hit.nx, hit.nz));
      break;
    case 'bed': {
      const hx = x + FDX[look];
      const hz = z + FDZ[look];
      const o = get(hx, y, hz);
      if (o < 0 || !defs[o]?.replaceable) return 'Kein Platz für das Bett';
      if (!supportsTop(get(x, y - 1, z)) || !supportsTop(get(hx, y - 1, hz))) return 'Braucht festen Boden';
      return [
        { x, y, z, id: BED[look] },
        { x: hx, y, z: hz, id: BED[look + 4] },
      ];
    }
    case 'glimmfackel':
    case 'hebel':
    case 'taster': {
      const floor = def.kind === 'hebel' ? 4 + (look & 1) : def.kind === 'taster' ? 4 : 0;
      const wall = (f: Facing): number => stateOf(def.base, def.kind === 'glimmfackel' ? f + 1 : f);
      const down = stateOf(def.base, floor);
      if (hit.ny === 0 && !inPlace) id = wall(facingOf(hit.nx, hit.nz));
      else if (canStay(get, x, y, z, down)) id = down;
      else {
        const f = ([0, 1, 2, 3] as Facing[]).find((k) => canStay(get, x, y, z, wall(k)));
        if (f === undefined) return 'Braucht einen festen Halt';
        id = wall(f);
      }
      break;
    }
    case 'verzoegerer':
      id = stateOf(def.base, look);
      break;
    case 'stoesser':
    case 'werfer':
      // Vorderseite zum Spieler
      id = stateOf(def.base, pitch < -0.8 ? 4 : pitch > 0.8 ? 5 : (look + 2) & 3);
      break;
    case 'merker':
      // Das Auge schaut in Blickrichtung
      id = stateOf(def.base, pitch < -0.8 ? 5 : pitch > 0.8 ? 4 : look);
      break;
    case 'trichter':
      id = stateOf(def.base, hit.ny !== 0 || inPlace ? 0 : ((facingOf(hit.nx, hit.nz) + 2) & 3) + 1);
      break;
    case 'linse':
      id = stateOf(def.base, look);
      break;
    case 'schiene':
    case 'triebschiene':
    case 'meldeschiene':
      id = stateOf(def.base, placedShape(get, x, y, z, def.base, look));
      break;
    case 'druse':
      id = stateOf(def.base, hit.ny === -1 ? 1 : 0);
      break;
    case 'ranke': {
      id = VINE[1];
      if (!canStay(get, x, y, z, id)) return 'Braucht einen Halt an der Decke';
      // Die bisherige Spitze wird zum Mittelstück
      const up = get(x, y + 1, z);
      return defs[up]?.kind === 'ranke' && defs[up].state & 1 ? [{ x, y, z, id }, { x, y: y + 1, z, id: VINE[defs[up].state - 1] }] : [{ x, y, z, id }];
    }
    case 'seil':
      if (hit.ny === 1) return 'Häng das Seil an eine Wand, eine Decke oder wirf es an eine Kante';
      id = hit.ny === -1 ? stateOf(def.base, 4) : inPlace ? id : stateOf(def.base, facingOf(hit.nx, hit.nz));
      break;
    case 'seilrolle':
      id = hit.ny === -1 ? stateOf(def.base, 5) : hit.ny === 1 || inPlace ? stateOf(def.base, 0) : stateOf(def.base, 1 + facingOf(hit.nx, hit.nz));
      break;
    case 'zapfen': {
      const above = y + 1 < WORLD_HEIGHT ? get(x, y + 1, z) : 0;
      const hanging = hit.ny === -1 || (hit.ny === 0 && !supportsTop(get(x, y - 1, z))) || (defs[above]?.kind === 'zapfen' && defs[above].state < 3 && hit.ny !== 1);
      id = CONES[hanging ? 0 : 3];
      if (!canStay(get, x, y, z, id)) return 'Braucht festen Halt';
      // Der Zapfen dahinter wird dicker
      const cells: Cell[] = [{ x, y, z, id }];
      for (let k = 1; k <= 2; k++) {
        const c = defs[get(x, y + (hanging ? k : -k), z)];
        if (c?.kind !== 'zapfen' || c.state >= 3 === hanging) break;
        cells.push({ x, y: y + (hanging ? k : -k), z, id: CONES[(hanging ? 0 : 3) + k] });
      }
      return cells;
    }
    case 'glocke':
    case 'wimpel':
      // Quer zur Blickrichtung
      id = stateOf(def.base, look & 1);
      break;
    case 'tafel':
      if (hit.ny === 0 && !inPlace) id = stateOf(def.base, 4 + facingOf(hit.nx, hit.nz));
      else id = stateOf(def.base, (look + 2) & 3);
      break;
    case 'falltuer':
      id = stateOf(def.base, (hit.ny === 0 && !inPlace ? facingOf(hit.nx, hit.nz) : (look + 2) & 3) + (upper ? 8 : 0));
      break;
    default:
      break;
  }
  if (base === TORCH) {
    if (hit.ny === 0 && !inPlace) id = WALL_TORCH[facingOf(hit.nx, hit.nz)];
    else if (!supportsTop(get(x, y - 1, z))) {
      const f = ([0, 1, 2, 3] as Facing[]).find((k) => canStay(get, x, y, z, WALL_TORCH[k]));
      if (f === undefined) return 'Braucht festen Boden';
      id = WALL_TORCH[f];
    }
  }
  if (base === FURNACE) id = FURNACES[(look + 2) & 3];
  if (base === CHEST) id = CHESTS[(look + 2) & 3];
  if (!canStay(get, x, y, z, id)) return id === TORCH ? 'Braucht festen Boden' : 'Braucht passenden Boden';
  return [{ x, y, z, id }];
}

const STATES = new Map<number, number[]>();
/** Block-ID eines Zustands zu einem Grundblock. */
export function stateOf(base: number, state: number): number {
  let list = STATES.get(base);
  if (!list) {
    list = [];
    for (const d of defs) if (d && d.base === base && d.id !== undefined) if (d.id === base || d.id >= 512) list[d.state] = d.id;
    STATES.set(base, list);
  }
  return list[state] ?? base;
}

/** Zustand, in dem ein Block als Item gezeigt wird (Vorderseite sichtbar). */
export function displayState(id: number): number {
  switch (defs[id]?.kind) {
    case 'stoesser':
      return stateOf(id, 4);
    case 'werfer':
    case 'merker':
      return stateOf(id, 2);
    case 'taster':
      return stateOf(id, 4);
    case 'linse':
      return stateOf(id, 1);
    default:
      return id;
  }
}
