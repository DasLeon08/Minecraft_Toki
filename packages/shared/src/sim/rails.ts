/** Schienen in der Simulation: Nachbarn anschliessen, Weichen stellen, Triebschienen mit Strom versorgen. */
import { WORLD_HEIGHT } from '../constants';
import { AIR, defs, RAIL_ENDS } from '../registry/blocks';
import { adaptedShape, isRail, railLink, railShape, switchShape, type RailCell } from '../world/rails';
import { stateOf } from './placement';
import type { Sim } from './Sim';

/** So weit reicht ein Signal entlang der Triebschienen. */
const REACH = 8;

export class Rails {
  constructor(private readonly sim: Sim) {}

  private readonly get = (x: number, y: number, z: number): number => (y < 0 || y >= WORLD_HEIGHT ? AIR : this.sim.world.getBlockOrUnloaded(x, y, z));

  /** Eine Schiene wurde gesetzt oder entfernt. */
  changed(x: number, y: number, z: number, old: number): void {
    const id = this.get(x, y, z);
    if (id < 0 || (!isRail(id) && !isRail(old)) || (old >= 0 && defs[old].base === defs[id].base)) return;
    if (isRail(id))
      for (let d = 0; d < 4; d++) {
        const a = adaptedShape(this.get, x, y, z, d);
        if (a) this.reshape(a.cell, a.shape);
      }
    // Unterbrochene oder verlängerte Triebstrecken neu versorgen
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) if (dx || dz) this.update(x + dx, y + dy, z + dz);
    this.update(x, y, z);
  }

  private reshape(c: RailCell, shape: number): void {
    const d = defs[c.id];
    this.sim.swapState(c.x, c.y, c.z, stateOf(d.base, d.kind === 'schiene' ? shape : shape + (d.state >= 6 ? 6 : 0)));
  }

  /** Signal an dieser Stelle hat sich vielleicht geändert. */
  update(x: number, y: number, z: number): void {
    const id = this.get(x, y, z);
    if (!isRail(id)) return;
    const kind = defs[id].kind;
    if (kind === 'schiene') {
      const shape = switchShape(this.get, x, y, z, this.sim.glimm.signal(x, y, z) > 0);
      if (shape === null || shape === railShape(id)) return;
      this.reshape({ x, y, z, id }, shape);
      this.sim.sound('click', x + 0.5, y + 0.2, z + 0.5, undefined, 0.8);
      return;
    }
    if (kind !== 'triebschiene') return;
    // Zusammenhängende Triebstrecke in beide Richtungen sammeln
    const chain: RailCell[] = [{ x, y, z, id }];
    for (const side of [0, 1]) {
      let cur = chain[side === 0 ? 0 : chain.length - 1];
      let dir = RAIL_ENDS[railShape(id)][side];
      if (side === 1) cur = chain.find((c) => c.x === x && c.y === y && c.z === z)!;
      for (let i = 0; i < REACH * 2; i++) {
        const n = railLink(this.get, cur.x, cur.y, cur.z, railShape(cur.id), dir);
        if (!n || defs[n.id].kind !== 'triebschiene') break;
        if (side === 0) chain.unshift(n);
        else chain.push(n);
        cur = n;
        const back = (dir + 2) & 3;
        const ends = RAIL_ENDS[railShape(n.id)];
        dir = ends[0] === back ? ends[1] : ends[0];
      }
    }
    const powered = chain.map((c) => this.sim.glimm.signal(c.x, c.y, c.z) > 0);
    chain.forEach((c, i) => {
      const on = powered.some((p, j) => p && Math.abs(i - j) <= REACH);
      const s = defs[c.id].state;
      if (on !== s >= 6) this.sim.swapState(c.x, c.y, c.z, stateOf(defs[c.id].base, (s % 6) + (on ? 6 : 0)));
    });
  }
}
