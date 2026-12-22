/** Block-Entities: Blöcke mit eigenem Inhalt (Truhe, Schmelze, Werfer, Trichter). */
import { CHEST, defs, FURNACE, FURNACE_LIT, FURNACES, LOOT_CHEST } from '../registry/blocks';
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

export type BlockEntity = ChestEntity | FurnaceEntity;

export interface BlockEntityData {
  /** Index innerhalb der Spalte (y << 8 | z << 4 | x). */
  i: number;
  type: BlockEntity['type'];
  items: Slot[];
  burn?: number;
  burnMax?: number;
  cook?: number;
  xp?: number;
}

export function blockEntityTypeFor(blockId: number): BlockEntity['type'] | null {
  if (blockId === CHEST || blockId === LOOT_CHEST) return 'chest';
  if (blockId === FURNACE || blockId === FURNACE_LIT) return 'furnace';
  const kind = defs[blockId]?.kind;
  return kind === 'chest' || kind === 'furnace' || kind === 'werfer' || kind === 'trichter' ? kind : null;
}

/** Block-ID derselben Schmelze im brennenden bzw. kalten Zustand. */
export function furnaceLit(id: number, lit: boolean): number {
  if (id === FURNACE || id === FURNACE_LIT) return lit ? FURNACE_LIT : FURNACE;
  const i = FURNACES.indexOf(id);
  return i < 0 ? id : FURNACES[(i & 3) + (lit ? 4 : 0)];
}

const SIZE = { chest: 27, werfer: 9, trichter: 5 } as const;

export function createBlockEntity(type: BlockEntity['type']): BlockEntity {
  return type === 'furnace' ? { type, container: new Container(3), burn: 0, burnMax: 0, cook: 0, xp: 0 } : { type, container: new Container(SIZE[type]) };
}

export function serializeBlockEntity(i: number, be: BlockEntity): BlockEntityData {
  const d: BlockEntityData = { i, type: be.type, items: be.container.toJSON() };
  if (be.type === 'furnace') {
    d.burn = be.burn;
    d.burnMax = be.burnMax;
    d.cook = be.cook;
    if (be.xp) d.xp = be.xp;
  }
  return d;
}

export function deserializeBlockEntity(d: BlockEntityData): BlockEntity {
  const be = createBlockEntity(d.type);
  be.container.load(d.items);
  if (be.type === 'furnace') {
    be.burn = d.burn ?? 0;
    be.burnMax = d.burnMax ?? 0;
    be.cook = d.cook ?? 0;
    be.xp = d.xp ?? 0;
  }
  return be;
}
