import * as THREE from 'three';
import { CHART_SPANS, chartWall, defs, frameAxes, getItem, isExhibit, STAND_HAND, WORLD_CHART, type ChartWall, type ExhibitEntity, type World } from '@blockcraft/shared';
import { REGION, type WorldMap } from '../map/WorldMap';
import { drawMapFlag } from '../ui/icons';
import type { BoxBatch } from './BoxBatch';
import { armorColors, drawModel, STAND_FIGURE, standArm, type Pose } from './creatures';
import { entityLight, type LightEnv } from './entityLight';
import type { ItemMesh, ItemModels } from './itemModels';

const RANGE = 30;
/** Bildpunkte eines Rahmens auf der Wandkarte. */
const CELL = 64;
/** So viele Zeilen einer Wandkarte werden je Bild gemalt. */
const ROWS = 96;

interface View {
  kind: ExhibitEntity['type'];
  x: number;
  y: number;
  z: number;
  key: string;
  state: number;
  turn: number;
  mesh: ItemMesh | null;
  flat: boolean;
  item: number;
  armor: number[];
}

interface Wall {
  key: string;
  shape: ChartWall;
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  canvas: HTMLCanvasElement;
  image: ImageData;
  span: number;
  /** Mitte des Bildes in der Welt. */
  cx: number;
  cz: number;
  row: number;
  wait: number;
  mark: string;
}

/** Wo man selbst steht (Pfeil auf der Wandkarte). */
export interface ChartSelf {
  x: number;
  z: number;
  yaw: number;
}

const grain = (x: number, y: number): number => (((x * 73856093) ^ (y * 19349663)) >>> 3) % 7;

/** Zeichnet, was in Schaurahmen, Vitrinen und auf Rüstungsständern steckt, und malt Wandkarten. */
export class ExhibitRenderer {
  readonly group = new THREE.Group();
  private readonly views = new Map<string, View>();
  private readonly walls = new Map<string, Wall>();
  private timer = 0;
  private readonly face = new THREE.Matrix4();
  private readonly base = new THREE.Matrix4();
  private readonly tmp = new THREE.Matrix4();
  private readonly turnQ = new THREE.Quaternion();
  private readonly tiltQ = new THREE.Quaternion();
  private readonly light: [number, number, number] = [1, 1, 1];

  constructor(private readonly models: ItemModels) {}

  /** Rüstung und Arme der Ständer kommen in denselben Stapel wie alle Figuren. */
  drawStands(batch: BoxBatch, world: World, env: LightEnv): void {
    for (const v of this.views.values()) {
      if (v.kind !== 'staender') continue;
      const pose: Pose = { walk: 0, swing: 0, stride: 0, gait: 0, headYaw: [0, 0.25, -0.15, 0, 0][v.turn] ?? 0, headPitch: [0, 0.05, -0.05, 0, 0.3][v.turn] ?? 0, time: 0, attack: 0, swell: 0, sheared: false, grazing: false, variant: v.turn, armor: v.armor };
      this.base.makeRotationY(-(v.state & 3) * (Math.PI / 2)).setPosition(v.x + 0.5, v.y + 1 / 16, v.z + 0.5);
      entityLight(world, v.x + 0.5, v.y + 1.2, v.z + 0.5, env, this.light);
      drawModel(batch, STAND_FIGURE, this.base, pose, this.light, 0);
      if (!v.mesh) continue;
      const shield = !!getItem(v.item)?.shield;
      v.mesh.matrix.multiplyMatrices(this.base, standArm(v.turn, 1, this.tmp));
      this.tmp.makeRotationFromEuler(shield ? new THREE.Euler(0, Math.PI / 2, 0) : new THREE.Euler(v.flat ? -1.1 : 0, v.flat ? Math.PI / 2 : 0.6, 0));
      this.tmp.scale(new THREE.Vector3().setScalar(shield ? 0.85 : v.flat ? 0.6 : 0.3)).setPosition(shield ? 0.16 : 0, -9 / 16, shield ? 0 : -4 / 16);
      v.mesh.matrix.multiply(this.tmp);
      v.mesh.light = [...this.light];
    }
  }

  update(dt: number, seconds: number, px: number, pz: number, world: World, env: LightEnv, map: WorldMap, self: ChartSelf): void {
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = 0.2;
      this.collect(px, pz, world);
    }
    for (const v of this.views.values()) {
      if (!v.mesh || v.kind === 'staender') continue;
      entityLight(world, v.x + 0.5, v.y + 0.5, v.z + 0.5, env, v.mesh.light);
      if (v.kind === 'vitrine') {
        // Schwebt und dreht sich langsam; das Licht im Deckel hält es auch nachts hell
        v.mesh.position.set(v.x + 0.5, v.y + 0.52 + Math.sin(seconds * 1.3 + v.x) * 0.025, v.z + 0.5);
        v.mesh.rotation.set(0, seconds * 0.7 + v.z, 0);
        for (let i = 0; i < 3; i++) v.mesh.light[i] = Math.max(v.mesh.light[i], 0.86);
      }
    }
    for (const w of this.walls.values()) {
      const c = w.shape.cells[0];
      entityLight(world, c[0] + 0.5, c[1] + 0.5, c[2] + 0.5, env, this.light);
      w.mesh.material.color.setRGB(...this.light);
      this.paint(w, dt, map, self);
    }
  }

  private collect(px: number, pz: number, world: World): void {
    const seen = new Set<string>();
    const maps = new Set<string>();
    const [cx, cz] = [Math.floor(px) >> 4, Math.floor(pz) >> 4];
    for (let dz = -2; dz <= 2; dz++)
      for (let dx = -2; dx <= 2; dx++) {
        const col = world.getColumn(cx + dx, cz + dz);
        if (!col || col.blockEntities.size === 0) continue;
        for (const [i, be] of col.blockEntities) {
          if (!isExhibit(be.type) || be.type === 'fahne' || be.type === 'spieldose') continue;
          const show = be as ExhibitEntity;
          const [x, y, z] = [col.cx * 16 + (i & 15), i >> 8, col.cz * 16 + ((i >> 4) & 15)];
          const d = defs[world.getBlock(x, y, z)];
          if (d.kind !== show.type || Math.hypot(x - px, z - pz) > RANGE) continue;
          const at = `${x},${y},${z}`;
          const slots = show.container.slots;
          if (show.type === 'rahmen' && slots[0]?.id === WORLD_CHART) {
            if (maps.has(at)) continue;
            const shape = chartWall(world, x, y, z);
            if (!shape) continue;
            for (const c of shape.cells) maps.add(`${c[0]},${c[1]},${c[2]}`);
            this.wall(shape, d.state, show.turn, seen);
            continue;
          }
          seen.add(at);
          const key = `${d.state}|${show.turn}|${slots.map((s) => `${s?.id ?? 0}${s?.design ?? ''}`).join(',')}`;
          const old = this.views.get(at);
          if (old?.key === key) continue;
          if (old) this.drop(at, old);
          this.views.set(at, this.create(x, y, z, key, d.state, show));
        }
      }
    for (const [k, v] of this.views) if (!seen.has(k)) this.drop(k, v);
    for (const [k, w] of this.walls) if (!seen.has(k)) this.dropWall(k, w);
  }

  private create(x: number, y: number, z: number, key: string, state: number, be: ExhibitEntity): View {
    const slots = be.container.slots;
    const stack = be.type === 'staender' ? slots[STAND_HAND] : slots[0];
    const item = stack?.id ?? 0;
    const v: View = { kind: be.type, x, y, z, key, state, turn: be.turn, mesh: null, flat: false, item, armor: be.type === 'staender' ? armorColors(slots.slice(0, 4).map((s) => s?.id ?? 0)) : [] };
    if (!item) return v;
    const model = this.models.of(item, stack?.design);
    const mesh = this.models.mesh(model);
    v.mesh = mesh;
    v.flat = model.flat;
    if (be.type === 'vitrine') mesh.scale.setScalar(model.flat ? 0.52 : 0.34);
    else if (be.type === 'staender') mesh.matrixAutoUpdate = false;
    else {
      const { right, up, out } = frameAxes(state);
      this.face.makeBasis(new THREE.Vector3(...right), new THREE.Vector3(...up), new THREE.Vector3(...out));
      mesh.quaternion.setFromRotationMatrix(this.face);
      mesh.quaternion.multiply(this.turnQ.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -be.turn * (Math.PI / 4)));
      // Blöcke stehen leicht schräg, damit man sie als Würfel erkennt
      if (!model.flat) mesh.quaternion.multiply(this.tiltQ.setFromEuler(new THREE.Euler(0.45, -0.7, 0)));
      const depth = model.flat ? -0.5 + 1 / 16 : -0.5 + 5 / 16;
      mesh.position.set(x + 0.5 + out[0] * depth, y + 0.5 + out[1] * depth, z + 0.5 + out[2] * depth);
      mesh.scale.setScalar(model.flat ? 0.6 : 0.27);
    }
    this.group.add(mesh);
    return v;
  }

  private drop(key: string, v: View): void {
    if (v.mesh) this.group.remove(v.mesh);
    this.views.delete(key);
  }

  // -------------------------------------------------------------------------
  // Wandkarten
  // -------------------------------------------------------------------------

  private wall(shape: ChartWall, state: number, turn: number, seen: Set<string>): void {
    const span = CHART_SPANS[turn % CHART_SPANS.length];
    const at = `karte ${[...shape.cells].sort((a, b) => a[4] - b[4] || a[3] - b[3])[0].slice(0, 3).join(',')}`;
    const key = `${state}|${span}|${shape.cells.length}|${shape.cells.map((c) => (c[3] - shape.u0) * 100 + c[4] - shape.v0).sort((a, b) => a - b).join(',')}`;
    seen.add(at);
    const old = this.walls.get(at);
    if (old?.key === key) return;
    if (old) this.dropWall(at, old);
    const canvas = document.createElement('canvas');
    canvas.width = shape.w * CELL;
    canvas.height = shape.h * CELL;
    const { right, up, out } = frameAxes(state);
    const pos: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    for (const [x, y, z, u, v] of shape.cells) {
      const n = pos.length / 3;
      const o = [x + 0.5, y + 0.5, z + 0.5].map((c, i) => c - out[i] * (0.5 - 2.3 / 16));
      for (const [a, b] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) {
        pos.push(...o.map((c, i) => c + right[i] * a + up[i] * b));
        uv.push((u - shape.u0 + a + 0.5) / shape.w, (v - shape.v0 + b + 0.5) / shape.h);
      }
      index.push(n, n + 1, n + 2, n, n + 2, n + 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(index);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.NoColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, fog: false, side: THREE.DoubleSide }));
    this.group.add(mesh);
    const mid = (i: 0 | 2): number => Math.round((Math.min(...shape.cells.map((c) => c[i])) + Math.max(...shape.cells.map((c) => c[i]))) / 2);
    this.walls.set(at, { key, shape, mesh, canvas, image: new ImageData(canvas.width, canvas.height), span, cx: mid(0), cz: mid(2), row: 0, wait: 0, mark: '' });
  }

  /** Malt die Karte Zeile für Zeile; danach kommen Wegpunkte und der eigene Standort dazu. */
  private paint(w: Wall, dt: number, map: WorldMap, self: ChartSelf): void {
    if (w.wait > 0) {
      w.wait -= dt;
      return;
    }
    const { width, height } = w.canvas;
    const step = w.span / CELL;
    const px = w.image.data;
    const end = Math.min(height, w.row + ROWS);
    for (let j = w.row; j < end; j++) {
      const wz = Math.floor(w.cz + (j - height / 2) * step);
      const rz = Math.floor(wz / REGION);
      let rx = NaN;
      let region: Uint16Array | null = null;
      for (let i = 0; i < width; i++) {
        const wx = Math.floor(w.cx + (i - width / 2) * step);
        const r = Math.floor(wx / REGION);
        if (r !== rx) {
          rx = r;
          region = map.region(r, rz)?.px ?? null;
        }
        const c = region ? region[(wz - rz * REGION) * REGION + wx - r * REGION] : 0;
        const o = (j * width + i) * 4;
        if (c) {
          px[o] = ((c >> 11) & 31) * 8.2;
          px[o + 1] = ((c >> 5) & 63) * 4.05;
          px[o + 2] = (c & 31) * 8.2;
        } else {
          // Noch nie gesehen: blankes Pergament
          const g = grain(i, j) * 2;
          [px[o], px[o + 1], px[o + 2]] = [212 - g, 192 - g, 148 - g];
        }
        px[o + 3] = 255;
      }
    }
    w.row = end;
    if (end < height) return;
    w.row = 0;
    w.wait = 1.2;
    const ctx = w.canvas.getContext('2d')!;
    ctx.putImageData(w.image, 0, 0);
    const spot = (x: number, z: number): [number, number] => [Math.round((x - w.cx) / step + width / 2), Math.round((z - w.cz) / step + height / 2)];
    for (const f of map.flags) {
      const [x, y] = spot(f.x + 0.5, f.z + 0.5);
      if (x > -20 && y > -10 && x < width + 10 && y < height + 20) drawMapFlag(ctx, f.design, x, y, 0.75);
    }
    for (const p of map.points) {
      const [x, y] = spot(p.x, p.z);
      ctx.fillStyle = '#1c1410';
      ctx.fillRect(x - 3, y - 3, 6, 6);
      ctx.fillStyle = p.color;
      ctx.fillRect(x - 2, y - 2, 4, 4);
    }
    const [x, y] = spot(self.x, self.z);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-self.yaw);
    for (const [color, s] of [['#1c1410', 1.35], ['#f4f0e4', 1]] as const) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, -5 * s);
      ctx.lineTo(3.6 * s, 4 * s);
      ctx.lineTo(0, 2 * s);
      ctx.lineTo(-3.6 * s, 4 * s);
      ctx.fill();
    }
    ctx.restore();
    // Leiste aus Holz an allen freien Rändern
    const at = new Set(w.shape.cells.map((c) => `${c[3]},${c[4]}`));
    ctx.fillStyle = '#5a3c22';
    for (const [, , , u, v] of w.shape.cells) {
      const [cx, cy] = [(u - w.shape.u0) * CELL, (w.shape.h - 1 - (v - w.shape.v0)) * CELL];
      if (!at.has(`${u - 1},${v}`)) ctx.fillRect(cx, cy, 3, CELL);
      if (!at.has(`${u + 1},${v}`)) ctx.fillRect(cx + CELL - 3, cy, 3, CELL);
      if (!at.has(`${u},${v + 1}`)) ctx.fillRect(cx, cy, CELL, 3);
      if (!at.has(`${u},${v - 1}`)) ctx.fillRect(cx, cy + CELL - 3, CELL, 3);
    }
    w.mesh.material.map!.needsUpdate = true;
  }

  private dropWall(key: string, w: Wall): void {
    this.group.remove(w.mesh);
    w.mesh.geometry.dispose();
    w.mesh.material.map?.dispose();
    w.mesh.material.dispose();
    this.walls.delete(key);
  }

  /** Für Tests: gezeigte Stücke und Wandkarten (Breite × Höhe in Rahmen). */
  get stats(): { shown: number; walls: [number, number][] } {
    return { shown: [...this.views.values()].filter((v) => v.item || v.armor.some((c) => c >= 0)).length, walls: [...this.walls.values()].map((w) => [w.shape.w, w.shape.h]) };
  }

  clearTextures(): void {
    for (const [k, v] of [...this.views]) this.drop(k, v);
  }

  dispose(): void {
    this.clearTextures();
    for (const [k, w] of [...this.walls]) this.dropWall(k, w);
  }
}
