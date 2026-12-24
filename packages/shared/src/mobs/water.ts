/** Wassertiere: Silberlinge schwimmen in Schwärmen, Glimmquallen treiben in der Tiefe und leuchten. */
import { Biome, isSea } from '../gen/biomes';
import { FLUID_KIND, IS_OPAQUE } from '../registry/blocks';
import { moveBox } from '../physics/move';
import type { Sim } from '../sim/Sim';
import type { World } from '../world/World';
import type { Mob } from './Mob';
import { thinkMoray, thinkRay } from './reef';
import { MobType, type MobBrain } from './registry';

export const isSwimmer = (b: MobBrain): boolean => b === 'fisch' || b === 'qualle' || b === 'rochen' || b === 'muraene';

/** So lange überlebt ein Fisch an Land (Ticks). */
const DRY_TICKS = 220;

const isWaterAt = (w: World, x: number, y: number, z: number): boolean => FLUID_KIND[w.getBlock(Math.floor(x), Math.floor(y), Math.floor(z))] === 1;

/** Bewegung im Wasser (frei in alle Richtungen) und hilfloses Zappeln an Land. */
export function swim(m: Mob, world: World): void {
  const mid = m.y + m.height / 2;
  m.inWater = isWaterAt(world, m.x, mid, m.z);
  m.inLava = FLUID_KIND[world.getBlock(Math.floor(m.x), Math.floor(mid), Math.floor(m.z))] === 2;
  if (m.inWater) {
    m.vx += m.moveX * m.moveSpeed;
    m.vy += m.moveY * m.moveSpeed;
    m.vz += m.moveZ * m.moveSpeed;
    // Nicht aus dem Wasser springen
    if (m.vy > 0 && !isWaterAt(world, m.x, m.y + m.height + m.vy + 0.12, m.z)) m.vy = Math.min(0, -m.vy * 0.2);
  }
  const r = moveBox(world, m.box(), m.vx, m.vy, m.vz, 0, false);
  m.x = (r.box.minX + r.box.maxX) / 2;
  m.y = r.box.minY;
  m.z = (r.box.minZ + r.box.maxZ) / 2;
  m.hitWall = r.hitX || r.hitZ;
  m.onGround = r.onGround;
  if (r.hitX) m.vx = 0;
  if (r.hitZ) m.vz = 0;
  if (r.hitY) m.vy = 0;
  if (m.inWater) {
    m.vx *= 0.86;
    m.vy *= 0.86;
    m.vz *= 0.86;
  } else {
    m.vy = (m.vy - 0.08) * 0.98;
    m.vx *= m.onGround ? 0.5 : 0.96;
    m.vz *= m.onGround ? 0.5 : 0.96;
  }
  m.fallDistance = 0;
}

export function headTo(m: Mob, dx: number, dy: number, dz: number, speed: number, turn = 0.3): void {
  const l = Math.hypot(dx, dy, dz) || 1;
  m.moveX = dx / l;
  m.moveY = dy / l;
  m.moveZ = dz / l;
  m.moveSpeed = speed;
  if (Math.hypot(dx, dz) > 0.05) m.turnTo(Math.atan2(-dx, -dz), turn);
  m.headPitch = Math.max(-0.7, Math.min(0.7, Math.atan2(dy, Math.hypot(dx, dz))));
}

/** Neues Ziel im Wasser suchen (bleibt in der Nähe des Schwarms). */
export function newCourse(sim: Sim, m: Mob, reach: number, drop: number): void {
  for (let i = 0; i < 6; i++) {
    const x = m.x + (sim.random() * 2 - 1) * reach;
    const y = m.y + (sim.random() * 2 - 1) * drop;
    const z = m.z + (sim.random() * 2 - 1) * reach;
    if (!isWaterAt(sim.world, x, y, z) || !isWaterAt(sim.world, (x + m.x) / 2, (y + m.y) / 2, (z + m.z) / 2)) continue;
    m.goalX = x;
    m.goalY = y;
    m.goalZ = z;
    return;
  }
  m.goalX = m.x;
  m.goalY = m.y;
  m.goalZ = m.z;
}

export function thinkWater(sim: Sim, m: Mob): void {
  m.moveSpeed = 0;
  if (!m.inWater) {
    // An Land: zappeln, nach einer Weile geht die Luft aus
    if (m.onGround && sim.rand(9) === 0) {
      m.vy = 0.28;
      m.vx += (sim.random() - 0.5) * 0.28;
      m.vz += (sim.random() - 0.5) * 0.28;
      m.yaw = sim.random() * Math.PI * 2;
    }
    if (++m.special > DRY_TICKS && m.special % 20 === 0) sim.mobs.hurt(m, 1, null);
    return;
  }
  if (m.def.brain === 'rochen') return thinkRay(sim, m);
  if (m.def.brain === 'muraene') return thinkMoray(sim, m);
  m.special = 0;
  const s = m.def.speed;
  if (m.def.brain === 'qualle') {
    // Pulsierend auf und ab, brennt bei Berührung
    if (m.attackCooldown > 0) m.attackCooldown--;
    if (m.idleTimer-- <= 0 || m.hitWall) {
      m.idleTimer = 60 + sim.rand(120);
      newCourse(sim, m, 5, 4);
    }
    const pulse = 0.4 + 0.6 * Math.max(0, Math.sin((sim.tickCount + m.id * 13) * 0.16));
    headTo(m, m.goalX - m.x, m.goalY - m.y, m.goalZ - m.z, s * pulse);
    if (m.attackCooldown <= 0)
      for (const p of sim.players.values())
        if (!p.dead && p.mode !== 'creative' && Math.hypot(p.x - m.x, p.z - m.z) < 0.75 && p.y < m.y + m.height && p.y + 1.7 > m.y) {
          m.attackCooldown = 30;
          sim.mobs.hitPlayer(m, p, m.def.attack);
        }
    return;
  }
  // Fische weichen Spielern aus
  for (const p of sim.players.values()) {
    const d = Math.hypot(p.x - m.x, p.y + 0.9 - m.y, p.z - m.z);
    if (d < (p.sprinting ? 5 : 2.8) && !p.vehicle) {
      headTo(m, m.x - p.x, sim.random() - 0.6, m.z - p.z, s * 2.6);
      m.idleTimer = 10;
      m.panic = 0;
      return;
    }
  }
  if (m.panic > 0) m.panic--;
  const near = Math.hypot(m.goalX - m.x, m.goalY - m.y, m.goalZ - m.z);
  if (m.idleTimer-- <= 0 || near < 0.6 || m.hitWall) {
    m.idleTimer = 30 + sim.rand(80);
    // Dem Schwarm folgen: Kurs des nächsten Artgenossen übernehmen
    const mate = sim.rand(3) ? sim.mobs.find(m, 7, (o) => o.def.type === m.def.type && o.inWater) : null;
    if (mate && isWaterAt(sim.world, mate.goalX, mate.goalY, mate.goalZ)) {
      m.goalX = mate.goalX + sim.random() * 1.6 - 0.8;
      m.goalY = mate.goalY + sim.random() * 0.8 - 0.4;
      m.goalZ = mate.goalZ + sim.random() * 1.6 - 0.8;
      if (!isWaterAt(sim.world, m.goalX, m.goalY, m.goalZ)) newCourse(sim, m, 8, 2.5);
    } else newCourse(sim, m, 8, 2.5);
  }
  if (near > 0.4) headTo(m, m.goalX - m.x, m.goalY - m.y, m.goalZ - m.z, s * (m.panic > 0 ? 2.4 : 1));
}

/** Setzt ab und zu einen Schwarm oder eine Qualle ins Wasser rund um die Spieler. */
export function spawnWater(sim: Sim, cap: number): void {
  if (sim.tickCount % 30 !== 0) return;
  for (const p of sim.players.values()) {
    let n = 0;
    for (const m of sim.mobs.list.values()) if (isSwimmer(m.def.brain) && Math.abs(m.x - p.x) < 72 && Math.abs(m.z - p.z) < 72) n++;
    if (n >= cap) continue;
    const a = sim.random() * Math.PI * 2;
    const r = 18 + sim.random() * 30;
    const x = Math.floor(p.x + Math.cos(a) * r);
    const z = Math.floor(p.z + Math.sin(a) * r);
    const bed = sim.mobs.surface(x, z);
    if (bed < 0 || FLUID_KIND[sim.world.getBlock(x, bed + 1, z)] !== 1) continue;
    let top = bed + 1;
    while (FLUID_KIND[sim.world.getBlock(x, top + 1, z)] === 1 && top < 250) top++;
    const depth = top - bed;
    if (depth < 2 || IS_OPAQUE[sim.world.getBlock(x, top + 1, z)]) continue;
    if (depth >= 6 && sim.random() < (sim.isNight() ? 0.55 : 0.2)) {
      sim.mobs.add(MobType.Glimmqualle, x + 0.5, bed + 1.5 + sim.rand(depth - 3), z + 0.5);
      continue;
    }
    const biome = sim.biomeAt(x, z);
    const count = (t: MobType): number => [...sim.mobs.list.values()].filter((m) => m.def.type === t && Math.hypot(m.x - p.x, m.z - p.z) < 80).length;
    if (depth >= 6 && biome !== null && isSea(biome)) {
      const roll = sim.random();
      if (roll < 0.09 && count(MobType.Riffrochen) < 2) {
        sim.mobs.add(MobType.Riffrochen, x + 0.5, bed + 2 + sim.rand(depth - 3), z + 0.5, { yaw: a, variant: sim.rand(2) });
        continue;
      }
      if (roll < (sim.isNight() ? 0.24 : 0.15) && sim.rules.difficulty > 0 && (biome === Biome.Reef || sim.generator?.landmarks?.at(x, z)?.kind === 'halle') && count(MobType.Lanzenmuraene) < 2) {
        sim.mobs.add(MobType.Lanzenmuraene, x + 0.5, bed + 1.1, z + 0.5, { yaw: a });
        continue;
      }
    }
    const y = bed + 1 + sim.random() * (depth - 1.2);
    const group = Math.min(cap - n, 3 + sim.rand(4));
    const reef = biome === Biome.Reef;
    const look = sim.rand(4);
    for (let i = 0; i < group; i++) {
      const [fx, fy, fz] = [x + 0.5 + sim.random() * 3 - 1.5, y + sim.random() * 0.6, z + 0.5 + sim.random() * 3 - 1.5];
      if (isWaterAt(sim.world, fx, fy, fz) && isWaterAt(sim.world, fx, fy + 0.5, fz)) sim.mobs.add(reef ? MobType.Riffling : MobType.Silberling, fx, fy, fz, { variant: reef ? look : 0 });
    }
  }
}
