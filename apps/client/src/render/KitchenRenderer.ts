import * as THREE from 'three';
import type { World } from '@blockcraft/shared';
import { entityLight, type LightEnv } from './entityLight';
import type { ItemMesh, ItemModels } from './itemModels';

const RANGE = 24;
/** Feste Plätze der sechs Zutaten auf der Brühe. */
const SPOTS = [
  [-0.14, -0.12],
  [0.13, 0.12],
  [0.14, -0.13],
  [-0.12, 0.14],
  [0, -0.02],
  [0.02, 0.2],
] as const;

interface View {
  x: number;
  y: number;
  z: number;
  key: string;
  parts: ItemMesh[];
}

/** Zutaten, die in den Töpfen der Umgebung schwimmen. */
export class KitchenRenderer {
  readonly group = new THREE.Group();
  private readonly views = new Map<string, View>();
  private timer = 0;

  constructor(private readonly models: ItemModels) {}

  update(dt: number, seconds: number, px: number, pz: number, world: World, env: LightEnv): void {
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = 0.15;
      this.collect(px, pz, world);
    }
    for (const v of this.views.values())
      v.parts.forEach((m, i) => {
        const [sx, sz] = SPOTS[i];
        const t = seconds * 1.6 + i * 2.1;
        m.position.set(v.x + 0.5 + sx + Math.sin(t * 0.7) * 0.02, v.y + 0.735 + Math.sin(t) * 0.018, v.z + 0.5 + sz);
        m.rotation.set(-Math.PI / 2 + Math.sin(t) * 0.14, 0, i * 1.3 + Math.sin(t * 0.4) * 0.3);
        entityLight(world, v.x + 0.5, v.y + 1.1, v.z + 0.5, env, m.light);
      });
  }

  private collect(px: number, pz: number, world: World): void {
    const seen = new Set<string>();
    const [cx, cz] = [Math.floor(px) >> 4, Math.floor(pz) >> 4];
    for (let dz = -2; dz <= 2; dz++)
      for (let dx = -2; dx <= 2; dx++) {
        const col = world.getColumn(cx + dx, cz + dz);
        if (!col || col.blockEntities.size === 0) continue;
        for (const [i, be] of col.blockEntities) {
          if (be.type !== 'kochstelle' || be.ready) continue;
          const ids = be.container.slots.map((s) => s?.id ?? 0).filter(Boolean);
          const [x, y, z] = [col.cx * 16 + (i & 15), i >> 8, col.cz * 16 + ((i >> 4) & 15)];
          if (!ids.length || Math.hypot(x - px, z - pz) > RANGE) continue;
          const at = `${x},${y},${z}`;
          seen.add(at);
          const key = ids.join(',');
          const old = this.views.get(at);
          if (old?.key === key) continue;
          if (old) this.drop(at, old);
          const parts = ids.slice(0, SPOTS.length).map((id) => {
            const model = this.models.get(id);
            const mesh = this.models.mesh(model);
            mesh.scale.setScalar(model.flat ? 0.24 : 0.13);
            this.group.add(mesh);
            return mesh;
          });
          this.views.set(at, { x, y, z, key, parts });
        }
      }
    for (const [k, v] of this.views) if (!seen.has(k)) this.drop(k, v);
  }

  private drop(key: string, v: View): void {
    for (const m of v.parts) this.group.remove(m);
    this.views.delete(key);
  }

  /** Zahl der gerade schwimmenden Stücke (Tests). */
  get count(): number {
    return [...this.views.values()].reduce((n, v) => n + v.parts.length, 0);
  }

  clearTextures(): void {
    for (const [k, v] of [...this.views]) this.drop(k, v);
  }

  dispose(): void {
    this.clearTextures();
  }
}
