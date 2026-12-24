/** Riffrochen (nimmt Leute mit, die ihm Seegras bringen) und Lanzenmuräne (lauert und stösst zu). */
import { FLUID_KIND } from '../registry/blocks';
import { SEAGRASS } from '../registry/items';
import type { PlayerState } from '../sim/PlayerState';
import type { Sim } from '../sim/Sim';
import { nearestPlayer } from './ai';
import type { Mob } from './Mob';
import { headTo, newCourse } from './water';

/** So lange nimmt ein Rochen jemanden mit (Ticks). */
export const RAY_RIDE = 2400;

/** Rechtsklick auf einen Rochen. */
export function useRay(sim: Sim, p: PlayerState, m: Mob): void {
  if (m.riders[0]) return;
  if (p.mode !== 'creative') {
    if (p.heldId() !== SEAGRASS) return sim.notice(p, 'Er mustert dich neugierig. Für ein Büschel Seegras nimmt er dich vielleicht mit.');
    p.consumeHeld();
  }
  sim.sound('eat', m.x, m.y, m.z);
  sim.particles('heart', m.x, m.y + 0.6, m.z, 5);
  m.modeTicks = p.mode === 'creative' ? Infinity : RAY_RIDE;
  sim.vehicles.mount(p, m);
}

/** Während der Mitnahme: Die Zeit läuft, kurz vorher warnt er. */
export function carryTick(sim: Sim, m: Mob, p: PlayerState): void {
  m.modeTicks--;
  if (m.modeTicks === 200) sim.notice(p, 'Der Rochen wird unruhig. Bald schwimmt er wieder allein weiter.');
  if (m.modeTicks <= 0) {
    sim.vehicles.dismount(p);
    sim.notice(p, 'Der Rochen zieht weiter. Danke für das Seegras!');
  }
}

export function thinkRay(sim: Sim, m: Mob): void {
  const s = m.def.speed;
  if (sim.rand(700) === 0) sim.mobSound('mobIdle', m);
  // Wer Seegras zeigt, bekommt Besuch
  const friend = nearestPlayer(sim, m, 12, (p) => !p.dead && !p.vehicle && p.heldId() === SEAGRASS && p.inWater);
  if (friend) {
    const d = Math.hypot(friend.x - m.x, friend.y + 0.6 - m.y, friend.z - m.z);
    if (d > 2.4) headTo(m, friend.x - m.x, friend.y + 0.6 - m.y, friend.z - m.z, s * 1.5);
    else m.turnTo(Math.atan2(-(friend.x - m.x), -(friend.z - m.z)), 0.1);
    return;
  }
  // Weite, ruhige Bahnen
  const near = Math.hypot(m.goalX - m.x, m.goalY - m.y, m.goalZ - m.z);
  if (m.idleTimer-- <= 0 || near < 1.5 || m.hitWall) {
    m.idleTimer = 160 + sim.rand(200);
    newCourse(sim, m, 18, 3);
  }
  if (near > 1) headTo(m, m.goalX - m.x, m.goalY - m.y, m.goalZ - m.z, m.panic > 0 ? s * 2.6 : s, 0.06);
  if (m.panic > 0) m.panic--;
}

/** Ticks vom Drohen bis zum Stoss, Dauer des Stosses und Pause danach. */
const THREAT = 14;
const LUNGE = 11;
const PAUSE = 60;

export function thinkMoray(sim: Sim, m: Mob): void {
  m.home ??= [m.x, m.y, m.z];
  if (m.attackCooldown > 0) m.attackCooldown--;
  const prey = nearestPlayer(sim, m, 9, (p) => !p.dead && p.mode !== 'creative' && p.inWater);
  if (m.modeTicks > 0) {
    // Drohen (Maul auf), dann blitzschnell zustossen; die Richtung steht beim Losschiessen fest
    m.modeTicks--;
    m.angry = 10;
    if (m.modeTicks >= LUNGE) {
      if (prey) m.turnTo(Math.atan2(-(prey.x - m.x), -(prey.z - m.z)), 0.5);
      if (m.modeTicks === LUNGE && prey) [m.goalX, m.goalY, m.goalZ] = [prey.x - m.x, prey.y + 0.8 - m.y, prey.z - m.z];
      return;
    }
    headTo(m, m.goalX, m.goalY, m.goalZ, 0.105);
    if (prey && m.attackCooldown <= 0 && Math.hypot(prey.x - m.x, prey.y + 0.8 - m.y, prey.z - m.z) < 1.35) {
      sim.mobs.hitPlayer(m, prey, m.def.attack);
      m.attackCooldown = PAUSE;
      m.modeTicks = 0;
    }
    if (m.modeTicks === 0) m.attackCooldown = Math.max(m.attackCooldown, PAUSE);
    return;
  }
  if (prey && m.attackCooldown <= 0 && sees(sim, m, prey)) {
    m.modeTicks = THREAT + LUNGE;
    sim.mobSound('mobHurt', m);
    return;
  }
  // Zurück ins Versteck
  const [hx, hy, hz] = m.home;
  if (Math.hypot(hx - m.x, hy - m.y, hz - m.z) > 0.8) headTo(m, hx - m.x, hy - m.y, hz - m.z, m.def.speed * 1.4);
}

/** Freie Sicht durchs Wasser? */
function sees(sim: Sim, m: Mob, p: PlayerState): boolean {
  const [dx, dy, dz] = [p.x - m.x, p.y + 0.9 - m.y - 0.3, p.z - m.z];
  const n = Math.ceil(Math.hypot(dx, dy, dz) * 2);
  for (let i = 1; i < n; i++) if (FLUID_KIND[sim.world.getBlock(Math.floor(m.x + (dx * i) / n), Math.floor(m.y + 0.3 + (dy * i) / n), Math.floor(m.z + (dz * i) / n))] !== 1) return i > n - 2;
  return true;
}
