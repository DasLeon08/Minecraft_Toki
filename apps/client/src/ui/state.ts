import { signal } from '@preact/signals';
import type { ItemStack, RaidView, ChapterId, PlayerSnapshot, WindowSnapshot, WorldRules } from '@blockcraft/shared';
import type { Waypoint } from '../map/WorldMap';
import type { ShareState } from '../net/toki';

export type Screen =
  | 'boot'
  | 'menu'
  | 'worlds'
  | 'create'
  | 'settings'
  | 'keys'
  | 'loading'
  | 'playing'
  | 'paused'
  | 'inventory'
  | 'dead'
  | 'goals'
  | 'map'
  | 'book'
  | 'sign'
  | 'loom'
  | 'punch'
  | 'plans'
  | 'multiplayer'
  | 'chat'
  | 'daily'
  | 'dailyEnd'
  | 'error';

export const screen = signal<Screen>('boot');
/** Bildschirm, zu dem «Zurück» aus den Einstellungen führt. */
export const settingsReturn = signal<Screen>('menu');
export const loadingText = signal('');
export const loadingProgress = signal(0);
export const errorText = signal('');
export const notice = signal<string | null>(null);

/** Spielerzustand aus der Simulation (Inventar, Leben, Hunger …). */
export const playerState = signal<PlayerSnapshot | null>(null);
/** Geöffnetes Fenster (Inventar, Werktisch, Schmelze, Truhe). */
export const windowState = signal<WindowSnapshot | null>(null);
export const deathMessage = signal('');
export const selectedSlot = signal(0);
/** Ess-Fortschritt 0–1 (für die Anzeige). */
export const eatProgress = signal(0);
export const pointerLocked = signal(false);
/** Zuletzt mit dem Finger bedient (Knöpfe auf dem Bildschirm statt Maus und Tastatur). */
export const touchMode = signal(false);
/** Was die Knöpfe am Handy gerade bedeuten. */
export const touchInfo = signal<{ flying: boolean; riding: boolean; plan: boolean; cross: boolean }>({ flying: false, riding: false, plan: false, cross: false });
/** Beschreibt eine Bedienung passend zum Gerät: für Maus und Tastatur bzw. für die Finger. */
export const byInput = (keys: string, touch: string): string => (touchMode.value ? touch : keys);
export const underwater = signal(false);
export const showDebug = signal(false);

export interface DebugInfo {
  fps: number;
  frameMs: number;
  x: number;
  y: number;
  z: number;
  chunkX: number;
  chunkZ: number;
  facing: string;
  biome: string;
  light: string;
  loaded: number;
  meshes: number;
  pending: number;
  calls: number;
  triangles: number;
  genMs: number;
  meshMs: number;
  workers: number;
  time: string;
  target: string;
  flying: boolean;
}
export const debugInfo = signal<DebugInfo | null>(null);
/** Wird erhöht, wenn die Texturen neu erzeugt wurden (Icons neu zeichnen). */
export const textureVersion = signal(0);

let noticeTimer: ReturnType<typeof setTimeout> | undefined;
export function showNotice(text: string, ms = 3500): void {
  notice.value = text;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => (notice.value = null), ms);
}

export interface ChatLine {
  from: string;
  text: string;
  system: boolean;
  at: number;
}
/** Chatverlauf im Multiplayer. */
export const chatLog = signal<ChatLine[]>([]);

export interface RoomInfo {
  code: string;
  host: boolean;
  worldName: string;
  players: string[];
}
/** Aktueller Multiplayer-Raum (null im Singleplayer). */
export const roomInfo = signal<RoomInfo | null>(null);
/** Statusmeldung beim Verbinden. */
export const mpStatus = signal('');
/** Tab gehalten: Spielerliste anzeigen. */
export const tabHeld = signal(false);
/** Vorausgefüllter Name (Toki) und Raumcode (Einladung) im Mehrspieler-Menü. */
export const suggestedName = signal('');
export const invitedCode = signal('');
/** Stärke des nächsten Schlags 0–1 (Anzeige am Fadenkreuz; 1 = voll). */
export const attackCharge = signal(1);
/** Kreatur oder Mitspieler im Fadenkreuz. */
export const aiming = signal(false);
/** F1: Anzeigen und Hand ausgeblendet. */
export const hudHidden = signal(false);
/** Schläft gerade: Zahl der Schlafenden / aller Spieler. */
export const sleepInfo = signal<{ sleeping: number; total: number } | null>(null);
export const worldRules = signal<WorldRules | null>(null);
/** Gerade erreichtes Ziel (Einblendung). */
export const goalToast = signal<string | null>(null);
/** Naturkundebuch: entdeckte Einträge, frisch entdeckte und ein gerade gefülltes Kapitel. */
export const codex = signal<ReadonlySet<string>>(new Set());
export const foundToasts = signal<string[]>([]);
export const chapterToast = signal<{ chapter: ChapterId; step: number } | null>(null);
/** Rekorde je Fischart (Zentimeter) und der letzte Fang. */
export const fishRecords = signal<Readonly<Record<string, number>>>({});
export const catchToast = signal<{ fish: string; cm: number; best: boolean; first: boolean; at: number } | null>(null);
/** Anvisierte Kochstelle: Zutaten, Feuer, Restzeit in Sekunden. */
/** Ausgestelltes, auf das man gerade schaut. */
export const exhibitInfo = signal<{ items: ItemStack[]; note: string } | null>(null);
export const potInfo = signal<{ items: number[]; burning: boolean; ready: boolean; served: number; left: number } | null>(null);
/** Blick durch das Fernglas. */
export const zooming = signal(false);
export const burning = signal(false);
/** Schrifttafel, die gerade beschriftet wird. */
/** Inventarplatz der Notenrolle im Stanzfenster. */
export const punchSlot = signal(0);
/** Webstuhl, an dem gerade gemalt wird. */
export const loomAt = signal<{ x: number; y: number; z: number } | null>(null);
export const signEdit = signal<{ x: number; y: number; z: number; lines: string[] } | null>(null);
/** Endgegner in der Nähe: Lebensbalken und brennende Laternen. */
/** Laufender Nachtansturm in der Nähe. */
export const raidInfo = signal<RaidView | null>(null);
export const bossInfo = signal<{ name: string; health: number; lit: number; blind: boolean; kind?: 'koloss' } | null>(null);
/** Laufende Tagesaufgabe: Restzeit in Sekunden, Punkte und erfüllte Aufgaben. */
export const dailyInfo = signal<{ day: number; left: number; points: number; reached: string[]; dead: boolean } | null>(null);
/** Laufende Baustelle eines Bauplans. */
export const buildInfo = signal<{ name: string; done: number; total: number } | null>(null);
/** Bauplan, der beim Öffnen der Liste ausgewählt ist (z. B. von Toki geöffnet). */
export const openedPlan = signal<string | null>(null);
/** Lassen sich Baupläne auf Toki teilen? */
export const shareState = signal<ShareState>('off');
/** Wegpunkte der aktuellen Welt (Karte und Kompass). */
export const mapPoints = signal<Waypoint[]>([]);
/** Zeitpunkt des letzten Treffers (für den roten Rand). */
export const hurtAt = signal(0);
/** Gegenstände, die sich gerade erholen: seit wann und wie lange (Millisekunden). */
export const cooldowns = signal<Record<number, { at: number; ms: number }>>({});
