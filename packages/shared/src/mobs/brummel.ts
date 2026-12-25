/**
 * Brummeln: pelzige Hummeln mit leuchtendem Bauch. Bei Tag sammeln sie Blütenstaub, bestäuben Felder und tragen den Rest
 * in ihren Wabenkorb. Sie stechen nie. Welche Blüten sie besuchen, bestimmt, wie der Honig wirkt.
 */
import { AIR, CARROTS, DAISY, defs, EMBER_POPPY, IS_OPAQUE, LAVENDER, LILY_PAD, PUMPKIN_STEM, SAPLINGS, STAR_FLOWER, SUNCUP, WHEAT } from '../registry/blocks';
import { ASH_BLOOM, HIVE, HIVE_FULL } from '../registry/blocksNacht';
import { BOTTLE, HONEY, SHEARS, WAX } from '../registry/items';
import type { HiveEntity } from '../sim/blockEntities';
import { packMeal } from '../sim/cooking';
import { Effect, EFFECTS } from '../sim/effects';
import type { ItemStack } from '../sim/inventory';
import type { PlayerState } from '../sim/PlayerState';
import { growCrop, growSapling } from '../sim/randomTicks';
import type { Sim } from '../sim/Sim';
import type { Mob } from './Mob';
import { MobType } from './registry';

/** Blüte → Wirkung des Honigs (−1 = macht nur satt). */
export const NECTAR = new Map<number, number>([
  [DAISY, -1],
  [SUNCUP, Effect.Eile],
  [STAR_FLOWER, Effect.Sprung],
  [LAVENDER, Effect.Nachtsicht],
  [EMBER_POPPY, Effect.Kraft],
  [ASH_BLOOM, Effect.Feuerschutz],
  [LILY_PAD, Effect.Wasseratmung],
]);
export const isBlossom = (id: number): boolean => NECTAR.has(id);

/** So viele Brummeln passen in einen Korb. */
export const HIVE_ROOM = 3;
const RANGE = 11;
/** Ruhezeit im Korb zwischen zwei Flügen (Ticks). */
const REST = 700;

enum Mode {
  Bummeln = 0,
  Bluete = 1,
  Feld = 2,
  Heim = 3,
}

const awake = (sim: Sim): boolean => !sim.isNight() && sim.weather === 0;
const same = (h: readonly number[] | null, x: number, y: number, z: number): boolean => !!h && h[0] === x && h[1] === y && h[2] === z;

export function hiveAt(sim: Sim, x: number, y: number, z: number): HiveEntity | null {
  if (defs[sim.world.getBlock(x, y, z)]?.kind !== 'wabenkorb') return null;
  const be = sim.ensureBlockEntity(x, y, z, sim.world.getBlock(x, y, z));
  return be?.type === 'wabenkorb' ? be : null;
}

/** Bewohner eines Korbs: die drinnen und die gerade unterwegs sind. */
export function residents(sim: Sim, x: number, y: number, z: number): number {
  let n = hiveAt(sim, x, y, z)?.inside ?? 0;
  for (const m of sim.mobs.list.values()) if (m.def.type === MobType.Brummel && m.dying === 0 && same(m.home, x, y, z)) n++;
  return n;
}

/** Sucht rundum einen passenden Block; von mehreren einen nahen, aber nicht immer denselben. */
function look(sim: Sim, cx: number, cy: number, cz: number, r: number, fits: (id: number) => boolean): [number, number, number] | null {
  let best: [number, number, number] | null = null;
  let near = Infinity;
  const [x0, y0, z0] = [Math.floor(cx), Math.floor(cy), Math.floor(cz)];
  for (let z = z0 - r; z <= z0 + r; z++)
    for (let x = x0 - r; x <= x0 + r; x++) {
      const col = sim.world.getColumn(x >> 4, z >> 4);
      if (!col) continue;
      for (let y = Math.max(1, y0 - 5); y <= y0 + 4; y++) {
        const id = col.getBlock(x & 15, y, z & 15);
        if (!id || !fits(id) || IS_OPAQUE[col.getBlock(x & 15, y + 1, z & 15)]) continue;
        const d = Math.hypot(x - cx, y - cy, z - cz) + sim.random() * 7;
        if (d < near) [near, best] = [d, [x, y, z]];
      }
    }
  return best;
}

const thirsty = (id: number): boolean => (defs[id].kind === 'crop' && ![WHEAT, CARROTS, PUMPKIN_STEM].some((l) => l[l.length - 1] === id)) || SAPLINGS.includes(id);

function steer(sim: Sim, m: Mob, x: number, y: number, z: number, speed: number): number {
  const [dx, dy, dz] = [x - m.x, y - m.y, z - m.z];
  const l = Math.hypot(dx, dy, dz) || 1;
  // Schwer beladen torkelt sie
  const wob = Math.sin((sim.tickCount + m.id * 23) * 0.42) * (m.sheared ? 0.55 : 0.35);
  m.moveX = dx / l + (-dz / l) * wob * 0.6;
  m.moveY = dy / l + wob * 0.5 + (m.hitWall ? 1 : 0);
  m.moveZ = dz / l + (dx / l) * wob * 0.6;
  m.moveSpeed = speed * Math.min(1, l * 1.2);
  if (Math.hypot(dx, dz) > 0.25) m.turnTo(Math.atan2(-dx, -dz), 0.22);
  return l;
}

export function thinkBrummel(sim: Sim, m: Mob): void {
  const s = m.def.speed;
  if (m.home && sim.world.hasColumn(m.home[0] >> 4, m.home[2] >> 4) && !hiveAt(sim, ...m.home)) {
    // Der Korb ist weg: wieder wild
    m.home = null;
    m.persistent = false;
    m.mode = Mode.Bummeln;
  }
  if (sim.tickCount % 60 === m.id % 60 && sim.rand(3) === 0) sim.mobSound('mobIdle', m);
  if (!awake(sim) && m.mode !== Mode.Heim) [m.mode, m.modeTicks] = [Mode.Heim, 0];
  if (m.panic > 0) {
    m.panic--;
    steer(sim, m, m.x + Math.sin(m.id + sim.tickCount * 0.05) * 5, m.y + 2, m.z + Math.cos(m.id + sim.tickCount * 0.05) * 5, s * 1.6);
    return;
  }
  // Wer eine Blüte hinhält, ist gerade spannender als alles andere
  if (awake(sim) && !m.sheared) {
    for (const p of sim.players.values()) {
      if (p.dead || !isBlossom(p.heldId() ?? 0) || Math.hypot(p.x - m.x, p.y + 1 - m.y, p.z - m.z) > 8) continue;
      const a = m.id * 2.1 + sim.tickCount * 0.05;
      steer(sim, m, p.x + Math.cos(a) * 1.7, p.y + 1.5, p.z + Math.sin(a) * 1.7, s);
      m.lookAt(p.x, p.y + 1.4, p.z);
      return;
    }
  }
  m.modeTicks++;
  switch (m.mode) {
    case Mode.Bluete: {
      const l = steer(sim, m, m.goalX, m.goalY, m.goalZ, s);
      if (!isBlossom(sim.world.getBlock(Math.floor(m.goalX), m.special, Math.floor(m.goalZ))) || m.modeTicks > 500) {
        m.mode = Mode.Bummeln;
        return;
      }
      if (l > 0.45) return;
      // Über der Blüte stehen und Staub sammeln
      if (sim.tickCount % 9 === 0) sim.particles('growth', m.x, m.y - 0.15, m.z, 1);
      if (++m.idleTimer < 45) return;
      m.nectar = NECTAR.get(sim.world.getBlock(Math.floor(m.goalX), m.special, Math.floor(m.goalZ))) ?? -1;
      m.sheared = true;
      [m.mode, m.modeTicks, m.special, m.idleTimer] = [Mode.Feld, 0, 0, 0];
      return;
    }
    case Mode.Feld: {
      // Bis zu zwei Pflanzen bestäuben, dann heim
      if (m.special >= 2 || m.modeTicks > 400) {
        if (!m.home) m.sheared = false;
        [m.mode, m.modeTicks] = [m.home ? Mode.Heim : Mode.Bummeln, 0];
        return;
      }
      if (m.modeTicks % 20 === 1 && m.idleTimer === 0) {
        const c = m.home ?? [m.x, m.y, m.z];
        const spot = look(sim, c[0], c[1], c[2], RANGE, thirsty);
        if (spot) [m.goalX, m.goalY, m.goalZ, m.idleTimer] = [spot[0] + 0.5, spot[1] + 0.95, spot[2] + 0.5, 1];
        else if (m.modeTicks > 100) m.special = 2;
      }
      if (m.idleTimer === 0) return void steer(sim, m, m.x + Math.sin(sim.tickCount * 0.07 + m.id) * 3, m.y, m.z + Math.cos(sim.tickCount * 0.07 + m.id) * 3, s * 0.6);
      if (steer(sim, m, m.goalX, m.goalY, m.goalZ, s) > 0.5) return;
      if (++m.idleTimer < 22) return;
      const [x, y, z] = [Math.floor(m.goalX), Math.floor(m.goalY - 0.9), Math.floor(m.goalZ)];
      const grown = SAPLINGS.includes(sim.world.getBlock(x, y, z)) ? sim.random() < 0.3 && growSapling(sim, x, y, z) : growCrop(sim, x, y, z, 1);
      sim.particles('growth', x + 0.5, y + 0.6, z + 0.5, grown ? 12 : 4);
      m.special++;
      m.idleTimer = 0;
      return;
    }
    case Mode.Heim: {
      if (!m.home) {
        // Wilde Brummeln verkriechen sich nachts und bei Regen im Gras
        if (awake(sim)) m.mode = Mode.Bummeln;
        const ground = sim.mobs.surface(Math.floor(m.x), Math.floor(m.z));
        steer(sim, m, m.x, ground + 1.05, m.z, s * 0.5);
        m.sitting = m.y < ground + 1.4;
        if (m.modeTicks > 900 && !awake(sim) && !m.persistent) sim.mobs.list.delete(m.id);
        return;
      }
      const [x, y, z] = m.home;
      const [ox, oz] = front(sim, x, y, z);
      if (steer(sim, m, x + 0.5 + ox * 0.75, y + 0.35, z + 0.5 + oz * 0.75, s) > 0.55 && m.modeTicks < 1200) return;
      const hive = hiveAt(sim, x, y, z);
      if (!hive) return;
      if (m.sheared) deposit(sim, hive, x, y, z, m.nectar);
      hive.inside++;
      hive.rest = REST;
      sim.world.getColumn(x >> 4, z >> 4)!.modified = true;
      sim.mobs.list.delete(m.id);
      return;
    }
    default: {
      m.sitting = false;
      if (m.modeTicks % 24 === 0) {
        const c = m.home ?? [m.x, m.y, m.z];
        const spot = look(sim, c[0], c[1], c[2], RANGE, isBlossom);
        if (spot) {
          [m.goalX, m.goalY, m.goalZ, m.special] = [spot[0] + 0.5, spot[1] + 0.8, spot[2] + 0.5, spot[1]];
          [m.mode, m.modeTicks, m.idleTimer] = [Mode.Bluete, 0, 0];
          return;
        }
        if (m.home && m.modeTicks > 600) return void ([m.mode, m.modeTicks] = [Mode.Heim, 0]);
        const ground = sim.mobs.surface(Math.floor(m.x), Math.floor(m.z));
        [m.goalX, m.goalY, m.goalZ] = [m.x + sim.random() * 8 - 4, ground + 1.5 + sim.random() * 2, m.z + sim.random() * 8 - 4];
      }
      steer(sim, m, m.goalX, m.goalY, m.goalZ, s * 0.7);
    }
  }
}

/** Richtung des Fluglochs. */
function front(sim: Sim, x: number, y: number, z: number): [number, number] {
  const f = Math.floor(defs[sim.world.getBlock(x, y, z)].state / (HIVE_FULL + 1));
  return [[0, 1, 0, -1][f], [-1, 0, 1, 0][f]];
}

function deposit(sim: Sim, hive: HiveEntity, x: number, y: number, z: number, nectar: number): void {
  const d = defs[sim.world.getBlock(x, y, z)];
  const fill = d.state % (HIVE_FULL + 1);
  if (fill < HIVE_FULL) {
    // Für eine Wabe braucht es im Schnitt drei Flüge
    if (sim.random() > 1 / 3) return;
    hive.nectar = [...hive.nectar.slice(-(HIVE_FULL - 1)), nectar];
    sim.swapState(x, y, z, HIVE[d.state + 1]);
    sim.particles('growth', x + 0.5, y + 0.9, z + 0.5, 5);
  } else if (residents(sim, x, y, z) < HIVE_ROOM && sim.random() < 0.35) {
    // Voller Korb und noch Platz: Das Volk wächst
    hive.inside++;
    sim.particles('heart', x + 0.5, y + 1, z + 0.5, 3);
  }
}

/** Welcher Honig steckt im Korb? Die häufigste Blüte entscheidet; sind alle gleich, hält die Wirkung doppelt so lange. */
export function honeyOf(nectar: readonly number[]): ItemStack {
  const count = (e: number): number => nectar.filter((n) => n === e).length;
  const effect = [...nectar].reverse().reduce((best, n) => (n >= 0 && count(n) > (best < 0 ? 0 : count(best)) ? n : best), -1);
  const pure = effect >= 0 && count(effect) === nectar.length && nectar.length === HIVE_FULL;
  return { id: HONEY, count: 1, meal: packMeal({ hunger: 6, effect, ticks: effect < 0 ? 0 : pure ? 2400 : 1200 }) };
}

/** Rechtsklick auf den Wabenkorb: ernten oder nachsehen. */
export function useHive(sim: Sim, p: PlayerState, x: number, y: number, z: number): void {
  const hive = hiveAt(sim, x, y, z);
  if (!hive) return;
  const d = defs[sim.world.getBlock(x, y, z)];
  const fill = d.state % (HIVE_FULL + 1);
  const held = p.heldId();
  const n = residents(sim, x, y, z);
  if (held !== BOTTLE && held !== SHEARS) {
    const who = n === 0 ? 'Der Korb ist leer. Eine Brummel mit einer Blüte füttern, dann zieht sie ein.' : `${n === 1 ? 'Eine Brummel wohnt' : `${n === 2 ? 'Zwei' : 'Drei'} Brummeln wohnen`} hier.`;
    const effect = honeyOf(hive.nectar).meal! >> 5 & 15;
    const what = n && fill ? ` Zu ${Math.round((fill / HIVE_FULL) * 100)} % voll${effect ? `, der Honig schenkt ${EFFECTS[effect - 1].name}` : ''}.` : '';
    return sim.notice(p, who + what);
  }
  if (fill < HIVE_FULL) return sim.notice(p, 'Der Korb ist noch nicht voll. Mehr Blüten in der Nähe helfen.');
  if (held === BOTTLE) {
    p.consumeHeld();
    const rest = p.inventory.add(honeyOf(hive.nectar));
    if (rest) sim.throwItem(p, rest);
  }
  else {
    sim.spawnItem({ id: WAX, count: 2 + sim.rand(2) }, x + 0.5, y + 0.9, z + 0.5);
    p.damageHeldTool();
  }
  hive.nectar = [];
  sim.swapState(x, y, z, HIVE[d.state - fill]);
  sim.world.getColumn(x >> 4, z >> 4)!.modified = true;
  sim.sound(held === BOTTLE ? 'bucket' : 'shear', x + 0.5, y + 0.5, z + 0.5);
  p.dirty = true;
  if (p.sneaking) return sim.goal(p, 'honig');
  // Grob geerntet: Eine Bewohnerin zieht beleidigt aus
  const home = [...sim.mobs.list.values()].find((m) => m.def.type === MobType.Brummel && same(m.home, x, y, z));
  if (!home && !hive.inside) return;
  const m = home ?? sim.mobs.add(MobType.Brummel, x + 0.5, y + 1.2, z + 0.5);
  if (!home) hive.inside--;
  m.home = null;
  m.persistent = false;
  m.panic = 160;
  sim.particles('smoke', x + 0.5, y + 1.1, z + 0.5, 6);
  sim.mobSound('mobHurt', m);
  sim.notice(p, 'Beleidigt zieht eine Brummel aus. Schleichend geerntet hätte sie nichts gemerkt.');
}

/** Füttern mit einer Blüte: Sie sucht sich einen Korb mit freiem Platz. */
export function feedBrummel(sim: Sim, p: PlayerState, m: Mob): void {
  if (!isBlossom(p.heldId() ?? 0)) return;
  p.consumeHeld();
  p.dirty = true;
  sim.particles('heart', m.x, m.y + 0.5, m.z, 4);
  sim.sound('eat', m.x, m.y, m.z);
  if (m.home) return;
  let best: [number, number, number] | null = null;
  let near = 18;
  for (let cz = (m.z - 18) >> 4; cz <= (m.z + 18) >> 4; cz++)
    for (let cx = (m.x - 18) >> 4; cx <= (m.x + 18) >> 4; cx++)
      for (const [i, be] of sim.world.getColumn(cx, cz)?.blockEntities ?? []) {
        if (be.type !== 'wabenkorb') continue;
        const at: [number, number, number] = [cx * 16 + (i & 15), i >> 8, cz * 16 + ((i >> 4) & 15)];
        const d = Math.hypot(at[0] - m.x, at[1] - m.y, at[2] - m.z);
        if (d < near && residents(sim, ...at) < HIVE_ROOM) [near, best] = [d, at];
      }
  if (!best) return sim.notice(p, 'Sie mag dich. Mit einem freien Wabenkorb in der Nähe würde sie einziehen.');
  m.home = best;
  m.persistent = true;
  [m.mode, m.modeTicks] = [Mode.Bummeln, 0];
  sim.goal(p, 'brummel');
  sim.notice(p, 'Sie zieht in den Wabenkorb ein.');
}

/** Wabenkörbe: bei Tag schwärmen die Bewohnerinnen aus. */
export function tickHives(sim: Sim): void {
  if (sim.tickCount % 20 !== 0) return;
  const day = awake(sim);
  for (const col of sim.world.columns.values()) {
    if (!col.blockEntities.size) continue;
    for (const [i, be] of col.blockEntities) {
      if (be.type !== 'wabenkorb' || be.inside <= 0) continue;
      if (be.rest > 0) be.rest -= 20;
      if (!day || be.rest > 0) continue;
      const [x, y, z] = [col.cx * 16 + (i & 15), i >> 8, col.cz * 16 + ((i >> 4) & 15)];
      if (defs[sim.world.getBlock(x, y, z)]?.kind !== 'wabenkorb') continue;
      const [ox, oz] = front(sim, x, y, z);
      const at = [x + 0.5 + ox * 0.8, y + 0.3, z + 0.5 + oz * 0.8] as const;
      if (IS_OPAQUE[sim.world.getBlock(Math.floor(at[0]), y, Math.floor(at[2]))]) continue;
      be.inside--;
      be.rest = 60;
      col.modified = true;
      const m = sim.mobs.add(MobType.Brummel, ...at, { home: [x, y, z], variant: (x * 7 + z * 13 + be.inside) & 3 });
      m.persistent = true;
      m.yaw = Math.atan2(-ox, -oz);
    }
  }
}

/** Der Korb wird abgebaut: Wer drinnen war, fliegt davon. */
export function openHive(sim: Sim, be: HiveEntity, x: number, y: number, z: number): void {
  for (; be.inside > 0; be.inside--) sim.mobs.add(MobType.Brummel, x + 0.5, y + 0.4, z + 0.5, { variant: be.inside & 3 }).panic = 60;
}

/** Wilde Brummeln: bei Tag über Wiesen mit Blüten. */
export function spawnBrummels(sim: Sim): void {
  if (sim.tickCount % 60 !== 0 || !awake(sim)) return;
  for (const p of sim.players.values()) {
    let n = 0;
    for (const m of sim.mobs.list.values()) if (m.def.type === MobType.Brummel && !m.home && Math.hypot(m.x - p.x, m.z - p.z) < 56) n++;
    if (n >= 4) continue;
    const a = sim.random() * Math.PI * 2;
    const r = 12 + sim.random() * 24;
    const [cx, cz] = [Math.floor(p.x + Math.cos(a) * r), Math.floor(p.z + Math.sin(a) * r)];
    for (let i = 0; i < 24; i++) {
      const [x, z] = [cx + sim.rand(13) - 6, cz + sim.rand(13) - 6];
      const y = sim.mobs.surface(x, z) + 1;
      if (y <= 0 || Math.abs(y - p.y) > 16 || !isBlossom(sim.world.getBlock(x, y, z)) || sim.world.getBlock(x, y + 1, z) !== AIR) continue;
      sim.mobs.add(MobType.Brummel, x + 0.5, y + 1.1, z + 0.5, { variant: sim.rand(4) });
      break;
    }
  }
}
