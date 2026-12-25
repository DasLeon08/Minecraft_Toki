import * as THREE from 'three';
import { XP_ORB, type ItemEntitySnapshot, type World } from '@blockcraft/shared';
import { entityLight, type LightEnv } from './entityLight';
import type { ItemMesh, ItemModels } from './itemModels';

interface View {
  mesh: ItemMesh;
  itemId: number;
  design: string;
  pile: number;
  snap: ItemEntitySnapshot;
  x: number;
  y: number;
  z: number;
}

/** Fliegt nach dem Aufsammeln noch kurz zum Spieler. */
interface Flying {
  mesh: ItemMesh;
  t: number;
  from: THREE.Vector3;
}

const PICKUP_SECONDS = 0.15;
/** Grosse Stapel zeigen mehrere leicht versetzte Stücke. */
const pileOf = (count: number): number => (count > 48 ? 5 : count > 32 ? 4 : count > 16 ? 3 : count > 1 ? 2 : 1);

/** Herumliegende Items: schweben auf und ab und drehen sich, Stapel als kleine Haufen. */
export class ItemRenderer {
  readonly group = new THREE.Group();
  private readonly views = new Map<number, View>();
  private readonly flying: Flying[] = [];

  constructor(private readonly models: ItemModels) {}

  /** Neue Liste aus der Simulation übernehmen; verschwundene Items fliegen zu `target`, wenn es nah ist. */
  sync(list: ItemEntitySnapshot[], target: THREE.Vector3): void {
    const seen = new Set<number>();
    for (const snap of list) {
      seen.add(snap.id);
      const orb = snap.item.id === XP_ORB;
      const pile = orb ? 1 : pileOf(snap.item.count);
      let v = this.views.get(snap.id);
      if (!v || v.itemId !== snap.item.id || v.design !== (snap.item.design ?? '') || v.pile !== pile) {
        const at = v ? { x: v.x, y: v.y, z: v.z } : { x: snap.x, y: snap.y, z: snap.z };
        if (v) this.remove(snap.id);
        const mesh = this.build(snap.item.id, pile, snap.item.design);
        const flat = this.models.get(snap.item.id).flat;
        mesh.scale.setScalar(orb ? 0.16 + Math.min(0.2, snap.item.count * 0.006) : flat ? 0.5 : 0.25);
        this.group.add(mesh);
        v = { mesh, itemId: snap.item.id, design: snap.item.design ?? '', pile, snap, ...at };
        this.views.set(snap.id, v);
      }
      v.snap = snap;
    }
    for (const [id, v] of [...this.views]) {
      if (seen.has(id)) continue;
      if (v.mesh.position.distanceTo(target) < 3.5) {
        this.views.delete(id);
        this.flying.push({ mesh: v.mesh, t: 0, from: v.mesh.position.clone() });
      } else this.remove(id);
    }
  }

  private build(itemId: number, pile: number, design?: string): ItemMesh {
    const model = this.models.of(itemId, design);
    const mesh = this.models.mesh(model);
    for (let i = 1; i < pile; i++) {
      const more = this.models.mesh(model);
      more.light = mesh.light;
      // Flache Bilder liegen hintereinander, Blöcke leicht versetzt übereinander
      if (model.flat) more.position.set(0, 0, i * 0.075);
      else more.position.set(Math.sin(i * 2.4) * 0.3, i * 0.16, Math.cos(i * 1.7) * 0.3);
      mesh.add(more);
    }
    return mesh;
  }

  private remove(id: number): void {
    const v = this.views.get(id);
    if (!v) return;
    this.group.remove(v.mesh);
    this.views.delete(id);
  }

  update(dt: number, seconds: number, world: World, env: LightEnv, camera: THREE.Camera, target: THREE.Vector3): void {
    const k = Math.min(1, dt * 18);
    for (const v of this.views.values()) {
      const { snap, mesh } = v;
      v.x += (snap.x - v.x) * k;
      v.y += (snap.y - v.y) * k;
      v.z += (snap.z - v.z) * k;
      const orb = v.itemId === XP_ORB;
      // Jedes Item schwebt und dreht sich in seinem eigenen Takt
      mesh.position.set(v.x, v.y + (orb ? 0.2 : 0.32) + Math.sin(seconds * 2 + snap.id) * 0.1, v.z);
      if (orb) mesh.quaternion.copy(camera.quaternion);
      else mesh.rotation.set(0, seconds + snap.id, 0);
      if (orb) {
        const p = 0.85 + Math.sin(seconds * 8 + snap.id) * 0.15;
        mesh.light = [p, 1, p * 0.8];
      } else entityLight(world, snap.x, snap.y + 0.25, snap.z, env, mesh.light);
    }
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const f = this.flying[i];
      f.t += dt / PICKUP_SECONDS;
      if (f.t >= 1) {
        this.group.remove(f.mesh);
        this.flying.splice(i, 1);
        continue;
      }
      f.mesh.position.lerpVectors(f.from, target, f.t * f.t);
    }
  }

  get count(): number {
    return this.views.size;
  }

  clearTextures(): void {
    for (const v of this.views.values()) {
      const { geometry } = this.models.of(v.itemId, v.design || undefined);
      v.mesh.traverse((m) => ((m as THREE.Mesh).geometry = geometry));
    }
  }

  dispose(): void {
    for (const id of [...this.views.keys()]) this.remove(id);
    for (const f of this.flying) this.group.remove(f.mesh);
  }
}
