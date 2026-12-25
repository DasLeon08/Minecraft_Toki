/**
 * Wahrzeichen ab Generator 4: Schiffswrack, Waldhütte, versunkener Wüstenbrunnen und Sternwarte.
 * Eigene Entwürfe. Lage und Form folgen nur aus dem Seed; jede Spalte zeichnet ihren Ausschnitt selbst.
 */
import { AIR_VENT, ASH, BASALT, CHARRED_LOG, CORAL, EMBER_STONE, FORGE_HEARTH, NACRE, QUENCH_BUCKET, SINTER } from '../registry/blocksNacht';
import { SEA_LEVEL } from '../constants';
import {
  AIR,
  BED,
  BOOKSHELF,
  CARPETS,
  COBBLE_WALL,
  COBBLESTONE,
  CRAFTING_TABLE,
  FLOWER_POT,
  FURNACES,
  GLASS,
  GRASS,
  KETTLE,
  LADDER,
  LANTERN,
  LIGHT_CRYSTAL,
  LOOT_CHEST,
  MOSSY_COBBLE,
  OAK_FENCE,
  POLISHED_DEEPSTONE,
  POLISHED_STONE,
  SANDSTONE,
  SLABS,
  SPAWNER,
  SPRUCE_DOOR,
  SPRUCE_FENCE,
  SPRUCE_LOG,
  SPRUCE_PLANKS,
  STAINED_GLASS,
  STAIRS,
  STAR_LENS,
  STONE_BRICKS,
  SNOWY_GRASS,
  WATER,
  FLUID_KIND,
  ANVIL,
} from '../registry/blocks';
import { hashInts, Rng } from '../util/hash';
import { Biome, isSea } from './biomes';
import { drawEchoTemple, drawIceTower } from './ruins';
import { drawWorkshop, workshopRoom, type WorkshopRoom } from './workshop';
import type { BlockWriter, TerrainGenerator } from './terrain';

export type LandmarkKind = 'wrack' | 'huette' | 'brunnen' | 'sternwarte' | 'werkstatt' | 'halle' | 'schmiede' | 'eisturm' | 'echotempel';

/** Reihenfolge steht in Spielständen (Aufträge): nur hinten anhängen. */
export const LANDMARK_KINDS: readonly LandmarkKind[] = ['wrack', 'huette', 'brunnen', 'sternwarte', 'werkstatt', 'halle', 'schmiede', 'eisturm', 'echotempel'];
export const LANDMARK_NAMES: Record<LandmarkKind, string> = { wrack: 'Schiffswrack', huette: 'Waldhütte', brunnen: 'Wüstenbrunnen', sternwarte: 'Sternwarte', werkstatt: 'Alter Schornstein', halle: 'Versunkene Halle', schmiede: 'Glutschmiede', eisturm: 'Eisturm', echotempel: 'Echotempel' };

export interface Landmark {
  kind: LandmarkKind;
  x: number;
  y: number;
  z: number;
  /** Drehung in 90°-Schritten. */
  rot: number;
  seed: number;
  /** Bis zu diesem Abstand stehen keine Bäume. */
  radius: number;
  /** Rasen rund um das Bauwerk. */
  turf: number;
}

/** [Art, Regionsgrösse in Spalten, Salz, Wahrscheinlichkeit, Radius, ab Generator] */
const PLAN: [LandmarkKind, number, number, number, number, number?][] = [
  ['wrack', 13, 1101, 0.8, 12],
  ['huette', 11, 1102, 0.75, 8],
  ['brunnen', 12, 1103, 0.85, 8],
  ['sternwarte', 24, 1104, 1, 11],
  ['werkstatt', 20, 1105, 0.95, 45, 5],
  ['halle', 18, 1106, 0.9, 13, 6],
  ['schmiede', 20, 1107, 1, 14, 6],
  ['eisturm', 20, 1108, 1, 11, 6],
  ['echotempel', 20, 1109, 1, 11, 6],
];

const DX = [0, 1, 0, -1];
const DZ = [-1, 0, 1, 0];
const SPRUCE_STAIRS = STAIRS[2];
const SPRUCE_SLAB = SLABS[2];

export class LandmarkPlanner {
  private readonly cache = new Map<string, Landmark | null>();

  private readonly kinds: typeof PLAN;

  constructor(private readonly gen: TerrainGenerator) {
    this.kinds = PLAN.filter((p) => (p[5] ?? 4) <= gen.version);
  }

  /** Gibt es diese Art in dieser Welt überhaupt? */
  knows(kind: LandmarkKind): boolean {
    return this.kinds.some((p) => p[0] === kind);
  }

  /** Wahrzeichen dieser Art in einer Region (oder null). */
  inRegion(kind: LandmarkKind, rx: number, rz: number): Landmark | null {
    const key = `${kind},${rx},${rz}`;
    const hit = this.cache.get(key);
    if (hit !== undefined) return hit;
    if (this.cache.size > 1200) this.cache.clear();
    const l = this.plan(kind, rx, rz);
    this.cache.set(key, l);
    return l;
  }

  private plan(kind: LandmarkKind, rx: number, rz: number): Landmark | null {
    const [, size, salt, chance, radius] = PLAN.find((p) => p[0] === kind)!;
    const rng = new Rng(hashInts(this.gen.seed, rx, rz, salt));
    if (rng.next() > chance) return null;
    // Manche Biome sind selten: dort lohnt sich gründlicheres Suchen
    const tries = kind === 'schmiede' ? 70 : kind === 'eisturm' || kind === 'echotempel' ? 40 : 8;
    for (let attempt = 0; attempt < tries; attempt++) {
      const x = (rx * size + rng.int(1, size - 2)) * 16 + 8;
      const z = (rz * size + rng.int(1, size - 2)) * 16 + 8;
      const rot = rng.int(0, 3);
      const seed = hashInts(this.gen.seed, x, z, salt);
      const s = this.gen.sample(x, z);
      if (kind === 'schmiede') {
        if (s.biome !== Biome.Ash) continue;
        // Rundherum Asche oder Sinter, höchstens vier Blöcke Höhenunterschied
        const ring = Array.from({ length: 8 }, (_, i) => this.gen.sample(Math.round(x + Math.cos(i * 0.785) * 11), Math.round(z + Math.sin(i * 0.785) * 11)));
        const hs = ring.map((q) => q.height).sort((a, b) => a - b);
        if (ring.some((q) => q.biome !== Biome.Ash && q.biome !== Biome.Geyser) || hs[7] - hs[0] > 4) continue;
        return { kind, x, y: hs[4], z, rot, seed, radius, turf: ASH };
      }
      if (kind === 'halle') {
        // Tief genug, dass die Kuppel ganz unter Wasser bleibt
        if (!isSea(s.biome) || SEA_LEVEL - s.height < 19) continue;
        return { kind, x, y: s.height + 6, z, rot, seed, radius, turf: GRASS };
      }
      if (kind === 'wrack') {
        if (!isSea(s.biome) || SEA_LEVEL - s.height < 8) continue;
        return { kind, x, y: s.height + 1, z, rot, seed, radius, turf: GRASS };
      }
      if (s.height <= SEA_LEVEL + 1 || s.river > 0.05) continue;
      if (kind === 'huette' && ![Biome.Forest, Biome.Taiga, Biome.BirchGrove].includes(s.biome)) continue;
      if (kind === 'eisturm' && s.biome !== Biome.Snowfields) continue;
      if (kind === 'echotempel' && s.biome !== Biome.Jungle) continue;
      if (kind === 'brunnen' && s.biome !== Biome.Desert) continue;
      if (kind === 'sternwarte' && [Biome.Ocean, Biome.Beach, Biome.Swamp, Biome.Jungle, Biome.Desert].includes(s.biome)) continue;
      // Ebener Bauplatz: Höhen ringsum vergleichen
      let min = s.height;
      let max = s.height;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const ring = kind === 'werkstatt' ? 3 : radius - 3;
        const h = this.gen.sample(Math.round(x + Math.cos(a) * ring), Math.round(z + Math.sin(a) * ring));
        min = Math.min(min, h.height);
        max = Math.max(max, h.height);
        if (h.river > 0.05 || h.height <= SEA_LEVEL) max = Infinity;
      }
      if (max - min > (kind === 'sternwarte' ? 9 : kind === 'werkstatt' ? 2 : 5)) continue;
      // Nicht in ein Dorf hineinbauen
      const v = this.gen.structures.findVillage(x, z, 1);
      if (v && Math.hypot(v.x - x, v.z - z) < 34 + radius + 4) continue;
      if ((kind === 'eisturm' || kind === 'echotempel') && this.crowded(x, z, radius)) continue;
      return { kind, x, y: kind === 'sternwarte' ? Math.round((min + max) / 2) : s.height, z, rot, seed, radius, turf: s.biome === Biome.Snowfields ? SNOWY_GRASS : GRASS };
    }
    return null;
  }

  /** Steht hier schon ein älteres Wahrzeichen? (Deren Lage hängt nie von den Ruinen ab.) */
  private crowded(x: number, z: number, radius: number): boolean {
    return (['huette', 'brunnen', 'sternwarte', 'werkstatt', 'schmiede'] as const).some((k) => {
      const l = this.find(k, x, z, 1);
      return !!l && Math.hypot(l.x - x, l.z - z) < radius + (k === 'werkstatt' ? 5 : l.radius) + 6;
    });
  }

  private *near(x: number, z: number, reach: number): Generator<Landmark> {
    for (const [kind, size, , , radius] of this.kinds) {
      const rx = Math.floor(x / 16 / size);
      const rz = Math.floor(z / 16 / size);
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++) {
          // Nur Nachbarregionen prüfen, an deren Rand wir stehen
          if (dx && Math.abs(x - (rx + (dx > 0 ? 1 : 0)) * size * 16) > radius + reach) continue;
          if (dz && Math.abs(z - (rz + (dz > 0 ? 1 : 0)) * size * 16) > radius + reach) continue;
          const l = this.inRegion(kind, rx + dx, rz + dz);
          if (l && Math.abs(l.x - x) <= radius + reach && Math.abs(l.z - z) <= radius + reach) yield l;
        }
    }
  }

  blocksTrees(x: number, z: number): boolean {
    for (const l of this.near(x, z, 0)) if (Math.hypot(l.x - x, l.z - z) < (l.kind === 'werkstatt' ? 5 : l.radius + 1)) return true;
    return false;
  }

  /** Nächstes Wahrzeichen einer Art, mindestens `min` Blöcke entfernt (Sternenlinse, Tests, Aufnahmen). */
  find(kind: LandmarkKind, x: number, z: number, regions = 4, min = 0): Landmark | null {
    const entry = this.kinds.find((p) => p[0] === kind);
    if (!entry) return null;
    const size = entry[1];
    const rx = Math.floor(x / 16 / size);
    const rz = Math.floor(z / 16 / size);
    let best: Landmark | null = null;
    let bd = Infinity;
    for (let dz = -regions; dz <= regions; dz++)
      for (let dx = -regions; dx <= regions; dx++) {
        const l = this.inRegion(kind, rx + dx, rz + dz);
        const d = l ? Math.hypot(l.x - x, l.z - z) : Infinity;
        if (d < bd && d >= min) {
          bd = d;
          best = l;
        }
      }
    return best;
  }

  /** Wahrzeichen, zu dem eine Stelle gehört (für passende Beute). */
  at(x: number, z: number): Landmark | null {
    for (const l of this.near(x, z, 0)) if (l.kind !== 'werkstatt') return l;
    return null;
  }

  /** Im trockenen Innern einer Versunkenen Halle? */
  insideHall(x: number, y: number, z: number): boolean {
    const l = this.at(x, z);
    return l?.kind === 'halle' && y >= l.y + 0.9 && y < l.y + 9 && Math.hypot(l.x + 0.5 - x, l.z + 0.5 - z) < 7.4;
  }

  /** Raum einer Versunkenen Werkstatt an dieser Stelle. */
  workshopRoom(x: number, y: number, z: number): WorkshopRoom | null {
    if (y > 30) return null;
    for (const l of this.near(x, z, 0)) {
      const r = l.kind === 'werkstatt' ? workshopRoom(l, x, y, z) : null;
      if (r) return r;
    }
    return null;
  }

  apply(w: BlockWriter): void {
    for (const l of this.near(w.x0 + 8, w.z0 + 8, 9)) {
      if (l.kind === 'eisturm') drawIceTower(w, l);
      else if (l.kind === 'echotempel') drawEchoTemple(w, l);
      else if (l.kind === 'halle') this.hall(w, l);
      else if (l.kind === 'schmiede') this.smithy(w, l);
      else if (l.kind === 'wrack') this.wreck(w, l);
      else if (l.kind === 'huette') this.hut(w, l);
      else if (l.kind === 'brunnen') this.well(w, l);
      else if (l.kind === 'werkstatt') drawWorkshop(w, l);
      else this.observatory(w, l);
    }
  }

  /** Lokale Achsen: `u` quer, `t` längs; `face(0)` zeigt nach +t, 1 nach +u, 2 nach −t, 3 nach −u. */
  private frame(l: Landmark): { at: (u: number, t: number) => [number, number]; face: (f: number) => number } {
    const [ix, iz] = [DX[l.rot], DZ[l.rot]];
    return { at: (u, t) => [l.x - iz * u + ix * t, l.z + ix * u + iz * t], face: (f) => (f + l.rot) & 3 };
  }

  /** Füllt unter einem Bauplatz bis zum Boden auf und räumt darüber frei. */
  private pad(w: BlockWriter, x: number, z: number, y: number, floor: number, clear: number): void {
    if (w.get(x, 1, z) < 0) return;
    w.set(x, y, z, floor);
    for (let k = y - 1; k > y - 9; k--) {
      const id = w.get(x, k, z);
      if (id !== AIR && id !== WATER && id !== GRASS && id !== SNOWY_GRASS) break;
      w.set(x, k, z, COBBLESTONE);
    }
    for (let k = y + 1; k <= y + clear; k++) w.set(x, k, z, AIR);
  }

  // -------------------------------------------------------------------------

  /** Zerbrochener Lastkahn auf dem Meeresgrund, der Bug liegt etwas abseits. */
  private wreck(w: BlockWriter, l: Landmark): void {
    const { at } = this.frame(l);
    const put = (u: number, y: number, t: number, id: number, gaps = 0.16): void => {
      const [x, z] = at(u, t);
      if (gaps > 0 && (hashInts(l.seed, u + 50, y, t + 50) >>> 5) % 100 < gaps * 100) return;
      w.set(x, l.y + y, z, id);
    };
    for (let t = -10; t <= 9; t++) {
      // Bruch in der Mitte: der vordere Teil ist verrutscht und liegt tiefer
      const front = t >= 1;
      const drop = front ? -1 : 0;
      const shift = front ? 2 : 0;
      const end = front ? t - 9 : -10 - t;
      const half = end >= 0 ? 0 : end === -1 ? 1 : end === -2 ? 2 : 3;
      if (t === 0 || t === 1) {
        for (let u = -2; u <= 2; u++) put(u, 0, t, SPRUCE_PLANKS, 0.55);
        continue;
      }
      put(shift, drop - 1, t, SPRUCE_LOG, 0);
      for (let u = -half; u <= half; u++) {
        const edge = Math.abs(u) === half;
        put(u + shift, drop, t, SPRUCE_PLANKS);
        if (edge) for (let y = 1; y <= (t < -6 ? 4 : 2); y++) put(u + shift, drop + y, t, y === 2 ? SPRUCE_LOG : SPRUCE_PLANKS, 0.22);
        else for (let y = 1; y <= 3; y++) put(u + shift, drop + y, t, WATER, 0);
      }
      // Achterdeck
      if (t < -6 && t > -10) for (let u = -half; u <= half; u++) put(u, 4, t, SPRUCE_SLAB[0], 0.3);
    }
    // Masten: einer steht noch, einer ist umgestürzt
    for (let y = 1; y <= 9; y++) put(0, y, -4, SPRUCE_LOG, 0);
    for (const u of [-2, -1, 1, 2]) put(u, 7, -4, OAK_FENCE, 0.2);
    for (let k = 0; k < 6; k++) put(4 + k, 0, 5, SPRUCE_LOG, 0.15);
    for (const [u, y, t, id] of [
      [0, 1, -8, LOOT_CHEST],
      [3, 0, 6, LOOT_CHEST],
      [-1, 1, -7, LANTERN],
    ]) {
      put(u, y - 1, t, SPRUCE_PLANKS, 0);
      put(u, y, t, id, 0);
    }
  }

  /**
   * Glutschmiede: runde Arena aus Basalt mit einer Esse in der Mitte und vier Löschkübeln an Galgen.
   * Die Lage der Kübel gehört zum Kampf (`BUCKET_SPOTS` in sim/forge.ts).
   */
  private smithy(w: BlockWriter, l: Landmark): void {
    const { at, face } = this.frame(l);
    const y0 = l.y;
    const put = (u: number, y: number, t: number, id: number): void => {
      const [x, z] = at(u, t);
      w.set(x, y0 + y, z, id);
    };
    for (let t = -14; t <= 14; t++)
      for (let u = -14; u <= 14; u++) {
        const d = Math.hypot(u, t);
        if (d > 14.2) continue;
        const spoke = d < 11.6 && (Math.abs(u) === Math.abs(t) || u === 0 || t === 0);
        const band = Math.abs(d - 5.5) < 0.5 || Math.abs(d - 11) < 0.5;
        this.pad(w, ...at(u, t), y0, d > 13 ? ASH : band || (spoke && d > 5.5) ? POLISHED_DEEPSTONE : BASALT, 14);
        if (d <= 12.1 || d > 13.2) continue;
        // Mauer mit vier Eingängen in den Diagonalen, oben ungleich abgebrochen
        const gate = Math.abs(Math.abs(u) - Math.abs(t)) < 3;
        const high = 2 + (hashInts(l.seed, u, t) % 3 === 0 ? 1 : 0);
        if (!gate) for (let y = 1; y <= high; y++) put(u, y, t, y === 1 ? POLISHED_DEEPSTONE : BASALT);
      }
    // Feuerschalen an den Eingängen
    for (const [u, t] of [[7, 10], [10, 7], [-7, 10], [-10, 7], [7, -10], [10, -7], [-7, -10], [-10, -7]]) {
      for (let y = 1; y <= 4; y++) put(u, y, t, y === 4 ? POLISHED_DEEPSTONE : BASALT);
      put(u, 5, t, EMBER_STONE);
    }
    // Vier Galgen mit Löschkübeln, hoch genug für den Koloss
    for (const [u, t] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
      for (let y = 1; y <= 5; y++) put(u * 10, y, t * 10, CHARRED_LOG);
      for (let k = 7; k <= 10; k++) put(u * k, 6, t * k, CHARRED_LOG);
      put(u * 7, 5, t * 7, QUENCH_BUCKET[0]);
    }
    // Esse in der Mitte, auf einem Sockel bündig mit dem Boden
    put(0, 1, 0, FORGE_HEARTH[0]);
    // Werkplatz eines Schmieds an der Mauer
    put(-11, 1, 3, ANVIL);
    put(-11, 1, -3, LOOT_CHEST);
    put(11, 1, 3, FURNACES[face(3)]);
    put(11, 1, -3, LOOT_CHEST);
  }

  /**
   * Versunkene Halle: Station einer alten Tauchergilde. Sie steht auf Säulen, der Eingang ist ein Loch im Boden.
   * Wie in einer Taucherglocke bleibt das Wasser draussen, solange niemand die Kuppel aufbricht.
   */
  private hall(w: BlockWriter, l: Landmark): void {
    const { at, face } = this.frame(l);
    const y0 = l.y;
    const put = (u: number, y: number, t: number, id: number): void => {
      const [x, z] = at(u, t);
      w.set(x, y0 + y, z, id);
    };
    const old = (u: number, y: number, t: number): boolean => hashInts(l.seed, u + 40, y + 40, t + 40) % 5 === 0;
    const R = 8.4;
    for (let t = -9; t <= 9; t++)
      for (let u = -9; u <= 9; u++) {
        const d = Math.hypot(u, t);
        if (d > R + 0.3) continue;
        const pool = Math.abs(u) <= 1 && Math.abs(t) <= 1;
        const rim = !pool && Math.abs(u) <= 2 && Math.abs(t) <= 2;
        // Boden mit Tauchloch in der Mitte
        put(u, 0, t, pool ? WATER : rim ? NACRE[1] : d > 7.2 ? POLISHED_DEEPSTONE : (u + t) & 1 ? NACRE[0] : POLISHED_STONE);
        if (!pool) put(u, -1, t, d > 5.5 && d < 7.6 ? SINTER[0] : POLISHED_DEEPSTONE);
        for (let y = 1; y <= 10; y++) {
          const s = Math.hypot(d, Math.max(0, y - 3) * 1.12);
          if (s > R + 0.2) continue;
          if (s < R - 0.8) {
            put(u, y, t, AIR);
            continue;
          }
          const a = Math.atan2(t, u);
          const rib = Math.abs(Math.sin(a * 4)) < 0.24;
          put(u, y, t, rib || y === 1 || y === 4 ? (old(u, y, t) ? SINTER[0] : NACRE[1]) : y > 4 ? STAINED_GLASS[y > 7 ? 7 : 6] : GLASS);
        }
      }
    // Säulen bis zum Meeresgrund, dazwischen Leuchttang
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
      const [u, t] = [Math.round(Math.cos(a) * 6.6), Math.round(Math.sin(a) * 6.6)];
      const [x, z] = at(u, t);
      if (w.get(x, 1, z) < 0) continue;
      for (let y = y0 - 2; y > y0 - 26; y--) {
        const id = w.get(x, y, z);
        if (FLUID_KIND[id] !== 1) break;
        w.set(x, y, z, (y - y0) % 4 === 0 ? NACRE[1] : old(u, y - y0, t) ? CORAL[k & 3] : POLISHED_STONE);
      }
    }
    // Luftquelle unter dem Eingang: Die Blasen zeigen den Weg
    {
      const [x, z] = at(0, 0);
      if (w.get(x, 1, z) >= 0)
        for (let y = y0 - 1; y > y0 - 26; y--) {
          if (FLUID_KIND[w.get(x, y, z)] !== 1) {
            w.set(x, y, z, AIR_VENT);
            break;
          }
          w.set(x, y, z, WATER);
        }
    }
    // Einrichtung der Gilde
    const corner = (u: number, t: number, ...ids: number[]): void => ids.forEach((id, i) => put(u, 1 + i, t, id));
    corner(5, 2, CRAFTING_TABLE, LANTERN);
    corner(5, -2, BOOKSHELF, BOOKSHELF);
    corner(5, -3, BOOKSHELF);
    corner(-5, 2, LOOT_CHEST);
    corner(-5, -2, KETTLE[0]);
    corner(-5, -3, COBBLE_WALL, LANTERN);
    corner(-3, 5, COBBLE_WALL, LANTERN);
    corner(3, 5, LOOT_CHEST);
    corner(-2, -5, BED[face(1)]);
    corner(-1, -5, BED[face(1) + 4]);
    corner(3, -5, COBBLE_WALL, LANTERN);
    for (const [u, t] of [[4, 3], [4, 4], [3, 4], [-4, 0], [-4, 1], [4, 0], [4, 1]]) put(u, 1, t, CARPETS[6]);
    // Lampe unter dem Scheitel der Kuppel
    put(0, 10, 0, NACRE[1]);
    put(0, 9, 0, LIGHT_CRYSTAL);
  }

  /** Moosbedeckte Blockhütte eines Kräuterkundigen. */
  private hut(w: BlockWriter, l: Landmark): void {
    const { at, face } = this.frame(l);
    const y0 = l.y;
    const set = (u: number, y: number, t: number, id: number): void => {
      const [x, z] = at(u, t);
      w.set(x, y0 + y, z, id);
    };
    for (let t = -5; t <= 4; t++) for (let u = -5; u <= 5; u++) this.pad(w, ...at(u, t), y0, Math.abs(u) > 4 || t < -3 || t > 3 ? l.turf : MOSSY_COBBLE, 8);
    for (let t = -3; t <= 3; t++)
      for (let u = -4; u <= 4; u++) {
        const wall = Math.abs(u) === 4 || Math.abs(t) === 3;
        const post = Math.abs(u) === 4 && Math.abs(t) === 3;
        if (!wall) {
          set(u, 0, t, SPRUCE_PLANKS);
          continue;
        }
        for (let y = 1; y <= 3; y++) set(u, y, t, post ? SPRUCE_LOG : y === 1 ? (hashInts(l.seed, u, t) % 3 ? COBBLESTONE : MOSSY_COBBLE) : SPRUCE_PLANKS);
      }
    // Fenster und Tür (Tür an der Seite t = −3)
    for (const [u, t] of [[-4, 0], [4, 0], [-2, 3], [2, 3], [2, -3]]) set(u, 2, t, GLASS);
    const d = face(0); // geschlossen, Blick ins Haus
    set(-1, 1, -3, SPRUCE_DOOR[d]);
    set(-1, 2, -3, SPRUCE_DOOR[d + 8]);
    // Satteldach, First entlang u
    for (let k = 0; k <= 4; k++)
      for (let u = -5; u <= 5; u++) {
        if (k === 4) {
          set(u, 3 + k, 0, SPRUCE_SLAB[0]);
          continue;
        }
        set(u, 3 + k, -4 + k, SPRUCE_STAIRS[face(0)]);
        set(u, 3 + k, 4 - k, SPRUCE_STAIRS[face(2)]);
        if (Math.abs(u) === 4) for (let t = -3 + k; t <= 3 - k; t++) set(u, 3 + k, t, SPRUCE_PLANKS);
      }
    // Kamin
    for (let y = 1; y <= 8; y++) set(3, y, 2, y > 7 ? COBBLE_WALL : COBBLESTONE);
    set(3, 1, 1, FURNACES[face(2)]);
    // Einrichtung
    set(1, 1, 2, KETTLE[0]);
    set(-3, 1, 1, BED[face(0)]);
    set(-3, 1, 2, BED[face(0) + 4]);
    set(-1, 1, 2, BOOKSHELF);
    set(-1, 2, 2, FLOWER_POT[1 + (l.seed % 7)]);
    set(3, 1, -2, CRAFTING_TABLE);
    set(-3, 1, -2, LOOT_CHEST);
    for (let u = -1; u <= 1; u++) for (let t = -1; t <= 0; t++) set(u, 1, t, CARPETS[(l.seed >>> 6) % 2 ? 5 : 3]);
    set(3, 2, -2, LANTERN);
    // Vorplatz mit Zaun und Lampe
    for (const u of [-5, 5]) for (const t of [-5, 4]) set(u, 1, t, SPRUCE_FENCE);
    set(1, 1, -4, SPRUCE_FENCE);
    set(1, 2, -4, LANTERN);
  }

  /** Runde, halb versandete Brunnenmauer; darunter führt ein Schacht in eine Kammer. */
  private well(w: BlockWriter, l: Landmark): void {
    const { at, face } = this.frame(l);
    const y0 = l.y;
    const deep = 13;
    const put = (u: number, y: number, t: number, id: number): void => {
      const [x, z] = at(u, t);
      w.set(x, y0 + y, z, id);
    };
    for (let t = -4; t <= 4; t++)
      for (let u = -4; u <= 4; u++) {
        const d = Math.hypot(u, t);
        if (d > 4.4) continue;
        this.pad(w, ...at(u, t), y0, SANDSTONE, 4);
        const broken = hashInts(l.seed, u, t) % 4;
        if (d > 3.3) for (let y = 1; y <= 1 + broken; y++) put(u, y, t, y === 3 ? SLABS[8][0] : SANDSTONE);
      }
    // Kammer
    for (let t = -5; t <= 5; t++)
      for (let u = -5; u <= 5; u++)
        for (let y = -deep - 1; y <= -deep + 5; y++) {
          const shell = Math.abs(u) === 5 || Math.abs(t) === 5 || y === -deep - 1 || y === -deep + 5;
          put(u, y, t, shell ? ((hashInts(l.seed, u, y, t) >>> 3) % 5 ? SANDSTONE : POLISHED_STONE) : AIR);
        }
    for (const [u, t] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) {
      for (let y = -deep; y <= -deep + 4; y++) put(u, y, t, y === -deep + 2 ? LIGHT_CRYSTAL : SANDSTONE);
    }
    // Schacht mit Leiter an einer Wand
    for (let y = -deep + 5; y <= 0; y++) {
      for (let t = -2; t <= 2; t++)
        for (let u = -2; u <= 2; u++) {
          const wall = Math.abs(u) === 2 || Math.abs(t) === 2;
          if (y < 0 || !wall) put(u, y, t, wall ? SANDSTONE : AIR);
        }
    }
    for (let y = -deep; y <= 0; y++) {
      if (y < -deep + 5) put(0, y, -2, SANDSTONE);
      put(0, y, -1, LADDER[face(0)]);
    }
    // Seichtes Becken, Brutstein auf Sandstein (→ Sandläufer) und Schätze
    for (let t = 0; t <= 2; t++) for (let u = -1; u <= 1; u++) put(u, -deep - 1, t, WATER);
    for (let t = 0; t <= 2; t++) for (let u = -1; u <= 1; u++) put(u, -deep - 2, t, SANDSTONE);
    put(0, -deep - 1, 1, SANDSTONE);
    put(0, -deep, 1, SPAWNER);
    put(-4, -deep, 0, LOOT_CHEST);
    put(4, -deep, 0, LOOT_CHEST);
    for (const u of [-4, 4]) for (const t of [-4, 4]) put(u, -deep, t, CARPETS[4]);
  }

  /** Sternwarte: runder Turm mit blauer Glaskuppel; oben steht die Sternenlinse. */
  private observatory(w: BlockWriter, l: Landmark): void {
    const { at, face } = this.frame(l);
    const y0 = l.y;
    const R = 7;
    const floors = [0, 6, 12];
    const put = (u: number, y: number, t: number, id: number): void => {
      const [x, z] = at(u, t);
      w.set(x, y0 + y, z, id);
    };
    const ring = (u: number, t: number): number => Math.hypot(u, t);
    for (let t = -10; t <= 10; t++)
      for (let u = -10; u <= 10; u++) {
        const d = ring(u, t);
        if (d > 10.3) continue;
        this.pad(w, ...at(u, t), y0, d > 8.6 ? l.turf : d > 7.4 ? POLISHED_STONE : STONE_BRICKS, 24);
        if (d > 7.4) continue;
        const wall = d > R - 0.65;
        for (let y = 1; y <= 12; y++) {
          if (wall) {
            // Dunkle Bänder und schmale Fenster gliedern die Mauer
            const window = (Math.abs(u) <= 0 || Math.abs(t) <= 0) && (y === 3 || y === 4 || y === 9 || y === 10);
            put(u, y, t, window ? STAINED_GLASS[6] : y % 6 === 0 ? POLISHED_DEEPSTONE : hashInts(l.seed, u, y, t) % 11 === 0 ? MOSSY_COBBLE : STONE_BRICKS);
          } else if (floors.includes(y)) put(u, y, t, (u + t) & 1 ? POLISHED_DEEPSTONE : POLISHED_STONE);
        }
        // Kuppel aus blauem Glas mit eingelassenen Leuchtkristallen als Sterne
        for (let y = 13; y <= 20; y++) {
          const s = Math.hypot(d, (y - 12.5) * 0.95);
          if (s > R + 0.2 || s < R - 0.85) continue;
          const star = hashInts(l.seed, u * 3, y, t * 5) % 9 === 0;
          const rib = u === 0 || t === 0;
          put(u, y, t, rib ? POLISHED_DEEPSTONE : star ? LIGHT_CRYSTAL : STAINED_GLASS[y > 17 ? 7 : 6]);
        }
      }
    // Offener Spalt in der Kuppel, durch den die Linse blickt
    for (let y = 14; y <= 20; y++) for (let t = -7; t <= -1; t++) if (Math.hypot(t, (y - 12.5) * 0.95) > R - 0.85) put(0, y, t, AIR);
    // Eingang
    const d = face(0);
    put(0, 1, -7, SPRUCE_DOOR[d]);
    put(0, 2, -7, SPRUCE_DOOR[d + 8]);
    for (let y = 1; y <= 2; y++) for (const t of [-6, -8]) put(0, y, t, AIR);
    for (const u of [-1, 1]) {
      put(u, 1, -8, COBBLE_WALL);
      put(u, 2, -8, LANTERN);
    }
    // Leiter an der Rückwand durch beide Böden
    for (let y = 1; y <= 12; y++) {
      put(0, y, 6, STONE_BRICKS);
      put(0, y, 5, LADDER[face(2)]);
    }
    // Erdgeschoss: Bibliothek mit Teppich
    for (const u of [-5, -4, 4, 5]) for (const t of [-2, -1, 1, 2]) for (let y = 1; y <= 3; y++) if (Math.hypot(u, t) < 6.2) put(u, y, t, BOOKSHELF);
    for (let t = -2; t <= 2; t++) for (let u = -2; u <= 2; u++) if (Math.abs(u) + Math.abs(t) < 4) put(u, 1, t, CARPETS[6]);
    put(-3, 1, 4, LOOT_CHEST);
    put(3, 1, 4, CRAFTING_TABLE);
    put(3, 2, 4, LANTERN);
    put(-1, 1, 4, COBBLE_WALL);
    put(-1, 2, 4, LANTERN);
    for (const [u, t] of [[-3, -4], [3, -4]]) {
      put(u, 1, t, COBBLE_WALL);
      put(u, 2, t, LANTERN);
    }
    // Zwischengeschoss: Kammer des Gelehrten
    put(-4, 7, 1, BED[face(0)]);
    put(-4, 7, 2, BED[face(0) + 4]);
    put(4, 7, 1, KETTLE[0]);
    put(4, 7, -1, LOOT_CHEST);
    put(-4, 7, -2, BOOKSHELF);
    put(-4, 8, -2, FLOWER_POT[4]);
    for (const [u, t] of [[-2, -4], [2, -4]]) {
      put(u, 7, t, COBBLE_WALL);
      put(u, 8, t, LANTERN);
    }
    // Kuppelsaal: Linse auf einem Sockel, umgeben von vier Säulen
    for (let t = -1; t <= 1; t++) for (let u = -1; u <= 1; u++) put(u, 13, t, u || t ? SLABS[9][0] : POLISHED_DEEPSTONE);
    put(0, 14, 0, STAR_LENS[face(2)]);
    for (const [u, t] of [[-4, -3], [4, -3], [-4, 3], [4, 3]]) {
      put(u, 13, t, POLISHED_DEEPSTONE);
      put(u, 14, t, LANTERN);
    }
    put(-5, 13, 0, LOOT_CHEST);
  }
}
