/**
 * Lauscher: blind, jagt nach Geräuschen. Er läuft dorthin, wo zuletzt etwas zu hören war, horcht dort
 * und gibt auf, wenn es still bleibt. Wer schleicht, kommt an ihm vorbei – berühren sollte man ihn nicht.
 */
import type { Sim } from '../sim/Sim';
import { dist, goTo, wander } from './ai';
import type { Mob } from './Mob';

/** So weit hört er höchstens. */
const HEARING = 26;
/** So lange sucht er nach dem letzten Geräusch. */
const PATIENCE = 160;

export function thinkListener(sim: Sim, m: Mob): void {
  const s = m.def.speed;
  if (m.attackCooldown > 0) m.attackCooldown--;
  if (sim.rules.difficulty === 0) return wander(sim, m, s * 0.5);

  // Lautestes neues Geräusch: gross und nah zählt am meisten
  let best = 0;
  for (const n of sim.noises) {
    if (n.tick <= m.special || sim.players.get(n.by)?.mode === 'creative') continue;
    const d = Math.hypot(n.x - m.x, n.y - m.y, n.z - m.z);
    const loud = Math.min(n.radius, HEARING) - d;
    if (loud <= best) continue;
    best = loud;
    [m.earX, m.earY, m.earZ] = [n.x, n.y, n.z];
    m.target = n.by;
  }
  if (best > 0) {
    if (m.angry <= 0) sim.mobSound('mobIdle', m);
    m.angry = PATIENCE;
  }
  m.special = sim.tickCount;

  // Was er berührt, spürt er – ausser jemand hält ganz still
  for (const p of sim.players.values()) {
    if (p.dead || p.mode === 'creative' || Math.abs(p.y - m.y) > 1.7) continue;
    const d = Math.hypot(p.x - m.x, p.z - m.z);
    if (d > m.halfWidth + (m.angry > 0 ? 1.1 : 0.55)) continue;
    m.lookAt(p.x, p.y + 1.4, p.z);
    m.turnTo(Math.atan2(-(p.x - m.x), -(p.z - m.z)));
    if (m.attackCooldown <= 0) {
      m.attackCooldown = 24;
      m.angry = PATIENCE;
      [m.earX, m.earY, m.earZ] = [p.x, p.y, p.z];
      sim.mobs.hitPlayer(m, p, m.def.attack);
    }
    return;
  }

  if (m.angry > 0) {
    m.angry--;
    const there = Math.hypot(m.earX - m.x, m.earZ - m.z) < 1.3 && Math.abs(m.earY - m.y) < 2.5;
    if (there) {
      // Angekommen: still stehen und horchen, den Kopf hin und her
      m.path = null;
      m.moveSpeed = 0;
      m.headYaw = Math.sin(sim.tickCount * 0.12) * 0.9;
      m.angry -= 2;
      return;
    }
    m.lookAt(m.earX, m.earY + 1, m.earZ);
    goTo(sim, m, m.earX, m.earY, m.earZ, s * 1.75, 0.9, 220);
    return;
  }
  m.target = 0;
  wander(sim, m, s * 0.6);
}

/** Getroffen weiss er, wo der Angreifer steht. */
export function startleListener(sim: Sim, m: Mob, x: number, y: number, z: number): void {
  [m.earX, m.earY, m.earZ] = [x, y, z];
  m.angry = PATIENCE;
  m.path = null;
  m.special = sim.tickCount;
  // Andere in der Nähe horchen auf
  for (const o of sim.mobs.list.values()) if (o !== m && o.def.brain === 'lauscher' && o.dying === 0 && dist(o, m) < 12) [o.earX, o.earY, o.earZ, o.angry] = [x, y, z, PATIENCE];
}
