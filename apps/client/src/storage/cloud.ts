/**
 * Welten-Sicherung für Toki: Toki sichert `localStorage` im Konto des Spielers und bringt es auf andere
 * Geräte (auf iPhones überlebt nur das). Die Welten selbst liegen in IndexedDB – darum liegt hier von
 * jeder Welt eine sehr kleine Kopie: nur die Unterschiede zur erzeugten Landschaft, gepackt als Text.
 *
 * Ausserhalb von Toki passiert nichts.
 */
import { createGenerator, knownGenerator, decodeColumnFull, encodeDiff, packWorld, unpackWorld, type MobSave, type PackedColumn } from '@blockcraft/shared';
import { signal } from '@preact/signals';
import { testMode } from '../config/env';
import type { PlayerSave, SavedItem, WorldMeta, WorldStore } from './WorldStore';

const INDEX = 'bc.kopie.v1';
const PREFIX = 'bc.kopie.w.';
/** Toki nimmt höchstens 1 Mio. Zeichen für alles zusammen; ein Teil bleibt für Einstellungen frei. */
const BUDGET = 760_000;
const PAUSE_MS = 120_000;

interface Entry {
  id: string;
  /** `lastPlayed` der kopierten Fassung: Die neueste gewinnt. */
  t: number;
  /** Zeichen; 0 = zu gross für die Sicherung. */
  n: number;
}

interface Head {
  meta: WorldMeta;
  player?: PlayerSave;
  items: SavedItem[];
  mobs: MobSave[];
}

/** Stand je Welt für die Weltauswahl. */
export const copyState = signal<Record<string, 'ok' | 'gross'>>({});

export function cloudActive(): boolean {
  const w = window as { toki?: unknown };
  return !!w.toki && (window.parent !== window || testMode);
}

function readIndex(): Entry[] {
  try {
    const list = JSON.parse(localStorage.getItem(INDEX) ?? '[]') as Entry[];
    return Array.isArray(list) ? list.filter((e) => e && typeof e.id === 'string' && Number.isFinite(e.t)) : [];
  } catch {
    return [];
  }
}

function writeIndex(list: Entry[]): void {
  localStorage.setItem(INDEX, JSON.stringify(list));
  copyState.value = Object.fromEntries(list.map((e) => [e.id, e.n > 0 ? 'ok' : 'gross']));
}

const breathe = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

let running: Promise<void> | null = null;
let last = 0;

/** Kopie bald auffrischen (höchstens alle zwei Minuten, ohne das Spiel zu stören). */
export function copySoon(store: WorldStore, id: string): void {
  if (!cloudActive() || running || performance.now() - last < PAUSE_MS) return;
  void copyWorld(store, id, true);
}

/** Schreibt die Kopie einer Welt. `gentle` verteilt die Arbeit auf viele kleine Schritte. */
export function copyWorld(store: WorldStore, id: string, gentle = false): Promise<void> {
  if (!cloudActive()) return Promise.resolve();
  if (running) return running.then(() => (gentle ? undefined : copyWorld(store, id)));
  running = copy(store, id, gentle)
    .catch((err: unknown) => console.warn('Welten-Sicherung', err))
    .finally(() => {
      running = null;
      last = performance.now();
    });
  return running;
}

async function copy(store: WorldStore, id: string, gentle: boolean): Promise<void> {
  const meta = await store.getWorld(id);
  if (!meta || !knownGenerator(meta.genVersion ?? 2)) return;
  const gen = createGenerator(meta.seed, meta.genVersion ?? 2);
  const columns: PackedColumn[] = [];
  const fresh: { cx: number; cz: number; diff: Uint8Array; rev: number }[] = [];
  for (const r of await store.listChunks(id)) {
    let diff = r.diff;
    if (!diff && r.data) {
      const now = decodeColumnFull(r.data);
      diff = encodeDiff(gen.generateColumn(r.cx, r.cz), now.blocks, now.blockEntities);
      fresh.push({ cx: r.cx, cz: r.cz, diff, rev: r.rev ?? 0 });
      if (gentle) await breathe();
    }
    if (diff && diff.length > 1) columns.push({ cx: r.cx, cz: r.cz, diff });
  }
  await store.putDiffs(id, fresh);
  const head: Head = { meta, player: await store.loadPlayer(id), items: await store.loadItems(id), mobs: await store.loadMobs(id) };
  write({ id, t: meta.lastPlayed, n: 0 }, packWorld(head, columns));
}

function write(entry: Entry, text: string): void {
  const rest = readIndex().filter((e) => e.id !== entry.id);
  if (text.length > BUDGET) {
    localStorage.removeItem(PREFIX + entry.id);
    writeIndex([entry, ...rest]);
    return;
  }
  entry.n = text.length;
  // Platz schaffen: die am längsten nicht gespielten Welten fallen zuerst heraus
  rest.sort((a, b) => b.t - a.t);
  let sum = text.length;
  const keep: Entry[] = [];
  for (const e of rest) {
    if (sum + e.n <= BUDGET) {
      sum += e.n;
      keep.push(e);
    } else localStorage.removeItem(PREFIX + e.id);
  }
  for (;;) {
    try {
      localStorage.setItem(PREFIX + entry.id, text);
      writeIndex([entry, ...keep]);
      return;
    } catch (err) {
      // Browser-Grenze erreicht: noch eine alte Kopie opfern
      const drop = keep.pop();
      if (!drop) throw err;
      localStorage.removeItem(PREFIX + drop.id);
    }
  }
}

/** Beim Start: Welten übernehmen, die hier fehlen oder anderswo weitergespielt wurden. Gibt deren Namen zurück. */
export async function restoreCopies(store: WorldStore): Promise<string[]> {
  if (!cloudActive()) return [];
  const list = readIndex();
  const names: string[] = [];
  for (const e of list) {
    const text = localStorage.getItem(PREFIX + e.id);
    if (!text) continue;
    try {
      const mine = await store.getWorld(e.id);
      if (mine && mine.lastPlayed >= e.t) continue;
      const { head, columns } = unpackWorld<Head>(text);
      if (head.meta?.id !== e.id || !Number.isInteger(head.meta.seed)) continue;
      await store.replaceWorld(head.meta, columns, head.player, head.items ?? [], head.mobs ?? []);
      names.push(head.meta.name);
    } catch (err) {
      console.warn('Welt-Sicherung nicht lesbar', e.id, err);
    }
  }
  copyState.value = Object.fromEntries(list.map((e) => [e.id, e.n > 0 ? 'ok' : 'gross']));
  return names;
}

export function forgetCopy(id: string): void {
  if (!cloudActive()) return;
  try {
    localStorage.removeItem(PREFIX + id);
    writeIndex(readIndex().filter((e) => e.id !== id));
  } catch {
    // Speicher nicht verfügbar
  }
}
