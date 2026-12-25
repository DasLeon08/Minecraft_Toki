/**
 * Rätselruinen (Generator 6): Eisturm in den Schneefeldern und Echotempel im Dschungel. Eigene Entwürfe.
 * Hier stehen Bauplan und Lage der Rätselsteine, die Regeln der Rätsel in `sim/riddles.ts`.
 *
 * Lokale Koordinaten wie bei den übrigen Wahrzeichen: `u` quer, `t` längs (Eingang bei −t), `h` über dem Boden.
 */
import { AIR, CARPETS, COBBLESTONE, GRASS, JUNGLE_LEAVES, LADDER, LANTERN, LIGHT_CRYSTAL, MOSSY_COBBLE, POLISHED_DEEPSTONE, POLISHED_STONE, SNOW_LAYER, SPRUCE_DOOR, STAIRS, STONE_BRICKS, WATER, SNOWY_GRASS } from '../registry/blocks';
import { CAVE_MOSS, VINE } from '../registry/blocksHoehle';
import { ICE, RIDDLE, Riddle } from '../registry/blocksNacht';
import { hashInts, Rng } from '../util/hash';

export interface RuinSite {
  x: number;
  y: number;
  z: number;
  rot: number;
  seed: number;
  turf: number;
}

interface Writer {
  get(x: number, y: number, z: number): number;
  set(x: number, y: number, z: number, id: number): void;
}

const DX = [0, 1, 0, -1];
const DZ = [-1, 0, 1, 0];

/** Weltkoordinaten eines lokalen Punkts. */
export function ruinAt(l: RuinSite, u: number, h: number, t: number): [number, number, number] {
  const [ix, iz] = [DX[l.rot], DZ[l.rot]];
  return [l.x - iz * u + ix * t, l.y + h, l.z + ix * u + iz * t];
}

function kit(w: Writer, l: RuinSite) {
  const put = (u: number, h: number, t: number, id: number): void => w.set(...ruinAt(l, u, h, t), id);
  /** Boden setzen, darunter bis zum Grund auffüllen, darüber freiräumen. */
  const pad = (u: number, t: number, floor: number, clear: number): void => {
    const [x, y, z] = ruinAt(l, u, 0, t);
    if (w.get(x, 1, z) < 0) return;
    w.set(x, y, z, floor);
    for (let k = y - 1; k > y - 9; k--) {
      const id = w.get(x, k, z);
      if (id !== AIR && id !== WATER && id !== GRASS && id !== SNOWY_GRASS && id !== SNOW_LAYER && id !== ICE[0]) break;
      w.set(x, k, z, COBBLESTONE);
    }
    for (let k = y + 1; k <= y + clear; k++) w.set(x, k, z, AIR);
  };
  return { put, pad, face: (f: number): number => (f + l.rot) & 3 };
}

// ---------------------------------------------------------------------------
// Eisturm: drei Stockwerke mit einem Ring aus Frostlichtern
// ---------------------------------------------------------------------------

export const TOWER_STOREY = 6;
/**
 * Ringe der Frostlichter je Stockwerk, im Uhrzeigersinn. Ein Licht zu berühren schaltet auch die beiden Nachbarn um.
 * Die Anzahl darf nicht durch drei teilbar sein, sonst gäbe es unlösbare Stellungen.
 */
export const TOWER_RINGS: readonly (readonly (readonly [number, number])[])[] = [
  [[-2, -2], [2, -2], [2, 2], [-2, 2]],
  [[0, -3], [3, -1], [2, 2], [-2, 2], [-3, -1]],
  [[0, -4], [3, -2], [4, 1], [2, 3], [-2, 3], [-4, 1], [-3, -2]],
];
/** Leiter und die Siegel, die sie in den Decken versperren. */
export const TOWER_LADDER: readonly [number, number] = [0, 5];

/** Welche Lichter zu Beginn brennen: vom gelösten Ring aus 1, 2 bzw. 3 verschiedene Griffe entfernt. */
export function towerStart(seed: number, storey: number): boolean[] {
  const n = TOWER_RINGS[storey].length;
  const rng = new Rng(hashInts(seed, storey, 611));
  const lit = Array<boolean>(n).fill(true);
  const order = Array.from({ length: n }, (_, i) => i);
  for (let k = 0; k <= storey; k++) {
    const [i] = order.splice(rng.int(0, order.length - 1), 1);
    for (const j of [i - 1, i, i + 1]) lit[(j + n) % n] = !lit[(j + n) % n];
  }
  return lit;
}

/** Verläuft hier die Linie, die zwei benachbarte Lichter verbindet? */
function onRing(storey: number, u: number, t: number): boolean {
  const ring = TOWER_RINGS[storey];
  return ring.some(([u0, t0], i) => {
    const [u1, t1] = ring[(i + 1) % ring.length];
    const steps = Math.max(Math.abs(u1 - u0), Math.abs(t1 - t0));
    for (let k = 0; k <= steps; k++) if (Math.round(u0 + ((u1 - u0) * k) / steps) === u && Math.round(t0 + ((t1 - t0) * k) / steps) === t) return true;
    return false;
  });
}

export function drawIceTower(w: Writer, l: RuinSite): void {
  const { put, pad, face } = kit(w, l);
  const roof = TOWER_STOREY * 3;
  for (let t = -10; t <= 10; t++)
    for (let u = -10; u <= 10; u++) {
      const d = Math.hypot(u, t);
      if (d > 10.2) continue;
      pad(u, t, d > 7.6 ? l.turf : ICE[1], 34);
      if (d > 7.6) {
        put(u, 1, t, SNOW_LAYER);
        continue;
      }
      if (d > 6.7) continue;
      const wall = d > 5.6;
      const rib = u === 0 || t === 0 || Math.abs(u) === Math.abs(t);
      for (let h = 1; h <= roof; h++) {
        const k = h % TOWER_STOREY;
        if (wall) put(u, h, t, k === 0 ? POLISHED_DEEPSTONE : rib || k === 1 || k === 5 ? ICE[1] : ICE[0]);
        else if (k === 0) put(u, h, t, h < roof && onRing(h / TOWER_STOREY, u, t) ? POLISHED_DEEPSTONE : ICE[1]);
      }
      if (!wall && onRing(0, u, t)) put(u, 0, t, POLISHED_DEEPSTONE);
    }
  // Spitze Haube aus blankem Eis, mit Rippen und einem Licht ganz oben
  for (let h = roof + 1; h <= roof + 14; h++) {
    const r = 6.9 * (1 - (h - roof) / 14.5);
    for (let t = -7; t <= 7; t++)
      for (let u = -7; u <= 7; u++) {
        const d = Math.hypot(u, t);
        if (d <= r && d > r - 1.35) put(u, h, t, u === 0 || t === 0 ? ICE[1] : ICE[0]);
      }
  }
  put(0, roof + 14, 0, LIGHT_CRYSTAL);
  put(0, roof + 15, 0, ICE[0]);
  // Vier Eiszacken wachsen aussen am Fuss empor
  for (const [u, t] of [[6, 6], [-6, 6], [6, -6], [-6, -6]]) {
    const top = 4 + (hashInts(l.seed, u, t) % 5);
    for (let h = 1; h <= top; h++) put(u, h, t, h > top - 2 ? ICE[0] : ICE[1]);
    put(u - Math.sign(u), 1, t, ICE[1]);
  }
  // Eingang
  put(0, 1, -6, SPRUCE_DOOR[face(0)]);
  put(0, 2, -6, SPRUCE_DOOR[face(0) + 8]);
  for (const u of [-2, 2]) {
    put(u, 1, -8, ICE[1]);
    put(u, 2, -8, LANTERN);
  }
  for (let t = -10; t <= -7; t++) put(0, 1, t, AIR);
  // Leiter; in den Decken sitzt ein Siegel
  const [lu, lt] = TOWER_LADDER;
  for (let h = 1; h < TOWER_STOREY * 2; h++) {
    put(lu, h, lt + 1, ICE[1]);
    put(lu, h, lt, h % TOWER_STOREY === 0 ? RIDDLE[Riddle.Siegel] : LADDER[face(2)]);
  }
  put(lu, TOWER_STOREY * 2, lt + 1, ICE[1]);
  put(lu, TOWER_STOREY * 2, lt, RIDDLE[Riddle.Siegel]);
  TOWER_RINGS.forEach((ring, storey) => {
    const lit = towerStart(l.seed, storey);
    ring.forEach(([u, t], i) => put(u, storey * TOWER_STOREY + 1, t, RIDDLE[lit[i] ? Riddle.LichtAn : Riddle.LichtAus]));
    // Leuchtkristalle in den Rippen, damit man etwas sieht
    for (const [u, t] of [[4, 4], [-4, 4], [4, -4], [-4, -4]]) put(u, storey * TOWER_STOREY + 5, t, LIGHT_CRYSTAL);
  });
}

// ---------------------------------------------------------------------------
// Echotempel: Fünf Steine singen nach, was der Lauschstein vorgibt
// ---------------------------------------------------------------------------

/** Die fünf Echosteine von links nach rechts (tief nach hoch), auf einem Sockel. */
export const TEMPLE_STONES: readonly (readonly [number, number])[] = [[-4, 0], [-3, 3], [0, 4], [3, 3], [4, 0]];
export const TEMPLE_LISTENER: readonly [number, number, number] = [0, 1, 0];
/** Schatznische hinter der Rückwand: öffnet sich erst, wenn das Rätsel gelöst ist. */
export const TEMPLE_NICHE: readonly (readonly [number, number, number])[] = [6, 7, 8].flatMap((t) => [-1, 0, 1].flatMap((u) => [1, 2].map((h) => [u, h, t] as const)));
export const TEMPLE_CHEST: readonly [number, number, number] = [0, 1, 8];
const STONE_CARPET = [3, 4, 5, 6, 7];

/** Mauerwerk des Tempels; nur solches räumt die Nische frei. */
export const TEMPLE_WALLS: ReadonlySet<number> = new Set([AIR, MOSSY_COBBLE, STONE_BRICKS, COBBLESTONE, CAVE_MOSS]);

export function drawEchoTemple(w: Writer, l: RuinSite): void {
  const { put, pad, face } = kit(w, l);
  const wall = (u: number, h: number, t: number): number => {
    const r = hashInts(l.seed, u + 20, h, t + 20) % 12;
    return r < 5 ? MOSSY_COBBLE : r < 9 ? STONE_BRICKS : r < 11 ? COBBLESTONE : CAVE_MOSS;
  };
  /** Halbe Breite der Stufe in dieser Höhe. */
  const half = (h: number): number => 9 - Math.floor((h - 1) / 2) * 2;
  for (let t = -11; t <= 11; t++)
    for (let u = -11; u <= 11; u++) {
      if (Math.max(Math.abs(u), Math.abs(t)) > 10 && Math.hypot(u, t) > 11.4) continue;
      const m = Math.max(Math.abs(u), Math.abs(t));
      pad(u, t, m > 9 ? (Math.abs(u) <= 1 && t < 0 ? MOSSY_COBBLE : l.turf) : m <= 5 ? ((u + t) & 1 ? POLISHED_STONE : MOSSY_COBBLE) : COBBLESTONE, 14);
      for (let h = 1; h <= 8; h++) {
        if (m > half(h)) break;
        // Hohlraum: unten elf, oben sieben Blöcke breit
        if (m <= (h <= 4 ? 5 : h <= 6 ? 3 : -1)) continue;
        put(u, h, t, wall(u, h, t));
      }
    }
  // Eingang mit Säulen
  for (let t = -9; t <= -6; t++) for (let u = -1; u <= 1; u++) for (let h = 1; h <= 3; h++) if (h < 3 || t < -7) put(u, h, t, AIR);
  for (const u of [-2, 2]) {
    for (let h = 1; h <= 4; h++) put(u, h, -10, h === 3 ? POLISHED_DEEPSTONE : STONE_BRICKS);
    put(u, 5, -10, LANTERN);
  }
  for (let u = -1; u <= 1; u++) put(u, 3, -9, STAIRS[6][face(0) + 4]);
  // Krone: vier Pfeiler um ein Licht
  put(0, 9, 0, POLISHED_DEEPSTONE);
  put(0, 10, 0, LIGHT_CRYSTAL);
  for (const [u, t] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) for (let h = 9; h <= 11 - (hashInts(l.seed, u, t, 5) % 2); h++) put(u, h, t, h === 9 ? STONE_BRICKS : MOSSY_COBBLE);
  // Der Dschungel holt sich die Stufen zurück
  for (let h = 3; h <= 9; h += 2) {
    const r = half(h - 1);
    for (let t = -r; t <= r; t++)
      for (let u = -r; u <= r; u++) {
        if (Math.max(Math.abs(u), Math.abs(t)) !== r || (Math.abs(u) <= 2 && t < 0) || (h === 9 && Math.max(Math.abs(u), Math.abs(t)) < 3)) continue;
        if (hashInts(l.seed, u + 40, h, t + 40) % 5 === 0) put(u, h, t, JUNGLE_LEAVES);
      }
  }
  // Ranken von der Decke der Halle, Licht in den Ecken
  for (const [u, t] of [[-5, -3], [5, -4], [-5, 5], [5, 4], [-2, -5]]) {
    put(u, 5, t, STONE_BRICKS);
    const len = 1 + (hashInts(l.seed, u, t, 9) % 2);
    for (let k = 0; k < len; k++) put(u, 4 - k, t, VINE[(k === len - 1 ? 1 : 0) + (hashInts(l.seed, u, t, k) % 2 ? 2 : 0)]);
  }
  for (const [u, t] of [[-5, -5], [5, -5], [-4, 5], [4, 5]]) {
    put(u, 1, t, STONE_BRICKS);
    put(u, 2, t, LANTERN);
  }
  // Steine im Halbkreis, davor ein Teppich in ihrer Farbe; der Lauschstein steht in der Mitte
  TEMPLE_STONES.forEach(([u, t], i) => {
    put(u, 1, t, STONE_BRICKS);
    put(u, 2, t, RIDDLE[Riddle.Echo + i]);
    put(u - Math.sign(u), 1, t - (t ? 1 : 0), CARPETS[STONE_CARPET[i]]);
  });
  put(...TEMPLE_LISTENER, RIDDLE[Riddle.Lauschstein]);
}
