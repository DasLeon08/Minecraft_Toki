/** Explosionen: Schaden mit Deckung, Rückstoss und (falls erlaubt) zerstörte Blöcke. */
import { AIR, BLAST_BARREL, defs, FLUID_KIND, IS_OPAQUE } from '../registry/blocks';
import { blockDrops } from '../registry/mining';
import type { World } from '../world/World';
import type { Sim } from './Sim';

/** Anteil der Sichtlinien (0–1), die von der Explosion zum Körper frei sind. */
function exposure(world: World, x: number, y: number, z: number, tx: number, ty: number, tz: number, height: number): number {
  let free = 0;
  const pts = [0.15, 0.5, 0.9];
  for (const h of pts) {
    const by = ty + height * h;
    const d = Math.hypot(tx - x, by - y, tz - z);
    const n = Math.ceil(d / 0.4);
    let ok = true;
    for (let i = 1; i < n && ok; i++) {
      const t = i / n;
      if (IS_OPAQUE[world.getBlock(Math.floor(x + (tx - x) * t), Math.floor(y + (by - y) * t), Math.floor(z + (tz - z) * t))]) ok = false;
    }
    if (ok) free++;
  }
  return free / pts.length;
}

export function explode(sim: Sim, x: number, y: number, z: number, power: number, killer: string): void {
  const { world } = sim;
  sim.emit({ t: 'explosion', x, y, z, power });
  sim.sound('explosion', x, y, z);
  // Betroffene Blöcke zuerst bestimmen, damit Deckung den Zustand vor der Explosion nutzt
  const broken = new Map<string, [number, number, number]>();
  if (sim.rules.blastBlocks) {
    const steps = 12;
    for (let i = 0; i < steps; i++)
      for (let j = 0; j < steps; j++)
        for (let k = 0; k < steps; k++) {
          if (i > 0 && i < steps - 1 && j > 0 && j < steps - 1 && k > 0 && k < steps - 1) continue;
          let dx = (i / (steps - 1)) * 2 - 1;
          let dy = (j / (steps - 1)) * 2 - 1;
          let dz = (k / (steps - 1)) * 2 - 1;
          const l = Math.hypot(dx, dy, dz);
          dx = (dx / l) * 0.3;
          dy = (dy / l) * 0.3;
          dz = (dz / l) * 0.3;
          let force = power * (0.7 + sim.random() * 0.6);
          let px = x;
          let py = y;
          let pz = z;
          while (force > 0) {
            const bx = Math.floor(px);
            const by = Math.floor(py);
            const bz = Math.floor(pz);
            const id = world.getBlockOrUnloaded(bx, by, bz);
            if (id < 0) break;
            if (id !== AIR) {
              if (defs[id].hardness < 0 && !FLUID_KIND[id]) break;
              force -= ((FLUID_KIND[id] ? 100 : defs[id].resistance) / 3 + 0.3) * 0.3;
              if (force > 0) broken.set(`${bx},${by},${bz}`, [bx, by, bz]);
            }
            force -= 0.225;
            px += dx;
            py += dy;
            pz += dz;
          }
        }
  }
  // Schaden
  const range = power * 2;
  const hurt = (tx: number, ty: number, tz: number, h: number): { damage: number; f: number } | null => {
    const d = Math.hypot(tx - x, ty + h / 2 - y, tz - z);
    if (d > range) return null;
    const f = (1 - d / range) * exposure(world, x, y, z, tx, ty, tz, h);
    return f > 0 ? { damage: Math.floor(((f * f + f) / 2) * 7 * range + 1), f } : null;
  };
  for (const p of sim.players.values()) {
    if (p.dead) continue;
    const r = hurt(p.x, p.y, p.z, 1.8);
    if (!r) continue;
    sim.hurtPlayer(p, r.damage * [0.5, 0.6, 1, 1.4][sim.rules.difficulty], 'explosion', { x, z, strength: 0, killer });
    const l = Math.hypot(p.x - x, p.y + 1 - y, p.z - z) || 1;
    if (p.mode !== 'creative') sim.emit({ t: 'push', vx: ((p.x - x) / l) * r.f, vy: Math.max(0.1, ((p.y + 1 - y) / l) * r.f), vz: ((p.z - z) / l) * r.f }, p.id);
  }
  for (const m of [...sim.mobs.list.values()]) {
    const r = hurt(m.x, m.y, m.z, m.height);
    if (r) {
      m.hurtTime = 0;
      sim.mobs.hurt(m, r.damage, null, { x: m.x - x, z: m.z - z, strength: r.f });
    }
  }
  // Blöcke entfernen; rund ein Drittel bleibt als Item erhalten
  for (const [bx, by, bz] of broken.values()) {
    const id = world.getBlock(bx, by, bz);
    if (id === AIR || FLUID_KIND[id]) continue;
    if (id === BLAST_BARREL) {
      sim.setBlock(bx, by, bz, AIR);
      sim.objects.barrel(bx, by, bz, 10 + sim.rand(20));
      continue;
    }
    const be = sim.getBlockEntity(bx, by, bz);
    if (be) for (const s of be.container.slots) if (s) sim.spawnItem(s, bx + 0.5, by + 0.5, bz + 0.5);
    if (sim.random() < 1 / 3) for (const s of blockDrops(id, 266, () => sim.random())) sim.spawnItem(s, bx + 0.5, by + 0.5, bz + 0.5);
    sim.setBlock(bx, by, bz, AIR);
  }
}
