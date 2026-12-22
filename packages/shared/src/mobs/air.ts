/** Fliegende Kreaturen. Der Glutfalter tanzt nachts über Wiesen und wird von Lichtern angezogen. */
import { AIR, FLUID_KIND, GRASS, TALL_GRASS } from '../registry/blocks';
import { moveBox } from '../physics/move';
import type { Sim } from '../sim/Sim';
import type { World } from '../world/World';
import type { Mob } from './Mob';
import { MobType, type MobBrain } from './registry';

export const isFlyer = (b: MobBrain): boolean => b === 'falter';

/** Freies Schweben mit weichem Ausgleiten; Wasser meidet der Falter. */
export function fly(m: Mob, world: World): void {
  const feet = FLUID_KIND[world.getBlock(Math.floor(m.x), Math.floor(m.y), Math.floor(m.z))];
  m.inWater = feet === 1;
  m.inLava = feet === 2;
  m.vx += m.moveX * m.moveSpeed;
  m.vy += m.moveY * m.moveSpeed + (feet ? 0.03 : 0);
  m.vz += m.moveZ * m.moveSpeed;
  if (m.dying > 0) m.vy -= 0.03;
  const r = moveBox(world, m.box(), m.vx, m.vy, m.vz, 0, false);
  m.x = (r.box.minX + r.box.maxX) / 2;
  m.y = r.box.minY;
  m.z = (r.box.minZ + r.box.maxZ) / 2;
  m.hitWall = r.hitX || r.hitZ || r.hitY;
  m.onGround = r.onGround;
  if (r.hitX) m.vx = 0;
  if (r.hitZ) m.vz = 0;
  if (r.hitY) m.vy = 0;
  m.vx *= 0.88;
  m.vy *= 0.88;
  m.vz *= 0.88;
  m.fallDistance = 0;
}

export function thinkMoth(sim: Sim, m: Mob): void {
  const s = m.def.speed;
  // Am Morgen steigen die Falter auf und verlöschen
  if (!sim.isNight()) {
    m.moveX = m.moveZ = 0;
    m.moveY = 1;
    m.moveSpeed = s;
    if (++m.special > 90) {
      sim.particles('flame', m.x, m.y + 0.2, m.z, 3);
      sim.mobs.list.delete(m.id);
    }
    return;
  }
  m.special = 0;
  const near = Math.hypot(m.goalX - m.x, m.goalY - m.y, m.goalZ - m.z);
  if (m.idleTimer-- <= 0 || near < 0.5 || m.hitWall) {
    m.idleTimer = 25 + sim.rand(50);
    // Von einigen Flugzielen das hellste nehmen: so sammeln sie sich um Laternen
    let best = -1;
    const ground = sim.mobs.surface(Math.floor(m.x), Math.floor(m.z));
    for (let i = 0; i < 5; i++) {
      const x = m.x + (sim.random() * 2 - 1) * 6;
      const z = m.z + (sim.random() * 2 - 1) * 6;
      const y = Math.max(ground + 1.4, Math.min(ground + 5, m.y + (sim.random() * 2 - 1) * 2));
      if (sim.world.getBlock(Math.floor(x), Math.floor(y), Math.floor(z)) !== AIR) continue;
      const l = (sim.world.getLight(Math.floor(x), Math.floor(y), Math.floor(z)) & 15) + sim.random();
      if (l <= best) continue;
      best = l;
      m.goalX = x;
      m.goalY = y;
      m.goalZ = z;
    }
  }
  const [dx, dy, dz] = [m.goalX - m.x, m.goalY - m.y, m.goalZ - m.z];
  const l = Math.hypot(dx, dy, dz) || 1;
  // Flatternd: kleine Ausschläge quer zur Flugbahn
  const wob = Math.sin((sim.tickCount + m.id * 17) * 0.5) * 0.7;
  m.moveX = dx / l + (-dz / l) * wob * 0.5;
  m.moveY = dy / l + wob * 0.6;
  m.moveZ = dz / l + (dx / l) * wob * 0.5;
  m.moveSpeed = s;
  if (Math.hypot(dx, dz) > 0.1) m.turnTo(Math.atan2(-dx, -dz), 0.25);
}

/** Setzt in klaren Nächten Falter über Wiesen und Waldboden. */
export function spawnMoths(sim: Sim): void {
  if (sim.tickCount % 40 !== 0 || !sim.isNight() || sim.weather !== 0) return;
  for (const p of sim.players.values()) {
    let n = 0;
    for (const m of sim.mobs.list.values()) if (isFlyer(m.def.brain) && Math.abs(m.x - p.x) < 56 && Math.abs(m.z - p.z) < 56) n++;
    if (n >= 6) continue;
    const a = sim.random() * Math.PI * 2;
    const r = 10 + sim.random() * 24;
    const x = Math.floor(p.x + Math.cos(a) * r);
    const z = Math.floor(p.z + Math.sin(a) * r);
    const y = sim.mobs.surface(x, z);
    if (y < 0 || Math.abs(y - p.y) > 14 || sim.world.getBlock(x, y, z) !== GRASS) continue;
    const above = sim.world.getBlock(x, y + 1, z);
    if ((above !== AIR && above !== TALL_GRASS) || sim.world.getBlock(x, y + 2, z) !== AIR) continue;
    for (let i = 0; i <= sim.rand(3); i++) sim.mobs.add(MobType.Glutfalter, x + 0.3 + i * 0.3, y + 2 + i * 0.4, z + 0.5);
  }
}
