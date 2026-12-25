/**
 * Nachrichten zwischen Client und Simulation. Im Singleplayer werden sie
 * direkt übergeben (LocalTransport), im Multiplayer (Phase 3) über WebSocket.
 */
import type { RaidView } from './raids';
import type { ChapterId } from './codexEntries';
import type { ItemEntitySnapshot } from '../entity/ItemEntity';
import type { Slot, WindowKind } from './inventory';
import type { GameMode, PlayerSnapshot } from './PlayerState';
import type { LobbyClientMessage, LobbyServerEvent } from '../net/rooms';
import type { MobSnapshot } from '../mobs/registry';
import type { ObjectSnapshot } from '../entity/objects';
import type { PlaceHit } from './placement';
import type { WorldRules } from './rules';
import type { RuneOffer } from './runes';
import type { TradeView } from '../mobs/trades';
import type { OrderView, VillageView } from './orders';

export type ClientMessage =
  /** Direktes Setzen (Kreativ/Tests). */
  | { t: 'setBlock'; seq: number; x: number; y: number; z: number; id: number }
  | { t: 'startBreak'; x: number; y: number; z: number }
  /** Armschlag (nur fürs Auge der anderen, ohne Wirkung). */
  | { t: 'swing' }
  | { t: 'breakBlock'; seq: number; x: number; y: number; z: number }
  /** Zelle (x, y, z) mit dem Block-Item `id`; `hit` und `yaw` bestimmen die Ausrichtung. */
  | { t: 'placeBlock'; seq: number; x: number; y: number; z: number; id: number; hit?: PlaceHit; yaw?: number; pitch?: number; off?: boolean }
  /** Item aus der Hand auf einen Block anwenden (Hacke, Eimer, Kompost, Feuerstahl …). */
  | { t: 'useItem'; hit: PlaceHit }
  | { t: 'attack'; mob: number }
  | { t: 'attackPlayer'; player: number }
  /** Rechtsklick auf eine Kreatur (füttern, scheren, melken, handeln). */
  | { t: 'useMob'; mob: number }
  | { t: 'drawBow' }
  | { t: 'releaseBow'; cancel?: boolean }
  | { t: 'throwItem' }
  /** Angel auswerfen bzw. einholen. */
  | { t: 'useRod' }
  /** Haupt- und Nebenhand tauschen. */
  | { t: 'swapHands' }
  /** Schild heben bzw. senken. */
  | { t: 'block'; on: boolean }
  /** Text einer Schrifttafel. */
  | { t: 'setText'; x: number; y: number; z: number; lines: string[] }
  /** Aus dem Kahn steigen. */
  | { t: 'dismount' }
  | { t: 'wake' }
  | { t: 'runeChoose'; index: number }
  | { t: 'trade'; index: number }
  /** Auftrag des Siedlers im offenen Fenster annehmen/abgeben bzw. einen laufenden (`index`) aufgeben. */
  | { t: 'order'; act: 'accept' | 'deliver' | 'drop'; index?: number }
  /** Rezept aus dem Rezeptbuch ins Raster legen. */
  | { t: 'recipe'; index: number; all: boolean }
  /** Doppelklick: gleiche Items am Mauszeiger sammeln. */
  | { t: 'windowCollect' }
  | { t: 'setRules'; rules: Partial<WorldRules> }
  /** `hy` = Höhe des Treffers im Block (0–1), wo es darauf ankommt. */
  | { t: 'useBlock'; x: number; y: number; z: number; hy?: number }
  /** Am Webstuhl: Muster auf die Fahne oder den Schild in diesem Inventarplatz weben. */
  | { t: 'weave'; x: number; y: number; z: number; slot: number; design: string }
  /** Melodie in die Notenrolle in diesem Inventarplatz stanzen. */
  | { t: 'punch'; slot: number; tune: string }
  /** Erster Schlag auf Rahmen oder Vitrine: nur den Inhalt herausnehmen. */
  | { t: 'knock'; x: number; y: number; z: number }
  | { t: 'openInventory' }
  | { t: 'closeWindow' }
  | { t: 'windowClick'; slot: number; button: 0 | 1; shift: boolean }
  | { t: 'windowSwap'; slot: number; hotbar: number }
  /** Kreativ: Item an den Cursor nehmen (id 0 = Cursor leeren). */
  | { t: 'creativePick'; id: number; count: number }
  | { t: 'pickBlock'; id: number }
  | { t: 'selectSlot'; slot: number }
  | { t: 'eat'; off?: boolean }
  | { t: 'drop'; all: boolean }
  | { t: 'respawn' }
  /** Bauplan einsetzen: Text des Plans, Ecke mit den kleinsten Koordinaten, Vierteldrehungen. */
  | { t: 'build'; plan: string; x: number; y: number; z: number; rot: number }
  | { t: 'stopBuild' }
  | { t: 'setMode'; mode: GameMode }
  | {
      t: 'playerState';
      x: number;
      y: number;
      z: number;
      yaw: number;
      pitch: number;
      inWater: boolean;
      eyesInWater: boolean;
      sprinting: boolean;
      jumped: boolean;
      /** Fallhöhe beim Aufkommen in diesem Tick (0 = nicht gelandet). */
      landedFrom: number;
      onGround?: boolean;
      sneaking?: boolean;
      inLava?: boolean;
      onLadder?: boolean;
      /** Wird gerade von einem Geysir getragen. */
      steam?: boolean;
      /** Fährt gerade an einer Seilrutsche. */
      zip?: boolean;
      /** Lage des selbst gesteuerten Kahns: x, y, z, Drehung. */
      ride?: [number, number, number, number];
      /** In der Lore: vorwärts (1) oder rückwärts (−1) anschieben, bezogen auf die Blickrichtung. */
      drive?: number;
    };

export interface WindowSnapshot {
  id: number;
  kind: WindowKind;
  slots: Slot[];
  burn?: number;
  burnMax?: number;
  cook?: number;
  /** Runentisch: drei Angebote und Zahl der Bücherregale. */
  offers?: (RuneOffer | null)[];
  shelves?: number;
  /** Amboss: Preis in Stufen. */
  anvilCost?: number;
  /** Siedler: Name und Handelsangebote. */
  trades?: TradeView[];
  title?: string;
  order?: OrderView;
  village?: VillageView;
}

export type SoundName =
  | 'break'
  | 'place'
  | 'hurt'
  | 'eat'
  | 'pickup'
  | 'toolBreak'
  | 'splash'
  | 'open'
  | 'death'
  | 'door'
  | 'hoe'
  | 'bucket'
  | 'bow'
  | 'hit'
  | 'arrowHit'
  | 'explosion'
  | 'fuse'
  | 'fizz'
  | 'xp'
  | 'levelUp'
  | 'rune'
  | 'anvil'
  | 'shear'
  | 'thunder'
  | 'trade'
  | 'mobIdle'
  | 'mobHurt'
  | 'mobDeath'
  | 'burst'
  | 'stomp'
  | 'click'
  | 'note'
  | 'piston'
  | 'dispense'
  | 'shield'
  | 'order'
  | 'roll'
  | 'bell'
  | 'drink'
  | 'simmer'
  | 'wisp'
  | 'horn'
  | 'chime';

export type ParticleKind = 'break' | 'hit' | 'crit' | 'smoke' | 'spores' | 'heart' | 'splash' | 'flame' | 'crumble' | 'rune' | 'land' | 'growth' | 'explosion' | 'note' | 'steam' | 'leaf' | 'ash' | 'bubble' | 'frost';

export type WeatherKind = 0 | 1 | 2;

export type ServerEvent =
  | { t: 'blockChanged'; x: number; y: number; z: number; id: number }
  | { t: 'rejected'; seq: number; reason: string }
  | { t: 'time'; ticks: number }
  | { t: 'player'; state: PlayerSnapshot }
  | { t: 'window'; window: WindowSnapshot | null }
  | { t: 'items'; list: ItemEntitySnapshot[] }
  | { t: 'mobs'; list: MobSnapshot[] }
  | { t: 'objects'; list: ObjectSnapshot[] }
  /** Schub auf den eigenen Spieler (Rückstoss, Explosion). */
  | { t: 'push'; vx: number; vy: number; vz: number }
  /** Eigener Spieler wurde getroffen; `yaw` = Richtung zur Quelle (für das Kamera-Wackeln). */
  | { t: 'hurt'; yaw: number }
  | { t: 'particles'; kind: ParticleKind; x: number; y: number; z: number; count: number; block?: number }
  | { t: 'explosion'; x: number; y: number; z: number; power: number }
  /** Ein Sternenbrocken fällt: Einschlagsort, Herkunftsrichtung und Flugzeit in Ticks. */
  | { t: 'star'; x: number; y: number; z: number; dx: number; dz: number; ticks: number }
  /** Wetter: 0 = klar, 1 = Regen, 2 = Gewitter. */
  | { t: 'weather'; kind: WeatherKind }
  | { t: 'rules'; rules: WorldRules }
  | { t: 'sleep'; sleeping: number; total: number }
  | { t: 'notice'; text: string }
  /** Ein Gegenstand muss sich erholen: Die Schnellleiste zeigt, wie lange noch. */
  | { t: 'cooldown'; item: number; ticks: number }
  /** Klangschale: Was der Klang ringsum gefunden hat, [x, y, z, Block]. */
  | { t: 'echo'; x: number; y: number; z: number; list: [number, number, number, number][] }
  | { t: 'goal'; id: string }
  /** `mob` = Kreaturentyp für artspezifische Laute. */
  | { t: 'sound'; name: SoundName; x: number; y: number; z: number; block?: number; mob?: number; pitch?: number }
  | { t: 'teleport'; x: number; y: number; z: number }
  /** Ein- bzw. ausgestiegen (`mob` = 0); Lage des Kahns beim Einsteigen. */
  | { t: 'ride'; mob: number; seat: number; x: number; y: number; z: number; yaw: number; cart?: boolean; hopper?: boolean; ray?: boolean }
  /** Ort auf der Karte eintragen (Auftrag). */
  | { t: 'mark'; x: number; z: number; name: string }
  /** Naturkundebuch: ganzer Stand (beim Beitreten) bzw. ein neuer Eintrag; `+` am Ende = Zusatzwissen. */
  | { t: 'codex'; ids: string[]; fish: Record<string, number> }
  /** Fisch an der Angel: Art und Grösse, `best` = persönlicher Rekord. */
  | { t: 'catch'; fish: string; cm: number; best: boolean; first: boolean }
  | { t: 'found'; id: string }
  /** Kapitel zu einem bzw. zwei Dritteln oder ganz gefüllt (`step` 0–2): Belohnung liegt im Inventar. */
  | { t: 'chapter'; chapter: ChapterId; step: number }
  /** Truhendeckel geht auf bzw. zu. */
  | { t: 'lid'; x: number; y: number; z: number; open: boolean }
  /** Inhalt und Zustand einer Kochstelle. */
  | { t: 'pot'; x: number; y: number; z: number; items: number[]; cook: number; burn: number; ready: boolean; served: number }
  /** Inhalt von Schaurahmen, Vitrine oder Rüstungsständer. */
  | { t: 'show'; x: number; y: number; z: number; items: Slot[]; turn: number }
  /** Eine Spieldose beginnt einen Durchgang (leere Melodie = sie hält an). */
  | { t: 'tune'; x: number; y: number; z: number; tune: string }
  /** Stand eines Nachtansturms in der Nähe (null = vorbei). */
  | { t: 'raid'; raid: RaidView | null }
  /** Verbindungen einer Seilrolle. */
  | { t: 'links'; x: number; y: number; z: number; links: [number, number, number][] }
  /** Angefangenes Seil in der eigenen Hand (null = losgelassen). */
  | { t: 'ropeFrom'; at: [number, number, number] | null }
  /** Losfahren: von Rolle `at` zu Rolle `to`; `from` und `end` sind die Enden des Seils. */
  | { t: 'zip'; at: [number, number, number]; to: [number, number, number]; from: [number, number, number]; end: [number, number, number] }
  /** Text einer Schrifttafel hat sich geändert. */
  | { t: 'text'; x: number; y: number; z: number; lines: string[] }
  /** Webstuhl benutzt: Malfenster öffnen. */
  | { t: 'loom'; x: number; y: number; z: number }
  /** Eigene Tafel gesetzt oder angeklickt: Eingabefenster öffnen. */
  | { t: 'editText'; x: number; y: number; z: number; lines: string[] }
  /** Fortschritt beim Einsetzen eines Bauplans. */
  | { t: 'build'; name: string; done: number; total: number; skipped: number; end: boolean }
  /** Blick durch eine Sternenlinse: Orte in der Nähe auf der Karte eintragen. */
  | { t: 'lens'; x: number; y: number; z: number }
  /** Reise durch die Linse: weit entferntes Ziel, erst laden, dann weiterspielen. */
  | { t: 'travel'; x: number; y: number; z: number }
  /** Lebensbalken eines Endgegners (`health` 0 und leerer Name = vorbei). */
  | { t: 'boss'; name: string; health: number; lit: number; blind: boolean; kind?: 'koloss' }
  | { t: 'death'; message: string };

/** Alles, was ein Client senden bzw. empfangen kann (Spiel + Räume). */
export type AnyClientMessage = ClientMessage | LobbyClientMessage;
export type AnyServerEvent = ServerEvent | LobbyServerEvent;

export interface Transport {
  send(msg: ClientMessage): void;
  onEvent(listener: (ev: ServerEvent) => void): () => void;
  /** Teilen Client und Simulation dieselbe Welt (Singleplayer)? */
  readonly sharesWorld: boolean;
  close(): void;
}
