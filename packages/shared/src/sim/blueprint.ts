/**
 * Baupläne: ein Ausschnitt der Welt als Text, der sich speichern, drehen, teilen und anderswo wieder aufbauen lässt.
 * Pläne kommen auch von fremden Leuten: `decodeBlueprint` glaubt keinem Feld. Inhalte von Truhen, Tafeltexte,
 * Flüssigkeiten und besondere Blöcke (Urgestein, Brutstein, Schatztruhen …) werden nie aufgenommen.
 */
import { WORLD_HEIGHT } from '../constants';
import { AIR, defs, DIRT, FARMLAND, FLUID_KIND, GRASS, LOOT_CHEST, PATH, POT_PLANTS, SNOWY_GRASS, SPAWNER } from '../registry/blocks';
import { getItem } from '../registry/items';
import type { PlayerState } from './PlayerState';
import { canStay, needsSupport, stateOf } from './placement';
import type { Sim } from './Sim';

export const PLAN_MAX_SIDE = 32;
export const PLAN_MAX_BLOCKS = 6000;
export const PLAN_MAX_TEXT = 100_000;
export const PLAN_NAME_CHARS = 32;
/** So weit darf die Baustelle beim Einsetzen entfernt sein (nächste Stelle). */
export const PLAN_REACH = 24;
/** Blöcke je Tick; ein grosses Haus steht so nach wenigen Sekunden, ohne den Server aufzuhalten. */
const BLOCKS_PER_TICK = 24;

export interface Blueprint {
  name: string;
  /** Breite (x), Höhe (y), Tiefe (z). */
  w: number;
  h: number;
  d: number;
  /** Block-IDs, Reihenfolge y → z → x. */
  cells: Uint16Array;
}

export const planIndex = (b: { w: number; d: number }, x: number, y: number, z: number): number => (y * b.d + z) * b.w + x;

export function cleanPlanName(s: unknown): string {
  // eslint-disable-next-line no-control-regex
  return (typeof s === 'string' ? s : '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, PLAN_NAME_CHARS) || 'Bauplan';
}

// ---------------------------------------------------------------------------
// Blöcke für Pläne: Ruhezustand, Drehung, Preis
// ---------------------------------------------------------------------------

const EARTH = new Set([GRASS, SNOWY_GRASS, PATH, ...FARMLAND]);

/** Ruhezustand eines Blocks für einen Plan (Lampen aus, Stösser eingefahren …); 0 = wird nicht aufgenommen. */
export function planBlock(id: number): number {
  const d = defs[id];
  if (!d || id === AIR || FLUID_KIND[id] || !Number.isFinite(d.hardness) || d.hardness < 0) return AIR;
  if (EARTH.has(id)) return DIRT;
  if (id === SPAWNER || id === LOOT_CHEST || d.kind === 'crop' || d.kind === 'stoesserkopf' || !getItem(d.item)?.inCatalog) return AIR;
  const s = d.state;
  switch (d.kind) {
    case 'glimmstaub':
    case 'platte':
    case 'glimmlampe':
    case 'kessel':
      return stateOf(d.base, 0);
    case 'hebel':
    case 'stoesser':
    case 'werfer':
    case 'merker':
      return stateOf(d.base, s % 6);
    case 'taster':
    case 'glimmfackel':
    case 'trichter':
      return stateOf(d.base, s % 5);
    case 'triebschiene':
    case 'meldeschiene':
      return stateOf(d.base, s % 6);
    case 'verzoegerer':
      return stateOf(d.base, s & 15);
    case 'sonnenauge':
      return stateOf(d.base, s & 16);
    case 'linse':
    case 'furnace':
      return stateOf(d.base, s & 3);
    case 'wabenkorb':
      return stateOf(d.base, s - (s % 5));
    case 'raetsel':
      return s >= 22 && s < 27 ? stateOf(d.base, s - 5) : id;
    case 'kerze':
      return stateOf(d.base, s - (s % 6) + (s % 3));
    default:
      return id;
  }
}

/** Dreht einen Block um `times` Vierteldrehungen im Uhrzeigersinn (von oben gesehen). */
export function rotateBlock(id: number, times: number): number {
  const r = times & 3;
  const d = defs[id];
  if (!d || !r || id === AIR) return id;
  const s = d.state;
  const four = (keep: number): number => stateOf(d.base, ((s + r) & 3) | (s & keep));
  // Richtung 0–3 waagrecht, darüber (oben/unten/Boden) unverändert; `n` Zustände je Gruppe
  const group = (n: number, first = 0): number => {
    const a = (s % n) - first;
    return a < 0 || a > 3 ? id : stateOf(d.base, s - (s % n) + first + ((a + r) & 3));
  };
  switch (d.kind) {
    case 'stairs':
    case 'bed':
    case 'tafel':
    case 'staender':
    case 'linse':
    case 'furnace':
      return four(4);
    case 'seil':
    case 'rahmen':
      return s < 4 ? stateOf(d.base, (s + r) & 3) : id;
    case 'seilrolle':
      return group(6, 1);
    case 'fahne':
      return group(5, 1);
    case 'wabenkorb':
      return stateOf(d.base, (((Math.floor(s / 5) + r) & 3) * 5));
    case 'webstuhl':
    case 'spieldose':
      return four(4);
    case 'chest':
    case 'ladder':
    case 'torch':
      return d.id === d.base && d.kind !== 'ladder' ? id : four(0);
    case 'door':
    case 'falltuer':
      return four(12);
    case 'gate':
    case 'glocke':
    case 'wimpel':
      return r & 1 ? stateOf(d.base, s ^ 1) : id;
    case 'schiene':
    case 'triebschiene':
    case 'meldeschiene': {
      const shape = d.kind === 'schiene' ? s : s % 6;
      return stateOf(d.base, s - shape + (shape < 2 ? shape ^ (r & 1) : shape < 6 ? 2 + ((shape - 2 + r) & 3) : 6 + ((shape - 6 + r) & 3)));
    }
    case 'verzoegerer':
      return four(28);
    case 'hebel': {
      const a = s % 6;
      return a >= 4 ? (r & 1 ? stateOf(d.base, s + (a === 4 ? 1 : -1)) : id) : group(6);
    }
    case 'taster':
      return group(5);
    case 'glimmfackel':
    case 'trichter':
      return group(5, 1);
    case 'stoesser':
    case 'werfer':
    case 'merker':
      return group(6);
    default:
      return id;
  }
}

export function rotateBlueprint(b: Blueprint, times: number): Blueprint {
  let cur = b;
  for (let k = 0; k < (times & 3); k++) {
    const n: Blueprint = { name: cur.name, w: cur.d, h: cur.h, d: cur.w, cells: new Uint16Array(cur.cells.length) };
    for (let y = 0; y < cur.h; y++)
      for (let z = 0; z < cur.d; z++)
        for (let x = 0; x < cur.w; x++) n.cells[planIndex(n, cur.d - 1 - z, y, x)] = rotateBlock(cur.cells[planIndex(cur, x, y, z)], 1);
    cur = n;
  }
  return cur;
}

/** Zweite Hälfte von Tür oder Bett: kostet nichts und steht nie allein. */
const isPartner = (id: number): boolean => (defs[id].kind === 'door' && defs[id].state >= 8) || ((defs[id].kind === 'bed' || defs[id].kind === 'staender') && defs[id].state >= 4);

/** Material für einen Block: Kerzen einzeln, im Blumentopf auch die Pflanze. */
const materials = (id: number): [number, number][] => {
  const d = defs[id];
  if (d.kind === 'kerze') return [[d.item, (d.state % 3) + 1]];
  if (d.kind === 'topf' && d.state) return [[d.item, 1], [defs[POT_PLANTS[d.state - 1]].item, 1]];
  return [[d.item, 1]];
};

/** Benötigtes Material: Item → Anzahl. */
export function blueprintCost(b: Blueprint): Map<number, number> {
  const out = new Map<number, number>();
  for (const id of b.cells) {
    if (id === AIR || isPartner(id)) continue;
    for (const [item, n] of materials(id)) out.set(item, (out.get(item) ?? 0) + n);
  }
  return out;
}

export const blueprintSize = (b: Blueprint): number => b.cells.reduce((n, id) => n + (id ? 1 : 0), 0);

// ---------------------------------------------------------------------------
// Aufnehmen und Text
// ---------------------------------------------------------------------------

interface Pos {
  x: number;
  y: number;
  z: number;
}

/** Nimmt den Quader zwischen zwei Ecken auf. Gibt bei Misserfolg eine Begründung zurück. */
export function captureBlueprint(get: (x: number, y: number, z: number) => number, a: Pos, c: Pos, name: string): Blueprint | string {
  const [x0, y0, z0] = [Math.min(a.x, c.x), Math.min(a.y, c.y), Math.min(a.z, c.z)];
  const [w, h, d] = [Math.abs(a.x - c.x) + 1, Math.abs(a.y - c.y) + 1, Math.abs(a.z - c.z) + 1];
  if (Math.max(w, h, d) > PLAN_MAX_SIDE) return `Zu gross: höchstens ${PLAN_MAX_SIDE} Blöcke je Seite`;
  const b: Blueprint = { name: cleanPlanName(name), w, h, d, cells: new Uint16Array(w * h * d) };
  let n = 0;
  for (let y = 0; y < h; y++)
    for (let z = 0; z < d; z++)
      for (let x = 0; x < w; x++) {
        const raw = get(x0 + x, y0 + y, z0 + z);
        if (raw < 0) return 'Ein Teil davon ist noch nicht geladen';
        const id = planBlock(raw);
        if (id) n++;
        b.cells[planIndex(b, x, y, z)] = id;
      }
  if (!n) return 'Hier ist nichts zum Aufnehmen';
  if (n > PLAN_MAX_BLOCKS) return `Zu viele Blöcke (${n}, höchstens ${PLAN_MAX_BLOCKS})`;
  dropHalves(b);
  return b;
}

/** Abgeschnittene Türen und Betten (nur eine Hälfte im Quader) entfernen. */
function dropHalves(b: Blueprint): void {
  const at = (x: number, y: number, z: number): number => (x < 0 || y < 0 || z < 0 || x >= b.w || y >= b.h || z >= b.d ? AIR : b.cells[planIndex(b, x, y, z)]);
  for (let y = 0; y < b.h; y++)
    for (let z = 0; z < b.d; z++)
      for (let x = 0; x < b.w; x++) {
        const id = at(x, y, z);
        const k = id ? defs[id].kind : 'normal';
        if ((k === 'door' || k === 'bed' || k === 'staender') && !canStay((i, j, l) => ((k === 'door' || k === 'staender') && j === y - 1 && defs[id].state < (k === 'door' ? 8 : 4) ? DIRT : at(i, j, l)), x, y, z, id)) b.cells[planIndex(b, x, y, z)] = AIR;
      }
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const DIGIT = new Map([...ALPHABET].map((c, i) => [c, i]));

/** Zahl in Ziffern zu je 5 Bit, das sechste Bit bedeutet «es geht weiter». */
function writeNumber(v: number): string {
  let s = '';
  do {
    const low = v & 31;
    v >>>= 5;
    s += ALPHABET[low | (v ? 32 : 0)];
  } while (v);
  return s;
}

let byKey: Map<string, number> | null = null;
function idOf(key: string): number {
  if (!byKey) {
    byKey = new Map();
    for (const d of defs) if (d) byKey.set(d.key, d.id);
  }
  return byKey.get(key) ?? -1;
}

/** Plan als Text (Blocknamen statt Nummern, Lauflängen). `null`, wenn er zu lang würde. */
export function encodeBlueprint(b: Blueprint): string | null {
  const palette: number[] = [];
  const index = new Map<number, number>();
  let c = '';
  for (let i = 0; i < b.cells.length; ) {
    const id = b.cells[i];
    let n = 1;
    while (i + n < b.cells.length && b.cells[i + n] === id) n++;
    let p = index.get(id);
    if (p === undefined) {
      p = palette.length;
      index.set(id, p);
      palette.push(id);
    }
    c += writeNumber(p) + writeNumber(n);
    i += n;
  }
  const text = JSON.stringify({ bc: 1, n: cleanPlanName(b.name), s: [b.w, b.h, b.d], p: palette.map((id) => (id ? defs[id].key : '')), c });
  return text.length <= PLAN_MAX_TEXT ? text : null;
}

/** Liest einen Plan aus unbekannter Quelle. Gibt eine Begründung zurück, wenn etwas nicht stimmt. */
export function decodeBlueprint(text: unknown): Blueprint | string {
  if (typeof text !== 'string' || text.length > PLAN_MAX_TEXT) return 'Kein gültiger Bauplan';
  let o: { bc?: unknown; n?: unknown; s?: unknown; p?: unknown; c?: unknown } | null;
  try {
    o = JSON.parse(text) as typeof o;
  } catch {
    return 'Kein gültiger Bauplan';
  }
  if (!o || typeof o !== 'object' || o.bc !== 1 || !Array.isArray(o.s) || o.s.length !== 3 || !Array.isArray(o.p) || typeof o.c !== 'string') return 'Kein gültiger Bauplan';
  const [w, h, d] = o.s as number[];
  if (![w, h, d].every((v) => Number.isInteger(v) && v >= 1 && v <= PLAN_MAX_SIDE)) return 'Kein gültiger Bauplan';
  if (o.p.length < 1 || o.p.length > 1024) return 'Kein gültiger Bauplan';
  const palette: number[] = [];
  for (const k of o.p as unknown[]) {
    if (k === '') {
      palette.push(AIR);
      continue;
    }
    const id = typeof k === 'string' ? idOf(k) : -1;
    if (id < 0) return 'Dieser Bauplan enthält Blöcke, die diese Spielversion nicht kennt';
    // Nur Blöcke im Ruhezustand – nichts, was es im Katalog nicht gibt
    if (planBlock(id) !== id) return 'Dieser Bauplan enthält unerlaubte Blöcke';
    palette.push(id);
  }
  const b: Blueprint = { name: cleanPlanName(o.n), w, h, d, cells: new Uint16Array(w * h * d) };
  let at = 0;
  let count = 0;
  let i = 0;
  const read = (): number => {
    let v = 0;
    for (let shift = 0; shift <= 15; shift += 5) {
      const q = DIGIT.get((o!.c as string)[i++]);
      if (q === undefined) return -1;
      v |= (q & 31) << shift;
      if (!(q & 32)) return v;
    }
    return -1;
  };
  while (i < o.c.length) {
    const p = read();
    const n = read();
    if (p < 0 || p >= palette.length || n < 1 || at + n > b.cells.length) return 'Der Bauplan ist beschädigt';
    b.cells.fill(palette[p], at, at + n);
    if (palette[p]) count += n;
    at += n;
  }
  if (at !== b.cells.length) return 'Der Bauplan ist beschädigt';
  dropHalves(b);
  if (!count || count > PLAN_MAX_BLOCKS) return count ? 'Der Bauplan ist zu gross' : 'Der Bauplan ist leer';
  return b;
}

// ---------------------------------------------------------------------------
// Einsetzen
// ---------------------------------------------------------------------------

type Unit = { x: number; y: number; z: number; id: number }[];

interface Job {
  name: string;
  queue: Unit[];
  at: number;
  total: number;
  placed: number;
  /** Weitergelassen, weil dort schon etwas steht oder der Halt fehlt. */
  skipped: number;
  /** Durchgänge, in denen Lebewesen im Weg standen. */
  rounds: number;
  waiting: Unit[];
}

/** Baustellen der Spieler: setzt Pläne nach und nach, von unten nach oben. */
export class Builder {
  private readonly jobs = new Map<number, Job>();
  /** Letzter Versuch je Spieler: Pläne prüfen kostet Zeit, darum höchstens einmal je Sekunde. */
  private readonly last = new Map<number, number>();

  constructor(private readonly sim: Sim) {}

  busy(p: PlayerState): boolean {
    return this.jobs.has(p.id);
  }

  start(p: PlayerState, m: { plan?: unknown; x: number; y: number; z: number; rot?: number }): void {
    const { sim } = this;
    if (![m.x, m.y, m.z].every(Number.isInteger)) return;
    if (this.jobs.has(p.id)) return sim.notice(p, 'Du baust schon an einem Plan.');
    if (sim.tickCount - (this.last.get(p.id) ?? -99) < 20) return;
    this.last.set(p.id, sim.tickCount);
    const read = decodeBlueprint(m.plan);
    if (typeof read === 'string') return sim.notice(p, `${read}.`);
    const b = rotateBlueprint(read, Number.isInteger(m.rot) ? m.rot! : 0);
    const gap = (v: number, lo: number, size: number): number => Math.max(lo - v, 0, v - lo - size);
    if (Math.hypot(gap(p.x, m.x, b.w), gap(p.y, m.y, b.h), gap(p.z, m.z, b.d)) > PLAN_REACH) return sim.notice(p, 'Das ist zu weit weg.');
    if (m.y < 1 || m.y + b.h > WORLD_HEIGHT) return sim.notice(p, 'Der Bauplan passt hier nicht in die Welt.');
    for (let cx = m.x >> 4; cx <= (m.x + b.w - 1) >> 4; cx++)
      for (let cz = m.z >> 4; cz <= (m.z + b.d - 1) >> 4; cz++) if (!sim.world.hasColumn(cx, cz)) return sim.notice(p, 'Diese Gegend ist noch nicht geladen.');
    if (p.mode !== 'creative') {
      const missing: string[] = [];
      for (const [item, n] of blueprintCost(b)) {
        const have = p.inventory.count(item);
        if (have < n) missing.push(`${n - have} × ${getItem(item)?.name ?? '?'}`);
      }
      if (missing.length) return sim.notice(p, `Es fehlt Material: ${missing.slice(0, 4).join(', ')}${missing.length > 4 ? ` und ${missing.length - 4} weitere Sorten` : ''}.`);
    }
    // Zuerst alles, was von selbst steht, dann Fackeln, Türen und anderes, das Halt braucht
    const solid: Unit[] = [];
    const attached: Unit[] = [];
    for (let y = 0; y < b.h; y++)
      for (let z = 0; z < b.d; z++)
        for (let x = 0; x < b.w; x++) {
          const id = b.cells[planIndex(b, x, y, z)];
          if (!id || isPartner(id)) continue;
          const c = { x: m.x + x, y: m.y + y, z: m.z + z, id };
          const def = defs[id];
          if (def.kind === 'door') attached.push([c, { ...c, y: c.y + 1, id: stateOf(def.base, def.state + 8) }]);
          else if (def.kind === 'staender') attached.push([c, { ...c, y: c.y + 1, id: stateOf(def.base, def.state + 4) }]);
          else if (def.kind === 'bed') attached.push([c, { x: c.x + [0, 1, 0, -1][def.state & 3], y: c.y, z: c.z + [-1, 0, 1, 0][def.state & 3], id: stateOf(def.base, (def.state & 3) + 4) }]);
          else (needsSupport(id) ? attached : solid).push([c]);
        }
    const queue = [...solid, ...attached];
    this.jobs.set(p.id, { name: b.name, queue, at: 0, total: queue.length, placed: 0, skipped: 0, rounds: 0, waiting: [] });
    sim.emit({ t: 'build', name: b.name, done: 0, total: queue.length, skipped: 0, end: false }, p.id);
  }

  stop(p: PlayerState): void {
    const j = this.jobs.get(p.id);
    if (j) this.finish(p, j);
  }

  private finish(p: PlayerState, j: Job): void {
    this.jobs.delete(p.id);
    if (j.placed > 0) this.sim.goal(p, 'bauplan');
    this.sim.emit({ t: 'build', name: j.name, done: j.placed, total: j.total, skipped: j.total - j.placed, end: true }, p.id);
  }

  tick(): void {
    for (const [id, j] of this.jobs) {
      const p = this.sim.players.get(id);
      if (!p) {
        this.jobs.delete(id);
        continue;
      }
      if (p.dead) {
        this.finish(p, j);
        continue;
      }
      if (j.at >= j.queue.length) {
        // Wo jemand im Weg stand, noch einige Male versuchen
        if (j.waiting.length && j.rounds < 10) {
          if (this.sim.tickCount % 10 !== 0) continue;
          j.rounds++;
          j.queue = j.waiting;
          j.waiting = [];
          j.at = 0;
        } else {
          this.finish(p, j);
          continue;
        }
      }
      const before = j.placed;
      for (let k = 0; k < BLOCKS_PER_TICK && j.at < j.queue.length; k++) this.place(p, j, j.queue[j.at++]);
      if (j.placed > before) {
        const [c] = j.queue[Math.max(0, j.at - 1)];
        if (this.sim.tickCount % 3 === 0) this.sim.sound('place', c.x + 0.5, c.y + 0.5, c.z + 0.5, c.id);
        if (this.sim.tickCount % 5 === 0) this.sim.emit({ t: 'build', name: j.name, done: j.placed, total: j.total, skipped: j.skipped, end: false }, p.id);
      }
    }
  }

  private place(p: PlayerState, j: Job, u: Unit): void {
    const { sim } = this;
    const get = (x: number, y: number, z: number): number => u.find((c) => c.x === x && c.y === y && c.z === z)?.id ?? (y < 0 || y >= WORLD_HEIGHT ? AIR : sim.world.getBlockOrUnloaded(x, y, z));
    for (const c of u) {
      const now = c.y < WORLD_HEIGHT ? sim.world.getBlockOrUnloaded(c.x, c.y, c.z) : -1;
      if (now < 0 || !defs[now].replaceable || !canStay(get, c.x, c.y, c.z, c.id)) {
        j.skipped++;
        return;
      }
    }
    if (sim.actions.blocked(u)) {
      j.waiting.push(u);
      return;
    }
    // Material erst jetzt verbrauchen: so geht nichts verloren, wenn die Baustelle abbricht
    if (p.mode !== 'creative') {
      const need = materials(u[0].id);
      if (need.some(([item, n]) => p.inventory.count(item) < n)) {
        j.skipped++;
        return;
      }
      for (const [item, n] of need) p.inventory.take(item, n);
      p.dirty = true;
    }
    sim.placing = true;
    for (const c of u) sim.setBlock(c.x, c.y, c.z, c.id);
    sim.placing = false;
    for (const c of u) sim.afterChange(c.x, c.y, c.z);
    j.placed++;
  }
}
