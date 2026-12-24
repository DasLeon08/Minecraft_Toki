/** Kleine Dinge in Luft und Wasser: Dampf der Geysire, Blasen der Luftquellen, fallendes Laub, Asche. */
import { AIR_VENT, Biome, FLUID_KIND, geyserAt, GEYSER, FORGE_HEARTH, QUENCH_BUCKET, type World } from '@blockcraft/shared';
import type { Particles } from './Particles';

const RANGE = 3;
/** Blöcke, an denen sich in der Luft oder im Wasser etwas regt. */
const SOURCES = [GEYSER, AIR_VENT, QUENCH_BUCKET[0], FORGE_HEARTH[3]];

export class Ambience {
  /** Geysire, Luftquellen und volle Kübel je Spalte (Spalten werden einmal durchsucht). */
  private readonly vents = new Map<number, [number, number, number][]>();
  private timer = 0;
  private drift = 0;
  /** Nächster ausbrechender Geysir: Abstand, sonst unendlich (für den Klang). */
  roar = Infinity;
  /** Eine Blase steigt aus einer nahen Luftquelle (Klang). */
  onBubble: ((x: number, y: number, z: number) => void) | null = null;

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
      for (const vent of SOURCES) for (let i = s.indexOf(vent); i >= 0; i = s.indexOf(vent, i + 1)) out.push([cx * 16 + (i & 15), sy * 16 + (i >> 8), cz * 16 + ((i >> 4) & 15)]);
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
            const id = world.getBlock(gx, gy, gz);
            if (id === AIR_VENT) {
              if (Math.random() > 0.45 || FLUID_KIND[world.getBlock(gx, gy + 1, gz)] !== 1) continue;
              this.particles.emit('bubble', gx + 0.5, gy + 1.1 + Math.random() * 5, gz + 0.5, 1);
              if (Math.random() < 0.3 && Math.hypot(gx - x, gy - y, gz - z) < 14) this.onBubble?.(gx + 0.5, gy + 1, gz + 0.5);
              continue;
            }
            if (id === QUENCH_BUCKET[0]) {
              // Volle Löschkübel tropfen
              if (Math.random() < 0.05) this.particles.emit('splash', gx + 0.3 + Math.random() * 0.4, gy + 0.02, gz + 0.3 + Math.random() * 0.4, 1);
              continue;
            }
            if (id === FORGE_HEARTH[3]) {
              if (Math.random() < 0.4) this.particles.emit(Math.random() < 0.15 ? 'smoke' : 'flame', gx + 0.5, gy + 0.95, gz + 0.5, 1);
              continue;
            }
            if (id !== GEYSER) continue;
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
