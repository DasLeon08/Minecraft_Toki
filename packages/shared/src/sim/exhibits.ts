/**
 * Ausstellen: Schaurahmen, Vitrine und Rüstungsständer. Was darin steckt, sehen alle; der erste Schlag nimmt es
 * heraus, erst der zweite baut Rahmen oder Vitrine ab. Landkarten in Rahmen nebeneinander ergeben ein Bild.
 */
import { STAND, VITRINE } from '../registry/blocksNacht';
import { AIR, defs, DIR_X, DIR_Y, DIR_Z } from '../registry/blocks';
import { getItem, STICK, WORLD_CHART } from '../registry/items';
import type { World } from '../world/World';
import { columnIndex } from '../world/coords';
import type { ExhibitEntity } from './blockEntities';
import type { ItemStack, Slot } from './inventory';
import type { PlayerState } from './PlayerState';
import type { Sim } from './Sim';

/** Haltungen des Rüstungsständers. */
export const STAND_POSES = ['ruhig', 'grüssend', 'kampfbereit', 'wachsam', 'jubelnd'] as const;
/** Blöcke je Rahmen in den drei Massstäben einer Wandkarte. */
export const CHART_SPANS = [64, 128, 256] as const;
/** Platz für den Gegenstand in der Hand des Ständers (davor die vier Rüstungsteile). */
export const STAND_HAND = 4;
const WALL_MAX = 64;

export const isExhibit = (type: string): type is ExhibitEntity['type'] => type === 'rahmen' || type === 'vitrine' || type === 'staender' || type === 'fahne' || type === 'spieldose';

/** Unterer Teil eines Rüstungsständers (dort liegt der Inhalt). */
export function exhibitBase(id: number, y: number): number {
  return defs[id].kind === 'staender' && defs[id].state >= 4 ? y - 1 : y;
}

/** Inhalt an dieser Stelle; beim Ständer darf es auch die obere Hälfte sein. */
export function exhibitAt(world: World, x: number, y: number, z: number): ExhibitEntity | null {
  const id = world.getBlock(x, y, z);
  if (id <= 0 || !isExhibit(defs[id].kind)) return null;
  const be = world.getColumn(x >> 4, z >> 4)?.blockEntities.get(columnIndex(x & 15, exhibitBase(id, y), z & 15));
  return be && isExhibit(be.type) ? (be as ExhibitEntity) : null;
}

/** Springt beim ersten Schlag nur der Inhalt heraus? (Rahmen, Vitrine und Spieldose, solange etwas darin steckt) */
export const knockable = (be: ExhibitEntity | null): be is ExhibitEntity => !!be && (be.type === 'rahmen' || be.type === 'vitrine' || be.type === 'spieldose') && !!be.container.slots[0];

export interface ChartWall {
  /** Lage jedes Rahmens in der Bildebene: [x, y, z, rechts, oben]. */
  cells: [number, number, number, number, number][];
  /** Kleinste Lage und Ausdehnung in Rahmen. */
  u0: number;
  v0: number;
  w: number;
  h: number;
}

/** Richtungen «rechts» und «oben» eines Rahmens, von vorn gesehen (Zustand 0–3 = Wand, 4 = Boden, 5 = Decke). */
export function frameAxes(state: number): { right: [number, number, number]; up: [number, number, number]; out: [number, number, number] } {
  switch (state) {
    case 0:
      return { right: [-1, 0, 0], up: [0, 1, 0], out: [0, 0, -1] };
    case 1:
      return { right: [0, 0, -1], up: [0, 1, 0], out: [1, 0, 0] };
    case 2:
      return { right: [1, 0, 0], up: [0, 1, 0], out: [0, 0, 1] };
    case 3:
      return { right: [0, 0, 1], up: [0, 1, 0], out: [-1, 0, 0] };
    case 4:
      return { right: [1, 0, 0], up: [0, 0, -1], out: [0, 1, 0] };
    default:
      return { right: [1, 0, 0], up: [0, 0, 1], out: [0, -1, 0] };
  }
}

const dot = (a: readonly number[], x: number, y: number, z: number): number => a[0] * x + a[1] * y + a[2] * z;

/** Alle Rahmen mit Landkarte, die an derselben Fläche zusammenhängen. */
export function chartWall(world: World, x: number, y: number, z: number): ChartWall | null {
  const id = world.getBlock(x, y, z);
  const has = (a: number, b: number, c: number): boolean => world.getBlock(a, b, c) === id && exhibitAt(world, a, b, c)?.container.slots[0]?.id === WORLD_CHART;
  if (id <= 0 || defs[id].kind !== 'rahmen' || !has(x, y, z)) return null;
  const { right, up } = frameAxes(defs[id].state);
  const cells: ChartWall['cells'] = [];
  const seen = new Set<string>([`${x},${y},${z}`]);
  const queue: [number, number, number][] = [[x, y, z]];
  while (queue.length && cells.length < WALL_MAX) {
    const [a, b, c] = queue.shift()!;
    cells.push([a, b, c, dot(right, a, b, c), dot(up, a, b, c)]);
    for (const s of [1, -1])
      for (const d of [right, up]) {
        const n: [number, number, number] = [a + d[0] * s, b + d[1] * s, c + d[2] * s];
        const k = n.join(',');
        if (seen.has(k) || !has(...n)) continue;
        seen.add(k);
        queue.push(n);
      }
  }
  const us = cells.map((c) => c[3]);
  const vs = cells.map((c) => c[4]);
  const [u0, v0] = [Math.min(...us), Math.min(...vs)];
  return { cells, u0, v0, w: Math.max(...us) - u0 + 1, h: Math.max(...vs) - v0 + 1 };
}

export class Exhibits {
  constructor(private readonly sim: Sim) {}

  private entity(x: number, y: number, z: number): ExhibitEntity | null {
    const be = this.sim.ensureBlockEntity(x, y, z, this.sim.world.getBlock(x, y, z));
    return be && isExhibit(be.type) ? (be as ExhibitEntity) : null;
  }

  /** Meldet den neuen Inhalt allen und merkt die Spalte zum Speichern vor. */
  changed(x: number, y: number, z: number, be: ExhibitEntity): void {
    const { sim } = this;
    const col = sim.world.getColumn(x >> 4, z >> 4);
    if (col) col.modified = true;
    sim.emit({ t: 'show', x, y, z, items: be.container.toJSON(), turn: be.turn });
    if (be.type === 'vitrine') {
      const want = VITRINE[be.container.isEmpty() ? 0 : 1];
      if (sim.world.getBlock(x, y, z) !== want) sim.setBlock(x, y, z, want);
    }
  }

  private give(p: PlayerState, s: ItemStack): void {
    // Im Kreativmodus kostet das Hineinlegen nichts, also gibt es auch nichts zurück
    if (p.mode === 'creative') return;
    const rest = p.inventory.add(s);
    if (rest) this.sim.throwItem(p, rest);
    p.dirty = true;
  }

  /** Nimmt genau ein Stück aus der Hand (im Kreativmodus bleibt es dort). */
  private one(p: PlayerState): ItemStack | null {
    const held = p.held();
    if (!held) return null;
    const s: ItemStack = { ...held, count: 1 };
    p.consumeHeld();
    return s;
  }

  /** Rechtsklick. `hy` = Höhe des Treffers im Block (0–1). */
  use(p: PlayerState, x: number, y: number, z: number, hy: number): void {
    const { sim } = this;
    const id = sim.world.getBlock(x, y, z);
    const top = exhibitBase(id, y) !== y;
    if (top) y--;
    const be = this.entity(x, y, z);
    if (!be) return;
    if (be.type === 'staender') return this.useStand(p, be, x, y, z, hy + (top ? 1 : 0));
    const inside = be.container.slots[0];
    if (!inside) {
      const s = this.one(p);
      if (!s) return sim.notice(p, be.type === 'rahmen' ? 'Leg etwas in den Rahmen: rechte Hand voll, Rechtsklick.' : 'Leg etwas hinein: rechte Hand voll, Rechtsklick.');
      be.container.slots[0] = s;
      be.turn = 0;
      // Eine Landkarte übernimmt den Massstab der Karten daneben
      if (be.type === 'rahmen' && s.id === WORLD_CHART) be.turn = this.neighbourTurn(x, y, z) ?? 1;
      sim.sound('place', x + 0.5, y + 0.5, z + 0.5, id);
      if (be.type === 'vitrine') sim.goal(p, 'vitrine');
      this.changed(x, y, z, be);
      if (s.id === WORLD_CHART && be.type === 'rahmen' && (chartWall(sim.world, x, y, z)?.cells.length ?? 0) >= 4) sim.goal(p, 'wandkarte');
      return;
    }
    if (be.type === 'vitrine') {
      // Herausnehmen oder gegen das Stück in der Hand tauschen
      const next = p.held() ? this.one(p) : null;
      be.container.slots[0] = next;
      this.give(p, inside);
      sim.sound(next ? 'place' : 'pickup', x + 0.5, y + 0.5, z + 0.5, next ? id : undefined);
      this.changed(x, y, z, be);
      return;
    }
    sim.sound('click', x + 0.5, y + 0.5, z + 0.5);
    if (inside.id !== WORLD_CHART) {
      be.turn = (be.turn + 1) % 8;
      this.changed(x, y, z, be);
      return;
    }
    // Karte: Der Massstab gilt für die ganze Wand
    const turn = (be.turn + 1) % CHART_SPANS.length;
    for (const [a, b, c] of chartWall(sim.world, x, y, z)?.cells ?? []) {
      const other = this.entity(a, b, c);
      if (!other) continue;
      other.turn = turn;
      this.changed(a, b, c, other);
    }
  }

  private neighbourTurn(x: number, y: number, z: number): number | null {
    for (let d = 0; d < 6; d++) {
      const [a, b, c] = [x + DIR_X[d], y + DIR_Y[d], z + DIR_Z[d]];
      if (this.sim.world.getBlock(a, b, c) !== this.sim.world.getBlock(x, y, z)) continue;
      const be = exhibitAt(this.sim.world, a, b, c);
      if (be?.container.slots[0]?.id === WORLD_CHART) return be.turn;
    }
    return null;
  }

  /** Rüstungsständer: anziehen, ausziehen, ganze Rüstung tauschen, mit einem Stock die Haltung ändern. */
  private useStand(p: PlayerState, be: ExhibitEntity, x: number, y: number, z: number, h: number): void {
    const { sim } = this;
    const slots = be.container.slots;
    const held = p.held();
    const worn = p.inventory.armor.slots;
    const done = (kind: 'place' | 'pickup' | 'click'): void => {
      sim.sound(kind, x + 0.5, y + 1, z + 0.5, kind === 'place' ? STAND[0] : undefined);
      this.changed(x, y, z, be);
    };
    if (p.sneaking && !held) {
      if (slots.slice(0, 4).every((s) => !s) && worn.every((s) => !s)) return sim.notice(p, 'Weder du noch der Ständer tragt eine Rüstung.');
      for (let i = 0; i < 4; i++) [slots[i], worn[i]] = [worn[i], slots[i]];
      p.dirty = true;
      sim.goal(p, 'umziehen');
      return done('place');
    }
    if (held?.id === STICK) {
      be.turn = (be.turn + 1) % STAND_POSES.length;
      return done('click');
    }
    if (held) {
      const slot = getItem(held.id)?.armor?.slot ?? STAND_HAND;
      const old = slots[slot];
      slots[slot] = this.one(p);
      if (old) this.give(p, old);
      return done('place');
    }
    // Leere Hand: das Teil auf Höhe des Klicks, sonst das nächste vorhandene
    const want = h > 1.42 ? 0 : h > 0.95 ? 1 : h > 0.4 ? 2 : 3;
    const pick = [want, STAND_HAND, 0, 1, 2, 3].find((i) => slots[i]);
    if (pick === undefined) return sim.notice(p, 'Klick mit Rüstung oder Werkzeug darauf. Mit einem Stock ändert er die Haltung, schleichend tauschst du die ganze Rüstung.');
    this.give(p, slots[pick]!);
    slots[pick] = null;
    done('pickup');
  }

  /** Erster Schlag auf Rahmen oder Vitrine: Der Inhalt springt heraus. Gibt true zurück, wenn etwas darin war. */
  knock(p: PlayerState, x: number, y: number, z: number): boolean {
    const be = exhibitAt(this.sim.world, x, y, z);
    if (!knockable(be)) return false;
    const s = be.container.slots[0]!;
    be.container.slots[0] = null;
    if (p.mode !== 'creative') this.sim.spawnItem(s, x + 0.5, y + 0.5, z + 0.5);
    this.sim.sound('pickup', x + 0.5, y + 0.5, z + 0.5);
    this.changed(x, y, z, be);
    return true;
  }

  /** Setzt eine Fahne mitsamt ihrem Muster. */
  raise(x: number, y: number, z: number, s: ItemStack): void {
    const be = this.entity(x, y, z);
    if (be?.type !== 'fahne') return;
    be.container.slots[0] = { ...s, count: 1 };
    this.changed(x, y, z, be);
  }

  /** Der Block verschwindet ohne Zutun (Wand weg, Tür-Hälfte fehlt): Inhalt fällt heraus. */
  spill(x: number, y: number, z: number): void {
    const be = exhibitAt(this.sim.world, x, y, z);
    if (!be || exhibitBase(this.sim.world.getBlock(x, y, z), y) !== y) return;
    be.container.slots.forEach((s: Slot, i) => {
      if (s) this.sim.spawnItem(s, x + 0.5, y + 0.5, z + 0.5);
      be.container.slots[i] = null;
    });
  }
}

/** Beschriftung für die Anzeige beim Hinsehen. */
export function exhibitItems(be: ExhibitEntity): ItemStack[] {
  return be.container.slots.filter((s): s is ItemStack => !!s && s.id !== AIR);
}
