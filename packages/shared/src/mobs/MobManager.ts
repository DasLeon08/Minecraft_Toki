/** Verwaltet alle Kreaturen einer Welt: Spawnen, Ticken, Schaden, Zucht, Speichern. */
import { spawnBrummels } from './brummel';
import { CaveZone } from '../gen/caves';
import { geyserAt } from '../physics/geyser';
import { GEYSER } from '../registry/blocksNacht';
import { startleListener } from './listener';
import { GLASS, FLUID_KIND, GRASS, IRON_BLOCK, IS_OPAQUE, OAK_PLANKS, SNOWY_GRASS } from '../registry/blocks';
import { Rune, runeLevel } from '../sim/runes';
import { EGG, getItem } from '../registry/items';
import type { PlayerState } from '../sim/PlayerState';
import type { Sim } from '../sim/Sim';
import { Biome } from '../gen/biomes';
import { inRim } from '../gen/rim';
import { think } from './ai';
import { isFlyer, spawnMoths } from './air';
import { foxOwner, recall } from './fox';
import { BABY_TICKS, LOVE_TICKS, Mob, type MobSave } from './Mob';
import { canStand } from './pathfind';
import { hopperChild, isTame } from './hopper';
import { ANIMAL_TYPES, HOSTILE_TYPES, MOBS, MobType, type MobSnapshot } from './registry';
import { isSwimmer, spawnWater } from './water';

/** Schaden der Gegner je Schwierigkeit. */
const DIFFICULTY_DAMAGE = [0, 0.6, 1, 1.5];
const SURFACE_WEIGHTS: [MobType, number][] = [
  [MobType.Moderling, 40],
  [MobType.Dornling, 25],
  [MobType.Krabbler, 20],
  [MobType.Sporling, 15],
];
const CAVE_WEIGHTS: [MobType, number][] = [
  [MobType.Moderling, 34],
  [MobType.Krabbler, 34],
  [MobType.Sporling, 20],
  [MobType.Dornling, 12],
];
/** An der Oberfläche mischen sich in Wüste und Sumpf eigene Gegner darunter. */
/** In den Höhlenlandschaften lauern vor allem Lauscher. */
const ZONE_WEIGHTS: Partial<Record<CaveZone, [MobType, number][]>> = {
  [CaveZone.Moosgrotte]: [[MobType.Lauscher, 14], ...CAVE_WEIGHTS],
  [CaveZone.Kristallgrotte]: [[MobType.Lauscher, 45], ...CAVE_WEIGHTS.map(([t, w]): [MobType, number] => [t, w * 0.6])],
  [CaveZone.Tropfsteinhoehle]: [[MobType.Lauscher, 60], ...CAVE_WEIGHTS.map(([t, w]): [MobType, number] => [t, w * 0.6])],
};
const BIOME_WEIGHTS: Partial<Record<number, [MobType, number][]>> = {
  [Biome.Desert]: [[MobType.Sandlaeufer, 60], ...SURFACE_WEIGHTS.map(([t, w]): [MobType, number] => [t, w * 0.5])],
  [Biome.Swamp]: [[MobType.Schlickling, 60], ...SURFACE_WEIGHTS.map(([t, w]): [MobType, number] => [t, w * 0.6])],
};
const FOX_BIOMES = new Set<number>([Biome.Forest, Biome.BirchGrove, Biome.Taiga, Biome.Autumn]);
const VIEW = 80;

export class MobManager {
  readonly list = new Map<number, Mob>();
  /** Wegsuchen, die in diesem Tick noch erlaubt sind. */
  pathBudget = 0;
  /** Natürliches Spawnen an/aus (Tests, Benchmark). */
  spawning = true;
  hostileCap = 22;
  animalCap = 10;
  private readonly hadMobs = new Set<number>();

  constructor(private readonly sim: Sim) {}

  add(t: MobType, x: number, y: number, z: number, init: Partial<Mob> = {}): Mob {
    const m = new Mob(this.sim.newId(), t, x, y, z);
    m.yaw = this.sim.random() * Math.PI * 2;
    m.seed = Math.floor(this.sim.random() * 0x7fffffff);
    Object.assign(m, init);
    this.list.set(m.id, m);
    return m;
  }

  /** Nächste andere Kreatur im Umkreis, die `ok` erfüllt. */
  find(from: { x: number; y: number; z: number; id?: number }, range: number, ok: (m: Mob) => boolean): Mob | null {
    let best: Mob | null = null;
    let bd = range;
    for (const m of this.list.values()) {
      if (m.id === from.id || m.dying > 0) continue;
      const d = Math.hypot(m.x - from.x, m.y - from.y, m.z - from.z);
      if (d < bd && ok(m)) {
        bd = d;
        best = m;
      }
    }
    return best;
  }

  // -------------------------------------------------------------------------
  // Tick
  // -------------------------------------------------------------------------

  tick(): void {
    const sim = this.sim;
    this.pathBudget = 4;
    if (this.spawning) {
      this.spawnHostiles();
      this.spawnAnimals();
      spawnWater(sim, Math.min(12, this.animalCap + 2));
      spawnMoths(sim);
      spawnBrummels(sim);
      this.spawnCaveLife();
    }
    const day = !sim.isNight() && sim.weather === 0;
    for (const m of [...this.list.values()]) {
      if (m.def.brain === 'begleiter' && sim.tickCount % 20 === m.id % 20) recall(sim, m);
      if (!sim.world.hasColumn(Math.floor(m.x) >> 4, Math.floor(m.z) >> 4)) {
        if (!m.persistent) this.list.delete(m.id);
        continue; // ruht ausserhalb der geladenen Welt
      }
      if (m.hurtTime > 0) m.hurtTime--;
      if (m.dying > 0) {
        m.moveSpeed = 0;
        m.physics(sim.world);
        if (++m.dying > 20) {
          sim.particles('smoke', m.x, m.y + m.height / 2, m.z, 8);
          this.list.delete(m.id);
        }
        continue;
      }
      if (m.def.brain === 'gefaehrt') {
        sim.vehicles.tick(m);
        this.environment(m, day);
        continue;
      }
      if (m.frozen > 0) {
        // Eingefroren: denkt und handelt nicht, fällt aber wie immer. Solange das Eis hält, brennt nichts
        m.frozen--;
        m.moveSpeed = 0;
        m.jump = m.climb = false;
        m.physics(sim.world);
        this.environment(m, false);
        m.fire = 0;
        continue;
      }
      if (m.age < 0) m.age++;
      else if (m.age > 0) m.age--;
      if (sim.rules.difficulty === 0 && m.def.hostile) {
        this.list.delete(m.id);
        continue;
      }
      if (this.despawn(m)) continue;
      if (m.riders[0] && sim.vehicles.ridden(m)) {
        this.environment(m, day);
        continue;
      }
      think(sim, m);
      const landed = m.physics(sim.world);
      if (landed > 3.5 && m.def.type !== MobType.Pickhuhn && m.def.brain !== 'huepfer' && m.def.brain !== 'kletterer') this.hurt(m, Math.ceil(landed - 3), null);
      this.environment(m, day);
      if (m.def.type === MobType.Pickhuhn && !m.baby && sim.rand(9000) === 0) {
        sim.spawnItem({ id: EGG, count: 1 }, m.x, m.y + 0.2, m.z);
        sim.mobSound('mobIdle', m);
      }
      if (!isSwimmer(m.def.brain) && !isFlyer(m.def.brain) && sim.rand(m.def.hostile ? 220 : 420) === 0) sim.mobSound('mobIdle', m);
    }
    this.separate();
    if (sim.tickCount % 2 === 0) this.broadcast();
  }

  private despawn(m: Mob): boolean {
    // Die Fahlmotte räumt sich selbst auf (Kokon und Laternen)
    if (m.persistent || m.raid || m.def.brain === 'motte' || m.def.brain === 'koloss' || m.def.brain === 'irrlicht') return false;
    let near = Infinity;
    for (const p of this.sim.players.values()) near = Math.min(near, Math.hypot(p.x - m.x, p.y - m.y, p.z - m.z));
    if (near > 110 || (near > 40 && this.sim.rand(600) === 0)) {
      this.list.delete(m.id);
      return true;
    }
    return false;
  }

  private environment(m: Mob, day: boolean): void {
    const sim = this.sim;
    if (m.y < -20) {
      if (m.def.brain === 'gefaehrt') sim.vehicles.empty(m);
      this.list.delete(m.id);
      return;
    }
    if (m.inLava && sim.tickCount % 10 === 0) {
      m.fire = 160;
      this.hurt(m, 4, null);
    } else if (m.fire > 0) {
      if (m.inWater || sim.isRainingAt(m.x, m.y + m.height, m.z)) m.fire = 0;
      else {
        if (m.fire % 20 === 0) this.hurt(m, 1, null);
        m.fire--;
      }
    }
    // Moos- und Pflanzenwesen vertragen keine direkte Sonne: sie zerbröseln
    if (m.def.sunWeak && day && !inRim(m.x) && !m.inWater && sim.tickCount % 20 === m.id % 20) {
      const l = sim.world.getLight(Math.floor(m.x), Math.floor(m.y + m.height * 0.8), Math.floor(m.z));
      if (l >> 4 === 15) {
        sim.particles('crumble', m.x, m.y + m.height / 2, m.z, 6);
        this.hurt(m, 2, null);
      }
    }
    // Im Schein eines Lichtherzens zerfallen feindliche Kreaturen
    if (m.def.hostile && m.def.brain !== 'motte' && m.def.brain !== 'koloss' && !m.persistent && sim.tickCount % 20 === m.id % 20 && sim.rim.guarded(m.x, m.y, m.z)) {
      sim.particles('rune', m.x, m.y + m.height / 2, m.z, 4);
      this.hurt(m, 4, null);
    }
    // Wer auf einem Geysir steht, wenn er ausbricht, fliegt
    if (m.onGround && !isFlyer(m.def.brain)) {
      const [gx, gy, gz] = [Math.floor(m.x), Math.floor(m.y - 0.1), Math.floor(m.z)];
      if (sim.world.getBlock(gx, gy, gz) === GEYSER && geyserAt(gx, gy, gz, sim.time).phase === 'ausbruch') m.vy = 0.95;
    }
    // Kaktus sticht
    if (sim.tickCount % 10 === m.id % 10 && sim.touchesCactus(m.box())) this.hurt(m, 1, null);
  }

  /** Kreaturen schieben sich sanft auseinander. */
  private separate(): void {
    const arr = [...this.list.values()].filter((m) => m.dying === 0);
    for (let i = 0; i < arr.length; i++) {
      const a = arr[i];
      for (let j = i + 1; j < arr.length; j++) {
        const b = arr[j];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const r = a.halfWidth + b.halfWidth;
        if (Math.abs(dx) > r || Math.abs(dz) > r || Math.abs(b.y - a.y) > 1.5) continue;
        const d = Math.hypot(dx, dz);
        if (d >= r) continue;
        const k = 0.05 / Math.max(0.05, d);
        const nx = d > 1e-3 ? dx * k : 0.03;
        const nz = d > 1e-3 ? dz * k : 0.03;
        if (a.def.heavy < 0.8) {
          a.vx -= nx;
          a.vz -= nz;
        }
        if (b.def.heavy < 0.8) {
          b.vx += nx;
          b.vz += nz;
        }
      }
    }
  }

  private broadcast(): void {
    const all = [...this.list.values()];
    for (const p of this.sim.players.values()) {
      const near: MobSnapshot[] = [];
      for (const m of all) if (Math.abs(m.x - p.x) < VIEW && Math.abs(m.z - p.z) < VIEW) near.push(m.snapshot());
      if (near.length === 0 && !this.hadMobs.has(p.id)) continue;
      if (near.length) this.hadMobs.add(p.id);
      else this.hadMobs.delete(p.id);
      this.sim.emit({ t: 'mobs', list: near }, p.id);
    }
  }

  // -------------------------------------------------------------------------
  // Schaden
  // -------------------------------------------------------------------------

  /** Fügt einer Kreatur Schaden zu. `by` = angreifender Spieler. Gibt false zurück, wenn der Treffer verpufft. */
  hurt(m: Mob, amount: number, by: PlayerState | null, push?: { x: number; z: number; strength: number }): boolean {
    if (m.dying > 0 || m.hurtTime > 0 || amount <= 0) return false;
    const sim = this.sim;
    // Gezähmte Begleiter nehmen von Spielern keinen Schaden
    if (by && m.def.brain === 'begleiter' && m.variant > 0) return false;
    if ((m.def.brain === 'motte' && sim.rim.deflects(m, by)) || (m.def.brain === 'koloss' && sim.forge.deflects(m, by))) {
      m.hurtTime = 10;
      return false;
    }
    if (m.def.brain === 'kraemer' || m.def.brain === 'lasttier') {
      // Unverwundbar: Bei einem Angriff durch Spieler packen beide ihre Sachen
      if (by) sim.caravan.insulted(m, by);
      return false;
    }
    if (m.def.brain === 'irrlicht') {
      this.list.delete(m.id);
      sim.particles('smoke', m.x, m.y + 0.3, m.z, 6);
      if (by) sim.notice(by, 'Das Irrlicht erschrickt und verlischt.');
      return false;
    }
    if (m.frozen > 0 && by) {
      // Das Eis springt, und der Treffer sitzt tief
      m.frozen = 0;
      amount *= 1.5;
      sim.particles('frost', m.x, m.y + m.height / 2, m.z, 16);
      sim.sound('break', m.x, m.y + 0.6, m.z, GLASS);
    }
    m.health -= amount;
    m.hurtTime = 10;
    m.grazing = 0;
    if (push) {
      const l = Math.hypot(push.x, push.z) || 1;
      const k = push.strength * (1 - m.def.heavy);
      m.vx = m.vx * 0.5 + (push.x / l) * k;
      m.vz = m.vz * 0.5 + (push.z / l) * k;
      if (m.onGround) m.vy = Math.min(0.4, 0.2 + k * 0.4);
    }
    if (by) {
      m.lastPlayer = by.id;
      m.lastPlayerHit = sim.tickCount;
      by.foe = m.id;
    }
    if (m.def.brain === 'gefaehrt') {
      // Im Kreativmodus verschwinden Kahn und Lore sofort und ohne Beute
      const free = by?.mode === 'creative';
      const stuff = m.def.type === MobType.Lore ? IRON_BLOCK : OAK_PLANKS;
      sim.sound('break', m.x, m.y + 0.3, m.z, stuff);
      sim.particles('break', m.x, m.y + 0.4, m.z, m.health <= 0 || free ? 26 : 6, stuff);
      if (m.health > 0 && !free) return true;
      sim.vehicles.empty(m);
      this.list.delete(m.id);
      if (!free) for (const s of m.def.loot(() => sim.random(), { burning: false, sheared: false, variant: 0 })) sim.spawnItem(s, m.x, m.y + 0.4, m.z);
      return true;
    }
    if (m.health <= 0) {
      this.die(m);
      return true;
    }
    sim.mobSound('mobHurt', m);
    if (m.def.brain === 'motte') {
      sim.rim.wounded(m);
      return true;
    }
    if (m.def.brain === 'koloss') {
      sim.forge.wounded(m);
      return true;
    }
    if (m.def.brain === 'tier') {
      if (m.def.attack > 0 && by && !m.baby) {
        m.angry = 100;
        m.target = by.id;
      } else m.panic = 100;
      m.path = null;
    } else if (m.def.brain === 'siedler') m.panic = 160;
    else if (isSwimmer(m.def.brain) || m.def.brain === 'begleiter' || isFlyer(m.def.brain)) m.panic = 80;
    else if (m.def.brain === 'lauscher') {
      if (by && by.mode !== 'creative') startleListener(sim, m, by.x, by.y, by.z);
    } else if (by && by.mode !== 'creative') {
      m.target = by.id;
      m.lostSight = 0;
      m.angry = 400;
      // Artgenossen in der Nähe helfen
      for (const o of this.list.values()) if (o !== m && o.def.type === m.def.type && !o.target && Math.hypot(o.x - m.x, o.z - m.z) < 10) o.target = by.id;
    }
    return true;
  }

  private die(m: Mob): void {
    const sim = this.sim;
    if (m.riders[0]) sim.vehicles.empty(m);
    m.dying = 1;
    m.path = null;
    m.swell = 0;
    sim.mobSound('mobDeath', m);
    if (m.def.brain === 'motte') sim.rim.defeated(m);
    if (m.def.brain === 'koloss') sim.forge.defeated(m);
    if (m.baby) return;
    const killer = sim.tickCount - m.lastPlayerHit < 200 ? sim.players.get(m.lastPlayer) : undefined;
    for (const s of m.def.loot(() => sim.random(), { burning: m.fire > 0, sheared: m.sheared, variant: m.variant })) sim.spawnItem(s, m.x, m.y + 0.4, m.z);
    if (!killer) return;
    const [a, b] = m.def.xp;
    sim.dropXp(a + sim.rand(b - a + 1), m.x, m.y + 0.4, m.z);
    sim.orders.killed(killer, m.def.type);
    if (m.def.hostile) {
      killer.kills++;
      sim.goal(killer, 'kampf');
    }
    if (m.def.type === MobType.Sporling) sim.goal(killer, 'sporling');
    if (m.def.type === MobType.Lauscher) sim.goal(killer, 'lauscher');
    if (m.def.type === MobType.Steinhueter) sim.goal(killer, 'hueter');
  }

  /** Nahkampftreffer einer Kreatur gegen einen Spieler. */
  hitPlayer(m: Mob, p: PlayerState, amount: number): boolean {
    const f = DIFFICULTY_DAMAGE[this.sim.rules.difficulty];
    p.foe = m.id;
    return this.sim.hurtPlayer(p, amount * f, 'mob', { x: m.x, z: m.z, strength: 0.4 + m.def.heavy * 0.4, killer: m.def.killer });
  }

  damageFactor(): number {
    return DIFFICULTY_DAMAGE[this.sim.rules.difficulty];
  }

  /** Der Sporling platzt. */
  burst(m: Mob): void {
    const sim = this.sim;
    this.list.delete(m.id);
    sim.explode(m.x, m.y + 0.6, m.z, 2.8, m.def.killer);
    sim.objects.cloud(m.x, m.y + 0.2, m.z, 2.6, 120);
  }

  /** Bodenstampfer des Steinhüters: wirft Spieler im Umkreis hoch. */
  stomp(m: Mob): void {
    const sim = this.sim;
    sim.sound('stomp', m.x, m.y, m.z);
    sim.particles('land', m.x, m.y + 0.1, m.z, 40, sim.world.getBlock(Math.floor(m.x), Math.floor(m.y - 0.2), Math.floor(m.z)));
    for (const p of sim.players.values()) {
      const d = Math.hypot(p.x - m.x, p.z - m.z);
      if (d > 5.5 || Math.abs(p.y - m.y) > 1.2 || !p.onGround) continue;
      const f = this.damageFactor() * (1 - d / 8);
      if (sim.hurtPlayer(p, 5 * f, 'mob', { x: m.x, z: m.z, strength: 0.5, killer: m.def.killer })) sim.emit({ t: 'push', vx: 0, vy: 0.45, vz: 0 }, p.id);
    }
  }

  breed(a: Mob, b: Mob): void {
    const sim = this.sim;
    a.love = b.love = 0;
    a.special = b.special = 0;
    a.age = b.age = 6000;
    const child = this.add(a.def.type, (a.x + b.x) / 2, a.y, (a.z + b.z) / 2, { age: -BABY_TICKS, variant: a.def.brain === 'huepfer' ? hopperChild(a.variant, b.variant, sim.rand(2) === 1) : sim.rand(2) ? a.variant : b.variant, owner: a.owner || b.owner });
    sim.particles('heart', child.x, child.y + 0.8, child.z, 6);
    sim.dropXp(1 + sim.rand(6), child.x, child.y + 0.3, child.z);
    for (const id of new Set([a.lastPlayer, b.lastPlayer])) {
      const p = sim.players.get(id);
      if (p) sim.goal(p, 'zucht');
    }
  }

  // -------------------------------------------------------------------------
  // Spieler ↔ Kreatur
  // -------------------------------------------------------------------------

  /** Angriff eines Spielers mit der Waffe in der Hand. */
  attack(p: PlayerState, m: Mob): void {
    const sim = this.sim;
    const hit = sim.meleeDamage(p);
    const wucht = runeLevel(p.held(), Rune.Wucht);
    const strength = (0.35 + (p.sprinting ? 0.35 : 0)) * (hit.charge > 0.5 ? 1 : 0.4) + wucht * 0.35;
    const done = this.hurt(m, hit.damage, p, { x: m.x - p.x, z: m.z - p.z, strength });
    if (!done) return;
    sim.codex.met(p, m.def.type);
    const glut = runeLevel(p.held(), Rune.Glut);
    if (glut && m.dying === 0) m.fire = Math.max(m.fire, glut * 80);
    sim.particles(hit.crit ? 'crit' : 'hit', m.x, m.y + m.height * 0.6, m.z, hit.crit ? 10 : 4);
    sim.sound('hit', m.x, m.y + 0.5, m.z);
    p.addExhaustion(0.1);
    const kind = getItem(p.heldId() ?? 0)?.tool?.type;
    if (kind && p.damageHeldTool(kind === 'schwert' ? 1 : 2)) sim.sound('toolBreak', p.x, p.y, p.z);
  }

  /** Füttert ein Tier. Gibt true zurück, wenn Futter verbraucht wurde. */
  feed(p: PlayerState, m: Mob): boolean {
    const tame = m.def.brain === 'begleiter' && m.variant > 0;
    if ((m.def.brain !== 'tier' && !tame && !(m.def.brain === 'huepfer' && isTame(m))) || !m.def.food.includes(p.heldId() ?? -1)) return false;
    m.lastPlayer = p.id;
    if (m.baby) {
      m.age = Math.min(0, m.age + 1200);
      this.sim.particles('growth', m.x, m.y + m.height, m.z, 4);
    } else if (tame && m.health < m.maxHealth) {
      m.health = Math.min(m.maxHealth, m.health + 5);
      this.sim.particles('growth', m.x, m.y + m.height, m.z, 4);
    } else if (m.age === 0 && m.love === 0) {
      m.love = LOVE_TICKS;
      m.special = 0;
      this.sim.particles('heart', m.x, m.y + m.height + 0.2, m.z, 5);
    } else if (m.health < m.def.health) m.health = Math.min(m.def.health, m.health + 4);
    else return false;
    p.consumeHeld();
    this.sim.sound('eat', m.x, m.y, m.z);
    return true;
  }

  /** Rechtsklick auf einen Moosfuchs: zähmen, füttern, rufen, setzen lassen. */
  useFox(p: PlayerState, m: Mob): void {
    const sim = this.sim;
    const berries = m.def.food.includes(p.heldId() ?? -1);
    if (m.variant === 0) {
      if (!berries) return;
      p.consumeHeld();
      m.lastPlayer = p.id;
      m.panic = 0;
      sim.sound('eat', m.x, m.y, m.z);
      if (p.mode !== 'creative' && sim.rand(3) !== 0) {
        sim.particles('smoke', m.x, m.y + m.height, m.z, 4);
        return;
      }
      m.variant = 1;
      m.owner = p.id;
      m.health = m.maxHealth;
      m.path = null;
      sim.particles('heart', m.x, m.y + m.height + 0.2, m.z, 8);
      sim.goal(p, 'fuchs');
      return;
    }
    if (berries && this.feed(p, m)) return;
    const owner = foxOwner(sim, m);
    if (owner && owner !== p) {
      sim.notice(p, 'Dieser Moosfuchs folgt schon jemand anderem.');
      return;
    }
    if (!owner) {
      m.owner = p.id;
      m.sitting = false;
      sim.particles('heart', m.x, m.y + m.height + 0.2, m.z, 4);
    } else m.sitting = !m.sitting;
    m.path = null;
    m.special = 0;
    sim.mobSound('mobIdle', m);
  }

  // -------------------------------------------------------------------------
  // Spawnen
  // -------------------------------------------------------------------------

  private count(p: PlayerState, hostile: boolean, range: number): number {
    let n = 0;
    for (const m of this.list.values()) {
      const animal = m.def.brain === 'tier' || (m.def.brain === 'huepfer' && !isTame(m)) || (m.def.brain === 'begleiter' && m.variant === 0);
      if (hostile ? !m.def.hostile || m.persistent : !animal) continue;
      if (Math.abs(m.x - p.x) < range && Math.abs(m.z - p.z) < range) n++;
    }
    return n;
  }

  private caveCount(p: PlayerState): number {
    let n = 0;
    for (const m of this.list.values()) if (m.fromCave && Math.abs(m.x - p.x) < 96 && Math.abs(m.z - p.z) < 96) n++;
    return n;
  }

  private farFromPlayers(x: number, y: number, z: number, min: number): boolean {
    for (const p of this.sim.players.values()) if (Math.hypot(p.x - x, p.y - y, p.z - z) < min) return false;
    return true;
  }

  /** Oberster fester Block einer geladenen Spalte (−1 = keiner). */
  surface(x: number, z: number): number {
    const col = this.sim.world.getColumn(x >> 4, z >> 4);
    if (!col) return -1;
    for (let y = col.topSection() * 16 + 15; y > 0; y--) if (IS_OPAQUE[col.getBlock(x & 15, y, z & 15)]) return y;
    return -1;
  }

  /** Darf hier eine feindliche Kreatur entstehen (dunkel, trocken, fester Boden, Platz)? */
  darkEnough(x: number, y: number, z: number, height: number): boolean {
    const w = this.sim.world;
    if (FLUID_KIND[w.getBlock(x, y, z)]) return false; // auch dunkler Meeresgrund ist kein Spawnplatz
    return IS_OPAQUE[w.getBlock(x, y - 1, z)] === 1 && canStand(w, x, y, z, height) && this.sim.lightAt(x, y, z) <= 5;
  }

  private spawnHostiles(): void {
    const sim = this.sim;
    if (sim.rules.difficulty === 0 || sim.tickCount % 4 !== 0) return;
    for (const p of sim.players.values()) {
      if (inRim(p.x)) {
        if (sim.tickCount % 60 === 0) sim.rim.spawn(p, this.hostileCap);
        continue;
      }
      if (this.count(p, true, 96) >= this.hostileCap || this.list.size > this.hostileCap * 4) continue;
      const a = sim.random() * Math.PI * 2;
      const r = 24 + sim.random() * 36;
      const x = Math.floor(p.x + Math.cos(a) * r);
      const z = Math.floor(p.z + Math.sin(a) * r);
      const top = this.surface(x, z);
      if (top < 0) continue;
      const cave = sim.random() < 0.55;
      // Höhlen dürfen höchstens die Hälfte belegen – sonst bliebe die Nacht an der Oberfläche leer
      if (cave && this.caveCount(p) >= this.hostileCap / 2) continue;
      let y = top + 1;
      if (cave) {
        y = Math.max(5, Math.min(top - 4, Math.floor(p.y) + sim.rand(41) - 20));
        for (let k = 0; k < 12 && y > 4 && !IS_OPAQUE[sim.world.getBlock(x, y - 1, z)]; k++) y--;
      }
      if (!this.darkEnough(x, y, z, 2) || !this.farFromPlayers(x, y, z, 24) || sim.rim.guarded(x, y, z)) continue;
      const zone = cave ? sim.caveZone(x, y, z) : CaveZone.Keine;
      const local = cave ? ZONE_WEIGHTS[zone] : BIOME_WEIGHTS[sim.biomeAt(x, z) ?? -1];
      const t = pick(local ?? (cave ? CAVE_WEIGHTS : SURFACE_WEIGHTS), sim.random());
      const n = 1 + (sim.random() < 0.4 ? sim.rand(sim.rules.difficulty + 1) : 0);
      for (let i = 0; i < n; i++) {
        const sx = x + (i ? sim.rand(7) - 3 : 0);
        const sz = z + (i ? sim.rand(7) - 3 : 0);
        const cells = Math.ceil(MOBS[t].height);
        if (this.darkEnough(sx, y, sz, cells) && this.farFromPlayers(sx, y, sz, 24)) this.add(t, sx + 0.5, y, sz + 0.5, { fromCave: cave });
      }
    }
  }

  private spawnAnimals(): void {
    const sim = this.sim;
    const early = sim.tickCount < 400;
    if (!early && sim.tickCount % 200 !== 0) return;
    for (const p of sim.players.values()) {
      const n = this.count(p, false, 72);
      if (n >= (early ? this.animalCap : 4)) continue;
      const a = sim.random() * Math.PI * 2;
      const r = (early ? 14 : 28) + sim.random() * 34;
      const x = Math.floor(p.x + Math.cos(a) * r);
      const z = Math.floor(p.z + Math.sin(a) * r);
      const y = this.surface(x, z) + 1;
      if (y <= 0) continue;
      const ground = sim.world.getBlock(x, y - 1, z);
      if (ground !== GRASS && ground !== SNOWY_GRASS) continue;
      const biome = sim.biomeAt(x, z);
      const fox = biome !== null && FOX_BIOMES.has(biome) && sim.random() < 0.3;
      // Ältere Welten kennen keine Savanne: Dort ziehen die Hüpfer selten über Ebenen
      const hopper = biome === Biome.Savanna ? sim.random() < 0.4 : biome === Biome.Plains && sim.random() < ((sim.generator?.version ?? 5) < 3 ? 0.12 : 0.04);
      const t = hopper ? MobType.Huepfer : fox ? MobType.Moosfuchs : ANIMAL_TYPES[sim.rand(ANIMAL_TYPES.length)];
      const group = fox ? 1 + sim.rand(2) : 2 + sim.rand(3);
      const wool = sim.random() < 0.75 ? 0 : [1, 2, 7][sim.rand(3)];
      for (let i = 0; i < group; i++) {
        const sx = x + sim.rand(5) - 2;
        const sz = z + sim.rand(5) - 2;
        const sy = this.surface(sx, sz) + 1;
        if (Math.abs(sy - y) > 2 || !canStand(sim.world, sx, sy, sz, 2) || sim.world.getBlock(sx, sy - 1, sz) !== ground) continue;
        this.add(t, sx + 0.5, sy, sz + 0.5, { variant: t === MobType.Wollbock ? wool : t === MobType.Huepfer ? sim.rand(3) : 0, age: sim.random() < 0.1 ? -BABY_TICKS : 0 });
      }
    }
  }

  /** Grottlinge in Höhlenteichen, Kristallkrabben zwischen den Kristallen. */
  private spawnCaveLife(): void {
    const { sim } = this;
    if (sim.tickCount % 50 !== 0) return;
    for (const p of sim.players.values()) {
      if (!sim.caveZone(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z))) continue;
      let olms = 0;
      let crabs = 0;
      for (const m of this.list.values()) {
        if (Math.abs(m.x - p.x) > 48 || Math.abs(m.z - p.z) > 48) continue;
        if (m.def.type === MobType.Grottling) olms++;
        else if (m.def.type === MobType.Kristallkrabbe) crabs++;
      }
      for (let k = 0; k < 12; k++) {
        const x = Math.floor(p.x) + sim.rand(41) - 20;
        const z = Math.floor(p.z) + sim.rand(41) - 20;
        let y = Math.floor(p.y) + sim.rand(17) - 8;
        for (let d = 0; d < 6 && y > 2 && sim.world.getBlock(x, y - 1, z) === 0; d++) y--;
        const zone = sim.caveZone(x, y, z);
        const w = sim.world;
        if (olms < 6 && zone && FLUID_KIND[w.getBlock(x, y - 1, z)] === 1 && w.getBlock(x, y, z) === 0) {
          this.add(MobType.Grottling, x + 0.5, y - 0.6, z + 0.5);
          olms++;
        } else if (crabs < 4 && zone === CaveZone.Kristallgrotte && canStand(w, x, y, z, 1) && IS_OPAQUE[w.getBlock(x, y - 1, z)] && this.farFromPlayers(x, y, z, 8)) {
          this.add(MobType.Kristallkrabbe, x + 0.5, y, z + 0.5, { variant: sim.rand(3) });
          crabs++;
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // Speichern
  // -------------------------------------------------------------------------

  serialize(): MobSave[] {
    const out: MobSave[] = [];
    for (const m of this.list.values()) if (m.persistent && m.dying === 0) out.push(m.save());
    return out;
  }

  load(data: unknown): void {
    if (!Array.isArray(data)) return;
    for (const d of data as MobSave[]) {
      const def = MOBS.find((k) => k.key === d?.type);
      if (!def || ![d.x, d.y, d.z].every(Number.isFinite)) continue;
      if (this.list.size > 2000) break;
      const m = this.add(def.type, d.x, d.y, d.z);
      m.persistent = true;
      m.yaw = Number.isFinite(d.yaw) ? d.yaw : 0;
      m.age = Number(d.age) || 0;
      m.variant = Number(d.variant) || 0;
      m.sitting = def.brain === 'begleiter' && m.variant > 0 && !!d.sit;
      m.health = Math.max(1, Math.min(m.maxHealth, Number(d.health) || def.health));
      m.sheared = !!d.sheared;
      m.nectar = Number.isInteger(d.nectar) && d.nectar! >= 0 && d.nectar! <= 6 ? d.nectar! : -1;
      if (d.seed) m.seed = d.seed | 0;
      m.profession = Number(d.profession) || 0;
      m.home = Array.isArray(d.home) && d.home.every(Number.isFinite) ? [d.home[0], d.home[1], d.home[2]] : null;
      m.village = Array.isArray(d.village) && d.village.length === 2 && d.village.every(Number.isFinite) ? [d.village[0], d.village[1]] : null;
    }
  }
}

function pick(weights: [MobType, number][], roll: number): MobType {
  let r = roll * weights.reduce((a, w) => a + w[1], 0);
  for (const [t, w] of weights) if ((r -= w) <= 0) return t;
  return HOSTILE_TYPES[0];
}
