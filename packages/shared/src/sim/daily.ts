/**
 * Tagesaufgabe: jeden Tag (UTC) dieselbe Welt und dieselben drei Aufgaben für alle, zehn Minuten Zeit, ein Leben.
 * Punkte = Punkte dieses Lebens (Erfahrung, Ziele) + Aufgaben.
 */
import { getItem, getItemByKey } from '../registry/items';
import { hashInts, hashString } from '../util/hash';
import type { PlayerState } from './PlayerState';

export const DAILY_TICKS = 12000;
/** Beginn am Vormittag: Zur Halbzeit geht die Sonne unter. */
export const DAILY_START_TIME = 6000;

export interface DailyTask {
  id: string;
  text: string;
  points: number;
  /** Item-Schlüssel für das Symbol. */
  icon: string;
  done: (p: PlayerState, start: { x: number; z: number }) => boolean;
}

const count = (p: PlayerState, match: (key: string) => boolean): number =>
  p.inventory.main.slots.reduce((n, s) => n + (s && match((getItem(s.id)?.key ?? '').replace(/^.*:/, '')) ? s.count : 0), 0);
function have(id: string, text: string, points: number, key: string, n: number, match = (k: string): boolean => k === key): DailyTask {
  return { id, text, points, icon: key, done: (p) => count(p, match) >= n };
}
const goal = (id: string, text: string, points: number, icon: string): DailyTask => ({ id, text, points, icon, done: (p) => p.goals.has(id) });

/** Leicht, mittel, schwer: Jeder Tag zieht je eine Aufgabe. */
const POOLS: DailyTask[][] = [
  [
    have('staemme', 'Trage 16 Baumstämme bei dir', 40, 'eichenstamm', 16, (k) => k.endsWith('stamm')),
    have('bruchstein', 'Trage 48 Bruchsteine bei dir', 40, 'bruchstein', 48),
    have('fackeln', 'Trage 12 Fackeln bei dir', 50, 'fackel', 12),
    have('bretter', 'Trage 40 Bretter bei dir', 40, 'eichenbretter', 40, (k) => k.endsWith('bretter')),
  ],
  [
    have('kohle', 'Trage 12 Kohle bei dir', 80, 'kohle', 12),
    goal('schmelze', 'Schmelze einen Eisenbarren', 80, 'eisenbarren'),
    { id: 'tief', text: 'Steige unter Höhe 20 hinab', points: 90, icon: 'tiefenstein', done: (p) => p.y < 20 },
    { id: 'weit', text: 'Entferne dich 300 Blöcke vom Start', points: 80, icon: 'kompass', done: (p, s) => Math.hypot(p.x - s.x, p.z - s.z) >= 300 },
    have('kupfer', 'Trage 6 Kupferbarren bei dir', 90, 'kupferbarren', 6),
  ],
  [
    goal('eisen', 'Stelle eine Eisenspitzhacke her', 160, 'eisen_spitzhacke'),
    { id: 'jagd', text: 'Besiege 4 feindliche Kreaturen', points: 160, icon: 'stein_schwert', done: (p) => p.kills >= 4 },
    have('gold', 'Trage 2 Goldbarren bei dir', 180, 'goldbarren', 2),
    have('runen', 'Trage 3 Runenkristalle bei dir', 180, 'runenkristall', 3),
  ],
];

/** Laufende Nummer des Tages in UTC (wechselt um 00:00 UTC, wie Tokis Tagesliste). */
export const dailyDay = (now: number): number => Math.floor(now / 86_400_000);
export const dailySeed = (day: number): number => hashString(`tagesaufgabe:${day}`) & 0x7fffffff;
export const dailyTasks = (day: number): DailyTask[] => POOLS.map((pool, i) => pool[(hashInts(day, i, 31) >>> 0) % pool.length]);

export class DailyRun {
  readonly tasks: DailyTask[];
  readonly reached = new Set<string>();
  ticksLeft = DAILY_TICKS;
  over = false;
  private life = 0;

  constructor(
    readonly day: number,
    private readonly start: { x: number; z: number },
  ) {
    this.tasks = dailyTasks(day);
  }

  get points(): number {
    return this.life + this.tasks.reduce((n, t) => n + (this.reached.has(t.id) ? t.points : 0), 0);
  }

  /** Ein Spieltick; gibt neu erfüllte Aufgaben zurück. Nach dem Tod oder Ablauf ist der Lauf vorbei. */
  tick(p: PlayerState): DailyTask[] {
    if (this.over) return [];
    this.life = p.score;
    const fresh = this.ticksLeft % 10 === 0 ? this.tasks.filter((t) => !this.reached.has(t.id) && t.done(p, this.start)) : [];
    for (const t of fresh) this.reached.add(t.id);
    if (--this.ticksLeft <= 0 || p.dead) this.over = true;
    return fresh;
  }
}

export function dailyIcon(t: DailyTask): number {
  return getItemByKey(t.icon)?.id ?? 0;
}
