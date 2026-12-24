/** Angeln: Auswerfen, auf den Biss warten, einholen. */
import { ObjKind, type ObjectEntity } from '../entity/objects';
import { AABB } from '../physics/aabb';
import { moveBox } from '../physics/move';
import { FLUID_HEIGHT, FLUID_KIND, GLIMM_DUST, IS_OPAQUE, LANTERN, LILY_PAD, REED } from '../registry/blocks';
import { ARMOR, BOOK, BOW, BOWL, FISHING_ROD, getItem, GOLD_COIN, LEATHER, maxDurability, RUNE_CRYSTAL, STICK, THREAD } from '../registry/items';
import { pickFish, type FishingSpot } from './fish';
import type { ItemStack } from './inventory';
import type { PlayerState } from './PlayerState';
import type { Sim } from './Sim';

/** So lange zappelt der Fisch am Haken (Ticks). */
const BITE_TICKS = 32;
const LINE = 30;

type Entry = [weight: number, id: number, min: number, max: number];
const TREASURE: Entry[] = [
  [20, RUNE_CRYSTAL, 1, 3],
  [18, GOLD_COIN, 2, 6],
  [16, GLIMM_DUST[0], 2, 5],
  [12, BOOK, 1, 2],
  [12, BOW, 1, 1],
  [10, FISHING_ROD, 1, 1],
  [8, LANTERN, 1, 1],
  [4, ARMOR.kupfer[0], 1, 1],
];
const JUNK: Entry[] = [
  [22, STICK, 1, 2],
  [18, LEATHER, 1, 1],
  [16, THREAD, 1, 3],
  [14, BOWL, 1, 1],
  [14, REED, 1, 2],
  [10, LILY_PAD, 1, 1],
  [6, ARMOR.leder[3], 1, 1],
];

/** Schätze (8 %) und Krempel (10 %); sonst beisst ein Fisch (null). */
export function rollFind(rand: () => number): ItemStack | null {
  const roll = rand();
  if (roll < 0.82) return null;
  const list = roll < 0.9 ? TREASURE : JUNK;
  let r = rand() * list.reduce((a, e) => a + e[0], 0);
  const e = list.find((k) => (r -= k[0]) <= 0) ?? list[0];
  const out: ItemStack = { id: e[1], count: e[2] + Math.floor(rand() * (e[3] - e[2] + 1)) };
  // Gefundenes Werkzeug ist gebraucht
  const max = maxDurability(out.id);
  if (max) out.damage = Math.floor(max * (0.3 + rand() * 0.6));
  return out;
}

/** Umstände dort, wo der Schwimmer liegt. */
export function spotAt(sim: Sim, x: number, y: number, z: number): FishingSpot {
  const sky = sim.world.getLight(Math.floor(x), Math.floor(y + 1), Math.floor(z)) >> 4;
  return { biome: sim.biomeAt(Math.floor(x), Math.floor(z)), day: sim.dayFraction(), weather: sim.weather, cave: sky < 3 && y < 60 };
}

/** Holt den Fisch: merkt sich Rekorde und trägt ihn ins Naturkundebuch ein. */
function landFish(sim: Sim, p: PlayerState, o: ObjectEntity): ItemStack {
  const { fish, cm } = pickFish(spotAt(sim, o.x, o.y, o.z), () => sim.random(), o.punch / BITE_TICKS);
  const best = p.fish.get(fish.id) ?? 0;
  if (cm > best) p.fish.set(fish.id, cm);
  sim.emit({ t: 'catch', fish: fish.id, cm, best: cm > best, first: best === 0 }, p.id);
  sim.codex.find(p, `f:${fish.id}`);
  if (p.fish.size >= 6) sim.goal(p, 'fischkenner');
  if (fish.id === 'bartkoenig') sim.goal(p, 'bartkoenig');
  // Grosse Brocken bringen mehr Erfahrung
  sim.dropXp(1 + Math.floor(cm / 30) + (fish.weight < 5 ? 40 : 0), p.x, p.y + 0.6, p.z);
  return { id: fish.item, count: 1 };
}

const waitTicks = (sim: Sim): number => 90 + sim.rand(360);

/** Rechtsklick mit der Angel: auswerfen oder einholen. */
export function useRod(sim: Sim, p: PlayerState): void {
  if (!getItem(p.heldId() ?? 0)?.rod || sim.tickCount - p.lastThrow < 4) return;
  p.lastThrow = sim.tickCount;
  const o = sim.objects.list.get(p.bobber);
  if (o && o.kind === ObjKind.Bobber) return reel(sim, p, o);
  const b = sim.objects.cast(p);
  b.damage = waitTicks(sim);
  p.bobber = b.id;
  sim.sound('bow', p.x, p.y + 1.4, p.z);
}

function reel(sim: Sim, p: PlayerState, o: ObjectEntity): void {
  o.dead = true;
  p.bobber = 0;
  const dx = p.x - o.x;
  const dy = p.y + 1 - o.y;
  const dz = p.z - o.z;
  const d = Math.hypot(dx, dy, dz);
  const pull = (e: { vx: number; vy: number; vz: number }, k: number): void => {
    e.vx = dx * k;
    e.vy = dy * k + Math.sqrt(d) * 0.075;
    e.vz = dz * k;
  };
  let wear = 0;
  const mob = o.data ? sim.mobs.list.get(o.data) : undefined;
  if (mob) {
    if (mob.def.heavy < 0.8) pull(mob, 0.09);
    wear = 3;
  } else if (o.punch > 0) {
    const find = rollFind(() => sim.random());
    if (find) sim.dropXp(1 + sim.rand(5), p.x, p.y + 0.6, p.z);
    const e = sim.spawnItem(find ?? landFish(sim, p, o), o.x, o.y + 0.2, o.z, false);
    pull(e, 0.085);
    e.pickupDelay = 6;
    e.line = p.id;
    sim.goal(p, 'angeln');
    sim.particles('splash', o.x, o.y + 0.1, o.z, 14);
    wear = 1;
  } else if (o.stuck) wear = 1;
  sim.sound('bow', p.x, p.y + 1.4, p.z);
  if (wear && p.damageHeldTool(wear)) sim.sound('toolBreak', p.x, p.y, p.z);
}

export function tickBobber(sim: Sim, o: ObjectEntity): void {
  const p = sim.players.get(o.owner);
  if (!p || p.dead || p.bobber !== o.id || !getItem(p.heldId() ?? 0)?.rod || Math.hypot(p.x - o.x, p.y - o.y, p.z - o.z) > LINE) {
    o.dead = true;
    if (p?.bobber === o.id) p.bobber = 0;
    return;
  }
  // Hängt an einer Kreatur (`data` = deren ID)
  if (o.data) {
    const m = sim.mobs.list.get(o.data);
    if (m && m.dying === 0) {
      [o.x, o.y, o.z] = [m.x, m.y + m.height * 0.7, m.z];
      o.vx = o.vy = o.vz = 0;
      return;
    }
    o.data = 0;
  }
  const [bx, by, bz] = [Math.floor(o.x), Math.floor(o.y), Math.floor(o.z)];
  let id = sim.world.getBlock(bx, by, bz);
  let top = by;
  if (FLUID_KIND[id] !== 1) {
    // Knapp über der Oberfläche schaukelnd
    id = sim.world.getBlock(bx, Math.floor(o.y - 0.12), bz);
    top = Math.floor(o.y - 0.12);
  }
  if (FLUID_KIND[id] === 1) {
    while (FLUID_KIND[sim.world.getBlock(bx, top + 1, bz)] === 1 && top < by + 3) top++;
    const level = top + FLUID_HEIGHT[sim.world.getBlock(bx, top, bz)] / 16;
    if (!o.fire) {
      o.fire = true; // im Wasser angekommen
      sim.particles('splash', o.x, level, o.z, 8);
      sim.sound('splash', o.x, level, o.z);
    }
    if (o.punch > 0) {
      // Biss: der Schwimmer wird nach unten gerissen
      o.punch--;
      o.vy = (o.vy - 0.03) * 0.8;
      if (o.punch % 6 === 0) sim.particles('splash', o.x, level, o.z, 3);
      if (o.punch === 0) o.damage = waitTicks(sim);
      if (o.y < level - 0.45) o.vy = 0.06;
    } else {
      o.vy = (o.vy + (level - 0.08 - o.y) * 0.2) * 0.7;
      // Unter freiem Himmel bei Regen beissen sie schneller, unter einer Decke langsamer
      const open = !IS_OPAQUE[sim.world.getBlock(bx, top + 1, bz)];
      o.damage -= !open ? 0.5 : sim.isRainingAt(o.x, level + 1, o.z) ? 1.6 : 1;
      if (o.damage < 26 && o.damage > 0 && sim.tickCount % 5 === 0) {
        // Eine Spur aus Blasen kündigt den Biss an
        const a = (o.id * 2.4) % (Math.PI * 2);
        sim.particles('splash', o.x + (Math.cos(a) * o.damage) / 9, level, o.z + (Math.sin(a) * o.damage) / 9, 2);
      }
      if (o.damage <= 0) {
        o.punch = BITE_TICKS;
        o.vy = -0.22;
        sim.sound('splash', o.x, level, o.z);
        sim.particles('splash', o.x, level, o.z, 12);
      }
    }
    o.vx *= 0.8;
    o.vz *= 0.8;
  } else {
    o.vy = (o.vy - 0.045) * 0.98;
    // Kreatur getroffen?
    for (const m of sim.mobs.list.values())
      if (m.dying === 0 && !m.riders.length && m.box().intersects(new AABB(o.x - 0.15, o.y - 0.1, o.z - 0.15, o.x + 0.15, o.y + 0.2, o.z + 0.15))) {
        o.data = m.id;
        return;
      }
  }
  const r = moveBox(sim.world, new AABB(o.x - 0.1, o.y, o.z - 0.1, o.x + 0.1, o.y + 0.2, o.z + 0.1), o.vx, o.vy, o.vz);
  o.x = (r.box.minX + r.box.maxX) / 2;
  o.y = r.box.minY;
  o.z = (r.box.minZ + r.box.maxZ) / 2;
  o.stuck = r.onGround;
  if (r.onGround) o.vx = o.vz = 0;
  if (r.hitX) o.vx = 0;
  if (r.hitZ) o.vz = 0;
  if (r.hitY) o.vy = 0;
}
