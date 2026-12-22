/**
 * Fahrverhalten der Lore. Auf Schienen läuft sie auf einer Bahn durch die Zelle (Eintrittsseite → Austrittsseite),
 * daneben ist sie ein gewöhnlicher Körper mit Schwerkraft. Die Simulation rechnet für alle; die mitfahrende
 * Person sieht die übertragene Lage.
 */
import { defs, DIR_X, DIR_Z, RAIL_ENDS, RAIL_UP } from '../registry/blocks';
import { isRail, railAhead, railShape } from '../world/rails';
import type { World } from '../world/World';
import { collisionBoxes } from '../world/shapes';
import { AABB } from './aabb';
import { moveBox } from './move';

export const CART_HALF_WIDTH = 0.45;
export const CART_HEIGHT = 0.7;
export const CART_MAX_SPEED = 0.42;
const RAIL_TOP = 1 / 16;

export interface CartInput {
  /** Schub in Weltrichtung (Anstossen, Anschieben beim Sitzen). */
  pushX: number;
  pushZ: number;
  /** Beladen rollt sie viel weiter. */
  loaded: boolean;
}

export class CartBody {
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  /** Neigung am Hang (positiv = Bug zeigt nach oben). */
  tilt = 0;
  vx = 0;
  vy = 0;
  vz = 0;
  onRail = false;
  onGround = false;
  /** Tempo entlang der Bahn (immer ≥ 0; Richtung = a → b). */
  speed = 0;
  private cx = 0;
  private cy = 0;
  private cz = 0;
  private a = 0;
  private b = 2;
  private t = 0.5;

  place(world: World, x: number, y: number, z: number, yaw: number): void {
    [this.x, this.y, this.z, this.yaw] = [x, y, z, yaw];
    this.vx = this.vy = this.vz = this.speed = this.tilt = 0;
    this.onRail = false;
    this.attach(world);
  }

  /** Zelle, in der die Lore steht. */
  get cell(): [number, number, number] {
    return this.onRail ? [this.cx, this.cy, this.cz] : [Math.floor(this.x), Math.floor(this.y), Math.floor(this.z)];
  }

  /** Setzt die Lore auf die Schiene unter ihr, falls dort eine liegt. */
  private attach(world: World): boolean {
    const [x, z] = [Math.floor(this.x), Math.floor(this.z)];
    for (const y of [Math.floor(this.y + 0.01), Math.floor(this.y - 0.3)]) {
      const id = world.getBlock(x, y, z);
      if (!isRail(id)) continue;
      const shape = railShape(id);
      [this.cx, this.cy, this.cz] = [x, y, z];
      [this.a, this.b] = RAIL_ENDS[shape];
      // Nächster Punkt der Bahn und Tempo in ihrer Richtung
      let best = Infinity;
      for (let i = 0; i <= 16; i++) {
        const p = this.point(i / 16, shape);
        const d = Math.hypot(p.x - this.x, p.z - this.z);
        if (d < best) {
          best = d;
          this.t = i / 16;
        }
      }
      const p = this.point(this.t, shape);
      this.speed = this.vx * p.tx + this.vz * p.tz;
      this.onRail = true;
      this.vx = this.vy = this.vz = 0;
      if (this.speed < 0) this.reverse();
      this.settle(shape);
      return true;
    }
    return false;
  }

  private reverse(): void {
    [this.a, this.b] = [this.b, this.a];
    this.t = 1 - this.t;
    this.speed = -this.speed;
  }

  /** Lage und Fahrtrichtung bei Fortschritt `t` durch die Zelle. */
  private point(t: number, shape: number): { x: number; y: number; z: number; tx: number; tz: number } {
    const { a, b } = this;
    const up = RAIL_UP[shape];
    const y = this.cy + RAIL_TOP + (up === b ? t : up === a ? 1 - t : 0);
    if (((a - b) & 1) === 0) {
      const [dx, dz] = [DIR_X[b], DIR_Z[b]];
      return { x: this.cx + 0.5 + dx * (t - 0.5), y, z: this.cz + 0.5 + dz * (t - 0.5), tx: dx, tz: dz };
    }
    // Viertelkreis um die Ecke zwischen den beiden Seiten
    const w = (t * Math.PI) / 2;
    const [c, s] = [Math.cos(w), Math.sin(w)];
    const kx = 0.5 + (DIR_X[a] + DIR_X[b]) / 2;
    const kz = 0.5 + (DIR_Z[a] + DIR_Z[b]) / 2;
    return {
      x: this.cx + kx - (DIR_X[b] * c + DIR_X[a] * s) / 2,
      y,
      z: this.cz + kz - (DIR_Z[b] * c + DIR_Z[a] * s) / 2,
      tx: DIR_X[b] * s - DIR_X[a] * c,
      tz: DIR_Z[b] * s - DIR_Z[a] * c,
    };
  }

  private length(shape: number): number {
    return ((this.a - this.b) & 1) === 1 ? Math.PI / 4 : RAIL_UP[shape] >= 0 ? Math.SQRT2 : 1;
  }

  /** Übernimmt Lage und Drehung; vorn und hinten sind gleich, darum nie eine halbe Drehung. */
  private settle(shape: number): void {
    const p = this.point(this.t, shape);
    [this.x, this.y, this.z] = [p.x, p.y, p.z];
    let d = Math.atan2(-p.tx, -p.tz) - this.yaw;
    d -= Math.PI * Math.round(d / Math.PI);
    this.yaw += d;
    const up = RAIL_UP[shape];
    const climb = up < 0 ? 0 : -Math.sin(this.yaw) * DIR_X[up] - Math.cos(this.yaw) * DIR_Z[up];
    this.tilt = (Math.round(climb) * Math.PI) / 4;
  }

  tick(world: World, input: CartInput): void {
    if (this.onRail) this.tickRail(world, input);
    else this.tickFree(world, input);
  }

  private tickRail(world: World, input: CartInput): void {
    const id = world.getBlock(this.cx, this.cy, this.cz);
    if (!isRail(id)) {
      this.derail(0);
      return this.tickFree(world, input);
    }
    const shape = railShape(id);
    // Die Schiene kann umgestellt worden sein: Austritt neu bestimmen
    const ends = RAIL_ENDS[shape];
    if (!(ends.includes(this.a) && ends.includes(this.b)) && ((this.a - this.b) & 1) === 1) {
      if (ends.includes(this.a)) this.b = ends[0] === this.a ? ends[1] : ends[0];
      else if (ends.includes(this.b)) this.a = ends[0] === this.b ? ends[1] : ends[0];
      else [this.a, this.b] = ends;
    }
    const p = this.point(this.t, shape);
    const up = RAIL_UP[shape];
    if (up === this.b) this.speed -= 0.011;
    else if (up === this.a) this.speed += 0.011;
    // Schub wirkt nur in Fahrtrichtung und nur bis zu einem gemächlichen Tempo
    const push = input.pushX * p.tx + input.pushZ * p.tz;
    if (push && (Math.abs(this.speed) < 0.17 || push * this.speed < 0)) this.speed += push;
    const d = defs[id];
    if (d.kind === 'triebschiene') {
      if (d.state < 6) this.speed = Math.abs(this.speed) < 0.03 ? 0 : this.speed * 0.5;
      else if (Math.abs(this.speed) > 0.008) this.speed += Math.sign(this.speed) * 0.045;
      else {
        // Aus dem Stand: von einem Prellbock weg
        const wall = (dir: number): boolean => collisionBoxes(world.getBlock(this.cx + DIR_X[dir], this.cy, this.cz + DIR_Z[dir]), () => 0, 0, 0, 0).length > 0;
        const [wa, wb] = [wall(this.a), wall(this.b)];
        if (wa !== wb) this.speed = wa ? 0.05 : -0.05;
      }
    }
    this.speed *= input.loaded ? 0.997 : 0.99;
    if (Math.abs(this.speed) < 0.002 && up < 0) this.speed = 0;
    if (this.speed < 0) this.reverse();
    this.speed = Math.min(CART_MAX_SPEED, this.speed);
    this.advance(world, shape);
  }

  private advance(world: World, start: number): void {
    const get = (x: number, y: number, z: number): number => (y < 0 || y > 255 ? 0 : world.getBlockOrUnloaded(x, y, z));
    let shape = start;
    let left = this.speed;
    for (let step = 0; step < 4 && left > 0; step++) {
      const len = this.length(shape);
      if (this.t + left / len < 1) {
        this.t += left / len;
        break;
      }
      left -= (1 - this.t) * len;
      this.t = 1;
      const next = railAhead(get, this.cx, this.cy, this.cz, shape, this.b);
      if (!next) {
        const ny = this.cy + (RAIL_UP[shape] === this.b ? 1 : 0);
        const ahead = get(this.cx + DIR_X[this.b], ny, this.cz + DIR_Z[this.b]);
        if (ahead < 0 || collisionBoxes(ahead, () => 0, 0, 0, 0).length) this.speed = 0;
        else {
          this.settle(shape);
          this.derail(this.speed);
        }
        break;
      }
      const entry = (this.b + 2) & 3;
      [this.cx, this.cy, this.cz] = [next.x, next.y, next.z];
      shape = railShape(next.id);
      const ends = RAIL_ENDS[shape];
      this.a = entry;
      // Kein Anschluss auf dieser Seite: Kreuzung, geradeaus weiter
      this.b = ends[0] === entry ? ends[1] : ends[1] === entry ? ends[0] : (entry + 2) & 3;
      this.t = 0;
    }
    if (this.onRail) this.settle(shape);
  }

  private derail(speed: number): void {
    this.onRail = false;
    this.vx = DIR_X[this.b] * speed;
    this.vz = DIR_Z[this.b] * speed;
    // Über die Kante hinaus, sonst stünde sie sofort wieder auf der letzten Schiene
    this.x += DIR_X[this.b] * (speed > 0 ? 0.02 : 0);
    this.z += DIR_Z[this.b] * (speed > 0 ? 0.02 : 0);
    this.vy = 0;
    this.speed = this.tilt = 0;
  }

  private tickFree(world: World, input: CartInput): void {
    this.vx += input.pushX;
    this.vz += input.pushZ;
    this.vy = (this.vy - 0.04) * 0.98;
    const r = moveBox(world, AABB.fromFeet(this.x, this.y, this.z, CART_HALF_WIDTH, CART_HEIGHT), this.vx, this.vy, this.vz);
    this.x = (r.box.minX + r.box.maxX) / 2;
    this.y = r.box.minY;
    this.z = (r.box.minZ + r.box.maxZ) / 2;
    this.onGround = r.onGround;
    if (r.hitX) this.vx = 0;
    if (r.hitZ) this.vz = 0;
    if (r.hitY) this.vy = 0;
    const drag = this.onGround ? 0.55 : 0.96;
    this.vx *= drag;
    this.vz *= drag;
    this.attach(world);
  }

  /** Tempo als Vektor (Anstossen anderer Loren). */
  velocity(): [number, number] {
    if (!this.onRail) return [this.vx, this.vz];
    const p = this.point(this.t, ((this.a - this.b) & 1) === 1 ? 6 : 0);
    return [p.tx * this.speed, p.tz * this.speed];
  }
}
