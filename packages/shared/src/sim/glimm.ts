/**
 * Glimmwerk: Signale (0–15) in Leitungen, Schaltern und Maschinen.
 *
 * Grundregeln:
 *  - «Schwach» versorgt ein Block nur seinen direkten Nachbarn, «stark» lädt er einen vollen Block auf,
 *    der das Signal dann an alles weitergibt, was ihn berührt (Leitungen laden Blöcke nur schwach auf).
 *  - Leitungsnetze werden als Ganzes berechnet (Quelle − Entfernung) – unabhängig von der Reihenfolge.
 *  - Alles mit Verzögerung läuft über Termine (`plan`). Grenzt etwas an nicht geladene Spalten, bleibt es
 *    eingefroren, bis der Nachbar da ist: Schaltungen überstehen so Laden und Speichern ohne Zucken.
 */
import { WORLD_HEIGHT } from '../constants';
import { AABB } from '../physics/aabb';
import {
  AIR,
  BLAST_BARREL,
  CACTUS,
  defs,
  DIR_X,
  DIR_Y,
  DIR_Z,
  EMBER_GLASS,
  getBlock,
  GLIMM_BLOCK,
  GLIMM_DUST,
  GLIMM_KINDS,
  IS_OPAQUE,
  LAVA,
  OPPOSITE,
  PISTON_HEAD,
  RUNE_TABLE,
  Shape,
  STICKY_PISTON,
  WATER,
  WOOD_BUTTON,
  WOOD_PLATE,
  type BlockDef,
} from '../registry/blocks';
import { ARROW, BUCKET, COMPOST, EGG, FIRE_STEEL, getItem, LAVA_BUCKET, WATER_BUCKET, XP_ORB } from '../registry/items';
import type { ChunkColumn } from '../world/ChunkColumn';
import { isWire, wireLinks, wirePoints } from '../world/glimmWire';
import { fertilize } from './blockActions';
import { blockEntityTypeFor } from './blockEntities';
import { isExhibit } from './exhibits';
import { BREW_PLANTS, isAgent, isBottle } from './effects';
import { keyPos, posKey } from './fluids';
import type { ItemStack } from './inventory';
import { stateOf } from './placement';
import type { PlayerState } from './PlayerState';
import { fuelTicks, smeltResult } from './recipes';
import type { Sim } from './Sim';

const MAX_NET = 4000;
const MAX_PUSH = 12;
const PER_TICK = 3000;

/** Kinds mit eigener Logik (schnelle Abfrage für jede Blockänderung). */
const AWARE = new Uint8Array(4096);
/** Gibt Signale ab oder leitet sie (Änderung betrifft das Netz der Nachbarn). */
const EMITS = new Uint8Array(4096);
for (const d of defs) {
  if (!d) continue;
  if (GLIMM_KINDS.has(d.kind) || d.id === BLAST_BARREL) AWARE[d.id] = 1;
  if (['glimmstaub', 'hebel', 'taster', 'platte', 'glimmfackel', 'verzoegerer', 'sonnenauge', 'merker', 'meldeschiene', 'horchstein', 'vitrine'].includes(d.kind) || d.id === GLIMM_BLOCK) EMITS[d.id] = 1;
}

/** Richtung, in der ein angebrachter Schalter seinen Halt hat. */
function mount(d: BlockDef): number {
  const s = d.state;
  switch (d.kind) {
    case 'hebel':
      return s % 6 < 4 ? OPPOSITE[s % 6] : 5;
    case 'taster':
      return s % 5 < 4 ? OPPOSITE[s % 5] : 5;
    case 'glimmfackel':
      return s % 5 === 0 ? 5 : OPPOSITE[(s % 5) - 1];
    default:
      return 5;
  }
}

/** Schwaches Signal eines Blocks in Richtung `dir` (Leitungen gesondert). */
function weak(id: number, dir: number): number {
  const d = defs[id];
  const s = d.state;
  switch (d.kind) {
    case 'hebel':
      return s >= 6 ? 15 : 0;
    case 'taster':
      return s >= 5 ? 15 : 0;
    case 'platte':
    case 'horchstein':
    case 'vitrine':
      return s ? 15 : 0;
    case 'meldeschiene':
      return s >= 6 ? 15 : 0;
    case 'glimmfackel':
      return s < 5 && dir !== mount(d) ? 15 : 0;
    case 'verzoegerer':
      return s >= 16 && dir === (s & 3) ? 15 : 0;
    case 'sonnenauge':
      return s & 15;
    case 'merker':
      return s >= 6 && dir === OPPOSITE[s % 6] ? 15 : 0;
    default:
      return id === GLIMM_BLOCK ? 15 : 0;
  }
}

/** Starkes Signal: lädt den vollen Block in Richtung `dir` auf. */
function strong(id: number, dir: number): number {
  const d = defs[id];
  switch (d.kind) {
    case 'hebel':
    case 'taster':
      return dir === mount(d) ? weak(id, dir) : 0;
    case 'platte':
    case 'horchstein':
    case 'vitrine':
      return d.state && dir === 5 ? 15 : 0;
    case 'meldeschiene':
      return d.state >= 6 && dir === 5 ? 15 : 0;
    case 'glimmfackel':
      return d.state < 5 && dir === 4 ? 15 : 0;
    case 'verzoegerer':
    case 'merker':
      return weak(id, dir);
    default:
      return 0;
  }
}

interface Node {
  x: number;
  y: number;
  z: number;
  old: number;
  level: number;
  links: Node[];
}

type Reaction = 'leer' | 'bricht' | 'schiebt' | 'fest';

/** Wie ein Block auf einen Stösser reagiert. */
export function pushReaction(id: number): Reaction {
  if (id === AIR) return 'leer';
  const d = defs[id];
  if (d.replaceable) return 'leer';
  if (d.hardness < 0 || id === EMBER_GLASS || id === RUNE_TABLE || blockEntityTypeFor(id) || d.kind === 'stoesserkopf' || (d.kind === 'stoesser' && d.state >= 6)) return 'fest';
  if (/dorfstein|waechterstein|brutstein/.test(d.key)) return 'fest';
  if (!d.solid || d.shape === Shape.Cross || d.kind === 'door' || d.kind === 'bed' || d.kind === 'verzoegerer' || d.kind === 'crop' || id === CACTUS || d.key === 'bc:laterne' || d.key.includes('kuerbis')) return 'bricht';
  return 'schiebt';
}

export class Glimmwerk {
  /** Termine: Tick → Positionen. */
  private readonly due = new Map<number, number[]>();
  private readonly waiting = new Set<number>();
  /** Türen, Tore, Klangsteine …, die zuletzt ein Signal hatten (für Flanken). */
  private readonly lit = new Set<number>();
  /** Wartet auf nicht geladene Nachbarn. */
  private readonly frozen = new Set<number>();
  private readonly hoppers = new Set<number>();
  private readonly suns = new Set<number>();
  /** Horchsteine. */
  private readonly ears = new Set<number>();
  private readonly flips = new Map<number, number[]>();

  constructor(private readonly sim: Sim) {}

  private get(x: number, y: number, z: number): number {
    return y < 0 || y >= WORLD_HEIGHT ? AIR : this.sim.world.getBlockOrUnloaded(x, y, z);
  }

  private plan(x: number, y: number, z: number, delay: number): void {
    const k = posKey(x, y, z);
    if (this.waiting.has(k)) return;
    this.waiting.add(k);
    const t = this.sim.tickCount + Math.max(1, delay);
    const list = this.due.get(t);
    if (list) list.push(k);
    else this.due.set(t, [k]);
  }

  // -------------------------------------------------------------------------
  // Signale lesen
  // -------------------------------------------------------------------------

  /** Signal, das eine Leitung in Richtung `dir` abgibt. */
  private wireOut(x: number, y: number, z: number, id: number, dir: number): number {
    const p = defs[id].state;
    if (p === 0 || dir === 4) return 0;
    if (dir === 5) return p;
    return wirePoints(wireLinks((dx, dy, dz) => this.get(x + dx, y + dy, z + dz))) & (1 << dir) ? p : 0;
  }

  /** Ladung eines vollen Blocks; `wires` = auch durch Leitungen (schwach). */
  private charge(x: number, y: number, z: number, wires: boolean): number {
    let best = 0;
    for (let d = 0; d < 6 && best < 15; d++) {
      const [nx, ny, nz] = [x + DIR_X[d], y + DIR_Y[d], z + DIR_Z[d]];
      const id = this.get(nx, ny, nz);
      if (id <= 0 || !EMITS[id]) continue;
      if (isWire(id)) {
        if (wires) best = Math.max(best, this.wireOut(nx, ny, nz, id, OPPOSITE[d]));
      } else best = Math.max(best, strong(id, OPPOSITE[d]));
    }
    return best;
  }

  /** Signal, das eine Zelle aus Richtung `dir` erreicht. */
  private from(x: number, y: number, z: number, dir: number, wires = true): number {
    const [nx, ny, nz] = [x + DIR_X[dir], y + DIR_Y[dir], z + DIR_Z[dir]];
    const id = this.get(nx, ny, nz);
    if (id <= 0) return 0;
    let v = 0;
    if (EMITS[id]) v = isWire(id) ? (wires ? this.wireOut(nx, ny, nz, id, OPPOSITE[dir]) : 0) : weak(id, OPPOSITE[dir]);
    if (v < 15 && IS_OPAQUE[id]) v = Math.max(v, this.charge(nx, ny, nz, wires));
    return v;
  }

  /** Stärkstes Signal an einer Zelle (ohne die Richtung `except`). */
  signal(x: number, y: number, z: number, except = -1): number {
    let best = 0;
    for (let d = 0; d < 6 && best < 15; d++) if (d !== except) best = Math.max(best, this.from(x, y, z, d));
    return best;
  }

  /** Liegt etwas im Umkreis von zwei Blöcken in einer nicht geladenen Spalte? */
  private atEdge(x: number, y: number, z: number): boolean {
    const w = this.sim.world;
    if (w.hasColumn((x - 2) >> 4, (z - 2) >> 4) && w.hasColumn((x + 2) >> 4, (z - 2) >> 4) && w.hasColumn((x - 2) >> 4, (z + 2) >> 4) && w.hasColumn((x + 2) >> 4, (z + 2) >> 4)) return false;
    this.frozen.add(posKey(x, y, z));
    return true;
  }

  // -------------------------------------------------------------------------
  // Änderungen verarbeiten
  // -------------------------------------------------------------------------

  /** Ein Block hat sich geändert; `old` = vorher (−1 = unbekannt). */
  changed(x: number, y: number, z: number, old = -1): void {
    const id = this.get(x, y, z);
    if (id < 0) return;
    this.watch(x, y, z);
    if (AWARE[id]) {
      this.track(x, y, z, id);
      this.notify(x, y, z);
    }
    // Weder Signalquelle noch andere Durchlässigkeit: Die Nachbarn merken nichts
    if (old >= 0 && !EMITS[old] && !EMITS[id] && IS_OPAQUE[old] === IS_OPAQUE[id]) return;
    const wires: number[] = [];
    const near = (a: number, b: number, c: number): void => {
      const n = this.get(a, b, c);
      if (n <= 0 || !AWARE[n]) return;
      if (isWire(n)) wires.push(posKey(a, b, c));
      else this.notify(a, b, c);
    };
    if (isWire(id)) wires.push(posKey(x, y, z));
    for (let d = 0; d < 6; d++) {
      const [nx, ny, nz] = [x + DIR_X[d], y + DIR_Y[d], z + DIR_Z[d]];
      near(nx, ny, nz);
      if (d < 4) {
        near(nx, ny + 1, nz);
        near(nx, ny - 1, nz);
      }
    }
    if (wires.length) this.network(wires);
    // Durch volle Nachbarblöcke hindurch wirkt ein starkes Signal zwei Blöcke weit
    for (let d = 0; d < 6; d++) {
      const [nx, ny, nz] = [x + DIR_X[d], y + DIR_Y[d], z + DIR_Z[d]];
      const n = this.get(nx, ny, nz);
      if (n <= 0 || !IS_OPAQUE[n]) continue;
      const far: number[] = [];
      for (let e = 0; e < 6; e++) {
        const [fx, fy, fz] = [nx + DIR_X[e], ny + DIR_Y[e], nz + DIR_Z[e]];
        const f = this.get(fx, fy, fz);
        if (f <= 0 || !AWARE[f] || (fx === x && fy === y && fz === z)) continue;
        if (isWire(f)) far.push(posKey(fx, fy, fz));
        else this.notify(fx, fy, fz);
      }
      if (far.length) this.network(far);
    }
  }

  /** Merker, die auf diese Zelle schauen, geben einen Impuls. */
  private watch(x: number, y: number, z: number): void {
    for (let d = 0; d < 6; d++) {
      const [nx, ny, nz] = [x + DIR_X[d], y + DIR_Y[d], z + DIR_Z[d]];
      const id = this.get(nx, ny, nz);
      if (id > 0 && defs[id].kind === 'merker' && defs[id].state < 6 && defs[id].state === OPPOSITE[d]) this.plan(nx, ny, nz, 2);
    }
  }

  /** Berechnet alle Leitungsnetze, zu denen die Startpunkte gehören. */
  private network(starts: number[]): void {
    const nodes = new Map<number, Node>();
    const queue: Node[] = [];
    const add = (x: number, y: number, z: number, id: number): Node => {
      const k = posKey(x, y, z);
      let n = nodes.get(k);
      if (!n) {
        n = { x, y, z, old: defs[id].state, level: 0, links: [] };
        nodes.set(k, n);
        queue.push(n);
      }
      return n;
    };
    for (const k of starts) {
      const [x, y, z] = keyPos(k);
      const id = this.get(x, y, z);
      if (isWire(id)) add(x, y, z, id);
    }
    for (let i = 0; i < queue.length && nodes.size < MAX_NET; i++) {
      const n = queue[i];
      if (this.atEdge(n.x, n.y, n.z)) return; // eingefroren, bis der Nachbar geladen ist
      const above = this.get(n.x, n.y + 1, n.z);
      const open = !IS_OPAQUE[above];
      for (let d = 0; d < 4; d++) {
        const [nx, nz] = [n.x + DIR_X[d], n.z + DIR_Z[d]];
        const side = this.get(nx, n.y, nz);
        if (isWire(side)) n.links.push(add(nx, n.y, nz, side));
        if (IS_OPAQUE[side]) {
          const up = open ? this.get(nx, n.y + 1, nz) : 0;
          if (isWire(up)) n.links.push(add(nx, n.y + 1, nz, up));
        } else {
          const down = this.get(nx, n.y - 1, nz);
          if (isWire(down)) n.links.push(add(nx, n.y - 1, nz, down));
        }
      }
    }
    // Quellen verteilen, stärkste zuerst; je Schritt geht eine Stufe verloren
    const buckets: Node[][] = Array.from({ length: 16 }, () => []);
    for (const n of queue) {
      for (let d = 0; d < 6 && n.level < 15; d++) n.level = Math.max(n.level, this.from(n.x, n.y, n.z, d, false));
      buckets[n.level].push(n);
    }
    for (let p = 15; p > 1; p--)
      for (const n of buckets[p]) {
        if (n.level !== p) continue;
        for (const m of n.links)
          if (m.level < p - 1) {
            m.level = p - 1;
            buckets[p - 1].push(m);
          }
      }
    const changed = queue.filter((n) => n.level !== n.old);
    if (!changed.length) return;
    for (const n of changed) this.sim.swapState(n.x, n.y, n.z, GLIMM_DUST[n.level]);
    // Verbraucher rundherum – auch hinter vollen Blöcken
    const seen = new Set<number>();
    const tell = (x: number, y: number, z: number): void => {
      const id = this.get(x, y, z);
      if (id <= 0 || !AWARE[id] || isWire(id)) return;
      const k = posKey(x, y, z);
      if (seen.has(k)) return;
      seen.add(k);
      this.notify(x, y, z);
    };
    for (const n of changed)
      for (let d = 0; d < 6; d++) {
        const [nx, ny, nz] = [n.x + DIR_X[d], n.y + DIR_Y[d], n.z + DIR_Z[d]];
        tell(nx, ny, nz);
        if (!IS_OPAQUE[this.get(nx, ny, nz)]) continue;
        for (let e = 0; e < 6; e++) tell(nx + DIR_X[e], ny + DIR_Y[e], nz + DIR_Z[e]);
      }
  }

  /** Ein Bauteil prüft, ob sich sein Signal geändert hat. */
  private notify(x: number, y: number, z: number): void {
    const id = this.get(x, y, z);
    if (id <= 0 || !AWARE[id] || isWire(id)) return;
    const d = defs[id];
    if (d.kind === 'hebel' || d.kind === 'taster' || d.kind === 'platte' || d.kind === 'sonnenauge' || d.kind === 'merker' || d.kind === 'stoesserkopf' || d.kind === 'meldeschiene' || d.kind === 'horchstein') return;
    if (this.atEdge(x, y, z)) return;
    const sim = this.sim;
    const s = d.state;
    switch (d.kind) {
      case 'glimmlampe': {
        const on = this.signal(x, y, z) > 0;
        if (on && !s) {
          sim.setBlock(x, y, z, stateOf(d.base, 1));
          for (const p of sim.players.values()) if (Math.hypot(p.x - x, p.y - y, p.z - z) < 16) sim.goal(p, 'glimm');
        } else if (!on && s) this.plan(x, y, z, 4);
        break;
      }
      case 'glimmfackel':
        if (this.from(x, y, z, mount(d)) > 0 === s < 5) this.plan(x, y, z, 2);
        break;
      case 'verzoegerer':
        if (this.from(x, y, z, OPPOSITE[s & 3]) > 0 !== s >= 16) this.plan(x, y, z, 2 * (((s >> 2) & 3) + 1));
        break;
      case 'stoesser':
        if (this.signal(x, y, z, s % 6) > 0 !== s >= 6) this.plan(x, y, z, 2);
        break;
      case 'werfer': {
        const on = this.signal(x, y, z) > 0;
        if (on && s < 6) {
          sim.swapState(x, y, z, stateOf(d.base, s + 6));
          this.plan(x, y, z, 4);
        } else if (!on && s >= 6) sim.swapState(x, y, z, stateOf(d.base, s - 6));
        break;
      }
      case 'trichter': {
        const on = this.signal(x, y, z) > 0;
        if (on !== s >= 5) sim.swapState(x, y, z, stateOf(d.base, (s % 5) + (on ? 5 : 0)));
        break;
      }
      case 'schiene':
      case 'triebschiene':
        sim.rails.update(x, y, z);
        break;
      case 'sternlaterne':
        // Ein neues Signal entzündet sie; löschen kann sie nur eine Hand – oder die Fahlmotte
        if (this.edge(posKey(x, y, z), this.signal(x, y, z) > 0) === 1 && !s) sim.setBlock(x, y, z, stateOf(d.base, 1));
        break;
      case 'spieldose': {
        const e = this.edge(posKey(x, y, z), this.signal(x, y, z) > 0);
        if (e === 1) sim.boxes.play(x, y, z);
        else if (e === -1) sim.boxes.stop(x, y, z);
        break;
      }
      case 'klangstein':
        if (this.edge(posKey(x, y, z), this.signal(x, y, z) > 0) === 1) this.playNote(x, y, z, s);
        break;
      case 'door': {
        const y0 = s >= 8 ? y - 1 : y;
        const on = this.signal(x, y0, z) > 0 || this.signal(x, y0 + 1, z) > 0;
        const e = this.edge(posKey(x, y0, z), on);
        if (e) sim.toggleDoor(x, y0, z, e === 1);
        break;
      }
      case 'gate':
      case 'falltuer': {
        const e = this.edge(posKey(x, y, z), this.signal(x, y, z) > 0);
        if (e) sim.toggleFlap(x, y, z, e === 1);
        break;
      }
      default:
        if (id === BLAST_BARREL && this.signal(x, y, z) > 0) {
          sim.setBlock(x, y, z, AIR);
          sim.objects.barrel(x, y, z, 70);
        }
    }
  }

  /** 1 = Signal kam gerade, −1 = Signal ging gerade weg, 0 = unverändert. */
  private edge(k: number, on: boolean): -1 | 0 | 1 {
    if (on === this.lit.has(k)) return 0;
    if (on) this.lit.add(k);
    else this.lit.delete(k);
    return on ? 1 : -1;
  }

  // -------------------------------------------------------------------------
  // Termine
  // -------------------------------------------------------------------------

  tick(): void {
    const { sim } = this;
    const now = sim.tickCount;
    const list = this.due.get(now);
    if (list) {
      this.due.delete(now);
      list.forEach((k, i) => {
        this.waiting.delete(k);
        const [x, y, z] = keyPos(k);
        if (i < PER_TICK) this.fire(x, y, z);
        else this.plan(x, y, z, 1);
      });
    }
    this.tickPlates();
    if (now % 8 === 0) for (const k of this.hoppers) this.tickHopper(k);
    if (now % 20 !== 0) return;
    for (const k of this.suns) this.tickSun(k);
    if (this.frozen.size) {
      const again = [...this.frozen].slice(0, 300);
      for (const k of again) {
        const [x, y, z] = keyPos(k);
        const id = this.get(x, y, z);
        this.frozen.delete(k);
        if (id < 0 || !sim.world.hasColumn(x >> 4, z >> 4)) continue; // selbst entladen: kommt beim Laden wieder
        if (isWire(id)) this.network([k]);
        else if (defs[id].kind === 'klangstein' || defs[id].kind === 'spieldose') this.edge(k, this.signal(x, y, z) > 0); // nach dem Laden stumm
        else this.notify(x, y, z);
      }
    }
  }

  private fire(x: number, y: number, z: number): void {
    const id = this.get(x, y, z);
    if (id <= 0) return;
    const { sim } = this;
    const d = defs[id];
    const s = d.state;
    const set = (state: number): void => sim.setBlock(x, y, z, stateOf(d.base, state));
    const click = (pitch: number): void => sim.sound('click', x + 0.5, y + 0.5, z + 0.5, undefined, pitch);
    switch (d.kind) {
      case 'taster':
        if (s >= 5) {
          set(s - 5);
          click(0);
        }
        break;
      case 'platte':
        if (!s) break;
        if (this.occupied(x, y, z, d.base === WOOD_PLATE[0])) this.plan(x, y, z, 10);
        else {
          set(0);
          click(0);
        }
        break;
      case 'horchstein':
        if (s) set(0);
        break;
      case 'meldeschiene':
        if (s < 6) break;
        if (sim.vehicles.cartAt(x, y, z)) this.plan(x, y, z, 6);
        else {
          set(s - 6);
          click(0);
        }
        break;
      case 'merker':
        if (s < 6) {
          set(s + 6);
          this.plan(x, y, z, 2);
        } else set(s - 6);
        break;
      case 'glimmlampe':
        if (s && !this.atEdge(x, y, z) && this.signal(x, y, z) === 0) set(0);
        break;
      case 'glimmfackel': {
        if (this.atEdge(x, y, z)) break;
        const want = this.from(x, y, z, mount(d)) === 0;
        if (want === s < 5) break;
        if (want) {
          // Brennt durch, wenn sie zu schnell flackert
          const k = posKey(x, y, z);
          const recent = (this.flips.get(k) ?? []).filter((t) => sim.tickCount - t < 60);
          if (recent.length >= 8) {
            this.flips.set(k, []);
            sim.sound('fizz', x + 0.5, y + 0.5, z + 0.5);
            sim.particles('smoke', x + 0.5, y + 0.7, z + 0.5, 4);
            this.plan(x, y, z, 160);
            break;
          }
          recent.push(sim.tickCount);
          this.flips.set(k, recent);
        }
        set(want ? s - 5 : s + 5);
        break;
      }
      case 'verzoegerer': {
        if (this.atEdge(x, y, z)) break;
        const input = this.from(x, y, z, OPPOSITE[s & 3]) > 0;
        if (s >= 16) {
          if (!input) set(s - 16);
        } else {
          set(s + 16);
          // Auch kurze Impulse kommen in voller Länge an
          if (!input) this.plan(x, y, z, 2 * (((s >> 2) & 3) + 1));
        }
        break;
      }
      case 'stoesser': {
        if (this.atEdge(x, y, z)) break;
        const on = this.signal(x, y, z, s % 6) > 0;
        if (on && s < 6) this.extend(x, y, z, d);
        else if (!on && s >= 6) this.retract(x, y, z, d);
        break;
      }
      case 'werfer':
        this.dispense(x, y, z, s % 6);
        break;
      default:
        this.notify(x, y, z);
    }
  }

  // -------------------------------------------------------------------------
  // Druckplatten
  // -------------------------------------------------------------------------

  private occupied(x: number, y: number, z: number, itemsToo: boolean): boolean {
    const box = new AABB(x + 0.06, y, z + 0.06, x + 0.94, y + 0.25, z + 0.94);
    for (const p of this.sim.players.values()) if (!p.dead && box.intersects(AABB.fromFeet(p.x, p.y, p.z, 0.3, 1.8))) return true;
    for (const m of this.sim.mobs.list.values()) if (m.dying === 0 && box.intersects(m.box())) return true;
    if (itemsToo) for (const e of this.sim.items.values()) if (box.intersects(new AABB(e.x - 0.12, e.y, e.z - 0.12, e.x + 0.12, e.y + 0.25, e.z + 0.12))) return true;
    return false;
  }

  private tickPlates(): void {
    const { sim } = this;
    const step = (px: number, py: number, pz: number, item: boolean): void => {
      const [x, y, z] = [Math.floor(px), Math.floor(py + 0.02), Math.floor(pz)];
      const id = sim.world.getBlock(x, y, z);
      const d = defs[id];
      if (d.kind !== 'platte' || d.state || (item && d.base !== WOOD_PLATE[0])) return;
      sim.setBlock(x, y, z, stateOf(d.base, 1));
      sim.sound('click', x + 0.5, y + 0.1, z + 0.5, undefined, 1);
      this.plan(x, y, z, 20);
    };
    for (const p of sim.players.values()) if (!p.dead) step(p.x, p.y, p.z, false);
    for (const m of sim.mobs.list.values()) if (m.dying === 0) step(m.x, m.y, m.z, false);
    if (sim.tickCount % 5 === 0) for (const e of sim.items.values()) step(e.x, e.y, e.z, true);
  }

  /** Ein Geräusch erreicht die Horchsteine im Umkreis (höchstens acht Blöcke). */
  hear(x: number, y: number, z: number, radius: number): void {
    for (const k of this.ears) {
      const [ex, ey, ez] = keyPos(k);
      const id = this.get(ex, ey, ez);
      if (id < 0) continue;
      if (defs[id].kind !== 'horchstein') {
        this.ears.delete(k);
        continue;
      }
      if (defs[id].state || Math.hypot(ex + 0.5 - x, ey + 0.5 - y, ez + 0.5 - z) > Math.min(8, radius) || this.waiting.has(k)) continue;
      this.sim.setBlock(ex, ey, ez, stateOf(defs[id].base, 1));
      this.sim.particles('note', ex + 0.5, ey + 0.8, ez + 0.5, 1);
      this.plan(ex, ey, ez, 16);
    }
  }

  /** Eine Lore rollt über eine Meldeschiene. */
  press(x: number, y: number, z: number): void {
    const d = defs[this.get(x, y, z)];
    if (d?.kind !== 'meldeschiene' || d.state >= 6) return;
    this.sim.setBlock(x, y, z, stateOf(d.base, d.state + 6));
    this.sim.sound('click', x + 0.5, y + 0.1, z + 0.5, undefined, 1);
    this.plan(x, y, z, 12);
  }

  // -------------------------------------------------------------------------
  // Benutzen (Rechtsklick)
  // -------------------------------------------------------------------------

  /** Gibt true zurück, wenn der Block auf den Klick reagiert hat. */
  use(p: PlayerState, x: number, y: number, z: number, d: BlockDef): boolean {
    const { sim } = this;
    const s = d.state;
    const set = (state: number): void => sim.setBlock(x, y, z, stateOf(d.base, state));
    switch (d.kind) {
      case 'hebel':
        set(s >= 6 ? s - 6 : s + 6);
        sim.sound('click', x + 0.5, y + 0.5, z + 0.5, undefined, s >= 6 ? 0 : 1);
        return true;
      case 'taster':
        if (s < 5) {
          set(s + 5);
          sim.sound('click', x + 0.5, y + 0.5, z + 0.5, undefined, 1);
          this.plan(x, y, z, d.base === WOOD_BUTTON[0] ? 30 : 20);
        }
        return true;
      case 'verzoegerer':
        sim.setBlock(x, y, z, stateOf(d.base, (s & 19) | ((((s >> 2) & 3) + 1) & 3) * 4));
        sim.sound('click', x + 0.5, y + 0.5, z + 0.5, undefined, 0.5);
        return true;
      case 'klangstein': {
        const pitch = p.sneaking ? s : (s + 1) % 25;
        if (pitch !== s) sim.swapState(x, y, z, stateOf(d.base, pitch));
        this.playNote(x, y, z, pitch);
        return true;
      }
      case 'sonnenauge':
        set((s & 15) + (s >= 16 ? 0 : 16));
        this.tickSun(posKey(x, y, z));
        sim.sound('click', x + 0.5, y + 0.5, z + 0.5, undefined, 0.5);
        return true;
      case 'falltuer':
        if (!d.interactive) return false;
        sim.toggleFlap(x, y, z);
        return true;
      default:
        return false;
    }
  }

  /** Klangfarbe nach dem Block darunter; `block` im Ereignis trägt dessen ID, `pitch` die Tonhöhe. */
  private playNote(x: number, y: number, z: number, pitch: number): void {
    if (IS_OPAQUE[this.get(x, y + 1, z)]) return;
    this.sim.sound('note', x + 0.5, y + 0.5, z + 0.5, Math.max(0, this.get(x, y - 1, z)), pitch);
    this.sim.particles('note', x + 0.5, y + 1.15, z + 0.5, 1, pitch);
  }

  private tickSun(k: number): void {
    const { sim } = this;
    const [x, y, z] = keyPos(k);
    const id = this.get(x, y, z);
    if (id < 0) return;
    const d = defs[id];
    if (d.kind !== 'sonnenauge') {
      this.suns.delete(k);
      return;
    }
    const sky = sim.world.getLight(x, y, z) >> 4;
    const day = Math.max(0, Math.min(15, sky - sim.darkness()));
    const level = d.state >= 16 ? 15 - day : day;
    if (level !== (d.state & 15)) sim.setBlock(x, y, z, stateOf(d.base, (d.state & 16) | level));
  }

  // -------------------------------------------------------------------------
  // Stösser
  // -------------------------------------------------------------------------

  private extend(x: number, y: number, z: number, d: BlockDef): void {
    const { sim } = this;
    const dir = d.state % 6;
    const line: { x: number; y: number; z: number; id: number }[] = [];
    for (let i = 1; ; i++) {
      const [a, b, c] = [x + DIR_X[dir] * i, y + DIR_Y[dir] * i, z + DIR_Z[dir] * i];
      if (b < 0 || b >= WORLD_HEIGHT) return;
      const id = this.get(a, b, c);
      if (id < 0) return;
      const r = pushReaction(id);
      if (r === 'leer') break;
      if (r === 'bricht') {
        sim.breakNaturally(a, b, c, id);
        break;
      }
      if (r === 'fest' || line.length >= MAX_PUSH) return;
      line.push({ x: a, y: b, z: c, id });
    }
    const touched: [number, number, number][] = [];
    sim.placing = true;
    for (let i = line.length - 1; i >= 0; i--) {
      const l = line[i];
      const to: [number, number, number] = [l.x + DIR_X[dir], l.y + DIR_Y[dir], l.z + DIR_Z[dir]];
      this.shove(to[0], to[1], to[2], dir);
      sim.setBlock(to[0], to[1], to[2], l.id);
      touched.push(to);
    }
    const head: [number, number, number] = [x + DIR_X[dir], y + DIR_Y[dir], z + DIR_Z[dir]];
    this.shove(head[0], head[1], head[2], dir);
    sim.setBlock(head[0], head[1], head[2], PISTON_HEAD[dir + (d.base === STICKY_PISTON[0] ? 6 : 0)]);
    sim.setBlock(x, y, z, stateOf(d.base, dir + 6));
    sim.placing = false;
    for (const t of [...touched, head, [x, y, z] as const]) sim.afterChange(t[0], t[1], t[2]);
    sim.sound('piston', x + 0.5, y + 0.5, z + 0.5, undefined, 1);
    if (line.length) for (const p of sim.players.values()) if (Math.hypot(p.x - x, p.y - y, p.z - z) < 16) sim.goal(p, 'stoesser');
  }

  private retract(x: number, y: number, z: number, d: BlockDef): void {
    const { sim } = this;
    const dir = d.state % 6;
    const at = (i: number): [number, number, number] => [x + DIR_X[dir] * i, y + DIR_Y[dir] * i, z + DIR_Z[dir] * i];
    const head = at(1);
    sim.placing = true;
    if (defs[this.get(...head)]?.kind === 'stoesserkopf') sim.setBlock(head[0], head[1], head[2], AIR);
    sim.setBlock(x, y, z, stateOf(d.base, dir));
    const touched: [number, number, number][] = [head, [x, y, z]];
    if (d.base === STICKY_PISTON[0]) {
      const pull = at(2);
      const id = this.get(...pull);
      if (id > 0 && pushReaction(id) === 'schiebt' && this.get(...head) === AIR) {
        sim.setBlock(pull[0], pull[1], pull[2], AIR);
        sim.setBlock(head[0], head[1], head[2], id);
        touched.push(pull);
      }
    }
    sim.placing = false;
    for (const t of touched) sim.afterChange(t[0], t[1], t[2]);
    sim.sound('piston', x + 0.5, y + 0.5, z + 0.5, undefined, 0);
  }

  /** Schiebt Spieler, Kreaturen und Items aus einer Zelle, in die gleich ein Block kommt. */
  private shove(x: number, y: number, z: number, dir: number): void {
    const { sim } = this;
    const cell = new AABB(x, y, z, x + 1, y + 1, z + 1);
    /** Kleinste Verschiebung entlang der Richtung, bis der Körper frei ist. */
    const out = (b: AABB): [number, number, number] => {
      const e = 0.01;
      switch (dir) {
        case 0:
          return [0, 0, cell.minZ - b.maxZ - e];
        case 1:
          return [cell.maxX - b.minX + e, 0, 0];
        case 2:
          return [0, 0, cell.maxZ - b.minZ + e];
        case 3:
          return [cell.minX - b.maxX - e, 0, 0];
        case 4:
          return [0, cell.maxY - b.minY + e, 0];
        default:
          return [0, cell.minY - b.maxY - e, 0];
      }
    };
    for (const m of sim.mobs.list.values()) {
      const b = m.box();
      if (!cell.intersects(b)) continue;
      const [dx, dy, dz] = out(b);
      m.x += dx;
      m.y += dy;
      m.z += dz;
    }
    for (const e of sim.items.values()) {
      const b = new AABB(e.x - 0.12, e.y, e.z - 0.12, e.x + 0.12, e.y + 0.25, e.z + 0.12);
      if (!cell.intersects(b)) continue;
      const [dx, dy, dz] = out(b);
      e.x += dx;
      e.y += dy;
      e.z += dz;
      e.vy += dir === 4 ? 0.2 : 0;
    }
    for (const p of sim.players.values()) {
      const b = AABB.fromFeet(p.x, p.y, p.z, 0.3, 1.8);
      if (p.dead || !cell.intersects(b)) continue;
      const [dx, dy, dz] = out(b);
      p.x += dx;
      p.y += dy;
      p.z += dz;
      sim.emit({ t: 'teleport', x: p.x, y: p.y, z: p.z }, p.id);
    }
  }

  // -------------------------------------------------------------------------
  // Werfer und Trichter
  // -------------------------------------------------------------------------

  private dispense(x: number, y: number, z: number, dir: number): void {
    const { sim } = this;
    const be = sim.getBlockEntity(x, y, z) ?? sim.ensureBlockEntity(x, y, z, this.get(x, y, z));
    if (!be) return;
    const c = be.container;
    const full = c.slots.flatMap((s, i) => (s ? [i] : []));
    if (!full.length) {
      sim.sound('click', x + 0.5, y + 0.5, z + 0.5, undefined, 1.5);
      return;
    }
    const slot = full[sim.rand(full.length)];
    const stack = c.slots[slot]!;
    const [tx, ty, tz] = [x + DIR_X[dir], y + DIR_Y[dir], z + DIR_Z[dir]];
    const target = this.get(tx, ty, tz);
    const [mx, my, mz] = [x + 0.5 + DIR_X[dir] * 0.75, y + 0.5 + DIR_Y[dir] * 0.75, z + 0.5 + DIR_Z[dir] * 0.75];
    const useUp = (): void => {
      if (--stack.count <= 0) c.slots[slot] = null;
    };
    const free = target >= 0 && getBlock(target).replaceable;
    let done = true;
    switch (stack.id) {
      case ARROW:
      case EGG:
        sim.objects.launch(stack.id === ARROW ? 'pfeil' : 'ei', mx, my, mz, dir);
        useUp();
        break;
      case WATER_BUCKET:
      case LAVA_BUCKET:
        if (free) {
          sim.setBlock(tx, ty, tz, stack.id === WATER_BUCKET ? WATER : LAVA);
          c.slots[slot] = { id: BUCKET, count: 1 };
        } else done = false;
        break;
      case BUCKET: {
        const filled = target === WATER ? WATER_BUCKET : target === LAVA ? LAVA_BUCKET : 0;
        if (!filled) {
          done = false;
          break;
        }
        sim.setBlock(tx, ty, tz, AIR);
        useUp();
        const rest = c.add({ id: filled, count: 1 });
        if (rest) sim.spawnItem(rest, mx, my - 0.2, mz);
        break;
      }
      case BLAST_BARREL:
        if (free) {
          sim.objects.barrel(tx, ty, tz, 60);
          useUp();
        } else done = false;
        break;
      case FIRE_STEEL:
        if (target === BLAST_BARREL) {
          sim.setBlock(tx, ty, tz, AIR);
          sim.objects.barrel(tx, ty, tz, 70);
          stack.damage = (stack.damage ?? 0) + 1;
          if (stack.damage >= 64) c.slots[slot] = null;
        } else done = false;
        break;
      case COMPOST:
        done = fertilize(sim, tx, ty, tz) || fertilize(sim, tx, ty - 1, tz);
        if (done) useUp();
        break;
      default:
        done = false;
    }
    if (!done) {
      const one: ItemStack = { ...stack, count: 1 };
      useUp();
      const e = sim.spawnItem(one, mx, my - 0.15, mz, false);
      e.vx = DIR_X[dir] * 0.25 + (sim.random() - 0.5) * 0.05;
      e.vy = DIR_Y[dir] * 0.25 + 0.08;
      e.vz = DIR_Z[dir] * 0.25 + (sim.random() - 0.5) * 0.05;
    }
    sim.sound('dispense', x + 0.5, y + 0.5, z + 0.5);
    sim.particles('smoke', mx, my, mz, 3);
    this.touched(x, y, z);
  }

  /** Inhalt eines Behälters hat sich geändert: speichern und offene Fenster auffrischen. */
  private touched(x: number, y: number, z: number): void {
    const col = this.sim.world.getColumn(x >> 4, z >> 4);
    if (col) col.modified = true;
    for (const p of this.sim.players.values()) {
      const w = p.window?.pos;
      if (w && w.x === x && w.y === y && w.z === z) this.sim.windows.send(p);
    }
  }

  private tickHopper(k: number): void {
    const [x, y, z] = keyPos(k);
    const id = this.get(x, y, z);
    if (id < 0) return;
    const d = defs[id];
    if (d.kind !== 'trichter') {
      this.hoppers.delete(k);
      return;
    }
    if (d.state >= 5) return;
    const { sim } = this;
    const own = sim.getBlockEntity(x, y, z) ?? sim.ensureBlockEntity(x, y, z, id);
    if (!own) return;
    let moved = false;
    // Ausgeben: ein Item in den Behälter, auf den der Trichter zeigt
    const dir = d.state === 0 ? 5 : d.state - 1;
    const [ox, oy, oz] = [x + DIR_X[dir], y + DIR_Y[dir], z + DIR_Z[dir]];
    const slot = own.container.slots.findIndex(Boolean);
    if (slot >= 0 && this.insert(ox, oy, oz, dir, own.container.slots[slot]!)) {
      const s = own.container.slots[slot]!;
      if (--s.count <= 0) own.container.slots[slot] = null;
      this.touched(ox, oy, oz);
      moved = true;
    }
    // Einsaugen: aus dem Behälter darüber oder herumliegende Items
    const got = this.extract(x, y + 1, z, (one) => own.container.fits(one));
    if (got) {
      own.container.add(got);
      this.touched(x, y + 1, z);
      moved = true;
    } else if (!IS_OPAQUE[this.get(x, y + 1, z)] && !blockEntityTypeFor(this.get(x, y + 1, z))) {
      for (const e of sim.items.values()) {
        if (Math.abs(e.x - x - 0.5) > 0.6 || Math.abs(e.z - z - 0.5) > 0.6 || e.y < y + 0.5 || e.y > y + 1.9 || e.item.id === XP_ORB) continue;
        const rest = own.container.add({ ...e.item });
        if (rest && rest.count === e.item.count) continue;
        if (rest) e.item = rest;
        else sim.items.delete(e.id);
        sim.itemManager.dirty = true;
        moved = true;
        break;
      }
    }
    if (moved) this.touched(x, y, z);
  }

  /** Legt ein einzelnes Item in den Behälter an dieser Stelle; `dir` = Richtung, aus der es kommt. */
  private insert(x: number, y: number, z: number, dir: number, stack: ItemStack): boolean {
    const id = this.get(x, y, z);
    if (id <= 0 || !blockEntityTypeFor(id)) return false;
    const be = this.sim.getBlockEntity(x, y, z) ?? this.sim.ensureBlockEntity(x, y, z, id);
    if (!be) return false;
    const one: ItemStack = { ...stack, count: 1 };
    if (be.type === 'tafel' || isExhibit(be.type)) return false;
    if (be.type === 'kessel') {
      // Von oben Pflanze und Zutat, von der Seite Brennstoff und Flaschen
      const c = be.container;
      if (dir === 5) return BREW_PLANTS.has(one.id) ? c.addTo(0, one) : isAgent(one.id) && c.addTo(1, one);
      if (isBottle(one.id)) {
        const free = [3, 4, 5].find((k) => !c.slots[k]);
        return free !== undefined && c.addTo(free, one);
      }
      return fuelTicks(one.id) > 0 && c.addTo(2, one);
    }
    if (be.type !== 'furnace') return be.container.add(one) === null;
    // Schmelze: von oben kommt das Schmelzgut, von der Seite der Brennstoff
    const i = dir === 5 ? 0 : 1;
    if (i === 0 ? !smeltResult(one.id) : fuelTicks(one.id) <= 0) return false;
    return be.container.addTo(i, one);
  }

  private extract(x: number, y: number, z: number, fits: (one: ItemStack) => boolean): ItemStack | null {
    const id = this.get(x, y, z);
    if (id <= 0 || !blockEntityTypeFor(id)) return null;
    const be = this.sim.getBlockEntity(x, y, z);
    if (!be || isExhibit(be.type)) return null;
    const slots = be.container.slots;
    for (let i = be.type === 'furnace' ? 2 : be.type === 'kessel' ? 3 : 0; i < slots.length; i++) {
      const s = slots[i];
      if (!s || (be.type === 'kessel' && !getItem(s.id)?.elixir)) continue;
      const one: ItemStack = { ...s, count: 1 };
      if (!fits(one)) continue;
      if (--s.count <= 0) slots[i] = null;
      return one;
    }
    return null;
  }

  // -------------------------------------------------------------------------
  // Laden
  // -------------------------------------------------------------------------

  /** Merkt sich Maschinen einer neu geladenen Spalte und plant offene Termine neu ein. */
  scan(col: ChunkColumn): void {
    for (let sy = 0; sy < 16; sy++) {
      const s = col.blocks[sy];
      if (!s) continue;
      for (let i = 0; i < 4096; i++) {
        const id = s[i];
        if (!AWARE[id]) continue;
        const [x, y, z] = [col.cx * 16 + (i & 15), sy * 16 + (i >> 8), col.cz * 16 + ((i >> 4) & 15)];
        this.track(x, y, z, id);
        const d = defs[id];
        const open = d.kind === 'taster' ? d.state >= 5 : d.kind === 'platte' || d.kind === 'horchstein' ? d.state > 0 : d.kind === 'merker' || d.kind === 'meldeschiene' ? d.state >= 6 : ['glimmfackel', 'verzoegerer', 'stoesser', 'glimmlampe'].includes(d.kind);
        if (open) this.plan(x, y, z, 5 + (i % 10));
        // Offene Türen und Tore hatten vermutlich ein Signal: nicht als neue Flanke werten
        if ((d.kind === 'door' && d.state < 8) || d.kind === 'gate' || d.kind === 'falltuer' || d.kind === 'klangstein' || d.kind === 'spieldose') this.frozen.add(posKey(x, y, z));
      }
    }
  }

  /** Trichter und Sonnenaugen arbeiten von selbst. */
  track(x: number, y: number, z: number, id: number): void {
    const kind = defs[id]?.kind;
    if (kind === 'trichter') this.hoppers.add(posKey(x, y, z));
    else if (kind === 'sonnenauge') this.suns.add(posKey(x, y, z));
    else if (kind === 'horchstein') this.ears.add(posKey(x, y, z));
  }

  /** Nur für Tests: läuft noch etwas? */
  get busy(): boolean {
    return this.waiting.size > 0;
  }
}
