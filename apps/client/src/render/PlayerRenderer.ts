import * as THREE from 'three';
import { boatSeat, getItem, type RemotePlayer, type World } from '@blockcraft/shared';
import type { MobRenderer } from './MobRenderer';
import { layoutPixelText, GLYPH_HEIGHT } from '../ui/pixelFont';
import type { BoxBatch } from './BoxBatch';
import { drawModel, WANDERER, type Pose, armMatrix, RIGHT } from './creatures';
import { approach, stepGait, SWING_SECONDS, turnBody, wrapAngle } from './motion';
import { entityLight, type LightEnv } from './entityLight';
import type { ItemMesh, ItemModels } from './itemModels';

interface Sample {
  t: number;
  p: RemotePlayer;
}

/** Gegenstand an einem Arm. */
interface Held {
  mesh: ItemMesh | null;
  id: number;
}

interface Figure {
  tag: THREE.Sprite;
  samples: Sample[];
  /** Gang der Beine, Fortschritt des Schlags (1 = Ruhe), Ducken 0–1 und Richtung des Körpers. */
  stride: number;
  gait: number;
  strike: number;
  crouch: number;
  yaw: number;
  lastAct: number;
  main: Held;
  off: Held;
  pos: THREE.Vector3;
}

/** Achsen des Bogenbilds am waagrecht gestreckten Arm: Wölbung nach vorn, Bild aufrecht. */
const BOW_X = new THREE.Vector3(0, 1, 0);
const BOW_Y = new THREE.Vector3(0, 0, -1);
const BOW_Z = new THREE.Vector3(-1, 0, 0);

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
  return { tag, samples: [], stride: 0, gait: 0, strike: 1, crouch: 0, yaw: p.yaw, lastAct: p.act ?? 0, main: { mesh: null, id: 0 }, off: { mesh: null, id: 0 }, pos: new THREE.Vector3(p.x, p.y, p.z) };
}

/** Andere Spieler als Figuren mit Rüstung, Item in der Hand und Namensschild. */
export class PlayerRenderer {
  readonly group = new THREE.Group();
  private readonly figures = new Map<number, Figure>();
  /** Die eigene Figur (nur in der Aussenansicht). */
  private self: Figure | null = null;
  private readonly base = new THREE.Matrix4();
  private readonly tmp = new THREE.Matrix4();
  private readonly grip = new THREE.Matrix4();
  private readonly size = new THREE.Vector3();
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
        if (f.strike >= 0.5) f.strike = 0;
      }
    }
    for (const [id, f] of this.figures) if (!seen.has(id)) this.remove(id, f);
  }

  private dropHeld(f: Figure): void {
    for (const h of [f.main, f.off]) if (h.mesh) this.group.remove(h.mesh);
  }

  private remove(id: number, f: Figure): void {
    this.group.remove(f.tag);
    this.dropHeld(f);
    (f.tag.material as THREE.SpriteMaterial).map?.dispose();
    f.tag.material.dispose();
    this.figures.delete(id);
  }

  /** Mitspieler, die in diesem Bild an einem Seil hängen (bekommen eine Laufrolle). */
  readonly hanging: { x: number; y: number; z: number; yaw: number }[] = [];

  update(dt: number, seconds: number, world: World, env: LightEnv): void {
    this.hanging.length = 0;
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
      if (this.self) this.dropHeld(this.self);
      this.self = null;
      return;
    }
    const f = (this.self ??= newFigure(p, new THREE.Sprite()));
    if ((p.act ?? 0) !== f.lastAct) {
      f.lastAct = p.act ?? 0;
      // Beim Abbauen setzt der nächste Schlag schon ab der Hälfte an
      if (f.strike >= 0.5) f.strike = 0;
    }
    this.draw(f, p, p.x, p.y, p.z, p.yaw, dt, seconds, world, env);
  }

  private draw(f: Figure, p: RemotePlayer, x: number, y: number, z: number, look: number, dt: number, seconds: number, world: World, env: LightEnv): void {
    // Im Kahn: genau dort sitzen, wo der Kahn gezeichnet wird, und mit ihm schauen
    const boat = p.ride ? this.boats?.where(p.ride) : null;
    if (boat) {
      // Auf dem Rochen liegt man bäuchlings, die Füsse über seinem Schwanz
      const s = boat.ray ? { x: boat.x + Math.sin(boat.yaw) * 0.95, y: boat.y + 1.02, z: boat.z + Math.cos(boat.yaw) * 0.95 } : boat.hopper ? { x: boat.x, y: boat.y + 1.28, z: boat.z } : boat.cart ? { x: boat.x, y: boat.y + 0.2, z: boat.z } : boatSeat(boat.x, boat.y, boat.z, boat.yaw, p.seat ?? 0, boat.both);
      [x, y, z] = [s.x, s.y - 0.5, s.z];
    }
    const [dx, dz] = [x - f.pos.x, z - f.pos.z];
    f.pos.set(x, y, z);
    stepGait(f, boat || p.zip ? 0 : Math.hypot(dx, dz) / Math.max(1e-3, dt), dt);
    f.strike = Math.min(1, f.strike + dt / SWING_SECONDS);
    f.crouch += ((p.sneak && !boat ? 1 : 0) - f.crouch) * approach(0.5, dt);
    f.yaw = boat ? boat.yaw : p.sleeping ? look : turnBody(f.yaw, look, dx, dz, f.strike < 1, dt);
    const held = p.held ?? 0;
    const prone = !!boat?.ray;
    const pose: Pose = {
      walk: 0,
      swing: 0,
      stride: f.stride,
      gait: f.gait,
      sitting: !!boat && !prone,
      hang: !!p.zip || prone,
      rowing: boat && !boat.cart && !boat.hopper && !boat.ray && (p.seat ?? 0) === 0 ? boat.walk * 0.5 : undefined,
      headYaw: p.sleeping ? 0 : Math.max(-1.3, Math.min(1.3, wrapAngle(look - f.yaw))),
      headPitch: p.sleeping ? 0 : prone ? Math.min(1.3, p.pitch + 1.2) : p.pitch,
      time: seconds,
      attack: 0,
      strike: f.strike,
      crouch: f.crouch,
      holds: [!!held, !!p.off],
      bow: !!p.bow && !!getItem(held)?.bow,
      swell: 0,
      sheared: false,
      grazing: false,
      variant: 0,
      guard: p.guard ? (getItem(held)?.shield ? RIGHT : -RIGHT) : 0,
      armor: armorColors(p.armor),
      color: p.color,
    };
    this.base.makeRotationY(f.yaw);
    if (p.sleeping) this.base.multiply(this.tmp.makeRotationX(-Math.PI / 2));
    else if (prone) this.base.multiply(this.tmp.makeRotationX(-1.44));
    this.base.setPosition(x, y - f.crouch * 0.12, z);
    entityLight(world, x, y + 1.2, z, env, this.light);
    drawModel(this.batch, WANDERER, this.base, pose, this.light, p.hurt ? 0.42 : 0);
    f.tag.position.set(x, y + (p.sleeping ? 0.8 : 2.2 - f.crouch * 0.25), z);
    // Am Ruder sind beide Hände belegt
    const busy = pose.rowing !== undefined || !!p.zip || prone;
    if (p.zip && p.id !== -1) this.hanging.push({ x, y, z, yaw: f.yaw });
    this.updateHeld(f.main, busy ? 0 : held, pose, RIGHT);
    this.updateHeld(f.off, busy ? 0 : (p.off ?? 0), pose, -RIGHT as 1 | -1);
  }

  /** Gegenstand am Ende eines Arms. */
  private updateHeld(h: Held, id: number, pose: Pose, side: 1 | -1): void {
    if (id !== h.id) {
      if (h.mesh) this.group.remove(h.mesh);
      h.id = id;
      h.mesh = null;
      if (id && getItem(id)) {
        h.mesh = this.models.mesh(this.models.get(id));
        h.mesh.matrixAutoUpdate = false;
        this.group.add(h.mesh);
      }
    }
    if (!h.mesh) return;
    h.mesh.matrix.multiplyMatrices(this.base, armMatrix(pose, side, this.tmp));
    if (getItem(id)?.bow) h.mesh.geometry = (pose.bow && side === RIGHT ? this.models.icon('bogen_zug3') : this.models.get(id)).geometry;
    const flat = this.models.get(id).flat;
    const up = pose.guard === side;
    const g = this.grip;
    if (getItem(id)?.shield) {
      g.makeRotationFromEuler(up ? new THREE.Euler(-1.25, 0, 0) : new THREE.Euler(0, Math.PI / 2, 0));
      g.scale(this.size.setScalar(0.85)).setPosition(up ? -0.15 * side : 0.16 * side, -9 / 16, up ? -0.12 : 0);
    } else if (pose.bow && side === RIGHT) {
      // Der Bogen steht senkrecht vor der ausgestreckten Hand, die Sehne zum Körper
      g.makeBasis(BOW_X, BOW_Y, BOW_Z);
      g.scale(this.size.setScalar(0.62)).setPosition(0, -11 / 16, 0);
    } else {
      g.makeRotationFromEuler(new THREE.Euler(flat ? -1.1 : 0, flat ? Math.PI / 2 : 0.6 * side, 0));
      g.scale(this.size.setScalar(flat ? 0.6 : 0.3)).setPosition(0, -10 / 16, -4 / 16);
    }
    h.mesh.matrix.multiply(g);
    h.mesh.light = [...this.light];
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
    if (this.self) this.dropHeld(this.self);
    this.self = null;
  }
}
