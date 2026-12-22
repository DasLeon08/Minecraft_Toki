import * as THREE from 'three';
import { defs, type World } from '@blockcraft/shared';
import { layoutPixelText } from '../ui/pixelFont';
import { entityLight, type LightEnv } from './entityLight';

/** Pixel je Zeile und Zeilen der Schriftfläche (Seitenverhältnis des Bretts). */
const W = 128;
const H = 72;
const RANGE = 40;

interface View {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  text: string;
  state: number;
  x: number;
  y: number;
  z: number;
}

/** Zeichnet den Text in der eigenen Pixel-Schrift; lange Zeilen werden schmaler gesetzt. */
function paint(lines: readonly string[]): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = W * 2;
  c.height = H * 2;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#23160c';
  lines.forEach((line, i) => {
    const { runs, width } = layoutPixelText(line.trim());
    if (!width) return;
    const px = Math.min(2.6, (W * 2 - 16) / width);
    const x0 = (W * 2 - width * px) / 2;
    const y0 = 8 + i * 33;
    for (const r of runs) ctx.fillRect(x0 + r.x * px, y0 + r.y * 2.6, r.w * px + 0.4, 2.6);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  return t;
}

/** Schrift auf den Tafeln in der Nähe. */
export class SignRenderer {
  readonly group = new THREE.Group();
  private readonly views = new Map<string, View>();
  private readonly geo = new THREE.PlaneGeometry(0.94, 0.53);
  private timer = 0;
  private readonly light: [number, number, number] = [1, 1, 1];

  update(dt: number, px: number, pz: number, world: World, env: LightEnv): void {
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = 0.25;
      this.collect(px, pz, world);
    }
    for (const v of this.views.values()) {
      entityLight(world, v.x + 0.5, v.y + 0.5, v.z + 0.5, env, this.light);
      v.mesh.material.color.setRGB(...this.light);
    }
  }

  private collect(px: number, pz: number, world: World): void {
    const seen = new Set<string>();
    const r = RANGE >> 4;
    const [cx, cz] = [Math.floor(px) >> 4, Math.floor(pz) >> 4];
    for (let dz = -r; dz <= r; dz++)
      for (let dx = -r; dx <= r; dx++) {
        const col = world.getColumn(cx + dx, cz + dz);
        if (!col || col.blockEntities.size === 0) continue;
        for (const [i, be] of col.blockEntities) {
          if (be.type !== 'tafel' || !be.lines.some((l) => l.trim())) continue;
          const [x, y, z] = [col.cx * 16 + (i & 15), i >> 8, col.cz * 16 + ((i >> 4) & 15)];
          const d = defs[world.getBlock(x, y, z)];
          if (d.kind !== 'tafel') continue;
          const key = `${x},${y},${z}`;
          seen.add(key);
          const text = be.lines.join('\n');
          const v = this.views.get(key);
          if (v && v.text === text && v.state === d.state) continue;
          if (v) this.drop(key, v);
          this.views.set(key, this.create(x, y, z, d.state, be.lines, text));
        }
      }
    for (const [k, v] of this.views) if (!seen.has(k)) this.drop(k, v);
  }

  private create(x: number, y: number, z: number, state: number, lines: readonly string[], text: string): View {
    const mat = new THREE.MeshBasicMaterial({ map: paint(lines), transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(this.geo, mat);
    // Richtung der Schrift: 0 = Norden (−Z), 1 = Osten, 2 = Süden, 3 = Westen
    const f = state & 3;
    const yaw = [Math.PI, Math.PI / 2, 0, -Math.PI / 2][f];
    const wall = state >= 4;
    const out = wall ? -0.5 + 2 / 16 + 0.006 : 1 / 16 + 0.006;
    mesh.rotation.y = yaw;
    mesh.position.set(x + 0.5 + Math.sin(yaw) * out, y + (wall ? 8.5 : 11.5) / 16, z + 0.5 + Math.cos(yaw) * out);
    this.group.add(mesh);
    return { mesh, text, state, x, y, z };
  }

  private drop(key: string, v: View): void {
    this.group.remove(v.mesh);
    v.mesh.material.map?.dispose();
    v.mesh.material.dispose();
    this.views.delete(key);
  }

  get count(): number {
    return this.views.size;
  }

  dispose(): void {
    for (const [k, v] of [...this.views]) this.drop(k, v);
    this.geo.dispose();
  }
}
