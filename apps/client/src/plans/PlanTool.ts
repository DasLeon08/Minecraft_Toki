/** Bauplan-Werkzeug in der Welt: Ecken markieren, Geisterbild zeigen, Plan einsetzen. */
import * as THREE from 'three';
import { captureBlueprint, defs, IS_OPAQUE, PLAN_MAX_SIDE, planIndex, rotateBlueprint, Shape, type Blueprint, type ClientMessage, type RayHit, type World } from '@blockcraft/shared';

interface Cell {
  x: number;
  y: number;
  z: number;
}

const FACES: [number, number, number][][] = [
  [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]],
  [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]],
  [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]],
  [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]],
  [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]],
  [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]],
];
const SHADE = [0.78, 0.78, 1, 0.55, 0.88, 0.88];
const STEP = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

/** Durchscheinender Körper aus den Kartenfarben der Blöcke. */
function ghost(b: Blueprint): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const at = (x: number, y: number, z: number): number => (x < 0 || y < 0 || z < 0 || x >= b.w || y >= b.h || z >= b.d ? 0 : b.cells[planIndex(b, x, y, z)]);
  for (let y = 0; y < b.h; y++)
    for (let z = 0; z < b.d; z++)
      for (let x = 0; x < b.w; x++) {
        const id = at(x, y, z);
        if (!id) continue;
        const d = defs[id];
        const boxes = d.shape === Shape.Box && d.boxes ? d.boxes : d.shape === Shape.Cube ? [[0, 0, 0, 16, 16, 16]] : [[5, 0, 5, 11, 10, 11]];
        const [r, g, bl] = [((d.mapColor >> 16) & 255) / 255, ((d.mapColor >> 8) & 255) / 255, (d.mapColor & 255) / 255];
        for (const q of boxes)
          for (let f = 0; f < 6; f++) {
            if (d.shape === Shape.Cube && (IS_OPAQUE[at(x + STEP[f][0], y + STEP[f][1], z + STEP[f][2])] || at(x + STEP[f][0], y + STEP[f][1], z + STEP[f][2]) === id)) continue;
            const v = FACES[f].map(([i, j, k]) => [x + (i ? q[3] : q[0]) / 16, y + (j ? q[4] : q[1]) / 16, z + (k ? q[5] : q[2]) / 16]);
            for (const i of [0, 1, 2, 0, 2, 3]) {
              pos.push(...v[i]);
              col.push(r * SHADE[f], g * SHADE[f], bl * SHADE[f]);
            }
          }
      }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return geo;
}

export interface PlanToolHost {
  world: World;
  send: (m: ClientMessage) => void;
  notice: (text: string) => void;
  /** Beide Ecken stehen: Bereich benennen und speichern. */
  onSelection: () => void;
}

export class PlanTool {
  readonly group = new THREE.Group();
  a: Cell | null = null;
  b: Cell | null = null;
  /** Plan zum Einsetzen (mit seinem Text für die Nachricht). */
  active: { name: string; text: string; plan: Blueprint } | null = null;
  rot = 0;
  private turned: Blueprint | null = null;
  private origin: Cell | null = null;
  private readonly frame: THREE.LineSegments<THREE.EdgesGeometry, THREE.LineBasicMaterial>;
  private readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;

  constructor(private readonly host: PlanToolHost) {
    this.frame = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: 0xffd35a, transparent: true, opacity: 0.95, depthTest: false }));
    this.frame.renderOrder = 6;
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false, fog: false }));
    this.mesh.renderOrder = 5;
    this.mesh.frustumCulled = false;
    this.group.add(this.mesh, this.frame);
    this.group.visible = false;
  }

  /** Aufnahme des markierten Bereichs (oder Begründung, warum es nicht geht). */
  capture(name: string): Blueprint | string {
    if (!this.a || !this.b) return 'Markiere zuerst zwei Ecken';
    return captureBlueprint((x, y, z) => this.host.world.getBlockOrUnloaded(x, y, z), this.a, this.b, name);
  }

  setActive(name: string, text: string, plan: Blueprint): void {
    this.active = { name, text, plan };
    this.a = this.b = null;
    this.rot = 0;
    this.rebuild();
  }

  rotate(): void {
    if (!this.active) return;
    this.rot = (this.rot + 1) & 3;
    this.rebuild();
  }

  private rebuild(): void {
    this.turned = this.active ? rotateBlueprint(this.active.plan, this.rot) : null;
    this.mesh.geometry.dispose();
    this.mesh.geometry = this.turned ? ghost(this.turned) : new THREE.BufferGeometry();
  }

  /** Linksklick: Plan weglegen bzw. Markierung löschen. */
  cancel(): void {
    if (this.active) {
      this.active = null;
      this.rebuild();
      this.host.notice('Bauplan weggelegt.');
    } else if (this.a) {
      this.a = this.b = null;
      this.host.notice('Markierung gelöscht.');
    }
  }

  /** Rechtsklick: Ecke setzen oder Plan bauen. */
  use(t: RayHit | null): void {
    if (this.active) {
      if (this.origin) this.host.send({ t: 'build', plan: this.active.text, ...this.origin, rot: this.rot });
      return;
    }
    if (!t) return;
    const c = { x: t.x, y: t.y, z: t.z };
    if (!this.a || this.b) {
      this.a = c;
      this.b = null;
      this.host.notice('Erste Ecke gesetzt. Klicke jetzt auf die gegenüberliegende Ecke.');
      return;
    }
    const side = Math.max(Math.abs(c.x - this.a.x), Math.abs(c.y - this.a.y), Math.abs(c.z - this.a.z)) + 1;
    if (side > PLAN_MAX_SIDE) {
      this.host.notice(`Zu gross: höchstens ${PLAN_MAX_SIDE} Blöcke je Seite.`);
      return;
    }
    this.b = c;
    this.host.onSelection();
  }

  /** Pro Bild; `held` = Werkzeug in der Hand, `t` = anvisierter Block. */
  update(held: boolean, t: RayHit | null): void {
    const plan = this.active ? this.turned : null;
    this.mesh.visible = !!plan;
    this.origin = null;
    if (!held || (!plan && !this.a && !t)) {
      this.group.visible = false;
      return;
    }
    if (plan) {
      if (!t) {
        this.group.visible = false;
        return;
      }
      // Mittig vor die anvisierte Fläche
      const free = defs[t.id].replaceable;
      const o = { x: t.x + (free ? 0 : t.nx) - (plan.w >> 1), y: t.y + (free ? 0 : t.ny), z: t.z + (free ? 0 : t.nz) - (plan.d >> 1) };
      if (!free && t.nx) o.x = t.nx > 0 ? t.x + 1 : t.x - plan.w;
      if (!free && t.nz) o.z = t.nz > 0 ? t.z + 1 : t.z - plan.d;
      if (!free && t.ny < 0) o.y = t.y - plan.h;
      this.origin = o;
      this.mesh.position.set(o.x, o.y, o.z);
      this.box(o, { x: o.x + plan.w - 1, y: o.y + plan.h - 1, z: o.z + plan.d - 1 });
      this.frame.material.color.set(0x7ce8ff);
    } else {
      const a = this.a ?? t!;
      this.box(a, this.b ?? (this.a ? (t ?? this.a) : t!));
      this.frame.material.color.set(this.b ? 0x7ce05a : 0xffd35a);
    }
    this.group.visible = true;
  }

  private box(a: Cell, b: Cell): void {
    const s = [Math.abs(a.x - b.x) + 1, Math.abs(a.y - b.y) + 1, Math.abs(a.z - b.z) + 1];
    this.frame.scale.set(s[0] + 0.02, s[1] + 0.02, s[2] + 0.02);
    this.frame.position.set(Math.min(a.x, b.x) + s[0] / 2, Math.min(a.y, b.y) + s[1] / 2, Math.min(a.z, b.z) + s[2] / 2);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.frame.geometry.dispose();
    this.frame.material.dispose();
  }
}
