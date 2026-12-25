/**
 * Bewegungsmodell des Spielers mit fester Tickrate (20 TPS).
 * Die Werte sind auf ein vertrautes, präzises Sandbox-Gefühl abgestimmt:
 * Gehen ≈ 4,3 m/s, Sprinten ≈ 5,6 m/s, Sprunghöhe ≈ 1,25 Blöcke.
 */
import { CLIMBABLE, FLUID_KIND, SLIPPERY } from '../registry/blocks';
import type { World } from '../world/World';
import { AABB } from './aabb';
import { collides, moveBox } from './move';

export const PLAYER_HALF_WIDTH = 0.3;
export const PLAYER_HEIGHT = 1.8;
export const PLAYER_SNEAK_HEIGHT = 1.5;
export const PLAYER_EYE = 1.62;
export const PLAYER_SNEAK_EYE = 1.27;

const GRAVITY = 0.08;
const AIR_DRAG = 0.98;
const GROUND_SLIP = 0.6 * 0.91;
const AIR_SLIP = 0.91;
/** Auf Eis. */
export const ICE_SLIP = 0.98 * 0.91;

/** Steht jemand mit dieser Fusshöhe auf einem glatten Block? */
export const onIce = (world: World, x: number, y: number, z: number): boolean => SLIPPERY[world.getBlock(Math.floor(x), Math.floor(y - 0.05), Math.floor(z))] === 1;
const WALK = 0.1;
const SPRINT = 0.13;
const JUMP = 0.42;
const SNEAK_FACTOR = 0.3;
const STEP_CHECK = 0.6;
/** Höhe, die beim Laufen automatisch erklommen wird (Stufen, Treppen). */
export const STEP_HEIGHT = 0.6;

export interface MoveInput {
  /** −1 … 1 (vorwärts positiv) */
  forward: number;
  /** −1 … 1 (rechts positiv) */
  strafe: number;
  jump: boolean;
  sneak: boolean;
  sprint: boolean;
  /** Blickrichtung in Radiant (0 = −Z). */
  yaw: number;
  /** Tempo-Faktor (z. B. beim Bogenspannen oder in Sporen), Standard 1. */
  speed?: number;
  /** Elixiere: Stufe der Eile und der Sprungkraft, sanftes Gleiten. */
  haste?: number;
  /** Flossen: schneller im Wasser. */
  fins?: boolean;
  leap?: number;
  glide?: boolean;
  /** Anteil der normalen Schwerkraft (Sternenrand: weniger). */
  gravity?: number;
}

export interface PhysicsEvents {
  /** Fallhöhe in Blöcken beim Aufkommen (0 = kein Landen in diesem Tick). */
  landedFrom: number;
  /** In diesem Tick abgesprungen. */
  jumped: boolean;
}

export class PlayerBody {
  x = 0;
  y = 0;
  z = 0;
  vx = 0;
  vy = 0;
  vz = 0;
  prevX = 0;
  prevY = 0;
  prevZ = 0;
  onGround = false;
  inWater = false;
  eyesInWater = false;
  inLava = false;
  onLadder = false;
  flying = false;
  sneaking = false;
  sprinting = false;
  horizontalCollision = false;
  fallDistance = 0;
  /** Darf fliegen (Creative). */
  canFly = true;

  setPosition(x: number, y: number, z: number): void {
    this.x = this.prevX = x;
    this.y = this.prevY = y;
    this.z = this.prevZ = z;
    this.vx = this.vy = this.vz = 0;
    this.fallDistance = 0;
  }

  get height(): number {
    return this.sneaking && !this.flying ? PLAYER_SNEAK_HEIGHT : PLAYER_HEIGHT;
  }

  get eyeHeight(): number {
    return this.sneaking && !this.flying ? PLAYER_SNEAK_EYE : PLAYER_EYE;
  }

  box(): AABB {
    return AABB.fromFeet(this.x, this.y, this.z, PLAYER_HALF_WIDTH, this.height);
  }

  /** Simuliert einen Tick. */
  tick(world: World, input: MoveInput): PhysicsEvents {
    this.prevX = this.x;
    this.prevY = this.y;
    this.prevZ = this.z;
    const events: PhysicsEvents = { landedFrom: 0, jumped: false };

    // Schleichen: Höhe nur reduzieren, wenn kein Hindernis (beim Aufstehen prüfen)
    const wantSneak = input.sneak && !this.flying;
    if (!wantSneak && this.sneaking) {
      const standing = AABB.fromFeet(this.x, this.y, this.z, PLAYER_HALF_WIDTH, PLAYER_HEIGHT);
      if (!collides(world, standing)) this.sneaking = false;
    } else {
      this.sneaking = wantSneak;
    }

    // Sprinten
    if (input.sprint && input.forward > 0 && !this.sneaking) this.sprinting = true;
    if (input.forward <= 0 || this.sneaking || (this.horizontalCollision && !this.flying)) this.sprinting = false;

    // Eingaben werden leicht gedämpft (ergibt die gewohnten 4,3 bzw. 5,6 m/s)
    let forward = input.forward * 0.98;
    let strafe = input.strafe * 0.98;
    if (this.sneaking) {
      forward *= SNEAK_FACTOR;
      strafe *= SNEAK_FACTOR;
    }

    const speedFactor = input.speed ?? 1;
    forward *= speedFactor;
    strafe *= speedFactor;
    if (speedFactor < 0.7) this.sprinting = false;

    this.updateFluids(world);
    this.onLadder = CLIMBABLE[world.getBlock(Math.floor(this.x), Math.floor(this.y), Math.floor(this.z))] === 1;

    if (this.flying) {
      const accel = this.sprinting ? 0.1 : 0.05;
      this.moveRelative(forward, strafe, accel, input.yaw);
      if (input.jump) this.vy += 0.15;
      if (input.sneak) this.vy -= 0.15;
      this.move(world, this.vx, this.vy, this.vz, false);
      this.vx *= AIR_SLIP;
      this.vz *= AIR_SLIP;
      this.vy *= 0.6;
      if (this.onGround) this.flying = false;
      this.fallDistance = 0;
    } else if (this.inWater || this.inLava) {
      const drag = this.inLava ? 0.5 : 0.8;
      const kick = input.fins && this.inWater ? 1.8 : 1;
      this.moveRelative(forward, strafe, 0.02 * kick, input.yaw);
      if (input.jump) this.vy += 0.04 * (kick > 1 ? 1.35 : 1);
      else if (input.sneak && this.inWater) this.vy -= 0.025 * kick;
      const startY = this.y;
      this.move(world, this.vx, this.vy, this.vz, false);
      this.vx *= drag;
      this.vy *= 0.8;
      this.vz *= drag;
      this.vy -= 0.02;
      // Aus dem Wasser an Kanten hochklettern
      if (this.horizontalCollision && input.jump) {
        const test = this.box().offset(this.vx, this.vy + 0.6 - this.y + startY, this.vz);
        if (!collides(world, test)) this.vy = 0.3;
      }
      this.fallDistance = 0;
    } else {
      const slip = this.onGround ? (onIce(world, this.x, this.y, this.z) ? ICE_SLIP : GROUND_SLIP) : AIR_SLIP;
      const speed = (this.sprinting ? SPRINT : WALK) * (1 + 0.2 * (input.haste ?? 0));
      const accel = this.onGround ? speed * (0.16277136 / (slip * slip * slip)) : this.sprinting ? 0.026 : 0.02;
      if (input.jump && this.onGround) {
        this.vy = JUMP + 0.1 * (input.leap ?? 0);
        events.jumped = true;
        if (this.sprinting) {
          this.vx += -Math.sin(input.yaw) * 0.2;
          this.vz += -Math.cos(input.yaw) * 0.2;
        }
      }
      this.moveRelative(forward, strafe, accel, input.yaw);
      const wasGround = this.onGround;
      if (this.onLadder) {
        const lim = 0.15;
        this.vx = Math.max(-lim, Math.min(lim, this.vx));
        this.vz = Math.max(-lim, Math.min(lim, this.vz));
        this.vy = Math.max(this.vy, input.sneak ? 0 : -lim);
        this.fallDistance = 0;
      }
      this.move(world, this.vx, this.vy, this.vz, this.sneaking && wasGround);
      if (this.onLadder && (this.horizontalCollision || input.jump)) this.vy = 0.2;
      this.vy = (this.vy - GRAVITY * (input.gravity ?? 1)) * AIR_DRAG;
      if (input.glide && this.vy < -0.12) {
        this.vy = -0.12;
        this.fallDistance = 0;
      }
      this.vx *= slip;
      this.vz *= slip;
    }

    if (this.onGround) {
      if (this.fallDistance > 0) events.landedFrom = this.fallDistance;
      this.fallDistance = 0;
    }
    if (this.y < -64) {
      // Ins Leere gefallen: wird vom Spiel behandelt
    }
    return events;
  }

  private moveRelative(forward: number, strafe: number, accel: number, yaw: number): void {
    let f = forward * forward + strafe * strafe;
    if (f < 1e-4) return;
    f = Math.sqrt(f);
    if (f < 1) f = 1;
    f = accel / f;
    const fw = forward * f;
    const st = strafe * f;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    // vorwärts = (−sin, −cos), rechts = (cos, −sin)
    this.vx += -sin * fw + cos * st;
    this.vz += -cos * fw - sin * st;
  }

  private updateFluids(world: World): void {
    const b = this.box();
    this.inWater = false;
    this.inLava = false;
    const minX = Math.floor(b.minX + 0.001);
    const maxX = Math.floor(b.maxX - 0.001);
    const minY = Math.floor(b.minY + 0.4);
    const maxY = Math.floor(b.maxY - 0.001);
    const minZ = Math.floor(b.minZ + 0.001);
    const maxZ = Math.floor(b.maxZ - 0.001);
    for (let y = minY; y <= maxY; y++)
      for (let z = minZ; z <= maxZ; z++)
        for (let x = minX; x <= maxX; x++) {
          const k = FLUID_KIND[world.getBlock(x, y, z)];
          if (k === 1) this.inWater = true;
          else if (k === 2) this.inLava = true;
        }
    const eyeY = this.y + this.eyeHeight;
    const eyeBlock = world.getBlock(Math.floor(this.x), Math.floor(eyeY), Math.floor(this.z));
    // Wasseroberfläche liegt 2/16 unter der Blockoberkante
    this.eyesInWater = FLUID_KIND[eyeBlock] === 1 && eyeY - Math.floor(eyeY) < 0.875;
  }

  /** Bewegt mit Kollision (Y, dann X, dann Z). */
  private move(world: World, dx: number, dy: number, dz: number, edgeGuard: boolean): void {
    let box = this.box();

    if (edgeGuard) {
      // Beim Schleichen nicht über Kanten fallen
      const step = 0.05;
      const unsupported = (ox: number, oz: number): boolean => !collides(world, box.offset(ox, -STEP_CHECK, oz));
      while (dx !== 0 && unsupported(dx, 0)) {
        if (Math.abs(dx) < step) dx = 0;
        else dx -= Math.sign(dx) * step;
      }
      while (dz !== 0 && unsupported(0, dz)) {
        if (Math.abs(dz) < step) dz = 0;
        else dz -= Math.sign(dz) * step;
      }
      while (dx !== 0 && dz !== 0 && unsupported(dx, dz)) {
        if (Math.abs(dx) < step) dx = 0;
        else dx -= Math.sign(dx) * step;
        if (Math.abs(dz) < step) dz = 0;
        else dz -= Math.sign(dz) * step;
      }
    }

    const step = this.flying || this.inWater ? 0 : STEP_HEIGHT;
    const r = moveBox(world, box, dx, dy, dz, step, this.onGround);
    box = r.box;
    this.x = (box.minX + box.maxX) / 2;
    this.y = box.minY;
    this.z = (box.minZ + box.maxZ) / 2;

    this.horizontalCollision = r.hitX || r.hitZ;
    this.onGround = r.onGround;
    if (r.hitX) this.vx = 0;
    if (r.hitZ) this.vz = 0;
    if (r.hitY) this.vy = 0;
    if (!this.onGround && r.dy < 0) this.fallDistance -= r.dy;
  }
}
