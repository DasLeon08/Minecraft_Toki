/** Lebende Welt: Zufalls-Ticks lassen Pflanzen wachsen, Laub zerfallen und Gras sich ausbreiten. */
import {
  ACACIA_LOG,
  AIR,
  BIRCH_LOG,
  CACTUS,
  CARROTS,
  defs,
  DIRT,
  FARMLAND,
  GRASS,
  IS_OPAQUE,
  isWater,
  WATER,
  JUNGLE_LOG,
  OAK_LOG,
  PUMPKIN,
  PUMPKIN_STEM,
  RANDOM_TICKS,
  REED,
  SAPLINGS,
  SNOWY_GRASS,
  SPRUCE_LOG,
  VINE,
  WHEAT,
} from '../registry/blocks';
import { CANDLE, CLAM, clamState, SEA_PLANT, LEAF_PILE, MAPLE_LEAVES, MAPLE_LOG, MAPLE_SAPLING, STAR_ROCK } from '../registry/blocksNacht';
import { isLeaves } from '../registry/mining';
import { buildTree, SAPLING_TREES } from '../gen/trees';
import { Rng } from '../util/hash';
import { canStay } from './placement';
import { posKey } from './fluids';
import type { Sim } from './Sim';

/** Zufalls-Ticks je Section und Tick. */
const PER_SECTION = 3;
const RADIUS = 6;
const LOGS = new Set<number>([OAK_LOG, BIRCH_LOG, SPRUCE_LOG, ACACIA_LOG, JUNGLE_LOG, ...MAPLE_LOG]);

export function tickRandom(sim: Sim): void {
  const seen = new Set<number>();
  for (const p of sim.players.values()) {
    const pcx = Math.floor(p.x) >> 4;
    const pcz = Math.floor(p.z) >> 4;
    for (let dz = -RADIUS; dz <= RADIUS; dz++)
      for (let dx = -RADIUS; dx <= RADIUS; dx++) {
        const col = sim.world.getColumn(pcx + dx, pcz + dz);
        if (!col) continue;
        const k = (pcx + dx) * 0x200000 + pcz + dz;
        if (seen.has(k)) continue;
        seen.add(k);
        for (let sy = 0; sy < 16; sy++) {
          const s = col.blocks[sy];
          if (!s) continue;
          for (let n = 0; n < PER_SECTION; n++) {
            const i = (sim.random() * 4096) | 0;
            const id = s[i];
            if (RANDOM_TICKS[id]) randomTick(sim, col.cx * 16 + (i & 15), sy * 16 + (i >> 8), col.cz * 16 + ((i >> 4) & 15), id);
          }
        }
      }
  }
}

/** So lange bleibt frisch gehackter Boden sicher Acker, damit man in Ruhe säen kann (Ticks). */
export const TILLED_TICKS = 1800;

function freshlyTilled(sim: Sim, x: number, y: number, z: number): boolean {
  const k = posKey(x, y, z);
  const at = sim.tilled.get(k);
  if (at === undefined) return false;
  if (sim.tickCount - at < TILLED_TICKS) return true;
  sim.tilled.delete(k);
  return false;
}

export function randomTick(sim: Sim, x: number, y: number, z: number, id: number): void {
  const w = sim.world;
  const d = defs[id];
  const lightAbove = (): number => sim.lightAt(x, y + 1, z);
  if (isLeaves(id)) {
    decay(sim, x, y, z, id);
    if (MAPLE_LEAVES.includes(id) && sim.random() < 0.012) dropLeaves(sim, x, y, z);
    return;
  }
  switch (d.kind) {
    case 'crop':
      if (Math.max(sim.lightAt(x, y, z), 0) >= 9 && sim.random() < growthChance(sim, x, y, z)) growCrop(sim, x, y, z, 1);
      return;
    case 'sapling':
      if (lightAbove() >= 9 && sim.random() < 0.14) growSapling(sim, x, y, z);
      return;
    case 'farmland': {
      const wet = nearWater(sim, x, y, z) || sim.isRainingAt(x + 0.5, y + 1, z + 0.5);
      if (wet) {
        if (id !== FARMLAND[1]) sim.setBlock(x, y, z, FARMLAND[1]);
      } else if (id === FARMLAND[1]) sim.setBlock(x, y, z, FARMLAND[0]);
      else if (defs[w.getBlock(x, y + 1, z)]?.kind !== 'crop' && !freshlyTilled(sim, x, y, z)) sim.setBlock(x, y, z, DIRT);
      return;
    }
    case 'meerespflanze': {
      // Wächst bis dicht unter die Oberfläche
      if (sim.random() < 0.16 && sim.lightAt(x, y, z) >= 1 && isOpenWater(sim, x, y + 1, z) && isOpenWater(sim, x, y + 2, z)) sim.setBlock(x, y + 1, z, SEA_PLANT[1]);
      return;
    }
    case 'korallenstein': {
      if (sim.random() > 0.08 || !isOpenWater(sim, x, y + 1, z) || !isOpenWater(sim, x, y + 2, z) || sim.lightAt(x, y + 1, z) < 4) return;
      let near = 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (SEA_PLANT.includes(sim.world.getBlock(x + dx, y + 1, z + dz))) near++;
      if (near < 3) sim.setBlock(x, y + 1, z, SEA_PLANT[4 + defs[id].state]);
      return;
    }
    case 'raetsel':
      sim.riddles.hush(x, y, z);
      return;
    case 'kerze':
      // Im Regen geht sie aus
      if (sim.isRainingAt(x + 0.5, y + 1, z + 0.5)) sim.setBlock(x, y, z, CANDLE[defs[id].state - 3]);
      return;
    case 'loeschkuebel':
      sim.forge.refill(x, y, z);
      return;
    case 'riesenmuschel': {
      const s = defs[id].state;
      // Ein Sandkorn wird mit der Zeit zur Perle; sonst öffnet und schliesst sie sich gemächlich
      if (s >> 1 === 1 && sim.random() < 0.3) sim.setBlock(x, y, z, CLAM[clamState(false, 2)]);
      else if (sim.random() < 0.6) sim.setBlock(x, y, z, CLAM[s ^ 1]);
      return;
    }
    case 'ahornstamm':
      // Der Saft fliesst langsam nach
      if (sim.random() < 0.12) sim.setBlock(x, y, z, MAPLE_LOG[0]);
      return;
    case 'sternenbrocken':
      // Bei Tag kühlen die Brocken aus
      if (!sim.isNight() && sim.random() < 0.5) sim.setBlock(x, y, z, STAR_ROCK[1]);
      return;
    case 'fundstelle':
      // Nach dem Sturm trägt der Wind die Verwehungen wieder ab
      if (sim.sky.now.storm === 0 && sim.random() < 0.2) sim.setBlock(x, y, z, AIR);
      return;
    case 'ranke': {
      const under = w.getBlock(x, y - 1, z);
      const tip = (d.state & 1) === 1;
      if (!tip && defs[under]?.kind !== 'ranke') sim.setBlock(x, y, z, VINE[d.state + 1]);
      else if (tip && under === AIR && w.getBlock(x, y - 2, z) === AIR && sim.random() < 0.08) {
        sim.setBlock(x, y, z, VINE[d.state - 1]);
        sim.setBlock(x, y - 1, z, VINE[1]);
      } else if (d.state < 2 && sim.random() < 0.06) sim.setBlock(x, y, z, VINE[d.state + 2]);
      return;
    }
    default:
      break;
  }
  if (id === GRASS || id === SNOWY_GRASS) {
    const above = w.getBlock(x, y + 1, z);
    if (IS_OPAQUE[above] || isWater(above)) {
      sim.setBlock(x, y, z, DIRT);
      return;
    }
    if (lightAbove() < 9) return;
    for (let i = 0; i < 2; i++) {
      const nx = x + sim.rand(3) - 1;
      const ny = y + sim.rand(4) - 2;
      const nz = z + sim.rand(3) - 1;
      if (w.getBlock(nx, ny, nz) !== DIRT) continue;
      const a = w.getBlock(nx, ny + 1, nz);
      if (!IS_OPAQUE[a] && !isWater(a) && sim.lightAt(nx, ny + 1, nz) >= 4) sim.setBlock(nx, ny, nz, id);
    }
    return;
  }
  if (id === CACTUS || id === REED) {
    if (w.getBlock(x, y + 1, z) !== AIR) return;
    let h = 1;
    while (w.getBlock(x, y - h, z) === id) h++;
    if (h < 3 && sim.random() < 0.12) sim.setBlock(x, y + 1, z, id);
  }
}

function nearWater(sim: Sim, x: number, y: number, z: number): boolean {
  for (let dy = 0; dy <= 1; dy++) for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) if (isWater(sim.world.getBlock(x + dx, y + dy, z + dz))) return true;
  return false;
}

/** Feuchter Acker und gemischte Reihen lassen Pflanzen schneller wachsen. */
function growthChance(sim: Sim, x: number, y: number, z: number): number {
  let f = 0;
  for (let dz = -1; dz <= 1; dz++)
    for (let dx = -1; dx <= 1; dx++) {
      const g = sim.world.getBlock(x + dx, y - 1, z + dz);
      const v = g === FARMLAND[1] ? 3 : g === FARMLAND[0] ? 1 : 0;
      f += dx === 0 && dz === 0 ? v : v / 4;
    }
  return Math.min(1, f / 14);
}

/** Lässt eine Feldfrucht um `steps` Stufen wachsen. */
export function growCrop(sim: Sim, x: number, y: number, z: number, steps: number): boolean {
  const id = sim.world.getBlock(x, y, z);
  const d = defs[id];
  if (d.kind !== 'crop') return false;
  const list = d.base === WHEAT[0] ? WHEAT : d.base === CARROTS[0] ? CARROTS : PUMPKIN_STEM;
  const max = list.length - 1;
  if (d.state < max) {
    sim.setBlock(x, y, z, list[Math.min(max, d.state + steps)]);
    return true;
  }
  if (list !== PUMPKIN_STEM) return false;
  // Reife Ranke: Kürbis auf freiem Nachbarfeld
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  for (const [dx, dz] of dirs) if (sim.world.getBlock(x + dx, y, z + dz) === PUMPKIN) return false;
  const [dx, dz] = dirs[sim.rand(4)];
  const ground = sim.world.getBlock(x + dx, y - 1, z + dz);
  if (sim.world.getBlock(x + dx, y, z + dz) === AIR && (ground === DIRT || ground === GRASS || FARMLAND.includes(ground))) {
    sim.setBlock(x + dx, y, z + dz, PUMPKIN);
    return true;
  }
  return false;
}

/** Lässt aus einem Setzling einen Baum wachsen, wenn genug Platz ist. */
export function growSapling(sim: Sim, x: number, y: number, z: number): boolean {
  const w = sim.world;
  const maple = w.getBlock(x, y, z) === MAPLE_SAPLING;
  const i = SAPLINGS.indexOf(w.getBlock(x, y, z));
  if (i < 0 && !maple) return false;
  for (let h = 1; h < 6; h++) {
    const a = w.getBlock(x, y + h, z);
    if (a !== AIR && !isLeaves(a)) return false;
  }
  const kind = maple ? 'maple' : i === 0 && sim.random() < 0.12 ? 'bigoak' : SAPLING_TREES[i];
  const cells: [number, number, number, number, boolean][] = [];
  buildTree(kind, new Rng((sim.random() * 0xffffffff) >>> 0), (dx, dy, dz, id, log) => cells.push([x + dx, y + dy, z + dz, id, log]));
  sim.setBlock(x, y, z, AIR);
  for (const log of [false, true])
    for (const [bx, by, bz, id, isLog] of cells) {
      if (isLog !== log || by >= 255) continue;
      const cur = w.getBlock(bx, by, bz);
      if (cur === AIR || isLeaves(cur) || (defs[cur].replaceable && !isWater(cur))) sim.setBlock(bx, by, bz, id);
    }
  if (w.getBlock(x, y - 1, z) === GRASS) sim.setBlock(x, y - 1, z, DIRT);
  return true;
}

/** Freies stehendes Wasser (keine Pflanze). */
const isOpenWater = (sim: Sim, x: number, y: number, z: number): boolean => sim.world.getBlock(x, y, z) === WATER;

/** Unter Ahornen sammelt sich mit der Zeit Laub an. */
function dropLeaves(sim: Sim, x: number, y: number, z: number): void {
  const w = sim.world;
  for (let d = 1; d < 14; d++) {
    const id = w.getBlockOrUnloaded(x, y - d, z);
    if (id < 0 || isWater(id)) return;
    if (id === AIR || isLeaves(id)) continue;
    if (IS_OPAQUE[id] && w.getBlock(x, y - d + 1, z) === AIR) {
      // Nicht überall: höchstens jedes dritte Feld in der Umgebung
      let near = 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (w.getBlock(x + dx, y - d + 1, z + dz) === LEAF_PILE) near++;
      if (near < 3) sim.setBlock(x, y - d + 1, z, LEAF_PILE);
    }
    return;
  }
}

/** Laub ohne Verbindung zu einem Stamm (bis 6 Blöcke) zerfällt. */
function decay(sim: Sim, x: number, y: number, z: number, id: number): void {
  const w = sim.world;
  const seen = new Set<number>();
  const queue: [number, number, number, number][] = [[x, y, z, 0]];
  const k = (a: number, b: number, c: number): number => (((a - x + 8) * 32 + (b - y + 8)) * 32 + (c - z + 8)) | 0;
  seen.add(k(x, y, z));
  while (queue.length) {
    const [a, b, c, d] = queue.shift()!;
    if (d >= 6) continue;
    for (const [dx, dy, dz] of [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
    ]) {
      const nx = a + dx;
      const ny = b + dy;
      const nz = c + dz;
      const kk = k(nx, ny, nz);
      if (seen.has(kk)) continue;
      seen.add(kk);
      const n = w.getBlockOrUnloaded(nx, ny, nz);
      if (n < 0 || LOGS.has(n)) return; // Stamm gefunden (oder Rand der geladenen Welt)
      if (isLeaves(n)) queue.push([nx, ny, nz, d + 1]);
    }
  }
  sim.breakNaturally(x, y, z, id);
}

/** Kompost auf Gras: lässt ringsum Gras und Blumen spriessen. */
export function fertilizeGrass(sim: Sim, x: number, y: number, z: number, plants: number[]): void {
  for (let i = 0; i < 24; i++) {
    const nx = x + sim.rand(7) - 3;
    const nz = z + sim.rand(7) - 3;
    for (let dy = 1; dy >= -1; dy--) {
      if (sim.world.getBlock(nx, y + dy, nz) !== GRASS || sim.world.getBlock(nx, y + dy + 1, nz) !== AIR) continue;
      const id = sim.random() < 0.82 ? plants[0] : plants[1 + sim.rand(plants.length - 1)];
      if (canStay((a, b, c) => sim.world.getBlock(a, b, c), nx, y + dy + 1, nz, id)) sim.setBlock(nx, y + dy + 1, nz, id);
      break;
    }
  }
}
