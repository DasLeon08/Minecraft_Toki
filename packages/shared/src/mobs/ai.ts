/** Verhalten der Kreaturen. Pro Tick entscheidet `think`, wohin sich eine Kreatur bewegt und was sie tut. */
import { thinkListener } from './listener';
import { defs, GRASS, DIRT, IS_OPAQUE, isWater, stateOfDoor } from './aiBlocks';
import type { PlayerState } from '../sim/PlayerState';
import type { Sim } from '../sim/Sim';
import type { World } from '../world/World';
import { canStand, findPath, pathWork } from './pathfind';
import { MobType } from './registry';
import type { Mob } from './Mob';
import { thinkMoth, thinkPale } from './air';
import { thinkBrummel } from './brummel';
import { thinkFox } from './fox';
import { thinkHopper } from './hopper';
import { thinkPeddler, thinkToad } from './peddler';
import { march, thinkShade, thinkWarden } from './raider';
import { isSwimmer, thinkWater } from './water';
import { thinkWisp } from './wisp';

/** Freie Sichtlinie (nur undurchsichtige Blöcke stören). */
export function lineOfSight(world: World, ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
  const d = Math.hypot(bx - ax, by - ay, bz - az);
  if (!(d < 256)) return false;
  const n = Math.ceil(d / 0.35);
  for (let i = 1; i < n; i++) {
    const t = i / n;
    if (IS_OPAQUE[world.getBlock(Math.floor(ax + (bx - ax) * t), Math.floor(ay + (by - ay) * t), Math.floor(az + (bz - az) * t))]) return false;
  }
  return true;
}

function sees(sim: Sim, m: Mob, p: PlayerState): boolean {
  return lineOfSight(sim.world, m.x, m.y + m.height * 0.85, m.z, p.x, p.y + 1.5, p.z);
}

export const dist = (m: { x: number; y: number; z: number }, o: { x: number; y: number; z: number }): number => Math.hypot(o.x - m.x, o.y - m.y, o.z - m.z);

function targetable(p: PlayerState | undefined): p is PlayerState {
  return !!p && !p.dead && p.mode !== 'creative';
}

export function nearestPlayer(sim: Sim, m: Mob, range: number, ok: (p: PlayerState) => boolean): PlayerState | null {
  let best: PlayerState | null = null;
  let bd = range;
  for (const p of sim.players.values()) {
    const d = dist(m, p);
    if (d < bd && ok(p)) {
      bd = d;
      best = p;
    }
  }
  return best;
}

/** Geht zu einem Punkt (mit Wegfindung). Gibt true zurück, wenn das Ziel erreicht ist. */
export function goTo(sim: Sim, m: Mob, x: number, y: number, z: number, speed: number, near = 1, maxNodes = 350): boolean {
  if (Math.hypot(x - m.x, z - m.z) < near && Math.abs(y - m.y) < 2) {
    m.path = null;
    return true;
  }
  const moved = Math.hypot(x - m.goalX, y - m.goalY, z - m.goalZ);
  if (m.repath > 0) m.repath--;
  if ((!m.path && m.repath <= 0) || (moved > 1.5 && m.repath <= 0) || m.stuck > 25) {
    if (sim.mobs.pathBudget > 0) {
      sim.mobs.pathBudget--;
      m.goalX = x;
      m.goalY = y;
      m.goalZ = z;
      m.stuck = 0;
      m.path = findPath(sim.world, Math.floor(m.x), Math.floor(m.y + 0.1), Math.floor(m.z), Math.floor(x), Math.floor(y + 0.1), Math.floor(z), {
        height: m.cells,
        maxNodes,
        maxDrop: 3,
        doors: m.def.type === MobType.Siedler,
      });
      sim.mobs.pathBudget -= pathWork.nodes / 150;
      m.pathIndex = 0;
      m.repath = m.path ? 10 + sim.rand(10) : 30 + sim.rand(30);
    }
  }
  followPath(sim, m, speed);
  return false;
}

function followPath(sim: Sim, m: Mob, speed: number): void {
  const path = m.path;
  if (!path) return;
  let node = path[m.pathIndex];
  while (node && Math.hypot(node[0] + 0.5 - m.x, node[2] + 0.5 - m.z) < Math.max(0.35, m.halfWidth * 0.7) && Math.abs(node[1] - m.y) < 1.2) {
    m.pathIndex++;
    node = path[m.pathIndex];
    m.stuck = 0;
  }
  if (!node) {
    m.path = null;
    return;
  }
  openDoor(sim, m, node);
  steer(m, node[0] + 0.5 - m.x, node[2] + 0.5 - m.z, speed);
  if (node[1] > m.y + 0.6 && Math.hypot(node[0] + 0.5 - m.x, node[2] + 0.5 - m.z) < 1.3 + m.halfWidth) m.jump = true;
  if (m.hitWall && m.onGround) m.jump = true;
  if (Math.hypot(m.vx, m.vz) < 0.01) m.stuck++;
}

/** Siedler öffnen Türen auf ihrem Weg und schliessen sie danach wieder. */
function openDoor(sim: Sim, m: Mob, node: readonly [number, number, number]): void {
  if (m.def.type !== MobType.Siedler) return;
  if (m.door && Math.hypot(m.door[0] + 0.5 - m.x, m.door[2] + 0.5 - m.z) > 1.8) {
    const [x, y, z] = m.door;
    const id = sim.world.getBlock(x, y, z);
    if (defs[id]?.kind === 'door' && stateOfDoor(id).open) sim.toggleDoor(x, y, z);
    m.door = null;
  }
  const id = sim.world.getBlock(node[0], node[1], node[2]);
  if (defs[id]?.kind === 'door' && !stateOfDoor(id).open && Math.hypot(node[0] + 0.5 - m.x, node[2] + 0.5 - m.z) < 1.6) {
    sim.toggleDoor(node[0], node[1], node[2]);
    m.door = [node[0], node[1], node[2]];
  }
}

function steer(m: Mob, dx: number, dz: number, speed: number): void {
  const l = Math.hypot(dx, dz);
  if (l < 1e-4) return;
  m.moveX = dx / l;
  m.moveZ = dz / l;
  m.moveSpeed = speed;
  m.turnTo(Math.atan2(-dx, -dz));
}

/** Zufälliges Umherwandern mit Pausen. */
export function wander(sim: Sim, m: Mob, speed: number, home?: { x: number; y: number; z: number; r: number }): void {
  if (m.path) {
    followPath(sim, m, speed);
    if (m.stuck > 40) {
      m.path = null;
      m.stuck = 0;
    }
    return;
  }
  if (m.idleTimer > 0) {
    m.idleTimer--;
    if (m.idleTimer % 40 === 0) m.headYaw = (sim.random() - 0.5) * 1.6;
    m.headPitch *= 0.9;
    return;
  }
  m.idleTimer = 40 + sim.rand(160);
  if (sim.mobs.pathBudget <= 0) return;
  const r = home ? home.r : 9;
  const cx = home ? home.x : m.x;
  const cz = home ? home.z : m.z;
  const tx = Math.floor(cx + (sim.random() * 2 - 1) * r);
  const tz = Math.floor(cz + (sim.random() * 2 - 1) * r);
  for (let dy = 3; dy >= -4; dy--) {
    const ty = Math.floor(m.y) + dy;
    if (!canStand(sim.world, tx, ty, tz, m.cells) || isWater(sim.world.getBlock(tx, ty, tz))) continue;
    sim.mobs.pathBudget--;
    m.path = findPath(sim.world, Math.floor(m.x), Math.floor(m.y + 0.1), Math.floor(m.z), tx, ty, tz, { height: m.cells, maxNodes: 160, maxDrop: 2, doors: m.def.type === MobType.Siedler });
    m.pathIndex = 0;
    m.goalX = tx;
    m.goalY = ty;
    m.goalZ = tz;
    return;
  }
}

/** Flucht in die Gegenrichtung von (x, z). */
export function flee(sim: Sim, m: Mob, x: number, z: number, speed: number): void {
  if (!m.path || m.stuck > 15) {
    m.stuck = 0;
    const a = Math.atan2(m.z - z, m.x - x) + (sim.random() - 0.5) * 1.6;
    const tx = m.x + Math.cos(a) * 9;
    const tz = m.z + Math.sin(a) * 9;
    m.path = null;
    m.repath = 0;
    goTo(sim, m, tx, m.y, tz, speed, 1, 200);
    if (!m.path) steer(m, Math.cos(a), Math.sin(a), speed);
    return;
  }
  followPath(sim, m, speed);
}

// ---------------------------------------------------------------------------
// Friedliche Kreaturen
// ---------------------------------------------------------------------------

/** Paarung: Herzen, aufeinander zugehen, Nachwuchs. Gibt true zurück, solange das Tier damit beschäftigt ist. */
export function courtship(sim: Sim, m: Mob, s: number): boolean {
  if (m.love <= 0) return false;
  m.love--;
  if (m.love % 20 === 0) sim.particles('heart', m.x, m.y + m.height + 0.2, m.z, 1);
  const mate = sim.mobs.find(m, 9, (o) => o.def.type === m.def.type && o.love > 0 && !o.baby);
  if (!mate) return false;
  m.lookAt(mate.x, mate.y + mate.height * 0.8, mate.z);
  if (dist(m, mate) < 1.4 + m.halfWidth) {
    if (++m.special > 40) sim.mobs.breed(m, mate);
  } else goTo(sim, m, mate.x, mate.y, mate.z, s, 0.8);
  return true;
}

function thinkAnimal(sim: Sim, m: Mob): void {
  const s = m.def.speed;
  if (m.attackCooldown > 0) m.attackCooldown--;
  if (m.panic > 0) {
    m.panic--;
    const p = sim.players.get(m.lastPlayer);
    flee(sim, m, p?.x ?? m.x + 1, p?.z ?? m.z, s * 1.7);
    return;
  }
  // Das Hornrind wehrt sich, wenn es angegriffen wird
  if (m.angry > 0) {
    m.angry--;
    const p = sim.players.get(m.target);
    if (targetable(p) && dist(m, p) < 18) {
      chaseAndHit(sim, m, p, s * 1.6);
      return;
    }
    m.angry = 0;
  }
  if (courtship(sim, m, s)) return;
  // Futter lockt an
  const feeder = nearestPlayer(sim, m, 8, (p) => !p.dead && m.def.food.includes(p.heldId() ?? -1));
  if (feeder) {
    m.lookAt(feeder.x, feeder.y + 1.5, feeder.z);
    if (dist(m, feeder) > 2.4) goTo(sim, m, feeder.x, feeder.y, feeder.z, s * 1.1, 2);
    else m.path = null;
    return;
  }
  if (m.baby) {
    const parent = sim.mobs.find(m, 12, (o) => o.def.type === m.def.type && !o.baby);
    if (parent && dist(m, parent) > 4) {
      goTo(sim, m, parent.x, parent.y, parent.z, s * 1.2, 2.5, 200);
      return;
    }
  }
  if (m.def.type === MobType.Wollbock) {
    if (m.grazing > 0) {
      m.grazing--;
      m.headPitch = -0.7;
      if (m.grazing === 0) {
        const x = Math.floor(m.x);
        const y = Math.floor(m.y - 0.1);
        const z = Math.floor(m.z);
        if (sim.world.getBlock(x, y, z) === GRASS) {
          sim.setBlock(x, y, z, DIRT);
          m.sheared = false;
          if (m.baby) m.age = Math.min(0, m.age + 1200);
        }
      }
      return;
    }
    if (sim.rand(m.sheared ? 500 : 1500) === 0 && sim.world.getBlock(Math.floor(m.x), Math.floor(m.y - 0.1), Math.floor(m.z)) === GRASS) {
      m.grazing = 40;
      m.path = null;
      return;
    }
  }
  wander(sim, m, s * 0.8);
}

function thinkSettler(sim: Sim, m: Mob): void {
  const s = m.def.speed;
  if (m.busyWith) {
    const p = sim.players.get(m.busyWith);
    if (p?.window?.mob === m.id) {
      m.path = null;
      m.lookAt(p.x, p.y + 1.6, p.z);
      m.turnTo(Math.atan2(-(p.x - m.x), -(p.z - m.z)), 0.15);
      return;
    }
    m.busyWith = 0;
  }
  if (m.panic > 0) {
    m.panic--;
    if (m.home) goTo(sim, m, m.home[0] + 0.5, m.home[1], m.home[2] + 0.5, s * 1.5, 1.2);
    return;
  }
  const foe = m.idleTimer % 10 === 0 ? sim.mobs.find(m, 10, (o) => o.def.hostile) : null;
  if (foe) {
    m.panic = 80;
    m.path = null;
    return;
  }
  if (m.home && sim.isNight()) {
    if (!goTo(sim, m, m.home[0] + 0.5, m.home[1], m.home[2] + 0.5, s, 1.2, 600)) return;
    m.headPitch = -0.3;
    return;
  }
  const near = nearestPlayer(sim, m, 5, (p) => !p.dead);
  if (near && !m.path) m.lookAt(near.x, near.y + 1.6, near.z);
  wander(sim, m, s * 0.8, m.home ? { x: m.home[0], y: m.home[1], z: m.home[2], r: 14 } : undefined);
}

// ---------------------------------------------------------------------------
// Feindliche Kreaturen
// ---------------------------------------------------------------------------

/** Verfolgen und zuschlagen; true, wenn ein Treffer gesessen hat. */
export function chaseAndHit(sim: Sim, m: Mob, p: PlayerState, speed: number): boolean {
  let hit = false;
  const d = Math.hypot(p.x - m.x, p.z - m.z);
  m.lookAt(p.x, p.y + 1.5, p.z);
  const reach = m.halfWidth + 1;
  if (d < reach && Math.abs(p.y - m.y) < Math.max(1.6, m.height)) {
    m.turnTo(Math.atan2(-(p.x - m.x), -(p.z - m.z)));
    if (m.attackCooldown <= 0 && sees(sim, m, p)) {
      m.attackCooldown = 20;
      hit = sim.mobs.hitPlayer(m, p, m.def.attack);
    }
  }
  if (d > reach * 0.7) goTo(sim, m, p.x, p.y, p.z, speed, reach * 0.6);
  return hit;
}

/** Ziel wählen bzw. behalten. */
export function acquire(sim: Sim, m: Mob, range: number): PlayerState | null {
  if (sim.rules.difficulty === 0) return null;
  let p = sim.players.get(m.target);
  // Erst der Abstand, dann die teure Sichtlinie (das Ziel kann weit weg gereist sein)
  if (targetable(p) && dist(m, p) < range * 2) {
    if (sees(sim, m, p)) m.lostSight = 0;
    else m.lostSight++;
    if (m.lostSight < 200) return p;
  }
  m.target = 0;
  if (sim.tickCount % 10 !== m.id % 10) return null;
  // Schleichende Spieler werden später bemerkt, im Nebel alle
  range *= 1 - 0.45 * sim.sky.now.fog;
  p = nearestPlayer(sim, m, range, (q) => targetable(q) && dist(m, q) < (q.sneaking ? range * 0.6 : range) && (sees(sim, m, q) || dist(m, q) < 4)) ?? undefined;
  if (p) {
    m.target = p.id;
    m.lostSight = 0;
    m.path = null;
    m.repath = 0;
  }
  return p ?? null;
}

function thinkHostile(sim: Sim, m: Mob): void {
  let s = m.def.speed;
  // Vom Horn des Nachtvogts angetrieben
  if (m.rally > 0) {
    m.rally--;
    s *= 1.3;
  }
  // Vom Horn eines Spielers verscheucht
  if (m.panic > 0) {
    m.panic--;
    const p = sim.players.get(m.lastPlayer);
    flee(sim, m, p?.x ?? m.x + 1, p?.z ?? m.z, s * 1.4);
    return;
  }
  if (m.def.brain === 'schattling') return thinkShade(sim, m);
  if (m.def.brain === 'vogt') return thinkWarden(sim, m);
  // Beim Ansturm zählt der Dorfstein, ausser jemand stellt sich in den Weg
  if (m.raid && !acquire(sim, m, 12) && march(sim, m, s * 1.1)) return;
  if (m.attackCooldown > 0) m.attackCooldown--;
  const bright = sim.lightAt(m.x, m.y + 0.5, m.z);
  switch (m.def.brain) {
    case 'nahkampf': {
      const p = acquire(sim, m, 20);
      if (p) chaseAndHit(sim, m, p, s * 1.25);
      else wander(sim, m, s * 0.7);
      return;
    }
    case 'fernkampf': {
      const p = acquire(sim, m, 18);
      if (!p) {
        wander(sim, m, s * 0.7);
        return;
      }
      const d = dist(m, p);
      m.lookAt(p.x, p.y + 1.4, p.z);
      const clear = m.lostSight === 0;
      if (d < 5) flee(sim, m, p.x, p.z, s * 1.2);
      else if (d > 13 || !clear) goTo(sim, m, p.x, p.y, p.z, s, 6);
      else {
        // Seitlich umkreisen
        m.path = null;
        const side = (m.id & 1 ? 1 : -1) * ((sim.tickCount >> 6) & 1 ? 1 : -1);
        const dx = p.x - m.x;
        const dz = p.z - m.z;
        const ahead = canStand(sim.world, Math.floor(m.x + (-dz / d) * side), Math.floor(m.y + 0.1), Math.floor(m.z + (dx / d) * side), m.cells);
        if (ahead) steer(m, -dz * side, dx * side, s * 0.5);
        m.turnTo(Math.atan2(-dx, -dz), 1);
      }
      if (clear && d < 16 && m.attackCooldown <= 0) {
        m.attackCooldown = sim.rules.difficulty === 3 ? 30 : 45;
        sim.objects.shootAt(m, p);
      }
      return;
    }
    case 'kletterer': {
      m.climb = false;
      // Bei Helligkeit friedlich, ausser es wurde angegriffen
      const calm = bright > 9 && m.angry <= 0;
      if (m.angry > 0) m.angry--;
      const p = calm ? null : acquire(sim, m, 16);
      if (!p) {
        m.target = 0;
        wander(sim, m, s * 0.6);
        return;
      }
      const d = dist(m, p);
      // Anspringen
      if (d > 2 && d < 5 && m.onGround && m.lostSight === 0 && sim.rand(12) === 0) {
        const k = 0.42 / d;
        m.vx += (p.x - m.x) * k;
        m.vz += (p.z - m.z) * k;
        m.vy = 0.4;
      }
      chaseAndHit(sim, m, p, s * 1.15);
      if (Math.hypot(p.x - m.x, p.z - m.z) < 12 && (p.y > m.y + 1 || !m.path)) {
        // Direkt auf das Ziel zu und Wände hoch
        steer(m, p.x - m.x, p.z - m.z, s * 1.1);
        m.climb = true;
        m.jump = false;
      }
      return;
    }
    case 'berster': {
      const p = acquire(sim, m, 17);
      if (!p) {
        m.swell = Math.max(0, m.swell - 1);
        wander(sim, m, s * 0.7);
        return;
      }
      const d = dist(m, p);
      m.lookAt(p.x, p.y + 1.4, p.z);
      if ((d < 2.9 && m.lostSight === 0) || (m.swell > 0 && d < 5.5 && m.lostSight === 0)) {
        if (m.swell === 0) sim.mobSound('fuse', m);
        m.path = null;
        m.swell++;
        if (m.swell >= 30) sim.mobs.burst(m);
        return;
      }
      m.swell = Math.max(0, m.swell - 1);
      goTo(sim, m, p.x, p.y, p.z, s * 1.15, 1.5);
      return;
    }
    case 'waechter': {
      const p = acquire(sim, m, 14);
      if (!p) {
        if (m.home && Math.hypot(m.home[0] - m.x, m.home[2] - m.z) > 6) goTo(sim, m, m.home[0] + 0.5, m.home[1], m.home[2] + 0.5, s, 2);
        else wander(sim, m, s * 0.5);
        return;
      }
      if (m.special > 0) m.special--;
      const d = dist(m, p);
      if (d < 5.5 && m.onGround && m.special <= 0 && m.lostSight === 0) {
        m.special = 110;
        sim.mobs.stomp(m);
      }
      chaseAndHit(sim, m, p, s * 1.2);
      return;
    }
    case 'huscher': {
      const p = acquire(sim, m, 19);
      if (!p) {
        m.special = 0;
        wander(sim, m, s * 0.6);
        return;
      }
      if (m.special > 0) {
        // Nach dem Schlag im Bogen zurückweichen
        m.special--;
        flee(sim, m, p.x, p.z, s * 1.25);
        if (m.special === 0) m.path = null;
        return;
      }
      chaseAndHit(sim, m, p, s * 1.45);
      if (m.attackCooldown === 20) {
        m.special = 26;
        m.path = null;
      }
      return;
    }
    case 'schlamm': {
      const p = acquire(sim, m, m.grazing > 0 ? 6.5 : 14);
      if (!p) {
        // Flach im Schlamm liegen, ab und zu ein Stück weiterkriechen
        if (m.grazing > 0) m.grazing--;
        else if (sim.rand(140) === 0) m.grazing = 400 + sim.rand(400);
        else wander(sim, m, s * 0.5);
        return;
      }
      if (m.grazing > 0) {
        m.grazing = 0;
        sim.particles('splash', m.x, m.y + 0.3, m.z, 12);
        sim.mobSound('mobIdle', m);
      }
      const d = dist(m, p);
      if (d > 1.8 && d < 4.5 && m.onGround && m.lostSight === 0 && sim.rand(18) === 0) {
        m.vx += ((p.x - m.x) / d) * 0.4;
        m.vz += ((p.z - m.z) / d) * 0.4;
        m.vy = 0.36;
      }
      if (chaseAndHit(sim, m, p, s * 1.2)) {
        p.slow = Math.max(p.slow, 60);
        p.dirty = true;
      }
      return;
    }
    default:
      wander(sim, m, s);
  }
}

export function think(sim: Sim, m: Mob): void {
  m.moveSpeed = 0;
  m.jump = false;
  if (isSwimmer(m.def.brain)) thinkWater(sim, m);
  else if (m.def.brain === 'falter') thinkMoth(sim, m);
  else if (m.def.brain === 'fahlfalter') thinkPale(sim, m);
  else if (m.def.brain === 'motte') sim.rim.thinkMoth(m);
  else if (m.def.brain === 'koloss') sim.forge.think(m);
  else if (m.def.brain === 'brummel') thinkBrummel(sim, m);
  else if (m.def.brain === 'irrlicht') thinkWisp(sim, m);
  else if (m.def.brain === 'begleiter') thinkFox(sim, m);
  else if (m.def.brain === 'huepfer') thinkHopper(sim, m);
  else if (m.def.brain === 'tier') thinkAnimal(sim, m);
  else if (m.def.brain === 'siedler') thinkSettler(sim, m);
  else if (m.def.brain === 'kraemer') thinkPeddler(sim, m);
  else if (m.def.brain === 'lasttier') thinkToad(sim, m);
  else if (m.def.brain === 'lauscher') thinkListener(sim, m);
  else thinkHostile(sim, m);
}
