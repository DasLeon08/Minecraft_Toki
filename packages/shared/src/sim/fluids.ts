/**
 * Fliessende Flüssigkeiten mit geplanten Updates. Stufen sind eigene Block-IDs:
 * Quelle (0), fliessend (1 …), fallend (8). Wasser und Lava nutzen dieselbe Logik.
 */
import { WORLD_HEIGHT } from '../constants';
import { AIR, FLUID_KIND, getBlock, IS_SOLID, LAVA, LAVA_FALLING, LAVA_LEVEL, LAVA_LEVELS, Shape, WATER, WATER_FALLING, WATER_FLOW, WATER_LEVEL } from '../registry/blocks';
import type { World } from '../world/World';

export const WATER_DELAY = 5;
export const LAVA_DELAY = 25;
const MAX_UPDATES_PER_TICK = 1500;

const DX = [1, -1, 0, 0];
const DZ = [0, 0, 1, -1];

export function posKey(x: number, y: number, z: number): number {
  return ((x + 0x100000) * 0x200000 + (z + 0x100000)) * 256 + y;
}

export function keyPos(k: number): [number, number, number] {
  const y = k % 256;
  const rest = (k - y) / 256;
  const z = (rest % 0x200000) - 0x100000;
  const x = Math.floor(rest / 0x200000) - 0x100000;
  return [x, y, z];
}

export interface FluidType {
  /** 1 = Wasser, 2 = Lava (siehe FLUID_KIND). */
  kind: 1 | 2;
  source: number;
  falling: number;
  /** Fliessende Stufen, Index = Stufe (1 … max). */
  flow: readonly number[];
  max: number;
  levels: Uint8Array;
  delay: number;
  /** Zwei Quellen erzeugen eine dritte. */
  infinite: boolean;
}

export const WATER_TYPE: FluidType = { kind: 1, source: WATER, falling: WATER_FALLING, flow: WATER_FLOW, max: 7, levels: WATER_LEVEL, delay: WATER_DELAY, infinite: true };
export const LAVA_TYPE: FluidType = { kind: 2, source: LAVA, falling: LAVA_FALLING, flow: LAVA_LEVELS, max: 3, levels: LAVA_LEVEL, delay: LAVA_DELAY, infinite: false };

/** Kann eine Flüssigkeit in diesen Block fliessen (Luft oder weiche Pflanzen)? */
function canFlowInto(id: number): boolean {
  if (id === AIR) return true;
  if (id < 0 || FLUID_KIND[id] !== 0 || IS_SOLID[id]) return false;
  const d = getBlock(id);
  return d.shape === Shape.Cross || d.shape === Shape.Torch || d.shape === Shape.Crop || d.replaceable;
}

export class FluidSim {
  private readonly scheduled = new Map<number, number>();
  private readonly is = (id: number): boolean => id >= 0 && FLUID_KIND[id] === this.type.kind;

  constructor(
    private readonly world: World,
    private readonly setBlock: (x: number, y: number, z: number, id: number) => void,
    private readonly type: FluidType = WATER_TYPE,
  ) {}

  get pending(): number {
    return this.scheduled.size;
  }

  schedule(x: number, y: number, z: number, now: number, delay = this.type.delay): void {
    if (y < 0 || y >= WORLD_HEIGHT) return;
    const k = posKey(x, y, z);
    const due = now + delay;
    const cur = this.scheduled.get(k);
    if (cur === undefined || cur > due) this.scheduled.set(k, due);
  }

  /** Plant Updates für eine geänderte Position und angrenzende Flüssigkeit. */
  onBlockChanged(x: number, y: number, z: number, now: number): void {
    const get = (a: number, b: number, c: number): number => this.world.getBlock(a, b, c);
    if (this.is(get(x, y, z))) this.schedule(x, y, z, now);
    const n: [number, number, number][] = [
      [x + 1, y, z],
      [x - 1, y, z],
      [x, y + 1, z],
      [x, y - 1, z],
      [x, y, z + 1],
      [x, y, z - 1],
    ];
    for (const [a, b, c] of n) if (this.is(get(a, b, c))) this.schedule(a, b, c, now);
  }

  tick(now: number): void {
    if (this.scheduled.size === 0) return;
    const due: number[] = [];
    for (const [k, t] of this.scheduled) {
      if (t <= now) {
        due.push(k);
        if (due.length >= MAX_UPDATES_PER_TICK) break;
      }
    }
    for (const k of due) {
      this.scheduled.delete(k);
      const [x, y, z] = keyPos(k);
      this.update(x, y, z);
    }
  }

  private get(x: number, y: number, z: number): number {
    if (y < 0) return -1;
    if (y >= WORLD_HEIGHT) return AIR;
    return this.world.getBlockOrUnloaded(x, y, z);
  }

  private update(x: number, y: number, z: number): void {
    const { source, falling, flow, max, levels, infinite } = this.type;
    const id = this.get(x, y, z);
    if (!this.is(id)) return;
    const level = levels[id];

    if (level !== 0) {
      // Fliessend/fallend: Zustand aus der Umgebung bestimmen
      let target: number;
      if (this.is(this.get(x, y + 1, z))) target = falling;
      else {
        let best = 99;
        let sources = 0;
        for (let d = 0; d < 4; d++) {
          const n = this.get(x + DX[d], y, z + DZ[d]);
          if (!this.is(n)) continue;
          const nl = levels[n];
          if (nl === 0) sources++;
          best = Math.min(best, nl === 8 ? 0 : nl);
        }
        const below = this.get(x, y - 1, z);
        const belowFirm = below >= 0 && (IS_SOLID[below] === 1 || (this.is(below) && levels[below] === 0));
        if (infinite && sources >= 2 && belowFirm) target = source;
        else if (best + 1 <= max) target = flow[best + 1];
        else target = AIR;
      }
      if (target !== id) {
        this.setBlock(x, y, z, target);
        return;
      }
    }

    // Ausbreiten: zuerst nach unten
    const below = this.get(x, y - 1, z);
    let canDown = false;
    if (y > 0 && below >= 0) {
      if (canFlowInto(below)) {
        this.setBlock(x, y - 1, z, falling);
        canDown = true;
      } else if (this.is(below)) {
        if (levels[below] !== 0 && levels[below] !== 8) this.setBlock(x, y - 1, z, falling);
        canDown = true;
      }
    }
    if (this.is(below) || (canDown && level !== 0)) return;
    const next = level === 0 || level === 8 ? 1 : level + 1;
    if (next > max) return;
    for (let d = 0; d < 4; d++) {
      const nx = x + DX[d];
      const nz = z + DZ[d];
      const n = this.get(nx, y, nz);
      if (n < 0) continue;
      if (canFlowInto(n) || (this.is(n) && levels[n] !== 0 && levels[n] !== 8 && levels[n] > next)) this.setBlock(nx, y, nz, flow[next]);
    }
  }
}
