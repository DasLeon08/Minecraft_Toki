/** Eine Kreatur: Zustand, Körperphysik und Schaden. Die Entscheidungen trifft `ai.ts`. */
import { FLUID_KIND } from '../registry/blocks';
import { AABB } from '../physics/aabb';
import { moveBox } from '../physics/move';
import type { World } from '../world/World';
import type { PathNode } from './pathfind';
import { ICE_SLIP, onIce } from '../physics/player';
import { MobFlag, MOBS, MobType, type MobDef, type MobSnapshot } from './registry';
import { fly, isFlyer } from './air';
import { isSwimmer, swim } from './water';

export interface MobSave {
  type: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  health: number;
  age?: number;
  variant?: number;
  sheared?: boolean;
  seed?: number;
  profession?: number;
  home?: [number, number, number];
  /** Lage des Dorfsteins (Siedler). */
  village?: [number, number];
  /** Gezähmter Begleiter sitzt. */
  sit?: boolean;
  /** Brummel: Blütensorte im Pelz. */
  nectar?: number;
}

export const BABY_TICKS = 12000;
export const LOVE_TICKS = 600;

export class Mob {
  readonly def: MobDef;
  vx = 0;
  vy = 0;
  vz = 0;
  yaw = 0;
  headYaw = 0;
  headPitch = 0;
  onGround = false;
  hitWall = false;
  inWater = false;
  inLava = false;
  fallDistance = 0;
  health: number;
  hurtTime = 0;
  /** > 0: stirbt gerade (für die Umfall-Animation). */
  dying = 0;
  /** < 0: Jungtier, zählt gegen 0; > 0: Wartezeit bis zur nächsten Zucht. */
  age = 0;
  love = 0;
  fire = 0;
  sheared = false;
  variant = 0;
  /** Ticks, die sie noch eingefroren ist (Froststab). */
  frozen = 0;
  /** Brummel: Wirkung des gesammelten Blütenstaubs (−1 = keine). */
  nectar = -1;
  /** Verschwindet nicht von selbst (Tiere, Siedler, Wächter). */
  persistent = false;
  /** In einer Höhle entstanden (zählt für die Höhlen-Obergrenze). */
  fromCave = false;
  seed = 0;
  profession = 0;
  home: [number, number, number] | null = null;
  village: [number, number] | null = null;
  tradesUsed: number[] = [];
  tradeDay = -1;
  /** Spieler, mit dem gerade gehandelt wird. */
  busyWith = 0;
  /** Spielernummer der Bezugsperson eines gezähmten Begleiters (0 = keine). */
  owner = 0;
  /** Phase eines Endgegners und verbleibende Ticks darin. */
  mode = 0;
  modeTicks = 0;
  sitting = false;

  /** Gehört zu einem laufenden Nachtansturm (wird nicht gespeichert). */
  raid = false;
  /** Vom Horn des Nachtvogts angetrieben: verbleibende Ticks. */
  rally = 0;

  // KI
  target = 0;
  angry = 0;
  attackCooldown = 0;
  swell = 0;
  panic = 0;
  grazing = 0;
  special = 0;
  idleTimer = 0;
  lostSight = 0;
  path: PathNode[] | null = null;
  pathIndex = 0;
  repath = 0;
  goalX = 0;
  goalY = 0;
  goalZ = 0;
  /** Letztes gehörtes Geräusch (Lauscher). Getrennt vom Wegziel, das die Wegsuche verwaltet. */
  earX = 0;
  earY = 0;
  earZ = 0;
  stuck = 0;
  lastPlayerHit = -1000;
  lastPlayer = 0;
  door: [number, number, number] | null = null;
  /** Spieler-IDs auf den Plätzen eines Kahns (0 = frei). */
  readonly riders: number[] = [];
  /** Gewünschte Bewegung in diesem Tick. */
  moveX = 0;
  moveY = 0;
  moveZ = 0;
  moveSpeed = 0;
  jump = false;
  climb = false;

  constructor(
    readonly id: number,
    type: MobType,
    public x: number,
    public y: number,
    public z: number,
  ) {
    this.def = MOBS[type];
    this.health = this.def.health;
    this.persistent = !this.def.hostile && !isSwimmer(this.def.brain) && !isFlyer(this.def.brain);
  }

  get baby(): boolean {
    return this.age < 0;
  }

  /** Gezähmte Füchse sind zäher als wilde. */
  get maxHealth(): number {
    return this.def.brain === 'begleiter' && this.variant > 0 ? 20 : this.def.health;
  }

  get scale(): number {
    return this.baby ? 0.55 : 1;
  }

  get height(): number {
    return this.def.height * this.scale;
  }

  get halfWidth(): number {
    return (this.def.width * this.scale) / 2;
  }

  /** Freie Höhe für die Wegfindung. */
  get cells(): number {
    return Math.max(1, Math.ceil(this.height - 0.05));
  }

  box(): AABB {
    return AABB.fromFeet(this.x, this.y, this.z, this.halfWidth, this.height);
  }

  /** Schwerkraft, Reibung, Kollision. Gibt die Fallhöhe beim Aufkommen zurück. */
  physics(world: World): number {
    if (isSwimmer(this.def.brain)) {
      swim(this, world);
      return 0;
    }
    if (isFlyer(this.def.brain)) {
      fly(this, world);
      return 0;
    }
    const fx = Math.floor(this.x);
    const fz = Math.floor(this.z);
    const fluid = FLUID_KIND[world.getBlock(fx, Math.floor(this.y + Math.min(0.4, this.height * 0.4)), fz)];
    this.inWater = fluid === 1;
    this.inLava = fluid === 2;
    const swimming = this.inWater || this.inLava;
    const slip = swimming ? 0.8 : this.onGround ? (onIce(world, this.x, this.y, this.z) ? ICE_SLIP : 0.546) : 0.91;
    const hopping = this.def.brain === 'huepfer' && !swimming;
    if (hopping) this.hop();
    else if (this.moveSpeed > 0) {
      const accel = swimming ? 0.02 : this.onGround ? this.moveSpeed * (0.16277136 / (slip * slip * slip)) : 0.02;
      this.vx += this.moveX * accel;
      this.vz += this.moveZ * accel;
    }
    if (swimming) this.vy += 0.045;
    else if (this.jump && this.onGround && !hopping) this.vy = 0.42;
    if (this.climb && this.hitWall) this.vy = Math.max(this.vy, 0.2);
    if (this.def.type === MobType.Pickhuhn && !this.onGround && this.vy < 0) this.vy *= 0.65;
    const r = moveBox(world, this.box(), this.vx, this.vy, this.vz, 0.6, this.onGround);
    this.x = (r.box.minX + r.box.maxX) / 2;
    this.y = r.box.minY;
    this.z = (r.box.minZ + r.box.maxZ) / 2;
    this.hitWall = r.hitX || r.hitZ;
    const wasFalling = this.fallDistance;
    this.onGround = r.onGround;
    if (r.hitX) this.vx = 0;
    if (r.hitZ) this.vz = 0;
    if (r.hitY) this.vy = 0;
    if (swimming || this.climb) this.fallDistance = 0;
    else if (!this.onGround && r.dy < 0) this.fallDistance -= r.dy;
    let landed = 0;
    if (this.onGround) {
      landed = wasFalling;
      this.fallDistance = 0;
    }
    this.vy = swimming ? this.vy * 0.8 - 0.02 : (this.vy - 0.08) * 0.98;
    if (!hopping || this.onGround) {
      this.vx *= slip;
      this.vz *= slip;
    }
    if (Math.abs(this.vx) < 0.003) this.vx = 0;
    if (Math.abs(this.vz) < 0.003) this.vz = 0;
    return landed;
  }

  /** Steppenhüpfer: Jeder Schritt ist ein Satz; in der Luft trägt der Schwung. */
  private hop(): void {
    if (!this.onGround || this.moveSpeed <= 0) return;
    const l = Math.hypot(this.moveX, this.moveZ) || 1;
    this.vy = this.jump || this.hitWall ? 0.46 : 0.27;
    this.vx = (this.moveX / l) * this.moveSpeed * 2.1;
    this.vz = (this.moveZ / l) * this.moveSpeed * 2.1;
  }

  /** Dreht den Körper weich in Richtung `yaw`. */
  turnTo(yaw: number, max = 0.35): void {
    let d = yaw - this.yaw;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    this.yaw += Math.max(-max, Math.min(max, d));
  }

  lookAt(x: number, y: number, z: number): void {
    const dx = x - this.x;
    const dz = z - this.z;
    let d = Math.atan2(-dx, -dz) - this.yaw;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    this.headYaw = Math.max(-1.2, Math.min(1.2, d));
    this.headPitch = Math.max(-0.8, Math.min(0.8, Math.atan2(y - (this.y + this.height * 0.85), Math.hypot(dx, dz))));
  }

  snapshot(): MobSnapshot {
    const r = (v: number): number => Math.round(v * 100) / 100;
    const flags =
      (this.baby ? MobFlag.Baby : 0) |
      (this.sheared ? MobFlag.Sheared : 0) |
      (this.fire > 0 ? MobFlag.Fire : 0) |
      (this.angry > 0 || this.attackCooldown > 12 ? MobFlag.Angry : 0) |
      (this.dying > 0 ? MobFlag.Dying : 0) |
      (this.grazing > 0 ? MobFlag.Grazing : 0) |
      (this.love > 0 ? MobFlag.Love : 0) |
      (this.sitting ? MobFlag.Sitting : 0) |
      (this.frozen > 0 ? MobFlag.Frozen : 0);
    // Kahn: Bit 0 = Ruderplatz besetzt, Bit 1 = hinterer Platz besetzt
    const variant = this.def.type === MobType.Siedler ? this.profession : this.def.type === MobType.Kahn ? (this.riders[0] ? 1 : 0) | (this.riders[1] ? 2 : 0) : this.def.type === MobType.Lore ? (this.riders[0] ? 1 : 0) : this.variant;
    return [this.id, this.def.type, r(this.x), r(this.y), r(this.z), r(this.yaw), r(this.headYaw), r(this.headPitch), flags, variant, Math.round((this.swell / 30) * 10), this.hurtTime > 0 ? 1 : 0];
  }

  save(): MobSave {
    return {
      type: this.def.key,
      x: this.x,
      y: this.y,
      z: this.z,
      yaw: this.yaw,
      health: this.health,
      age: this.age || undefined,
      variant: this.variant || undefined,
      sheared: this.sheared || undefined,
      seed: this.seed || undefined,
      profession: this.profession || undefined,
      home: this.home ?? undefined,
      village: this.village ?? undefined,
      sit: this.sitting || undefined,
      nectar: this.nectar >= 0 ? this.nectar : undefined,
    };
  }
}
