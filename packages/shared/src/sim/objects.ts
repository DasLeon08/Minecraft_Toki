/** Verwaltet Geschosse, fallende Blöcke, Sporenwolken, Eier und gezündete Fässer. */
import { ObjectEntity, ObjKind, type ObjectSnapshot } from '../entity/objects';
import { MobType } from '../mobs/registry';
import type { Mob } from '../mobs/Mob';
import { AABB } from '../physics/aabb';
import { moveBox } from '../physics/move';
import { BLAST_BARREL, defs, DIR_X, DIR_Y, DIR_Z, FLUID_KIND, isLava } from '../registry/blocks';
import { EMBER_STONE, ROPE } from '../registry/blocksNacht';
import { ARROW, EGG, THORN } from '../registry/items';
import { rayBox, raycast } from '../world/raycast';
import { tickBobber } from './fishing';
import type { PlayerState } from './PlayerState';
import { Rune, runeLevel } from './runes';
import type { Sim } from './Sim';

const VIEW = 80;

export class ObjectManager {
  readonly list = new Map<number, ObjectEntity>();
  private readonly had = new Set<number>();

  constructor(private readonly sim: Sim) {}

  private add(kind: ObjKind, x: number, y: number, z: number): ObjectEntity {
    const o = new ObjectEntity(this.sim.newId(), kind, x, y, z);
    this.list.set(o.id, o);
    return o;
  }

  falling(x: number, y: number, z: number, block: number): void {
    const o = this.add(ObjKind.Falling, x + 0.5, y, z + 0.5);
    o.data = block;
  }

  cloud(x: number, y: number, z: number, radius: number, ticks: number): void {
    const o = this.add(ObjKind.Cloud, x, y, z);
    o.data = Math.round(radius * 10);
    o.damage = ticks;
  }

  barrel(x: number, y: number, z: number, fuse: number): void {
    const o = this.add(ObjKind.Barrel, x + 0.5, y, z + 0.5);
    o.data = fuse;
    o.vy = 0.15;
    this.sim.sound('fuse', x + 0.5, y + 0.5, z + 0.5);
  }

  /** Pfeil eines Spielers. `power` 0–1 = wie weit der Bogen gespannt war. */
  shootBow(p: PlayerState, power: number, pickup: boolean): void {
    const cp = Math.cos(p.pitch);
    const o = this.add(ObjKind.Arrow, p.x, p.y + (p.sneaking ? 1.25 : 1.52), p.z);
    const speed = power * 3;
    const spread = 0.012;
    o.vx = (-Math.sin(p.yaw) * cp + (this.sim.random() - 0.5) * spread) * speed;
    o.vy = (Math.sin(p.pitch) + (this.sim.random() - 0.5) * spread) * speed;
    o.vz = (-Math.cos(p.yaw) * cp + (this.sim.random() - 0.5) * spread) * speed;
    const spann = runeLevel(p.held(), Rune.Spannkraft);
    o.damage = 2 + (spann ? 0.5 * spann + 0.5 : 0);
    o.critical = power >= 1;
    o.punch = runeLevel(p.held(), Rune.Wucht);
    o.fire = runeLevel(p.held(), Rune.Glut) > 0;
    o.owner = p.id;
    o.pickup = pickup;
  }

  /** Der Dornling schiesst mit Vorhalt auf den Spieler. */
  shootAt(m: Mob, p: PlayerState): void {
    const o = this.add(ObjKind.Thorn, m.x, m.y + m.height * 0.8, m.z);
    const dx = p.x - m.x;
    const dz = p.z - m.z;
    const h = Math.hypot(dx, dz);
    const speed = 1.5;
    const dy = p.y + 1.1 - o.y + h * h * 0.011;
    const l = Math.hypot(dx, dy, dz) || 1;
    const err = [0, 0.09, 0.055, 0.03][this.sim.rules.difficulty];
    o.vx = (dx / l + (this.sim.random() - 0.5) * err * 2) * speed;
    o.vy = (dy / l + (this.sim.random() - 0.5) * err) * speed;
    o.vz = (dz / l + (this.sim.random() - 0.5) * err * 2) * speed;
    o.damage = m.def.attack;
    o.owner = -m.id;
    this.sim.sound('bow', m.x, m.y + 1, m.z);
  }

  /** Glutbrocken im hohen Bogen; `spread` = Streuung in Blöcken. */
  hurl(m: Mob, p: PlayerState, spread: number): void {
    const o = this.add(ObjKind.Ember, m.x, m.y + m.height + 0.3, m.z);
    o.data = EMBER_STONE;
    o.owner = -m.id;
    o.damage = m.def.attack * 0.75;
    const r = (): number => (this.sim.random() - 0.5) * 2 * spread;
    const [dx, dz] = [p.x + r() - o.x, p.z + r() - o.z];
    // Flugzeit nach Entfernung: weit genug, um auszuweichen
    const t = 16 + Math.hypot(dx, dz) * 0.9;
    o.vx = dx / t;
    o.vz = dz / t;
    o.vy = (p.y - o.y) / t + 0.02 * t;
  }

  private tickEmber(o: ObjectEntity): void {
    const sim = this.sim;
    o.vy -= 0.04;
    const box = new AABB(o.x - 0.3, o.y, o.z - 0.3, o.x + 0.3, o.y + 0.6, o.z + 0.3);
    const r = moveBox(sim.world, box, o.vx, o.vy, o.vz, 0, false);
    o.x = (r.box.minX + r.box.maxX) / 2;
    o.y = r.box.minY;
    o.z = (r.box.minZ + r.box.maxZ) / 2;
    if (o.age % 3 === 0) sim.particles('flame', o.x, o.y + 0.3, o.z, 1);
    const near = (p: PlayerState, range: number): boolean => !p.dead && p.mode !== 'creative' && Math.hypot(p.x - o.x, p.y + 0.8 - o.y - 0.3, p.z - o.z) < range;
    const wet = FLUID_KIND[sim.world.getBlock(Math.floor(o.x), Math.floor(o.y + 0.3), Math.floor(o.z))] === 1;
    if (!wet && !r.hitX && !r.hitZ && !r.hitY && o.age < 200 && ![...sim.players.values()].some((p) => near(p, 0.9))) return;
    o.dead = true;
    sim.sound(wet ? 'fizz' : 'break', o.x, o.y, o.z, EMBER_STONE);
    sim.particles(wet ? 'steam' : 'flame', o.x, o.y + 0.3, o.z, 18);
    if (wet) return;
    for (const p of sim.players.values()) {
      if (!near(p, 2.1)) continue;
      if (sim.hurtPlayer(p, o.damage * sim.mobs.damageFactor(), 'mob', { x: o.x, z: o.z, strength: 0.3, killer: 'einem Glutbrocken' })) p.fire = Math.max(p.fire, 40);
    }
  }

  /** Geschoss aus einem Werfer. */
  launch(what: 'pfeil' | 'ei', x: number, y: number, z: number, dir: number): void {
    const o = this.add(what === 'pfeil' ? ObjKind.Arrow : ObjKind.Egg, x, y, z);
    const speed = what === 'pfeil' ? 1.3 : 1.1;
    const jitter = (): number => (this.sim.random() - 0.5) * 0.06;
    o.vx = DIR_X[dir] * speed + jitter();
    o.vy = DIR_Y[dir] * speed + (dir < 4 ? 0.1 : 0) + jitter();
    o.vz = DIR_Z[dir] * speed + jitter();
    if (what === 'pfeil') {
      o.damage = 2.5;
      o.pickup = true;
    }
  }

  throwEgg(p: PlayerState): void {
    const cp = Math.cos(p.pitch);
    const o = this.add(ObjKind.Egg, p.x, p.y + 1.5, p.z);
    o.vx = -Math.sin(p.yaw) * cp * 1.4;
    o.vy = Math.sin(p.pitch) * 1.4 + 0.1;
    o.vz = -Math.cos(p.yaw) * cp * 1.4;
    o.owner = p.id;
  }

  /** Wirft den Haken eines Kletterseils. */
  throwHook(p: PlayerState): void {
    const cp = Math.cos(p.pitch);
    const o = this.add(ObjKind.Hook, p.x, p.y + 1.5, p.z);
    o.vx = -Math.sin(p.yaw) * cp * 1.35;
    o.vy = Math.sin(p.pitch) * 1.35 + 0.12;
    o.vz = -Math.cos(p.yaw) * cp * 1.35;
    o.owner = p.id;
  }

  private tickHook(o: ObjectEntity): void {
    const { sim } = this;
    const len = Math.hypot(o.vx, o.vy, o.vz);
    const hit = raycast(sim.world, o.x, o.y, o.z, o.vx, o.vy, o.vz, len);
    const p = sim.players.get(o.owner);
    if ((hit && defs[hit.id].solid) || !p || o.age > 100) {
      o.dead = true;
      if (hit && p && sim.ropes.catch(o.owner, hit, o.vx, o.vz)) return;
      if (p) sim.notice(p, 'Der Haken findet keinen Halt. Ziele auf eine Wand oder über eine Kante.');
      if (p?.mode !== 'creative') sim.spawnItem({ id: ROPE[0], count: 1 }, o.x, o.y + 0.1, o.z);
      return;
    }
    o.x += o.vx;
    o.y += o.vy;
    o.z += o.vz;
    o.vx *= 0.99;
    o.vy = o.vy * 0.99 - 0.04;
    o.vz *= 0.99;
  }

  /** Wirft den Schwimmer einer Angel aus. */
  cast(p: PlayerState): ObjectEntity {
    const cp = Math.cos(p.pitch);
    const o = this.add(ObjKind.Bobber, p.x - Math.sin(p.yaw) * 0.4, p.y + 1.5, p.z - Math.cos(p.yaw) * 0.4);
    const jitter = (): number => (this.sim.random() - 0.5) * 0.05;
    o.vx = -Math.sin(p.yaw) * cp * 0.75 + jitter();
    o.vy = Math.sin(p.pitch) * 0.75 + 0.22;
    o.vz = -Math.cos(p.yaw) * cp * 0.75 + jitter();
    o.owner = p.id;
    return o;
  }

  tick(): void {
    const sim = this.sim;
    for (const o of [...this.list.values()]) {
      if (!sim.world.hasColumn(Math.floor(o.x) >> 4, Math.floor(o.z) >> 4)) {
        this.list.delete(o.id);
        if (o.kind === ObjKind.Falling) continue;
        continue;
      }
      o.age++;
      switch (o.kind) {
        case ObjKind.Falling:
          this.tickFalling(o);
          break;
        case ObjKind.Barrel:
          this.tickBarrel(o);
          break;
        case ObjKind.Cloud:
          this.tickCloud(o);
          break;
        case ObjKind.Hook:
          this.tickHook(o);
          break;
        case ObjKind.Ember:
          this.tickEmber(o);
          break;
        case ObjKind.Bobber:
          tickBobber(sim, o);
          break;
        default:
          this.tickProjectile(o);
      }
      if (o.dead || o.y < -40) this.list.delete(o.id);
    }
    if (sim.tickCount % 2 === 0) this.broadcast();
  }

  private broadcast(): void {
    for (const p of this.sim.players.values()) {
      const near: ObjectSnapshot[] = [];
      for (const o of this.list.values()) if (Math.abs(o.x - p.x) < VIEW && Math.abs(o.z - p.z) < VIEW) near.push(o.snapshot());
      if (near.length === 0 && !this.had.has(p.id)) continue;
      if (near.length) this.had.add(p.id);
      else this.had.delete(p.id);
      this.sim.emit({ t: 'objects', list: near }, p.id);
    }
  }

  private tickFalling(o: ObjectEntity): void {
    const sim = this.sim;
    o.vy = (o.vy - 0.04) * 0.98;
    const box = new AABB(o.x - 0.49, o.y, o.z - 0.49, o.x + 0.49, o.y + 0.98, o.z + 0.49);
    const r = moveBox(sim.world, box, 0, o.vy, 0);
    o.y = r.box.minY;
    const cone = defs[o.data]?.kind === 'zapfen';
    if (cone) this.impale(o);
    if (!r.onGround && o.age < 600) return;
    if (cone) {
      // Zapfen zerspringen beim Aufprall
      o.dead = true;
      sim.sound('break', o.x, o.y, o.z, o.data);
      sim.particles('break', o.x, o.y + 0.4, o.z, 14, o.data);
      sim.spawnItem({ id: defs[o.data].item, count: 1 }, o.x, o.y + 0.2, o.z);
      return;
    }
    o.dead = true;
    const x = Math.floor(o.x);
    const y = Math.floor(o.y + 0.02);
    const z = Math.floor(o.z);
    if (defs[sim.world.getBlock(x, y, z)]?.replaceable) {
      sim.setBlock(x, y, z, o.data);
      sim.sound('place', o.x, o.y, o.z, o.data);
      if (defs[o.data].kind === 'normal' && defs[o.data].key === 'bc:amboss') this.crush(o);
    } else sim.spawnItem({ id: defs[o.data].item, count: 1 }, o.x, o.y + 0.2, o.z);
  }

  /** Ein stürzender Zapfen trifft jeden darunter höchstens einmal. */
  private impale(o: ObjectEntity): void {
    if (o.vy > -0.2 || o.punch) return;
    const dmg = Math.min(14, 2 - o.vy * 9);
    for (const m of this.sim.mobs.list.values())
      if (m.dying === 0 && Math.hypot(m.x - o.x, m.z - o.z) < 0.35 + m.halfWidth && o.y < m.y + m.height && o.y + 1 > m.y) {
        this.sim.mobs.hurt(m, dmg, null);
        o.punch = 1;
      }
    for (const p of this.sim.players.values())
      if (!p.dead && Math.hypot(p.x - o.x, p.z - o.z) < 0.65 && o.y < p.y + 1.8 && o.y + 1 > p.y && this.sim.hurtPlayer(p, dmg, 'cone')) o.punch = 1;
  }

  /** Ein herabfallender Amboss verletzt, was darunter steht. */
  private crush(o: ObjectEntity): void {
    const dmg = Math.min(20, o.age / 3);
    for (const m of this.sim.mobs.list.values()) if (Math.hypot(m.x - o.x, m.z - o.z) < 0.9 && Math.abs(m.y - o.y) < 1.5) this.sim.mobs.hurt(m, dmg, null);
    for (const p of this.sim.players.values()) if (Math.hypot(p.x - o.x, p.z - o.z) < 0.8 && Math.abs(p.y - o.y) < 1.8) this.sim.hurtPlayer(p, dmg, 'generic');
  }

  private tickBarrel(o: ObjectEntity): void {
    const sim = this.sim;
    o.vy = (o.vy - 0.04) * 0.98;
    const r = moveBox(sim.world, new AABB(o.x - 0.49, o.y, o.z - 0.49, o.x + 0.49, o.y + 0.98, o.z + 0.49), 0, o.vy, 0);
    o.y = r.box.minY;
    if (r.hitY) o.vy = 0;
    if (o.age % 4 === 0) sim.particles('smoke', o.x, o.y + 1.1, o.z, 1);
    if (--o.data <= 0) {
      o.dead = true;
      sim.explode(o.x, o.y + 0.5, o.z, 4, 'einem Sprengfass');
    }
  }

  private tickCloud(o: ObjectEntity): void {
    const sim = this.sim;
    if (o.age >= o.damage) {
      o.dead = true;
      return;
    }
    if (o.age % 6 === 0) sim.particles('spores', o.x, o.y + 0.4, o.z, 5);
    if (o.age % 10 !== 0) return;
    const r = o.data / 10;
    for (const p of sim.players.values()) {
      if (p.dead || p.mode === 'creative' || Math.hypot(p.x - o.x, p.z - o.z) > r || Math.abs(p.y - o.y) > 2) continue;
      if (p.slow < 60) p.dirty = true;
      p.slow = 100;
    }
  }

  private tickProjectile(o: ObjectEntity): void {
    const sim = this.sim;
    if (o.stuck) {
      if (o.age > 1200) o.dead = true;
      // Block verschwunden → weiterfallen
      const id = sim.world.getBlock(Math.floor(o.x + o.vx * 0.05), Math.floor(o.y + o.vy * 0.05), Math.floor(o.z + o.vz * 0.05));
      if (id === 0 || FLUID_KIND[id]) {
        o.stuck = false;
        o.vx = o.vy = o.vz = 0;
      }
      if (o.pickup && o.age > 10) {
        for (const p of sim.players.values()) {
          if (p.dead || Math.hypot(p.x - o.x, p.y + 0.8 - o.y, p.z - o.z) > 1.5) continue;
          if (p.inventory.add({ id: ARROW, count: 1 })) continue;
          p.dirty = true;
          sim.sound('pickup', o.x, o.y, o.z);
          o.dead = true;
          break;
        }
      }
      return;
    }
    const len = Math.hypot(o.vx, o.vy, o.vz);
    let reach = len;
    const hit = len > 1e-4 ? raycast(sim.world, o.x, o.y, o.z, o.vx, o.vy, o.vz, len) : null;
    const solidHit = hit && defs[hit.id].solid ? hit : null;
    if (solidHit) reach = solidHit.distance;
    // Kreaturen und Spieler auf der Strecke
    const dx = o.vx / (len || 1);
    const dy = o.vy / (len || 1);
    const dz = o.vz / (len || 1);
    let bestT = reach;
    let mob: Mob | null = null;
    let player: PlayerState | null = null;
    const g = 0.15;
    if (o.owner > 0 || o.age > 3) {
      for (const m of sim.mobs.list.values()) {
        if (m.dying > 0 || o.owner === -m.id) continue;
        const b = m.box();
        const h = rayBox(o.x, o.y, o.z, dx, dy, dz, b.minX - g, b.minY - g, b.minZ - g, b.maxX + g, b.maxY + g, b.maxZ + g);
        if (h && h.t <= bestT) {
          bestT = h.t;
          mob = m;
        }
      }
    }
    for (const p of sim.players.values()) {
      if (p.dead || (p.id === o.owner && o.age < 6) || (o.owner > 0 && p.id !== o.owner && !sim.rules.pvp)) continue;
      const h = rayBox(o.x, o.y, o.z, dx, dy, dz, p.x - 0.3 - g, p.y, p.z - 0.3 - g, p.x + 0.3 + g, p.y + (p.sneaking ? 1.5 : 1.8), p.z + 0.3 + g);
      if (h && h.t <= bestT) {
        bestT = h.t;
        player = p;
        mob = null;
      }
    }
    if (o.kind === ObjKind.Egg) {
      if (mob || player || solidHit) {
        o.dead = true;
        sim.particles('hit', o.x + dx * bestT, o.y + dy * bestT, o.z + dz * bestT, 6);
        if (mob) sim.mobs.hurt(mob, 0.01, sim.players.get(o.owner) ?? null, { x: o.vx, z: o.vz, strength: 0.3 });
        if (sim.rand(8) === 0) sim.mobs.add(MobType.Pickhuhn, o.x + dx * Math.max(0, bestT - 0.4), o.y + dy * Math.max(0, bestT - 0.4) + 0.05, o.z + dz * Math.max(0, bestT - 0.4), { age: -12000 });
        return;
      }
    } else if (mob || player) {
      const shooter = sim.players.get(o.owner) ?? null;
      let dmg = o.kind === ObjKind.Arrow ? Math.ceil(len * o.damage) : o.damage;
      if (o.critical) dmg += sim.rand(Math.floor(dmg / 2) + 2);
      if (mob) {
        if (sim.mobs.hurt(mob, dmg, shooter, { x: o.vx, z: o.vz, strength: 0.35 + o.punch * 0.4 })) {
          if (o.fire && mob.dying === 0) mob.fire = Math.max(mob.fire, 100);
          sim.sound('arrowHit', mob.x, mob.y + 0.8, mob.z);
          if (shooter) sim.goal(shooter, 'bogen');
          o.dead = true;
          return;
        }
      } else if (player) {
        const by = o.owner < 0 ? sim.mobs.list.get(-o.owner) : null;
        const f = o.owner < 0 ? sim.mobs.damageFactor() : 1;
        if (sim.hurtPlayer(player, dmg * f, 'arrow', { x: o.x - o.vx, z: o.z - o.vz, strength: 0.3 + o.punch * 0.3, killer: by?.def.killer ?? (o.owner < 0 ? 'einem Dornling' : 'einem Pfeil') })) {
          if (o.fire) player.fire = Math.max(player.fire, 80);
          o.dead = true;
          return;
        }
      }
      // Abgeprallt (gerade unverwundbar)
      o.vx *= -0.1;
      o.vy *= -0.1;
      o.vz *= -0.1;
      return;
    }
    if (solidHit) {
      const back = Math.max(0, solidHit.distance - 0.03);
      o.x += dx * back;
      o.y += dy * back;
      o.z += dz * back;
      o.stuck = true;
      o.critical = false;
      if (o.kind === ObjKind.Thorn) o.age = Math.max(o.age, 1100);
      sim.sound('arrowHit', o.x, o.y, o.z, solidHit.id);
      if (solidHit.id === BLAST_BARREL && o.fire) {
        sim.setBlock(solidHit.x, solidHit.y, solidHit.z, 0);
        this.barrel(solidHit.x, solidHit.y, solidHit.z, 60);
        o.dead = true;
      }
      return;
    }
    o.x += o.vx;
    o.y += o.vy;
    o.z += o.vz;
    const inFluid = FLUID_KIND[sim.world.getBlock(Math.floor(o.x), Math.floor(o.y), Math.floor(o.z))];
    if (isLava(sim.world.getBlock(Math.floor(o.x), Math.floor(o.y), Math.floor(o.z)))) o.fire = true;
    const drag = inFluid === 1 ? 0.6 : 0.99;
    o.vx *= drag;
    o.vy = o.vy * drag - (o.kind === ObjKind.Egg ? 0.03 : 0.05);
    o.vz *= drag;
    if (o.critical && o.age % 2 === 0) sim.particles('crit', o.x, o.y, o.z, 1);
    if (o.age > 1200) o.dead = true;
  }
}

/** Item, das ein Geschoss repräsentiert (für die Darstellung). */
export function objectItem(kind: ObjKind): number {
  return kind === ObjKind.Egg ? EGG : kind === ObjKind.Thorn ? THORN : ARROW;
}
