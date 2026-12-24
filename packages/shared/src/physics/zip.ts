/** Seilrutsche: Verlauf des gespannten Seils und die Fahrt daran. */
import { defs } from '../registry/blocks';
import { FDX, FDZ } from '../sim/placement';
import type { World } from '../world/World';
import { AABB } from './aabb';
import { collides } from './move';

export type Point = readonly [number, number, number];

/** Längste und kürzeste Strecke zwischen zwei Rollen. */
export const ZIP_MAX = 72;
export const ZIP_MIN = 3;
/** So tief hängen die Füsse unter dem Seil. */
export const ZIP_HANG = 2.1;
/** Kniet an Hindernissen: so weit lassen sich die Beine anziehen. */
const TUCK = 1.15;
/** Beim Ein- und Aussteigen (so nah an einer Rolle) läuft man notfalls über die Plattform mit, bis das Seil trägt. */
const BOARDING = { near: 3.6, tuck: 2.5 };
const GRAVITY = 0.05;
const DRAG = 0.986;
const MAX_SPEED = 1.15;
/** Tempo, mit dem man sich von Hand vorwärts zieht. */
const HAUL = 0.13;

/** Befestigungspunkt des Seils an einer Rolle (Zustand 0 = Boden, 1–4 = Wand, 5 = Decke). */
export function ropeEnd(id: number, x: number, y: number, z: number): Point {
  const s = defs[id]?.state ?? 0;
  if (s === 0) return [x + 0.5, y + 0.84, z + 0.5];
  if (s === 5) return [x + 0.5, y + 0.2, z + 0.5];
  return [x + 0.5 + FDX[s - 1] * 0.12, y + 0.55, z + 0.5 + FDZ[s - 1] * 0.12];
}

const span = (a: Point, b: Point): number => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);

/** Punkt auf dem durchhängenden Seil, `t` von 0 bis 1. */
export function ropePoint(a: Point, b: Point, t: number): [number, number, number] {
  const sag = Math.min(2.6, span(a, b) * 0.04);
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 4 * sag * t * (1 - t), a[2] + (b[2] - a[2]) * t];
}

/** Ist die Strecke frei? Gibt den ersten festen Block im Weg zurück. */
export function ropeBlocked(world: World, a: Point, b: Point): Point | null {
  const n = Math.ceil(span(a, b) / 0.2);
  for (let i = 0; i <= n; i++) {
    const [x, y, z] = ropePoint(a, b, i / n);
    // Die Rollen selbst und der Block, an dem sie hängen, zählen nicht
    if (Math.min(i, n - i) * 0.2 < 0.9) continue;
    if (defs[world.getBlock(Math.floor(x), Math.floor(y), Math.floor(z))]?.solid) return [Math.floor(x), Math.floor(y), Math.floor(z)];
  }
  return null;
}

export class ZipBody {
  /** Lage auf dem Seil (0 = Start) und Tempo in Blöcken pro Tick. */
  t = 0;
  v = 0.16;
  readonly length: number;

  constructor(
    readonly from: Point,
    readonly to: Point,
    speed = 0.16,
  ) {
    this.v = speed;
    this.length = Math.max(0.1, span(from, to));
  }

  /** Füsse des Fahrenden; an Hindernissen zieht er die Beine an. null = kein Platz. */
  feet(world: World): [number, number, number] | null {
    const [x, y, z] = ropePoint(this.from, this.to, this.t);
    const tuck = Math.min(this.t, 1 - this.t) * this.length < BOARDING.near ? BOARDING.tuck : TUCK;
    for (let up = 0; up <= tuck; up += 0.07) if (!collides(world, AABB.fromFeet(x, y - ZIP_HANG + up, z, 0.3, Math.max(0.35, 1.75 - up)))) return [x, y - ZIP_HANG + up, z];
    return null;
  }

  /** Gefälle in Fahrtrichtung (positiv = bergab). */
  slope(): number {
    const e = 0.01;
    const a = ropePoint(this.from, this.to, Math.max(0, this.t - e));
    const b = ropePoint(this.from, this.to, Math.min(1, this.t + e));
    return (a[1] - b[1]) / Math.max(1e-4, span(a, b));
  }

  /** Ein Tick. `push` −1 bis 1 = mit den Händen ziehen. Gibt an, ob ein Ende erreicht oder angestossen wurde. */
  tick(world: World, push: number): 'ziel' | 'start' | 'wand' | null {
    this.v += this.slope() * GRAVITY;
    this.v *= DRAG;
    if (push > 0 && this.v < HAUL) this.v = Math.min(HAUL, this.v + 0.03);
    if (push < 0) this.v = this.v > 0.06 ? this.v * 0.9 : Math.max(-HAUL, this.v - 0.03);
    this.v = Math.max(-MAX_SPEED, Math.min(MAX_SPEED, this.v));
    const old = this.t;
    this.t = Math.max(0, Math.min(1, this.t + this.v / this.length));
    if (!this.feet(world)) {
      this.t = old;
      return 'wand';
    }
    if (this.t >= 1) return 'ziel';
    return this.t <= 0 && this.v < 0 ? 'start' : null;
  }

  /** Fahrtrichtung waagrecht (Einheitsvektor). */
  dir(): [number, number] {
    const l = Math.hypot(this.to[0] - this.from[0], this.to[2] - this.from[2]) || 1;
    return [(this.to[0] - this.from[0]) / l, (this.to[2] - this.from[2]) / l];
  }
}

/** Verbindung, an der es hinter einer Rolle etwa geradeaus weitergeht (null = Endstation). */
export function onward(world: World, at: Point, from: Point): [number, number, number] | null {
  const be = world.getColumn(at[0] >> 4, at[2] >> 4)?.blockEntities.get((at[1] << 8) | ((at[2] & 15) << 4) | (at[0] & 15));
  if (be?.type !== 'seilrolle') return null;
  const [dx, dz] = [at[0] - from[0], at[2] - from[2]];
  const l = Math.hypot(dx, dz) || 1;
  let best: [number, number, number] | null = null;
  let straight = 0.35;
  for (const k of be.links) {
    if (k[0] === from[0] && k[1] === from[1] && k[2] === from[2]) continue;
    const [ex, ez] = [k[0] - at[0], k[2] - at[2]];
    const c = (ex * dx + ez * dz) / (l * (Math.hypot(ex, ez) || 1));
    if (c > straight) [best, straight] = [k, c];
  }
  return best;
}
