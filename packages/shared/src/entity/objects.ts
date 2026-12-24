/** Bewegte Objekte ohne eigene KI: Pfeile, Dornen, fallende Blöcke, Sporenwolken, Eier, Sprengfässer. */

export enum ObjKind {
  Arrow = 0,
  Thorn = 1,
  Falling = 2,
  Cloud = 3,
  Egg = 4,
  Barrel = 5,
  /** Schwimmer einer Angel. */
  Bobber = 6,
  /** Geworfener Haken eines Kletterseils. */
  Hook = 7,
  /** Glutbrocken des Schlackenkolosses. */
  Ember = 8,
}

/** [id, art, x, y, z, vx, vy, vz, daten] – `daten` = Block-ID, Restzeit bzw. Spieler-ID (Schwimmer). */
export type ObjectSnapshot = [number, number, number, number, number, number, number, number, number];

export class ObjectEntity {
  vx = 0;
  vy = 0;
  vz = 0;
  age = 0;
  /** Block-ID (fallend), Zündzeit (Fass), Radius × 10 (Wolke). */
  data = 0;
  damage = 0;
  /** Spieler-ID (> 0) oder Kreatur (−id). */
  owner = 0;
  critical = false;
  fire = false;
  punch = 0;
  stuck = false;
  /** Darf wieder aufgesammelt werden. */
  pickup = false;
  dead = false;

  constructor(
    readonly id: number,
    readonly kind: ObjKind,
    public x: number,
    public y: number,
    public z: number,
  ) {}

  snapshot(): ObjectSnapshot {
    const r = (v: number): number => Math.round(v * 100) / 100;
    return [this.id, this.kind, r(this.x), r(this.y), r(this.z), r(this.vx), r(this.vy), r(this.vz), this.kind === ObjKind.Bobber || this.kind === ObjKind.Hook ? this.owner : this.data];
  }
}
