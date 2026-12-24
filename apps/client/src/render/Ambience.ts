/** Kleine Dinge in der Luft: Dampf der Geysire, fallendes Laub im Herbstwald, Asche im Aschenland. */
import { Biome, geyserAt, GEYSER, type World } from '@blockcraft/shared';
import type { Particles } from './Particles';

const RANGE = 3;

export class Ambience {
  /** Geysire je Spalte (Spalten werden einmal durchsucht). */
  private readonly vents = new Map<number, [number, number, number][]>();
  private timer = 0;
  private drift = 0;
  /** Nächster ausbrechender Geysir: Abstand, sonst unendlich (für den Klang). */
  roar = Infinity;

  constructor(private readonly particles: Particles) {}

  /** Ein Block hat sich geändert: Spalte neu durchsuchen. */
  changed(x: number, z: number): void {
    this.vents.delete((x >> 4) * 0x200000 + (z >> 4));
  }

  private find(world: World, cx: number, cz: number): readonly [number, number, number][] {
    const key = cx * 0x200000 + cz;
    const old = this.vents.get(key);
    if (old) return old;
    const col = world.getColumn(cx, cz);
    if (!col) return [];
    const out: [number, number, number][] = [];
    col.blocks.forEach((s, sy) => {
      if (!s) return;
      for (let i = s.indexOf(GEYSER); i >= 0; i = s.indexOf(GEYSER, i + 1)) out.push([cx * 16 + (i & 15), sy * 16 + (i >> 8), cz * 16 + ((i >> 4) & 15)]);
    });
    if (this.vents.size > 400) this.vents.clear();
    this.vents.set(key, out);
    return out;
  }

  update(dt: number, x: number, y: number, z: number, world: World, time: number, biome: Biome, outdoors: boolean): void {
    this.timer += dt;
    if (this.timer >= 0.05) {
      this.timer = 0;
      this.roar = Infinity;
      const [cx, cz] = [Math.floor(x) >> 4, Math.floor(z) >> 4];
      for (let dz = -RANGE; dz <= RANGE; dz++)
        for (let dx = -RANGE; dx <= RANGE; dx++)
          for (const [gx, gy, gz] of this.find(world, cx + dx, cz + dz)) {
            if (world.getBlock(gx, gy, gz) !== GEYSER) continue;
            const g = geyserAt(gx, gy, gz, time);
            if (g.phase === 'ruhe') continue;
            const d = Math.hypot(gx - x, gy - y, gz - z);
            if (g.phase === 'ausbruch') {
              this.roar = Math.min(this.roar, d);
              this.particles.emit('steam', gx + 0.5, gy + 1.1, gz + 0.5, d < 24 ? 3 : 1);
              this.particles.emit('splash', gx + 0.5, gy + 1.2, gz + 0.5, 1);
            } else if (Math.random() < 0.3) this.particles.emit('splash', gx + 0.5, gy + 1.05, gz + 0.5, 2);
          }
    }
    if (!outdoors || (biome !== Biome.Autumn && biome !== Biome.Ash)) return;
    this.drift += dt * (biome === Biome.Ash ? 26 : 5);
    for (; this.drift >= 1; this.drift--) {
      const a = Math.random() * Math.PI * 2;
      const r = 2 + Math.random() * 16;
      const [px, py, pz] = [x + Math.cos(a) * r, y + 2 + Math.random() * 7, z + Math.sin(a) * r];
      if (world.getLight(Math.floor(px), Math.floor(py), Math.floor(pz)) >> 4 > 9) this.particles.emit(biome === Biome.Ash ? 'ash' : 'leaf', px, py, pz, 1);
    }
  }
}
