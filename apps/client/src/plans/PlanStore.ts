/** Gespeicherte Baupläne (eigene Datenbank, gelten in allen Welten). */
import { openDB, type IDBPDatabase } from 'idb';
import { blueprintSize, cleanPlanName, decodeBlueprint, encodeBlueprint, type Blueprint } from '@blockcraft/shared';
import { loadCreation } from '../net/toki';

const DB = 'bc-plaene';
export const MAX_PLANS = 200;

export interface StoredPlan {
  id: string;
  name: string;
  /** Text aus `encodeBlueprint`. */
  text: string;
  w: number;
  h: number;
  d: number;
  blocks: number;
  at: number;
  /** Toki-ID der Vorlage, wenn der Plan von jemand anderem stammt. */
  from?: string;
  /** Toki-ID, unter der dieser Plan veröffentlicht ist. */
  shared?: string;
}

let dbPromise: Promise<IDBPDatabase> | null = null;
function db(): Promise<IDBPDatabase> {
  dbPromise ??= openDB(DB, 1, {
    upgrade(d) {
      d.createObjectStore('plaene', { keyPath: 'id' });
    },
  });
  return dbPromise;
}

/** Ohne Browser-Speicher (privates Fenster) gelten Pläne nur für diese Sitzung. */
const memory = new Map<string, StoredPlan>();

export async function listPlans(): Promise<StoredPlan[]> {
  let list: StoredPlan[] = [...memory.values()];
  try {
    list = [...list, ...((await (await db()).getAll('plaene')) as StoredPlan[])];
  } catch {
    // nur Sitzungsspeicher
  }
  return list.filter((p) => p && typeof p.text === 'string').sort((a, b) => b.at - a.at);
}

export async function putPlan(p: StoredPlan): Promise<void> {
  try {
    await (await db()).put('plaene', p);
    memory.delete(p.id);
  } catch {
    memory.set(p.id, p);
  }
}

export async function deletePlan(id: string): Promise<void> {
  memory.delete(id);
  try {
    await (await db()).delete('plaene', id);
  } catch {
    // nur Sitzungsspeicher
  }
}

/** Neuer Eintrag aus einem Plan; `null`, wenn er sich nicht als Text fassen lässt. */
export function storedFrom(b: Blueprint, name = b.name, from?: string): StoredPlan | null {
  const plan = { ...b, name: cleanPlanName(name) };
  const text = encodeBlueprint(plan);
  if (!text) return null;
  return { id: `p_${Date.now().toString(36)}_${Math.floor(Math.random() * 1e9).toString(36)}`, name: plan.name, text, w: b.w, h: b.h, d: b.d, blocks: blueprintSize(b), at: Date.now(), ...(from ? { from } : {}) };
}

export function readPlan(p: StoredPlan): Blueprint | null {
  const b = decodeBlueprint(p.text);
  return typeof b === 'string' ? null : { ...b, name: p.name };
}

/** Der geteilte Plan selbst ist unbrauchbar (Text für die Anzeige). */
export class PlanError extends Error {}

/** Holt einen geteilten Plan, prüft ihn und legt ihn zu den eigenen. */
export async function fetchCreation(id: string): Promise<StoredPlan> {
  const c = await loadCreation(id);
  const b = decodeBlueprint(c?.data);
  if (typeof b === 'string') throw new PlanError(`${b}.`);
  const stored = storedFrom(b, String(c.name ?? b.name), c.mine ? undefined : id);
  if (!stored) throw new PlanError('Der Bauplan ist zu gross.');
  await putPlan(stored);
  return stored;
}
