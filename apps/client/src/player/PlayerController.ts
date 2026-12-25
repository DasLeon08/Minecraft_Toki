/**
 * Lokaler Spieler: Eingaben → Physik (20 TPS), Kamera (interpoliert),
 * Abbauen, Platzieren, Kämpfen, Benutzen, Essen und Bogen per Fadenkreuz.
 */
import * as THREE from 'three';
import {
  exhibitAt,
  knockable,
  collides,
  AABB,
  ARROW,
  blockItem,
  BOTTLE,
  BoatBody,
  boatSeat,
  breakTicks,
  collisionBoxes,
  COMPOST,
  Effect,
  inRim,
  isRail,
  RIM_GRAVITY,
  FARMLAND,
  getBlock,
  getItem,
  GRASS,
  HOPPER_SEAT,
  HopperBody,
  PLAYER_HALF_WIDTH,
  PlayerBody,
  raycast,
  rayBox,
  reactsTo,
  REACH_CREATIVE,
  REACH_SURVIVAL,
  resolvePlacement,
  Rune,
  runeLevel,
  TICKS_PER_SECOND,
  type Cell,
  type ClientMessage,
  type MoveInput,
  type PhysicsEvents,
  type PlaceHit,
  type PlayerSnapshot,
  type RayHit,
  type World,
  ROPE,
  ZipBody,
  onward,
  ropeEnd,
  type Point,
  geyserLift,
  FLUID_KIND,
  RayBody,
  RAY_SEAT,
  FINS,
  ventBelow,
} from '@blockcraft/shared';
import type { Input } from '../input/Input';
import type { MobRenderer } from '../render/MobRenderer';
import { approach, BOB_MAX, BOB_PER_BLOCK, HURT_SECONDS, hurtTilt, viewBob, type Bob } from '../render/motion';
import type { PlayerRenderer } from '../render/PlayerRenderer';

const CREATIVE_BREAK_DELAY = 0.25;
const BREAK_COOLDOWN = 0.25;
const PLACE_DELAY = 0.2;
export const EAT_SECONDS = 1.6;
const DOUBLE_TAP = 0.35;
const offset = new THREE.Vector3();
const turn = new THREE.Quaternion();
const angles = new THREE.Euler();
const ENTITY_REACH = 3.2;

export interface EntityTarget {
  kind: 'mob' | 'player';
  id: number;
  type: number;
}

/** Trefferdaten für Nachrichten an die Simulation. */
function hitOf(t: RayHit): PlaceHit {
  return { x: t.x, y: t.y, z: t.z, nx: t.nx, ny: t.ny, nz: t.nz, hx: t.hx, hy: t.hy, hz: t.hz };
}

const STEAM_GLIDE = 240;
/** Augenhöhe über den Füssen, wenn man sich am Rochen festhält. */
const RAY_EYE = 0.72;

export class PlayerController {
  readonly body = new PlayerBody();
  yaw = 0;
  pitch = 0;
  creative = true;
  target: RayHit | null = null;
  /** Kreatur oder Mitspieler im Fadenkreuz (näher als der Block). */
  entity: EntityTarget | null = null;
  /** Abbau-Fortschritt 0–1 (für das Riss-Overlay). */
  breakProgress = 0;
  /** Ess-Fortschritt 0–1. */
  eatProgress = 0;
  /** Bogenspannung 0–1. */
  drawProgress = 0;
  /** Letzter Snapshot aus der Simulation (Inventar, Leben …). */
  state: PlayerSnapshot | null = null;
  selected = 0;
  /** Sichtfeld-Faktor (Sprinten weitet, Bogen zoomt). */
  fovScale = 1;
  /** Phase des Wippens beim Laufen. */
  bobPhase = 0;
  /** Stärke des Wippens in Blöcken und die Werte des letzten Ticks (zum Überblenden). */
  moving = 0;
  private prevMoving = 0;
  private prevBobPhase = 0;
  /** Aktuelles Wippen (auch für die Hand) und Lage des Auges ohne Wippen. */
  bob: Bob = { x: 0, y: 0, roll: 0, pitch: 0 };
  readonly eyeAt = new THREE.Vector3();
  /** Kippen nach einem Treffer: Rest 1 → 0 und Richtung der Quelle relativ zum Blick. */
  private hurtLeft = 0;
  private hurtFrom = 0;
  onSwing: (() => void) | null = null;
  onLook: ((dYaw: number, dPitch: number) => void) | null = null;
  onChip: ((t: RayHit) => void) | null = null;
  /** Lageskizze lesen; true, wenn sie einen neuen Ort verraten hat (und damit verbraucht ist). */
  onSketch: (() => boolean) | null = null;
  /** Landkarte in der Hand benutzt. */
  onChart: (() => void) | null = null;
  /** Notenrolle in der Hand benutzt. */
  onRoll: (() => void) | null = null;
  /** Vorhersage gesetzter Zellen (Mehrspieler). */
  onPredict: ((cells: Cell[]) => void) | null = null;
  /** Kahn, in dem der Spieler gerade sitzt. */
  ride: { id: number; seat: number; boat: BoatBody | HopperBody | RayBody; armed: boolean; cart: boolean } | null = null;
  /** Riesensatz des Reittiers: 0–1 aufgeladen (Anzeige). */
  leapCharge = 0;
  /** Das Reittier ist abgesprungen (0–1 = Kraft). */
  onLeap: ((power: number) => void) | null = null;
  private eye = 1.62;
  private stepOffset = 0;
  private breakCooldown = 0;
  private placeCooldown = 0;
  private chipTimer = 0;
  private lastAttack = -10;
  private lastSelected = 0;
  private breaking: { x: number; y: number; z: number } | null = null;
  private lastJumpTap = -10;
  private sprintToggle = false;
  private clock = 0;
  private seq = 0;
  private lastEvents: PhysicsEvents = { landedFrom: 0, jumped: false };

  constructor(
    private readonly world: World,
    private readonly input: Input,
    private readonly send: (msg: ClientMessage) => void,
    private readonly mobs: MobRenderer,
    private readonly players: PlayerRenderer,
  ) {}

  /** Springt beim Laufen von selbst auf einen Block (Handy). */
  autoJump = false;

  /** Steht direkt vor den Füssen ein Block, auf den man hinaufspringen kann? */
  private stepAhead(move: MoveInput): boolean {
    const b = this.body;
    if (!b.onGround || !b.horizontalCollision || b.sneaking || b.flying || this.ride || (!move.forward && !move.strafe)) return false;
    const len = Math.hypot(move.forward, move.strafe);
    const [f, s] = [move.forward / len, move.strafe / len];
    const dx = (-Math.sin(move.yaw) * f + Math.cos(move.yaw) * s) * 0.35;
    const dz = (-Math.cos(move.yaw) * f - Math.sin(move.yaw) * s) * 0.35;
    const box = b.box();
    return collides(this.world, box.offset(dx, 0, dz)) && !collides(this.world, box.offset(dx, 1.02, dz)) && !collides(this.world, box.offset(0, 1.02, 0));
  }

  get sleeping(): boolean {
    return !!this.state?.sleeping;
  }

  /** Ein Simulationstick (50 ms). Gibt den Zustand für die Simulation zurück. */
  /** Uhrzeit der Welt (Geysire folgen ihr). */
  time: () => number = () => 0;
  /** Ticks, die man nach einem Geysir noch schwebt (endet bei der Landung). */
  steam = 0;
  /** Wind des Sandsturms (Stärke 0–1 je Achse), null = windstill. */
  wind: readonly [number, number] | null = null;

  tick(dead: boolean): void {
    const inp = this.input;
    const active = !dead && !this.sleeping;
    const forward = active ? (inp.isDown('forward') ? 1 : 0) - (inp.isDown('back') ? 1 : 0) || inp.stickY : 0;
    const strafe = active ? (inp.isDown('right') ? 1 : 0) - (inp.isDown('left') ? 1 : 0) || inp.stickX : 0;
    // Der angetippte Sprint hält, bis man die Vorwärtstaste loslässt (Kanten und Schleichen unterbrechen ihn nur)
    if (forward <= 0) this.sprintToggle = false;
    const slow = (this.state?.slow ? 0.45 : 1) * (this.drawProgress > 0 || this.eatProgress > 0 || this.blocking ? 0.35 : 1);
    const fed = this.creative || (this.state?.hunger ?? 20) > 6;
    const move: MoveInput = {
      forward,
      strafe,
      jump: active && inp.isDown('jump'),
      sneak: active && inp.isDown('sneak'),
      sprint: active && fed && (inp.isDown('sprint') || this.sprintToggle),
      yaw: this.yaw,
      speed: slow,
      haste: this.effect(Effect.Eile),
      fins: this.state?.armor[3]?.id === FINS,
      leap: this.effect(Effect.Sprung),
      glide: (this.effect(Effect.Federleicht) > 0 || this.steam > 0) && !inp.isDown('sneak'),
      gravity: inRim(this.body.x) ? RIM_GRAVITY : 1,
    };
    if (this.autoJump && !move.jump && this.stepAhead(move)) move.jump = true;
    this.body.canFly = this.creative;
    if (!this.creative) this.body.flying = false;
    if (this.zip) {
      if (dead || this.sleeping || this.ride) this.zip = null;
      else {
        this.tickZip(move);
        return;
      }
    }
    if (this.ride) {
      this.tickRide(move);
      return;
    }
    if (this.sleeping) {
      this.lastEvents = { landedFrom: 0, jumped: false };
      this.body.vx = this.body.vy = this.body.vz = 0;
    } else {
      const wasGround = this.body.onGround;
      if (this.wind && !this.body.flying && !this.body.inWater && !this.body.onLadder) {
        // Geduckt bietet man weniger Fläche; in der Luft trägt es weiter, darum schwächer
        const k = (this.body.onGround ? 0.021 : 0.0045) * (move.sneak ? 0.4 : 1);
        this.body.vx += this.wind[0] * k;
        this.body.vz += this.wind[1] * k;
      }
      // Dampfsäule eines Geysirs: trägt nach oben, danach schwebt man noch etwas
      if (this.steam > 0) this.steam = this.body.onGround || this.body.inWater ? 0 : this.steam - 1;
      const lift = this.body.flying ? 0 : geyserLift(this.world, this.body.x, this.body.y, this.body.z, this.time());
      if (lift && !move.sneak) {
        this.body.vy = Math.min(lift, this.body.vy + 0.17);
        this.body.fallDistance = 0;
        this.steam = STEAM_GLIDE;
      }
      // Blasen tragen sanft nach oben
      if (this.body.inWater && !move.sneak && ventBelow(this.world, this.body.x, this.body.y + 0.6, this.body.z) >= 0) this.body.vy = Math.min(0.22, this.body.vy + 0.05);
      this.lastEvents = this.body.tick(this.world, move);
      const dy = this.body.y - this.body.prevY;
      // Automatisch erklommene Stufen nicht ruckartig zeigen
      if (wasGround && this.body.onGround && dy > 0.05 && dy <= 0.65) this.stepOffset = Math.min(0.7, this.stepOffset + dy);
    }
    const speed = Math.hypot(this.body.x - this.body.prevX, this.body.z - this.body.prevZ);
    this.prevBobPhase = this.bobPhase;
    this.prevMoving = this.moving;
    if (speed < 2) this.bobPhase += speed * BOB_PER_BLOCK;
    this.moving += ((this.body.onGround && !dead ? Math.min(BOB_MAX, speed) : 0) - this.moving) * 0.4;
    const b = this.body;
    this.send({
      t: 'playerState',
      x: b.x,
      y: b.y,
      z: b.z,
      yaw: this.yaw,
      pitch: this.pitch,
      inWater: b.inWater,
      eyesInWater: b.eyesInWater,
      sprinting: b.sprinting,
      jumped: this.lastEvents.jumped,
      landedFrom: this.creative ? 0 : this.lastEvents.landedFrom,
      onGround: b.onGround,
      sneaking: b.sneaking,
      inLava: b.inLava,
      onLadder: b.onLadder,
      steam: this.steam > STEAM_GLIDE - 10 || undefined,
    });
  }

  /** Ein- bzw. Aussteigen, wie es die Simulation meldet (`mob` = 0: ausgestiegen). */
  setRide(mob: number, seat: number, x: number, y: number, z: number, yaw: number, cart = false, hopper = false, ray = false): void {
    if (!mob) {
      this.ride = null;
      this.leapCharge = 0;
      return;
    }
    const boat = ray ? new RayBody() : hopper ? new HopperBody() : new BoatBody();
    boat.place(x, y, z, yaw);
    this.ride = { id: mob, seat, boat, armed: false, cart };
    const s = ray ? { x, y: y + RAY_SEAT, z } : hopper ? { x, y: y + HOPPER_SEAT, z } : cart ? { x, y: y + 0.12, z } : boatSeat(x, y, z, yaw, seat, seat === 1);
    this.body.setPosition(s.x, s.y, s.z);
    this.body.sneaking = this.body.sprinting = this.body.flying = false;
  }

  /** Fahrt an der Seilrutsche: Rollen (Blockposition), Lage auf dem Seil; `armed` = Tasten seit dem Start losgelassen. */
  zip: { at: Point; to: Point; body: ZipBody; armed: boolean } | null = null;

  startZip(at: Point, to: Point, from: Point, end: Point, speed?: number): void {
    this.zip = { at, to, body: new ZipBody(from, end, speed), armed: false };
    const b = this.body;
    b.flying = b.sprinting = b.sneaking = false;
    b.vx = b.vy = b.vz = 0;
  }

  /** Tempo am Seil in Blöcken pro Tick (für Klang und Blickfeld). */
  get zipSpeed(): number {
    return this.zip ? Math.abs(this.zip.body.v) : 0;
  }

  private tickZip(move: MoveInput): void {
    const z = this.zip!;
    const b = this.body;
    const [dx, dz] = z.body.dir();
    // Ziehen zählt in Blickrichtung: Wer zurückschaut, zieht sich zurück
    const facing = dx * -Math.sin(this.yaw) + dz * -Math.cos(this.yaw) >= 0 ? 1 : -1;
    const hit = z.body.tick(this.world, move.forward * facing);
    [b.prevX, b.prevY, b.prevZ] = [b.x, b.y, b.z];
    const feet = z.body.feet(this.world);
    if (feet) [b.x, b.y, b.z] = feet;
    b.fallDistance = 0;
    b.onGround = b.inWater = b.eyesInWater = b.inLava = b.onLadder = b.sneaking = b.sprinting = false;
    const v = z.body.v;
    const off = (k: number, vy: number): void => {
      this.zip = null;
      [b.vx, b.vy, b.vz] = [dx * v * k, vy, dz * v * k];
    };
    if (!move.jump && !move.sneak) z.armed = true;
    if (!feet) off(0, 0);
    else if (z.armed && move.jump) off(1, 0.36);
    else if (z.armed && move.sneak) off(0.7, 0);
    else if (hit === 'wand') off(-0.25, 0.1);
    else if (hit === 'start') off(0, 0.1);
    else if (hit === 'ziel') {
      const next = onward(this.world, z.to, z.at);
      const [here, there] = [this.world.getBlock(z.to[0], z.to[1], z.to[2]), next ? this.world.getBlockOrUnloaded(...next) : -1];
      // Mit Schwung geht es an der nächsten Rolle gleich weiter
      if (next && there >= 0 && v > 0.1) this.zip = { at: z.to, to: next, body: new ZipBody(ropeEnd(here, z.to[0], z.to[1], z.to[2]), ropeEnd(there, ...next), v), armed: z.armed };
      else off(Math.min(0.55, 0.4 / Math.max(0.1, v)), 0.16);
    }
    this.prevBobPhase = this.bobPhase;
    this.prevMoving = this.moving;
    this.moving *= 0.6;
    this.lastEvents = { landedFrom: 0, jumped: false };
    this.send({ t: 'playerState', x: b.x, y: b.y, z: b.z, yaw: this.yaw, pitch: this.pitch, inWater: false, eyesInWater: false, sprinting: false, jumped: false, landedFrom: 0, onGround: false, zip: true });
  }

  /** Im Kahn: am Ruder selbst fahren, hinten mitfahren. Die Lore lenkt immer die Simulation. */
  private tickRide(move: MoveInput): void {
    const r = this.ride!;
    const b = this.body;
    // Aussteigen mit der Schleichen-Taste (erst nach dem Loslassen, falls sie beim Einsteigen gedrückt war)
    if (!move.sneak) r.armed = true;
    else if (r.armed) {
      r.armed = false;
      this.send({ t: 'dismount' });
      if (!this.ride) return;
    }
    const seen = this.mobs.where(r.id);
    const boat = r.boat;
    if (boat instanceof RayBody) boat.tick(this.world, { forward: move.forward, yaw: this.yaw, pitch: this.pitch, gravity: move.gravity });
    else if (boat instanceof HopperBody) {
      boat.tick(this.world, { forward: move.forward, strafe: move.strafe, jump: move.jump, yaw: this.yaw, gravity: move.gravity });
      this.leapCharge = boat.charge;
      if (boat.leapt) this.onLeap?.(boat.leapt);
    } else if (r.seat === 0 && !r.cart) {
      boat.tick(this.world, { forward: move.forward, turn: move.strafe });
      this.yaw += boat.yaw - boat.prevYaw;
    } else if (seen) {
      [boat.prevX, boat.prevY, boat.prevZ, boat.prevYaw] = [boat.x, boat.y, boat.z, boat.yaw];
      [boat.x, boat.y, boat.z] = [seen.x, seen.y, seen.z];
      const turn = ((seen.yaw - boat.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      boat.yaw += turn;
      this.yaw += turn;
    }
    const s = boat instanceof RayBody ? { x: boat.x, y: boat.y + RAY_SEAT, z: boat.z } : boat instanceof HopperBody ? { x: boat.x, y: boat.y + HOPPER_SEAT, z: boat.z } : r.cart ? { x: boat.x, y: boat.y + 0.12, z: boat.z } : boatSeat(boat.x, boat.y, boat.z, boat.yaw, r.seat, !!seen?.both);
    [b.prevX, b.prevY, b.prevZ] = [b.x, b.y, b.z];
    [b.x, b.y, b.z] = [s.x, s.y, s.z];
    b.vx = b.vy = b.vz = b.fallDistance = 0;
    b.onGround = b.inWater = b.eyesInWater = b.inLava = b.onLadder = b.sneaking = b.sprinting = false;
    if (boat instanceof RayBody) {
      b.inWater = boat.inWater;
      b.eyesInWater = FLUID_KIND[this.world.getBlock(Math.floor(b.x), Math.floor(b.y + RAY_EYE), Math.floor(b.z))] === 1;
    }
    this.prevBobPhase = this.bobPhase;
    this.prevMoving = this.moving;
    this.moving *= 0.6;
    this.lastEvents = { landedFrom: 0, jumped: false };
    this.send({
      t: 'playerState',
      x: b.x,
      y: b.y,
      z: b.z,
      yaw: this.yaw,
      pitch: this.pitch,
      inWater: b.inWater,
      eyesInWater: b.eyesInWater,
      sprinting: false,
      jumped: false,
      landedFrom: 0,
      onGround: false,
      ride: r.seat === 0 && !r.cart ? [boat.x, boat.y, boat.z, boat.yaw] : undefined,
      drive: r.cart ? move.forward : undefined,
    });
  }

  get lastPhysics(): PhysicsEvents {
    return this.lastEvents;
  }

  /** Schub aus der Simulation (Rückstoss, Explosion). */
  push(vx: number, vy: number, vz: number): void {
    const b = this.body;
    if (b.flying || this.ride) return;
    b.vx = b.vx * 0.5 + vx;
    b.vz = b.vz * 0.5 + vz;
    b.vy = Math.max(b.vy, 0) * 0.5 + vy;
    b.onGround = false;
  }

  /** Kamera kippt weg von der Trefferrichtung. */
  hurt(yaw: number): void {
    const from = yaw - this.yaw;
    // Ohne Richtung (Sturz, Hunger, Feuer) kippt der Blick zur Seite
    this.hurtFrom = Math.abs(Math.sin(from)) < 0.02 && Math.cos(from) > 0 ? -Math.PI / 2 : from;
    this.hurtLeft = 1;
  }

  /** Stufe eines aktiven Elixiers (0 = nicht aktiv). */
  effect(e: Effect): number {
    return this.state?.effects.find((a) => a[0] === e)?.[1] ?? 0;
  }

  held(): PlayerSnapshot['main'][number] {
    return this.state?.main[this.selected] ?? null;
  }

  /** Stärke des nächsten Schlags (0–1) für die Anzeige am Fadenkreuz. */
  get attackCharge(): number {
    const speed = getItem(this.held()?.id ?? 0)?.tool?.attackSpeed ?? 4;
    return Math.min(1, (this.clock - this.lastAttack) * speed);
  }

  /** Pro Frame: Maus, Doppeltipp-Gesten, Interaktion. */
  frame(dt: number, camera: THREE.PerspectiveCamera, alpha: number, sensitivity: number, invertY: boolean, canInteract: boolean, shake = true): void {
    this.clock += dt;
    // Nach einem Wechsel muss die neue Waffe erst bereit werden (wie in der Simulation)
    if (this.selected !== this.lastSelected) {
      this.lastSelected = this.selected;
      this.lastAttack = this.clock;
    }
    const inp = this.input;
    // Nur beim Spielen umschauen: Ist ein Fenster offen, bewegt die Maus bloss den Zeiger
    if (inp.locked && !this.sleeping && canInteract) {
      const k = 0.0022 * (sensitivity / 100) * (this.drawProgress > 0.5 ? 0.7 : 1) * (this.zooming ? 0.25 : 1);
      const dYaw = -inp.mouseDX * k;
      const dPitch = -inp.mouseDY * k * (invertY ? -1 : 1);
      this.yaw += dYaw;
      this.pitch += dPitch;
      this.onLook?.(dYaw, dPitch);
      const lim = Math.PI / 2 - 0.001;
      this.pitch = Math.max(-lim, Math.min(lim, this.pitch));
      this.yaw = ((this.yaw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);

      if (inp.wasPressed('jump')) {
        if (this.creative && this.clock - this.lastJumpTap < DOUBLE_TAP) {
          this.body.flying = !this.body.flying;
          this.lastJumpTap = -10;
        } else this.lastJumpTap = this.clock;
      }
      // Antippen genügt: Der Sprint hält, bis man stehen bleibt
      if (inp.wasPressed('sprint')) this.sprintToggle = true;
    }

    // Kamera (interpoliert zwischen Ticks)
    const b = this.body;
    // In der Lore sitzt die Kamera genau dort, wo der Wagen gezeichnet wird, sonst hinkte sie hinterher
    const cart = this.ride?.cart ? this.mobs.where(this.ride.id) : null;
    const x = cart ? cart.x : b.prevX + (b.x - b.prevX) * alpha;
    const y = cart ? cart.y + 0.12 : b.prevY + (b.y - b.prevY) * alpha;
    const z = cart ? cart.z : b.prevZ + (b.z - b.prevZ) * alpha;
    this.mobs.pinned = null;
    if (this.ride) {
      const k = this.ride.boat;
      if (this.ride.seat === 0 && !this.ride.cart) this.mobs.pinned = { id: this.ride.id, x: k.prevX + (k.x - k.prevX) * alpha, y: k.prevY + (k.y - k.prevY) * alpha, z: k.prevZ + (k.z - k.prevZ) * alpha, yaw: k.prevYaw + (k.yaw - k.prevYaw) * alpha, duck: this.leapCharge };
    }
    this.eye += ((this.sleeping ? 0.35 : this.ride ? (this.ride.boat instanceof RayBody ? RAY_EYE : 1.12 - this.leapCharge * 0.22) : this.zip ? 1.28 : b.eyeHeight) - this.eye) * approach(0.5, dt);
    this.stepOffset *= Math.max(0, 1 - dt * 14);
    camera.position.set(x, y + this.eye - this.stepOffset, z);
    this.eyeAt.copy(camera.position);
    camera.rotation.set(this.sleeping ? 0.5 : this.pitch, this.yaw, this.sleeping ? 0.35 : 0);
    const pull = this.drawProgress;
    const wantFov = (b.sprinting ? 1.15 : 1) * (b.flying ? 1.1 : 1) * (this.state?.slow ? 0.94 : 1) * (1 - 0.15 * pull * pull) * (b.eyesInWater ? 0.86 : 1) * (this.zooming ? 0.17 : 1) * (1 + this.zipSpeed * 0.16);
    this.fovScale += (wantFov - this.fovScale) * approach(0.5, dt);

    // Gezielt wird vom ruhigen Auge aus, erst danach wippt und kippt das Bild
    this.updateTargets(camera);
    this.resolveTap();
    this.bob = viewBob(this.prevBobPhase + (this.bobPhase - this.prevBobPhase) * alpha, b.flying || !shake ? 0 : this.prevMoving + (this.moving - this.prevMoving) * alpha);
    this.hurtLeft = Math.max(0, this.hurtLeft - dt / HURT_SECONDS);
    this.sway(camera, shake ? 1 : 0.3);

    this.breakCooldown = Math.max(0, this.breakCooldown - dt);
    this.placeCooldown = Math.max(0, this.placeCooldown - dt);
    // Fernglas: solange die Taste gehalten wird
    this.zooming = inp.locked && canInteract && !this.sleeping && !!getItem(this.held()?.id ?? 0)?.zoom && inp.buttons.has(2);
    if (!inp.locked || !canInteract || this.sleeping) {
      this.setBlocking(false);
      this.resetBreak();
      this.eatProgress = 0;
      this.cancelDraw();
      return;
    }
    if (this.blocking) this.resetBreak();
    else if (getItem(this.held()?.id ?? 0)?.plan) {
      // Bauplan in der Hand: Linksklick legt weg, statt abzubauen
      this.resetBreak();
      if (inp.clicked.has(0)) this.onPlan?.(false);
    } else this.primary(dt);
    const used = this.secondary(dt);
    this.offhand(dt, used);
    if (inp.wasPressed('swap')) this.send({ t: 'swapHands' });

    // Mittelklick: Block wählen
    if (inp.clicked.has(1) && this.target) this.send({ t: 'pickBlock', id: blockItem(this.target.id) });
    // Item fallen lassen
    // Kurzes Antippen genügt zum Aussteigen, auch zwischen zwei Ticks
    if (this.ride?.armed && inp.wasPressed('sneak')) {
      this.ride.armed = false;
      this.send({ t: 'dismount' });
    }
    if (inp.wasPressed('drop')) this.send({ t: 'drop', all: inp.isDown('sneak') });
  }

  /** Bewegt die Kamera um das Wippen beim Laufen und das Kippen nach einem Treffer. */
  private sway(camera: THREE.PerspectiveCamera, tilt: number): void {
    const { x, y, roll, pitch } = this.bob;
    if (this.moving > 1e-4) {
      camera.position.add(offset.set(-x, -y, 0).applyQuaternion(camera.quaternion));
      camera.quaternion.multiply(turn.setFromEuler(angles.set(-pitch, 0, -roll)));
    }
    const a = hurtTilt(this.hurtLeft) * tilt;
    // Der Kopf wird von der Quelle weggestossen: von vorn nach hinten, von der Seite zur anderen
    if (a) camera.quaternion.multiply(turn.setFromAxisAngle(offset.set(Math.cos(this.hurtFrom), 0, -Math.sin(this.hurtFrom)), a));
  }

  /** Zielrichtung des letzten Bilds: Bildmitte oder die Stelle unter dem Finger. */
  readonly ray = new THREE.Vector3(0, 0, -1);
  /** Ohne Fadenkreuz: Es wird dorthin gezielt, wo der Finger tippt. */
  fingerOnly = false;

  private aimDir(camera: THREE.PerspectiveCamera): THREE.Vector3 {
    const a = this.input.aim;
    if (!a || !this.fingerOnly) return this.lookDir();
    camera.updateMatrixWorld();
    return new THREE.Vector3(a.x, a.y, 0.5).unproject(camera).sub(camera.position).normalize();
  }

  /** Getippt: Was darunter liegt, entscheidet zwischen Benutzen (rechts) und Zuschlagen (links). */
  private resolveTap(): void {
    const inp = this.input;
    if (!inp.tapped) return;
    inp.clicked.add(this.entity && !(this.entity.kind === 'mob' && reactsTo(this.entity.type, this.held()?.id ?? 0)) ? 0 : 2);
  }

  /** Welche Maustaste «Halten» am Handy bedeutet: Essen, Bogen und Schild rechts, alles andere links. */
  holdButton(): 0 | 2 {
    const def = getItem(this.held()?.id ?? 0);
    if (!def) return 0;
    if (def.bow || def.shield || def.zoom) return 2;
    return def.food && (def.food.always || this.creative || (this.state?.hunger ?? 20) < 20) ? 2 : 0;
  }

  /** Block, zu dem eine Anzeige gehört (am Handy auch ohne Berührung). */
  gaze: RayHit | null = null;
  private readonly gazeDir = new THREE.Vector3();

  private updateTargets(camera: THREE.PerspectiveCamera): void {
    const dir = this.aimDir(camera);
    this.ray.copy(dir);
    const o = camera.position;
    // Mit dem Finger gibt es ohne Berührung kein Ziel (ausser mit Fadenkreuz)
    const reach = this.creative ? REACH_CREATIVE : REACH_SURVIVAL;
    if (this.fingerOnly && !this.input.aim) {
      this.target = this.entity = null;
      // Schildchen gibt es trotzdem: zu dem, was in der Bildmitte steht
      const mid = camera.getWorldDirection(this.gazeDir);
      this.gaze = raycast(this.world, o.x, o.y, o.z, mid.x, mid.y, mid.z, reach);
      return;
    }
    this.target = raycast(this.world, o.x, o.y, o.z, dir.x, dir.y, dir.z, reach);
    const max = Math.min(this.creative ? REACH_CREATIVE : ENTITY_REACH, this.target?.distance ?? Infinity);
    const m = this.mobs.pick(o.x, o.y, o.z, dir.x, dir.y, dir.z, max, this.ride?.id);
    const p = this.players.pick(o.x, o.y, o.z, dir.x, dir.y, dir.z, m ? m.distance : max, rayBox);
    this.entity = p ? { kind: 'player', id: p.id, type: -1 } : m ? { kind: 'mob', id: m.id, type: m.type } : null;
    this.gaze = this.entity ? null : this.target;
  }

  /** Linke Maustaste: angreifen oder abbauen. */
  private primary(dt: number): void {
    const inp = this.input;
    const click = inp.clicked.has(0);
    if (click && this.entity) {
      this.send(this.entity.kind === 'mob' ? { t: 'attack', mob: this.entity.id } : { t: 'attackPlayer', player: this.entity.id });
      this.lastAttack = this.clock;
      this.onSwing?.();
      this.resetBreak();
      // Erst nach erneutem Klick wieder Blöcke abbauen
      this.breakCooldown = 0.35;
      return;
    }
    const t = this.entity ? null : this.target;
    // Auch ein Klick zählt, der zwischen zwei Bildern schon wieder losgelassen wurde
    if ((inp.buttons.has(0) || click) && t) this.updateBreaking(t, dt, click);
    else {
      this.resetBreak();
      if (click) {
        this.lastAttack = this.clock;
        this.onSwing?.();
      }
    }
  }

  /** Klick mit dem Bauplan-Werkzeug: true = rechts (Ecke setzen, bauen), false = links (weglegen). */
  onPlan: ((use: boolean) => void) | null = null;

  /** Schaut gerade durch das Fernglas. */
  zooming = false;

  /** Schild oben? (für Haltung und Tempo) */
  blocking = false;

  /** Ein Block wurde gesetzt (die Hand senkt sich kurz) bzw. ein Bissen gekaut. */
  onUsed: (() => void) | null = null;
  onChew: ((item: number) => void) | null = null;
  /** Isst gerade aus der Nebenhand. */
  eatingOff = false;
  private chewTick = 0;

  /** Führt das Essen fort; gibt true zurück, wenn der letzte Bissen geschluckt ist. */
  private eat(dt: number, item: number, off: boolean): boolean {
    this.eatingOff = off;
    this.eatProgress += dt / EAT_SECONDS;
    // Nach dem Hinführen alle vier Ticks ein Biss
    const bite = Math.floor((this.eatProgress * EAT_SECONDS * TICKS_PER_SECOND) / 4);
    if (bite !== this.chewTick && this.eatProgress > 0.2) this.onChew?.(item);
    this.chewTick = bite;
    if (this.eatProgress < 1) return false;
    this.eatProgress = 0;
    return true;
  }

  private setBlocking(on: boolean): void {
    if (on === this.blocking) return;
    this.blocking = on;
    this.send({ t: 'block', on });
  }

  /** Schild in einer der Hände und – wenn die Haupthand nichts zu tun hatte – Item der Nebenhand. */
  private offhand(dt: number, used: boolean): void {
    const inp = this.input;
    const down = inp.buttons.has(2) || inp.clicked.has(2);
    const off = this.state?.offhand ?? null;
    const def = off ? getItem(off.id) : undefined;
    const main = getItem(this.held()?.id ?? 0);
    this.setBlocking(down && !this.ride && (!!main?.shield || (!used && !!def?.shield)));
    if (!down || used || !def || def.shield || main?.shield) return;
    if (def.food && (def.food.always || this.creative || (this.state?.hunger ?? 20) < 20)) {
      if (this.eat(dt, off!.id, true)) this.send({ t: 'eat', off: true });
      return;
    }
    const click = inp.clicked.has(2);
    if (def.block === undefined || !this.target || this.entity || (!click && this.placeCooldown > 0)) return;
    if (this.placeBlock(this.target, true)) this.onSwing?.();
    this.placeCooldown = PLACE_DELAY;
  }

  /**
   * Rechte Maustaste: Kreatur oder Block benutzen, essen, Bogen spannen, Item anwenden, platzieren.
   * Gibt true zurück, wenn die Haupthand damit beschäftigt ist.
   */
  private secondary(dt: number): boolean {
    const inp = this.input;
    const t = this.target;
    const held = this.held();
    const def = held ? getItem(held.id) : undefined;
    const click = inp.clicked.has(2);
    const down = inp.buttons.has(2) || click;
    if (!down) {
      this.eatProgress = 0;
      if (this.drawProgress > 0) {
        this.send({ t: 'releaseBow' });
        this.drawProgress = 0;
        this.onSwing?.();
      }
      return false;
    }
    if (click && this.entity?.kind === 'mob') {
      this.send({ t: 'useMob', mob: this.entity.id });
      this.onSwing?.();
      this.placeCooldown = 0.3;
      return true;
    }
    // Schleichend setzt man an Truhen und Co. Blöcke an; mit leerer Hand, an Muschel und Wabenkorb greift man trotzdem zu
    const kind = t ? getBlock(t.id).kind : 'normal';
    const reach = !inp.isDown('sneak') || !held || kind === 'riesenmuschel' || (kind === 'wabenkorb' && def?.block === undefined);
    if (t && !this.entity && getBlock(t.id).interactive && reach) {
      if (click) {
        this.send({ t: 'useBlock', x: t.x, y: t.y, z: t.z, hy: t.hy });
        this.onSwing?.();
        this.placeCooldown = 0.3;
      }
      this.eatProgress = 0;
      return true;
    }
    if (!def || !held) return false;
    if (def.zoom) return true;
    if (def.plan) {
      if (click) {
        this.onPlan?.(true);
        this.onSwing?.();
      }
      return true;
    }
    // Bogen spannen
    if (def.bow) {
      const arrows = this.creative || (this.state?.main.some((s) => s?.id === ARROW) ?? false);
      if (!arrows) return false;
      if (this.drawProgress === 0) this.send({ t: 'drawBow' });
      this.drawProgress = Math.min(1, this.drawProgress + dt);
      return true;
    }
    this.cancelDraw();
    const plantable = def.block !== undefined && t && FARMLAND.includes(t.id) && t.ny === 1;
    const food = def.food;
    if (food && !plantable && (food.always || this.creative || (this.state?.hunger ?? 20) < 20)) {
      if (this.eat(dt, held.id, false)) this.send({ t: 'eat' });
      return true;
    }
    // Isst gerade aus der Nebenhand? Dann nicht zurücksetzen
    if (!getItem(this.state?.offhand?.id ?? 0)?.food) this.eatProgress = 0;
    if (def.throwable) {
      if (click || this.placeCooldown <= 0) {
        this.send({ t: 'throwItem' });
        this.onSwing?.();
        this.placeCooldown = 0.25;
      }
      return true;
    }
    if (def.horn || def.bag || def.relic) {
      if (click) {
        this.send({ t: 'throwItem' });
        this.onSwing?.();
      }
      return true;
    }
    if (def.chart) {
      if (click) this.onChart?.();
      return true;
    }
    if (def.roll) {
      if (click) this.onRoll?.();
      return true;
    }
    if (def.sketch) {
      if (click && this.onSketch?.()) {
        this.send({ t: 'throwItem' });
        this.onSwing?.();
      }
      return true;
    }
    if (def.cart) {
      if (click && t && isRail(t.id) && !this.entity) {
        this.send({ t: 'useItem', hit: hitOf(t) });
        this.onSwing?.();
      }
      return true;
    }
    if (def.rod) {
      if (click) {
        this.send({ t: 'useRod' });
        this.onSwing?.();
      }
      return true;
    }
    if (!click && this.placeCooldown > 0) return def.block !== undefined;
    if (def.bucket || def.boat || held.id === BOTTLE) {
      if (!click) return true;
      const d = this.lookDir();
      const o = { x: this.body.x, y: this.body.y + this.eye, z: this.body.z };
      const f = def.boat || def.bucket === 'leer' || held.id === BOTTLE ? raycast(this.world, o.x, o.y, o.z, d.x, d.y, d.z, REACH_SURVIVAL + 0.5, true) : t;
      if (f) {
        this.send({ t: 'useItem', hit: hitOf(f) });
        this.onSwing?.();
      }
      return true;
    }
    // Kletterseil ins Leere: den Haken werfen
    if (held.id === ROPE[0] && !t && !this.entity) {
      if (click) {
        this.send({ t: 'throwItem' });
        this.onSwing?.();
      }
      return true;
    }
    if (!t || this.entity) return false;
    const tool = def.tool?.type;
    if (tool === 'hacke' || (tool === 'schaufel' && t.id === GRASS) || held.id === COMPOST) {
      if (click || held.id === COMPOST) {
        this.send({ t: 'useItem', hit: hitOf(t) });
        this.onSwing?.();
        this.placeCooldown = PLACE_DELAY;
      }
      return true;
    }
    if (def.block === undefined) return false;
    if (this.placeBlock(t)) {
      this.placeCooldown = PLACE_DELAY;
      this.onSwing?.();
    } else if (click) this.placeCooldown = PLACE_DELAY;
    return true;
  }

  private cancelDraw(): void {
    if (this.drawProgress <= 0) return;
    this.drawProgress = 0;
    this.send({ t: 'releaseBow', cancel: true });
  }

  private resetBreak(): void {
    this.breaking = null;
    this.breakProgress = 0;
  }

  private updateBreaking(t: RayHit, dt: number, fresh: boolean): void {
    // Der erste Schlag auf Rahmen und Vitrine nimmt nur heraus, was darin steckt
    if (knockable(exhibitAt(this.world, t.x, t.y, t.z))) {
      if (!fresh && this.breakCooldown > 0) return;
      this.send({ t: 'knock', x: t.x, y: t.y, z: t.z });
      this.resetBreak();
      this.breakCooldown = 0.5;
      this.onSwing?.();
      return;
    }
    if (this.creative) {
      if (fresh || this.breakCooldown <= 0) {
        this.send({ t: 'breakBlock', seq: ++this.seq, x: t.x, y: t.y, z: t.z });
        this.breakCooldown = CREATIVE_BREAK_DELAY;
        this.onSwing?.();
      }
      return;
    }
    const b = this.breaking;
    if (!b || b.x !== t.x || b.y !== t.y || b.z !== t.z) {
      if (this.breakCooldown > 0 && !fresh) return;
      this.breaking = { x: t.x, y: t.y, z: t.z };
      this.breakProgress = 0;
      this.send({ t: 'startBreak', x: t.x, y: t.y, z: t.z });
    }
    this.onSwing?.();
    const held = this.held();
    const ticks = breakTicks(t.id, held?.id ?? null, {
      haste: runeLevel(held, Rune.Flinkheit),
      underwater: this.body.eyesInWater,
      airborne: !this.body.onGround && !this.body.onLadder && !this.body.inWater,
    });
    if (!Number.isFinite(ticks)) return;
    this.chipTimer -= dt;
    if (this.chipTimer <= 0) {
      this.chipTimer = 0.2;
      this.onChip?.(t);
    }
    this.breakProgress += ticks <= 0 ? 1 : (dt * TICKS_PER_SECOND) / ticks;
    if (this.breakProgress >= 1) {
      this.send({ t: 'breakBlock', seq: ++this.seq, x: t.x, y: t.y, z: t.z });
      this.resetBreak();
      // Ganz schnelle Blöcke lassen sich ohne Pause hintereinander abbauen
      this.breakCooldown = ticks <= 1 ? 0.06 : BREAK_COOLDOWN;
    }
  }

  /** Hinweis, warum sich etwas hier nicht anbringen lässt. */
  onHint: ((text: string) => void) | null = null;

  private placeBlock(t: RayHit, off = false): boolean {
    const held = off ? (this.state?.offhand ?? null) : this.held();
    const id = held ? getItem(held.id)?.block : undefined;
    if (id === undefined) return false;
    const hit = hitOf(t);
    const cells = resolvePlacement((x, y, z) => this.world.getBlockOrUnloaded(x, y, z), id, hit, this.yaw, this.pitch);
    if (typeof cells === 'string') {
      if (id === ROPE[0] && this.input.clicked.has(2)) this.onHint?.(cells);
      return false;
    }
    const me = this.body.box();
    for (const c of cells)
      for (const b of collisionBoxes(c.id, () => 0, c.x, c.y, c.z))
        if (new AABB(c.x + b[0] / 16, c.y + b[1] / 16, c.z + b[2] / 16, c.x + b[3] / 16, c.y + b[4] / 16, c.z + b[5] / 16).intersects(me)) return false;
    this.onPredict?.(cells);
    if (!off) this.onUsed?.();
    this.send({ t: 'placeBlock', seq: ++this.seq, x: cells[0].x, y: cells[0].y, z: cells[0].z, id, hit, yaw: this.yaw, pitch: this.pitch, off: off || undefined });
    return true;
  }

  lookDir(): THREE.Vector3 {
    const cp = Math.cos(this.pitch);
    return new THREE.Vector3(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
  }

  facingName(): string {
    const d = this.lookDir();
    if (Math.abs(d.x) > Math.abs(d.z)) return d.x > 0 ? 'Osten (+X)' : 'Westen (−X)';
    return d.z > 0 ? 'Süden (+Z)' : 'Norden (−Z)';
  }

  /** Sucht eine freie Position ab (x, z) nach oben. */
  findFreeSpot(x: number, y: number, z: number): number {
    for (let yy = Math.max(1, Math.floor(y)); yy < 255; yy++) {
      const box = AABB.fromFeet(x, yy, z, PLAYER_HALF_WIDTH, 1.8);
      let free = true;
      for (let by = Math.floor(box.minY); by <= Math.floor(box.maxY) && free; by++)
        for (let bz = Math.floor(box.minZ); bz <= Math.floor(box.maxZ) && free; bz++)
          for (let bx = Math.floor(box.minX); bx <= Math.floor(box.maxX); bx++) {
            if (getBlock(this.world.getBlock(bx, by, bz)).solid) {
              free = false;
              break;
            }
          }
      const below = getBlock(this.world.getBlock(Math.floor(x), yy - 1, Math.floor(z)));
      if (free && (below.solid || below.liquid)) return yy;
    }
    return Math.floor(y);
  }
}
