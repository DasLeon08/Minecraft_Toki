import * as THREE from 'three';
import { BLAST_BARREL, mobSkin, objectItem, ObjKind, type ObjectSnapshot, type World } from '@blockcraft/shared';
import type { BoxBatch } from './BoxBatch';
import { entityLight, type LightEnv } from './entityLight';
import type { ItemMesh, ItemModels } from './itemModels';

interface View {
  mesh: ItemMesh | null;
  snap: ObjectSnapshot;
  pos: THREE.Vector3;
  at: number;
}

const UP = new THREE.Vector3(0, 1, 0);
/** Angelschnüre: höchstens so viele gleichzeitig, jede aus so vielen Stücken. */
const MAX_LINES = 16;
const SEGMENTS = 12;

/** Pfeile, Dornen, Eier, fallende Blöcke und gezündete Fässer. */
export class ObjectRenderer {
  readonly group = new THREE.Group();
  private readonly views = new Map<number, View>();
  private readonly dir = new THREE.Vector3();
  private readonly roll = new THREE.Quaternion();

  /** Spitze der Angel eines Spielers (für die Schnur). */
  rodTip: ((playerId: number) => THREE.Vector3 | null) | null = null;
  private readonly line: THREE.LineSegments;
  private readonly linePos = new Float32Array(MAX_LINES * SEGMENTS * 2 * 3);
  private readonly m = new THREE.Matrix4();
  private readonly light: [number, number, number] = [1, 1, 1];

  constructor(private readonly models: ItemModels) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.linePos, 3).setUsage(THREE.DynamicDrawUsage));
    this.line = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x23262e }));
    this.line.frustumCulled = false;
    this.line.visible = false;
    this.group.add(this.line);
  }

  /** Schwimmer und Angelschnüre (Quader kommen in den Stapel der Figuren). */
  drawBobbers(batch: BoxBatch, dt: number, seconds: number, world: World, env: LightEnv): void {
    const now = performance.now();
    let n = 0;
    const put = (v: THREE.Vector3): void => {
      this.linePos[n++] = v.x;
      this.linePos[n++] = v.y;
      this.linePos[n++] = v.z;
    };
    for (const v of this.views.values()) {
      const [, kind, x, y, z, vx, vy, vz, owner] = v.snap;
      if (kind !== ObjKind.Bobber && kind !== ObjKind.Hook) continue;
      const ahead = Math.min(3, (now - v.at) / 50);
      this.dir.set(x + vx * ahead, y + vy * ahead, z + vz * ahead);
      v.pos.lerp(this.dir, Math.min(1, dt * 18));
      entityLight(world, v.pos.x, v.pos.y + 0.3, v.pos.z, env, this.light);
      const [r, g, b] = this.light;
      if (kind === ObjKind.Hook) {
        // Dreiarmiger Haken, der sich im Flug überschlägt
        for (let i = 0; i < 3; i++) {
          this.m.makeRotationFromEuler(new THREE.Euler(seconds * 9, (i * Math.PI * 2) / 3, 0, 'YXZ')).setPosition(v.pos);
          batch.add(this.m, { size: [1.2, 1.2, 4], pivot: [0, 0, 0], at: [0, 0, 1.6], side: mobSkin('metall') }, r, g, b, 0);
          batch.add(this.m, { size: [1.2, 2.6, 1.2], pivot: [0, 0, 0], at: [0, 1.4, 3.4], side: mobSkin('metall') }, r, g, b, 0);
        }
      } else {
      this.m.makeRotationFromEuler(new THREE.Euler(Math.sin(seconds * 2.3) * 0.12, 0, Math.cos(seconds * 1.9) * 0.12)).setPosition(v.pos);
      batch.add(this.m, { size: [3, 2, 3], pivot: [0, 0, 0], at: [0, 1, 0], side: mobSkin('schwimmer_weiss') }, r, g, b, 0);
      batch.add(this.m, { size: [3.2, 2, 3.2], pivot: [0, 0, 0], at: [0, 3, 0], side: mobSkin('schwimmer_rot') }, r, g, b, 0);
      batch.add(this.m, { size: [0.8, 2, 0.8], pivot: [0, 0, 0], at: [0, 5, 0], side: mobSkin('schwimmer_weiss') }, r, g, b, 0);
      }
      const tip = this.rodTip?.(owner);
      if (!tip || n >= this.linePos.length) continue;
      const end = v.pos.clone().add(new THREE.Vector3(0, 0.36, 0));
      const sag = Math.min(1.2, tip.distanceTo(end) * 0.09);
      const at = (t: number): THREE.Vector3 => tip.clone().lerp(end, t).add(new THREE.Vector3(0, -Math.sin(t * Math.PI) * sag, 0));
      for (let i = 0; i < SEGMENTS; i++) {
        put(at(i / SEGMENTS));
        put(at((i + 1) / SEGMENTS));
      }
    }
    this.line.visible = n > 0;
    if (!n) return;
    this.line.geometry.setDrawRange(0, n / 3);
    this.line.geometry.attributes.position.needsUpdate = true;
  }

  sync(list: ObjectSnapshot[]): void {
    const seen = new Set<number>();
    const now = performance.now();
    for (const s of list) {
      seen.add(s[0]);
      let v = this.views.get(s[0]);
      if (!v) {
        const kind = s[1] as ObjKind;
        const model = kind === ObjKind.Falling || kind === ObjKind.Ember ? this.models.block(s[8]) : kind === ObjKind.Barrel ? this.models.block(BLAST_BARREL) : kind === ObjKind.Cloud || kind === ObjKind.Bobber || kind === ObjKind.Hook ? null : this.models.get(objectItem(kind));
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
      } else if (kind === ObjKind.Egg || kind === ObjKind.Ember) {
        mesh.position.copy(pos);
        if (kind === ObjKind.Ember) mesh.position.y += 0.3;
        mesh.rotation.set(seconds * 9, seconds * 7, 0);
      } else if (speed > 0.01) {
        // Sprites zeigen schräg nach oben rechts → Spitze in Flugrichtung drehen
        this.dir.set(vx, vy, vz).normalize();
        mesh.quaternion.setFromUnitVectors(UP, this.dir).multiply(this.roll.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 4));
        mesh.position.copy(pos).addScaledVector(this.dir, -0.2);
      }
      entityLight(world, pos.x, pos.y + 0.4, pos.z, env, mesh.light);
      if (kind === ObjKind.Ember) mesh.light = [1.25, 1.05, 0.9];
    }
  }

  get count(): number {
    return this.views.size;
  }

  dispose(): void {
    for (const v of this.views.values()) if (v.mesh) this.group.remove(v.mesh);
    this.views.clear();
    this.line.geometry.dispose();
    (this.line.material as THREE.Material).dispose();
  }
}
