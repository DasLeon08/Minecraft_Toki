/** Fahrzeuge: Kahn (zwei Plätze, wird gerudert) und Lore (ein Platz, rollt auf Schienen). */
import { FLUID_HEIGHT, FLUID_KIND, IRON_BLOCK, LILY_PAD, OAK_PLANKS } from '../registry/blocks';
import { MobType } from '../mobs/registry';
import type { Mob } from '../mobs/Mob';
import { AABB } from '../physics/aabb';
import { BOAT_HALF_WIDTH, BOAT_HEIGHT, BoatBody, boatSeat } from '../physics/boat';
import { CartBody } from '../physics/cart';
import { HOPPER_SEAT } from '../physics/hopper';
import { RAY_SEAT } from '../physics/ray';
import { carryTick } from '../mobs/reef';
import { collides } from '../physics/move';
import { isRail } from '../world/rails';
import type { PlaceHit } from './placement';
import type { PlayerState } from './PlayerState';
import type { Sim } from './Sim';

const SEATS = 2;
/** Ab dieser Strecke in einer Lore gibt es das Ziel «Freie Fahrt». */
const RIDE_GOAL = 60;

export const isCart = (m: Mob): boolean => m.def.type === MobType.Lore;
export const isRay = (m: Mob): boolean => m.def.type === MobType.Riffrochen;
export const isHopper = (m: Mob): boolean => m.def.type === MobType.Huepfer;

export class Vehicles {
  /** Fahrverhalten leerer Kähne. */
  private readonly bodies = new Map<number, BoatBody>();
  private readonly carts = new Map<number, CartBody>();

  constructor(private readonly sim: Sim) {}

  /** Setzt einen Kahn an die angeklickte Stelle. */
  place(p: PlayerState, hit: PlaceHit): boolean {
    const { sim } = this;
    const id = sim.world.getBlock(hit.x, hit.y, hit.z);
    const water = FLUID_KIND[id] === 1;
    const x = hit.x + hit.hx + (water ? 0 : hit.nx * BOAT_HALF_WIDTH);
    const y = water ? hit.y + FLUID_HEIGHT[id] / 16 - 0.1 : hit.y + (hit.ny > 0 ? hit.hy + 0.01 : hit.ny < 0 ? -BOAT_HEIGHT : 0);
    const z = hit.z + hit.hz + (water ? 0 : hit.nz * BOAT_HALF_WIDTH);
    const box = AABB.fromFeet(x, y, z, BOAT_HALF_WIDTH, BOAT_HEIGHT);
    if (collides(sim.world, box)) {
      sim.notice(p, 'Hier ist zu wenig Platz für den Kahn.');
      return false;
    }
    for (const m of sim.mobs.list.values()) if (m.dying === 0 && box.intersects(m.box())) return false;
    sim.mobs.add(MobType.Kahn, x, y, z, { yaw: p.yaw });
    p.consumeHeld();
    sim.sound('place', x, y, z, OAK_PLANKS);
    return true;
  }

  /** Stellt eine Lore auf die angeklickte Schiene. */
  placeCart(p: PlayerState, hit: PlaceHit): boolean {
    const { sim } = this;
    if (!isRail(sim.world.getBlock(hit.x, hit.y, hit.z))) {
      sim.notice(p, 'Eine Lore braucht Schienen.');
      return false;
    }
    if (this.cartAt(hit.x, hit.y, hit.z)) return false;
    const m = sim.mobs.add(MobType.Lore, hit.x + 0.5, hit.y + 0.1, hit.z + 0.5, { yaw: p.yaw });
    this.body(m);
    p.consumeHeld();
    sim.sound('place', m.x, m.y, m.z, IRON_BLOCK);
    return true;
  }

  /** Lore, die gerade in dieser Zelle steht. */
  cartAt(x: number, y: number, z: number): Mob | null {
    for (const m of this.sim.mobs.list.values()) {
      if (!isCart(m) || m.dying > 0) continue;
      const c = this.body(m).cell;
      if (c[0] === x && c[1] === y && c[2] === z) return m;
    }
    return null;
  }

  private body(m: Mob): CartBody {
    let b = this.carts.get(m.id);
    if (!b) {
      b = new CartBody();
      b.place(this.sim.world, m.x, m.y, m.z, m.yaw);
      this.carts.set(m.id, b);
      this.show(m, b);
    }
    return b;
  }

  private show(m: Mob, b: CartBody): void {
    [m.x, m.y, m.z, m.yaw, m.headPitch] = [b.x, b.y, b.z, b.yaw, b.tilt];
    m.onGround = b.onRail || b.onGround;
  }

  mount(p: PlayerState, m: Mob): void {
    const { sim } = this;
    if (p.vehicle || p.sleeping || p.dead) return;
    const cart = isCart(m);
    const hopper = isHopper(m);
    const ray = isRay(m);
    const seat = [...Array(cart || hopper || ray ? 1 : SEATS).keys()].find((s) => !m.riders[s]);
    if (seat === undefined) {
      sim.notice(p, cart ? 'Die Lore ist besetzt.' : hopper ? 'Hier sitzt schon jemand.' : 'Der Kahn ist voll.');
      return;
    }
    m.riders[seat] = p.id;
    p.vehicle = m.id;
    p.seat = seat;
    p.ridden = 0;
    p.dirty = true;
    this.bodies.delete(m.id);
    this.sit(p, m);
    sim.emit({ t: 'ride', mob: m.id, seat, x: m.x, y: m.y, z: m.z, yaw: m.yaw, cart, hopper, ray }, p.id);
    if (ray) {
      m.path = null;
      sim.goal(p, 'rochen');
    } else if (hopper) {
      m.path = null;
      sim.goal(p, 'huepfer');
    } else if (!cart) sim.goal(p, 'kahn');
  }

  private sit(p: PlayerState, m: Mob): void {
    if (isCart(m)) {
      [p.x, p.y, p.z] = [m.x, m.y + 0.12, m.z];
      return;
    }
    if (isRay(m)) {
      [p.x, p.y, p.z] = [m.x, m.y + RAY_SEAT, m.z];
      return;
    }
    if (isHopper(m)) {
      [p.x, p.y, p.z] = [m.x, m.y + HOPPER_SEAT, m.z];
      return;
    }
    const s = boatSeat(m.x, m.y, m.z, m.yaw, p.seat, m.riders.filter(Boolean).length > 1);
    [p.x, p.y, p.z] = [s.x, s.y, s.z];
  }

  /** Steigt aus: möglichst auf festen Boden neben dem Kahn, sonst auf den Kahn. */
  dismount(p: PlayerState): void {
    if (!p.vehicle) return;
    const { sim } = this;
    const m = sim.mobs.list.get(p.vehicle);
    p.vehicle = 0;
    p.dirty = true;
    if (m) {
      m.riders[p.seat] = 0;
      m.vx = m.vy = m.vz = m.fallDistance = 0;
      if (isHopper(m)) m.home = [m.x, m.y, m.z];
      let spot: [number, number, number] | null = null;
      // Seitlich zuerst; aus der Lore geht es neben das Gleis
      for (let i = 0; i < 8 && !spot; i++) {
        const a = m.yaw + [0, 4, 1, 3, 5, 7, 2, 6][i] * (Math.PI / 4);
        const [x, z] = [m.x + Math.cos(a) * 1.35, m.z - Math.sin(a) * 1.35];
        for (const dy of [1, 0, -1]) {
          const y = Math.floor(m.y + 0.2) + dy;
          const feet = AABB.fromFeet(x, y + 0.01, z, 0.3, 1.8);
          if (!collides(sim.world, feet) && collides(sim.world, feet.offset(0, -0.2, 0))) {
            spot = [x, y + 0.01, z];
            break;
          }
        }
      }
      [p.x, p.y, p.z] = spot ?? [m.x, m.y + m.def.height + 0.05, m.z];
    }
    p.seat = 0;
    sim.emit({ t: 'ride', mob: 0, seat: 0, x: p.x, y: p.y, z: p.z, yaw: p.yaw }, p.id);
    sim.emit({ t: 'teleport', x: p.x, y: p.y, z: p.z }, p.id);
  }

  /** Meldung der steuernden Person: Lage des Kahns. */
  steer(p: PlayerState, pose: unknown): void {
    const m = this.sim.mobs.list.get(p.vehicle);
    if (!m || isCart(m) || p.seat !== 0 || !Array.isArray(pose) || pose.length !== 4 || !pose.every(Number.isFinite)) return;
    const [x, y, z, yaw] = pose as number[];
    if (Math.hypot(x - p.x, y - p.y, z - p.z) > 2) return;
    [m.x, m.y, m.z, m.yaw] = [x, y, z, yaw];
  }

  /** Gerittenes Tier: Die Lage kommt von der reitenden Person. Gibt false zurück, wenn niemand (mehr) darauf sitzt. */
  ridden(m: Mob): boolean {
    const p = this.sim.players.get(m.riders[0]);
    if (!p || p.vehicle !== m.id) {
      m.riders[0] = 0;
      return false;
    }
    if (p.dead || Math.hypot(p.x - m.x, p.y - m.y, p.z - m.z) > 8) {
      this.dismount(p);
      return false;
    }
    m.fallDistance = 0;
    if (isRay(m)) carryTick(this.sim, m, p);
    const w = this.sim.world;
    const at = FLUID_KIND[w.getBlock(Math.floor(m.x), Math.floor(m.y + 0.4), Math.floor(m.z))];
    m.inWater = at === 1;
    m.inLava = at === 2;
    return true;
  }

  /** Alle Personen steigen aus (Kahn zerbricht oder verschwindet). */
  empty(m: Mob): void {
    for (const id of [...m.riders]) {
      const p = id ? this.sim.players.get(id) : undefined;
      if (p?.vehicle === m.id) this.dismount(p);
    }
    m.riders.length = 0;
    this.bodies.delete(m.id);
    this.carts.delete(m.id);
  }

  /** Anstossen: Wer gegen eine Lore läuft, schiebt sie; Loren schieben einander. */
  private pushes(m: Mob, b: CartBody): [number, number] {
    const { sim } = this;
    let px = 0;
    let pz = 0;
    const rider = sim.players.get(m.riders[0]);
    if (rider && rider.drive) {
      px -= Math.sin(rider.yaw) * 0.02 * rider.drive;
      pz -= Math.cos(rider.yaw) * 0.02 * rider.drive;
    }
    for (const p of sim.players.values()) {
      if (p.dead || p.vehicle || p.sneaking || Math.abs(p.y - m.y) > 1.2) continue;
      const [dx, dz] = [m.x - p.x, m.z - p.z];
      const d = Math.hypot(dx, dz);
      if (d > 0.95 || d < 1e-3) continue;
      px += (dx / d) * 0.05;
      pz += (dz / d) * 0.05;
    }
    for (const o of sim.mobs.list.values()) {
      if (o === m || !isCart(o) || o.dying > 0 || Math.abs(o.y - m.y) > 0.9) continue;
      const [dx, dz] = [m.x - o.x, m.z - o.z];
      const d = Math.hypot(dx, dz);
      if (d > 1.02 || d < 1e-3) continue;
      // Schwung der schnelleren Lore geht über, dazu ein sanfter Abstand
      const [vx, vz] = this.body(o).velocity();
      const [ux, uz] = b.velocity();
      const hit = Math.max(0, ((vx - ux) * dx + (vz - uz) * dz) / d);
      px += (dx / d) * (hit * 0.5 + 0.012);
      pz += (dz / d) * (hit * 0.5 + 0.012);
    }
    return [px, pz];
  }

  private tickCart(m: Mob): void {
    const { sim } = this;
    const p = sim.players.get(m.riders[0]);
    if (m.riders[0] && (!p || p.vehicle !== m.id)) m.riders[0] = 0;
    else if (p?.dead) this.dismount(p);
    const b = this.body(m);
    const w = sim.world;
    if (!w.hasColumn(Math.floor(m.x) >> 4, Math.floor(m.z) >> 4)) return;
    // Rückstoss durch Treffer und Explosionen
    const [px, pz] = this.pushes(m, b);
    const [ox, oz] = [m.x, m.z];
    b.tick(w, { pushX: px + m.vx * 0.5, pushZ: pz + m.vz * 0.5, loaded: m.riders[0] > 0 });
    m.vx = m.vy = m.vz = 0;
    this.show(m, b);
    if (b.onRail) sim.glimm.press(...b.cell);
    m.inLava = FLUID_KIND[w.getBlock(Math.floor(m.x), Math.floor(m.y + 0.2), Math.floor(m.z))] === 2;
    const r = sim.players.get(m.riders[0]);
    if (!r) return;
    this.sit(r, m);
    const moved = Math.hypot(m.x - ox, m.z - oz);
    if (b.onRail && r.ridden < RIDE_GOAL && (r.ridden += moved) >= RIDE_GOAL) sim.goal(r, 'lore');
    if (moved > 0.12 && sim.tickCount % 7 === 0) sim.sound('roll', m.x, m.y, m.z, undefined, 0.7 + moved);
  }

  tick(m: Mob): void {
    const { sim } = this;
    if (m.health < m.def.health && sim.tickCount % 40 === 0) m.health++;
    if (isCart(m)) return this.tickCart(m);
    for (let s = 0; s < SEATS; s++) {
      const id = m.riders[s];
      if (!id) continue;
      const p = sim.players.get(id);
      if (!p || p.vehicle !== m.id) m.riders[s] = 0;
      else if (p.dead || Math.hypot(p.x - m.x, p.y - m.y, p.z - m.z) > 8) this.dismount(p);
    }
    this.clearLilies(m);
    if (m.riders[0]) return; // die steuernde Person bestimmt die Lage
    let b = this.bodies.get(m.id);
    if (!b) {
      b = new BoatBody();
      b.place(m.x, m.y, m.z, m.yaw);
      this.bodies.set(m.id, b);
    }
    // Von anderen Kreaturen angestossen oder verschoben
    [b.x, b.y, b.z, b.yaw] = [m.x, m.y, m.z, m.yaw];
    b.vx += m.vx;
    b.vz += m.vz;
    m.vx = m.vz = 0;
    b.tick(sim.world, { forward: 0, turn: 0 });
    [m.x, m.y, m.z, m.yaw] = [b.x, b.y, b.z, b.yaw];
    m.inLava = b.inLava;
    m.inWater = b.onWater;
  }

  /** Seerosen halten den Kahn nicht auf. */
  private clearLilies(m: Mob): void {
    const { world } = this.sim;
    const r = BOAT_HALF_WIDTH + 0.2;
    for (let y = Math.floor(m.y); y <= Math.floor(m.y + BOAT_HEIGHT); y++)
      for (let z = Math.floor(m.z - r); z <= Math.floor(m.z + r); z++)
        for (let x = Math.floor(m.x - r); x <= Math.floor(m.x + r); x++) if (world.getBlock(x, y, z) === LILY_PAD) this.sim.breakNaturally(x, y, z, LILY_PAD);
  }
}
