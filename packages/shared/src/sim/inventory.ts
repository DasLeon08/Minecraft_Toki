/**
 * Inventare, Container und Fenster-Klicklogik (autoritativ in der Simulation).
 */
import { getItem, maxDurability, maxStack, RUNE_CRYSTAL, type ArmorSlot } from '../registry/items';
import { FLAG } from '../registry/blocksNacht';
import { isDesign } from './design';
import { isTune } from './tunes';
import { BREW_PLANTS, isAgent, isBottle } from './effects';
import { canRune, cleanRunes, type RuneList } from './runes';

export interface ItemStack {
  id: number;
  count: number;
  /** Abnutzung (nur Werkzeuge/Rüstung). */
  damage?: number;
  /** Runen (siehe `runes.ts`). */
  runes?: RuneList;
  /** Selbst Gekochtes: Hunger, Wirkung und Dauer in einer Zahl (siehe `cooking.ts`). */
  meal?: number;
  /** Gewebtes Muster auf Fahne oder Schild (siehe `design.ts`). */
  design?: string;
  /** Gestanzte Melodie einer Notenrolle (siehe `tunes.ts`). */
  tune?: string;
}

export type Slot = ItemStack | null;

export function cloneStack(s: Slot): Slot {
  return s ? { ...s } : null;
}

export function sameItem(a: Slot, b: Slot): boolean {
  return !!a && !!b && a.id === b.id && (a.damage ?? 0) === (b.damage ?? 0) && (a.meal ?? 0) === (b.meal ?? 0) && a.design === b.design && a.tune === b.tune && sameRunes(a.runes, b.runes);
}

export function sameRunes(a: RuneList | undefined, b: RuneList | undefined): boolean {
  const n = a?.length ?? 0;
  if (n !== (b?.length ?? 0)) return false;
  for (let i = 0; i < n; i++) if (a![i][0] !== b![i][0] || a![i][1] !== b![i][1]) return false;
  return true;
}

/** Prüft einen gespeicherten oder empfangenen Stapel. */
export function cleanStack(s: ItemStack | null | undefined): Slot {
  if (!s || !getItem(s.id) || !(s.count > 0)) return null;
  const out: ItemStack = { id: s.id, count: Math.min(Math.floor(s.count), maxStack(s.id)) };
  const max = maxDurability(s.id);
  if (s.damage && max) out.damage = Math.max(0, Math.min(max - 1, Math.floor(s.damage)));
  const runes = cleanRunes(s.runes);
  if (runes) out.runes = runes;
  if (getItem(s.id)?.dish && Number.isInteger(s.meal) && s.meal! >= 0 && s.meal! < 32768) out.meal = s.meal;
  if (weavable(s.id) && isDesign(s.design)) out.design = s.design;
  if (getItem(s.id)?.roll && isTune(s.tune)) out.tune = s.tune;
  return out;
}

/** Kann der Webstuhl diesen Gegenstand mit einem Muster versehen? */
export const weavable = (id: number): boolean => id === FLAG[0] || !!getItem(id)?.shield;

export function stackLimit(s: ItemStack): number {
  return maxStack(s.id);
}

export class Container {
  readonly slots: Slot[];
  constructor(size: number) {
    this.slots = new Array<Slot>(size).fill(null);
  }

  get size(): number {
    return this.slots.length;
  }

  toJSON(): Slot[] {
    return this.slots.map(cloneStack);
  }

  load(data: Slot[] | undefined): void {
    for (let i = 0; i < this.slots.length; i++) {
      this.slots[i] = cleanStack(data?.[i]);
    }
  }

  isEmpty(): boolean {
    return this.slots.every((s) => s === null);
  }

  /** Legt einen Stapel ab und gibt den Rest zurück (oder null). */
  add(stack: ItemStack): ItemStack | null {
    return addToSlots(this.slots, stack);
  }

  /** Legt ein einzelnes Item in einen bestimmten Platz. */
  addTo(index: number, one: ItemStack): boolean {
    const s = this.slots[index];
    if (!s) this.slots[index] = { ...one, count: 1 };
    else if (sameItem(s, one) && s.count < stackLimit(s)) s.count++;
    else return false;
    return true;
  }

  /** Hätte noch mindestens ein Item dieser Art Platz? */
  fits(one: ItemStack): boolean {
    return this.slots.some((s) => !s || (sameItem(s, one) && s.count < stackLimit(s)));
  }
}

/** Spielerinventar: 36 Plätze (0–8 = Hotbar) + 4 Rüstungsplätze. */
export class PlayerInventory {
  readonly main = new Container(36);
  readonly armor = new Container(4);
  /** Nebenhand (Schild, Fackeln …). */
  readonly offhand = new Container(1);

  /** Legt Items ab (erst passende Stapel, dann leere Plätze; Hotbar zuerst). Gibt den Rest zurück. */
  add(stack: ItemStack): ItemStack | null {
    return addToSlots(this.main.slots, stack, HOTBAR_FIRST);
  }

  /** Entfernt bis zu `n` Items und gibt die entfernte Menge zurück. */
  take(id: number, n: number): number {
    let left = n;
    for (let i = 0; i < 36 && left > 0; i++) {
      const s = this.main.slots[i];
      if (!s || s.id !== id) continue;
      const k = Math.min(left, s.count);
      s.count -= k;
      left -= k;
      if (s.count <= 0) this.main.slots[i] = null;
    }
    return n - left;
  }

  count(id: number): number {
    let n = 0;
    for (const s of this.main.slots) if (s && s.id === id) n += s.count;
    return n;
  }

  armorPoints(): number {
    let p = 0;
    for (const s of this.armor.slots) if (s) p += getItem(s.id)?.armor?.points ?? 0;
    return p;
  }
}

const HOTBAR_FIRST: number[] = [...Array(36).keys()];

/** Fügt `stack` in `slots` ein (Reihenfolge `order`), gibt den Rest zurück (oder null). */
export function addToSlots(slots: Slot[], stack: ItemStack, order: number[] = [...slots.keys()]): ItemStack | null {
  let rest = stack.count;
  const limit = stackLimit(stack);
  for (const i of order) {
    const s = slots[i];
    if (s && sameItem(s, stack) && s.count < limit) {
      const n = Math.min(rest, limit - s.count);
      s.count += n;
      rest -= n;
      if (rest === 0) return null;
    }
  }
  for (const i of order) {
    if (slots[i] === null) {
      const n = Math.min(rest, limit);
      slots[i] = { ...stack, count: n };
      rest -= n;
      if (rest === 0) return null;
    }
  }
  return { ...stack, count: rest };
}

// ---------------------------------------------------------------------------
// Fenster
// ---------------------------------------------------------------------------

export type SlotKind = 'normal' | 'output' | 'armor' | 'fuel' | 'input' | 'rune' | 'crystal' | 'offhand' | 'plant' | 'agent' | 'bottle';

export interface SlotRef {
  container: Container;
  index: number;
  kind: SlotKind;
  /** Nur für Rüstungsplätze. */
  armorSlot?: ArmorSlot;
  /** Gruppe für Shift-Klick-Ziele. */
  group: 'player' | 'hotbar' | 'other';
}

export type WindowKind = 'inventory' | 'crafting' | 'furnace' | 'chest' | 'werfer' | 'trichter' | 'kessel' | 'runes' | 'anvil' | 'trade';

/** Ein geöffnetes Fenster: geordnete Liste von Slot-Verweisen. */
export class Window {
  readonly refs: SlotRef[] = [];
  /** Wird nach jeder Änderung aufgerufen (z. B. Crafting-Ergebnis neu berechnen). */
  onChange: (() => void) | null = null;
  /** Darf das Ergebnis gerade entnommen werden (z. B. genug Erfahrung am Amboss)? */
  canTakeOutput: (() => boolean) | null = null;
  /** Wird beim Entnehmen aus einem Ausgabeplatz aufgerufen (Zutaten verbrauchen). */
  onTakeOutput: ((ref: SlotRef) => void) | null = null;

  constructor(
    readonly kind: WindowKind,
    readonly id: number,
  ) {}

  add(container: Container, index: number, kind: SlotKind, group: SlotRef['group'], armorSlot?: ArmorSlot): void {
    this.refs.push({ container, index, kind, group, armorSlot });
  }

  /** Spielerinventar anhängen: zuerst Hauptinventar (9–35), dann Hotbar (0–8). */
  addPlayer(inv: PlayerInventory): void {
    for (let i = 9; i < 36; i++) this.add(inv.main, i, 'normal', 'player');
    for (let i = 0; i < 9; i++) this.add(inv.main, i, 'normal', 'hotbar');
  }

  get(i: number): Slot {
    const r = this.refs[i];
    return r ? r.container.slots[r.index] : null;
  }

  set(i: number, s: Slot): void {
    const r = this.refs[i];
    if (r) r.container.slots[r.index] = s && s.count > 0 ? s : null;
  }

  snapshot(): Slot[] {
    return this.refs.map((r) => cloneStack(r.container.slots[r.index]));
  }
}

export function accepts(ref: SlotRef, stack: ItemStack): boolean {
  switch (ref.kind) {
    case 'output':
      return false;
    case 'armor':
      return getItem(stack.id)?.armor?.slot === ref.armorSlot;
    case 'fuel':
      return (getItem(stack.id)?.fuel ?? 0) > 0;
    case 'rune':
      return canRune(stack.id);
    case 'crystal':
      return stack.id === RUNE_CRYSTAL;
    case 'plant':
      return BREW_PLANTS.has(stack.id);
    case 'agent':
      return isAgent(stack.id);
    case 'bottle':
      return isBottle(stack.id);
    default:
      return true;
  }
}

function slotLimit(ref: SlotRef, stack: ItemStack): number {
  return ref.kind === 'armor' || ref.kind === 'rune' || ref.kind === 'bottle' ? 1 : stackLimit(stack);
}

/** Cursor-Halter (das Item «an der Maus»). */
export interface CursorHolder {
  cursor: Slot;
}

/**
 * Klick auf einen Fensterplatz.
 * button 0 = links, 1 = rechts; shift = Schnellverschieben.
 */
export function clickWindow(win: Window, holder: CursorHolder, index: number, button: 0 | 1, shift: boolean): void {
  const ref = win.refs[index];
  if (!ref) return;
  if (ref.kind === 'output') {
    takeOutput(win, holder, ref, index, shift);
    win.onChange?.();
    return;
  }
  if (shift) {
    quickMove(win, index);
    win.onChange?.();
    return;
  }
  const slot = win.get(index);
  const cur = holder.cursor;
  if (button === 0) {
    if (!cur) {
      holder.cursor = slot;
      win.set(index, null);
    } else if (!slot) {
      if (accepts(ref, cur)) {
        const n = Math.min(cur.count, slotLimit(ref, cur));
        win.set(index, { ...cur, count: n });
        cur.count -= n;
        holder.cursor = cur.count > 0 ? cur : null;
      }
    } else if (sameItem(slot, cur)) {
      const n = Math.min(cur.count, slotLimit(ref, slot) - slot.count);
      slot.count += n;
      cur.count -= n;
      holder.cursor = cur.count > 0 ? cur : null;
    } else if (accepts(ref, cur) && cur.count <= slotLimit(ref, cur)) {
      win.set(index, cur);
      holder.cursor = slot;
    }
  } else {
    if (!cur) {
      if (slot) {
        const take = Math.ceil(slot.count / 2);
        holder.cursor = { ...slot, count: take };
        slot.count -= take;
        win.set(index, slot.count > 0 ? slot : null);
      }
    } else if (!slot) {
      if (accepts(ref, cur)) {
        win.set(index, { ...cur, count: 1 });
        cur.count -= 1;
        holder.cursor = cur.count > 0 ? cur : null;
      }
    } else if (sameItem(slot, cur)) {
      if (slot.count < slotLimit(ref, slot)) {
        slot.count += 1;
        cur.count -= 1;
        holder.cursor = cur.count > 0 ? cur : null;
      }
    } else if (accepts(ref, cur) && cur.count <= slotLimit(ref, cur)) {
      win.set(index, cur);
      holder.cursor = slot;
    }
  }
  win.onChange?.();
}

function takeOutput(win: Window, holder: CursorHolder, ref: SlotRef, index: number, shift: boolean): void {
  const out = win.get(index);
  if (!out || (win.canTakeOutput && !win.canTakeOutput())) return;
  if (shift) {
    // So oft wie möglich herstellen und ins Spielerinventar legen
    for (let guard = 0; guard < 64; guard++) {
      const o = win.get(index);
      if (!o || (win.canTakeOutput && !win.canTakeOutput())) break;
      const targets = playerTargets(win);
      if (!canFit(win, targets, o)) break;
      insertInto(win, targets, { ...o });
      if (win.onTakeOutput) win.onTakeOutput(ref);
      else win.set(index, null);
      win.onChange?.();
      if (!win.onTakeOutput) break;
    }
    return;
  }
  const cur = holder.cursor;
  if (cur && (!sameItem(cur, out) || cur.count + out.count > stackLimit(cur))) return;
  holder.cursor = cur ? { ...cur, count: cur.count + out.count } : { ...out };
  if (win.onTakeOutput) win.onTakeOutput(ref);
  else win.set(index, null);
}

function canFit(win: Window, targets: number[], stack: ItemStack): boolean {
  let rest = stack.count;
  for (const i of targets) {
    const s = win.get(i);
    const ref = win.refs[i];
    if (!accepts(ref, stack)) continue;
    if (!s) rest -= slotLimit(ref, stack);
    else if (sameItem(s, stack)) rest -= slotLimit(ref, s) - s.count;
    if (rest <= 0) return true;
  }
  return false;
}

/** Verteilt `stack` auf die Zielplätze, gibt die Restmenge zurück. */
function insertInto(win: Window, targets: number[], stack: ItemStack): number {
  let rest = stack.count;
  for (const i of targets) {
    const s = win.get(i);
    const ref = win.refs[i];
    if (s && sameItem(s, stack) && accepts(ref, stack)) {
      const n = Math.min(rest, slotLimit(ref, s) - s.count);
      if (n > 0) {
        s.count += n;
        rest -= n;
      }
      if (rest === 0) return 0;
    }
  }
  for (const i of targets) {
    const ref = win.refs[i];
    if (!win.get(i) && accepts(ref, stack)) {
      const n = Math.min(rest, slotLimit(ref, stack));
      win.set(i, { ...stack, count: n });
      rest -= n;
      if (rest === 0) return 0;
    }
  }
  return rest;
}

/** Zielplätze im Spielerinventar: Hotbar zuerst, dann Hauptinventar. */
function playerTargets(win: Window): number[] {
  const all = win.refs.map((_r, i) => i);
  return [...all.filter((i) => win.refs[i].group === 'hotbar'), ...all.filter((i) => win.refs[i].group === 'player')];
}

/** Shift-Klick: Platz in den «anderen» Bereich verschieben. */
function quickMove(win: Window, index: number): void {
  const ref = win.refs[index];
  const stack = win.get(index);
  if (!stack) return;
  const all = win.refs.map((_r, i) => i);
  let targets: number[];
  if (ref.group === 'other' || ref.kind === 'armor') {
    // Aus Container/Rüstung/Raster → Spielerinventar (Hotbar zuerst)
    targets = playerTargets(win);
  } else {
    const def = getItem(stack.id);
    const otherSlots = all.filter((i) => win.refs[i].group === 'other' && win.refs[i].kind !== 'output');
    const armorSlots = all.filter((i) => win.refs[i].kind === 'armor' && def?.armor?.slot === win.refs[i].armorSlot);
    const offhand = def?.shield ? all.filter((i) => win.refs[i].kind === 'offhand' && !win.get(i)) : [];
    if (offhand.length) targets = offhand;
    else if (armorSlots.length > 0 && !win.get(armorSlots[0])) targets = armorSlots;
    else if (win.kind === 'kessel') targets = otherSlots.filter((i) => accepts(win.refs[i], stack));
    else if (win.kind === 'runes') targets = otherSlots.filter((i) => accepts(win.refs[i], stack));
    else if (win.kind === 'anvil') targets = otherSlots;
    else if (win.kind === 'furnace' || win.kind === 'chest' || win.kind === 'werfer' || win.kind === 'trichter') {
      // Brennstoff zuerst in den Brennstoffplatz, sonst in den Eingabeplatz
      const fuel = otherSlots.filter((i) => win.refs[i].kind === 'fuel' && accepts(win.refs[i], stack));
      targets = win.kind === 'furnace' && fuel.length && (def?.fuel ?? 0) > 0 ? fuel : otherSlots.filter((i) => win.refs[i].kind !== 'fuel');
    } else {
      // Inventar/Werktisch: zwischen Hotbar und Hauptinventar wechseln
      const toGroup = ref.group === 'hotbar' ? 'player' : 'hotbar';
      targets = all.filter((i) => win.refs[i].group === toGroup);
    }
  }
  const rest = insertInto(win, targets, stack);
  win.set(index, rest > 0 ? { ...stack, count: rest } : null);
}

/** Zahlentaste über einem Platz: mit Hotbar-Platz `hotbar` (0–8) tauschen. */
export function swapWithHotbar(win: Window, index: number, hotbar: number): void {
  const ref = win.refs[index];
  const hbIndex = win.refs.findIndex((r) => r.group === 'hotbar' && r.index === hotbar);
  if (!ref || hbIndex < 0 || hbIndex === index) return;
  if (ref.kind === 'output') return;
  const a = win.get(index);
  const b = win.get(hbIndex);
  if (b && !accepts(ref, b)) return;
  win.set(index, b);
  win.set(hbIndex, a);
  win.onChange?.();
}
