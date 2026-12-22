/** Sternenrand: Reise durch die Linse, Sturz ins Leere, Lichtherzen und der Kampf gegen die Fahlmotte. */
import { inRim, lanternSpots, RIM_ARRIVAL } from '../gen/rim';
import type { Mob } from '../mobs/Mob';
import { MobType } from '../mobs/registry';
import { AIR, COCOON, STAR_LANTERN, stateOfLens } from '../registry/blocks';
import { LUMIT, STAR_SHARD } from '../registry/items';
import type { PlayerState } from './PlayerState';
import { keyPos } from './fluids';
import type { Sim } from './Sim';

/** So viele Laternen müssen brennen, damit die Motte geblendet ist. */
export const BLIND_LANTERNS = 4;
/** So lange hält sie das Licht aus (Ticks), dann bläst sie Laternen aus. */
const BLIND_TICKS = 170;
/** Reichweite eines Lichtherzens gegen feindliche Kreaturen. */
export const HEART_RANGE = 48;
const FALL_Y = 45;

enum Mode {
  Circle = 0,
  Eat = 1,
  Dive = 2,
  Blind = 3,
}

export class Rim {
  /** Stellen aller geladenen Lichtherzen. */
  readonly hearts = new Set<number>();
  /** Letzter sicherer Stand je Spieler: dorthin trägt der Sternenwind Gestürzte zurück. */
  private readonly safe = new Map<number, { x: number; y: number; z: number }>();
  /** Letzter Sturz je Spieler: Bis der Client die neue Lage meldet, zählt derselbe Sturz nicht doppelt. */
  private readonly fell = new Map<number, number>();
  private readonly shown = new Set<number>();
  private hint = -1000;

  constructor(private readonly sim: Sim) {}

  /** Hält ein Lichtherz diese Stelle frei von Gegnern? */
  guarded(x: number, y: number, z: number): boolean {
    for (const k of this.hearts) {
      const [hx, hy, hz] = keyPos(k);
      if (Math.hypot(hx - x, hy - y, hz - z) < HEART_RANGE) return true;
    }
    return false;
  }

  // -------------------------------------------------------------------------
  // Reise
  // -------------------------------------------------------------------------

  /** Rechtsklick auf eine Sternenlinse. Gibt true zurück, wenn sie reagiert hat. */
  useLens(p: PlayerState, x: number, y: number, z: number, state: number): boolean {
    const { sim } = this;
    if (state >= 4) {
      this.travel(p);
      return true;
    }
    if (p.heldId() !== LUMIT) return false;
    if (!sim.isNight() || sim.weather !== 0) {
      sim.notice(p, 'Nur in einer klaren Nacht lässt sich die Linse ausrichten.');
      return true;
    }
    p.consumeHeld();
    sim.setBlock(x, y, z, stateOfLens(state + 4));
    sim.sound('rune', x + 0.5, y + 0.5, z + 0.5);
    sim.particles('rune', x + 0.5, y + 1, z + 0.5, 40);
    sim.notice(p, 'Die Linse ist erwacht. Wer jetzt hindurchblickt, reist an den Sternenrand.');
    return true;
  }

  travel(p: PlayerState): void {
    const { sim } = this;
    if (p.dead || p.vehicle) return;
    let to: { x: number; y: number; z: number };
    if (inRim(p.x)) to = p.rimReturn ?? p.spawn ?? sim.spawn;
    else {
      p.rimReturn = { x: p.x, y: p.y, z: p.z };
      to = { ...RIM_ARRIVAL };
      sim.goal(p, 'sternenrand');
    }
    sim.windows.close(p);
    sim.sound('levelUp', p.x, p.y + 1, p.z);
    [p.x, p.y, p.z] = [to.x, to.y, to.z];
    p.dirty = true;
    this.safe.delete(p.id);
    sim.emit({ t: 'travel', x: p.x, y: p.y, z: p.z }, p.id);
  }

  tick(): void {
    const { sim } = this;
    if (sim.tickCount % 5 !== 0) return;
    for (const p of sim.players.values()) {
      if (p.dead || !inRim(p.x)) {
        this.safe.delete(p.id);
        continue;
      }
      if (p.onGround && p.y > FALL_Y) this.safe.set(p.id, { x: p.x, y: p.y, z: p.z });
      if (p.y >= FALL_Y) continue;
      const again = sim.tickCount - (this.fell.get(p.id) ?? -99) < 30;
      this.fell.set(p.id, sim.tickCount);
      // Sturz ins Leere: der Sternenwind trägt zurück, das kostet Kraft, aber nie das Leben
      const s = this.safe.get(p.id) ?? RIM_ARRIVAL;
      [p.x, p.y, p.z] = [s.x, s.y + 0.1, s.z];
      if (p.mode !== 'creative' && p.health > 1 && !again) {
        p.health = Math.max(1, p.health - 5);
        sim.sound('hurt', p.x, p.y + 1, p.z);
        sim.emit({ t: 'hurt', yaw: p.yaw }, p.id);
      }
      p.dirty = true;
      if (!again) sim.notice(p, 'Der Sternenwind trägt dich zurück.');
      sim.emit({ t: 'teleport', x: p.x, y: p.y, z: p.z }, p.id);
    }
    this.report();
  }

  // -------------------------------------------------------------------------
  // Kokon und Laternen
  // -------------------------------------------------------------------------

  useCocoon(p: PlayerState, x: number, y: number, z: number, state: number): void {
    const { sim } = this;
    const shard = p.heldId() === STAR_SHARD;
    if (sim.rules.difficulty === 0) return sim.notice(p, 'Auf «Friedlich» schläft der Kokon.');
    if (state === 1) {
      if (this.mothAt(x, y, z)) return;
      if (!shard) return sim.notice(p, 'Der Kokon ist leer. Ein Sternsplitter könnte ihn wieder füllen.');
      p.consumeHeld();
      sim.setBlock(x, y, z, COCOON[0]);
      sim.particles('rune', x + 0.5, y + 1, z + 0.5, 20);
      sim.sound('rune', x + 0.5, y + 0.5, z + 0.5);
      return;
    }
    if (!shard) return sim.notice(p, 'Im Kokon regt sich etwas. Vielleicht weckt es ein Sternsplitter.');
    p.consumeHeld();
    sim.setBlock(x, y, z, COCOON[1]);
    for (const [lx, ly, lz] of lanternSpots(x, y, z)) this.setLantern(lx, ly, lz, false);
    sim.mobs.add(MobType.Fahlmotte, x + 0.5, y + 4, z + 0.5, { home: [x, y, z], modeTicks: 90, yaw: 0 });
    sim.sound('stomp', x + 0.5, y + 1, z + 0.5);
    sim.particles('crumble', x + 0.5, y + 1, z + 0.5, 50);
    for (const q of sim.players.values()) if (Math.hypot(q.x - x, q.z - z) < 70) sim.notice(q, 'Die Fahlmotte ist erwacht! Entzünde die Sternlaternen – ihr Licht blendet sie.');
  }

  /** Laterne von Hand entzünden bzw. löschen. */
  useLantern(x: number, y: number, z: number, state: number): void {
    this.setLantern(x, y, z, state === 0);
  }

  private setLantern(x: number, y: number, z: number, on: boolean): void {
    const { sim } = this;
    const id = sim.world.getBlockOrUnloaded(x, y, z);
    if (id !== STAR_LANTERN[on ? 0 : 1]) return;
    sim.setBlock(x, y, z, STAR_LANTERN[on ? 1 : 0]);
    sim.sound(on ? 'rune' : 'fizz', x + 0.5, y + 0.5, z + 0.5);
    sim.particles(on ? 'rune' : 'smoke', x + 0.5, y + 0.6, z + 0.5, 10);
  }

  private mothAt(x: number, y: number, z: number): Mob | null {
    for (const m of this.sim.mobs.list.values()) if (m.def.type === MobType.Fahlmotte && m.home && m.home[0] === x && m.home[1] === y && m.home[2] === z) return m;
    return null;
  }

  // -------------------------------------------------------------------------
  // Fahlmotte
  // -------------------------------------------------------------------------

  /** Treffer auf die Motte: nur geblendet nimmt sie Schaden. */
  deflects(m: Mob, by: PlayerState | null): boolean {
    if (m.mode === Mode.Blind) return false;
    const { sim } = this;
    sim.sound('shield', m.x, m.y + 0.8, m.z);
    sim.particles('smoke', m.x, m.y + 0.8, m.z, 5);
    if (by && sim.tickCount - this.hint > 120) {
      this.hint = sim.tickCount;
      sim.notice(by, `Ihre Schuppen lenken alles ab. Entzünde mindestens ${BLIND_LANTERNS} Sternlaternen!`);
    }
    return true;
  }

  private head(m: Mob, x: number, y: number, z: number, speed: number): number {
    const [dx, dy, dz] = [x - m.x, y - m.y, z - m.z];
    const l = Math.hypot(dx, dy, dz);
    if (l < 0.05) return l;
    [m.moveX, m.moveY, m.moveZ] = [dx / l, dy / l, dz / l];
    m.moveSpeed = speed * Math.min(1, l / 2);
    if (Math.hypot(dx, dz) > 0.3) m.turnTo(Math.atan2(-dx, -dz), 0.14);
    return l;
  }

  thinkMoth(m: Mob): void {
    const { sim } = this;
    if (!m.home) return void sim.mobs.list.delete(m.id);
    const [hx, hy, hz] = m.home;
    const s = m.def.speed;
    const near = [...sim.players.values()].filter((p) => !p.dead && Math.hypot(p.x - hx, p.z - hz) < 64);
    if (!near.length) {
      if (++m.lostSight > 200) this.reset(m);
      return;
    }
    m.lostSight = 0;
    if (m.attackCooldown > 0) m.attackCooldown--;
    const spots = lanternSpots(hx, hy, hz);
    const lit = spots.filter(([x, y, z]) => sim.world.getBlock(x, y, z) === STAR_LANTERN[1]);
    const foes = near.filter((p) => p.mode !== 'creative');
    if (lit.length >= BLIND_LANTERNS && m.mode !== Mode.Blind) {
      m.mode = Mode.Blind;
      m.modeTicks = BLIND_TICKS;
      sim.mobSound('mobHurt', m);
      for (const p of near) sim.notice(p, 'Geblendet! Jetzt ist die Fahlmotte verwundbar.');
    }
    m.grazing = m.mode === Mode.Blind ? 2 : 0;
    m.modeTicks--;
    const t = sim.tickCount;
    switch (m.mode) {
      case Mode.Blind: {
        // Taumelt tief über dem Altar
        const a = t * 0.045;
        this.head(m, hx + 0.5 + Math.cos(a) * 4.2, hy + 0.6 + Math.sin(t * 0.13) * 0.5, hz + 0.5 + Math.sin(a) * 4.2, s * 0.55);
        if (t % 8 === 0) sim.particles('spores', m.x, m.y + 0.8, m.z, 3);
        if (m.modeTicks > 0) return;
        // Ein Flügelschlag bläst drei Laternen aus und wirft alle in der Nähe zurück
        for (let i = 0; i < 3 && lit.length; i++) this.setLantern(...lit.splice(sim.rand(lit.length), 1)[0], false);
        sim.sound('burst', m.x, m.y, m.z);
        sim.particles('smoke', m.x, m.y + 0.5, m.z, 40);
        for (const p of foes) {
          const [dx, dz] = [p.x - m.x, p.z - m.z];
          const l = Math.hypot(dx, dz) || 1;
          if (l < 9) sim.emit({ t: 'push', vx: (dx / l) * 0.7, vy: 0.35, vz: (dz / l) * 0.7 }, p.id);
        }
        this.calm(m, 60);
        return;
      }
      case Mode.Eat: {
        const g = spots.find(([x, , z]) => x === m.goalX && z === m.goalZ);
        if (!g || sim.world.getBlock(...g) !== STAR_LANTERN[1] || m.modeTicks < -160) return this.calm(m, 40);
        const d = this.head(m, g[0] + 0.5, g[1] + 1.1, g[2] + 0.5, s * 1.1);
        if (d > 1.6) {
          m.modeTicks = Math.min(m.modeTicks, 0);
          m.special = 0;
          return;
        }
        // Frisst das Licht: etwas mehr als eine Sekunde Zeit, sie zu stören
        if (t % 4 === 0) sim.particles('flame', g[0] + 0.5, g[1] + 0.8, g[2] + 0.5, 3);
        if (++m.special < 26) return;
        this.setLantern(...g, false);
        m.health = Math.min(m.def.health, m.health + 6);
        this.calm(m, 50 + sim.rand(40));
        return;
      }
      case Mode.Dive: {
        const p = sim.players.get(m.target);
        if (!p || p.dead || p.mode === 'creative' || m.modeTicks <= 0 || Math.hypot(p.x - hx, p.z - hz) > 50) return this.calm(m, 50 + sim.rand(40));
        if (m.modeTicks > 58) {
          // Ankündigung: steht in der Luft und schwirrt
          this.head(m, m.x, Math.max(m.y, p.y + 6), m.z, s);
          m.turnTo(Math.atan2(-(p.x - m.x), -(p.z - m.z)), 0.3);
          return;
        }
        this.head(m, p.x, p.y + 0.4, p.z, s * 2);
        if (Math.hypot(p.x - m.x, p.y + 0.9 - m.y - 0.8, p.z - m.z) < 2.3 && m.attackCooldown <= 0) {
          m.attackCooldown = 40;
          sim.mobs.hitPlayer(m, p, m.def.attack);
          if (sim.rand(2)) sim.objects.cloud(p.x, p.y + 0.2, p.z, 2.4, 100);
          this.calm(m, 60 + sim.rand(40));
        }
        return;
      }
      default: {
        const a = t * 0.026 + m.id;
        this.head(m, hx + 0.5 + Math.cos(a) * 17, hy + 8 + Math.sin(t * 0.05) * 2, hz + 0.5 + Math.sin(a) * 17, s);
        if (m.modeTicks > 0) return;
        if (lit.length && (!foes.length || sim.random() < 0.55)) {
          const g = lit.reduce((b, c) => (Math.hypot(c[0] - m.x, c[2] - m.z) < Math.hypot(b[0] - m.x, b[2] - m.z) ? c : b));
          [m.goalX, m.goalY, m.goalZ] = g;
          m.mode = Mode.Eat;
          m.modeTicks = 0;
          m.special = 0;
        } else if (foes.length) {
          m.mode = Mode.Dive;
          m.modeTicks = 74;
          m.target = foes[sim.rand(foes.length)].id;
          sim.mobSound('mobIdle', m);
        } else m.modeTicks = 40;
      }
    }
  }

  private calm(m: Mob, ticks: number): void {
    m.mode = Mode.Circle;
    m.modeTicks = ticks;
    m.special = 0;
  }

  /** Bei zwei und einem Drittel ihrer Kraft ruft sie Fahlfalter. */
  wounded(m: Mob): void {
    const { sim } = this;
    const stage = m.health < m.def.health / 3 ? 2 : m.health < (m.def.health * 2) / 3 ? 1 : 0;
    if (stage <= m.variant || m.health <= 0) return;
    m.variant = stage;
    for (let i = 0; i < 2 + stage; i++) sim.mobs.add(MobType.Fahlfalter, m.x + sim.random() * 4 - 2, m.y + 2 + sim.random() * 2, m.z + sim.random() * 4 - 2);
    sim.mobSound('mobIdle', m);
  }

  /** Niemand mehr da: die Motte kehrt in den Kokon zurück. */
  private reset(m: Mob): void {
    const [x, y, z] = m.home!;
    this.sim.mobs.list.delete(m.id);
    if (this.sim.world.getBlockOrUnloaded(x, y, z) === COCOON[1]) this.sim.setBlock(x, y, z, COCOON[0]);
    for (const [lx, ly, lz] of lanternSpots(x, y, z)) this.setLantern(lx, ly, lz, false);
  }

  /** Besiegt: alle Laternen leuchten auf. */
  defeated(m: Mob): void {
    const [x, y, z] = m.home ?? [m.x, m.y, m.z];
    for (const [lx, ly, lz] of lanternSpots(x, y, z)) this.setLantern(lx, ly, lz, true);
    for (const p of this.sim.players.values()) if (Math.hypot(p.x - x, p.z - z) < 70) this.sim.goal(p, 'fahlmotte');
    this.sim.sound('levelUp', m.x, m.y, m.z);
  }

  /** Lebensbalken für alle in der Nähe. */
  private report(): void {
    const { sim } = this;
    const moths = [...sim.mobs.list.values()].filter((m) => m.def.type === MobType.Fahlmotte && m.home);
    for (const p of sim.players.values()) {
      const m = moths.find((k) => k.dying === 0 && Math.hypot(k.home![0] - p.x, k.home![2] - p.z) < 70);
      if (m) {
        const lit = lanternSpots(...m.home!).filter(([x, y, z]) => sim.world.getBlock(x, y, z) === STAR_LANTERN[1]).length;
        this.shown.add(p.id);
        sim.emit({ t: 'boss', name: m.def.name, health: Math.max(0, m.health / m.def.health), lit, blind: m.mode === Mode.Blind }, p.id);
      } else if (this.shown.delete(p.id)) sim.emit({ t: 'boss', name: '', health: 0, lit: 0, blind: false }, p.id);
    }
  }

  // -------------------------------------------------------------------------
  // Fahlfalter
  // -------------------------------------------------------------------------

  /** Setzt am Sternenrand gelegentlich Fahlfalter über die Inseln. */
  spawn(p: PlayerState, cap: number): void {
    const { sim } = this;
    let n = 0;
    for (const m of sim.mobs.list.values()) {
      if (m.def.type === MobType.Fahlmotte) return; // während des Kampfes ruft nur sie
      if (m.def.type === MobType.Fahlfalter && Math.abs(m.x - p.x) < 80 && Math.abs(m.z - p.z) < 80) n++;
    }
    if (n >= Math.min(6, cap)) return;
    const a = sim.random() * Math.PI * 2;
    const r = 26 + sim.random() * 24;
    const [x, z] = [Math.floor(p.x + Math.cos(a) * r), Math.floor(p.z + Math.sin(a) * r)];
    const top = sim.mobs.surface(x, z);
    if (top < 0 || Math.abs(top - p.y) > 30 || this.guarded(x, top, z)) return;
    // Der Altar und die Ankunft bleiben ruhig
    if (Math.hypot(x - RIM_ARRIVAL.x, z - RIM_ARRIVAL.z) < 56) return;
    if (sim.world.getBlock(x, top + 3, z) === AIR) sim.mobs.add(MobType.Fahlfalter, x + 0.5, top + 3, z + 0.5);
  }
}
