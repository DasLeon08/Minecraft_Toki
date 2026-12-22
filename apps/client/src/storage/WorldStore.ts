/**
 * Speicherung im Browser (IndexedDB). Gespeichert werden nur veränderte Chunks;
 * unveränderte entstehen beim Laden neu aus dem Seed.
 */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import {
  applyBlockEntities,
  applyDiff,
  ChunkColumn,
  cleanRules,
  columnKey,
  createGenerator,
  encodeColumn,
  GENERATOR_VERSION,
  knownGenerator,
  SAVE_FORMAT_VERSION,
  type PackedColumn,
  type WorldGenerator,
  type GameMode,
  type ItemStack,
  type MobSave,
  type PlayerPersist,
  type WorldRules,
} from '@blockcraft/shared';

export interface WorldMeta {
  id: string;
  name: string;
  seed: number;
  /** Ursprüngliche Seed-Eingabe (zur Anzeige). */
  seedText: string;
  mode: GameMode;
  createdAt: number;
  lastPlayed: number;
  /** Spielzeit in Ticks (Tag-Nacht-Zyklus). */
  time: number;
  version: number;
  /** Version der Weltgenerierung bei Erstellung (fehlt bei ganz alten Welten). */
  genVersion?: number;
  /** Schwierigkeit und weitere Welt-Einstellungen. */
  rules?: WorldRules;
  weather?: 0 | 1 | 2;
}

export interface PlayerSave {
  worldId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  flying: boolean;
  /** Phase 1: nur Block-IDs der Hotbar (wird beim Laden migriert). */
  hotbar?: number[];
  selected: number;
  /** Ab Phase 2: Inventar, Leben, Hunger … */
  state?: PlayerPersist;
}

export interface SavedItem {
  item: ItemStack;
  x: number;
  y: number;
  z: number;
  age: number;
}

interface EntitiesRecord {
  worldId: string;
  items: SavedItem[];
  /** Tiere, Siedler und Wächter. */
  mobs?: MobSave[];
}

interface ChunkRecord {
  worldId: string;
  cx: number;
  cz: number;
  /** Ganze Spalte (Normalfall). */
  data?: Uint8Array;
  /** Nur der Unterschied zur erzeugten Landschaft (Welten-Sicherung); fehlt nach jeder Änderung. */
  diff?: Uint8Array;
  /** Zähler, an dem man erkennt, ob sich die Spalte seit dem Lesen geändert hat. */
  rev?: number;
}

interface BcDB extends DBSchema {
  worlds: { key: string; value: WorldMeta };
  chunks: { key: [string, number, number]; value: ChunkRecord };
  players: { key: string; value: PlayerSave };
  entities: { key: string; value: EntitiesRecord };
}

const DB_NAME = 'bc-worlds';
const DB_VERSION = 2;

function chunkRange(worldId: string): IDBKeyRange {
  return IDBKeyRange.bound([worldId, -Infinity, -Infinity], [worldId, Infinity, Infinity]);
}

export class WorldStore {
  /** Generator der Welt, deren Spalten zuletzt aus Unterschieden aufgebaut wurden. */
  private gen: { id: string; gen: WorldGenerator } | null = null;
  private rev = Date.now();

  private constructor(private readonly db: IDBPDatabase<BcDB>) {}

  static async open(): Promise<WorldStore> {
    const db = await openDB<BcDB>(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion) {
        if (oldVersion < 1) {
          db.createObjectStore('worlds', { keyPath: 'id' });
          db.createObjectStore('chunks', { keyPath: ['worldId', 'cx', 'cz'] });
          db.createObjectStore('players', { keyPath: 'worldId' });
        }
        if (oldVersion < 2) db.createObjectStore('entities', { keyPath: 'worldId' });
      },
      blocked() {
        console.warn('IndexedDB-Upgrade blockiert (andere Tabs offen?)');
      },
    });
    // Persistenten Speicher anfragen (schützt vor automatischem Löschen)
    try {
      void navigator.storage?.persist?.();
    } catch {
      // nicht unterstützt
    }
    return new WorldStore(db);
  }

  async listWorlds(): Promise<WorldMeta[]> {
    const all = await this.db.getAll('worlds');
    return all.sort((a, b) => b.lastPlayed - a.lastPlayed);
  }

  getWorld(id: string): Promise<WorldMeta | undefined> {
    return this.db.get('worlds', id);
  }

  async putWorld(meta: WorldMeta): Promise<void> {
    await this.db.put('worlds', meta);
  }

  async createWorld(name: string, seed: number, seedText: string, mode: GameMode, rules?: Partial<WorldRules>): Promise<WorldMeta> {
    const meta: WorldMeta = {
      id: `w_${Date.now().toString(36)}_${Math.floor(Math.random() * 1e9).toString(36)}`,
      name: name.trim() || 'Neue Welt',
      seed,
      seedText,
      mode,
      createdAt: Date.now(),
      lastPlayed: Date.now(),
      time: 1000,
      version: SAVE_FORMAT_VERSION,
      genVersion: GENERATOR_VERSION,
      rules: cleanRules(rules),
    };
    await this.putWorld(meta);
    return meta;
  }

  async deleteWorld(id: string): Promise<void> {
    const tx = this.db.transaction(['worlds', 'chunks', 'players', 'entities'], 'readwrite');
    await Promise.all([
      tx.objectStore('worlds').delete(id),
      tx.objectStore('chunks').delete(chunkRange(id)),
      tx.objectStore('players').delete(id),
      tx.objectStore('entities').delete(id),
      tx.done,
    ]);
  }

  /** Schlüssel aller gespeicherten Spalten einer Welt (als columnKey). */
  async listChunkKeys(worldId: string): Promise<Set<number>> {
    const keys = await this.db.getAllKeys('chunks', chunkRange(worldId));
    return new Set(keys.map(([, cx, cz]) => columnKey(cx, cz)));
  }

  async loadChunk(worldId: string, cx: number, cz: number): Promise<Uint8Array | undefined> {
    const rec = await this.db.get('chunks', [worldId, cx, cz]);
    if (!rec) return undefined;
    return rec.data ?? (await this.materialize(rec));
  }

  /** Baut eine Spalte, von der nur der Unterschied vorliegt, vollständig auf. */
  private async materialize(rec: ChunkRecord): Promise<Uint8Array | undefined> {
    if (!rec.diff) return undefined;
    if (this.gen?.id !== rec.worldId) {
      const meta = await this.getWorld(rec.worldId);
      if (!meta) return undefined;
      this.gen = { id: rec.worldId, gen: createGenerator(meta.seed, meta.genVersion ?? 2) };
    }
    const blocks = this.gen.gen.generateColumn(rec.cx, rec.cz);
    const entities = applyDiff(blocks, rec.diff);
    const col = ChunkColumn.fromFlat(rec.cx, rec.cz, blocks, null);
    applyBlockEntities(col, entities);
    return encodeColumn(col);
  }

  listChunks(worldId: string): Promise<{ cx: number; cz: number; data?: Uint8Array; diff?: Uint8Array; rev?: number }[]> {
    return this.db.getAll('chunks', chunkRange(worldId));
  }

  /** Merkt sich berechnete Unterschiede – ausser die Spalte wurde inzwischen neu gespeichert. */
  async putDiffs(worldId: string, list: { cx: number; cz: number; diff: Uint8Array; rev: number }[]): Promise<void> {
    if (!list.length) return;
    const tx = this.db.transaction('chunks', 'readwrite');
    for (const d of list) {
      const rec = await tx.store.get([worldId, d.cx, d.cz]);
      if (rec && (rec.rev ?? 0) === d.rev) await tx.store.put({ ...rec, diff: d.diff });
    }
    await tx.done;
  }

  /** Ersetzt eine Welt vollständig durch die Fassung aus der Sicherung (gleiche ID). */
  async replaceWorld(meta: WorldMeta, columns: PackedColumn[], player: PlayerSave | undefined, items: SavedItem[], mobs: MobSave[]): Promise<void> {
    if (this.gen?.id === meta.id) this.gen = null;
    const tx = this.db.transaction(['worlds', 'chunks', 'players', 'entities'], 'readwrite');
    await tx.objectStore('chunks').delete(chunkRange(meta.id));
    for (const c of columns) void tx.objectStore('chunks').put({ worldId: meta.id, cx: c.cx, cz: c.cz, diff: c.diff, rev: ++this.rev });
    void tx.objectStore('worlds').put({ ...meta, rules: cleanRules(meta.rules) });
    if (player) void tx.objectStore('players').put({ ...player, worldId: meta.id });
    void tx.objectStore('entities').put({ worldId: meta.id, items, mobs });
    await tx.done;
  }

  async saveChunks(worldId: string, chunks: { cx: number; cz: number; data: Uint8Array }[]): Promise<void> {
    if (chunks.length === 0) return;
    const tx = this.db.transaction('chunks', 'readwrite');
    for (const c of chunks) void tx.store.put({ worldId, cx: c.cx, cz: c.cz, data: c.data, rev: ++this.rev });
    await tx.done;
  }

  loadPlayer(worldId: string): Promise<PlayerSave | undefined> {
    return this.db.get('players', worldId);
  }

  async savePlayer(p: PlayerSave): Promise<void> {
    await this.db.put('players', p);
  }

  async loadItems(worldId: string): Promise<SavedItem[]> {
    return (await this.db.get('entities', worldId))?.items ?? [];
  }

  async loadMobs(worldId: string): Promise<MobSave[]> {
    return (await this.db.get('entities', worldId))?.mobs ?? [];
  }

  async saveEntities(worldId: string, items: SavedItem[], mobs: MobSave[]): Promise<void> {
    await this.db.put('entities', { worldId, items, mobs });
  }

  /** Gespeicherte Datenmenge einer Welt in Bytes. */
  async worldSize(worldId: string): Promise<number> {
    let size = 0;
    let cursor = await this.db.transaction('chunks').store.openCursor(chunkRange(worldId));
    while (cursor) {
      size += (cursor.value.data ?? cursor.value.diff)?.byteLength ?? 0;
      cursor = await cursor.continue();
    }
    return size;
  }

  // -------------------------------------------------------------------------
  // Export / Import als Datei (.bcworld)
  // Aufbau: "BCW1" | u32 JSON-Länge | JSON (Meta + Spieler) | Chunks: i32 cx, i32 cz, u32 Länge, Daten
  // -------------------------------------------------------------------------

  async exportWorld(worldId: string): Promise<Blob> {
    const meta = await this.getWorld(worldId);
    if (!meta) throw new Error('Welt nicht gefunden');
    const player = await this.loadPlayer(worldId);
    const items = await this.loadItems(worldId);
    const mobs = await this.loadMobs(worldId);
    const chunks = await this.db.getAll('chunks', chunkRange(worldId));
    const json = new TextEncoder().encode(JSON.stringify({ meta, player, items, mobs }));
    const parts: BlobPart[] = [];
    const header = new Uint8Array(8);
    header.set([0x42, 0x43, 0x57, 0x31]); // BCW1
    new DataView(header.buffer).setUint32(4, json.byteLength, true);
    parts.push(header, json);
    for (const c of chunks) {
      const data = c.data ?? (await this.materialize(c));
      if (!data) continue;
      const h = new Uint8Array(12);
      const v = new DataView(h.buffer);
      v.setInt32(0, c.cx, true);
      v.setInt32(4, c.cz, true);
      v.setUint32(8, data.byteLength, true);
      parts.push(h, data as Uint8Array<ArrayBuffer>);
    }
    return new Blob(parts, { type: 'application/octet-stream' });
  }

  async importWorld(file: Blob): Promise<WorldMeta> {
    const buf = new Uint8Array(await file.arrayBuffer());
    const view = new DataView(buf.buffer);
    if (buf.length < 8 || buf[0] !== 0x42 || buf[1] !== 0x43 || buf[2] !== 0x57 || buf[3] !== 0x31) {
      throw new Error('Keine gültige Welt-Datei');
    }
    const jsonLen = view.getUint32(4, true);
    const parsed = JSON.parse(new TextDecoder().decode(buf.subarray(8, 8 + jsonLen))) as {
      meta: WorldMeta;
      player?: PlayerSave;
      items?: SavedItem[];
      mobs?: MobSave[];
    };
    if (!knownGenerator(parsed.meta?.genVersion ?? 2)) throw new Error('Diese Welt stammt aus einer neueren Spielversion');
    const fresh = await this.createWorld(`${parsed.meta.name} (Import)`, parsed.meta.seed, parsed.meta.seedText, parsed.meta.mode);
    fresh.time = parsed.meta.time;
    fresh.genVersion = parsed.meta.genVersion;
    fresh.rules = cleanRules(parsed.meta.rules);
    fresh.weather = parsed.meta.weather;
    await this.putWorld(fresh);
    if (parsed.items?.length || parsed.mobs?.length) await this.saveEntities(fresh.id, parsed.items ?? [], parsed.mobs ?? []);
    const chunks: { cx: number; cz: number; data: Uint8Array }[] = [];
    let o = 8 + jsonLen;
    while (o + 12 <= buf.length) {
      const cx = view.getInt32(o, true);
      const cz = view.getInt32(o + 4, true);
      const len = view.getUint32(o + 8, true);
      o += 12;
      chunks.push({ cx, cz, data: buf.slice(o, o + len) });
      o += len;
    }
    await this.saveChunks(fresh.id, chunks);
    if (parsed.player) await this.savePlayer({ ...parsed.player, worldId: fresh.id });
    return fresh;
  }

  close(): void {
    this.db.close();
  }
}
