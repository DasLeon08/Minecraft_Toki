/** Fundstücke aus den Rätselruinen: Froststab und Klangschale. */
import { AIR, defs, LOOT_CHEST, SPAWNER, WATER } from '../registry/blocks';
import { ICE } from '../registry/blocksNacht';
import { FROST_STAFF, SINGING_BOWL } from '../registry/items';
import type { PlayerState } from './PlayerState';
import type { Sim } from './Sim';

/** Pause bis zum nächsten Einsatz (Ticks). */
export const FROST_WAIT = 360;
export const ECHO_WAIT = 500;
/** So lange stehen Gegner still. */
export const FREEZE_TICKS = 120;
const FROST_RANGE = 9;
const BRIDGE = 14;
export const ECHO_RANGE = 14;
const ECHO_MAX = 220;

/** Diese lassen sich nicht einfrieren. Der Schlackenkoloss erschrickt aber vor der Kälte. */
const BOSSES = new Set(['koloss', 'motte', 'vogt', 'waechter']);

/** Lässt die Klangschale das hier aufleuchten? Erze, Schatztruhen und Brutsteine. */
export const echoes = (id: number): boolean => id === LOOT_CHEST || id === SPAWNER || /erz$/.test(defs[id]?.key ?? '');

function ready(sim: Sim, p: PlayerState, item: number, wait: number): boolean {
  const left = (p.cooldowns.get(item) ?? 0) - sim.tickCount;
  if (left > 0) return false;
  p.cooldowns.set(item, sim.tickCount + wait);
  sim.emit({ t: 'cooldown', item, ticks: wait }, p.id);
  return true;
}

/** Froststab: Gegner ringsum erstarren, und Wasser vor den Füssen gefriert zu einem Steg. */
export function useFrost(sim: Sim, p: PlayerState): void {
  if (!ready(sim, p, FROST_STAFF, FROST_WAIT)) return;
  const [dx, dz] = [-Math.sin(p.yaw), -Math.cos(p.yaw)];
  sim.sound('burst', p.x, p.y + 1, p.z);
  sim.sound('wisp', p.x, p.y + 1.4, p.z, undefined, 0.6);
  for (let i = 0; i < 10; i++) sim.particles('frost', p.x + Math.cos(i * 0.63) * 2.4, p.y + 0.5, p.z + Math.sin(i * 0.63) * 2.4, 4);
  for (const q of sim.players.values()) if (Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) < 5) q.fire = 0;
  let n = 0;
  for (const m of sim.mobs.list.values()) {
    if (!m.def.hostile || m.dying > 0 || Math.hypot(m.x - p.x, m.y - p.y, m.z - p.z) > FROST_RANGE) continue;
    if (m.def.brain === 'koloss') sim.forge.quench(m);
    if (BOSSES.has(m.def.brain)) continue;
    m.fire = 0;
    m.frozen = FREEZE_TICKS;
    m.swell = 0;
    sim.particles('frost', m.x, m.y + m.height / 2, m.z, 10);
    n++;
  }
  // Steg: drei Blöcke breit in Blickrichtung, auf der Höhe, auf der man steht oder schwimmt
  let ice = 0;
  const y0 = Math.floor(p.y + 0.2);
  const seen = new Set<string>();
  for (let step = 0; step <= BRIDGE; step++)
    for (let side = -1; side <= 1; side++) {
      const [x, z] = [Math.floor(p.x + dx * step - dz * side), Math.floor(p.z + dz * step + dx * side)];
      if (seen.has(`${x},${z}`)) continue;
      seen.add(`${x},${z}`);
      for (const y of [y0 + 1, y0, y0 - 1]) {
        if (sim.world.getBlockOrUnloaded(x, y, z) !== WATER || sim.world.getBlockOrUnloaded(x, y + 1, z) !== AIR) continue;
        sim.setBlock(x, y, z, ICE[0]);
        if (ice++ % 3 === 0) sim.particles('frost', x + 0.5, y + 1.1, z + 0.5, 2);
        break;
      }
    }
  if (n) sim.notice(p, n === 1 ? 'Ein Gegner erstarrt. Der erste Treffer sitzt jetzt besonders tief.' : `${n} Gegner erstarren. Der erste Treffer sitzt jetzt besonders tief.`);
}

/** Klangschale: Erze, Schatztruhen und Brutsteine ringsum leuchten durch die Wände hindurch auf. */
export function useBowl(sim: Sim, p: PlayerState): void {
  if (!ready(sim, p, SINGING_BOWL, ECHO_WAIT)) return;
  const [px, py, pz] = [Math.floor(p.x), Math.floor(p.y + 1), Math.floor(p.z)];
  const found: [number, number, number, number][] = [];
  const R = ECHO_RANGE;
  for (let z = -R; z <= R; z++)
    for (let x = -R; x <= R; x++) {
      const col = sim.world.getColumn((px + x) >> 4, (pz + z) >> 4);
      if (!col) continue;
      for (let y = Math.max(-R, 1 - py); y <= R && py + y < 256; y++) {
        if (x * x + y * y + z * z > R * R) continue;
        const id = col.getBlock((px + x) & 15, py + y, (pz + z) & 15);
        if (id && echoes(id)) found.push([px + x, py + y, pz + z, id]);
      }
    }
  const far = (e: number[]): number => Math.hypot(e[0] - px, e[1] - py, e[2] - pz);
  found.sort((a, b) => far(a) - far(b));
  sim.sound('bell', p.x, p.y + 1, p.z, undefined, 1.6);
  sim.emit({ t: 'echo', x: p.x, y: p.y + 1, z: p.z, list: found.slice(0, ECHO_MAX) }, p.id);
  if (!found.length) sim.notice(p, 'Der Ton verklingt. Hier ist weit und breit nur Stein.');
}
