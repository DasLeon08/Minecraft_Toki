/**
 * Glutschmiede und Schlackenkoloss. Glühend prallt alles an ihm ab. Erst wenn er plötzlich abkühlt (Löschkübel,
 * Wasser), wird seine Hülle spröde wie falsch gehärteter Stahl, und Treffer schlagen durch.
 */
import type { Mob } from '../mobs/Mob';
import { MobType } from '../mobs/registry';
import { AIR, isWater } from '../registry/blocks';
import { EMBER_STONE, FORGE_HEARTH, QUENCH_BUCKET } from '../registry/blocksNacht';
import { keyPos, posKey } from './fluids';
import type { PlayerState } from './PlayerState';
import type { Sim } from './Sim';

/** So viele Glutsteine entfachen die Esse. */
export const HEARTH_FUEL = 3;
/** Lage der vier Löschkübel, gemessen von der Esse. */
export const BUCKET_SPOTS: readonly (readonly [number, number, number])[] = [[7, 4, 0], [0, 4, 7], [-7, 4, 0], [0, 4, -7]];
/** So weit reicht der Schwall eines Kübels. */
export const SPLASH = 3.4;
/** Ticks, bis ein Kübel wieder voll ist, und so lange bleibt die Hülle spröde. */
const REFILL = 300;
export const BRITTLE = 150;
/** Weiter entfernt er sich nie von der Esse. */
const LEASH = 11.5;
const RING_SPEED = 0.55;

enum Mode {
  Stalk = 0,
  Rise = 1,
  Slam = 2,
  Hurl = 3,
  Charge = 4,
  Dazed = 5,
  Brittle = 6,
}

interface Ring {
  x: number;
  y: number;
  z: number;
  r: number;
  mob: Mob;
  hit: Set<number>;
}

const isColossus = (m: Mob): boolean => m.def.type === MobType.Schlackenkoloss;

export class Forge {
  /** Gekippte Kübel → Tick, an dem sie wieder voll sind. */
  private readonly empty = new Map<number, number>();
  private readonly rings: Ring[] = [];
  private readonly shown = new Set<number>();
  private hint = -1000;

  constructor(private readonly sim: Sim) {}

  // -------------------------------------------------------------------------
  // Esse und Kübel
  // -------------------------------------------------------------------------

  private colossusOf(x: number, y: number, z: number): Mob | null {
    for (const m of this.sim.mobs.list.values()) if (isColossus(m) && m.home && m.home[0] === x && m.home[1] === y && m.home[2] === z) return m;
    return null;
  }

  useHearth(p: PlayerState, x: number, y: number, z: number, state: number): void {
    const { sim } = this;
    if (sim.rules.difficulty === 0) return sim.notice(p, 'Auf «Friedlich» bleibt die Esse kalt.');
    if (state >= HEARTH_FUEL) {
      if (this.colossusOf(x, y, z)) return;
      // Der Kampf wurde unterbrochen: Ein Glutstein genügt, um neu anzufachen
      state = HEARTH_FUEL - 1;
      sim.setBlock(x, y, z, FORGE_HEARTH[state]);
    }
    if (p.heldId() !== EMBER_STONE) {
      const left = HEARTH_FUEL - state;
      return sim.notice(p, state === 0 ? `Die Esse ist kalt. ${HEARTH_FUEL} Glutsteine könnten sie entfachen.` : `Es knistert. Noch ${left === 1 ? 'ein Glutstein' : `${left} Glutsteine`}.`);
    }
    p.consumeHeld();
    sim.setBlock(x, y, z, FORGE_HEARTH[state + 1]);
    sim.sound('fizz', x + 0.5, y + 1, z + 0.5);
    sim.particles('flame', x + 0.5, y + 1, z + 0.5, 16);
    if (state + 1 < HEARTH_FUEL) return;
    for (const [dx, dy, dz] of BUCKET_SPOTS) this.fill(x + dx, y + dy, z + dz);
    sim.mobs.add(MobType.Schlackenkoloss, x + 0.5, y + 1, z + 0.5, { home: [x, y, z], mode: Mode.Rise, modeTicks: 60 });
    sim.sound('stomp', x + 0.5, y + 1, z + 0.5);
    sim.particles('explosion', x + 0.5, y + 1.5, z + 0.5, 30);
    for (const q of sim.players.values()) if (Math.hypot(q.x - x, q.z - z) < 40) sim.notice(q, 'Der Schlackenkoloss erhebt sich! Locke ihn unter einen Löschkübel.');
  }

  /** Kippt einen Löschkübel. */
  useBucket(p: PlayerState, x: number, y: number, z: number, state: number): void {
    const { sim } = this;
    if (state === 1) return sim.notice(p, 'Der Kübel ist leer. Er läuft langsam wieder voll.');
    sim.setBlock(x, y, z, QUENCH_BUCKET[1]);
    this.empty.set(posKey(x, y, z), sim.tickCount + REFILL);
    const [cx, cz] = [x + 0.5, z + 0.5];
    sim.sound('bucket', cx, y, cz);
    sim.particles('splash', cx, y, cz, 40);
    let ground = y;
    while (ground > y - 9 && sim.world.getBlock(x, ground - 1, z) === AIR) ground--;
    sim.particles('steam', cx, ground + 0.4, cz, 14);
    for (const q of sim.players.values()) if (Math.hypot(q.x - cx, q.z - cz) < SPLASH && q.y <= y) q.fire = 0;
    for (const m of sim.mobs.list.values()) {
      if (m.dying > 0 || Math.hypot(m.x - cx, m.z - cz) > SPLASH + m.halfWidth || m.y > y) continue;
      m.fire = 0;
      if (isColossus(m)) this.quench(m);
    }
  }

  private fill(x: number, y: number, z: number): void {
    const id = this.sim.world.getBlockOrUnloaded(x, y, z);
    this.empty.delete(posKey(x, y, z));
    if (id === QUENCH_BUCKET[1]) this.sim.setBlock(x, y, z, QUENCH_BUCKET[0]);
  }

  tick(): void {
    const { sim } = this;
    for (const [k, due] of this.empty) {
      if (sim.tickCount < due) continue;
      const at = keyPos(k);
      if (sim.world.hasColumn(at[0] >> 4, at[2] >> 4)) this.fill(...at);
      else this.empty.delete(k);
    }
    for (let i = this.rings.length - 1; i >= 0; i--) if (this.tickRing(this.rings[i])) this.rings.splice(i, 1);
    if (sim.tickCount % 5 === 0) this.report();
  }

  /** Zufallstick: Nach dem Laden einer Welt weiss niemand mehr, wann der Kübel gekippt wurde. */
  refill(x: number, y: number, z: number): void {
    if (!this.empty.has(posKey(x, y, z))) this.fill(x, y, z);
  }

  // -------------------------------------------------------------------------
  // Schlackenkoloss
  // -------------------------------------------------------------------------

  brittle(m: Mob): boolean {
    return m.mode === Mode.Brittle;
  }

  /** Kälteschock: Die Hülle reisst auf. */
  quench(m: Mob): void {
    if (m.mode === Mode.Brittle || m.mode === Mode.Rise) return;
    const { sim } = this;
    m.mode = Mode.Brittle;
    m.modeTicks = BRITTLE;
    m.angry = 0;
    m.vx = m.vz = 0;
    sim.sound('fizz', m.x, m.y + 2, m.z);
    sim.mobSound('mobHurt', m);
    sim.particles('steam', m.x, m.y + 1.4, m.z, 30);
    for (const p of sim.players.values()) if (Math.hypot(p.x - m.x, p.z - m.z) < 40) sim.notice(p, 'Abgeschreckt! Seine Hülle ist spröde, schlag zu!');
  }

  /** Mitgebrachtes Wasser verdampft an ihm: Ein Eimer hilft genau einmal. */
  private boil(m: Mob): void {
    const { sim } = this;
    const [bx, by, bz] = [Math.floor(m.x), Math.floor(m.y), Math.floor(m.z)];
    for (let y = by - 1; y <= by + 2; y++)
      for (let z = bz - 2; z <= bz + 2; z++)
        for (let x = bx - 2; x <= bx + 2; x++) {
          const id = sim.world.getBlock(x, y, z);
          if (!isWater(id)) continue;
          sim.setBlock(x, y, z, AIR);
          sim.particles('steam', x + 0.5, y + 0.4, z + 0.5, 2);
        }
  }

  /** Treffer auf die glühende Hülle prallen ab. */
  deflects(m: Mob, by: PlayerState | null): boolean {
    if (m.mode === Mode.Brittle) return false;
    const { sim } = this;
    sim.sound('anvil', m.x, m.y + 1.6, m.z);
    sim.particles('flame', m.x, m.y + 1.8, m.z, 4);
    if (by && sim.tickCount - this.hint > 120) {
      this.hint = sim.tickCount;
      sim.notice(by, 'Die glühende Schlacke gibt nicht nach. Er muss abkühlen, und zwar schlagartig!');
    }
    return true;
  }

  /** Bei zwei und einem Drittel seiner Kraft lodert er auf: schneller, mehr Glutbrocken. */
  wounded(m: Mob): void {
    const stage = m.health < m.def.health / 3 ? 2 : m.health < (m.def.health * 2) / 3 ? 1 : 0;
    if (stage <= m.variant || m.health <= 0) return;
    m.variant = stage;
    this.flare(m);
  }

  defeated(m: Mob): void {
    const { sim } = this;
    const [x, y, z] = m.home ?? [m.x, m.y, m.z];
    if (FORGE_HEARTH.includes(sim.world.getBlockOrUnloaded(x, y, z))) sim.setBlock(x, y, z, FORGE_HEARTH[0]);
    for (const p of sim.players.values()) if (Math.hypot(p.x - x, p.z - z) < 40) sim.goal(p, 'koloss');
    sim.particles('explosion', m.x, m.y + 1.6, m.z, 40);
    sim.sound('levelUp', m.x, m.y, m.z);
  }

  /** Die Hülle glüht wieder auf und wirft alle in der Nähe zurück. */
  private flare(m: Mob): void {
    const { sim } = this;
    sim.sound('burst', m.x, m.y, m.z);
    sim.particles('flame', m.x, m.y + 1.6, m.z, 50);
    for (const p of this.foes(m)) {
      const [dx, dz] = [p.x - m.x, p.z - m.z];
      const l = Math.hypot(dx, dz) || 1;
      if (l < 5) sim.emit({ t: 'push', vx: (dx / l) * 0.75, vy: 0.34, vz: (dz / l) * 0.75 }, p.id);
    }
    this.calm(m, 24);
  }

  private calm(m: Mob, pause: number): void {
    m.mode = Mode.Stalk;
    m.modeTicks = pause;
    m.special = 0;
  }

  private foes(m: Mob): PlayerState[] {
    const [hx, , hz] = m.home!;
    return [...this.sim.players.values()].filter((p) => !p.dead && p.mode !== 'creative' && Math.hypot(p.x - hx, p.z - hz) < 40);
  }

  private walk(m: Mob, x: number, z: number, speed: number, turn = 0.16): void {
    const [dx, dz] = [x - m.x, z - m.z];
    const l = Math.hypot(dx, dz);
    if (l < 0.05) return;
    m.turnTo(Math.atan2(-dx, -dz), turn);
    m.moveX = dx / l;
    m.moveZ = dz / l;
    m.moveSpeed = speed * Math.min(1, l);
  }

  think(m: Mob): void {
    const { sim } = this;
    m.moveSpeed = 0;
    if (!m.home) return void sim.mobs.list.delete(m.id);
    const [hx, hy, hz] = [m.home[0] + 0.5, m.home[1], m.home[2] + 0.5];
    if (![...sim.players.values()].some((p) => !p.dead && Math.hypot(p.x - hx, p.z - hz) < 48)) {
      if (++m.lostSight > 200) this.sleep(m);
      return;
    }
    m.lostSight = 0;
    m.grazing = m.mode === Mode.Brittle ? 2 : 0;
    if (m.attackCooldown > 0) m.attackCooldown--;
    if (m.inWater) {
      this.quench(m);
      this.boil(m);
    }
    const foes = this.foes(m);
    const p = foes.length ? foes.reduce((a, b) => (Math.hypot(b.x - m.x, b.z - m.z) < Math.hypot(a.x - m.x, a.z - m.z) ? b : a)) : null;
    const dist = p ? Math.hypot(p.x - m.x, p.z - m.z) : Infinity;
    if (p) m.lookAt(p.x, p.y + 1.5, p.z);
    const face = (q: PlayerState, turn: number): void => m.turnTo(Math.atan2(-(q.x - m.x), -(q.z - m.z)), turn);
    m.modeTicks--;
    switch (m.mode) {
      case Mode.Rise:
        if (m.modeTicks % 5 === 0) sim.particles('flame', m.x, m.y + 0.4, m.z, 8);
        if (m.modeTicks <= 0) {
          sim.mobSound('mobIdle', m);
          this.calm(m, 20);
        }
        return;
      case Mode.Brittle:
        if (m.modeTicks % 7 === 0) sim.particles('steam', m.x, m.y + 2.2, m.z, 2);
        if (m.modeTicks <= 0) this.flare(m);
        return;
      case Mode.Dazed:
        if (m.modeTicks <= 0) this.calm(m, 10);
        return;
      case Mode.Slam: {
        // Holt mit beiden Fäusten aus; die Druckwelle läuft über den Boden, wer springt, entgeht ihr
        m.angry = 4;
        if (p && m.modeTicks > 6) face(p, 0.12);
        if (m.modeTicks > 0) return;
        m.angry = 0;
        sim.sound('stomp', m.x, m.y, m.z);
        sim.particles('crumble', m.x, m.y + 0.2, m.z, 30);
        // Immer auf dem Boden der Arena, auch wenn er gerade auf der Esse steht
        this.rings.push({ x: m.x, y: hy, z: m.z, r: 1.2, mob: m, hit: new Set() });
        this.calm(m, 34 - m.variant * 6);
        return;
      }
      case Mode.Hurl: {
        m.angry = 4;
        if (!p) return this.calm(m, 20);
        face(p, 0.2);
        if (m.modeTicks > 0) return;
        m.angry = 0;
        for (let i = 0; i <= m.variant; i++) sim.objects.hurl(m, p, i === 0 ? 0 : 1.8);
        sim.sound('dispense', m.x, m.y + 2.6, m.z);
        this.calm(m, 40 - m.variant * 6);
        return;
      }
      case Mode.Charge: {
        // Scharrt mit den Füssen, dann stürmt er geradeaus und kann nicht mehr lenken
        if (m.special < 22) {
          m.special++;
          m.angry = 4;
          if (p && m.special < 18) face(p, 0.25);
          if (m.special % 6 === 0) sim.particles('land', m.x, m.y + 0.1, m.z, 8, sim.world.getBlock(Math.floor(m.x), Math.floor(m.y - 0.2), Math.floor(m.z)));
          if (m.special === 22) {
            [m.goalX, m.goalZ] = [-Math.sin(m.yaw), -Math.cos(m.yaw)];
            m.modeTicks = 40;
          }
          return;
        }
        m.angry = 4;
        m.moveX = m.goalX;
        m.moveZ = m.goalZ;
        m.moveSpeed = 0.23 + m.variant * 0.03;
        for (const q of foes)
          if (m.attackCooldown <= 0 && Math.hypot(q.x - m.x, q.z - m.z) < 1.9 && Math.abs(q.y - m.y) < 3) {
            m.attackCooldown = 25;
            sim.mobs.hitPlayer(m, q, m.def.attack);
          }
        const outside = Math.hypot(m.x + m.goalX - hx, m.z + m.goalZ - hz) > LEASH;
        if (m.hitWall || outside) {
          // Gegen Pfeiler oder Mauer gerannt: kurz benommen, die beste Gelegenheit für einen Kübel
          sim.sound('stomp', m.x, m.y, m.z);
          sim.particles('crumble', m.x + m.goalX, m.y + 1.6, m.z + m.goalZ, 24);
          m.mode = Mode.Dazed;
          m.modeTicks = 46;
          m.special = 0;
        } else if (m.modeTicks <= 0) this.calm(m, 14);
        return;
      }
      default: {
        const speed = m.def.speed * (1 + m.variant * 0.2);
        // Ohne Ziel und bei Leuten ausserhalb der Arena bleibt er bei der Esse
        const inside = p && Math.hypot(p.x - hx, p.z - hz) < LEASH + 1.5 && Math.abs(p.y - hy - 1) < 6;
        if (!p || !inside) this.walk(m, hx, hz, Math.hypot(hx - m.x, hz - m.z) > 2.2 ? speed : 0);
        else if (dist > 2.6) this.walk(m, p.x, p.z, speed);
        else face(p, 0.16);
        if (m.modeTicks > 0 || !p) return;
        if (inside && dist < 4.2) this.begin(m, Mode.Slam, 20 - m.variant * 3);
        else if (inside && dist > 4.5 && sim.random() < 0.45) this.begin(m, Mode.Charge, 100);
        else this.begin(m, Mode.Hurl, 18 - m.variant * 2);
      }
    }
  }

  private begin(m: Mob, mode: Mode, ticks: number): void {
    m.mode = mode;
    m.modeTicks = ticks;
    m.special = 0;
    if (mode !== Mode.Hurl) this.sim.mobSound('mobIdle', m);
  }

  /** Druckwelle am Boden. Gibt true zurück, wenn sie ausgelaufen ist. */
  private tickRing(ring: Ring): boolean {
    const { sim } = this;
    ring.r += RING_SPEED;
    const n = Math.min(26, Math.round(ring.r * 4));
    if (sim.tickCount % 2 === 0)
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        sim.particles('flame', ring.x + Math.cos(a) * ring.r, ring.y + 0.15, ring.z + Math.sin(a) * ring.r, 1);
      }
    for (const p of sim.players.values()) {
      if (p.dead || p.mode === 'creative' || ring.hit.has(p.id) || p.y - ring.y > 0.55 || p.y - ring.y < -1.5) continue;
      const [dx, dz] = [p.x - ring.x, p.z - ring.z];
      const d = Math.hypot(dx, dz);
      if (Math.abs(d - ring.r) > 0.6) continue;
      ring.hit.add(p.id);
      if (sim.mobs.hitPlayer(ring.mob, p, ring.mob.def.attack * 0.8)) sim.emit({ t: 'push', vx: (dx / (d || 1)) * 0.35, vy: 0.42, vz: (dz / (d || 1)) * 0.35 }, p.id);
    }
    return ring.r > 9;
  }

  /** Niemand mehr da: Er zerfällt, zwei Glutsteine bleiben in der Esse. */
  private sleep(m: Mob): void {
    const [x, y, z] = m.home!;
    this.sim.mobs.list.delete(m.id);
    if (FORGE_HEARTH.includes(this.sim.world.getBlockOrUnloaded(x, y, z))) this.sim.setBlock(x, y, z, FORGE_HEARTH[HEARTH_FUEL - 1]);
  }

  /** Lebensbalken für alle in der Nähe, darunter die vier Kübel. */
  private report(): void {
    const { sim } = this;
    const list = [...sim.mobs.list.values()].filter((m) => isColossus(m) && m.home && m.dying === 0);
    for (const p of sim.players.values()) {
      const m = list.find((k) => Math.hypot(k.home![0] - p.x, k.home![2] - p.z) < 45);
      if (m) {
        const [x, y, z] = m.home!;
        const full = BUCKET_SPOTS.filter(([dx, dy, dz]) => sim.world.getBlock(x + dx, y + dy, z + dz) === QUENCH_BUCKET[0]).length;
        this.shown.add(p.id);
        sim.emit({ t: 'boss', name: m.def.name, health: Math.max(0, m.health / m.def.health), lit: full, blind: m.mode === Mode.Brittle, kind: 'koloss' }, p.id);
      } else if (this.shown.delete(p.id)) sim.emit({ t: 'boss', name: '', health: 0, lit: 0, blind: false }, p.id);
    }
  }
}
