/** Der Kahn: zu Wasser lassen, einsteigen (zwei Plätze), aussteigen, treiben. */
import { FLUID_HEIGHT, FLUID_KIND, LILY_PAD, OAK_PLANKS } from '../registry/blocks';
import { MobType } from '../mobs/registry';
import type { Mob } from '../mobs/Mob';
import { AABB } from '../physics/aabb';
import { BOAT_HALF_WIDTH, BOAT_HEIGHT, BoatBody, boatSeat } from '../physics/boat';
import { collides } from '../physics/move';
import type { PlaceHit } from './placement';
import type { PlayerState } from './PlayerState';
import type { Sim } from './Sim';

const SEATS = 2;

export class Vehicles {
  /** Fahrverhalten leerer Kähne. */
  private readonly bodies = new Map<number, BoatBody>();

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

  mount(p: PlayerState, m: Mob): void {
    const { sim } = this;
    if (p.vehicle || p.sleeping || p.dead) return;
    const seat = [...Array(SEATS).keys()].find((s) => !m.riders[s]);
    if (seat === undefined) {
      sim.notice(p, 'Der Kahn ist voll.');
      return;
    }
    m.riders[seat] = p.id;
    p.vehicle = m.id;
    p.seat = seat;
    p.dirty = true;
    this.bodies.delete(m.id);
    this.sit(p, m);
    sim.emit({ t: 'ride', mob: m.id, seat, x: m.x, y: m.y, z: m.z, yaw: m.yaw }, p.id);
    sim.goal(p, 'kahn');
  }

  private sit(p: PlayerState, m: Mob): void {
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
      let spot: [number, number, number] | null = null;
      for (let i = 0; i < 8 && !spot; i++) {
        const a = m.yaw + (i * Math.PI) / 4 + Math.PI / 2;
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
      [p.x, p.y, p.z] = spot ?? [m.x, m.y + BOAT_HEIGHT + 0.05, m.z];
    }
    p.seat = 0;
    sim.emit({ t: 'ride', mob: 0, seat: 0, x: p.x, y: p.y, z: p.z, yaw: p.yaw }, p.id);
    sim.emit({ t: 'teleport', x: p.x, y: p.y, z: p.z }, p.id);
  }

  /** Meldung der steuernden Person: Lage des Kahns. */
  steer(p: PlayerState, pose: unknown): void {
    const m = this.sim.mobs.list.get(p.vehicle);
    if (!m || p.seat !== 0 || !Array.isArray(pose) || pose.length !== 4 || !pose.every(Number.isFinite)) return;
    const [x, y, z, yaw] = pose as number[];
    if (Math.hypot(x - p.x, y - p.y, z - p.z) > 2) return;
    [m.x, m.y, m.z, m.yaw] = [x, y, z, yaw];
  }

  /** Alle Personen steigen aus (Kahn zerbricht oder verschwindet). */
  empty(m: Mob): void {
    for (const id of [...m.riders]) {
      const p = id ? this.sim.players.get(id) : undefined;
      if (p?.vehicle === m.id) this.dismount(p);
    }
    m.riders.length = 0;
    this.bodies.delete(m.id);
  }

  tick(m: Mob): void {
    const { sim } = this;
    if (m.health < m.def.health && sim.tickCount % 40 === 0) m.health++;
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
