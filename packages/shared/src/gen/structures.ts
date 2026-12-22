/**
 * Bauwerke: Dörfer, Verliese, Hüterkammern und verlassene Stollen – eigene Entwürfe.
 * Die Lage folgt nur aus Seed und Regionsraster; jede Spalte zeichnet ihren Ausschnitt selbst.
 */
import { SEA_LEVEL } from '../constants';
import {
  AIR,
  ANVIL,
  BED,
  BOOKSHELF,
  CARROTS,
  COBBLE_WALL,
  COBBLESTONE,
  CRAFTING_TABLE,
  FARMLAND,
  FURNACES,
  GLASS,
  GRASS,
  GRAVEL,
  GUARD_STONE,
  HAY,
  IS_OPAQUE,
  LADDER,
  LANTERN,
  LOOT_CHEST,
  LUMIT_BLOCK,
  MOSSY_COBBLE,
  OAK_DOOR,
  OAK_FENCE,
  OAK_LOG,
  OAK_PLANKS,
  PATH,
  PLASTER,
  POLISHED_DEEPSTONE,
  RAIL,
  RUNE_ORE,
  SAND,
  SLABS,
  SNOWY_GRASS,
  SPAWNER,
  SPRUCE_LOG,
  SPRUCE_PLANKS,
  STAIRS,
  STONE_BRICKS,
  VILLAGE_STONE,
  WALL_TORCH,
  WATER,
  WHEAT,
} from '../registry/blocks';
import { hashInts, Rng } from '../util/hash';
import { Biome } from './biomes';
import type { BlockWriter, TerrainGenerator } from './terrain';

const VILLAGE_REGION = 18;
const MINE_REGION = 9;
const VILLAGE_RADIUS = 34;

interface House {
  x: number;
  z: number;
  y: number;
  /** Drehung: Tür zeigt nach 0 = −Z, 1 = +X, 2 = +Z, 3 = −X. */
  rot: number;
  kind: 'klein' | 'gross' | 'feld';
  seed: number;
}

interface Village {
  x: number;
  z: number;
  y: number;
  houses: House[];
  savanna: boolean;
}

interface Tunnel {
  x: number;
  z: number;
  alongX: boolean;
  /** Länge mit Vorzeichen. */
  len: number;
}

interface Mine {
  x: number;
  y: number;
  z: number;
  top: number;
  tunnels: Tunnel[];
}

/** Richtungen für Drehungen. */
const DX = [0, 1, 0, -1];
const DZ = [-1, 0, 1, 0];

export class StructurePlanner {
  private readonly villages = new Map<string, Village | null>();
  private readonly mines = new Map<string, Mine | null>();

  constructor(private readonly gen: TerrainGenerator) {}

  // -------------------------------------------------------------------------
  // Dörfer
  // -------------------------------------------------------------------------

  /** Dorf einer Region (oder null). */
  villageIn(rx: number, rz: number): Village | null {
    const key = `${rx},${rz}`;
    const hit = this.villages.get(key);
    if (hit !== undefined) return hit;
    if (this.villages.size > 400) this.villages.clear();
    const v = this.planVillage(rx, rz);
    this.villages.set(key, v);
    return v;
  }

  private planVillage(rx: number, rz: number): Village | null {
    const rng = new Rng(hashInts(this.gen.seed, rx, rz, 701));
    // Mehrere Bauplätze je Region probieren, damit Dörfer nicht zu selten sind
    for (let attempt = 0; attempt < 5; attempt++) {
      const x = (rx * VILLAGE_REGION + rng.int(3, VILLAGE_REGION - 4)) * 16 + 8;
      const z = (rz * VILLAGE_REGION + rng.int(3, VILLAGE_REGION - 4)) * 16 + 8;
      const c = this.gen.sample(x, z);
      if (![Biome.Plains, Biome.Meadow, Biome.Savanna, Biome.BirchGrove].includes(c.biome) || c.height <= SEA_LEVEL + 1 || c.mountain > 0.25) continue;
      let min = c.height;
      let max = c.height;
      let ok = true;
      for (let i = 0; i < 12 && ok; i++) {
        const a = (i / 12) * Math.PI * 2;
        const r = i % 2 ? 26 : 14;
        const s = this.gen.sample(Math.round(x + Math.cos(a) * r), Math.round(z + Math.sin(a) * r));
        min = Math.min(min, s.height);
        max = Math.max(max, s.height);
        if (s.height <= SEA_LEVEL || s.river > 0.05) ok = false;
      }
      if (!ok || max - min > 10) continue;
      const houses: House[] = [];
      // Zwei Wege kreuzen sich am Dorfplatz; Häuser stehen links und rechts davon
      for (let arm = 0; arm < 4; arm++)
        for (const along of [11, 21])
          for (const side of [-1, 1]) {
            if (rng.next() < 0.22) continue;
            const kind: House['kind'] = rng.next() < 0.26 ? 'feld' : rng.next() < 0.35 ? 'gross' : 'klein';
            const off = kind === 'gross' ? 7 : 6;
            // Weg entlang (DX, DZ); Haus quer dazu versetzt, Tür zum Weg
            const hx = x + DX[arm] * along + DX[(arm + 1) & 3] * off * side;
            const hz = z + DZ[arm] * along + DZ[(arm + 1) & 3] * off * side;
            if (houses.some((h) => Math.abs(h.x - hx) < 10 && Math.abs(h.z - hz) < 10)) continue;
            houses.push({ x: hx, z: hz, y: this.gen.sample(hx, hz).height, rot: side > 0 ? (arm + 3) & 3 : (arm + 1) & 3, kind, seed: hashInts(this.gen.seed, hx, hz, 702) });
          }
      if (houses.filter((h) => h.kind !== 'feld').length < 3) continue;
      return { x, z, y: c.height, houses, savanna: c.biome === Biome.Savanna };
    }
    return null;
  }

  private *villagesNear(x0: number, z0: number): Generator<Village> {
    const rx = Math.floor(x0 / 16 / VILLAGE_REGION);
    const rz = Math.floor(z0 / 16 / VILLAGE_REGION);
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        const v = this.villageIn(rx + dx, rz + dz);
        if (v && Math.abs(v.x - x0 - 8) < VILLAGE_RADIUS + 16 && Math.abs(v.z - z0 - 8) < VILLAGE_RADIUS + 16) yield v;
      }
  }

  /** Nächstes Dorf im Umkreis (für Tests und Aufnahmen). */
  findVillage(x: number, z: number, regions = 3): { x: number; y: number; z: number } | null {
    let best: Village | null = null;
    let bd = Infinity;
    const rx = Math.floor(x / 16 / VILLAGE_REGION);
    const rz = Math.floor(z / 16 / VILLAGE_REGION);
    for (let dz = -regions; dz <= regions; dz++)
      for (let dx = -regions; dx <= regions; dx++) {
        const v = this.villageIn(rx + dx, rz + dz);
        if (!v) continue;
        const d = Math.hypot(v.x - x, v.z - z);
        if (d < bd) {
          bd = d;
          best = v;
        }
      }
    return best && { x: best.x, y: best.y, z: best.z };
  }

  /** Auf Dorfplätzen, Wegen und an Stollen-Eingängen stehen keine Bäume. */
  blocksTrees(x: number, z: number): boolean {
    for (const v of this.villagesNear(Math.floor(x / 16) * 16, Math.floor(z / 16) * 16)) if (Math.hypot(v.x - x, v.z - z) < VILLAGE_RADIUS) return true;
    const m = this.mineIn(Math.floor(x / 16 / MINE_REGION), Math.floor(z / 16 / MINE_REGION));
    return !!m && Math.abs(m.x - x) < 6 && Math.abs(m.z - z) < 6;
  }

  applySurface(w: BlockWriter, cx: number, cz: number): void {
    for (const v of this.villagesNear(cx * 16, cz * 16)) this.drawVillage(w, v);
    this.drawShafts(w, cx, cz);
  }

  private drawVillage(w: BlockWriter, v: Village): void {
    // Wege
    const isGround = (id: number): boolean => id === GRASS || id === SNOWY_GRASS || id === SAND;
    for (let arm = 0; arm < 4; arm++)
      for (let a = 0; a <= 27; a++)
        for (let s = -1; s <= 1; s++) {
          const x = v.x + DX[arm] * a + DX[(arm + 1) & 3] * s;
          const z = v.z + DZ[arm] * a + DZ[(arm + 1) & 3] * s;
          if (w.get(x, 1, z) < 0) continue; // andere Spalte
          const y = this.gen.sample(x, z).height;
          if (!isGround(w.get(x, y, z))) continue;
          w.set(x, y, z, PATH);
          if (w.get(x, y + 1, z) !== AIR) w.set(x, y + 1, z, AIR);
        }
    for (const h of v.houses) {
      if (h.kind === 'feld') this.drawField(w, h);
      else this.drawHouse(w, h, v.savanna);
    }
    // Dorfplatz mit Brunnen und Dorfstein
    for (let dz = -4; dz <= 4; dz++)
      for (let dx = -4; dx <= 4; dx++) {
        if (Math.abs(dx) === 4 && Math.abs(dz) === 4) continue;
        const x = v.x + dx;
        const z = v.z + dz;
        for (let y = v.y + 1; y <= v.y + 7; y++) w.set(x, y, z, AIR);
        for (let y = v.y - 1; y > v.y - 7; y--) if (w.get(x, y, z) === AIR) w.set(x, y, z, COBBLESTONE);
        w.set(x, v.y, z, (dx + dz) & 1 ? PATH : STONE_BRICKS);
      }
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        const edge = dx !== 0 || dz !== 0;
        for (let y = v.y - 3; y < v.y; y++) w.set(v.x + dx, y, v.z + dz, edge ? COBBLESTONE : STONE_BRICKS);
        w.set(v.x + dx, v.y, v.z + dz, edge ? WATER : VILLAGE_STONE[0]);
      }
    for (let i = -2; i <= 2; i++)
      for (const [dx, dz] of [
        [i, -2],
        [i, 2],
        [-2, i],
        [2, i],
      ])
        w.set(v.x + dx, v.y + 1, v.z + dz, (Math.abs(dx) === 2 && Math.abs(dz) === 2) || dx === 0 || dz === 0 ? AIR : COBBLE_WALL);
    for (const [dx, dz] of [
      [-3, -3],
      [3, -3],
      [-3, 3],
      [3, 3],
    ]) {
      for (let k = 1; k <= 3; k++) w.set(v.x + dx, v.y + k, v.z + dz, OAK_FENCE);
      w.set(v.x + dx, v.y + 4, v.z + dz, LANTERN);
    }
  }

  /** Lokale Koordinaten eines gedrehten Bauplans: u quer zur Tür, t von der Tür ins Haus. */
  private local(h: House): { at: (u: number, t: number) => [number, number]; face: (f: number) => number } {
    // Bei rot = 0 zeigt die Tür nach −Z, ins Haus geht es nach +Z
    const inX = -DX[h.rot];
    const inZ = -DZ[h.rot];
    const sx = -inZ;
    const sz = inX;
    return {
      at: (u, t) => [h.x + sx * u + inX * t, h.z + sz * u + inZ * t],
      // f: 0 = nach draussen, 1 = nach +u, 2 = ins Haus, 3 = nach −u
      face: (f) => {
        const vx = f === 0 ? -inX : f === 2 ? inX : f === 1 ? sx : -sx;
        const vz = f === 0 ? -inZ : f === 2 ? inZ : f === 1 ? sz : -sz;
        return vx > 0 ? 1 : vx < 0 ? 3 : vz > 0 ? 2 : 0;
      },
    };
  }

  private drawHouse(w: BlockWriter, h: House, savanna: boolean): void {
    if (h.x < w.x0 - 9 || h.x > w.x0 + 24 || h.z < w.z0 - 9 || h.z > w.z0 + 24) return;
    const big = h.kind === 'gross';
    const half = big ? 3 : 2;
    const depth = big ? 7 : 5;
    const wallH = big ? 4 : 3;
    const t0 = -Math.floor(depth / 2);
    const t1 = t0 + depth - 1;
    const { at, face } = this.local(h);
    const rng = new Rng(h.seed);
    const wood = savanna ? OAK_PLANKS : rng.next() < 0.5 ? OAK_PLANKS : SPRUCE_PLANKS;
    const log = wood === OAK_PLANKS ? OAK_LOG : SPRUCE_LOG;
    const wall = rng.next() < 0.65 ? PLASTER : wood;
    const mat = wood === OAK_PLANKS ? 0 : 2;
    const y = h.y;
    const set = (u: number, dy: number, t: number, id: number): void => {
      const [x, z] = at(u, t);
      w.set(x, y + dy, z, id);
    };
    // Baugrund: freiräumen und Fundament bis zum Gelände
    for (let t = t0 - 2; t <= t1 + 1; t++)
      for (let u = -half - 1; u <= half + 1; u++) {
        for (let dy = 1; dy <= wallH + half + 4; dy++) set(u, dy, t, AIR);
        if (t < t0 - 1 || (t === t1 + 1 && Math.abs(u) > half) || Math.abs(u) > half) continue;
        for (let dy = 0; dy > -8; dy--) {
          const [x, z] = at(u, t);
          const cur = w.get(x, y + dy, z);
          if (dy < -1 && cur !== AIR && cur !== WATER) break;
          set(u, dy, t, COBBLESTONE);
        }
      }
    for (let t = t0; t <= t1; t++)
      for (let u = -half; u <= half; u++) {
        set(u, 0, t, wood);
        const edgeU = Math.abs(u) === half;
        const edgeT = t === t0 || t === t1;
        if (!edgeU && !edgeT) continue;
        for (let dy = 1; dy <= wallH; dy++) {
          let id = edgeU && edgeT ? log : wall;
          // Fenster: seitlich in der Mitte, vorn und hinten neben der Achse
          const window = edgeU ? Math.abs(t) <= (big ? 1 : 0) : Math.abs(u) === (big ? 2 : 1) && t === t0;
          if (dy === 2 && !(edgeU && edgeT) && window) id = GLASS;
          set(u, dy, t, id);
        }
      }
    // Tür mit Stufe davor
    set(0, 1, t0, OAK_DOOR[face(2)]);
    set(0, 2, t0, OAK_DOOR[face(2) + 8]);
    const [sx, sz] = at(0, t0 - 1);
    if (w.get(sx, y, sz) >= 0) {
      w.set(sx, y, sz, PATH);
      w.set(sx, y - 1, sz, COBBLESTONE);
    }
    // Satteldach: Treppen von beiden Seiten, First aus Stufen
    for (let k = 0; k <= half + 1; k++) {
      const u = half + 1 - k;
      const dy = wallH + 1 + k - 1;
      for (let t = t0 - 1; t <= t1 + 1; t++) {
        if (u === 0) {
          set(0, dy, t, SLABS[mat][0]);
          continue;
        }
        set(-u, dy, t, STAIRS[mat][face(1)]);
        set(u, dy, t, STAIRS[mat][face(3)]);
      }
      // Giebelwände
      for (const t of [t0, t1]) for (let v = -u + 1; v <= u - 1; v++) set(v, dy, t, v === 0 && k === 1 ? GLASS : wall);
    }
    // Einrichtung
    // Bett: Fussteil vorn, Kopf an der Rückwand
    set(-half + 1, 1, t1 - 2, BED[face(2)]);
    set(-half + 1, 1, t1 - 1, BED[face(2) + 4]);
    const corner = rng.int(0, 4);
    set(half - 1, 1, t1 - 1, [CRAFTING_TABLE, FURNACES[face(0)], BOOKSHELF, ANVIL, HAY][corner]);
    if (corner === 2) set(half - 1, 2, t1 - 1, BOOKSHELF);
    if (big) {
      set(half - 1, 1, t0 + 1, CRAFTING_TABLE);
      set(-half + 1, 1, t0 + 1, rng.next() < 0.7 ? LOOT_CHEST : HAY);
      set(half - 1, 3, 0, WALL_TORCH[face(3)]);
    }
    set(0, 3, t1 - 1, WALL_TORCH[face(0)]);
    // Fackel über der Tür
    set(0, 3, t0 - 1, WALL_TORCH[face(0)]);
  }

  private drawField(w: BlockWriter, h: House): void {
    if (h.x < w.x0 - 8 || h.x > w.x0 + 23 || h.z < w.z0 - 8 || h.z > w.z0 + 23) return;
    const { at } = this.local(h);
    const crop = h.seed & 1 ? WHEAT : CARROTS;
    for (let t = -3; t <= 3; t++)
      for (let u = -4; u <= 4; u++) {
        const [x, z] = at(u, t);
        for (let dy = 1; dy <= 5; dy++) w.set(x, h.y + dy, z, AIR);
        for (let dy = -1; dy > -6; dy--) if (w.get(x, h.y + dy, z) === AIR) w.set(x, h.y + dy, z, COBBLESTONE);
        if (w.get(x, h.y - 1, z) === GRASS) w.set(x, h.y - 1, z, 2);
        if (Math.abs(u) === 4 || Math.abs(t) === 3) w.set(x, h.y, z, OAK_LOG);
        else if (u === 0) w.set(x, h.y, z, WATER);
        else {
          w.set(x, h.y, z, FARMLAND[1]);
          const r = hashInts(h.seed, u, t);
          w.set(x, h.y + 1, z, crop[Math.min(crop.length - 1, (r % crop.length) + 1)]);
        }
      }
    const [px, pz] = at(4, 3);
    w.set(px, h.y + 1, pz, OAK_FENCE);
    w.set(px, h.y + 2, pz, LANTERN);
  }

  // -------------------------------------------------------------------------
  // Unterirdisches
  // -------------------------------------------------------------------------

  applyUnderground(w: BlockWriter, cx: number, cz: number): void {
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) this.drawDungeon(w, cx + dx, cz + dz);
    const rx = Math.floor(cx / MINE_REGION);
    const rz = Math.floor(cz / MINE_REGION);
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        const m = this.mineIn(rx + dx, rz + dz);
        if (m && Math.abs(m.x - w.x0 - 8) < 80 && Math.abs(m.z - w.z0 - 8) < 80) this.drawMine(w, m);
      }
  }

  /** Verlies oder Hüterkammer, deren Mitte in dieser Spalte liegt (oder null). */
  dungeonIn(cx: number, cz: number): { x: number; y: number; z: number; guard: boolean; seed: number } | null {
    const h = hashInts(this.gen.seed, cx, cz, 801);
    if (h % 34 !== 0) return null;
    const rng = new Rng(h);
    const x = cx * 16 + rng.int(4, 11);
    const z = cz * 16 + rng.int(4, 11);
    const s = this.gen.sample(x, z);
    const guard = rng.next() < 0.3;
    const y = guard ? rng.int(12, 24) : rng.int(14, 44);
    if (s.height < y + 14) return null;
    return { x, y, z, guard, seed: h };
  }

  private drawDungeon(w: BlockWriter, cx: number, cz: number): void {
    const d = this.dungeonIn(cx, cz);
    if (!d) return;
    const r = d.guard ? 6 : 4;
    const height = d.guard ? 6 : 4;
    const wall = (x: number, y: number, z: number): number => {
      const k = hashInts(d.seed, x, y, z) % 10;
      return d.guard ? (k < 7 ? POLISHED_DEEPSTONE : STONE_BRICKS) : k < 5 ? STONE_BRICKS : k < 8 ? MOSSY_COBBLE : COBBLESTONE;
    };
    for (let dz = -r - 1; dz <= r + 1; dz++)
      for (let dx = -r - 1; dx <= r + 1; dx++)
        for (let dy = -1; dy <= height; dy++) {
          const shell = Math.abs(dx) > r || Math.abs(dz) > r || dy === -1 || dy === height;
          const x = d.x + dx;
          const y = d.y + dy;
          const z = d.z + dz;
          if (w.get(x, y, z) < 0) continue;
          w.set(x, y, z, shell ? wall(x, y, z) : AIR);
        }
    // Kurze Gänge nach draussen verbinden den Raum mit Höhlen
    for (let f = 0; f < 4; f++) {
      if (((d.seed >>> (8 + f)) & 1) === 0 && f !== d.seed % 4) continue;
      for (let a = r + 1; a <= r + 8; a++)
        for (let s = -1; s <= 0; s++)
          for (let dy = 0; dy < 3; dy++) w.set(d.x + DX[f] * a + DX[(f + 1) & 3] * s, d.y + dy, d.z + DZ[f] * a + DZ[(f + 1) & 3] * s, AIR);
    }
    if (d.guard) {
      // Säulen mit Laternen, Wächterstein in der Mitte, Schätze an der Rückwand
      for (const [dx, dz] of [
        [-4, -4],
        [4, -4],
        [-4, 4],
        [4, 4],
      ]) {
        for (let dy = 0; dy < height; dy++) w.set(d.x + dx, d.y + dy, d.z + dz, POLISHED_DEEPSTONE);
        w.set(d.x + dx + (dx < 0 ? 1 : -1), d.y, d.z + dz, LANTERN);
      }
      w.set(d.x, d.y - 1, d.z, GUARD_STONE[0]);
      for (const dx of [-5, 0, 5]) {
        w.set(d.x + dx, d.y, d.z + r, LOOT_CHEST);
        w.set(d.x + dx, d.y + 1, d.z + r, AIR);
      }
      w.set(d.x - 2, d.y - 1, d.z + r, LUMIT_BLOCK);
      w.set(d.x + 2, d.y - 1, d.z + r, RUNE_ORE);
      return;
    }
    w.set(d.x, d.y, d.z, SPAWNER);
    w.set(d.x - r, d.y, d.z + ((d.seed >>> 4) % 5) - 2, LOOT_CHEST);
    if (d.seed & 64) w.set(d.x + r, d.y, d.z - ((d.seed >>> 9) % 5) + 2, LOOT_CHEST);
  }

  mineIn(rx: number, rz: number): Mine | null {
    const key = `${rx},${rz}`;
    const hit = this.mines.get(key);
    if (hit !== undefined) return hit;
    if (this.mines.size > 600) this.mines.clear();
    const m = this.planMine(rx, rz);
    this.mines.set(key, m);
    return m;
  }

  /** Liegt die Stelle in einem Gang eines Stollens? */
  inMine(x: number, y: number, z: number): boolean {
    const rx = Math.floor(x / 16 / MINE_REGION);
    const rz = Math.floor(z / 16 / MINE_REGION);
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        const m = this.mineIn(rx + dx, rz + dz);
        if (!m || y !== m.y) continue;
        for (const t of m.tunnels) {
          const a = (t.alongX ? x - t.x : z - t.z) * Math.sign(t.len);
          if (Math.abs(t.alongX ? z - t.z : x - t.x) <= 1 && a >= -1 && a <= Math.abs(t.len)) return true;
        }
      }
    return false;
  }

  private planMine(rx: number, rz: number): Mine | null {
    const rng = new Rng(hashInts(this.gen.seed, rx, rz, 811));
    if (rng.next() > 0.5) return null;
    const x = (rx * MINE_REGION + rng.int(3, MINE_REGION - 4)) * 16 + rng.int(4, 11);
    const z = (rz * MINE_REGION + rng.int(3, MINE_REGION - 4)) * 16 + rng.int(4, 11);
    const s = this.gen.sample(x, z);
    if (s.height < SEA_LEVEL + 3 || s.mountain > 0.3 || s.river > 0.01) return null;
    const y = rng.int(26, 40);
    // Gänge als Folge rechtwinkliger Abschnitte, jeder beginnt auf einem früheren
    const tunnels: Tunnel[] = [];
    const n = rng.int(5, 8);
    for (let i = 0; i < n; i++) {
      const from = i < 2 ? { x, z } : (() => {
        const t = tunnels[rng.int(0, tunnels.length - 1)];
        const a = Math.round(t.len * (0.4 + rng.next() * 0.6));
        return t.alongX ? { x: t.x + a, z: t.z } : { x: t.x, z: t.z + a };
      })();
      const alongX = i < 2 ? i === 0 : !tunnels[tunnels.length - 1].alongX;
      const len = rng.int(14, 30) * (rng.next() < 0.5 ? -1 : 1);
      if (Math.abs(from.x - x) > 44 || Math.abs(from.z - z) > 44) continue;
      tunnels.push({ x: from.x, z: from.z, alongX, len });
    }
    return { x, y, z, top: s.height, tunnels };
  }

  private drawMine(w: BlockWriter, m: Mine): void {
    const carve = (x: number, y: number, z: number): void => {
      const cur = w.get(x, y, z);
      if (cur > 0 && cur !== WATER) w.set(x, y, z, AIR);
    };
    for (const t of m.tunnels) {
      const n = Math.abs(t.len);
      const dir = Math.sign(t.len);
      for (let a = -1; a <= n; a++)
        for (let s = -1; s <= 1; s++) {
          const x = t.alongX ? t.x + a * dir : t.x + s;
          const z = t.alongX ? t.z + s : t.z + a * dir;
          if (w.get(x, 1, z) < 0) continue;
          for (let dy = 0; dy < 3; dy++) carve(x, m.y + dy, z);
          // Boden: Bretter über Hohlräumen, sonst etwas Kies
          const below = w.get(x, m.y - 1, z);
          if (below === AIR) w.set(x, m.y - 1, z, OAK_PLANKS);
          else if (s === 0 && hashInts(m.x, x, z) % 5 === 0) w.set(x, m.y - 1, z, GRAVEL);
        }
      // Stützen alle fünf Blöcke
      for (let a = 3; a < n; a += 5) {
        const px = t.alongX ? t.x + a * dir : t.x;
        const pz = t.alongX ? t.z : t.z + a * dir;
        if (hashInts(m.z, px, pz) % 6 === 0) continue;
        for (const s of [-1, 1]) {
          const x = t.alongX ? px : px + s;
          const z = t.alongX ? pz + s : pz;
          w.set(x, m.y, z, OAK_FENCE);
          w.set(x, m.y + 1, z, OAK_FENCE);
        }
        for (let s = -1; s <= 1; s++) w.set(t.alongX ? px : px + s, m.y + 2, t.alongX ? pz + s : pz, OAK_PLANKS);
        if (hashInts(m.y, px, pz) % 4 === 0) w.set(t.alongX ? px + 1 : px, m.y + 2, t.alongX ? pz : pz + 1, WALL_TORCH[t.alongX ? 1 : 2]);
      }
      // Alte Schienen mit Lücken (ab Generator 5); an Kreuzungen gilt, was zuletzt gelegt wurde
      if (this.gen.version >= 5)
        for (let a = 1; a < n - 1; a++) {
          const x = t.alongX ? t.x + a * dir : t.x;
          const z = t.alongX ? t.z : t.z + a * dir;
          if (w.get(x, m.y, z) === AIR && IS_OPAQUE[w.get(x, m.y - 1, z)] && hashInts(m.z, x, z, 813) % 9 > 1) w.set(x, m.y, z, RAIL[t.alongX ? 1 : 0]);
        }
      // Am Ende: Truhe oder Brutstein
      const ex = t.alongX ? t.x + n * dir : t.x;
      const ez = t.alongX ? t.z : t.z + n * dir;
      const k = hashInts(this.gen.seed, ex, ez, 812) % 10;
      if (k < 4) w.set(ex, m.y, ez, LOOT_CHEST);
      else if (k === 4) w.set(ex, m.y, ez, SPAWNER);
    }
  }

  /** Schacht mit Leiter vom Stollen bis zu einem kleinen Unterstand an der Oberfläche. */
  private drawShafts(w: BlockWriter, cx: number, cz: number): void {
    const rx = Math.floor(cx / MINE_REGION);
    const rz = Math.floor(cz / MINE_REGION);
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        const m = this.mineIn(rx + dx, rz + dz);
        if (!m || Math.abs(m.x - w.x0 - 8) > 14 || Math.abs(m.z - w.z0 - 8) > 14) continue;
        for (let y = m.y; y <= m.top; y++)
          for (let sz = -2; sz <= 2; sz++)
            for (let sx = -2; sx <= 2; sx++) {
              const inner = Math.abs(sx) < 2 && Math.abs(sz) < 2;
              if (inner) w.set(m.x + sx, y, m.z + sz, AIR);
              else if (y > m.y + 3 && (w.get(m.x + sx, y, m.z + sz) === AIR || w.get(m.x + sx, y, m.z + sz) === WATER || y === m.top)) w.set(m.x + sx, y, m.z + sz, COBBLESTONE);
            }
        // Leiter an der Nordwand (zeigt nach +Z); unten hält eine Steinsäule sie
        for (let y = m.y; y <= m.top; y++) {
          w.set(m.x, y, m.z - 2, COBBLESTONE);
          w.set(m.x, y, m.z - 1, LADDER[2]);
        }
        // Unterstand
        for (let sz = -2; sz <= 2; sz++)
          for (let sx = -2; sx <= 2; sx++) {
            for (let dy = 1; dy <= 5; dy++) w.set(m.x + sx, m.top + dy, m.z + sz, AIR);
            w.set(m.x + sx, m.top + 4, m.z + sz, SLABS[2][0]);
          }
        for (const [sx, sz] of [
          [-2, -2],
          [2, -2],
          [-2, 2],
          [2, 2],
        ])
          for (let dy = 1; dy <= 3; dy++) w.set(m.x + sx, m.top + dy, m.z + sz, OAK_FENCE);
        w.set(m.x + 2, m.top + 1, m.z, LANTERN);
      }
  }

  /** Nächster Stollen bzw. nächstes Verlies (Tests, Aufnahmen). */
  findDungeon(x: number, z: number, guard: boolean, radius = 24): { x: number; y: number; z: number } | null {
    const cx = Math.floor(x / 16);
    const cz = Math.floor(z / 16);
    for (let r = 0; r <= radius; r++)
      for (let dz = -r; dz <= r; dz++)
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const d = this.dungeonIn(cx + dx, cz + dz);
          if (d && d.guard === guard) return d;
        }
    return null;
  }

  findMine(x: number, z: number): Mine | null {
    const rx = Math.floor(x / 16 / MINE_REGION);
    const rz = Math.floor(z / 16 / MINE_REGION);
    for (let r = 0; r <= 3; r++)
      for (let dz = -r; dz <= r; dz++)
        for (let dx = -r; dx <= r; dx++) {
          const m = this.mineIn(rx + dx, rz + dz);
          if (m) return m;
        }
    return null;
  }
}
