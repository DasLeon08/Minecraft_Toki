import * as THREE from 'three';
import { XP_ORB, type ItemEntitySnapshot, type World } from '@blockcraft/shared';
import { entityLight, type LightEnv } from './entityLight';
import type { ItemMesh, ItemModels } from './itemModels';

interface View {
  mesh: ItemMesh;
  itemId: number;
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

/** Herumliegende Items: drehende kleine Blöcke bzw. dicke Pixelbilder. */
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
      let v = this.views.get(snap.id);
      if (!v || v.itemId !== snap.item.id) {
        if (v) this.remove(snap.id);
        const model = this.models.get(snap.item.id);
        const mesh = this.models.mesh(model);
        const orb = snap.item.id === XP_ORB;
        mesh.scale.setScalar(orb ? 0.16 + Math.min(0.2, snap.item.count * 0.006) : model.flat ? 0.42 : 0.27);
        this.group.add(mesh);
        v = { mesh, itemId: snap.item.id, snap, x: snap.x, y: snap.y, z: snap.z };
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

  private remove(id: number): void {
    const v = this.views.get(id);
    if (!v) return;
    this.group.remove(v.mesh);
    this.views.delete(id);
  }

  update(dt: number, seconds: number, world: World, env: LightEnv, camera: THREE.Camera, target: THREE.Vector3): void {
    const k = Math.min(1, dt * 14);
    for (const v of this.views.values()) {
      const { snap, mesh } = v;
      v.x += (snap.x - v.x) * k;
      v.y += (snap.y - v.y) * k;
      v.z += (snap.z - v.z) * k;
      const orb = v.itemId === XP_ORB;
      mesh.position.set(v.x, v.y + 0.24 + Math.sin(seconds * 2.4 + snap.id) * 0.05, v.z);
      if (orb) mesh.quaternion.copy(camera.quaternion);
      else mesh.rotation.set(0, seconds * 1.4 + snap.id, 0);
      if (orb) {
        const p = 0.85 + Math.sin(seconds * 8 + snap.id) * 0.15;
        mesh.light = [p, 1, p * 0.8];
      } else entityLight(world, snap.x, snap.y + 0.25, snap.z, env, mesh.light);
    }
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const f = this.flying[i];
      f.t += dt / 0.16;
      if (f.t >= 1) {
        this.group.remove(f.mesh);
        this.flying.splice(i, 1);
        continue;
      }
      f.mesh.position.lerpVectors(f.from, target, f.t);
      f.mesh.scale.multiplyScalar(1 - dt * 2);
    }
  }

  get count(): number {
    return this.views.size;
  }

  clearTextures(): void {
    for (const v of this.views.values()) v.mesh.geometry = this.models.get(v.itemId).geometry;
  }

  dispose(): void {
    for (const id of [...this.views.keys()]) this.remove(id);
    for (const f of this.flying) this.group.remove(f.mesh);
  }
}
