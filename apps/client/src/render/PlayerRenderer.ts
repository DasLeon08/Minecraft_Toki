import * as THREE from 'three';
import { boatSeat, getItem, type RemotePlayer, type World } from '@blockcraft/shared';
import type { MobRenderer } from './MobRenderer';
import { layoutPixelText, GLYPH_HEIGHT } from '../ui/pixelFont';
import type { BoxBatch } from './BoxBatch';
import { drawModel, WANDERER, type Pose } from './creatures';
import { entityLight, type LightEnv } from './entityLight';
import type { ItemMesh, ItemModels } from './itemModels';

interface Sample {
  t: number;
  p: RemotePlayer;
}

interface Figure {
  tag: THREE.Sprite;
  samples: Sample[];
  walk: number;
  swing: number;
  attack: number;
  lastAct: number;
  held: ItemMesh | null;
  heldId: number;
  off: ItemMesh | null;
  offId: number;
  pos: THREE.Vector3;
}

const INTERP_DELAY = 110; // ms Puffer für flüssige Bewegung

const ARMOR_COLOR: [string, number][] = [
  ['leder_', 0xa8622f],
  ['kupfer_', 0xd07a4a],
  ['eisen_', 0xd0d4dc],
  ['lumit_', 0x9a5ada],
];
export function armorColors(ids: readonly number[] | undefined): number[] {
  return [0, 1, 2, 3].map((i) => {
    const key = getItem(ids?.[i] ?? 0)?.key;
    return ARMOR_COLOR.find(([k]) => key?.includes(k))?.[1] ?? -1;
  });
}

/** Namensschild in der eigenen Pixel-Schrift. */
function nameTag(name: string): THREE.Sprite {
  const { runs, width } = layoutPixelText(name);
  const px = 4;
  const pad = 3;
  const c = document.createElement('canvas');
  c.width = (width + pad * 2) * px;
  c.height = (GLYPH_HEIGHT + pad * 2) * px;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgba(10,15,24,0.72)';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#ffffff';
  for (const r of runs) ctx.fillRect((r.x + pad) * px, (r.y + pad) * px, r.w * px, px);
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.NoColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: true, fog: false }));
  sprite.scale.set((c.width / c.height) * 0.32, 0.32, 1);
  return sprite;
}

function newFigure(p: RemotePlayer, tag: THREE.Sprite): Figure {
  return { tag, samples: [], walk: 0, swing: 0, attack: 0, lastAct: p.act ?? 0, held: null, heldId: 0, off: null, offId: 0, pos: new THREE.Vector3(p.x, p.y, p.z) };
}

/** Andere Spieler als Figuren mit Rüstung, Item in der Hand und Namensschild. */
export class PlayerRenderer {
  readonly group = new THREE.Group();
  private readonly figures = new Map<number, Figure>();
  /** Die eigene Figur (nur in der Aussenansicht). */
  private self: Figure | null = null;
  private readonly base = new THREE.Matrix4();
  private readonly tmp = new THREE.Matrix4();
  private readonly light: [number, number, number] = [1, 1, 1];
  /** Liefert die gezeigte Lage der Kähne. */
  boats: Pick<MobRenderer, 'where'> | null = null;

  constructor(
    private readonly ownId: () => number | null,
    private readonly batch: BoxBatch,
    private readonly models: ItemModels,
  ) {}

  sync(list: RemotePlayer[]): void {
    const now = performance.now();
    const own = this.ownId();
    const seen = new Set<number>();
    for (const p of list) {
      if (p.id === own) continue;
      seen.add(p.id);
      let f = this.figures.get(p.id);
      if (!f) {
        f = newFigure(p, nameTag(p.name));
        this.group.add(f.tag);
        this.figures.set(p.id, f);
      }
      f.samples.push({ t: now, p });
      if (f.samples.length > 20) f.samples.shift();
      if ((p.act ?? 0) !== f.lastAct) {
        f.lastAct = p.act ?? 0;
        f.attack = 1;
      }
    }
    for (const [id, f] of this.figures) if (!seen.has(id)) this.remove(id, f);
  }

  private remove(id: number, f: Figure): void {
    this.group.remove(f.tag);
    if (f.held) this.group.remove(f.held);
    if (f.off) this.group.remove(f.off);
    (f.tag.material as THREE.SpriteMaterial).map?.dispose();
    f.tag.material.dispose();
    this.figures.delete(id);
  }

  update(dt: number, seconds: number, world: World, env: LightEnv): void {
    const t = performance.now() - INTERP_DELAY;
    for (const f of this.figures.values()) {
      const s = f.samples;
      if (s.length === 0) continue;
      let a = s[0];
      let b = s[s.length - 1];
      for (let i = 0; i < s.length - 1; i++) {
        if (s[i].t <= t && s[i + 1].t >= t) {
          a = s[i];
          b = s[i + 1];
          break;
        }
      }
      const k = b.t === a.t ? 1 : Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t)));
      const p = b.p;
      const x = a.p.x + (p.x - a.p.x) * k;
      const y = a.p.y + (p.y - a.p.y) * k;
      const z = a.p.z + (p.z - a.p.z) * k;
      let dy = p.yaw - a.p.yaw;
      if (dy > Math.PI) dy -= Math.PI * 2;
      if (dy < -Math.PI) dy += Math.PI * 2;
      this.draw(f, p, x, y, z, a.p.yaw + dy * k, dt, seconds, world, env);
    }
  }

  /** Zeichnet die eigene Figur in der Aussenansicht; `null` blendet sie aus. */
  drawSelf(p: RemotePlayer | null, dt: number, seconds: number, world: World, env: LightEnv): void {
    if (!p) {
      if (this.self?.held) this.group.remove(this.self.held);
      if (this.self?.off) this.group.remove(this.self.off);
      this.self = null;
      return;
    }
    const f = (this.self ??= newFigure(p, new THREE.Sprite()));
    if ((p.act ?? 0) !== f.lastAct) {
      f.lastAct = p.act ?? 0;
      f.attack = 1;
    }
    this.draw(f, p, p.x, p.y, p.z, p.yaw, dt, seconds, world, env);
  }

  private draw(f: Figure, p: RemotePlayer, x: number, y: number, z: number, yaw: number, dt: number, seconds: number, world: World, env: LightEnv): void {
    // Im Kahn: genau dort sitzen, wo der Kahn gezeichnet wird, und mit ihm schauen
    const boat = p.ride ? this.boats?.where(p.ride) : null;
    let look = 0;
    if (boat) {
      const s = boat.cart ? { x: boat.x, y: boat.y + 0.2, z: boat.z } : boatSeat(boat.x, boat.y, boat.z, boat.yaw, p.seat ?? 0, boat.both);
      [x, y, z] = [s.x, s.y - 0.5, s.z];
      look = Math.max(-1.3, Math.min(1.3, ((yaw - boat.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI));
      yaw = boat.yaw;
    }
    const moved = Math.hypot(x - f.pos.x, z - f.pos.z);
    f.pos.set(x, y, z);
    const speed = moved / Math.max(1e-3, dt);
    f.walk += Math.min(speed, 8) * dt * 2.6;
    f.swing += (Math.min(1, speed / 4) - f.swing) * Math.min(1, dt * 10);
    f.attack = Math.max(0, f.attack - dt * 4);
    const pose: Pose = {
      walk: f.walk,
      swing: boat ? 0 : f.swing,
      sitting: !!boat,
      rowing: boat && !boat.cart && (p.seat ?? 0) === 0 ? boat.walk * 0.5 : undefined,
      headYaw: look,
      headPitch: p.pitch,
      time: seconds,
      attack: Math.sin(f.attack * Math.PI),
      swell: 0,
      sheared: false,
      grazing: false,
      variant: 0,
      sneaking: !!p.sneak,
      guard: p.guard ? (getItem(p.held ?? 0)?.shield ? -1 : 1) : 0,
      armor: armorColors(p.armor),
      color: p.color,
    };
    this.base.makeRotationY(yaw);
    if (p.sleeping) this.base.multiply(this.tmp.makeRotationX(-Math.PI / 2));
    this.base.setPosition(x, y - (p.sneak ? 0.12 : 0), z);
    entityLight(world, x, y + 1.2, z, env, this.light);
    drawModel(this.batch, WANDERER, this.base, pose, this.light, 0);
    f.tag.position.set(x, y + (p.sleeping ? 0.8 : 2.2), z);
    this.updateHeld(f, p, pose);
    this.updateOff(f, p, pose);
  }

  /** Item der Nebenhand am linken Arm. */
  private updateOff(f: Figure, p: RemotePlayer, pose: Pose): void {
    const id = pose.rowing !== undefined ? 0 : (p.off ?? 0);
    if (id !== f.offId) {
      if (f.off) this.group.remove(f.off);
      f.offId = id;
      f.off = null;
      if (id && getItem(id)) {
        f.off = this.models.mesh(this.models.get(id));
        f.off.matrixAutoUpdate = false;
        this.group.add(f.off);
      }
    }
    if (!f.off) return;
    const shield = !!getItem(id)?.shield;
    const angle = pose.guard === 1 ? 1.25 : -Math.sin(pose.walk) * 0.7 * pose.swing;
    this.tmp.makeRotationX(angle).setPosition(5.6 / 16, 22 / 16, 0);
    f.off.matrix.multiplyMatrices(this.base, this.tmp);
    const flat = this.models.get(id).flat;
    const grip = shield
      ? new THREE.Matrix4().makeRotationFromEuler(pose.guard === 1 ? new THREE.Euler(-1.25, 0, 0) : new THREE.Euler(0, Math.PI / 2, 0)).scale(new THREE.Vector3(0.85, 0.85, 0.85)).setPosition(pose.guard === 1 ? -0.15 : 0.16, -9 / 16, pose.guard === 1 ? -0.12 : 0)
      : new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(flat ? -1.1 : 0, flat ? Math.PI / 2 : -0.6, 0)).scale(new THREE.Vector3(1, 1, 1).multiplyScalar(flat ? 0.6 : 0.3)).setPosition(0, -10 / 16, -4 / 16);
    f.off.matrix.multiply(grip);
    f.off.light = [...this.light];
  }

  private updateHeld(f: Figure, p: RemotePlayer, pose: Pose): void {
    const id = pose.rowing !== undefined ? 0 : (p.held ?? 0); // am Ruder sind beide Hände belegt
    if (id !== f.heldId) {
      if (f.held) this.group.remove(f.held);
      f.heldId = id;
      f.held = null;
      if (id && getItem(id)) {
        f.held = this.models.mesh(this.models.get(id));
        f.held.matrixAutoUpdate = false;
        this.group.add(f.held);
      }
    }
    if (!f.held) return;
    const flat = this.models.get(id).flat;
    // Hand am Ende des rechten Arms
    const angle = Math.sin(pose.walk) * 0.7 * pose.swing + pose.attack * 1.7;
    this.tmp.makeRotationX(angle).setPosition(-5.6 / 16, 22 / 16, 0);
    f.held.matrix.multiplyMatrices(this.base, this.tmp);
    const grip = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(flat ? -1.1 : 0, flat ? Math.PI / 2 : 0.6, 0));
    grip.scale(new THREE.Vector3(1, 1, 1).multiplyScalar(flat ? 0.6 : 0.3)).setPosition(0, -10 / 16, -4 / 16);
    f.held.matrix.multiply(grip);
    f.held.light = [...this.light];
  }

  /** Mitspieler auf dem Strahl (für Angriffe). */
  pick(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, ray: typeof import('@blockcraft/shared').rayBox): { id: number; distance: number } | null {
    let best: { id: number; distance: number } | null = null;
    for (const [id, f] of this.figures) {
      const h = ray(ox, oy, oz, dx, dy, dz, f.pos.x - 0.35, f.pos.y, f.pos.z - 0.35, f.pos.x + 0.35, f.pos.y + 1.85, f.pos.z + 0.35);
      if (h && h.t <= max && (!best || h.t < best.distance)) best = { id, distance: h.t };
    }
    return best;
  }

  get count(): number {
    return this.figures.size;
  }

  /** Mitspieler für die Karte. */
  positions(): { name: string; color: number; x: number; z: number }[] {
    const out: { name: string; color: number; x: number; z: number }[] = [];
    for (const f of this.figures.values()) {
      const p = f.samples[f.samples.length - 1]?.p;
      if (p) out.push({ name: p.name, color: p.color, x: f.pos.x, z: f.pos.z });
    }
    return out;
  }

  /** Spitze der Angel eines Mitspielers (null = nicht zu sehen). */
  rodTip(id: number, yaw?: number): THREE.Vector3 | null {
    const f = this.figures.get(id);
    if (!f) return null;
    const a = yaw ?? f.samples[f.samples.length - 1]?.p.yaw ?? 0;
    return new THREE.Vector3(f.pos.x - Math.sin(a) * 1.1 + Math.cos(a) * 0.35, f.pos.y + 1.75, f.pos.z - Math.cos(a) * 1.1 - Math.sin(a) * 0.35);
  }

  dispose(): void {
    for (const [id, f] of [...this.figures]) this.remove(id, f);
    if (this.self?.held) this.group.remove(this.self.held);
    if (this.self?.off) this.group.remove(this.self.off);
    this.self = null;
  }
}
