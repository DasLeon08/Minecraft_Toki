/**
 * Versunkene Werkstatt (Generator 5): Unter einem verfallenen Schornstein führt eine Leiter in vier Räume.
 * Drei Rätsel öffnen Eisentüren über echtes Glimmwerk; hinter jeder Tür liegt innen ein Taster, damit niemand
 * eingesperrt wird. Der Plan ist fest, nur die Hebelstellung und die Drehung wechseln.
 *
 * Lokale Koordinaten: `t` = Weg durch die Werkstatt (Leiter bei 0), `u` = quer, `h` = Höhe (0 = Boden).
 */
import {
  AIR,
  BRICKS,
  COBBLESTONE,
  COPPER_PLATES,
  CRYSTALS,
  GEAR_BRICK,
  GLIMM_BLOCK,
  GLIMM_DUST,
  GLIMM_TORCH,
  IRON_DOOR,
  LADDER,
  LANTERN,
  LEVER,
  LIGHT_CRYSTAL,
  LOOT_CHEST,
  MOSSY_COBBLE,
  POLISHED_DEEPSTONE,
  POWER_RAIL,
  RAIL,
  SENSOR_RAIL,
  STONE_BRICKS,
  STONE_BUTTON,
  WOOD_PLATE,
} from '../registry/blocks';
import { hashInts } from '../util/hash';

/** Halbe Breite aussen, Anfang und Ende entlang des Wegs, Höhe der Decke. */
const HALF = 7;
const T0 = -1;
const T1 = 43;
const TOP = 6;
/** Wände mit Türen bzw. Durchgängen. */
const WALL_1 = 8;
const WALL_2 = 12;
const LEVERS = 19;
const WALL_3 = 26;
const WALL_4 = 35;
const TREASURE = 36;

/** Welche der drei Hebel oben sein müssen (nie alle, nie keiner). */
const COMBOS = [0b101, 0b011, 0b110, 0b001, 0b010, 0b100];

export interface WorkshopSite {
  x: number;
  y: number;
  z: number;
  rot: number;
  seed: number;
}

/** Höhe des Bodens. */
export const workshopFloor = (s: WorkshopSite): number => 16 + ((s.seed >>> 5) % 6);
export const workshopCombo = (s: WorkshopSite): number => COMBOS[(s.seed >>> 9) % COMBOS.length];

const DX = [0, 1, 0, -1];
const DZ = [-1, 0, 1, 0];

/** Weltkoordinaten eines lokalen Punkts. */
export function workshopAt(s: WorkshopSite, u: number, t: number): [number, number] {
  const [ix, iz] = [DX[s.rot], DZ[s.rot]];
  return [s.x - iz * u + ix * t, s.z + ix * u + iz * t];
}

/** Lokale Koordinaten eines Weltpunkts oder null, wenn er ausserhalb liegt. */
export function workshopLocal(s: WorkshopSite, x: number, y: number, z: number): { u: number; t: number; h: number } | null {
  const [ix, iz] = [DX[s.rot], DZ[s.rot]];
  const [dx, dz] = [x - s.x, z - s.z];
  const u = -iz * dx + ix * dz;
  const t = ix * dx + iz * dz;
  const h = y - workshopFloor(s);
  return Math.abs(u) <= HALF && t >= T0 && t <= T1 && h >= 0 && h <= TOP ? { u, t, h } : null;
}

export type WorkshopRoom = 'gleis' | 'schatz' | 'gang';
/** Raum an einer Stelle: für Beute und das Ziel «Alte Meister». */
export function workshopRoom(s: WorkshopSite, x: number, y: number, z: number): WorkshopRoom | null {
  const p = workshopLocal(s, x, y, z);
  if (!p) return null;
  return p.t >= TREASURE ? 'schatz' : p.t > WALL_3 && p.t < WALL_4 ? 'gleis' : 'gang';
}

type Cell = [u: number, t: number, h: number, id: number];
const plans = new Map<number, Cell[]>();

/** Fester Plan zu einer Drehung und Hebelstellung. */
function plan(rot: number, combo: number): Cell[] {
  const key = rot * 8 + combo;
  const hit = plans.get(key);
  if (hit) return hit;
  const cells = new Map<string, Cell>();
  const put = (u: number, t: number, h: number, id: number): void => void cells.set(`${u},${t},${h}`, [u, t, h, id]);
  const box = (u0: number, u1: number, t0: number, t1: number, h0: number, h1: number, id: number): void => {
    for (let u = u0; u <= u1; u++) for (let t = t0; t <= t1; t++) for (let h = h0; h <= h1; h++) put(u, t, h, id);
  };
  /** Himmelsrichtung zu einer lokalen Richtung: 0 = +t, 1 = +u, 2 = −t, 3 = −u. */
  const face = (f: number): number => (f + rot) & 3;
  const across = rot & 1 ? 0 : 1; // Schienenform quer zum Weg

  // Alles füllen, dann aushöhlen
  for (let u = -HALF; u <= HALF; u++)
    for (let t = T0; t <= T1; t++)
      for (let h = 0; h <= TOP; h++) {
        const r = hashInts(u + 60, t + 60, h, 71) % 12;
        const wall = h === 3 ? GEAR_BRICK : r < 6 ? STONE_BRICKS : r < 8 ? MOSSY_COBBLE : r < 9 ? COBBLESTONE : POLISHED_DEEPSTONE;
        put(u, t, h, h === 0 ? ((u + t) & 1 || r < 3 ? POLISHED_DEEPSTONE : COPPER_PLATES) : wall);
      }
  box(-6, 6, 0, WALL_1 - 1, 1, 5, AIR); // Vorhalle
  box(-6, 6, WALL_2 + 1, LEVERS - 1, 1, 5, AIR); // Hebelraum
  box(-6, 6, LEVERS + 1, WALL_3 - 1, 1, 5, AIR); // Maschinenraum
  box(-6, 6, WALL_3 + 1, WALL_4 - 1, 1, 5, AIR); // Gleisraum
  box(-6, 6, TREASURE, T1 - 1, 1, 5, AIR); // Schatzkammer

  const door = (u: number, t: number): void => {
    put(u, t, 1, IRON_DOOR[face(0)]);
    put(u, t, 2, IRON_DOOR[face(0) + 8]);
  };
  const dust = new Map<string, number>();
  const wire = (u: number, t: number, h = 1): void => void dust.set(`${u},${t},${h}`, 0);
  const inside = (u: number, t: number): void => put(u, t, 2, STONE_BUTTON[face(0)]);

  // Leiter
  for (let h = 1; h <= TOP; h++) put(0, 0, h, LADDER[face(0)]);

  // Rätsel 1: Ein Gegenstand, durch das Fenster auf die Holzplatten geworfen, hält die Tür offen
  door(0, WALL_1);
  box(0, 0, WALL_1 + 1, WALL_2, 1, 2, AIR);
  box(4, 5, WALL_1, WALL_1, 2, 2, AIR);
  box(3, 6, WALL_1 + 1, WALL_1 + 3, 1, 3, AIR);
  for (const [u, t] of [[4, 9], [5, 9], [4, 10], [5, 10]]) put(u, t, 1, WOOD_PLATE[0]);
  for (const [u, t] of [[3, 9], [3, 10], [3, 11], [4, 11], [5, 11], [6, 11], [6, 10], [6, 9], [2, 10], [1, 10], [1, 9]]) {
    if (u < 3) box(u, u, t, t, 1, 2, AIR);
    wire(u, t);
  }
  box(-1, -1, WALL_1 + 1, WALL_1 + 1, 1, 2, AIR);
  inside(-1, WALL_1 + 1);
  put(4, WALL_1, 4, LIGHT_CRYSTAL);

  // Rätsel 2: drei Hebel; die Kristalle darüber zeigen, welche oben sein müssen
  door(5, LEVERS);
  inside(6, LEVERS + 1);
  const sources: string[] = [];
  [-2, 0, 2].forEach((u, i) => {
    const want = (combo >> i) & 1;
    put(u, LEVERS - 1, 2, LEVER[face(2)]);
    put(u, LEVERS, 2, COPPER_PLATES);
    put(u, LEVERS, 4, want ? LIGHT_CRYSTAL : GEAR_BRICK);
    if (want) {
      // Umkehrfackel: brennt, solange der Hebel unten ist
      put(u, LEVERS + 1, 2, GLIMM_TORCH[1 + face(0)]);
      wire(u, LEVERS + 1);
      sources.push(`${u},${LEVERS + 1},1`);
    } else {
      put(u, LEVERS + 1, 1, STONE_BRICKS);
      wire(u, LEVERS + 1, 2);
    }
  });
  for (let u = -2; u <= 2; u++) wire(u, LEVERS + 2);
  wire(0, LEVERS + 3);
  put(0, LEVERS + 4, 1, GEAR_BRICK);
  put(0, LEVERS + 5, 1, GLIMM_TORCH[1 + face(0) + 5]);
  for (const u of [1, 2, 3, 4]) wire(u, LEVERS + 5);
  for (const t of [4, 3, 2, 1]) wire(4, LEVERS + t);
  box(-5, -5, WALL_3, WALL_3, 1, 2, AIR);

  // Rätsel 3: Gleis flicken, Lore aufstellen; auf der Meldeschiene öffnet sie die letzte Tür
  const track = WALL_3 + 5;
  for (let u = -5; u <= 5; u++) if (u !== -1 && u !== 0) put(u, track, 1, u === -5 ? POWER_RAIL[6 + across] : u === 5 ? SENSOR_RAIL[across] : RAIL[across]);
  put(-5, track, 0, GLIMM_BLOCK);
  put(-6, track, 1, COPPER_PLATES);
  put(6, track, 1, COPPER_PLATES);
  put(-5, WALL_3 + 2, 1, LOOT_CHEST);
  door(0, WALL_4);
  for (const u of [5, 4, 3, 2, 1]) wire(u, track + 2);
  wire(5, track + 1);
  wire(1, track + 3);
  inside(-1, WALL_4 + 1);

  // Schatzkammer
  for (const u of [-3, 0, 3]) {
    put(u, T1 - 1, 1, LOOT_CHEST);
    put(u, T1, 2, CRYSTALS[(u + 3) / 3]);
  }
  for (const u of [-5, 5]) for (const t of [TREASURE + 1, T1 - 2]) box(u, u, t, t, 1, 5, GEAR_BRICK);

  // Licht und Pfeiler
  for (const [u, t] of [[-5, 1], [5, 6], [-5, WALL_2 + 2], [5, WALL_2 + 2], [-5, LEVERS + 5], [-3, WALL_3 + 2], [4, WALL_3 + 2], [0, TREASURE + 3]]) put(u, t, 1, LANTERN);
  for (const t of [3, WALL_2 + 4, WALL_3 + 7]) for (const u of [-6, 6]) if (!cells.get(`${u},${t},1`) || cells.get(`${u},${t},1`)![3] === AIR) box(u, u, t, t, 1, 5, POLISHED_DEEPSTONE);

  // Anfangsstärke der Leitungen, damit nach dem Laden schon alles stimmt
  let front = sources;
  for (const k of front) dust.set(k, 15);
  for (let p = 14; p > 0 && front.length; p--) {
    const next: string[] = [];
    for (const k of front) {
      const [u, t, h] = k.split(',').map(Number);
      for (const [du, dt] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
        for (const dh of [0, 1, -1]) {
          const n = `${u + du},${t + dt},${h + dh}`;
          if (dust.get(n) !== 0) continue;
          dust.set(n, p);
          next.push(n);
        }
    }
    front = next;
  }
  for (const [k, p] of dust) {
    const [u, t, h] = k.split(',').map(Number);
    put(u, t, h, GLIMM_DUST[p]);
  }
  const list = [...cells.values()];
  plans.set(key, list);
  return list;
}

interface Writer {
  readonly x0: number;
  readonly z0: number;
  set(x: number, y: number, z: number, id: number): void;
}

/** Zeichnet den Ausschnitt einer Spalte: Räume, Schacht und den Schornstein an der Oberfläche. */
export function drawWorkshop(w: Writer, s: WorkshopSite): void {
  const floor = workshopFloor(s);
  for (const [u, t, h, id] of plan(s.rot, workshopCombo(s))) {
    const [x, z] = workshopAt(s, u, t);
    if (x >= w.x0 && x < w.x0 + 16 && z >= w.z0 && z < w.z0 + 16) w.set(x, floor + h, z, id);
  }
  const ladder = LADDER[s.rot & 3];
  const crown = s.y + 5;
  for (let du = -1; du <= 1; du++)
    for (let dt = -1; dt <= 1; dt++) {
      const [x, z] = workshopAt(s, du, dt);
      if (x < w.x0 || x >= w.x0 + 16 || z < w.z0 || z >= w.z0 + 16) continue;
      if (!du && !dt) {
        for (let y = floor + TOP + 1; y <= s.y + 1; y++) w.set(x, y, z, ladder);
        for (let y = s.y + 2; y <= crown + 3; y++) w.set(x, y, z, AIR);
        continue;
      }
      // Oben ist der Schornstein unregelmässig abgebrochen, vorn hat er eine Öffnung
      const top = crown + (hashInts(s.seed, du + 5, dt + 5) % 4) - 1;
      for (let y = floor + TOP + 1; y <= top; y++) {
        const r = hashInts(s.seed, x, y, z) % 9;
        w.set(x, y, z, y > s.y - 2 ? (r < 6 ? BRICKS : MOSSY_COBBLE) : r < 6 ? STONE_BRICKS : MOSSY_COBBLE);
      }
      if (du === 0 && dt === 1) for (let k = 1; k <= 2; k++) w.set(x, s.y + k, z, AIR);
    }
}
