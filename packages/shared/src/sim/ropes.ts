/** Seile: abrollen, Haken werfen, Seilrollen verbinden und daran losfahren. */
import { AIR, defs, FLUID_KIND, IS_OPAQUE } from '../registry/blocks';
import { ROPE } from '../registry/blocksNacht';
import { ropeBlocked, ropeEnd, ZIP_MAX, ZIP_MIN, type Point } from '../physics/zip';
import type { RayHit } from '../world/raycast';
import { canStay, facingOf } from './placement';
import type { PlayerState } from './PlayerState';
import type { Sim } from './Sim';

/** Höchstens so lang wird ein hängendes Seil (Blöcke). */
export const ROPE_LENGTH = 48;
/** Verbindungen je Rolle. */
const MAX_LINKS = 4;
/** Ein Seil reicht für so viele Blöcke gespannte Strecke. */
const BLOCKS_PER_ROPE = 3;

export const ropeCost = (length: number): number => Math.max(1, Math.ceil(length / BLOCKS_PER_ROPE));
const same = (a: Point, b: Point): boolean => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

interface Unrolling {
  x: number;
  y: number;
  z: number;
  owner: number;
  left: number;
}

export class Ropes {
  private readonly active: Unrolling[] = [];

  constructor(private readonly sim: Sim) {}

  private free(x: number, y: number, z: number): boolean {
    const id = this.sim.world.getBlockOrUnloaded(x, y, z);
    return id >= 0 && y > 0 && defs[id].replaceable && !FLUID_KIND[id];
  }

  /** Das Seil bei (x, y, z) rollt sich weiter nach unten ab, solange Vorrat und Platz reichen. */
  unroll(p: PlayerState, x: number, y: number, z: number): void {
    let up = 0;
    while (defs[this.sim.world.getBlock(x, y + up + 1, z)]?.kind === 'seil' && up < ROPE_LENGTH) up++;
    this.active.push({ x, y, z, owner: p.id, left: ROPE_LENGTH - up - 1 });
  }

  tick(): void {
    const { sim } = this;
    if (sim.tickCount % 2) return;
    for (let i = this.active.length - 1; i >= 0; i--) {
      const a = this.active[i];
      const p = sim.players.get(a.owner);
      const here = sim.world.getBlock(a.x, a.y, a.z);
      const go = p && defs[here]?.kind === 'seil' && a.left > 0 && this.free(a.x, a.y - 1, a.z);
      if (go && (p.mode === 'creative' || p.inventory.count(ROPE[0]) > 0)) {
        if (p.mode !== 'creative') {
          p.inventory.take(ROPE[0], 1);
          p.dirty = true;
        }
        if (here === ROPE[6]) sim.swapState(a.x, a.y, a.z, ROPE[5]);
        a.y--;
        a.left--;
        sim.setBlock(a.x, a.y, a.z, ROPE[6]);
        if (a.left % 3 === 0) sim.sound('place', a.x + 0.5, a.y + 0.5, a.z + 0.5, ROPE[0]);
        continue;
      }
      if (go) {
        let deep = 0;
        while (deep < 6 && this.free(a.x, a.y - 1 - deep, a.z)) deep++;
        if (deep > 2) sim.notice(p, 'Mehr Seil hast du nicht dabei. Es reicht nicht ganz bis zum Boden.');
      }
      this.active.splice(i, 1);
    }
    // Losgelassen oder zu weit weg: Das angefangene Seil rutscht zurück
    if (sim.tickCount % 10 === 0)
      for (const p of sim.players.values()) {
        const f = p.ropeFrom;
        if (f && (p.dead || p.heldId() !== ROPE[0] || Math.hypot(p.x - f[0], p.y - f[1], p.z - f[2]) > ZIP_MAX + 8 || defs[sim.world.getBlock(...f)]?.kind !== 'seilrolle')) this.begin(p, null);
      }
  }

  // --- Wurfhaken -----------------------------------------------------------

  /** Ein geworfener Haken trifft: an der Wand, an der Decke oder an der nächsten Kante hängt das Seil. */
  catch(owner: number, h: RayHit, vx: number, vz: number): boolean {
    const { sim } = this;
    const p = sim.players.get(owner);
    if (!p) return false;
    const hang = (x: number, y: number, z: number, state: number): boolean => {
      if (!this.free(x, y, z) || !canStay((a, b, c) => sim.world.getBlock(a, b, c), x, y, z, ROPE[state])) return false;
      sim.setBlock(x, y, z, ROPE[state]);
      sim.sound('arrowHit', x + 0.5, y + 0.7, z + 0.5, h.id);
      this.unroll(p, x, y, z);
      sim.goal(p, 'seil');
      return true;
    };
    if (h.ny < 0) return hang(h.x, h.y - 1, h.z, 4);
    if (h.ny === 0) return hang(h.x + h.nx, h.y, h.z + h.nz, facingOf(h.nx, h.nz));
    // Oben gelandet: zurück zur Kante, über die der Haken geflogen kam
    const [dx, dz] = Math.abs(vx) > Math.abs(vz) ? [-Math.sign(vx), 0] : [0, -Math.sign(vz)];
    for (let i = 0; i < 4; i++) {
      const [x, z] = [h.x + dx * i, h.z + dz * i];
      if (!IS_OPAQUE[sim.world.getBlock(x, h.y, z)]) return false;
      if (this.free(x + dx, h.y, z + dz)) return hang(x + dx, h.y, z + dz, facingOf(dx, dz));
    }
    return false;
  }

  // --- Seilrollen ----------------------------------------------------------

  private links(at: Point): [number, number, number][] | null {
    const be = this.sim.getBlockEntity(at[0], at[1], at[2]);
    return be?.type === 'seilrolle' ? be.links : null;
  }

  private end(at: Point): Point {
    return ropeEnd(this.sim.world.getBlock(at[0], at[1], at[2]), at[0], at[1], at[2]);
  }

  private save(at: Point): void {
    const { sim } = this;
    const col = sim.world.getColumn(at[0] >> 4, at[2] >> 4);
    if (col) col.modified = true;
    sim.emit({ t: 'links', x: at[0], y: at[1], z: at[2], links: this.links(at) ?? [] });
  }

  private begin(p: PlayerState, at: Point | null): void {
    p.ropeFrom = at ? [at[0], at[1], at[2]] : null;
    this.sim.emit({ t: 'ropeFrom', at: p.ropeFrom }, p.id);
  }

  /** Rechtsklick auf eine Rolle: mit Seil verbinden, sonst losfahren. */
  use(p: PlayerState, x: number, y: number, z: number): void {
    const { sim } = this;
    const at: Point = [x, y, z];
    sim.ensureBlockEntity(x, y, z, sim.world.getBlock(x, y, z));
    if (p.heldId() === ROPE[0]) {
      if (!p.ropeFrom) {
        this.begin(p, at);
        sim.sound('bow', x + 0.5, y + 0.5, z + 0.5);
        sim.notice(p, 'Seil festgemacht. Klicke jetzt die zweite Seilrolle an.');
      } else if (same(p.ropeFrom, at)) this.begin(p, null);
      else this.connect(p, p.ropeFrom, at);
      return;
    }
    this.depart(p, at);
  }

  private connect(p: PlayerState, a: Point, b: Point): void {
    const { sim } = this;
    const [la, lb] = [this.links(a), this.links(b)];
    if (!la || !lb) return this.begin(p, null);
    const [ea, eb] = [this.end(a), this.end(b)];
    const length = Math.hypot(ea[0] - eb[0], ea[1] - eb[1], ea[2] - eb[2]);
    const cost = ropeCost(length);
    if (la.some((l) => same(l, b))) return sim.notice(p, 'Diese beiden Rollen sind schon verbunden.');
    if (length < ZIP_MIN) return sim.notice(p, 'Die Rollen stehen zu nah beieinander.');
    if (length > ZIP_MAX) return sim.notice(p, `Zu weit: ${Math.round(length)} Blöcke. Ein Seil hält höchstens ${ZIP_MAX}.`);
    if (la.length >= MAX_LINKS || lb.length >= MAX_LINKS) return sim.notice(p, 'An dieser Rolle ist kein Platz mehr für ein weiteres Seil.');
    const wall = ropeBlocked(sim.world, ea, eb);
    if (wall) return sim.notice(p, `Etwas ist im Weg: ${defs[sim.world.getBlock(wall[0], wall[1], wall[2])].name}.`);
    if (p.mode !== 'creative') {
      const have = p.inventory.count(ROPE[0]);
      if (have < cost) return sim.notice(p, `Dafür brauchst du ${cost} Seile, du hast ${have}.`);
      p.inventory.take(ROPE[0], cost);
      p.dirty = true;
    }
    la.push([b[0], b[1], b[2]]);
    lb.push([a[0], a[1], a[2]]);
    this.save(a);
    this.save(b);
    this.begin(p, null);
    sim.sound('shield', eb[0], eb[1], eb[2]);
    const drop = Math.abs(ea[1] - eb[1]) / length;
    sim.notice(p, drop < 0.06 ? 'Das Seil ist gespannt. Es ist fast eben: Zieh dich mit der Vorwärtstaste hinüber.' : 'Das Seil ist gespannt. Klicke die obere Rolle mit leerer Hand an, um loszurutschen.');
  }

  /** Fährt am Seil los, das am ehesten in Blickrichtung führt. */
  private depart(p: PlayerState, at: Point): void {
    const { sim } = this;
    const links = this.links(at) ?? [];
    // Rollen, die es nicht mehr gibt, austragen
    const alive = links.filter((l) => !sim.world.hasColumn(l[0] >> 4, l[2] >> 4) || defs[sim.world.getBlock(...l)]?.kind === 'seilrolle');
    if (alive.length < links.length) {
      links.splice(0, links.length, ...alive);
      this.save(at);
    }
    if (!links.length) return sim.notice(p, 'Hier hängt noch kein Seil. Nimm eines in die Hand und klicke nacheinander zwei Seilrollen an.');
    if (p.vehicle) return;
    const look = (l: Point): number => ((l[0] - at[0]) * -Math.sin(p.yaw) + (l[2] - at[2]) * -Math.cos(p.yaw)) / (Math.hypot(l[0] - at[0], l[2] - at[2]) || 1);
    const to = [...links].sort((a, b) => look(b) - look(a))[0];
    sim.emit({ t: 'zip', at: [...at], to: [...to], from: [...this.end(at)], end: sim.world.hasColumn(to[0] >> 4, to[2] >> 4) ? [...this.end(to)] : [to[0] + 0.5, to[1] + 0.5, to[2] + 0.5] }, p.id);
    sim.sound('roll', at[0] + 0.5, at[1] + 0.5, at[2] + 0.5);
  }

  /** Eine Rolle verschwindet: Verbindungen lösen, das Seil fällt herunter. */
  removed(x: number, y: number, z: number, links: readonly Point[]): void {
    const { sim } = this;
    const at: Point = [x, y, z];
    let rope = 0;
    for (const l of links) {
      rope += ropeCost(Math.hypot(l[0] - x, l[1] - y, l[2] - z));
      const other = this.links(l);
      const i = other?.findIndex((o) => same(o, at)) ?? -1;
      if (other && i >= 0) {
        other.splice(i, 1);
        this.save(l);
      }
    }
    if (rope && !sim.dropless) for (let left = rope; left > 0; left -= 64) sim.spawnItem({ id: ROPE[0], count: Math.min(64, left) }, x + 0.5, y + 0.3, z + 0.5);
  }

  /** Seil mitten durchgeschnitten: Der obere Teil bekommt wieder ein Ende. */
  cut(x: number, y: number, z: number): void {
    const { world } = this.sim;
    if (world.getBlock(x, y, z) === AIR && world.getBlock(x, y + 1, z) === ROPE[5]) this.sim.swapState(x, y + 1, z, ROPE[6]);
  }
}
