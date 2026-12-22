/**
 * Fahrverhalten des Kahns. Der Client rechnet damit, wenn er selbst rudert (sofortige Reaktion),
 * die Simulation, wenn der Kahn leer treibt.
 */
import { FLUID_HEIGHT, FLUID_KIND } from '../registry/blocks';
import type { World } from '../world/World';
import { AABB } from './aabb';
import { moveBox } from './move';

export const BOAT_HALF_WIDTH = 0.65;
export const BOAT_HEIGHT = 0.55;
/** So tief liegt der Kahn im Wasser. */
const DRAFT = 0.16;
const ACCEL = 0.04;
const WATER_DRAG = 0.9;

export interface BoatInput {
  /** −1 … 1 (vorwärts positiv) */
  forward: number;
  /** −1 … 1 (rechts positiv) */
  turn: number;
}

export class BoatBody {
  x = 0;
  y = 0;
  z = 0;
  vx = 0;
  vy = 0;
  vz = 0;
  yaw = 0;
  prevX = 0;
  prevY = 0;
  prevZ = 0;
  prevYaw = 0;
  spin = 0;
  onWater = false;
  onGround = false;
  inLava = false;

  place(x: number, y: number, z: number, yaw: number): void {
    this.x = this.prevX = x;
    this.y = this.prevY = y;
    this.z = this.prevZ = z;
    this.yaw = this.prevYaw = yaw;
    this.vx = this.vy = this.vz = this.spin = 0;
  }

  box(): AABB {
    return AABB.fromFeet(this.x, this.y, this.z, BOAT_HALF_WIDTH, BOAT_HEIGHT);
  }

  /** Höhe der Wasseroberfläche am Rumpf (−1 = kein Wasser). */
  private surface(world: World): number {
    const b = this.box();
    let best = -1;
    this.inLava = false;
    for (let y = Math.floor(b.minY - 0.01); y <= Math.floor(b.maxY) + 1; y++)
      for (let z = Math.floor(b.minZ + 0.05); z <= Math.floor(b.maxZ - 0.05); z++)
        for (let x = Math.floor(b.minX + 0.05); x <= Math.floor(b.maxX - 0.05); x++) {
          const id = world.getBlock(x, y, z);
          if (FLUID_KIND[id] === 2 && y <= b.minY + 0.1) this.inLava = true;
          if (FLUID_KIND[id] !== 1) continue;
          const top = FLUID_KIND[world.getBlock(x, y + 1, z)] === 1 ? 1 : FLUID_HEIGHT[id] / 16;
          best = Math.max(best, y + top);
        }
    return best;
  }

  tick(world: World, input: BoatInput): void {
    this.prevX = this.x;
    this.prevY = this.y;
    this.prevZ = this.z;
    this.prevYaw = this.yaw;
    const top = this.surface(world);
    this.onWater = top >= 0 && this.y < top + 0.02;

    this.spin = (this.spin - input.turn * (this.onWater ? 0.016 : 0.008)) * 0.82;
    this.yaw += this.spin;
    // Beim Drehen auf der Stelle ziehen die Ruder leicht nach vorn, rückwärts geht es langsamer
    const push = (input.forward > 0 ? ACCEL : input.forward < 0 ? -ACCEL * 0.45 : input.turn !== 0 ? ACCEL * 0.12 : 0) * (this.onWater ? 1 : 0.18);
    this.vx += -Math.sin(this.yaw) * push;
    this.vz += -Math.cos(this.yaw) * push;

    if (this.onWater) {
      const lift = top - DRAFT - this.y;
      this.vy = (this.vy + Math.max(-0.06, Math.min(0.12, lift * 0.35))) * 0.62;
    } else this.vy = (this.vy - 0.04) * 0.98;

    const r = moveBox(world, this.box(), this.vx, this.vy, this.vz);
    this.x = (r.box.minX + r.box.maxX) / 2;
    this.y = r.box.minY;
    this.z = (r.box.minZ + r.box.maxZ) / 2;
    this.onGround = r.onGround && !this.onWater;
    if (r.hitX) this.vx = 0;
    if (r.hitZ) this.vz = 0;
    if (r.hitY) this.vy = 0;
    const drag = this.onWater ? WATER_DRAG : this.onGround ? 0.6 : 0.95;
    this.vx *= drag;
    this.vz *= drag;
  }
}

/** Sitzplatz im Kahn (0 = am Ruder, 1 = hinten) als Weltposition. */
export function boatSeat(x: number, y: number, z: number, yaw: number, seat: number, shared: boolean): { x: number; y: number; z: number } {
  const back = seat === 1 ? 0.55 : shared ? -0.25 : 0.1;
  return { x: x + Math.sin(yaw) * back, y: y + 0.12, z: z + Math.cos(yaw) * back };
}
