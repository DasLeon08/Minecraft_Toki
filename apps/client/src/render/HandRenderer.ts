import * as THREE from 'three';
import { getItem, mobSkin } from '@blockcraft/shared';
import { BoxBatch } from './BoxBatch';
import type { ChunkUniforms } from './ChunkMeshStore';
import type { ItemMesh, ItemModels } from './itemModels';
import { approach, armSwing, chew, itemSwing, SWING_SECONDS, type Bob, type Swing } from './motion';

export interface HandState {
  itemId: number;
  /** Gewebtes Muster in Haupt- und Nebenhand. */
  design?: string;
  offDesign?: string;
  /** Item in der Nebenhand (0 = leer) und ob der Schild oben ist. */
  offId: number;
  guard: boolean;
  /** Wippen der Kamera (die Hand wippt mit). */
  bob: Bob;
  /** 0–1: Wie weit ist der nächste Schlag bereit? Davor hängt der Gegenstand tiefer. */
  charge: number;
  /** 0–1: Essen (samt Dauer in Sekunden) bzw. Bogen spannen. */
  eating: number;
  eatSeconds: number;
  eatingOff: boolean;
  drawing: number;
  light: readonly [number, number, number];
  color: number;
  visible: boolean;
}

/** Vor dem Mund bzw. im Anschlag (Bogen). */
const MOUTH = new THREE.Vector3(0.1, -0.34, -0.62);
const AIM = new THREE.Vector3(0.36, -0.2, -0.8);

/** Bild des Bogens je nach Spannung (0–1). */
export const bowIcon = (pull: number) => (pull >= 0.9 ? 'bogen_zug3' : pull >= 0.65 ? 'bogen_zug2' : 'bogen_zug1');

/** Arm bzw. gehaltenes Item in der Ich-Ansicht (eigene Szene über der Welt). */
export class HandRenderer {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(60, 1, 0.01, 10);
  private readonly arm: BoxBatch;
  private mesh: ItemMesh | null = null;
  private meshId = -1;
  private meshDesign = '';
  private offMark = '';
  private flat = false;
  private off: ItemMesh | null = null;
  private offId = -1;
  private offFlat = false;
  private guardT = 0;
  /** Alles, was man in den Händen hält; wippt und dreht als Ganzes. */
  private readonly rig = new THREE.Group();
  private swingT = 1;
  /** 0 = Hand unten (Wechsel), 1 = oben. */
  private raise = 0;
  /** So weit ist die Hand hinter der Kameradrehung zurück (Radiant). */
  private lagYaw = 0;
  private lagPitch = 0;
  private drawSince = 0;
  private readonly m = new THREE.Matrix4();
  private readonly t = new THREE.Matrix4();
  private readonly e = new THREE.Euler();
  private readonly pos = new THREE.Vector3();
  private readonly t2 = new THREE.Vector3();

  constructor(
    private readonly models: ItemModels,
    uniforms: ChunkUniforms,
  ) {
    this.arm = new BoxBatch({ ...uniforms, uFogNear: { value: 100 }, uFogFar: { value: 200 } });
    this.rig.add(this.arm.mesh);
    this.scene.add(this.rig);
  }

  /** Schlagbewegung starten; beim Abbauen setzt der nächste Schlag schon ab der Hälfte an. */
  swing(): void {
    if (this.swingT >= 0.5) this.swingT = 0;
  }

  /** Nach dem Setzen eines Blocks taucht die Hand kurz ab. */
  dip(): void {
    this.raise = 0;
  }

  /** Kameradrehung: die Hand kommt träge nach. */
  look(dYaw: number, dPitch: number): void {
    this.lagYaw = Math.max(-1.6, Math.min(1.6, this.lagYaw + dYaw));
    this.lagPitch = Math.max(-1.2, Math.min(1.2, this.lagPitch + dPitch));
  }

  /** `this.m` = Lage, verschoben um den Schlag und gedreht um den Griff. */
  private compose(pos: THREE.Vector3, sw: Swing, around: number, still: THREE.Euler): void {
    this.m.makeTranslation(pos.x + sw.x, pos.y + sw.y, pos.z + sw.z);
    this.m.multiply(this.t.makeRotationY(around + sw.yaw)).multiply(this.t.makeRotationZ(sw.roll)).multiply(this.t.makeRotationX(sw.pitch)).multiply(this.t.makeRotationY(-around));
    this.m.multiply(this.t.makeRotationFromEuler(still));
  }

  update(dt: number, s: HandState): void {
    this.swingT = Math.min(1, this.swingT + dt / SWING_SECONDS);
    const back = 1 - approach(0.5, dt);
    this.lagYaw *= back;
    this.lagPitch *= back;
    // Beim Wechsel senkt sich die Hand, tauscht das Item und kommt wieder hoch
    if (s.itemId !== this.meshId || (s.design ?? '') !== this.meshDesign) {
      this.raise -= dt * 8;
      if (this.raise <= 0 || this.meshId < 0) {
        this.raise = 0;
        if (this.mesh) this.rig.remove(this.mesh);
        this.mesh = null;
        this.meshId = s.itemId;
        this.meshDesign = s.design ?? '';
        if (s.itemId > 0 && getItem(s.itemId)) {
          const model = this.models.of(s.itemId, s.design);
          this.flat = model.flat;
          this.mesh = this.models.mesh(model);
          this.mesh.matrixAutoUpdate = false;
          this.rig.add(this.mesh);
        }
      }
    } else {
      // Nach einem Schlag hängt die Waffe tief und hebt sich, während der nächste bereit wird
      // (erst nach dem ersten Drittel, damit man den Schlag selbst noch sieht)
      const goal = this.swingT < 0.35 ? this.raise : s.charge ** 3;
      const step = dt * 8;
      this.raise += Math.max(-step, Math.min(step, goal - this.raise));
    }
    this.rig.position.set(s.bob.x, s.bob.y, 0);
    this.rig.rotation.set(s.bob.pitch - this.lagPitch * 0.1, -this.lagYaw * 0.1, s.bob.roll);

    const low = (1 - this.raise) * 0.62;
    const L = s.light;
    this.guardT += ((s.guard ? 1 : 0) - this.guardT) * Math.min(1, dt * 14);
    this.updateOff(s);
    this.arm.begin();
    if (this.mesh) {
      // Werkzeuge schräg nach vorn geneigt, übriges flaches kleiner und tiefer
      const def = getItem(s.itemId);
      const tool = this.flat && def?.kind === 'tool';
      const pos = this.pos;
      if (tool) pos.set(0.72, -0.27, -0.95);
      else if (this.flat) pos.set(0.64, -0.36, -0.95);
      else pos.set(0.62, -0.5, -0.95);
      if (tool) this.e.set(0, -1.05, 0.5);
      else if (this.flat) this.e.set(0, -1.05, 0.28);
      else this.e.set(0.1, 0.72, 0);
      let scale = tool ? 0.5 : this.flat ? 0.38 : 0.35;
      if (def?.key === 'bc:fackel') scale *= 1.15;
      this.drawSince = s.drawing > 0 ? this.drawSince + dt : 0;
      if (def?.bow) this.mesh.geometry = (s.drawing > 0 ? this.models.icon(bowIcon(s.drawing)) : this.models.get(s.itemId)).geometry;
      if (s.eating > 0 && !s.eatingOff) {
        // Zum Mund führen, dann im Viertakt kauen
        const { near, nod } = chew(s.eating, s.eatSeconds);
        pos.lerp(MOUTH, near);
        this.e.x += 0.17 * near;
        this.e.y += 0.95 * near;
        this.e.z += 0.52 * near;
        pos.y += nod - low;
        this.m.makeRotationFromEuler(this.e).setPosition(pos);
      } else if (s.drawing > 0) {
        // Sehne spannen: Bogen kommt heran, voll gespannt zittert er
        const k = s.drawing;
        pos.lerp(AIM, Math.min(1, k * 2.5));
        this.e.set(0.05, -0.75, 0.55);
        if (k > 0.1) pos.y += Math.sin((this.drawSince * 20 - 0.1) * 1.3) * (k - 0.1) * 0.0045;
        pos.z += k * 0.05;
        this.m.makeRotationFromEuler(this.e).setPosition(pos);
      } else {
        pos.y -= low;
        if (def?.shield) scale = this.shieldPose(pos, 1);
        this.compose(pos, itemSwing(this.swingT), Math.PI / 4, this.e);
      }
      this.m.multiply(this.t.makeScale(scale, scale, scale));
      this.mesh.matrix.copy(this.m);
      this.mesh.light = [L[0], L[1], L[2]];
    } else {
      // Blosser Arm mit Ärmel
      this.pos.set(0.66, -0.62 - low, -0.72);
      this.compose(this.pos, armSwing(this.swingT), 0, this.e.set(-1.05, 0.42, 0.1));
      // Der Zeichenstapel kennt die Gruppe nicht: ihre Lage hier einrechnen
      this.rig.updateMatrix();
      this.m.premultiply(this.rig.matrix);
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
  private updateOff(s: HandState): void {
    if (s.offId !== this.offId || (s.offDesign ?? '') !== this.offMark) {
      this.offId = s.offId;
      this.offMark = s.offDesign ?? '';
      if (this.off) this.rig.remove(this.off);
      this.off = null;
      if (s.offId > 0 && getItem(s.offId)) {
        const model = this.models.of(s.offId, s.offDesign);
        this.offFlat = model.flat;
        this.off = this.models.mesh(model);
        this.off.matrixAutoUpdate = false;
        this.rig.add(this.off);
      }
    }
    if (!this.off) return;
    const pos = this.offFlat ? new THREE.Vector3(-0.66, -0.4, -0.98) : new THREE.Vector3(-0.64, -0.52, -0.98);
    let scale = this.offFlat ? 0.38 : 0.33;
    if (getItem(s.offId)?.shield) scale = this.shieldPose(pos, -1);
    else if (s.eating > 0 && s.eatingOff) {
      const { near, nod } = chew(s.eating, s.eatSeconds);
      pos.lerp(this.t2.set(-MOUTH.x, MOUTH.y, MOUTH.z), near);
      pos.y += nod;
      this.e.set(0.17 * near, 1.05 - 0.95 * near, -0.28 - 0.24 * near);
    } else this.e.set(this.offFlat ? 0 : 0.1, this.offFlat ? 1.05 : -0.72, this.offFlat ? -0.28 : 0);
    this.m.makeRotationFromEuler(this.e).scale(new THREE.Vector3(scale, scale, scale)).setPosition(pos);
    this.off.matrix.copy(this.m);
    this.off.light = [s.light[0], s.light[1], s.light[2]];
  }

  render(renderer: THREE.WebGLRenderer, aspect: number): void {
    this.camera.aspect = aspect;
    // Hochformat (Handy): weiter aufziehen, sonst läge die Hand ausserhalb des Bilds
    this.camera.fov = aspect < 1.25 ? (2 * Math.atan((Math.tan(Math.PI / 6) * 1.25) / aspect) * 180) / Math.PI : 60;
    this.camera.updateProjectionMatrix();
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
    renderer.autoClear = true;
  }

  clearTextures(): void {
    this.meshId = -1;
    this.offId = -1;
    if (this.off) this.rig.remove(this.off);
    this.off = null;
    if (this.mesh) this.rig.remove(this.mesh);
    this.mesh = null;
  }

  dispose(): void {
    this.arm.dispose();
  }
}
