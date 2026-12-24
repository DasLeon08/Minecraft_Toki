/**
 * Bewegung eines gerittenen Steppenhüpfers: Er läuft nicht, er springt. Kurze Sätze beim Laufen,
 * bei gehaltener Sprungtaste duckt er sich und lädt einen Riesensatz auf.
 */
import { FLUID_KIND } from '../registry/blocks';
import type { World } from '../world/World';
import { AABB } from './aabb';
import { moveBox } from './move';

export const HOPPER_HALF_WIDTH = 0.52;
export const HOPPER_HEIGHT = 1.45;
/** So hoch sitzt man (Füsse der reitenden Person über denen des Tiers). */
export const HOPPER_SEAT = 0.92;
/** Ticks, bis der Riesensatz voll aufgeladen ist. */
const CHARGE_TICKS = 18;
const RUN = 0.44;
const HOP = 0.3;
/** Über eine Kante braucht es den höheren Satz. */
const CLIMB = 0.46;

export interface HopperInput {
  /** −1 … 1 (vorwärts bzw. rechts positiv) */
  forward: number;
  strafe: number;
  /** Sprungtaste gehalten. */
  jump: boolean;
  /** Blickrichtung; das Tier dreht sich dorthin. */
  yaw: number;
  gravity?: number;
}

export class HopperBody {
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
  onGround = false;
  /** 0–1: Wie weit ist der Riesensatz geladen? */
  charge = 0;
  /** In diesem Tick abgesprungen: 0 = nein, sonst Kraft 0–1. */
  leapt = 0;
  private blocked = false;

  place(x: number, y: number, z: number, yaw: number): void {
    this.x = this.prevX = x;
    this.y = this.prevY = y;
    this.z = this.prevZ = z;
    this.yaw = this.prevYaw = yaw;
    this.vx = this.vy = this.vz = this.charge = this.leapt = 0;
  }

  box(): AABB {
    return AABB.fromFeet(this.x, this.y, this.z, HOPPER_HALF_WIDTH, HOPPER_HEIGHT);
  }

  tick(world: World, input: HopperInput): void {
    this.prevX = this.x;
    this.prevY = this.y;
    this.prevZ = this.z;
    this.prevYaw = this.yaw;
    this.leapt = 0;
    const turn = ((((input.yaw - this.yaw + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;
    this.yaw += Math.max(-0.3, Math.min(0.3, turn));

    const len = Math.max(1, Math.hypot(input.forward, input.strafe));
    // Rückwärts und seitwärts nur in kleinen Schritten
    const f = (input.forward / len) * (input.forward < 0 ? 0.4 : 1);
    const s = (input.strafe / len) * 0.6;
    const [sin, cos] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    const wx = -sin * f + cos * s;
    const wz = -cos * f - sin * s;
    const moving = Math.abs(f) + Math.abs(s) > 0.05;
    const feet = FLUID_KIND[world.getBlock(Math.floor(this.x), Math.floor(this.y + 0.5), Math.floor(this.z))];

    if (feet) {
      // Schwimmen: langsam, mit dem Kopf über Wasser
      this.charge = 0;
      this.vx += wx * 0.022;
      this.vz += wz * 0.022;
      this.vy += this.blocked && moving ? 0.09 : 0.05;
      this.vx *= 0.85;
      this.vz *= 0.85;
      this.vy = this.vy * 0.8 - 0.02;
    } else if (this.onGround) {
      if (input.jump) {
        this.charge = Math.min(1, this.charge + 1 / CHARGE_TICKS);
        this.vx *= 0.55;
        this.vz *= 0.55;
      } else if (this.charge > 0) {
        const c = this.charge;
        this.charge = 0;
        this.leapt = Math.max(0.1, c);
        this.vy = 0.42 + c * 0.56;
        const reach = 0.34 + c * 0.42;
        this.vx = moving ? wx * reach : 0;
        this.vz = moving ? wz * reach : 0;
      } else if (moving) {
        this.vy = this.blocked ? CLIMB : HOP;
        this.vx = wx * RUN;
        this.vz = wz * RUN;
        this.leapt = 0.05;
      } else {
        this.vx *= 0.5;
        this.vz *= 0.5;
      }
    } else {
      this.charge = 0;
      // In der Luft lässt sich die Richtung noch etwas ändern
      this.vx += wx * 0.018;
      this.vz += wz * 0.018;
    }

    const r = moveBox(world, this.box(), this.vx, this.vy, this.vz, 0.6, this.onGround);
    this.x = (r.box.minX + r.box.maxX) / 2;
    this.y = r.box.minY;
    this.z = (r.box.minZ + r.box.maxZ) / 2;
    this.onGround = r.onGround;
    this.blocked = r.hitX || r.hitZ;
    if (r.hitX) this.vx = 0;
    if (r.hitZ) this.vz = 0;
    if (r.hitY) this.vy = 0;
    if (!feet) this.vy = (this.vy - 0.08 * (input.gravity ?? 1)) * 0.98;
    if (!this.onGround && !feet) {
      this.vx *= 0.975;
      this.vz *= 0.975;
    }
  }
}
