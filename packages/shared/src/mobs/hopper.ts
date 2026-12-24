/** Steppenhüpfer: scheues Reittier der Savanne. Wer schleicht und Weizen bringt, gewinnt sein Vertrauen. */
import { SADDLE, WHEAT_ITEM } from '../registry/items';
import type { PlayerState } from '../sim/PlayerState';
import type { Sim } from '../sim/Sim';
import { courtship, dist, flee, goTo, nearestPlayer, wander } from './ai';
import type { Mob } from './Mob';

/** Zustand in `variant`: Bits 0–1 Fellfarbe, 2–3 Vertrauen, 4 Sattel. */
const TRUST = 3;
const SADDLED = 16;
export const hopperFur = (v: number): number => v & 3;
export const hopperTrust = (v: number): number => (v >> 2) & 3;
export const hopperSaddled = (v: number): boolean => (v & SADDLED) !== 0;
export const isTame = (m: Mob): boolean => hopperTrust(m.variant) >= TRUST;
/** Jungtiere zahmer Eltern sind zahm, tragen aber noch keinen Sattel. */
export const hopperChild = (a: number, b: number, coin: boolean): number => hopperFur(coin ? a : b) | (Math.min(hopperTrust(a), hopperTrust(b)) << 2);

/** Rechtsklick: füttern, satteln, aufsteigen, absatteln. */
export function useHopper(sim: Sim, p: PlayerState, m: Mob): void {
  const held = p.heldId();
  if (held === WHEAT_ITEM && !isTame(m)) {
    p.consumeHeld();
    m.lastPlayer = p.id;
    m.panic = 0;
    m.path = null;
    const trust = p.mode === 'creative' ? TRUST : hopperTrust(m.variant) + 1;
    m.variant = (m.variant & ~12) | (trust << 2);
    sim.sound('eat', m.x, m.y, m.z);
    sim.particles('heart', m.x, m.y + m.height + 0.2, m.z, trust * 3);
    if (trust >= TRUST) {
      m.home = [m.x, m.y, m.z];
      sim.notice(p, 'Der Steppenhüpfer vertraut dir jetzt. Mit einem Sattel kannst du ihn reiten.');
    }
    return;
  }
  if (!isTame(m)) {
    sim.notice(p, 'Er traut dir noch nicht. Schleich dich an und biete ihm Weizen an.');
    return;
  }
  if (sim.mobs.feed(p, m) || m.baby) return;
  if (!hopperSaddled(m.variant)) {
    if (held !== SADDLE) {
      sim.notice(p, 'Ohne Sattel rutschst du beim ersten Satz herunter.');
      return;
    }
    m.variant |= SADDLED;
    p.consumeHeld();
    sim.sound('shear', m.x, m.y + 1, m.z);
    return;
  }
  if (p.sneaking && held === null) {
    if (m.riders[0]) return;
    m.variant &= ~SADDLED;
    sim.spawnItem({ id: SADDLE, count: 1 }, m.x, m.y + 1.2, m.z);
    sim.sound('shear', m.x, m.y + 1, m.z);
    return;
  }
  sim.vehicles.mount(p, m);
}

export function thinkHopper(sim: Sim, m: Mob): void {
  const s = m.def.speed;
  if (m.panic > 0) {
    m.panic--;
    const p = sim.players.get(m.lastPlayer);
    flee(sim, m, p?.x ?? m.x + 1, p?.z ?? m.z, s * 1.7);
    return;
  }
  if (courtship(sim, m, s)) return;
  const tame = isTame(m);
  // Weizen lockt; Wilde kommen nur zu jemandem, der sich klein macht
  const feeder = nearestPlayer(sim, m, tame ? 9 : 12, (p) => !p.dead && p.heldId() === WHEAT_ITEM && (tame || p.sneaking));
  if (feeder) {
    m.lookAt(feeder.x, feeder.y + 1.4, feeder.z);
    if (dist(m, feeder) > 2.8) goTo(sim, m, feeder.x, feeder.y, feeder.z, s * 0.9, 2.4);
    else m.path = null;
    return;
  }
  if (!tame) {
    const near = nearestPlayer(sim, m, 10, (p) => !p.dead && !p.sneaking);
    if (near) {
      flee(sim, m, near.x, near.z, s * 1.6);
      return;
    }
  }
  // Zahme warten dort, wo man abgestiegen ist
  wander(sim, m, s * 0.7, tame && m.home ? { x: m.home[0], y: m.home[1], z: m.home[2], r: 5 } : undefined);
}
