/** Moosfuchs: scheuer Waldbewohner, mit Waldbeeren zähmbar. Gezähmt folgt er, sitzt auf Zuruf und kämpft mit. */
import type { PlayerState } from '../sim/PlayerState';
import type { Sim } from '../sim/Sim';
import { courtship, dist, flee, goTo, nearestPlayer, wander } from './ai';
import type { Mob } from './Mob';
import { canStand } from './pathfind';

/** Ab diesem Abstand holt ein gezähmter Fuchs mit einem Sprung auf. */
const RECALL = 26;

/** Wem gehört der Fuchs gerade? Nummern gelten nur für eine Sitzung; ist nur eine Person da, folgt er ihr. */
export function foxOwner(sim: Sim, m: Mob): PlayerState | null {
  const p = sim.players.get(m.owner);
  if (p) return p;
  if (m.variant === 0 || sim.players.size !== 1) return null;
  const only = sim.players.values().next().value ?? null;
  if (only) m.owner = only.id;
  return only;
}

/** Holt einen zurückgebliebenen Begleiter an die Seite des Spielers. */
export function recall(sim: Sim, m: Mob): void {
  if (m.variant === 0 || m.sitting || m.dying > 0) return;
  const p = foxOwner(sim, m);
  if (!p || p.dead || p.vehicle || !p.onGround || Math.hypot(p.x - m.x, p.y - m.y, p.z - m.z) < RECALL) return;
  for (let i = 0; i < 8; i++) {
    const x = Math.floor(p.x) + sim.rand(7) - 3;
    const z = Math.floor(p.z) + sim.rand(7) - 3;
    const y = Math.floor(p.y) + sim.rand(3) - 1;
    if (Math.hypot(x + 0.5 - p.x, z + 0.5 - p.z) < 1.2 || !sim.world.hasColumn(x >> 4, z >> 4) || !canStand(sim.world, x, y, z, m.cells)) continue;
    m.x = x + 0.5;
    m.y = y;
    m.z = z + 0.5;
    m.vx = m.vy = m.vz = 0;
    m.fallDistance = 0;
    m.path = null;
    return;
  }
}

export function thinkFox(sim: Sim, m: Mob): void {
  const s = m.def.speed;
  if (m.attackCooldown > 0) m.attackCooldown--;
  if (m.variant === 0) {
    thinkWild(sim, m, s);
    return;
  }
  const p = foxOwner(sim, m);
  if (m.sitting) {
    m.path = null;
    const near = p && dist(m, p) < 10 ? p : null;
    if (near) m.lookAt(near.x, near.y + 1.5, near.z);
    return;
  }
  if (courtship(sim, m, s)) return;
  if (!p || p.dead) {
    wander(sim, m, s * 0.8);
    return;
  }
  const foe = m.baby ? undefined : sim.mobs.list.get(p.foe);
  if (foe && foe.dying === 0 && foe.def.hostile && dist(p, foe) < 14) {
    m.lookAt(foe.x, foe.y + foe.height * 0.6, foe.z);
    const reach = m.halfWidth + foe.halfWidth + 0.7;
    if (Math.hypot(foe.x - m.x, foe.z - m.z) < reach && Math.abs(foe.y - m.y) < 1.8) {
      if (m.attackCooldown <= 0) {
        m.attackCooldown = 22;
        sim.mobs.hurt(foe, m.def.attack, p, { x: foe.x - m.x, z: foe.z - m.z, strength: 0.25 });
        sim.particles('hit', foe.x, foe.y + foe.height * 0.6, foe.z, 4);
      }
    } else goTo(sim, m, foe.x, foe.y, foe.z, s * 1.9, reach * 0.7);
    return;
  }
  const d = dist(m, p);
  m.lookAt(p.x, p.y + 1.5, p.z);
  if (d > 4.5 || m.special > 0) {
    // Einmal unterwegs, läuft er bis kurz vor die Füsse – sonst zittert er an der Grenze
    m.special = d > 2.6 ? 1 : 0;
    if (m.special) goTo(sim, m, p.x, p.y, p.z, s * (d > 11 ? 2.1 : 1.45), 2.4);
    else m.path = null;
    return;
  }
  if (!m.path && sim.rand(120) === 0) wander(sim, m, s * 0.7, { x: p.x, y: p.y, z: p.z, r: 4 });
  else if (m.path) wander(sim, m, s * 0.7);
}

function thinkWild(sim: Sim, m: Mob, s: number): void {
  if (m.panic > 0) {
    m.panic--;
    const p = sim.players.get(m.lastPlayer);
    flee(sim, m, p?.x ?? m.x + 1, p?.z ?? m.z, s * 1.9);
    return;
  }
  const feeder = nearestPlayer(sim, m, 9, (p) => !p.dead && m.def.food.includes(p.heldId() ?? -1));
  if (feeder) {
    m.lookAt(feeder.x, feeder.y + 1.5, feeder.z);
    if (dist(m, feeder) > 2.6) goTo(sim, m, feeder.x, feeder.y, feeder.z, s, 2.2);
    else m.path = null;
    return;
  }
  // Scheu: nur wer schleicht, kommt nahe heran
  const near = nearestPlayer(sim, m, 7, (p) => !p.dead && !p.sneaking);
  if (near) {
    flee(sim, m, near.x, near.z, s * 1.6);
    return;
  }
  wander(sim, m, s * 0.8);
}
