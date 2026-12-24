/** Irrlicht: erscheint an Nebelmorgen, schwebt voraus und wartet, bis man folgt. */
import { IS_OPAQUE } from '../registry/blocks';
import type { Sim } from '../sim/Sim';
import type { Mob } from './Mob';

/** Boden unter dem Irrlicht; Laub und Stämme gleitet es hindurch. */
function groundAt(sim: Sim, x: number, y: number, z: number): number {
  const [bx, bz] = [Math.floor(x), Math.floor(z)];
  for (let by = Math.floor(y) + 3; by > y - 12; by--) if (IS_OPAQUE[sim.world.getBlock(bx, by, bz)] && !IS_OPAQUE[sim.world.getBlock(bx, by + 1, bz)]) return by + 1;
  return Math.floor(y);
}

export function thinkWisp(sim: Sim, m: Mob): void {
  // Löst sich der Nebel auf, verlischt es
  if (sim.sky.now.fog < 0.2 || !m.home) {
    if (++m.special > 60) {
      sim.particles('rune', m.x, m.y + 0.3, m.z, 6);
      sim.mobs.list.delete(m.id);
      return;
    }
  }
  if (sim.tickCount % 90 === m.id % 90) sim.sound('wisp', m.x, m.y, m.z);
  let near = Infinity;
  let guide = null;
  for (const p of sim.players.values()) {
    const d = Math.hypot(p.x - m.x, p.z - m.z);
    if (!p.dead && d < near) [near, guide] = [d, p];
  }
  const [gx, , gz] = m.home ?? [m.x, m.y, m.z];
  const [dx, dz] = [gx + 0.5 - m.x, gz + 0.5 - m.z];
  const left = Math.hypot(dx, dz);
  if (left < 1.2 && near < 8 && m.home) {
    sim.sky.reveal(m);
    return;
  }
  // Nur weiter, wenn jemand folgt; kommt man zu nah, wird es schneller
  const follow = guide && near < 13 && left > 0.8;
  const pace = follow ? Math.min(1, 0.35 + Math.max(0, 9 - near) * 0.16) : 0;
  const ground = groundAt(sim, m.x + (left > 1 ? (dx / left) * 1.5 : 0), m.y, m.z + (left > 1 ? (dz / left) * 1.5 : 0));
  const wob = Math.sin((sim.tickCount + m.id * 13) * 0.11);
  const wantY = ground + 1.3 + wob * 0.35;
  m.moveSpeed = m.def.speed;
  m.moveX = left > 0.01 ? (dx / left) * pace + (-dz / left) * wob * 0.3 * (pace + 0.2) : 0;
  m.moveZ = left > 0.01 ? (dz / left) * pace + (dx / left) * wob * 0.3 * (pace + 0.2) : 0;
  m.moveY = Math.max(-1, Math.min(1, (wantY - m.y) * 0.8));
  if (guide) m.lookAt(guide.x, guide.y + 1.4, guide.z);
  if (sim.tickCount % 4 === 0) sim.particles('rune', m.x, m.y + 0.5, m.z, 1);
}
