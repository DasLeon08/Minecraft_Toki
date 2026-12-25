/**
 * Weltkarte: merkt sich von jeder geladenen Spalte, wie sie von oben aussieht.
 * Regionen zu 128 × 128 Blöcken (RGB 5/6/5, 0 = noch nie gesehen) liegen in einer eigenen Datenbank,
 * damit der Weltspeicher davon unberührt bleibt.
 */
import { openDB, type IDBPDatabase } from 'idb';
import { columnKey, FLUID_KIND, getBlock, Shape, TINT_STRIDE, tintMap, type ChunkColumn, type World, type WorldGenerator } from '@blockcraft/shared';

export const REGION = 128;
const DB = 'bc-karten';
/** Farben der Wegpunkte (der Reihe nach vergeben). */
export const PIN_COLORS = ['#ff6b4a', '#ffd35a', '#7ce05a', '#5ad0ff', '#b48aff', '#ff8ad0'];
export const MAX_PINS = 60;

export interface Waypoint {
  id: string;
  name: string;
  color: string;
  x: number;
  y: number;
  z: number;
  /** Selbst gesetzter Punkt oder Ort des letzten Todes. */
  kind: 'punkt' | 'tod';
}

export interface Region {
  px: Uint16Array;
  /** Zählt bei jeder Änderung hoch (zum Neuzeichnen). */
  version: number;
  dirty: boolean;
}

let dbPromise: Promise<IDBPDatabase> | null = null;
function db(): Promise<IDBPDatabase> {
  dbPromise ??= openDB(DB, 1, {
    upgrade(d) {
      d.createObjectStore('regionen');
      d.createObjectStore('punkte');
    },
  });
  return dbPromise;
}

/** Löscht die Karte einer gelöschten Welt. */
export async function forgetMap(worldId: string): Promise<void> {
  try {
    const d = await db();
    await d.delete('regionen', IDBKeyRange.bound(`${worldId}/`, `${worldId}/\uffff`));
    await d.delete('punkte', worldId);
    await d.delete('punkte', `${worldId}#fahnen`);
  } catch {
    // Speicher gesperrt: dann gibt es auch keine Karte
  }
}

const cleanName = (s: unknown): string => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 24) || 'Wegpunkt';

/** Aufgestellte Fahne: erscheint mit ihrem Muster auf der Karte. */
export interface MapFlag {
  x: number;
  z: number;
  design: string;
}
const MAX_FLAGS = 200;

export class WorldMap {
  /** Fahnen am Mast, je Spalte. */
  private readonly flagsAt = new Map<number, MapFlag[]>();
  flags: MapFlag[] = [];
  readonly regions = new Map<string, Region>();
  points: Waypoint[] = [];
  /** Wird aufgerufen, wenn sich Wegpunkte ändern. */
  onPoints: (() => void) | null = null;
  private readonly queue: number[] = [];
  private readonly queued = new Set<number>();
  private readonly seen = new Map<number, ChunkColumn>();
  private readonly loading = new Set<string>();
  private sinceSave = 0;
  private refresh = 0;

  /** `worldId` = null: nur im Speicher (Gast in einem fremden Raum). */
  constructor(
    private readonly worldId: string | null,
    private readonly world: World,
    private readonly gen: WorldGenerator,
  ) {}

  async load(): Promise<void> {
    if (!this.worldId) return;
    try {
      const list = (await (await db()).get('punkte', this.worldId)) as Waypoint[] | undefined;
      if (Array.isArray(list)) this.points = list.filter((p) => p && [p.x, p.y, p.z].every(Number.isFinite)).slice(0, MAX_PINS).map((p) => ({ ...p, name: cleanName(p.name) }));
      const flags = (await (await db()).get('punkte', `${this.worldId}#fahnen`)) as MapFlag[] | undefined;
      if (Array.isArray(flags)) {
        for (const f of flags.slice(0, MAX_FLAGS)) {
          const k = columnKey(f.x >> 4, f.z >> 4);
          if (Number.isFinite(f.x + f.z) && !this.seen.has(k)) this.flagsAt.set(k, [...(this.flagsAt.get(k) ?? []), { x: f.x, z: f.z, design: String(f.design ?? '') }]);
        }
        this.flags = [...this.flagsAt.values()].flat();
      }
      this.onPoints?.();
    } catch {
      // Speicher gesperrt: Karte gilt nur für diese Sitzung
    }
  }

  private key(rx: number, rz: number): string {
    return `${rx},${rz}`;
  }

  /** Region holen; gespeicherte Teile kommen nach und füllen nur Lücken. */
  region(rx: number, rz: number, create = false): Region | null {
    const k = this.key(rx, rz);
    let r = this.regions.get(k);
    if (!r && create) {
      r = { px: new Uint16Array(REGION * REGION), version: 1, dirty: false };
      this.regions.set(k, r);
    }
    if (this.worldId && !this.loading.has(k)) {
      this.loading.add(k);
      void this.fetch(k, rx, rz);
    }
    return r ?? null;
  }

  private async fetch(k: string, rx: number, rz: number): Promise<void> {
    try {
      const old = (await (await db()).get('regionen', `${this.worldId}/${k}`)) as Uint16Array | undefined;
      if (!(old instanceof Uint16Array) || old.length !== REGION * REGION) return;
      let r = this.regions.get(k);
      if (!r) {
        r = { px: old, version: 1, dirty: false };
        this.regions.set(k, r);
        return;
      }
      for (let i = 0; i < old.length; i++) if (!r.px[i]) r.px[i] = old[i];
      r.version++;
    } catch {
      void rx;
      void rz;
    }
  }

  /** Pro Bild: neue Spalten aufnehmen, die Umgebung ab und zu auffrischen. */
  update(dt: number, px: number, pz: number): void {
    this.refresh -= dt;
    if (this.refresh <= 0) {
      this.refresh = 2;
      const [cx, cz] = [Math.floor(px) >> 4, Math.floor(pz) >> 4];
      for (const [k, col] of this.world.columns) {
        const near = Math.abs(col.cx - cx) <= 1 && Math.abs(col.cz - cz) <= 1;
        if ((this.seen.get(k) === col && !near) || this.queued.has(k)) continue;
        this.queued.add(k);
        this.queue.push(k);
      }
      if (this.seen.size > 4000) for (const k of [...this.seen.keys()]) if (!this.world.columns.has(k)) this.seen.delete(k);
    }
    for (let i = 0; i < 2 && this.queue.length; i++) {
      const k = this.queue.shift()!;
      this.queued.delete(k);
      const col = this.world.columns.get(k);
      if (!col) continue;
      this.seen.set(k, col);
      this.paint(col);
      this.findFlags(col);
    }
    this.sinceSave += dt;
    if (this.sinceSave > 12) {
      this.sinceSave = 0;
      void this.save();
    }
  }

  /** Oberster sichtbarer Block: [Höhe, ID, Wassertiefe]. */
  private top(col: ChunkColumn, x: number, z: number): [number, number, number] {
    let depth = 0;
    let surface = -1;
    for (let y = col.topSection() * 16 + 15; y >= 0; y--) {
      const id = col.getBlock(x, y, z);
      if (id === 0) continue;
      if (FLUID_KIND[id] === 1) {
        if (surface < 0) surface = y;
        depth++;
        continue;
      }
      const s = getBlock(id).shape;
      if (s === Shape.Cross || s === Shape.Torch || s === Shape.Crop || s === Shape.Pennant) continue;
      return [surface >= 0 ? surface : y, id, depth];
    }
    return [0, 0, depth];
  }

  /** Fahnen am Mast in dieser Spalte (Behänge an Wänden zählen nicht). */
  private findFlags(col: ChunkColumn): void {
    const k = columnKey(col.cx, col.cz);
    const list: MapFlag[] = [];
    for (const [i, be] of col.blockEntities) {
      if (be.type !== 'fahne') continue;
      const [x, y, z] = [i & 15, i >> 8, (i >> 4) & 15];
      if (getBlock(col.getBlock(x, y, z)).kind === 'fahne' && getBlock(col.getBlock(x, y, z)).state === 0) list.push({ x: col.cx * 16 + x, z: col.cz * 16 + z, design: be.container.slots[0]?.design ?? '' });
    }
    if (JSON.stringify(list) === JSON.stringify(this.flagsAt.get(k) ?? [])) return;
    if (list.length) this.flagsAt.set(k, list);
    else this.flagsAt.delete(k);
    this.flags = [...this.flagsAt.values()].flat().slice(0, MAX_FLAGS);
    if (this.worldId) void db().then((d) => d.put('punkte', this.flags, `${this.worldId}#fahnen`)).catch(() => undefined);
  }

  private paint(col: ChunkColumn): void {
    const wx = col.cx * 16;
    const wz = col.cz * 16;
    const r = this.region(Math.floor(wx / REGION), Math.floor(wz / REGION), true)!;
    const ox = wx - Math.floor(wx / REGION) * REGION;
    const oz = wz - Math.floor(wz / REGION) * REGION;
    const north = this.world.columns.get(columnKey(col.cx, col.cz - 1));
    const tint = tintMap(this.gen, col.cx, col.cz);
    let changed = false;
    for (let x = 0; x < 16; x++) {
      let above = north ? this.top(north, x, 15)[0] : -1;
      for (let z = 0; z < 16; z++) {
        const [y, id, depth] = this.top(col, x, z);
        const d = getBlock(id);
        let c = d.mapColor;
        let f = above < 0 || y === above ? 1 : y > above ? 1.13 : 0.86;
        above = y;
        let [cr, cg, cb] = [(c >> 16) & 255, (c >> 8) & 255, c & 255];
        if (depth > 0) {
          // Wasser: je tiefer, desto dunkler
          c = 0x3f78d8;
          f = Math.max(0.55, 1.08 - depth * 0.05);
          [cr, cg, cb] = [(c >> 16) & 255, (c >> 8) & 255, c & 255];
        } else if (d.tint) {
          const t = (d.tint === 1 ? tint.grass : tint.leaves)[z * TINT_STRIDE + x];
          [cr, cg, cb] = [(cr * (t >> 11)) / 16, (cg * ((t >> 5) & 63)) / 32, (cb * (t & 31)) / 16];
        }
        const q = (v: number, max: number): number => Math.max(0, Math.min(max, Math.round((v * f * max) / 255)));
        const v = (q(cr, 31) << 11) | (q(cg, 63) << 5) | q(cb, 31) || 0x0841;
        const i = (oz + z) * REGION + ox + x;
        if (r.px[i] !== v) {
          r.px[i] = v;
          changed = true;
        }
      }
    }
    if (!changed) return;
    r.version++;
    r.dirty = true;
  }

  /** Setzt einen Wegpunkt; der Todespunkt wird ersetzt statt ergänzt. */
  addPoint(p: { name: string; x: number; y: number; z: number; kind?: 'punkt' | 'tod' }): void {
    const kind = p.kind ?? 'punkt';
    const rest = kind === 'tod' ? this.points.filter((q) => q.kind !== 'tod') : this.points;
    if (rest.length >= MAX_PINS) return;
    const used = rest.filter((q) => q.kind === 'punkt').length;
    this.points = [...rest, { id: `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`, name: cleanName(p.name), color: kind === 'tod' ? '#e8e4dc' : PIN_COLORS[used % PIN_COLORS.length], x: Math.round(p.x), y: Math.round(p.y), z: Math.round(p.z), kind }];
    this.savePoints();
  }

  removePoint(id: string): void {
    this.points = this.points.filter((p) => p.id !== id);
    this.savePoints();
  }

  private savePoints(): void {
    this.onPoints?.();
    if (this.worldId) void db().then((d) => d.put('punkte', this.points, this.worldId!)).catch(() => undefined);
  }

  async save(): Promise<void> {
    if (!this.worldId) return;
    const list = [...this.regions].filter(([, r]) => r.dirty);
    if (!list.length) return;
    for (const [, r] of list) r.dirty = false;
    try {
      const tx = (await db()).transaction('regionen', 'readwrite');
      for (const [k, r] of list) {
        // Früher Gesehenes nicht überschreiben, falls die gespeicherte Region noch nicht geladen war
        const old = (await tx.store.get(`${this.worldId}/${k}`)) as Uint16Array | undefined;
        if (old instanceof Uint16Array && old.length === r.px.length) for (let i = 0; i < old.length; i++) if (!r.px[i]) r.px[i] = old[i];
        await tx.store.put(r.px, `${this.worldId}/${k}`);
      }
      await tx.done;
    } catch {
      // Karte ist verzichtbar: beim nächsten Mal erneut versuchen
      for (const [, r] of list) r.dirty = true;
    }
  }
}
