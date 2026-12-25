/** Block-Entities: Blöcke mit eigenem Inhalt (Truhe, Schmelze, Werfer, Trichter, Kräuterkessel, Schrifttafel). */
import { CHEST, defs, FURNACE, FURNACE_LIT, FURNACES, LOOT_CHEST } from '../registry/blocks';
import { FLAG } from '../registry/blocksNacht';
import { Container, type Slot } from './inventory';

export interface ChestEntity {
  type: 'chest' | 'werfer' | 'trichter';
  container: Container;
}

export interface FurnaceEntity {
  type: 'furnace';
  /** 0 = Eingabe, 1 = Brennstoff, 2 = Ausgabe */
  container: Container;
  /** Verbleibende Brenndauer (Ticks). */
  burn: number;
  /** Brenndauer des aktuellen Brennstoffs. */
  burnMax: number;
  /** Fortschritt des aktuellen Schmelzvorgangs (Ticks). */
  cook: number;
  /** Angesammelte Erfahrung aus dem Schmelzen. */
  xp: number;
}

export interface KettleEntity {
  type: 'kessel';
  /** 0 = Pflanze, 1 = Zutat, 2 = Brennstoff, 3–5 = Flaschen */
  container: Container;
  burn: number;
  burnMax: number;
  /** Fortschritt des Brauens (Ticks). */
  cook: number;
}

export interface SignEntity {
  type: 'tafel';
  /** Immer leer (vereinfacht den Umgang mit Behältern). */
  container: Container;
  lines: string[];
}

export interface KitchenEntity {
  type: 'kochstelle';
  /** Bis zu sechs Zutaten, je ein Stück. */
  container: Container;
  /** Verbleibende Brenndauer (nur beim Köcheln verbraucht). */
  burn: number;
  /** Garzeit seit der letzten Zutat. */
  cook: number;
  ready: boolean;
  /** Schon geschöpfte Portionen. */
  served: number;
  /** Muss den Clients gemeldet werden. */
  changed: boolean;
}

export interface PulleyEntity {
  type: 'seilrolle';
  container: Container;
  /** Mit diesen Rollen (Blockposition) ist sie verbunden. */
  links: [number, number, number][];
}

/** Schaurahmen und Vitrine (ein Stück), Rüstungsständer (vier Rüstungsteile und eines in der Hand), Fahne (sie selbst samt Muster), Spieldose (Notenrolle). */
export interface ExhibitEntity {
  type: 'rahmen' | 'vitrine' | 'staender' | 'fahne' | 'spieldose';
  container: Container;
  /** Rahmen: Drehung in Achteln bzw. Massstab der Karte. Ständer: Haltung. */
  turn: number;
}

/** Wabenkorb. */
export interface HiveEntity {
  type: 'wabenkorb';
  container: Container;
  /** Bewohnerinnen, die gerade drinnen sind. */
  inside: number;
  /** Ticks, bis die nächste ausfliegt. */
  rest: number;
  /** Wirkung je Einlage (−1 = ohne), älteste zuerst. */
  nectar: number[];
}

export type BlockEntity = HiveEntity | ExhibitEntity | ChestEntity | FurnaceEntity | KettleEntity | SignEntity | KitchenEntity | PulleyEntity;

/** Bereinigt gespeicherte Verbindungen einer Seilrolle. */
export function cleanLinks(v: unknown): [number, number, number][] {
  const list = Array.isArray(v) ? v : [];
  return list.filter((l): l is [number, number, number] => Array.isArray(l) && l.length === 3 && l.every((n) => Number.isInteger(n) && Math.abs(n) < 3e7)).slice(0, 4);
}

export const SIGN_LINES = 4;
export const SIGN_CHARS = 18;

/** Bereinigt den Text einer Tafel: höchstens vier kurze Zeilen ohne Steuerzeichen. */
export function cleanSign(lines: unknown): string[] {
  const list = Array.isArray(lines) ? lines : [];
  return Array.from({ length: SIGN_LINES }, (_, i) =>
    (typeof list[i] === 'string' ? (list[i] as string) : '')
      .replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '')
      .replace(/\s+/g, ' ')
      .slice(0, SIGN_CHARS),
  );
}

export interface BlockEntityData {
  /** Index innerhalb der Spalte (y << 8 | z << 4 | x). */
  i: number;
  type: BlockEntity['type'];
  items: Slot[];
  burn?: number;
  burnMax?: number;
  cook?: number;
  xp?: number;
  lines?: string[];
  ready?: boolean;
  served?: number;
  links?: [number, number, number][];
  turn?: number;
  inside?: number;
  nectar?: number[];
}

export function blockEntityTypeFor(blockId: number): BlockEntity['type'] | null {
  if (blockId === CHEST || blockId === LOOT_CHEST) return 'chest';
  if (blockId === FURNACE || blockId === FURNACE_LIT) return 'furnace';
  const kind = defs[blockId]?.kind;
  if (kind === 'rahmen' || kind === 'vitrine' || kind === 'fahne' || kind === 'spieldose') return kind;
  if (kind === 'wabenkorb') return kind;
  if (kind === 'staender') return defs[blockId].state < 4 ? kind : null;
  return kind === 'chest' || kind === 'furnace' || kind === 'werfer' || kind === 'trichter' || kind === 'kessel' || kind === 'tafel' || kind === 'kochstelle' || kind === 'seilrolle' ? kind : null;
}

/** Block-ID derselben Schmelze im brennenden bzw. kalten Zustand. */
export function furnaceLit(id: number, lit: boolean): number {
  if (id === FURNACE || id === FURNACE_LIT) return lit ? FURNACE_LIT : FURNACE;
  const i = FURNACES.indexOf(id);
  return i < 0 ? id : FURNACES[(i & 3) + (lit ? 4 : 0)];
}

/** Plätze im Topf der Kochstelle. */
export const POT_SLOTS = 6;

const SIZE = { chest: 27, werfer: 9, trichter: 5 } as const;

export function createBlockEntity(type: BlockEntity['type']): BlockEntity {
  if (type === 'kessel') return { type, container: new Container(6), burn: 0, burnMax: 0, cook: 0 };
  if (type === 'kochstelle') return { type, container: new Container(POT_SLOTS), burn: 0, cook: 0, ready: false, served: 0, changed: false };
  if (type === 'seilrolle') return { type, container: new Container(0), links: [] };
  if (type === 'tafel') return { type, container: new Container(0), lines: cleanSign([]) };
  if (type === 'wabenkorb') return { type, container: new Container(0), inside: 0, rest: 0, nectar: [] };
  if (type === 'fahne') {
    const container = new Container(1);
    container.slots[0] = { id: FLAG[0], count: 1 };
    return { type, container, turn: 0 };
  }
  if (type === 'rahmen' || type === 'vitrine' || type === 'spieldose' || type === 'staender') return { type, container: new Container(type === 'staender' ? 5 : 1), turn: 0 };
  return type === 'furnace' ? { type, container: new Container(3), burn: 0, burnMax: 0, cook: 0, xp: 0 } : { type, container: new Container(SIZE[type]) };
}

export function serializeBlockEntity(i: number, be: BlockEntity): BlockEntityData {
  const d: BlockEntityData = { i, type: be.type, items: be.container.toJSON() };
  if (be.type === 'tafel') d.lines = be.lines;
  if (be.type === 'seilrolle') d.links = be.links;
  if (be.type === 'wabenkorb') Object.assign(d, { inside: be.inside || undefined, nectar: be.nectar.length ? be.nectar : undefined });
  if (be.type === 'rahmen' || be.type === 'vitrine' || be.type === 'staender') d.turn = be.turn || undefined;
  if (be.type === 'kochstelle') Object.assign(d, { burn: be.burn, cook: be.cook, ready: be.ready || undefined, served: be.served || undefined });
  if (be.type === 'furnace' || be.type === 'kessel') {
    d.burn = be.burn;
    d.burnMax = be.burnMax;
    d.cook = be.cook;
    if (be.type === 'furnace' && be.xp) d.xp = be.xp;
  }
  return d;
}

export function deserializeBlockEntity(d: BlockEntityData): BlockEntity {
  const be = createBlockEntity(d.type);
  be.container.load(d.items);
  if (be.type === 'tafel') be.lines = cleanSign(d.lines);
  if (be.type === 'seilrolle') be.links = cleanLinks(d.links);
  if (be.type === 'wabenkorb') {
    be.inside = Math.max(0, Math.min(3, Math.floor(Number(d.inside) || 0)));
    be.nectar = (Array.isArray(d.nectar) ? d.nectar : []).filter((n) => Number.isInteger(n) && n >= -1 && n <= 6).slice(-4);
  }
  if (be.type === 'rahmen' || be.type === 'vitrine' || be.type === 'staender') be.turn = Number.isInteger(d.turn) ? d.turn! & 7 : 0;
  if (be.type === 'kochstelle') {
    be.burn = Math.max(0, Number(d.burn) || 0);
    be.cook = Math.max(0, Number(d.cook) || 0);
    be.served = Math.max(0, Number(d.served) || 0);
    be.ready = !!d.ready;
  }
  if (be.type === 'furnace' || be.type === 'kessel') {
    be.burn = d.burn ?? 0;
    be.burnMax = d.burnMax ?? 0;
    be.cook = d.cook ?? 0;
    if (be.type === 'furnace') be.xp = d.xp ?? 0;
  }
  return be;
}
