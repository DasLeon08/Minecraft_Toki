import * as THREE from 'three';
import { BLAST_BARREL, objectItem, ObjKind, type ObjectSnapshot, type World } from '@blockcraft/shared';
import { entityLight, type LightEnv } from './entityLight';
import type { ItemMesh, ItemModels } from './itemModels';

interface View {
  mesh: ItemMesh | null;
  snap: ObjectSnapshot;
  pos: THREE.Vector3;
  at: number;
}

const UP = new THREE.Vector3(0, 1, 0);

/** Pfeile, Dornen, Eier, fallende Blöcke und gezündete Fässer. */
export class ObjectRenderer {
  readonly group = new THREE.Group();
  private readonly views = new Map<number, View>();
  private readonly dir = new THREE.Vector3();
  private readonly roll = new THREE.Quaternion();

  constructor(private readonly models: ItemModels) {}

  sync(list: ObjectSnapshot[]): void {
    const seen = new Set<number>();
    const now = performance.now();
    for (const s of list) {
      seen.add(s[0]);
      let v = this.views.get(s[0]);
      if (!v) {
        const kind = s[1] as ObjKind;
        const model = kind === ObjKind.Falling ? this.models.block(s[8]) : kind === ObjKind.Barrel ? this.models.block(BLAST_BARREL) : kind === ObjKind.Cloud ? null : this.models.get(objectItem(kind));
        const mesh = model ? this.models.mesh(model) : null;
        if (mesh) {
          mesh.scale.setScalar(kind === ObjKind.Falling || kind === ObjKind.Barrel ? 0.98 : kind === ObjKind.Egg ? 0.35 : 0.62);
          this.group.add(mesh);
        }
        v = { mesh, snap: s, pos: new THREE.Vector3(s[2], s[3], s[4]), at: now };
        this.views.set(s[0], v);
      }
      v.snap = s;
      v.at = now;
    }
    for (const [id, v] of [...this.views])
      if (!seen.has(id)) {
        if (v.mesh) this.group.remove(v.mesh);
        this.views.delete(id);
      }
  }

  update(dt: number, seconds: number, world: World, env: LightEnv): void {
    const now = performance.now();
    for (const { mesh, snap, pos, at } of this.views.values()) {
      if (!mesh) continue;
      const [, kind, x, y, z, vx, vy, vz, data] = snap;
      // Zwischen zwei Ständen mit der bekannten Geschwindigkeit weiterrechnen
      const ahead = Math.min(3, (now - at) / 50);
      const speed = Math.hypot(vx, vy, vz);
      this.dir.set(x + vx * ahead, y + vy * ahead, z + vz * ahead);
      pos.lerp(this.dir, Math.min(1, dt * (speed > 0.4 ? 30 : 16)));
      if (kind === ObjKind.Falling || kind === ObjKind.Barrel) {
        mesh.position.set(pos.x, pos.y + 0.5, pos.z);
        if (kind === ObjKind.Barrel) {
          const urgent = data < 20 ? 1 + (20 - data) * 0.012 : 1;
          mesh.scale.setScalar(0.98 * urgent);
          mesh.flash = Math.floor(data / 5) % 2 === 0 ? 0.55 : 0;
        }
      } else if (kind === ObjKind.Egg) {
        mesh.position.copy(pos);
        mesh.rotation.set(seconds * 9, seconds * 7, 0);
      } else if (speed > 0.01) {
        // Sprites zeigen schräg nach oben rechts → Spitze in Flugrichtung drehen
        this.dir.set(vx, vy, vz).normalize();
        mesh.quaternion.setFromUnitVectors(UP, this.dir).multiply(this.roll.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 4));
        mesh.position.copy(pos).addScaledVector(this.dir, -0.2);
      }
      entityLight(world, pos.x, pos.y + 0.4, pos.z, env, mesh.light);
    }
  }

  get count(): number {
    return this.views.size;
  }

  dispose(): void {
    for (const v of this.views.values()) if (v.mesh) this.group.remove(v.mesh);
    this.views.clear();
  }
}
