/** Runenkunde: Runen verbessern Werkzeuge, Waffen, Bogen und Rüstung. */
import { getItem, type ItemDef } from '../registry/items';
import { Rng } from '../util/hash';
import type { ItemStack } from './inventory';

/** [Runen-ID, Stufe], aufsteigend nach ID sortiert. */
export type RuneList = [number, number][];

export enum Rune {
  Flinkheit = 0,
  Zaehigkeit = 1,
  Gluecksgriff = 2,
  SanfteHand = 3,
  Schaerfe = 4,
  Wucht = 5,
  Glut = 6,
  Spannkraft = 7,
  Schutz = 8,
  Federfall = 9,
}

interface RuneDef {
  id: Rune;
  name: string;
  info: string;
  max: number;
  weight: number;
  fits: (d: ItemDef) => boolean;
  excludes?: Rune;
}

const isMiner = (d: ItemDef): boolean => !!d.tool && ['spitzhacke', 'schaufel', 'axt', 'hacke'].includes(d.tool.type);

export const RUNES: readonly RuneDef[] = [
  { id: Rune.Flinkheit, name: 'Flinkheit', info: 'baut schneller ab', max: 5, weight: 10, fits: isMiner },
  { id: Rune.Zaehigkeit, name: 'Zähigkeit', info: 'nutzt sich seltener ab', max: 3, weight: 8, fits: (d) => !!d.tool || !!d.armor },
  { id: Rune.Gluecksgriff, name: 'Glücksgriff', info: 'mehr Ausbeute', max: 3, weight: 3, fits: isMiner, excludes: Rune.SanfteHand },
  { id: Rune.SanfteHand, name: 'Sanfte Hand', info: 'Blöcke bleiben ganz', max: 1, weight: 2, fits: isMiner, excludes: Rune.Gluecksgriff },
  { id: Rune.Schaerfe, name: 'Schärfe', info: 'mehr Schaden', max: 5, weight: 10, fits: (d) => d.tool?.type === 'schwert' || d.tool?.type === 'axt' },
  { id: Rune.Wucht, name: 'Wucht', info: 'stösst weiter zurück', max: 2, weight: 5, fits: (d) => d.tool?.type === 'schwert' || !!d.bow },
  { id: Rune.Glut, name: 'Glut', info: 'setzt Gegner in Brand', max: 2, weight: 3, fits: (d) => d.tool?.type === 'schwert' || !!d.bow },
  { id: Rune.Spannkraft, name: 'Spannkraft', info: 'stärkere Pfeile', max: 5, weight: 10, fits: (d) => !!d.bow },
  { id: Rune.Schutz, name: 'Schutz', info: 'weniger Schaden', max: 4, weight: 10, fits: (d) => !!d.armor },
  { id: Rune.Federfall, name: 'Federfall', info: 'weniger Fallschaden', max: 4, weight: 5, fits: (d) => d.armor?.slot === 3 },
];

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];
export function runeLabel([id, level]: [number, number]): string {
  const r = RUNES[id];
  return r ? (r.max === 1 ? r.name : `${r.name} ${ROMAN[level] ?? level}`) : '?';
}

export function runeLevel(stack: ItemStack | null | undefined, rune: Rune): number {
  for (const [id, level] of stack?.runes ?? []) if (id === rune) return level;
  return 0;
}

/** Bereinigt eine (gespeicherte oder empfangene) Runenliste. */
export function cleanRunes(list: unknown): RuneList | undefined {
  if (!Array.isArray(list)) return undefined;
  const out: RuneList = [];
  for (const e of list) {
    if (!Array.isArray(e)) continue;
    const def = RUNES[e[0]];
    const lvl = Math.floor(Number(e[1]));
    if (def && lvl >= 1 && !out.some((o) => o[0] === def.id)) out.push([def.id, Math.min(def.max, lvl)]);
  }
  out.sort((a, b) => a[0] - b[0]);
  return out.length ? out : undefined;
}

export function canRune(id: number): boolean {
  const d = getItem(id);
  return !!d && (!!d.tool || !!d.armor);
}

export interface RuneOffer {
  /** Benötigte Erfahrungsstufe. */
  level: number;
  /** Preis: Stufen und Runenkristalle (1–3). */
  cost: number;
  runes: RuneList;
}

/** Drei Angebote des Runentischs; `shelves` = Bücherregale in der Nähe (0–15). */
export function runeOffers(stack: ItemStack, seed: number, shelves: number): (RuneOffer | null)[] {
  const def = getItem(stack.id);
  if (!def || !canRune(stack.id) || stack.runes?.length) return [null, null, null];
  const b = Math.min(15, shelves);
  const rng = new Rng((seed ^ (stack.id * 7919)) >>> 0);
  const base = rng.int(1, 8) + (b >> 1) + rng.int(0, b);
  const levels = [Math.max(1, Math.floor(base / 3)), Math.floor((base * 2) / 3) + 1, Math.max(base, b * 2)];
  return levels.map((level, i) => {
    const r2 = new Rng((seed + i * 9973 + stack.id * 31) >>> 0);
    const runes = rollRunes(def, level, r2);
    return runes.length ? { level, cost: i + 1, runes } : null;
  });
}

/** Würfelt passende Runen für eine «Kraft» (1–30). */
export function rollRunes(def: ItemDef, power: number, rng: Rng): RuneList {
  const out: RuneList = [];
  let chance = 1;
  while (rng.next() < chance) {
    const pool = RUNES.filter((r) => r.fits(def) && !out.some(([id]) => id === r.id || r.excludes === id));
    if (!pool.length) break;
    let roll = rng.next() * pool.reduce((a, r) => a + r.weight, 0);
    const pick = pool.find((r) => (roll -= r.weight) <= 0) ?? pool[pool.length - 1];
    const lvl = Math.max(1, Math.min(pick.max, Math.round((power / 30) * pick.max * (0.8 + rng.next() * 0.5))));
    out.push([pick.id, lvl]);
    chance = Math.min(0.6, power / 45) / out.length;
  }
  return out.sort((a, b) => a[0] - b[0]);
}
