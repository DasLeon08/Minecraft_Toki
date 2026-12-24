/** Herumliegende Items und Erfahrungskugeln. */
import { MAPLE_LOG } from '../registry/blocksNacht';
import { ITEM_DESPAWN_TICKS, ItemEntity, type ItemEntitySnapshot } from '../entity/ItemEntity';
import { isValidItem, LUMIT, maxStack, XP_ORB } from '../registry/items';
import { isLava, OAK_LOG, BIRCH_LOG, SPRUCE_LOG, ACACIA_LOG, JUNGLE_LOG } from '../registry/blocks';
import { cleanStack, sameItem, type ItemStack } from './inventory';
import type { Sim } from './Sim';

export interface SavedItemEntity {
  item: ItemStack;
  x: number;
  y: number;
  z: number;
  age: number;
}

const LOGS = new Set<number>([OAK_LOG, BIRCH_LOG, SPRUCE_LOG, ACACIA_LOG, JUNGLE_LOG, MAPLE_LOG[0]]);

export class ItemManager {
  readonly list = new Map<number, ItemEntity>();
  dirty = false;

  constructor(private readonly sim: Sim) {}

  spawn(stack: ItemStack, x: number, y: number, z: number, scatter = true): ItemEntity {
    const e = new ItemEntity(this.sim.newId(), { ...stack }, x, y, z);
    if (scatter) {
      e.vx = (this.sim.random() - 0.5) * 0.15;
      e.vy = 0.15 + this.sim.random() * 0.05;
      e.vz = (this.sim.random() - 0.5) * 0.15;
    }
    this.list.set(e.id, e);
    this.dirty = true;
    return e;
  }

  tick(): void {
    const { world, players } = this.sim;
    for (const e of [...this.list.values()]) {
      if (!world.hasColumn(Math.floor(e.x) >> 4, Math.floor(e.z) >> 4)) continue; // ruht
      const orb = e.item.id === XP_ORB;
      // Erfahrung fliegt zum nächsten Spieler
      if (orb && e.age > 10) {
        for (const p of players.values()) {
          if (p.dead) continue;
          const dx = p.x - e.x;
          const dy = p.y + 0.9 - e.y;
          const dz = p.z - e.z;
          const d = Math.hypot(dx, dy, dz);
          if (d > 7 || d < 0.05) continue;
          const f = ((1 - d / 8) * (1 - d / 8) * 0.12) / d;
          e.vx += dx * f;
          e.vy += dy * f + 0.02;
          e.vz += dz * f;
        }
      }
      if (e.line) {
        // Fang an der Schnur: am Ufer nicht im Wasser liegen bleiben
        const p = players.get(e.line);
        const [dx, dy, dz] = p ? [p.x - e.x, p.y + 0.6 - e.y, p.z - e.z] : [0, 0, 0];
        const d = Math.hypot(dx, dy, dz);
        if (!p || p.dead || e.age > 80 || d > 20) e.line = 0;
        else if (e.age > 12) {
          e.vx += (dx / d) * 0.03;
          e.vz += (dz / d) * 0.03;
          if (dy > 0) e.vy += 0.07;
        }
      }
      if (e.tick(world)) this.dirty = true;
      if (e.age > ITEM_DESPAWN_TICKS || e.y < -64) {
        this.remove(e);
        continue;
      }
      if (isLava(world.getBlock(Math.floor(e.x), Math.floor(e.y + 0.1), Math.floor(e.z)))) {
        this.sim.sound('fizz', e.x, e.y, e.z);
        this.sim.particles('smoke', e.x, e.y + 0.2, e.z, 4);
        this.remove(e);
        continue;
      }
      if (e.pickupDelay > 0) continue;
      this.tryPickup(e, orb);
    }
    if (this.sim.tickCount % 20 === 0) this.merge();
  }

  private remove(e: ItemEntity): void {
    this.list.delete(e.id);
    this.dirty = true;
  }

  private tryPickup(e: ItemEntity, orb: boolean): void {
    for (const p of this.sim.players.values()) {
      if (p.dead) continue;
      // Aufsammel-Box: Spieler-Hitbox, seitlich um 1 Block und vertikal um 0,5 erweitert
      if (Math.abs(e.x - p.x) > 1.425 || Math.abs(e.z - p.z) > 1.425 || e.y < p.y - 0.75 || e.y > p.y + 2.3) continue;
      if (orb) {
        const up = p.addXp(e.item.count);
        this.sim.sound(up && p.level % 5 === 0 ? 'levelUp' : 'xp', e.x, e.y, e.z);
        this.remove(e);
        return;
      }
      const rest = p.inventory.add(e.item);
      if (rest && rest.count === e.item.count) continue;
      p.dirty = true;
      this.sim.sound('pickup', e.x, e.y, e.z);
      if (LOGS.has(e.item.id)) this.sim.goal(p, 'holz');
      if (e.item.id === LUMIT) this.sim.goal(p, 'lumit');
      if (!rest) {
        this.remove(e);
        return;
      }
      e.item = rest;
      this.dirty = true;
    }
  }

  /** Gleiche Items in der Nähe zusammenführen. */
  private merge(): void {
    const arr = [...this.list.values()];
    for (let i = 0; i < arr.length; i++) {
      const a = arr[i];
      if (!this.list.has(a.id)) continue;
      for (let j = i + 1; j < arr.length; j++) {
        const b = arr[j];
        if (a.item.id !== b.item.id || !this.list.has(b.id) || !sameItem(a.item, b.item)) continue;
        if (Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) > 0.8 || a.item.count + b.item.count > maxStack(a.item.id)) continue;
        a.item.count += b.item.count;
        a.age = Math.min(a.age, b.age);
        this.remove(b);
      }
    }
  }

  snapshots(): ItemEntitySnapshot[] {
    return [...this.list.values()].map((e) => e.snapshot());
  }

  serialize(): SavedItemEntity[] {
    return [...this.list.values()].map((e) => ({ item: { ...e.item }, x: e.x, y: e.y, z: e.z, age: e.age }));
  }

  load(list: SavedItemEntity[] | undefined): void {
    for (const d of list ?? []) {
      if (!d?.item || !isValidItem(d.item.id) || ![d.x, d.y, d.z].every(Number.isFinite)) continue;
      const s = cleanStack(d.item);
      if (!s) continue;
      const e = this.spawn(s, d.x, d.y, d.z, false);
      e.age = d.age ?? 0;
      e.pickupDelay = 0;
    }
  }
}
