/** Gespannte Seile zwischen Seilrollen, das angefangene Seil in der Hand und die Laufrollen der Fahrenden. */
import * as THREE from 'three';
import { defs, mobSkin, ropeEnd, ropePoint, ZIP_HANG, type Point, type World } from '@blockcraft/shared';
import type { BoxBatch } from './BoxBatch';
import { entityLight, type LightEnv } from './entityLight';

const RANGE = 6;
/** Länge eines Seilstücks in Blöcken. */
const PIECE = 1.6;

interface Piece {
  m: THREE.Matrix4;
  size: [number, number, number];
  x: number;
  y: number;
  z: number;
  light: [number, number, number];
}

const [dir, side, up, WORLD_UP] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(0, 1, 0)];

/** Quader entlang einer Strecke. */
function piece(a: readonly number[], b: readonly number[], thick: number): Piece {
  dir.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const l = dir.length() || 1e-3;
  dir.divideScalar(l);
  side.crossVectors(WORLD_UP, dir);
  if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
  side.normalize();
  up.crossVectors(dir, side);
  const [x, y, z] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  return { m: new THREE.Matrix4().makeBasis(side, up, dir).setPosition(x, y, z), size: [thick, thick, l * 16 + 0.4], x, y, z, light: [1, 1, 1] };
}

export class RopeRenderer {
  private links = new Map<string, Piece[]>();
  private timer = 0;
  private readonly light: [number, number, number] = [1, 1, 1];
  private readonly m = new THREE.Matrix4();

  /** `hand` = Ende des angefangenen Seils, das an der Rolle `from` hängt. */
  draw(batch: BoxBatch, dt: number, px: number, pz: number, world: World, env: LightEnv, from: Point | null, hand: THREE.Vector3 | null): void {
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = 0.4;
      this.collect(px, pz, world);
      for (const list of this.links.values()) for (const p of list) entityLight(world, p.x, p.y, p.z, env, p.light);
    }
    const skin = mobSkin('seil');
    const put = (p: Piece): void => batch.add(p.m, { size: p.size, pivot: [0, 0, 0], at: [0, 0, 0], side: skin }, p.light[0], p.light[1], p.light[2], 0);
    for (const list of this.links.values()) for (const p of list) put(p);
    if (!from || !hand) return;
    const id = world.getBlock(from[0], from[1], from[2]);
    if (defs[id]?.kind !== 'seilrolle') return;
    const a = ropeEnd(id, ...(from as [number, number, number]));
    const b: Point = [hand.x, hand.y, hand.z];
    entityLight(world, hand.x, hand.y, hand.z, env, this.light);
    const n = 12;
    for (let i = 0; i < n; i++) {
      const p = piece(ropePoint(a, b, i / n), ropePoint(a, b, (i + 1) / n), 1.3);
      p.light = this.light;
      put(p);
    }
  }

  /** Laufrolle und Griff über jemandem, der am Seil hängt (`y` = Füsse). */
  trolley(batch: BoxBatch, x: number, y: number, z: number, yaw: number, world: World, env: LightEnv): void {
    entityLight(world, x, y + 1.8, z, env, this.light);
    const [r, g, b] = this.light;
    this.m.makeRotationY(yaw).setPosition(x, y + ZIP_HANG, z);
    const metal = mobSkin('metall');
    batch.add(this.m, { size: [2, 3, 3], pivot: [0, 0, 0], at: [0, 0.4, 0], side: metal }, r, g, b, 0);
    batch.add(this.m, { size: [1, 5, 1], pivot: [0, 0, 0], at: [0, -3, 0], side: metal }, r, g, b, 0);
    batch.add(this.m, { size: [12, 1.4, 1.4], pivot: [0, 0, 0], at: [0, -5.5, 0], side: mobSkin('seil') }, r, g, b, 0);
  }

  private collect(px: number, pz: number, world: World): void {
    const seen = new Set<string>();
    const [cx, cz] = [Math.floor(px) >> 4, Math.floor(pz) >> 4];
    for (let dz = -RANGE; dz <= RANGE; dz++)
      for (let dx = -RANGE; dx <= RANGE; dx++) {
        const col = world.getColumn(cx + dx, cz + dz);
        if (!col || col.blockEntities.size === 0) continue;
        for (const [i, be] of col.blockEntities) {
          if (be.type !== 'seilrolle' || !be.links.length) continue;
          const [x, y, z] = [col.cx * 16 + (i & 15), i >> 8, col.cz * 16 + ((i >> 4) & 15)];
          const id = world.getBlock(x, y, z);
          if (defs[id].kind !== 'seilrolle') continue;
          for (const l of be.links) {
            const there = world.getBlockOrUnloaded(l[0], l[1], l[2]);
            // Beide Enden kennen sich: nur einmal zeichnen
            const key = [`${x},${y},${z}`, l.join()].sort().join('|');
            if (there >= 0 && defs[there].kind !== 'seilrolle') continue;
            if (seen.has(key)) continue;
            seen.add(key);
            const full = `${key}|${id}|${there}`;
            seen.add(full);
            if (this.links.has(full)) continue;
            const a = ropeEnd(id, x, y, z);
            const b: Point = there >= 0 ? ropeEnd(there, l[0], l[1], l[2]) : [l[0] + 0.5, l[1] + 0.5, l[2] + 0.5];
            const n = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / PIECE));
            this.links.set(full, Array.from({ length: n }, (_, k) => piece(ropePoint(a, b, k / n), ropePoint(a, b, (k + 1) / n), 1.5)));
          }
        }
      }
    for (const k of [...this.links.keys()]) if (!seen.has(k)) this.links.delete(k);
  }

  /** Zahl der gezeichneten Seile (Tests). */
  get count(): number {
    return this.links.size;
  }
}
