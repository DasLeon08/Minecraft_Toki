import * as THREE from 'three';
import { getItem, mobSkin } from '@blockcraft/shared';
import { BoxBatch } from './BoxBatch';
import type { ChunkUniforms } from './ChunkMeshStore';
import type { ItemMesh, ItemModels } from './itemModels';

export interface HandState {
  itemId: number;
  /** Item in der Nebenhand (0 = leer) und ob der Schild oben ist. */
  offId: number;
  guard: boolean;
  /** Lauf-Phase für das Wippen und dessen Stärke. */
  bob: number;
  moving: number;
  /** 0–1: Essen bzw. Bogen spannen. */
  eating: number;
  drawing: number;
  light: readonly [number, number, number];
  color: number;
  visible: boolean;
}

/** Arm bzw. gehaltenes Item in der Ich-Ansicht (eigene Szene über der Welt). */
export class HandRenderer {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(60, 1, 0.01, 10);
  private readonly arm: BoxBatch;
  private mesh: ItemMesh | null = null;
  private meshId = -1;
  private flat = false;
  private off: ItemMesh | null = null;
  private offId = -1;
  private offFlat = false;
  private guardT = 0;
  private swingT = 1;
  private raise = 0;
  private lagX = 0;
  private lagY = 0;
  private readonly m = new THREE.Matrix4();
  private readonly e = new THREE.Euler();

  constructor(
    private readonly models: ItemModels,
    uniforms: ChunkUniforms,
  ) {
    this.arm = new BoxBatch({ ...uniforms, uFogNear: { value: 100 }, uFogFar: { value: 200 } });
    this.scene.add(this.arm.mesh);
  }

  /** Schlagbewegung starten (nicht neu ansetzen, solange der Schlag noch ausholt). */
  swing(): void {
    if (this.swingT > 0.45) this.swingT = 0;
  }

  /** Kameradrehung: das Item zieht leicht nach. */
  look(dYaw: number, dPitch: number): void {
    this.lagX = Math.max(-0.12, Math.min(0.12, this.lagX + dYaw * 0.12));
    this.lagY = Math.max(-0.1, Math.min(0.1, this.lagY + dPitch * 0.12));
  }

  update(dt: number, s: HandState): void {
    this.swingT = Math.min(1, this.swingT + dt / 0.28);
    this.lagX *= Math.max(0, 1 - dt * 9);
    this.lagY *= Math.max(0, 1 - dt * 9);
    // Beim Wechsel senkt sich die Hand, tauscht das Item und kommt wieder hoch
    if (s.itemId !== this.meshId) {
      this.raise -= dt * 9;
      if (this.raise <= 0 || this.meshId < 0) {
        this.raise = 0;
        if (this.mesh) this.scene.remove(this.mesh);
        this.mesh = null;
        this.meshId = s.itemId;
        if (s.itemId > 0 && getItem(s.itemId)) {
          const model = this.models.get(s.itemId);
          this.flat = model.flat;
          this.mesh = this.models.mesh(model);
          this.mesh.matrixAutoUpdate = false;
          this.scene.add(this.mesh);
        }
      }
    } else this.raise = Math.min(1, this.raise + dt * 7);

    const sw = Math.sin(this.swingT * Math.PI);
    const swRoot = Math.sin(Math.sqrt(this.swingT) * Math.PI);
    const bx = Math.sin(s.bob) * 0.028 * s.moving;
    const by = -Math.abs(Math.cos(s.bob)) * 0.03 * s.moving - (1 - this.raise) * 0.7;
    const L = s.light;
    this.guardT += ((s.guard ? 1 : 0) - this.guardT) * Math.min(1, dt * 14);
    this.updateOff(s, bx, by);
    this.arm.begin();
    if (this.mesh) {
      // Werkzeuge schräg nach vorn geneigt, übriges flaches kleiner und tiefer
      const tool = this.flat && getItem(s.itemId)?.kind === 'tool';
      const pos = tool ? new THREE.Vector3(0.72, -0.27, -0.95) : this.flat ? new THREE.Vector3(0.64, -0.36, -0.95) : new THREE.Vector3(0.62, -0.5, -0.95);
      pos.x += bx - this.lagX;
      pos.y += by + this.lagY;
      if (tool) this.e.set(0, -1.05, 0.5);
      else if (this.flat) this.e.set(0, -1.05, 0.28);
      else this.e.set(0.1, 0.72, 0);
      let scale = tool ? 0.5 : this.flat ? 0.38 : 0.35;
      if (s.eating > 0) {
        // Zum Mund führen und kauen
        const k = Math.min(1, s.eating * 5);
        pos.lerp(new THREE.Vector3(0.12, -0.3 + Math.abs(Math.sin(s.eating * 34)) * 0.045, -0.62), k);
        this.e.y += 0.9 * k;
        this.e.x += 0.4 * k;
      } else if (s.drawing > 0) {
        const k = s.drawing;
        pos.lerp(new THREE.Vector3(0.36, -0.2, -0.8 + k * 0.08), Math.min(1, k * 2.5));
        this.e.set(0.05, -0.75, 0.55);
        if (k >= 1) pos.x += Math.sin(performance.now() / 28) * 0.004;
      } else {
        pos.x -= swRoot * 0.34;
        pos.y += Math.sin(Math.sqrt(this.swingT) * Math.PI * 2) * 0.17;
        pos.z -= sw * 0.22;
        this.e.x -= swRoot * 1.05;
        this.e.y += sw * 0.35;
        this.e.z += swRoot * 0.3;
      }
      if (getItem(s.itemId)?.key === 'bc:fackel') scale *= 1.15;
      if (getItem(s.itemId)?.shield) scale = this.shieldPose(pos, 1);
      this.m.makeRotationFromEuler(this.e).scale(new THREE.Vector3(scale, scale, scale)).setPosition(pos);
      this.mesh.matrix.copy(this.m);
      this.mesh.light = [L[0], L[1], L[2]];
    } else {
      // Blosser Arm mit Ärmel
      this.e.set(-1.05 - swRoot * 0.7 + sw * 0.25, 0.42 + swRoot * 0.75, 0.1);
      this.m.makeRotationFromEuler(this.e).setPosition(0.66 + bx - this.lagX - swRoot * 0.3, -0.62 + by + this.lagY + sw * 0.16, -0.72 - sw * 0.16);
      const c = s.color;
      this.arm.add(this.m, { size: [4, 7, 4], pivot: [0, 0, 0], at: [0, -3, 0], side: mobSkin('stoff') }, (L[0] * ((c >> 16) & 255)) / 255, (L[1] * ((c >> 8) & 255)) / 255, (L[2] * (c & 255)) / 255, 0);
      this.arm.add(this.m, { size: [3.6, 6, 3.6], pivot: [0, 0, 0], at: [0, 3, 0], side: mobSkin('haut') }, L[0], L[1], L[2], 0);
    }
    this.arm.end();
  }

  /** Schild: seitlich getragen, beim Blocken vor den Körper gehoben. Gibt die Grösse zurück. */
  private shieldPose(pos: THREE.Vector3, side: 1 | -1): number {
    const k = this.guardT;
    pos.lerp(new THREE.Vector3(0.36 * side, -0.27, -0.86), k);
    this.e.set(0.05, side * (-0.9 + k * 0.72), side * (0.12 - k * 0.12));
    return 0.5;
  }

  /** Item in der Nebenhand (links). */
  private updateOff(s: HandState, bx: number, by: number): void {
    if (s.offId !== this.offId) {
      this.offId = s.offId;
      if (this.off) this.scene.remove(this.off);
      this.off = null;
      if (s.offId > 0 && getItem(s.offId)) {
        const model = this.models.get(s.offId);
        this.offFlat = model.flat;
        this.off = this.models.mesh(model);
        this.off.matrixAutoUpdate = false;
        this.scene.add(this.off);
      }
    }
    if (!this.off) return;
    const pos = this.offFlat ? new THREE.Vector3(-0.66, -0.4, -0.98) : new THREE.Vector3(-0.64, -0.52, -0.98);
    pos.x += bx + this.lagX * -1;
    pos.y += by * 0.8 + this.lagY;
    let scale = this.offFlat ? 0.38 : 0.33;
    if (getItem(s.offId)?.shield) scale = this.shieldPose(pos, -1);
    else this.e.set(this.offFlat ? 0 : 0.1, this.offFlat ? 1.05 : -0.72, this.offFlat ? -0.28 : 0);
    this.m.makeRotationFromEuler(this.e).scale(new THREE.Vector3(scale, scale, scale)).setPosition(pos);
    this.off.matrix.copy(this.m);
    this.off.light = [s.light[0], s.light[1], s.light[2]];
  }

  render(renderer: THREE.WebGLRenderer, aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
    renderer.autoClear = true;
  }

  clearTextures(): void {
    this.meshId = -1;
    this.offId = -1;
    if (this.off) this.scene.remove(this.off);
    this.off = null;
    if (this.mesh) this.scene.remove(this.mesh);
    this.mesh = null;
  }

  dispose(): void {
    this.arm.dispose();
  }
}
