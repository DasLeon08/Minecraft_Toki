/** Angreifer eines Nachtansturms: Marsch auf den Dorfstein, die flinken Schattlinge und der Nachtvogt mit seinem Horn. */
import type { Sim } from '../sim/Sim';
import { acquire, chaseAndHit, dist, goTo, wander } from './ai';
import type { Mob } from './Mob';

/** Zieht zum Dorfstein; true, wenn der Marsch diesen Tick bestimmt. */
export function march(sim: Sim, m: Mob, speed: number): boolean {
  const r = sim.raids.active;
  if (!m.raid || !r) return false;
  const [dx, dz] = [r.x + 0.5 - m.x, r.z + 0.5 - m.z];
  const d = Math.hypot(dx, dz);
  if (d < 3) {
    m.path = null;
    m.lookAt(r.x + 0.5, r.y + 0.8, r.z + 0.5);
    m.turnTo(Math.atan2(-dx, -dz), 0.2);
    // Hämmert auf den Stein ein
    if (sim.tickCount % 20 === m.id % 20 && m.onGround) m.jump = true;
    return true;
  }
  // Weite Wege in Etappen suchen, sonst reicht die Wegsuche nicht
  if (d > 15) {
    const [gx, gz] = [m.x + (dx / d) * 11, m.z + (dz / d) * 11];
    const y = sim.mobs.surface(Math.floor(gx), Math.floor(gz)) + 1;
    goTo(sim, m, Math.floor(gx) + 0.5, y > 0 ? y : m.y, Math.floor(gz) + 0.5, speed, 2.5);
  } else goTo(sim, m, r.x + 0.5, r.y + 1, r.z + 0.5, speed, 2, 700);
  return true;
}

/** Schattling: beachtet Spieler kaum, will nur zum Stein, und weicht Schlägen aus. */
export function thinkShade(sim: Sim, m: Mob): void {
  const s = m.def.speed;
  if (m.attackCooldown > 0) m.attackCooldown--;
  if (m.special > 0) m.special--;
  const p = acquire(sim, m, m.raid ? 6 : 15);
  if (p && m.special <= 0 && m.onGround && dist(m, p) < 3.4 && sim.rand(4) === 0) {
    // Zur Seite wegschnellen
    m.special = 34;
    const [dx, dz] = [p.x - m.x, p.z - m.z];
    const l = Math.hypot(dx, dz) || 1;
    const side = sim.rand(2) ? 1 : -1;
    m.vx += (-dz / l) * 0.42 * side - (dx / l) * 0.12;
    m.vz += (dx / l) * 0.42 * side - (dz / l) * 0.12;
    m.vy = 0.24;
    sim.particles('smoke', m.x, m.y + 0.4, m.z, 3);
    return;
  }
  if (march(sim, m, s * 1.2)) {
    if (p && dist(m, p) < 1.5 && m.attackCooldown <= 0) {
      m.attackCooldown = 26;
      sim.mobs.hitPlayer(m, p, m.def.attack);
    }
    return;
  }
  if (p) chaseAndHit(sim, m, p, s * 1.2);
  else wander(sim, m, s * 0.7);
}

/** Nachtvogt: treibt mit dem Horn alle in der Nähe an und schlägt hart zu. */
export function thinkWarden(sim: Sim, m: Mob): void {
  const s = m.def.speed;
  if (m.attackCooldown > 0) m.attackCooldown--;
  if (m.special > 0) m.special--;
  const p = acquire(sim, m, m.raid ? 13 : 20);
  if (m.modeTicks > 0) {
    // Bläst gerade: steht still, danach sind alle schneller und etwas geheilt
    m.path = null;
    m.grazing = 2;
    if (--m.modeTicks === 14) {
      sim.sound('horn', m.x, m.y + 2, m.z);
      for (const o of sim.mobs.list.values()) {
        if (!o.def.hostile || o.dying > 0 || o === m || dist(o, m) > 16) continue;
        o.rally = 140;
        o.panic = 0;
        o.health = Math.min(o.def.health, o.health + 4);
        sim.particles('rune', o.x, o.y + o.height + 0.2, o.z, 5);
      }
    }
    return;
  }
  m.grazing = 0;
  if (m.special <= 0 && (p || m.raid)) {
    m.special = 260;
    m.modeTicks = 34;
    return;
  }
  if (p && dist(m, p) < 14) chaseAndHit(sim, m, p, s * 1.2);
  else if (!march(sim, m, s)) wander(sim, m, s * 0.6);
}
