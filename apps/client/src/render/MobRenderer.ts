import * as THREE from 'three';
import { MobFlag, MOBS, MobType, type MobDef, rayBox, type MobSnapshot, type World } from '@blockcraft/shared';
import type { BoxBatch } from './BoxBatch';
import { drawModel, modelFor, type Pose } from './creatures';
import { entityLight, type LightEnv } from './entityLight';
import { approach, HURT_SECONDS, stepGait, topple, wrapAngle } from './motion';

interface View {
  prev: MobSnapshot;
  next: MobSnapshot;
  /** Zeitpunkte der beiden Stände (ms). */
  t0: number;
  t1: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  walk: number;
  swing: number;
  stride: number;
  gait: number;
  /** Übergeblendet: Kopf am Boden, in der Luft (0–1). */
  graze: number;
  air: number;
  /** Steigt (+) oder fällt (−), und beim Aufladen eines Satzes geduckt. */
  rise: number;
  duck: number;
  attack: number;
  hurt: number;
  dying: number;
  /** Weich übergeblendet: sitzend bzw. flach im Schlamm (0–1). */
  rest: number;
  flat: number;
}

/** Stellt Kreaturen dar: Zwischenbilder, Laufen, Treffer, Umfallen. */
/** Kähne, Loren und alles, was schwimmt oder fliegt, tanzt nicht. */
const NO_DANCE = new Set<string>(['gefaehrt', 'fisch', 'qualle', 'rochen', 'muraene', 'falter', 'brummel', 'fahlfalter', 'motte', 'irrlicht']);

export class MobRenderer {
  private readonly views = new Map<number, View>();
  private readonly base = new THREE.Matrix4();
  private readonly rot = new THREE.Matrix4();
  private readonly light: [number, number, number] = [1, 1, 1];

  /** Selbst gesteuerter Kahn: Lage kommt direkt aus der eigenen Physik statt vom letzten Stand der Simulation. */
  pinned: { id: number; x: number; y: number; z: number; yaw: number; duck?: number } | null = null;

  constructor(private readonly batch: BoxBatch) {}

  /** Gerade gezeigte Lage einer Kreatur (Mitspieler im Kahn, Angelschnur). */
  where(id: number): { x: number; y: number; z: number; yaw: number; walk: number; swing: number; both: boolean; cart: boolean; hopper: boolean; ray: boolean } | null {
    const v = this.views.get(id);
    return v ? { x: v.x, y: v.y, z: v.z, yaw: v.yaw, walk: v.walk, swing: v.swing, both: v.next[9] === 3, cart: v.next[1] === MobType.Lore, hopper: v.next[1] === MobType.Huepfer, ray: v.next[1] === MobType.Riffrochen } : null;
  }

  get count(): number {
    return this.views.size;
  }

  sync(list: MobSnapshot[]): void {
    const now = performance.now();
    const seen = new Set<number>();
    for (const s of list) {
      seen.add(s[0]);
      const v = this.views.get(s[0]);
      if (!v) {
        this.views.set(s[0], { prev: s, next: s, t0: now - 100, t1: now, x: s[2], y: s[3], z: s[4], yaw: s[5], walk: 0, swing: 0, stride: s[0] * 1.3, gait: 0, graze: 0, air: 0, rise: 0, duck: 0, attack: 0, hurt: 0, dying: 0, rest: s[8] & MobFlag.Sitting ? 1 : 0, flat: 0 });
        continue;
      }
      // Vom gerade gezeigten Stand aus weiterblenden (kein Springen bei ungleichmässigen Paketen)
      v.prev = [v.next[0], v.next[1], v.x, v.y, v.z, v.yaw, v.next[6], v.next[7], v.next[8], v.next[9], v.next[10], v.next[11]];
      v.next = s;
      v.t0 = now;
      v.t1 = now + Math.max(60, Math.min(160, now - v.t0 + 100));
      // Nur beim Beginn eines Treffers – oder wenn ohne sichtbare Lücke gleich der nächste folgt
      if (s[11] && (!v.prev[11] || v.hurt <= -0.3)) {
        v.hurt = 1;
        // Getroffene zappeln kurz mit den Beinen
        v.gait = 1.5;
      }
      if (Math.hypot(s[2] - v.x, s[3] - v.y, s[4] - v.z) > 6) {
        v.x = s[2];
        v.y = s[3];
        v.z = s[4];
        v.prev = s;
      }
    }
    for (const id of [...this.views.keys()]) if (!seen.has(id)) this.views.delete(id);
  }

  /** Orte der Irrlichter in diesem Bild (bekommen einen Schein, siehe `SkyShow`). */
  readonly glows: [number, number, number][] = [];

  /** Klingende Spieldosen: Friedliche Kreaturen in der Nähe wippen im Takt. */
  beats: { x: number; y: number; z: number; beat: number }[] = [];

  private groove(x: number, y: number, z: number, def: MobDef, flags: number, speed: number): { beat: number } | null {
    if (!this.beats.length || def.hostile || speed > 0.5 || NO_DANCE.has(def.brain) || flags & (MobFlag.Dying | MobFlag.Sitting)) return null;
    return this.beats.find((b) => Math.hypot(b.x - x, b.y - y, b.z - z) < 9) ?? null;
  }

  update(dt: number, seconds: number, world: World, env: LightEnv): void {
    this.glows.length = 0;
    const now = performance.now();
    for (const v of this.views.values()) {
      const def = MOBS[v.next[1]];
      const k = Math.max(0, Math.min(1, (now - v.t0) / Math.max(1, v.t1 - v.t0)));
      const px = v.x;
      const py = v.y;
      const pz = v.z;
      v.x = v.prev[2] + (v.next[2] - v.prev[2]) * k;
      v.y = v.prev[3] + (v.next[3] - v.prev[3]) * k;
      v.z = v.prev[4] + (v.next[4] - v.prev[4]) * k;
      v.yaw = v.prev[5] + wrapAngle(v.next[5] - v.prev[5]) * k;
      const pin = this.pinned;
      if (pin && pin.id === v.next[0]) [v.x, v.y, v.z, v.yaw] = [pin.x, pin.y, pin.z, pin.yaw];
      const flags = v.next[8];
      const scale = flags & MobFlag.Baby ? 0.55 : v.next[1] === MobType.Glutfalter ? 0.7 : v.next[1] === MobType.Irrlicht ? 1.7 : 1;
      const frozen = (flags & MobFlag.Frozen) !== 0;
      const speed = frozen ? 0 : Math.hypot(v.x - px, v.z - pz) / Math.max(1e-3, dt);
      v.walk += Math.min(speed, 8) * dt * (3.4 / scale) * (def.height < 1 ? 1.4 : 1);
      v.swing += (Math.min(1, speed / 2.2) - v.swing) * Math.min(1, dt * 10);
      stepGait(v, flags & MobFlag.Dying ? 0 : speed, dt, flags & MobFlag.Baby ? 2 : 1);
      v.graze += ((flags & MobFlag.Grazing ? 1 : 0) - v.graze) * approach(0.35, dt);
      const climb = (v.y - py) / Math.max(1e-3, dt);
      v.air += ((Math.abs(climb) > 1.2 ? 1 : 0) - v.air) * approach(0.3, dt);
      v.rise += (Math.max(-1, Math.min(1, climb / 7)) - v.rise) * approach(0.45, dt);
      v.duck += ((pin && pin.id === v.next[0] ? (pin.duck ?? 0) : 0) - v.duck) * approach(0.5, dt);
      const angry = flags & MobFlag.Angry ? 1 : 0;
      v.attack += (angry - v.attack) * Math.min(1, dt * 9);
      v.hurt = Math.max(-0.3, v.hurt - dt / HURT_SECONDS);
      if (flags & MobFlag.Dying) v.dying += dt;
      const fallen = topple(v.dying);

      const swell = v.next[10] / 10;
      const pose: Pose = {
        walk: v.walk,
        swing: v.swing,
        stride: v.stride,
        gait: v.gait,
        graze: v.graze,
        air: v.air,
        rise: v.rise,
        crouch: v.duck,
        headYaw: v.prev[6] + (v.next[6] - v.prev[6]) * k,
        headPitch: v.prev[7] + (v.next[7] - v.prev[7]) * k,
        // Eingefroren steht auch das Atmen still
        time: (frozen ? 0 : seconds) + v.next[0] * 1.7,
        attack: v.attack,
        swell,
        sheared: (flags & MobFlag.Sheared) !== 0,
        grazing: (flags & MobFlag.Grazing) !== 0,
        variant: v.next[9],
        resting: (v.rest += ((flags & MobFlag.Sitting ? 1 : 0) - v.rest) * Math.min(1, dt * 9)),
      };
      // Der Schlickling liegt flach im Schlamm, bis er sich aufrichtet
      v.flat += ((v.next[1] === MobType.Schlickling && flags & MobFlag.Grazing ? 1 : 0) - v.flat) * Math.min(1, dt * 7);
      // Lage: Füsse, Drehung, Umfallen beim Tod
      this.base.makeRotationY(v.yaw);
      const groove = this.groove(v.x, v.y, v.z, def, flags, speed);
      if (groove) this.base.multiply(this.rot.makeRotationZ(Math.sin(groove.beat * Math.PI) * 0.1));
      // Der ganze Körper neigt sich mit dem Sprung
      if (v.next[1] === MobType.Huepfer) this.base.multiply(this.rot.makeRotationX(v.rise * v.air * 0.3));
      if (v.next[1] === MobType.Lore) this.base.multiply(this.rot.makeRotationX(pose.headPitch));
      if (fallen > 0) this.base.multiply(this.rot.makeRotationZ((fallen * Math.PI) / 2));
      this.base.multiply(this.rot.makeScale(scale * (1 + v.flat * 0.25), scale * (1 - v.flat * 0.74), scale * (1 + v.flat * 0.25)));
      this.base.setPosition(v.x, v.y + def.width * 0.3 * fallen + (groove ? Math.abs(Math.sin(groove.beat * Math.PI)) * 0.11 : 0), v.z);
      entityLight(world, v.x, v.y + def.height * 0.6 * scale, v.z, env, this.light);
      // Quallen leuchten selbst, silberne Schuppen fangen auch in der Tiefe noch Licht
      const own = v.next[1] === MobType.Irrlicht ? 1 : v.next[1] === MobType.Brummel ? 0.5 : v.next[1] === MobType.Schlackenkoloss ? (flags & MobFlag.Grazing ? 0.4 : 0.85) : v.next[1] === MobType.Schattling ? 0.42 : v.next[1] === MobType.Nachtvogt ? 0.3 : v.next[1] === MobType.Glimmqualle || v.next[1] === MobType.Glutfalter ? 0.95 : v.next[1] === MobType.Fahlmotte ? 0.7 : v.next[1] === MobType.Fahlfalter ? 0.55 : v.next[1] === MobType.Silberling || v.next[1] === MobType.Riffling ? 0.45 : v.next[1] === MobType.Grottling ? 0.6 : v.next[1] === MobType.Kristallkrabbe ? 0.4 : 0;
      if (own) for (let i = 0; i < 3; i++) this.light[i] = Math.max(this.light[i], own);
      if (flags & MobFlag.Fire) {
        this.light[0] = Math.max(this.light[0], 1);
        this.light[1] = Math.max(this.light[1], 0.6);
      }
      if (frozen) {
        this.light[0] = this.light[0] * 0.45 + 0.08;
        this.light[1] = this.light[1] * 0.8 + 0.16;
        this.light[2] = this.light[2] * 0.9 + 0.5;
      }
      if (v.next[1] === MobType.Irrlicht) this.glows.push([v.x, v.y + 0.55, v.z]);
      const flash = v.hurt > 0 || v.dying > 0 ? 0.42 : swell > 0 && Math.sin(seconds * 26) > 0 ? -0.55 * swell : 0;
      drawModel(this.batch, modelFor(v.next[1] as MobType), this.base, pose, this.light, flash);
    }
  }

  /** Nächste Kreatur auf dem Strahl (für das Fadenkreuz). */
  pick(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, skip = 0): { id: number; type: number; distance: number; x: number; y: number; z: number } | null {
    let best: { id: number; type: number; distance: number; x: number; y: number; z: number } | null = null;
    for (const v of this.views.values()) {
      if (v.next[8] & MobFlag.Dying || v.next[0] === skip) continue;
      const def = MOBS[v.next[1]];
      const s = v.next[8] & MobFlag.Baby ? 0.55 : 1;
      const w = (def.width * s) / 2 + 0.08;
      const h = rayBox(ox, oy, oz, dx, dy, dz, v.x - w, v.y, v.z - w, v.x + w, v.y + def.height * s + 0.08, v.z + w);
      if (h && h.t <= max && (!best || h.t < best.distance)) best = { id: v.next[0], type: v.next[1], distance: h.t, x: v.x, y: v.y, z: v.z };
    }
    return best;
  }

  /** Aktuelle Positionen (Tests). */
  list(): { id: number; type: number; x: number; y: number; z: number }[] {
    return [...this.views.values()].map((v) => ({ id: v.next[0], type: v.next[1], x: v.x, y: v.y, z: v.z }));
  }
}
