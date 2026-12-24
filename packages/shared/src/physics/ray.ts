/** Bewegung auf einem Riffrochen: Er schwimmt dorthin, wohin man schaut, und springt mit Schwung aus dem Wasser. */
import { FLUID_KIND } from '../registry/blocks';
import type { World } from '../world/World';
import { AABB } from './aabb';
import { moveBox } from './move';

/** Höhe der Füsse der mitreisenden Person über dem Rochen. */
export const RAY_SEAT = 0.42;
const SPEED = 0.46;

export interface RayInput {
  /** −1 … 1: bremsen bzw. antreiben. */
  forward: number;
  yaw: number;
  pitch: number;
  gravity?: number;
}

export class RayBody {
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
  inWater = true;

  place(x: number, y: number, z: number, yaw: number): void {
    this.x = this.prevX = x;
    this.y = this.prevY = y;
    this.z = this.prevZ = z;
    this.yaw = this.prevYaw = yaw;
    this.vx = this.vy = this.vz = 0;
  }

  tick(world: World, input: RayInput): void {
    [this.prevX, this.prevY, this.prevZ, this.prevYaw] = [this.x, this.y, this.z, this.yaw];
    const turn = ((((input.yaw - this.yaw + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;
    // Grosse Flügel drehen gemächlich
    this.yaw += Math.max(-0.11, Math.min(0.11, turn * 0.35));
    this.inWater = FLUID_KIND[world.getBlock(Math.floor(this.x), Math.floor(this.y + 0.25), Math.floor(this.z))] === 1;
    if (this.inWater) {
      // Ohne Taste gleitet er ruhig weiter
      const want = SPEED * (input.forward > 0 ? 1 : input.forward < 0 ? 0 : 0.35);
      const p = Math.max(-1.2, Math.min(1.2, input.pitch));
      const c = Math.cos(p);
      this.vx += (-Math.sin(this.yaw) * c * want - this.vx) * 0.09;
      this.vz += (-Math.cos(this.yaw) * c * want - this.vz) * 0.09;
      this.vy += (Math.sin(p) * want - this.vy) * 0.12;
    } else this.vy = (this.vy - 0.045 * (input.gravity ?? 1)) * 0.98;
    const r = moveBox(world, AABB.fromFeet(this.x, this.y, this.z, 0.6, 0.5), this.vx, this.vy, this.vz, 0, false);
    this.x = (r.box.minX + r.box.maxX) / 2;
    this.y = r.box.minY;
    this.z = (r.box.minZ + r.box.maxZ) / 2;
    if (r.hitX) this.vx = 0;
    if (r.hitZ) this.vz = 0;
    if (r.hitY) this.vy = 0;
    if (r.onGround && !this.inWater) {
      this.vx *= 0.6;
      this.vz *= 0.6;
    }
  }
}
