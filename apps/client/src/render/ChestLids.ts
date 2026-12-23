import * as THREE from 'three';
import { CHESTS, getBlock, type World } from '@blockcraft/shared';
import { entityLight, type LightEnv } from './entityLight';
import type { ItemMesh, ItemModel, ItemModels } from './itemModels';

/** Höhe der Fuge zwischen Kasten und Deckel (Pixel, vom Boden des Blocks). */
const SEAM = 10;
/** So lange braucht der Deckel für eine ganze Bewegung. */
const LID_SECONDS = 0.5;
/** Nach dem Schliessen bleibt das Modell stehen, bis das Gelände die Truhe wieder selbst zeichnet. */
const LINGER = 0.4;
/** Richtung der Vorderseite je Ausrichtung (N, O, S, W). */
const FRONT = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;

interface Parts {
  body: ItemModel;
  lid: ItemModel;
  inside: ItemModel;
}

interface Lid {
  x: number;
  y: number;
  z: number;
  id: number;
  open: boolean;
  /** 0 = zu, 1 = offen; `rest` läuft nach dem Schliessen ab. */
  t: number;
  rest: number;
  body: ItemMesh;
  lid: ItemMesh;
  inside: ItemMesh;
}

const cellKey = (x: number, y: number, z: number): string => `${x},${y},${z}`;

/** Truhendeckel: Während eine Truhe offen steht, zeichnet dieses Modell sie statt des Geländes. */
export class ChestLids {
  readonly group = new THREE.Group();
  private readonly list = new Map<string, Lid>();
  private readonly parts = new Map<number, Parts>();
  /** Block im Gelände aus- bzw. wieder einblenden. */
  onHide: ((x: number, y: number, z: number, hidden: boolean) => void) | null = null;

  constructor(private readonly models: ItemModels) {}

  set(x: number, y: number, z: number, open: boolean, world: World): void {
    const key = cellKey(x, y, z);
    let l = this.list.get(key);
    if (!l) {
      const id = world.getBlock(x, y, z);
      if (!open || !isChest(id)) return;
      const p = this.partsOf(id);
      l = { x, y, z, id, open, t: 0, rest: LINGER, body: this.models.mesh(p.body), lid: this.models.mesh(p.lid), inside: this.models.mesh(p.inside) };
      l.body.position.set(x + 0.5, y + 0.5, z + 0.5);
      l.inside.position.copy(l.body.position);
      l.lid.matrixAutoUpdate = false;
      this.group.add(l.body, l.lid, l.inside);
      this.list.set(key, l);
      this.onHide?.(x, y, z, true);
    }
    l.open = open;
  }

  /** Teilt die Form des Blocks an der Fuge in Kasten und Deckel. */
  private partsOf(id: number): Parts {
    let p = this.parts.get(id);
    if (!p) {
      const whole = this.models.block(id).geometry;
      const cut = SEAM - 8;
      p = { body: { geometry: slice(whole, -8, cut), flat: false }, lid: { geometry: slice(whole, cut - 0.5, 8), flat: false }, inside: { geometry: slice(whole, -8, cut + 0.05, true), flat: false } };
      this.parts.set(id, p);
    }
    return p;
  }

  update(dt: number, world: World, env: LightEnv): void {
    for (const [key, l] of this.list) {
      const gone = world.getBlock(l.x, l.y, l.z) !== l.id;
      if (l.open && !gone) l.t = Math.min(1, l.t + dt / LID_SECONDS);
      else if (l.t > 0 && !gone) l.t = Math.max(0, l.t - dt / LID_SECONDS);
      else {
        if (l.rest === LINGER) this.onHide?.(l.x, l.y, l.z, false);
        l.rest -= dt;
        if (gone || l.rest <= 0) {
          this.group.remove(l.body, l.lid, l.inside);
          this.list.delete(key);
          continue;
        }
      }
      if (l.t > 0 && l.rest < LINGER) {
        // Wieder geöffnet, bevor das Modell verschwand
        l.rest = LINGER;
        this.onHide?.(l.x, l.y, l.z, true);
      }
      const angle = (1 - (1 - l.t) ** 3) * (Math.PI / 2);
      const [fx, fz] = FRONT[Math.max(0, CHESTS.indexOf(l.id))];
      hinge.set(l.x + 0.5 - (fx * 7) / 16, l.y + SEAM / 16, l.z + 0.5 - (fz * 7) / 16);
      l.lid.matrix.makeRotationAxis(axis.set(-fz, 0, fx), angle).setPosition(hinge);
      l.lid.matrix.multiply(back.makeTranslation((fx * 7) / 16, -(SEAM - 8) / 16, (fz * 7) / 16));
      entityLight(world, l.x + 0.5, l.y + 1.1, l.z + 0.5, env, l.body.light);
      for (let i = 0; i < 3; i++) {
        l.lid.light[i] = l.body.light[i];
        l.inside.light[i] = l.body.light[i] * 0.22;
      }
      l.inside.visible = l.t > 0;
    }
  }

  get count(): number {
    return this.list.size;
  }

  /** Winkel des Deckels 0–1 (Tests). */
  amount(x: number, y: number, z: number): number {
    return this.list.get(cellKey(x, y, z))?.t ?? 0;
  }

  clearTextures(): void {
    for (const p of this.parts.values()) for (const m of [p.body, p.lid, p.inside]) m.geometry.dispose();
    this.parts.clear();
    for (const l of this.list.values()) this.group.remove(l.body, l.lid, l.inside);
    for (const l of this.list.values()) this.onHide?.(l.x, l.y, l.z, false);
    this.list.clear();
  }

  dispose(): void {
    this.onHide = null;
    this.clearTextures();
  }
}

const hinge = new THREE.Vector3();
const axis = new THREE.Vector3();
const back = new THREE.Matrix4();
const isChest = (id: number): boolean => getBlock(id).kind === 'chest' || getBlock(id).key === 'schatztruhe';

/** Schneidet eine Quaderform auf den Höhenbereich zu (Pixel um die Mitte); `topOnly` behält nur die Oberseite. */
function slice(src: THREE.BufferGeometry, lo: number, hi: number, topOnly = false): THREE.BufferGeometry {
  const g = src.clone();
  const pos = g.getAttribute('aPos') as THREE.BufferAttribute;
  const uvl = g.getAttribute('aUvl') as THREE.BufferAttribute;
  const keep: number[] = [];
  const index = src.getIndex()!;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const to = Math.max(lo, Math.min(hi, y));
    if (to === y) continue;
    const n = pos.getW(i);
    // Seitenflächen behalten den Massstab ihrer Textur, Ober- und Unterseite rücken nur
    if (n !== 2 && n !== 3) uvl.setY(i, uvl.getY(i) + (y - to));
    pos.setY(i, to);
  }
  for (let i = 0; i < index.count; i += 3) if (!topOnly || pos.getW(index.getX(i)) === 2) keep.push(index.getX(i), index.getX(i + 1), index.getX(i + 2));
  g.setIndex(keep);
  return g;
}
