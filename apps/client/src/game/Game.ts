/**
 * Eine laufende Spielsitzung: verbindet Welt, Simulation (lokal) bzw. Server (Multiplayer),
 * Worker, Renderer, Spieler, Sound und Speicherung.
 */
import {
  AABB,
  AIR,
  applyBlockChange,
  BIOME_NAMES,
  cleanRules,
  collides,
  createGenerator,
  isDry,
  isSnowy,
  selectionBoxes,
  Frame,
  ChunkColumn,
  cleanSign,
  columnIndex,
  columnKey,
  createBlockEntity,
  Effect,
  BLUEPRINT,
  LANDMARK_KINDS,
  LANDMARK_NAMES,
  DEFAULT_HOTBAR,
  encodeColumn,
  getBlock,
  getItem,
  CAVE_ZONE_NAMES,
  DailyRun,
  inRim,
  villageName,
  isValidItem,
  LightEngine,
  LocalTransport,
  maxStack,
  raycast,
  Sim,
  type Blueprint,
  type Cell,
  type RayHit,
  type WorldGenerator,
  type WorldRules,
  TICK_SECONDS,
  TICKS_PER_SECOND,
  WATER,
  World,
  type AnyServerEvent,
  type ClientMessage,
  type LobbyServerEvent,
  type PlayerSnapshot,
  type PlayerState,
  type ServerEvent,
  type Transport,
  HopperBody,
  DIVE_HELMET,
  RayBody,
  COOK_TICKS,
  CALM,
  skyAt,
  windAt,
  RAINBOW_TICKS,
  ROPE,
  cleanLinks,
  Biome,
  isSandy,
  blockEntityTypeFor,
  CHART_SPANS,
  exhibitAt,
  exhibitItems,
  isExhibit,
  STAND_POSES,
  WORLD_CHART,
  type ExhibitEntity,
  tuneName,
  type Tune,
} from '@blockcraft/shared';
import * as THREE from 'three';
import type { BinaryFrame, WsTransport } from '../net/WsTransport';
import { PlayerRenderer } from '../render/PlayerRenderer';
import { Sound } from '../audio/Sound';
import { TunePlayer } from '../audio/TunePlayer';
import { env, testMode, workerCount } from '../config/env';
import { Input } from '../input/Input';
import { keybindings, keyLabel } from '../input/keybindings';
import { PlanTool } from '../plans/PlanTool';
import { WorldMap } from '../map/WorldMap';
import { EAT_SECONDS, PlayerController } from '../player/PlayerController';
import { entityLight, type LightEnv } from '../render/entityLight';
import { Ambience } from '../render/Ambience';
import { Renderer } from '../render/Renderer';
import { rememberDaily } from '../ui/dailyBest';
import { tokiAchievement, tokiEvent, tokiScore } from '../net/toki';
import { settings } from '../settings';
import { copySoon, copyWorld } from '../storage/cloud';
import type { WorldMeta, WorldStore } from '../storage/WorldStore';
import {
  aiming,
  attackCharge,
  burning,
  chatLog,
  dailyInfo,
  deathMessage,
  goalToast,
  hudHidden,
  mapPoints,
  notice,
  bossInfo,
  raidInfo,
  buildInfo,
  loomAt,
  punchSlot,
  signEdit,
  hurtAt,
  cooldowns,
  sleepInfo,
  worldRules,
  debugInfo,
  eatProgress,
  loadingProgress,
  loadingText,
  playerState,
  pointerLocked,
  touchInfo,
  touchMode,
  byInput,
  screen,
  selectedSlot,
  showDebug,
  showNotice,
  roomInfo,
  tabHeld,
  underwater,
  windowState,
  chapterToast,
  codex,
  foundToasts,
  zooming,
  exhibitInfo,
  potInfo,
  catchToast,
  fishRecords,
} from '../ui/state';
import { ChunkStreamer } from '../world/ChunkStreamer';
import { WorkerPool } from '../workers/WorkerPool';

const AUTOSAVE_SECONDS = 30;
const SPAWN_RADIUS = 3;

export type JoinedInfo = Extract<LobbyServerEvent, { t: 'joined' }>;

export interface RemoteSession {
  transport: WsTransport;
  joined: JoinedInfo;
}

export interface GameOptions {
  /** Benchmark: nichts speichern, automatischer Kameraflug. */
  bench?: { seconds: number };
  /** Tagesaufgabe (Nummer des Tages): eigene Welt ohne Speichern, begrenzte Zeit. */
  daily?: number;
  /** Multiplayer: Verbindung zum Server (sonst Singleplayer mit lokaler Simulation). */
  remote?: RemoteSession;
}

export interface BenchResult {
  avgFps: number;
  low1Fps: number;
  frames: number;
  seconds: number;
  renderDistance: number;
  calls: number;
  triangles: number;
}

export class Game {
  readonly world = new World();
  readonly light = new LightEngine(this.world);
  readonly sim: Sim;
  readonly transport: Transport;
  readonly renderer: Renderer;
  readonly input: Input;
  readonly player: PlayerController;
  readonly sound = new Sound();
  /** Spieldosen in der Welt und das Vorhören im Stanzfenster. */
  private readonly tunes = new TunePlayer(this.sound);
  private readonly preview = new TunePlayer(this.sound);
  /** Spielerzustand in der Simulation (nur Singleplayer direkt zugreifbar). */
  readonly simPlayer: PlayerState;
  /** Multiplayer-Sitzung (null im Singleplayer). */
  readonly remote: RemoteSession | null;
  readonly players: PlayerRenderer;
  readonly map: WorldMap;
  private daily: DailyRun | null = null;
  private remoteTime = 0;
  private readonly pendingHostWrites = new Set<Promise<void>>();
  private syncWaiter: (() => void) | null = null;
  /** Chunks, die vor dem Start des Streamers ankommen (dürfen nicht verloren gehen). */
  private earlyFrames: BinaryFrame[] = [];
  private leaving = false;
  private pool: WorkerPool | null = null;
  private streamer: ChunkStreamer | null = null;
  readonly generator: WorldGenerator;
  private savedKeys = new Set<number>();
  private readonly pendingSaves = new Map<number, Uint8Array>();
  private running = false;
  private raf = 0;
  private last = 0;
  private acc = 0;
  private seconds = 0;
  private sinceSave = 0;
  private saving: Promise<void> | null = null;
  private suppressPause = false;
  private phase: 'loading' | 'playing' = 'loading';
  private spawn = { x: 0.5, y: 80, z: 0.5 };
  private hasSave = false;
  private startedAt = 0;
  private stepDistance = 0;
  /** Aktuelles Wetter (0 klar, 1 Regen, 2 Gewitter). */
  private weather: 0 | 1 | 2 = 0;
  /** Himmelsereignisse, weich ein- und ausgeblendet. */
  private readonly skyNow = { meteors: 0, fog: 0, storm: 0, aurora: 0, rainbow: 0, ash: 0 };
  private rainbowUntil = 0;
  private ambience!: Ambience;
  private windNoise = 0;
  private biome = 0;
  private biomeKey = '';
  /** Kamera: 0 = Ich-Ansicht, 1 = von hinten, 2 = von vorn. */
  private view: 0 | 1 | 2 = 0;
  /** In dieser Sitzung schon gemeldete Bestwerte. */
  private readonly best = { score: 0, days: 0 };
  /** Zähler der eigenen Schläge (löst die Armbewegung der eigenen Figur aus). */
  private swings = 0;
  private swingSent = -1;
  private readonly chest = new THREE.Vector3();
  private readonly handLight: [number, number, number] = [1, 1, 1];
  private lightning = 8;
  /** Bildschirm im vorherigen Frame (verhindert doppelte Tastenverarbeitung durch UI und Spiel). */
  private prevScreen = screen.value;
  /** Zeit bis zum Spawn in ms (für Tests/Statistik). */
  spawnMs = 0;
  private fpsFrames = 0;
  private fpsTime = 0;
  private fps = 0;
  private frameMs = 0;
  private benchFrames: number[] = [];
  readonly planTool: PlanTool;
  /** Mit dem Bauplan in der Hand reicht der Blick weiter als der Arm. */
  private planTarget: RayHit | null = null;
  private benchStart = 0;
  benchResult: BenchResult | null = null;
  private readonly cleanups: (() => void)[] = [];

  constructor(
    private readonly container: HTMLElement,
    private readonly store: WorldStore | null,
    readonly meta: WorldMeta,
    private readonly options: GameOptions = {},
  ) {
    this.generator = createGenerator(meta.seed, meta.genVersion ?? 2);
    // Gäste behalten die Karte einer fremden Welt nur für diese Sitzung
    this.map = new WorldMap(options.bench || options.daily !== undefined || (options.remote && !options.remote.joined.host) ? null : meta.id, this.world, this.generator);
    this.map.onPoints = () => (mapPoints.value = this.map.points);
    mapPoints.value = [];
    void this.map.load();
    this.sim = new Sim({
      world: this.world,
      light: this.light,
      time: meta.time,
      dayLengthTicks: env.VITE_DAY_LENGTH_SECONDS * TICKS_PER_SECOND,
      mode: meta.mode,
      seed: meta.seed,
      rules: cleanRules(meta.rules),
      spawnMobs: !options.bench && !options.remote,
      generator: this.generator,
    });
    worldRules.value = options.remote?.joined.rules ?? this.sim.rules;
    this.sim.weather = meta.weather ?? 0;
    this.weather = this.sim.weather;
    this.simPlayer = this.sim.addPlayer(1, meta.mode);
    this.remote = options.remote ?? null;
    this.transport = this.remote ? this.remote.transport : new LocalTransport(this.sim, 1);
    this.renderer = new Renderer(container, meta.seed);
    this.input = new Input(this.renderer.canvas);
    this.players = new PlayerRenderer(() => this.remote?.joined.playerId ?? null, this.renderer.figures, this.renderer.models);
    this.player = new PlayerController(this.world, this.input, (m) => this.sendFromPlayer(m), this.renderer.mobs, this.players);
    this.player.creative = meta.mode === 'creative';
    codex.value = new Set();
    foundToasts.value = [];
    chapterToast.value = null;
    catchToast.value = null;
    fishRecords.value = {};
    if (options.bench || options.daily !== undefined) this.sim.codex.enabled = this.sim.sky.enabled = this.sim.raids.enabled = this.sim.caravan.enabled = false;
    this.player.onHint = (text) => showNotice(`${text}.`);
    this.ambience = new Ambience(this.renderer.particles);
    this.ambience.onBubble = (x, y, z) => this.sound.bubble(x, y, z);
    this.player.time = () => this.time;
    this.player.onSwing = () => {
      this.swings++;
      this.renderer.hand.swing();
      // Mitspieler sehen den Schlag; beim Abbauen kommt der Aufruf in jedem Bild
      if (this.remote && this.seconds - this.swingSent > 0.15) {
        this.swingSent = this.seconds;
        this.transport.send({ t: 'swing' });
      }
    };
    this.player.onLeap = (power) => {
      const b = this.player.body;
      const below = this.world.getBlock(Math.floor(b.x), Math.floor(b.y - 1.2), Math.floor(b.z));
      this.sound.step(below, true);
      if (power > 0.3) {
        this.sound.leap(power);
        if (below) this.renderer.particles.emit('land', b.x, b.y - 0.9, b.z, Math.round(6 + power * 16), below);
      }
    };
    this.player.onUsed = () => this.renderer.hand.dip();
    this.player.onChew = (item) => {
      this.renderer.particles.crumbs(this.player.eyeAt, this.player.lookDir(), item);
      this.sound.chew();
    };
    this.player.onLook = (y, p) => this.renderer.hand.look(y, p);
    this.player.onChip = (t) => {
      this.renderer.particles.chip(t.x + t.hx, t.y + t.hy, t.z + t.hz, t.nx, t.ny, t.nz, t.id);
      this.sound.dig(t.id, t.x + 0.5, t.y + 0.5, t.z + 0.5);
    };
    this.player.onPredict = (cells) => this.predict(cells);
    this.planTool = new PlanTool({
      world: this.world,
      send: (m) => this.transport.send(m),
      notice: (t) => showNotice(t),
      onSelection: () => this.openPlans(),
    });
    this.player.onSketch = () => this.readSketch();
    this.player.onChart = () => this.openMap();
    this.player.onRoll = () => this.openPunch();
    this.tunes.onStep = ([x, y, z], rows) => rows.slice(0, 2).forEach((r) => this.renderer.particles.emit('note', x + (Math.random() - 0.5) * 0.3, y + 0.5, z, 1, r * 2 + 1));
    this.player.onPlan = (use) => (use ? this.planTool.use(this.planTarget) : this.planTool.cancel());
    this.renderer.scene.add(this.players.group, this.planTool.group);
    this.players.boats = this.renderer.mobs;
    this.renderer.objects.rodTip = (id) => {
      if (id !== (this.remote?.joined.playerId ?? 1)) return this.players.rodTip(id);
      const cam = this.renderer.camera;
      // Ich-Ansicht: Spitze der gehaltenen Angel, sonst neben der eigenen Figur
      if (this.view === 0) {
        // Die Hand hat eine eigene Kamera: Bildpunkt der Rutenspitze in die Welt zurückrechnen
        const dir = new THREE.Vector3(1.24 / cam.aspect, -0.05, 0.5).unproject(cam).sub(cam.position).normalize();
        return dir.multiplyScalar(1.2).add(cam.position);
      }
      const { body, yaw } = this.player;
      return new THREE.Vector3(body.x - Math.sin(yaw) * 1.1 + Math.cos(yaw) * 0.35, body.y + 1.75, body.z - Math.cos(yaw) * 1.1 - Math.sin(yaw) * 0.35);
    };
    if (this.remote) {
      const t = this.remote.transport;
      this.remoteTime = this.remote.joined.time;
      this.cleanups.push(t.onAny((ev) => this.onServerEvent(ev)));
      this.cleanups.push(t.onBinary((f) => this.onFrame(f)));
      this.cleanups.push(t.onClose((reason) => this.onDisconnect(reason)));
    } else {
      this.cleanups.push(this.transport.onEvent((ev) => this.onServerEvent(ev)));
    }
  }

  /** Nachrichten des Spielers; im Multiplayer werden Blockänderungen sofort vorhergesagt. */
  private sendFromPlayer(m: ClientMessage): void {
    if (this.remote) {
      if (m.t === 'breakBlock') applyBlockChange(this.world, this.light, m.x, m.y, m.z, AIR);
    }
    this.transport.send(m);
  }

  /** Mehrspieler: gesetzte Zellen sofort zeigen, der Server bestätigt oder korrigiert sie. */
  private predict(cells: Cell[]): void {
    if (this.remote) for (const c of cells) applyBlockChange(this.world, this.light, c.x, c.y, c.z, c.id);
  }

  private onFrame(f: BinaryFrame): void {
    if (f.type === Frame.Chunk) {
      if (this.streamer) this.streamer.inject(f.cx, f.cz, f.data);
      else this.earlyFrames.push(f);
    }
    else if (f.type === Frame.Sync && this.store && this.remote?.joined.host) {
      // Rück-Sync des Servers: veränderte Chunks in der eigenen Welt speichern
      const w = this.store.saveChunks(this.meta.id, [{ cx: f.cx, cz: f.cz, data: f.data.slice() }]);
      this.pendingHostWrites.add(w);
      void w.finally(() => this.pendingHostWrites.delete(w));
    }
  }

  private onDisconnect(reason: string): void {
    if (this.leaving || !this.running) return;
    showNotice(reason || 'Verbindung zum Server getrennt.', 8000);
    this.leaving = true;
    // Zurück ins Menü (asynchron, damit Listener sauber enden)
    setTimeout(() => window.dispatchEvent(new CustomEvent('bc:disconnected')), 0);
  }

  async start(): Promise<void> {
    this.startedAt = performance.now();
    screen.value = 'loading';
    loadingText.value = 'Welt wird vorbereitet …';
    loadingProgress.value = 0;
    playerState.value = null;
    windowState.value = null;

    this.pool = new WorkerPool(workerCount());
    await this.pool.broadcast({ op: 'init', seed: this.meta.seed, genVersion: this.generator.version });

    const store = this.options.bench || this.remote ? null : this.store;
    const p = this.simPlayer;
    if (this.remote) {
      const j = this.remote.joined;
      this.hasSave = true;
      this.spawn = { ...j.position };
      this.player.creative = j.mode === 'creative';
      this.weather = j.weather;
      roomInfo.value = { code: j.code, host: j.host, worldName: j.worldName, players: [] };
      chatLog.value = [];
    }
    if (store) {
      this.savedKeys = await store.listChunkKeys(this.meta.id);
      const save = await store.loadPlayer(this.meta.id);
      if (save) {
        this.hasSave = true;
        this.spawn = { x: save.x, y: save.y, z: save.z };
        this.player.yaw = save.yaw;
        this.player.pitch = save.pitch;
        this.player.body.flying = save.flying;
        if (save.state) p.restore(save.state);
        else if (save.hotbar) {
          // Migration aus Phase 1: Hotbar-Blöcke als volle Stapel
          save.hotbar.forEach((id, i) => {
            if (isValidItem(id)) p.inventory.main.slots[i] = { id, count: maxStack(id) };
          });
          p.selected = save.selected ?? 0;
        }
      }
      this.sim.loadItems(await store.loadItems(this.meta.id));
      this.sim.mobs.load(await store.loadMobs(this.meta.id));
    }
    if (!this.hasSave && !this.remote) {
      const s = this.generator.findSpawn();
      this.spawn = this.options.bench ? { x: 0.5, y: 110, z: 0.5 } : s;
      if (this.options.bench) this.player.body.flying = true;
      if (this.meta.mode === 'creative') DEFAULT_HOTBAR.forEach((id, i) => (p.inventory.main.slots[i] = { id, count: maxStack(id) }));
    }
    selectedSlot.value = p.selected;
    this.player.selected = p.selected;
    this.player.body.setPosition(this.spawn.x, this.spawn.y, this.spawn.z);
    p.x = this.spawn.x;
    p.y = this.spawn.y;
    p.z = this.spawn.z;
    this.sim.spawn = { ...this.spawn };
    p.dirty = true;

    this.streamer = new ChunkStreamer(this.world, this.light, this.pool, this.renderer.chunks, {
      savedKeys: this.savedKeys,
      loadSaved: async (cx, cz) => {
        const pending = this.pendingSaves.get(columnKey(cx, cz));
        if (pending) return pending;
        return this.store?.loadChunk(this.meta.id, cx, cz);
      },
      onUnload: (col) => {
        if (col.modified && !this.remote) this.saveUnloaded(col);
      },
      remote: !!this.remote,
    });
    this.renderer.lids.onHide = (x, y, z, hidden) => this.streamer?.hide(x, y, z, hidden);
    this.applySettings();
    // Zentrum setzen und vorab angekommene Chunks übernehmen
    this.streamer.update(this.spawn.x, this.spawn.y, this.spawn.z, 0);
    for (const f of this.earlyFrames) this.streamer.inject(f.cx, f.cz, f.data);
    this.earlyFrames = [];

    // Pointer-Lock-Wechsel → Pause
    this.input.onLockChange = (locked): void => {
      pointerLocked.value = locked;
      if (locked) {
        this.sound.resume();
        if (screen.value === 'paused') screen.value = 'playing';
        // Die Maus wurde verspätet eingefangen, inzwischen ist aber ein Fenster offen: wieder freigeben
        else if (screen.value !== 'playing') {
          this.suppressPause = true;
          this.input.unlock();
          return;
        }
      } else if (screen.value === 'playing' && !this.suppressPause && this.phase === 'playing') {
        screen.value = 'paused';
      }
      this.suppressPause = false;
    };
    const onHide = (): void => {
      if (document.visibilityState === 'hidden') void this.save();
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onHide);
    this.cleanups.push(() => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onHide);
    });
    // Versehentliches Schliessen (z. B. Strg+W) während des Spielens abfangen
    const onLeave = (e: BeforeUnloadEvent): void => {
      if (screen.value !== 'playing' || this.options.bench || testMode) return;
      void this.save();
      e.preventDefault();
    };
    window.addEventListener('beforeunload', onLeave);
    this.cleanups.push(() => window.removeEventListener('beforeunload', onLeave));
    this.cleanups.push(settings.subscribe(() => this.applySettings()));
    this.renderer.canvas.addEventListener('click', this.onCanvasClick);
    this.cleanups.push(() => this.renderer.canvas.removeEventListener('click', this.onCanvasClick));

    this.running = true;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  /** Diagnose für Tests. */
  debugStream(): Record<string, unknown> {
    return {
      phase: this.phase,
      spawn: this.spawn,
      loaded: this.world.columns.size,
      pending: this.streamer?.pendingMeshes,
      loading: this.streamer?.loadingCount,
      meshes: this.renderer.chunks.count,
      progress: this.streamer?.areaProgress(this.spawn.x, this.spawn.z, 3),
      rd: this.streamer?.renderDistance,
      poolBusy: this.pool?.busy,
    };
  }

  /** Noch zu ladende bzw. zu meshende Arbeit (für Tests/Aufnahmen). */
  get pendingWork(): number {
    return (this.streamer?.pendingMeshes ?? 0) + (this.streamer?.loadingCount ?? 0);
  }

  get mode(): 'creative' | 'survival' {
    if (this.remote) return playerState.value?.mode ?? this.remote.joined.mode;
    return this.simPlayer.mode;
  }

  get isDead(): boolean {
    return this.remote ? !!playerState.value?.dead : this.simPlayer.dead;
  }

  /** Aktuelle Spielzeit in Ticks. */
  get time(): number {
    return this.remote ? this.remoteTime : this.sim.time;
  }

  get dayLengthTicks(): number {
    return this.remote ? this.remote.joined.dayLengthTicks : this.sim.dayLengthTicks;
  }

  sendChat(text: string): void {
    const t = text.trim();
    if (t && this.remote) this.remote.transport.sendAny({ t: 'chat', text: t });
  }

  private onServerEvent(ev: ServerEvent | AnyServerEvent): void {
    switch (ev.t) {
      case 'blockChanged':
        this.ambience.changed(ev.x, ev.z);
        if (this.remote) applyBlockChange(this.world, this.light, ev.x, ev.y, ev.z, ev.id);
        break;
      case 'time':
        if (this.remote) this.remoteTime = ev.ticks;
        break;
      case 'players':
        this.players.sync(ev.list);
        if (roomInfo.value) roomInfo.value = { ...roomInfo.value, players: ev.list.map((p) => p.name) };
        break;
      case 'chat':
        chatLog.value = [...chatLog.value.slice(-49), { from: ev.from, text: ev.text, system: !!ev.system, at: Date.now() }];
        break;
      case 'hostState':
        if (this.store && this.remote?.joined.host) {
          this.meta.time = ev.time;
          this.meta.lastPlayed = Date.now();
          const w = Promise.all([
            this.store.savePlayer({
              worldId: this.meta.id,
              x: ev.position.x,
              y: ev.position.y,
              z: ev.position.z,
              yaw: this.player.yaw,
              pitch: this.player.pitch,
              flying: false,
              selected: selectedSlot.value,
              state: ev.player,
            }),
            this.store.saveEntities(this.meta.id, ev.items, ev.mobs),
            this.store.putWorld({ ...this.meta, rules: ev.rules }),
          ]).then(() => undefined);
          this.pendingHostWrites.add(w);
          void w.finally(() => this.pendingHostWrites.delete(w));
        }
        break;
      case 'syncDone':
        this.syncWaiter?.();
        break;
      case 'roomClosed':
        this.leaving = true;
        showNotice(ev.reason, 8000);
        setTimeout(() => window.dispatchEvent(new CustomEvent('bc:disconnected')), 0);
        break;
      case 'player': {
        playerState.value = ev.state;
        this.player.state = ev.state;
        this.player.creative = ev.state.mode === 'creative';
        burning.value = ev.state.fire;
        this.reportScore(ev.state);
        if (ev.state.dead && screen.value !== 'dead' && this.phase === 'playing') this.showDeath();
        // Schlafen/Aufwachen: Figur ins Bett bzw. daneben stellen
        if (ev.state.sleeping !== this.wasSleeping) this.onSleepChange(ev.state.sleeping);
        if (ev.state.selected !== selectedSlot.value && !this.remote) {
          selectedSlot.value = ev.state.selected;
          this.player.selected = ev.state.selected;
        }
        break;
      }
      case 'window':
        windowState.value = ev.window;
        if (ev.window && screen.value === 'playing') {
          this.suppressPause = true;
          screen.value = 'inventory';
          this.input.unlock();
        } else if (!ev.window && screen.value === 'inventory') {
          screen.value = 'playing';
          void this.lock(true);
        }
        break;
      case 'items':
        this.renderer.items.sync(ev.list, this.chest);
        break;
      case 'mobs':
        this.renderer.mobs.sync(ev.list);
        break;
      case 'objects':
        this.renderer.objects.sync(ev.list);
        break;
      case 'push':
        this.player.push(ev.vx, ev.vy, ev.vz);
        break;
      case 'hurt':
        this.player.hurt(ev.yaw);
        hurtAt.value = performance.now();
        break;
      case 'particles':
        this.renderer.particles.emit(ev.kind, ev.x, ev.y, ev.z, ev.count, ev.block);
        break;
      case 'explosion':
        this.renderer.particles.emit('explosion', ev.x, ev.y, ev.z, 40);
        break;
      case 'star':
        this.renderer.show.star(ev.x, ev.y, ev.z, ev.dx, ev.dz, ev.ticks * TICK_SECONDS);
        if (Math.hypot(ev.x - this.player.body.x, ev.z - this.player.body.z) < 90) this.sound.starfall(ev.ticks * TICK_SECONDS);
        break;
      case 'weather':
        if (this.weather && ev.kind === 0) this.rainbowUntil = this.time + RAINBOW_TICKS;
        this.weather = ev.kind;
        break;
      case 'rules':
        worldRules.value = ev.rules;
        this.meta.rules = ev.rules;
        break;
      case 'sleep':
        sleepInfo.value = ev.sleeping ? { sleeping: ev.sleeping, total: ev.total } : null;
        break;
      case 'notice':
        showNotice(ev.text);
        break;
      case 'cooldown':
        cooldowns.value = { ...cooldowns.value, [ev.item]: { at: performance.now(), ms: ev.ticks * TICK_SECONDS * 1000 } };
        break;
      case 'echo':
        this.renderer.echo.show(ev.x, ev.y, ev.z, ev.list);
        break;
      case 'goal':
        goalToast.value = ev.id;
        this.sound.play('levelUp');
        tokiAchievement(ev.id);
        break;
      case 'codex':
        codex.value = new Set(ev.ids);
        fishRecords.value = ev.fish;
        break;
      case 'found':
        codex.value = new Set([...codex.value, ev.id]);
        if (ev.id.endsWith('+')) break;
        // Im Buch selbst steht es schon; dort braucht es keinen Hinweis
        foundToasts.value = [...foundToasts.value.slice(-5), ev.id];
        this.sound.page();
        break;
      case 'catch':
        catchToast.value = { fish: ev.fish, cm: ev.cm, best: ev.best, first: ev.first, at: performance.now() };
        if (ev.best) fishRecords.value = { ...fishRecords.value, [ev.fish]: ev.cm };
        this.sound.play('pickup');
        break;
      case 'chapter':
        chapterToast.value = { chapter: ev.chapter, step: ev.step };
        this.sound.play('levelUp');
        break;
      case 'sound':
        this.sound.play(ev.name, ev.x, ev.y, ev.z, ev.block, ev.mob, ev.pitch);
        break;
      case 'teleport':
        this.player.zip = null;
        this.player.body.setPosition(ev.x, ev.y, ev.z);
        break;
      case 'zip':
        this.player.startZip(ev.at, ev.to, ev.from, ev.end);
        showNotice(`Loslassen mit ${byInput('der Leertaste', 'Springen')}. Auf ebener Strecke ziehst du dich mit ${byInput('W', 'dem Steuerknüppel')} vorwärts.`, 4500);
        break;
      case 'ropeFrom':
        this.ropeFrom = ev.at;
        break;
      case 'links':
        if (this.remote) this.setLinks(ev.x, ev.y, ev.z, ev.links);
        break;
      case 'pot':
        if (this.remote) this.setPot(ev);
        break;
      case 'show':
        if (this.remote) this.setExhibit(ev);
        break;
      case 'lid':
        this.renderer.lids.set(ev.x, ev.y, ev.z, ev.open, this.world);
        break;
      case 'text':
        if (this.remote) this.setSignText(ev.x, ev.y, ev.z, ev.lines);
        break;
      case 'build':
        buildInfo.value = ev.end ? null : { name: ev.name, done: ev.done, total: ev.total };
        if (ev.end) showNotice(ev.skipped ? `«${ev.name}» gebaut: ${ev.done} gesetzt, ${ev.skipped} ausgelassen (Platz belegt oder kein Halt).` : `«${ev.name}» steht.`, 5000);
        break;
      case 'travel':
        this.travel(ev.x, ev.y, ev.z);
        break;
      case 'boss':
        bossInfo.value = ev.health > 0 ? { name: ev.name, health: ev.health, lit: ev.lit, blind: ev.blind, kind: ev.kind } : null;
        break;
      case 'raid':
        raidInfo.value = ev.raid;
        break;
      case 'mark':
        if (!this.map.points.some((q) => Math.hypot(q.x - ev.x, q.z - ev.z) < 24)) this.map.addPoint({ name: ev.name, x: ev.x, y: 0, z: ev.z });
        showNotice(`${ev.name} steht jetzt auf deiner Karte${byInput(' (M)', '')}.`, 4500);
        break;
      case 'lens':
        this.starSight(ev.x, ev.z);
        break;
      case 'tune':
        if (ev.tune) this.tunes.start(`${ev.x},${ev.y},${ev.z}`, ev.tune, [ev.x + 0.5, ev.y + 0.6, ev.z + 0.5]);
        else this.tunes.stop(`${ev.x},${ev.y},${ev.z}`);
        break;
      case 'loom':
        if (screen.value !== 'playing') break;
        loomAt.value = { x: ev.x, y: ev.y, z: ev.z };
        this.suppressPause = true;
        screen.value = 'loom';
        this.input.unlock();
        break;
      case 'editText':
        if (screen.value !== 'playing') break;
        signEdit.value = { x: ev.x, y: ev.y, z: ev.z, lines: ev.lines };
        this.suppressPause = true;
        screen.value = 'sign';
        this.input.unlock();
        break;
      case 'ride':
        this.player.setRide(ev.mob, ev.seat, ev.x, ev.y, ev.z, ev.yaw, ev.cart, ev.hopper, ev.ray);
        if (ev.mob && ev.ray) showNotice(`Er schwimmt, wohin du schaust. Vorwärts treibt ihn an, loslassen mit ${this.sneakKey()}.`, 6000);
        else if (ev.mob && ev.hopper) showNotice(`Schau, wohin er springen soll. ${byInput('Leertaste halten', 'Springen halten')} lädt einen Riesensatz auf, absteigen mit ${this.sneakKey()}.`, 6000);
        else if (ev.mob && ev.cart) showNotice(`Vorwärts und rückwärts schieben an, aussteigen mit ${this.sneakKey()}.`);
        else if (ev.mob) showNotice(ev.seat === 0 ? `Rudern mit ${byInput('den Lauftasten', 'dem Steuerknüppel')}, aussteigen mit ${this.sneakKey()}.` : `Aussteigen mit ${this.sneakKey()}.`);
        break;
      case 'death':
        deathMessage.value = ev.message;
        this.showDeath();
        break;
      case 'rejected':
        if (import.meta.env.DEV) console.debug('Abgelehnt:', ev.reason);
        break;
      default:
        break;
    }
  }

  private wasSleeping = false;

  private onSleepChange(sleeping: boolean): void {
    this.wasSleeping = sleeping;
    const b = this.player.body;
    if (sleeping) {
      const p = this.remote ? null : this.simPlayer.sleeping;
      if (p) b.setPosition(p.x + 0.5, p.y + 0.56, p.z + 0.5);
      return;
    }
    // Neben dem Bett aufstehen
    const x = Math.floor(b.x);
    const y = Math.floor(b.y);
    const z = Math.floor(b.z);
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [-1, -1],
    ]) {
      const free = [0, 1].every((dy) => !getBlock(this.world.getBlock(x + dx, y + dy, z + dz)).solid) && getBlock(this.world.getBlock(x + dx, y - 1, z + dz)).solid;
      if (free) {
        b.setPosition(x + dx + 0.5, y, z + dz + 0.5);
        return;
      }
    }
    b.setPosition(b.x, y + 0.6, b.z);
  }

  wake(): void {
    this.transport.send({ t: 'wake' });
  }

  setRules(rules: Partial<WorldRules>): void {
    this.transport.send({ t: 'setRules', rules });
  }

  recipe(index: number, all: boolean): void {
    this.transport.send({ t: 'recipe', index, all });
  }

  /** Mehrspieler: Inhalt einer Kochstelle in der eigenen Kopie der Welt nachführen. */
  private setPot(ev: Extract<ServerEvent, { t: 'pot' }>): void {
    const col = this.world.getColumn(ev.x >> 4, ev.z >> 4);
    if (!col) return;
    const be = createBlockEntity('kochstelle');
    if (be.type !== 'kochstelle') return;
    ev.items.slice(0, be.container.size).forEach((id, i) => (be.container.slots[i] = { id, count: 1 }));
    [be.cook, be.burn, be.ready, be.served] = [ev.cook, ev.burn, ev.ready, ev.served];
    col.blockEntities.set(columnIndex(ev.x & 15, ev.y, ev.z & 15), be);
  }

  /** Mehrspieler: Inhalt von Rahmen, Vitrine oder Rüstungsständer nachführen. */
  private setExhibit(ev: Extract<ServerEvent, { t: 'show' }>): void {
    const col = this.world.getColumn(ev.x >> 4, ev.z >> 4);
    const type = blockEntityTypeFor(this.world.getBlock(ev.x, ev.y, ev.z));
    if (!col || !type || !isExhibit(type)) return;
    const be = createBlockEntity(type) as ExhibitEntity;
    be.container.load(ev.items);
    be.turn = ev.turn;
    col.blockEntities.set(columnIndex(ev.x & 15, ev.y, ev.z & 15), be);
  }

  /** Schildchen zu dem, was gerade im Blick ausgestellt ist. */
  private showExhibit(): void {
    const t = screen.value === 'playing' ? this.player.gaze : null;
    const be = t ? exhibitAt(this.world, t.x, t.y, t.z) : null;
    const items = be ? exhibitItems(be) : [];
    if (!be || !items.length) {
      if (exhibitInfo.value) exhibitInfo.value = null;
      return;
    }
    const note = be.type === 'rahmen' && items[0].id === WORLD_CHART ? `${CHART_SPANS[be.turn % CHART_SPANS.length]} Blöcke je Rahmen` : be.type === 'staender' ? `Haltung: ${STAND_POSES[be.turn] ?? STAND_POSES[0]}` : tuneName(items[0].tune);
    const next = { items, note };
    if (JSON.stringify(next) !== JSON.stringify(exhibitInfo.value)) exhibitInfo.value = { items: items.map((s) => ({ ...s })), note };
  }

  /** Zeigt, was in der anvisierten Kochstelle steckt. */
  private showPot(): void {
    const t = screen.value === 'playing' ? this.player.gaze : null;
    const be = t && getBlock(t.id).kind === 'kochstelle' ? this.world.getColumn(t.x >> 4, t.z >> 4)?.blockEntities.get(columnIndex(t.x & 15, t.y, t.z & 15)) : null;
    if (!t || (be && be.type !== 'kochstelle') || getBlock(t.id).kind !== 'kochstelle') {
      if (potInfo.value) potInfo.value = null;
      return;
    }
    const items = be?.container.slots.map((s) => s?.id ?? 0).filter(Boolean) ?? [];
    const left = Math.ceil((COOK_TICKS - (be?.cook ?? 0)) / TICKS_PER_SECOND);
    const next = { items, burning: (be?.burn ?? 0) > 0, ready: be?.ready ?? false, served: be?.served ?? 0, left };
    if (JSON.stringify(next) !== JSON.stringify(potInfo.value)) potInfo.value = next;
  }

  /** Rolle, an der das angefangene Seil in der eigenen Hand hängt. */
  private ropeFrom: [number, number, number] | null = null;

  /** Mehrspieler: Verbindungen einer Seilrolle nachführen. */
  private setLinks(x: number, y: number, z: number, links: [number, number, number][]): void {
    const col = this.world.getColumn(x >> 4, z >> 4);
    if (!col) return;
    const be = createBlockEntity('seilrolle');
    if (be.type === 'seilrolle') be.links = cleanLinks(links);
    col.blockEntities.set(columnIndex(x & 15, y, z & 15), be);
  }

  /** Mehrspieler: Text einer Tafel in der eigenen Kopie der Welt nachführen. */
  private setSignText(x: number, y: number, z: number, lines: string[]): void {
    const col = this.world.getColumn(x >> 4, z >> 4);
    if (!col) return;
    const be = createBlockEntity('tafel');
    if (be.type === 'tafel') be.lines = cleanSign(lines);
    col.blockEntities.set(columnIndex(x & 15, y, z & 15), be);
  }

  /** Sternenlinse: die nächsten Bauwerke rundum als Wegpunkte eintragen. */
  /** Lageskizze: verrät den nächsten Ort, der noch nicht auf der Karte steht. */
  private readSketch(): boolean {
    const b = this.player.body;
    if (inRim(b.x)) {
      showNotice('Hier hilft dir keine Skizze weiter.');
      return false;
    }
    const next = this.placesNear(b.x, b.z)
      .filter((f) => !this.map.points.some((q) => Math.hypot(q.x - f.x, q.z - f.z) < 24))
      .sort((p, q) => Math.hypot(p.x - b.x, p.z - b.z) - Math.hypot(q.x - b.x, q.z - b.z))[0];
    if (!next) {
      showNotice('Die Skizze zeigt nur Orte, die du schon kennst.');
      return false;
    }
    this.map.addPoint(next);
    showNotice(`Die Skizze zeigt dir: ${next.name}. Schau auf die Karte${byInput(' (M)', '')}.`, 6000);
    return true;
  }

  /** Dörfer und Wahrzeichen im weiten Umkreis. */
  private placesNear(x: number, z: number): { name: string; x: number; y: number; z: number }[] {
    const found: { name: string; x: number; y: number; z: number }[] = [];
    const add = (name: string, p: { x: number; y: number; z: number } | null | undefined): void => {
      if (p && Math.hypot(p.x - x, p.z - z) > 40) found.push({ name, x: p.x, y: p.y, z: p.z });
    };
    const village = this.generator.structures?.findVillage(x, z, 2);
    if (village) add(`Dorf ${villageName(this.meta.seed, village.x, village.z)}`, village);
    const marks = this.generator.landmarks;
    if (marks) for (const kind of LANDMARK_KINDS) add(LANDMARK_NAMES[kind], marks.find(kind, x, z, 2, 40));
    return found;
  }

  private starSight(x: number, z: number): void {
    const found = this.placesNear(x, z);
    const fresh = found.filter((f) => !this.map.points.some((q) => Math.hypot(q.x - f.x, q.z - f.z) < 24));
    for (const f of fresh) this.map.addPoint(f);
    if (fresh.length) showNotice(`Die Sterne weisen dir den Weg: ${fresh.map((f) => f.name).join(', ')}. Schau auf die Karte${byInput(' (M)', '')}.`, 7000);
    else showNotice(found.length ? 'Diese Orte stehen schon auf deiner Karte.' : 'Über dieser Gegend zeigen die Sterne nichts Neues.', 4500);
  }

  /** Reise zu einem weit entfernten Ort: erst die Gegend laden, dann weiterspielen. */
  private travel(x: number, y: number, z: number): void {
    this.spawn = { x, y, z };
    this.player.body.setPosition(x, y, z);
    this.hasSave = true;
    this.phase = 'loading';
    bossInfo.value = null;
    raidInfo.value = null;
    cooldowns.value = {};
    this.suppressPause = true;
    loadingProgress.value = 0;
    loadingText.value = 'Die Sterne ziehen vorbei …';
    screen.value = 'loading';
  }

  /** Knöpfe am Handy. */
  pause(): void {
    if (screen.value === 'playing') this.input.unlock();
  }

  openMap(): void {
    this.openScreen('map');
  }

  get generatorVersion(): number {
    return this.generator.version;
  }

  openScreen(name: 'map' | 'book'): void {
    if (screen.value !== 'playing') return;
    this.suppressPause = true;
    screen.value = name;
    this.input.unlock();
  }

  turnPlan(): void {
    this.planTool.rotate();
  }

  clearPlan(): void {
    this.planTool.cancel();
  }

  nextView(): void {
    this.view = ((this.view + 1) % 3) as 0 | 1 | 2;
  }

  /** Wirft ein Stück aus dem gewählten Platz weg. */
  dropOne(): void {
    this.transport.send({ t: 'drop', all: false });
  }

  /** Eingabeart an Spieler und Knöpfe weitergeben. */
  private syncTouch(): void {
    const touch = touchMode.value;
    if (this.input.touch !== touch) {
      const playing = this.input.locked && screen.value === 'playing';
      this.input.touch = touch;
      // Wechsel mitten im Spiel (Laptop mit Touchscreen): Maus neu einfangen bzw. freigeben
      if (playing && !touch) void this.lock(true);
      else if (playing && document.pointerLockElement) {
        this.suppressPause = true;
        document.exitPointerLock();
      }
    }
    this.player.autoJump = settings.value.autoJump;
    if (zooming.value !== this.player.zooming) zooming.value = this.player.zooming;
    if (!touch) {
      this.player.fingerOnly = false;
      return;
    }
    const def = getItem(this.player.held()?.id ?? 0);
    // Was in Blickrichtung fliegt oder gebaut wird, braucht die Bildmitte
    const centred = !!(def?.bow || def?.throwable || def?.rod || def?.plan || def?.id === ROPE[0]);
    this.player.fingerOnly = settings.value.touchAim === 'finger' && this.view === 0 && !centred;
    const now = { flying: this.player.body.flying, riding: !!this.player.ride || !!this.player.zip, plan: !!def?.plan, cross: !this.player.fingerOnly };
    const was = touchInfo.value;
    if (now.flying !== was.flying || now.riding !== was.riding || now.plan !== was.plan || now.cross !== was.cross) touchInfo.value = now;
  }

  openPlans(): void {
    notice.value = null;
    this.suppressPause = true;
    screen.value = 'plans';
    this.input.unlock();
  }

  /** Plan aus der Liste in die Hand nehmen; im Kreativmodus kommt das Werkzeug gleich mit. */
  usePlan(name: string, text: string, plan: Blueprint): void {
    this.planTool.setActive(name, text, plan);
    if (this.mode === 'creative' && !getItem(this.player.held()?.id ?? 0)?.plan) this.transport.send({ t: 'pickBlock', id: BLUEPRINT });
    this.resume();
    const key = (a: 'turn'): string => keyLabel(keybindings.value[a][0]);
    const has = this.mode === 'creative' || playerState.value?.main.some((s) => getItem(s?.id ?? 0)?.plan);
    showNotice(has ? `«${name}»: ${byInput(`Rechtsklick baut, ${key('turn')} dreht, Linksklick legt weg.`, 'Antippen baut, rechts kannst du ihn drehen und weglegen.')}` : 'Dafür brauchst du das Werkzeug «Bauplan» in der Hand (Papier, Kohle, Stock).', 5500);
  }

  /** Stanzfenster für die Notenrolle in der Hand. */
  private openPunch(): void {
    if (screen.value !== 'playing') return;
    punchSlot.value = playerState.value?.selected ?? 0;
    this.suppressPause = true;
    screen.value = 'punch';
    this.input.unlock();
  }

  closePunch(): void {
    if (screen.value !== 'punch') return;
    screen.value = 'playing';
    void this.lock(true);
  }

  punch(slot: number, tune: string): void {
    this.transport.send({ t: 'punch', slot, tune });
  }

  /** Vorhören im Stanzfenster (null = Halt). */
  previewTune(t: Tune | null): void {
    this.sound.resume();
    if (t) this.preview.start('vorschau', t, null);
    else this.preview.stop('vorschau');
  }

  previewStep(): number {
    return this.preview.stepOf('vorschau');
  }

  /** Einzelner Ton beim Stanzen. */
  ping(voice: number, row: number): void {
    this.sound.resume();
    if (this.previewStep() < 0) this.sound.chime(voice, row, 0);
  }

  /** Muster vom Webstuhl auf den Gegenstand in diesem Inventarplatz. */
  weave(slot: number, design: string): void {
    const at = loomAt.value;
    if (at) this.transport.send({ t: 'weave', ...at, slot, design });
  }

  closeLoom(): void {
    if (screen.value !== 'loom') return;
    loomAt.value = null;
    screen.value = 'playing';
    void this.lock(true);
  }

  /** Beschriftung übernehmen und weiterspielen. */
  finishSign(lines: string[]): void {
    const e = signEdit.value;
    if (!e || screen.value !== 'sign') return;
    signEdit.value = null;
    this.transport.send({ t: 'setText', x: e.x, y: e.y, z: e.z, lines });
    screen.value = 'playing';
    void this.lock(true);
  }

  /** Eigene Lage, Bett und Mitspieler für Karte und Kompass. */
  mapInfo(): { x: number; y: number; z: number; yaw: number; home: { x: number; y: number; z: number } | null; players: { name: string; color: number; x: number; z: number }[] } {
    const b = this.player.body;
    return { x: b.x, y: b.y, z: b.z, yaw: this.player.yaw, home: playerState.value?.home ?? null, players: this.players.positions() };
  }

  /** Tagesaufgabe: Zeit, Aufgaben und Ende. */
  private tickDaily(): void {
    const day = this.options.daily;
    if (day === undefined) return;
    const run = (this.daily ??= new DailyRun(day, { x: this.spawn.x, z: this.spawn.z }));
    if (run.over) return;
    for (const t of run.tick(this.simPlayer)) {
      showNotice(`Aufgabe erfüllt: ${t.text} (+${t.points})`, 5000);
      this.sound.play('levelUp');
    }
    if (run.ticksLeft % 10 === 0 || run.over) dailyInfo.value = { day, left: Math.ceil(run.ticksLeft / TICKS_PER_SECOND), points: run.points, reached: [...run.reached], dead: this.simPlayer.dead };
    if (!run.over) return;
    if (!this.simPlayer.cheated) {
      rememberDaily(day, run.points);
      tokiScore(run.points, 'tag');
    }
    tokiEvent('tagesaufgabe');
    this.suppressPause = true;
    screen.value = 'dailyEnd';
    this.input.unlock();
  }

  private sneakKey(): string {
    return byInput(keyLabel(keybindings.value.sneak[0] ?? 'ShiftLeft'), 'dem Knopf rechts');
  }

  private showDeath(): void {
    if (this.options.daily !== undefined || screen.value === 'dead') return;
    // Todesort merken: Dort liegen die Sachen
    if (this.phase === 'playing' && !worldRules.value?.keepInventory) {
      const b = this.player.body;
      this.map.addPoint({ name: 'Letzter Tod', x: b.x, y: b.y, z: b.z, kind: 'tod' });
    }
    this.suppressPause = true;
    windowState.value = null;
    screen.value = 'dead';
    this.input.unlock();
  }

  respawn(): void {
    this.transport.send({ t: 'respawn' });
    screen.value = 'playing';
    void this.lock();
  }

  setMode(mode: 'creative' | 'survival'): void {
    this.transport.send({ t: 'setMode', mode });
    this.meta.mode = mode;
    this.player.creative = mode === 'creative';
    showNotice(mode === 'creative' ? 'Spielmodus: Kreativ' : 'Spielmodus: Überleben');
  }

  private readonly onCanvasClick = (): void => {
    this.sound.resume();
    if (this.phase === 'playing' && !this.input.locked && screen.value === 'playing') void this.lock();
  };

  applySettings(): void {
    const s = settings.value;
    // Im Multiplayer bestimmt der Server die Sichtweite (sonst entstünden Lücken)
    const rd = this.options.bench ? Math.min(env.VITE_MAX_RENDER_DISTANCE, 8) : this.remote ? this.remote.joined.viewDistance : s.renderDistance;
    if (this.streamer) this.streamer.renderDistance = rd;
    this.renderer.renderDistance = rd;
    this.renderer.gamma = s.brightness / 100;
    if (this.renderer.renderScale !== s.renderScale) {
      this.renderer.renderScale = s.renderScale;
      this.renderer.resize();
    }
    showDebug.value = s.showFps || showDebug.value;
  }

  /** `quiet`: kein Hinweis bei Misserfolg (z. B. automatischer Versuch ohne Nutzerklick). */
  async lock(quiet = false): Promise<void> {
    const wasFree = this.input.free;
    const r = await this.input.lock(!quiet);
    if (r === 'free' && !wasFree) showNotice('Die Maus kann hier nicht eingefangen werden: Bewege sie zum Umschauen, am Rand dreht sich die Kamera weiter. Esc = Pause.', 9000);
    else if (r === 'failed' && !quiet) showNotice('Klicke nochmals ins Spielfeld, um weiterzuspielen.');
  }

  resume(): void {
    screen.value = 'playing';
    void this.lock();
  }

  /** UI-Aktionen für Fenster */
  windowClick(slot: number, button: 0 | 1, shift: boolean): void {
    this.transport.send({ t: 'windowClick', slot, button, shift });
  }
  windowSwap(slot: number, hotbar: number): void {
    this.transport.send({ t: 'windowSwap', slot, hotbar });
  }
  windowCollect(): void {
    this.transport.send({ t: 'windowCollect' });
  }
  runeChoose(index: number): void {
    this.transport.send({ t: 'runeChoose', index });
  }
  order(act: 'accept' | 'deliver' | 'drop', index?: number): void {
    this.transport.send({ t: 'order', act, index });
  }
  trade(index: number): void {
    this.transport.send({ t: 'trade', index });
  }
  creativePick(id: number, count: number): void {
    this.transport.send({ t: 'creativePick', id, count });
  }

  openInventory(): void {
    if (screen.value !== 'playing') return;
    this.transport.send({ t: 'openInventory' });
  }

  closeInventory(): void {
    if (screen.value !== 'inventory') return;
    this.transport.send({ t: 'closeWindow' });
  }

  openChat(): void {
    if (screen.value !== 'playing' || !this.remote) return;
    this.suppressPause = true;
    screen.value = 'chat';
    this.input.unlock();
  }

  closeChat(): void {
    if (screen.value !== 'chat') return;
    screen.value = 'playing';
    void this.lock(true);
  }

  selectSlot(i: number): void {
    selectedSlot.value = i;
    this.player.selected = i;
    this.transport.send({ t: 'selectSlot', slot: i });
  }

  private readonly frame = (now: number): void => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.25, (now - this.last) / 1000);
    this.last = now;
    this.seconds += dt;
    this.updateFps(dt);
    this.syncTouch();
    this.input.update(dt);
    const streamer = this.streamer!;
    const body = this.player.body;

    if (this.phase === 'loading') {
      streamer.update(this.spawn.x, this.spawn.y, this.spawn.z, 12);
      const r = Math.min(SPAWN_RADIUS, streamer.renderDistance);
      loadingProgress.value = streamer.areaProgress(this.spawn.x, this.spawn.z, r);
      loadingText.value = `Welt wird erzeugt … ${streamer.loadedCount} Chunks`;
      if (streamer.isAreaReady(this.spawn.x, this.spawn.z, r)) this.enterWorld();
      this.player.frame(dt, this.renderer.camera, 1, settings.value.sensitivity, settings.value.invertY, false);
      this.renderer.render(this.dayFraction(0), this.seconds);
      this.input.endFrame();
      return;
    }

    // Im Mehrspieler läuft die Welt weiter
    const paused = !this.remote && ['paused', 'settings', 'keys', 'goals', 'map', 'book', 'plans', 'dailyEnd'].includes(screen.value);
    const dead = this.isDead;
    this.preview.update(dt);
    if (!paused) {
      this.tunes.update(dt);
      this.acc += dt;
      let steps = 0;
      while (this.acc >= TICK_SECONDS && steps < 10) {
        if (this.options.bench) this.benchTick();
        else {
          const wasGround = body.onGround;
          this.player.tick(dead);
          this.footsteps(wasGround);
        }
        if (this.remote) this.remoteTime++;
        else {
          this.sim.tick();
          this.tickDaily();
          if (this.daily?.over) break;
        }
        this.acc -= TICK_SECONDS;
        steps++;
      }
      if (steps === 10) this.acc = 0;
    }
    const alpha = paused ? 1 : this.acc / TICK_SECONDS;

    this.handleHotkeys();
    this.player.frame(dt, this.renderer.camera, alpha, settings.value.sensitivity, settings.value.invertY, screen.value === 'playing' && !dead, settings.value.bobbing);
    eatProgress.value = this.player.eatProgress || this.player.leapCharge;
    const t = this.player.target;
    const outline = t ? this.outline(t) : undefined;
    const looking = screen.value === 'playing' && !this.player.entity && !this.player.sleeping;
    const planning = looking && !!getItem(this.player.held()?.id ?? 0)?.plan;
    this.planTarget = null;
    if (planning) {
      const [o, d] = [this.player.eyeAt, this.player.ray];
      this.planTarget = raycast(this.world, o.x, o.y, o.z, d.x, d.y, d.z, 20);
    }
    this.planTool.update(planning, this.planTarget);
    this.renderer.setHighlight(t && looking && !planning ? t : null, outline);
    this.renderer.breakOverlay.update(t, this.player.breakProgress, outline);
    aiming.value = !!this.player.entity;
    this.showPot();
    this.showExhibit();
    attackCharge.value = Math.round(this.player.attackCharge * 20) / 20;
    this.renderer.setFov(settings.value.fov * this.player.fovScale);

    if (body.y < -40 && this.mode === 'creative') {
      const y = this.player.findFreeSpot(this.spawn.x, 60, this.spawn.z);
      body.setPosition(this.spawn.x, y, this.spawn.z);
    }

    streamer.update(body.x, body.y, body.z, 4);
    if (!this.options.bench) this.map.update(dt, body.x, body.z);
    this.renderer.visibleDistance = streamer.visibleDistance();
    this.updateScene(paused ? 0 : dt);
    this.renderer.underwater = body.eyesInWater;
    underwater.value = body.eyesInWater;
    this.renderer.diving = playerState.value?.armor[0]?.id === DIVE_HELMET;
    const cam = this.renderer.camera.position;
    this.sound.setListener(cam.x, cam.y, cam.z, this.player.yaw);
    const cave = this.caveDepth();
    this.renderer.cave += (cave - this.renderer.cave) * Math.min(1, dt * 1.5);
    this.updateSky(paused ? 0 : dt, inRim(body.x), cave);
    this.sound.update(dt, this.renderer.sky.state.daylight, this.renderer.weather.strength, cave, this.windNoise, this.player.zipSpeed);
    this.renderer.render(this.dayFraction(alpha), this.seconds, Math.floor(this.time / this.dayLengthTicks));

    if (this.options.bench) this.benchFrame(dt);
    else {
      this.sinceSave += dt;
      if (this.sinceSave >= AUTOSAVE_SECONDS) {
        this.sinceSave = 0;
        void this.save();
      }
    }
    this.prevScreen = screen.value;
    this.input.endFrame();
  };

  /** Nebel, Sandsturm, Sternschnuppen, Regenbogen und Polarlicht am Standort. */
  private updateSky(dt: number, rim: boolean, cave: number): void {
    const r = this.renderer;
    const now = !this.sim.sky.enabled || rim ? CALM : this.remote ? skyAt(this.meta.seed, this.time, this.dayLengthTicks) : this.sim.sky.now;
    const clear = this.weather === 0 ? 1 : 0;
    const dry = isDry(this.biome);
    const snowy = isSnowy(this.biome, r.camera.position.y);
    const day = this.dayFraction(0);
    const f = Math.min(1, dt * 0.6);
    const ease = (k: keyof typeof this.skyNow, v: number): number => (this.skyNow[k] += (v - this.skyNow[k]) * f);
    const fog = ease('fog', now.fog);
    const storm = ease('storm', isSandy(this.biome) ? now.storm : 0);
    // Über dem Aschenland hängt immer Dunst
    const ash = ease('ash', this.biome === Biome.Ash && !rim ? 1 : 0);
    ease('meteors', now.meteors * clear);
    ease('aurora', snowy ? now.aurora * clear : 0);
    ease('rainbow', !rim && !dry && !snowy && clear && this.time < this.rainbowUntil && day > 0.01 && day < 0.49 ? 1 : 0);
    r.sky.haze = Math.max(fog * 0.96, storm * 0.94, ash * 0.55) * (rim ? 0 : 1);
    const dusty = ash * 0.55 > fog && ash * 0.55 > storm;
    r.sky.hazeColor.setHex(dusty ? 0x8a6a5c : storm > fog ? 0xcfa564 : 0xc4d0d8);
    r.hazeRange = dusty ? 70 : storm > fog ? 24 : 36;
    r.sky.clear = Math.max(this.skyNow.meteors, this.skyNow.aurora);
    const wind = windAt(this.meta.seed, this.time, this.dayLengthTicks);
    r.echo.update(dt);
    r.show.update(dt, this.seconds, r.camera.position, this.world, { ...this.skyNow, day, wind });
    r.show.glow(r.mobs.glows, r.camera.position, this.seconds);
    // Der Sturm schiebt, wer im Freien steht
    const b = this.player.body;
    const open = this.world.getLight(Math.floor(b.x), Math.floor(b.y + 1), Math.floor(b.z)) >> 4 >= 14;
    r.flags.wind = wind;
    r.flags.strength = Math.max(this.weather ? 1 : 0.6, storm * 1.4);
    this.player.wind = storm > 0.2 && open ? [wind[0] * storm, wind[1] * storm] : null;
    this.windNoise = Math.max(storm * (cave ? 0.2 : open ? 1 : 0.45), this.ambience.roar < 26 ? 0.9 * (1 - this.ambience.roar / 26) : 0);
  }

  /** Umriss des anvisierten Blocks (umschliesst alle Quader seiner Form). */
  private outline(t: { x: number; y: number; z: number; id: number }): number[] {
    const o = [16, 16, 16, 0, 0, 0];
    for (const b of selectionBoxes(t.id, (x, y, z) => this.world.getBlock(x, y, z), t.x, t.y, t.z))
      for (let i = 0; i < 3; i++) {
        o[i] = Math.min(o[i], b[i]);
        o[i + 3] = Math.max(o[i + 3], b[i + 3]);
      }
    return o[3] > 0 ? o : [0, 0, 0, 16, 16, 16];
  }

  /** Kreaturen, Spieler, Items, Partikel, Wetter und Hand für dieses Bild. */
  private updateScene(dt: number): void {
    const r = this.renderer;
    const b = this.player.body;
    const env = r.lightEnv;
    const cam = r.camera;
    this.chest.set(b.x, b.y + 0.9, b.z);
    r.figures.begin();
    r.mobs.beats = this.tunes.beats();
    r.mobs.update(dt, this.seconds, this.world, env);
    this.players.update(dt, this.seconds, this.world, env);
    this.thirdPerson(dt, env);
    r.objects.drawBobbers(r.figures, dt, this.seconds, this.world, env);
    const tip = this.ropeFrom ? (this.renderer.objects.rodTip?.(this.remote?.joined.playerId ?? 1) ?? null) : null;
    if (tip) tip.y -= 0.75;
    r.ropes.draw(r.figures, dt, b.x, b.z, this.world, env, this.ropeFrom, tip);
    if (this.player.zip) {
      const [zx, zz] = this.player.zip.body.dir();
      const e = this.player.eyeAt;
      r.ropes.trolley(r.figures, e.x, e.y - b.eyeHeight, e.z, Math.atan2(-zx, -zz), this.world, env);
    }
    for (const p of this.players.hanging) r.ropes.trolley(r.figures, p.x, p.y, p.z, p.yaw, this.world, env);
    r.exhibits.drawStands(r.figures, this.world, env);
    r.flags.drawPoles(r.figures, this.world, env);
    r.figures.end();
    r.lids.update(dt, this.world, env);
    r.kitchens.update(dt, this.seconds, b.x, b.z, this.world, env);
    r.flags.update(dt, this.seconds, b.x, b.z, this.world);
    r.exhibits.update(dt, this.seconds, b.x, b.z, this.world, env, this.map, { x: b.x, z: b.z, yaw: this.player.yaw });
    r.items.update(dt, this.seconds, this.world, env, cam, this.chest);
    r.objects.update(dt, this.seconds, this.world, env);
    r.signs.update(dt, b.x, b.z, this.world, env);
    const rim = inRim(b.x);
    r.sky.rim = rim;
    r.nightVision = this.player.effect(Effect.Nachtsicht) > 0;
    r.particles.update(dt, this.world, env, r.canvas.height);
    r.inLava = getBlock(this.world.getBlock(Math.floor(cam.position.x), Math.floor(cam.position.y), Math.floor(cam.position.z))).lavaLevel >= 0;

    const key = `${Math.floor(b.x) >> 2},${Math.floor(b.z) >> 2}`;
    if (key !== this.biomeKey) {
      this.biomeKey = key;
      this.biome = this.generator.sample(Math.floor(b.x), Math.floor(b.z)).biome;
    }
    this.ambience.update(dt, b.x, b.y + 1.5, b.z, this.world, this.time, this.biome, this.renderer.cave < 0.3);
    const kind = isDry(this.biome) ? 0 : isSnowy(this.biome, cam.position.y) ? 2 : 1;
    r.weather.update(dt, cam.position, this.world, this.weather > 0 && !rim, kind);
    if (this.weather === 2 && dt > 0 && !rim) {
      this.lightning -= dt;
      if (this.lightning <= 0) {
        this.lightning = 5 + Math.random() * 16;
        r.sky.flash = 1;
        setTimeout(() => this.running && this.sound.play('thunder'), 300 + Math.random() * 1800);
      }
    }

    r.showHand = this.view === 0 && !this.player.zooming && !hudHidden.value && this.phase === 'playing' && !this.isDead && !this.player.sleeping && !this.options.bench;
    if (!r.showHand) return;
    entityLight(this.world, cam.position.x, cam.position.y, cam.position.z, env, this.handLight);
    r.hand.update(dt, {
      itemId: this.player.held()?.id ?? 0,
      design: this.player.held()?.design,
      offId: playerState.value?.offhand?.id ?? 0,
      offDesign: playerState.value?.offhand?.design,
      guard: this.player.blocking,
      bob: this.player.bob,
      charge: this.player.attackCharge,
      eating: this.player.eatProgress,
      eatSeconds: EAT_SECONDS,
      eatingOff: this.player.eatingOff,
      drawing: this.player.drawProgress,
      light: this.handLight,
      color: 0xf2b544,
      visible: true,
    });
  }

  /** Aussenansicht: Kamera hinter bzw. vor der eigenen Figur, vor Wänden rückt sie näher. */
  private thirdPerson(dt: number, env: LightEnv): void {
    const p = this.player;
    const b = p.body;
    if (this.view === 0 || this.phase !== 'playing' || this.isDead) {
      this.players.drawSelf(null, dt, this.seconds, this.world, env);
      return;
    }
    const cam = this.renderer.camera;
    const eye = p.eyeAt.clone();
    const ps = playerState.value;
    this.players.drawSelf(
      { id: -1, name: '', color: 0xf2b544, x: eye.x, y: eye.y - b.eyeHeight, z: eye.z, yaw: p.yaw, pitch: p.pitch, held: p.held()?.id ?? 0, armor: ps?.armor.map((s) => s?.id ?? 0), sneak: b.sneaking, sleeping: p.sleeping, bow: p.drawProgress > 0, hurt: performance.now() - hurtAt.value < 500, act: this.swings, ride: p.ride?.id, seat: p.ride?.seat, off: ps?.offhand?.id, design: p.held()?.design, offDesign: ps?.offhand?.design, guard: p.blocking, zip: !!p.zip },
      dt,
      this.seconds,
      this.world,
      env,
    );
    const front = this.view === 2;
    const yaw = p.yaw + (front ? Math.PI : 0);
    const pitch = front ? -p.pitch : p.pitch;
    const dir = [Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)] as const;
    let d = 0.2;
    while (d < 4 && !collides(this.world, AABB.fromFeet(eye.x + dir[0] * (d + 0.1), eye.y + dir[1] * (d + 0.1) - 0.15, eye.z + dir[2] * (d + 0.1), 0.15, 0.3))) d += 0.1;
    cam.position.set(eye.x + dir[0] * d, eye.y + dir[1] * d, eye.z + dir[2] * d);
    cam.rotation.set(pitch, yaw, 0);
  }

  /** Meldet neue Bestwerte an Toki: Tage sofort, Punkte am Ende eines Lebens und beim Verlassen. */
  private reportScore(p: PlayerSnapshot, end = p.dead): void {
    if (!p.ranked || this.options.bench || this.options.daily !== undefined) return;
    if (p.days > this.best.days) {
      this.best.days = p.days;
      tokiScore(p.days, 'tage');
      tokiEvent(`tag-${p.days}`);
    }
    if (end && p.score > this.best.score) {
      this.best.score = p.score;
      tokiScore(p.score);
    }
  }

  /** 0–1: wie tief unter der Erde der Spieler ist (für Höhlengeräusche). */
  private caveDepth(): number {
    const b = this.player.body;
    const l = this.world.getLight(Math.floor(b.x), Math.floor(b.y + 1), Math.floor(b.z));
    return l >> 4 > 2 || b.y > 58 || inRim(b.x) ? 0 : 1;
  }

  private footsteps(wasGround: boolean): void {
    const b = this.player.body;
    const ride = this.player.ride;
    if (ride) {
      if (ride.boat instanceof HopperBody || ride.boat instanceof RayBody) return;
      // Ruderschläge plätschern
      this.stepDistance += Math.hypot(ride.boat.x - ride.boat.prevX, ride.boat.z - ride.boat.prevZ);
      if (this.stepDistance > 3.4) {
        this.stepDistance = 0;
        this.sound.step(WATER, false);
      }
      return;
    }
    if (b.inWater && !wasGround && b.onGround === false && Math.abs(b.vy) > 0.3) this.sound.play('splash');
    if (!b.onGround || b.flying) return;
    this.stepDistance += Math.hypot(b.x - b.prevX, b.z - b.prevZ);
    if (this.stepDistance > 1.7 || (!wasGround && b.onGround)) {
      this.stepDistance = 0;
      const below = this.world.getBlock(Math.floor(b.x), Math.floor(b.y - 0.1), Math.floor(b.z));
      this.sound.step(below, b.sprinting);
    }
  }

  private enterWorld(): void {
    const body = this.player.body;
    if (this.remote && !this.remote.joined.host) {
      // Gäste: freie Stelle am (versetzten) Spawn suchen
      const y = this.player.findFreeSpot(this.spawn.x, this.spawn.y, this.spawn.z);
      body.setPosition(this.spawn.x, y, this.spawn.z);
    }
    if (!this.hasSave) {
      const y = this.player.findFreeSpot(this.spawn.x, this.spawn.y, this.spawn.z);
      if (!this.options.bench) {
        this.spawn.y = y;
        body.setPosition(this.spawn.x, y, this.spawn.z);
        this.sim.spawn = { ...this.spawn };
      }
    }
    this.phase = 'playing';
    this.spawnMs = performance.now() - this.startedAt;
    console.info(`[Blockcraft] Spawn bereit nach ${Math.round(this.spawnMs)} ms`);
    if (this.isDead) {
      this.showDeath();
      return;
    }
    screen.value = 'playing';
    // Tasten zählen schon im ersten Bild (auf langsamen Rechnern dauert es spürbar lange)
    this.prevScreen = 'playing';
    if (this.options.bench) {
      this.benchStart = this.seconds;
      showNotice(`Benchmark läuft (${this.options.bench.seconds} s) …`, 4000);
    } else void this.lock(true);
  }

  private handleHotkeys(): void {
    const inp = this.input;
    if (inp.wasPressed('debug')) showDebug.value = !showDebug.value;
    const was = this.prevScreen;
    if (screen.value === 'playing' && was === 'playing') {
      if (inp.wasPressed('view')) this.nextView();
      if (inp.wasPressed('hud')) hudHidden.value = !hudHidden.value;
    }
    if (inp.wasPressed('turn') && screen.value === 'playing') this.planTool.rotate();
    if (inp.wasPressed('plans') && screen.value === 'playing' && was === 'playing') {
      this.openPlans();
      return;
    }
    for (const name of ['goals', 'map', 'book'] as const)
      if (inp.wasPressed(name) && screen.value === 'playing' && was === 'playing') {
        this.suppressPause = true;
        screen.value = name;
        this.input.unlock();
        return;
      }
    if (inp.wasPressed('inventory')) {
      if (screen.value === 'playing' && was === 'playing') this.openInventory();
      else if (screen.value === 'inventory' && was === 'inventory') this.closeInventory();
    }
    // Tasten, die im selben Frame ein Fenster geschlossen haben, nicht nochmals auswerten
    if (screen.value !== 'playing' || was !== 'playing') return;
    if (inp.wasCodePressed('Escape')) {
      if (this.input.locked) this.input.unlock();
      else screen.value = 'paused';
      return;
    }
    if (this.remote) {
      tabHeld.value = inp.isCodeDown('Tab');
      if (inp.wasCodePressed('KeyT') || inp.wasCodePressed('Enter')) {
        this.openChat();
        return;
      }
    }
    for (let i = 0; i < 9; i++) if (inp.wasCodePressed(`Digit${i + 1}`)) this.selectSlot(i);
    if (inp.wheel !== 0) this.selectSlot((((selectedSlot.value + inp.wheel) % 9) + 9) % 9);
  }

  private dayFraction(alpha: number): number {
    const len = this.dayLengthTicks;
    return ((((this.time + alpha) % len) + len) % len) / len;
  }

  private updateFps(dt: number): void {
    this.fpsFrames++;
    this.fpsTime += dt;
    this.frameMs = this.frameMs * 0.9 + dt * 1000 * 0.1;
    if (this.fpsTime >= 0.5) {
      this.fps = this.fpsFrames / this.fpsTime;
      this.fpsFrames = 0;
      this.fpsTime = 0;
      if (showDebug.value) this.publishDebug();
    }
  }

  private publishDebug(): void {
    const b = this.player.body;
    const st = this.renderer.stats;
    const fx = Math.floor(b.x);
    const fz = Math.floor(b.z);
    const l = this.world.getLight(fx, Math.floor(b.y + 0.5), fz);
    const t = this.player.target;
    const dayTicks = ((this.time % this.dayLengthTicks) + this.dayLengthTicks) % this.dayLengthTicks;
    const hours = (6 + (dayTicks / this.dayLengthTicks) * 24) % 24;
    debugInfo.value = {
      fps: Math.round(this.fps),
      frameMs: Math.round(this.frameMs * 10) / 10,
      x: b.x,
      y: b.y,
      z: b.z,
      chunkX: fx >> 4,
      chunkZ: fz >> 4,
      facing: this.player.facingName(),
      biome: CAVE_ZONE_NAMES[this.sim.caveZone(fx, Math.floor(b.y), fz)] || BIOME_NAMES[this.generator.sample(fx, fz).biome],
      light: `Sonne ${l >> 4}, Block ${l & 15}`,
      loaded: this.streamer?.loadedCount ?? 0,
      meshes: this.renderer.chunks.count,
      pending: this.streamer?.pendingMeshes ?? 0,
      calls: st.calls,
      triangles: st.triangles,
      genMs: Math.round((this.pool?.lastGenMs ?? 0) * 10) / 10,
      meshMs: Math.round((this.pool?.lastMeshMs ?? 0) * 10) / 10,
      workers: this.pool?.size ?? 0,
      time: `${String(Math.floor(hours)).padStart(2, '0')}:${String(Math.floor((hours % 1) * 60)).padStart(2, '0')}`,
      target: t ? `${getBlock(t.id).name} @ ${t.x} ${t.y} ${t.z}` : '–',
      flying: b.flying,
    };
  }

  // -------------------------------------------------------------------------
  // Speichern
  // -------------------------------------------------------------------------

  private saveUnloaded(col: ChunkColumn): void {
    if (!this.store || this.options.bench) return;
    const key = columnKey(col.cx, col.cz);
    const data = encodeColumn(col);
    col.modified = false;
    this.pendingSaves.set(key, data);
    this.savedKeys.add(key);
    void this.store.saveChunks(this.meta.id, [{ cx: col.cx, cz: col.cz, data }]).finally(() => {
      if (this.pendingSaves.get(key) === data) this.pendingSaves.delete(key);
    });
  }

  /** Speichert veränderte Chunks, Spieler, Items und Weltdaten. */
  save(): Promise<void> {
    // Im Multiplayer speichert der Server (Rück-Sync an den Host)
    if (!this.store || this.options.bench || this.remote || this.phase !== 'playing') return Promise.resolve();
    if (this.saving) return this.saving.then(() => this.save());
    const store = this.store;
    const run = async (): Promise<void> => {
      const chunks: { cx: number; cz: number; data: Uint8Array }[] = [];
      for (const { cx, cz } of this.sim.modifiedColumns()) {
        const col = this.world.getColumn(cx, cz)!;
        chunks.push({ cx, cz, data: encodeColumn(col) });
        col.modified = false;
        this.savedKeys.add(columnKey(cx, cz));
      }
      const b = this.player.body;
      this.meta.time = this.sim.time;
      this.meta.lastPlayed = Date.now();
      this.meta.mode = this.simPlayer.mode;
      this.meta.rules = this.sim.rules;
      this.meta.weather = this.sim.weather;
      await Promise.all([
        store.saveChunks(this.meta.id, chunks),
        store.savePlayer({
          worldId: this.meta.id,
          x: b.x,
          y: b.y,
          z: b.z,
          yaw: this.player.yaw,
          pitch: this.player.pitch,
          flying: b.flying,
          selected: selectedSlot.value,
          state: this.simPlayer.persist(),
        }),
        store.saveEntities(this.meta.id, this.sim.serializeItems(), this.sim.mobs.serialize()),
        store.putWorld({ ...this.meta }),
      ]);
    };
    this.saving = run()
      .then(() => (document.hidden ? copyWorld(store, this.meta.id) : copySoon(store, this.meta.id)))
      .catch((err: unknown) => {
        console.error('Speichern fehlgeschlagen', err);
        showNotice('Speichern fehlgeschlagen – ist der Browser-Speicher voll oder blockiert?');
      })
      .finally(() => {
        this.saving = null;
      });
    return this.saving;
  }

  async quit(): Promise<void> {
    // Offenes Fenster schliessen, damit Items im Crafting-Raster zurück ins Inventar gehen
    this.transport.send({ t: 'closeWindow' });
    if (playerState.value) this.reportScore(playerState.value, true);
    await this.map.save();
    if (this.remote) {
      const t = this.remote.transport;
      if (t.open && !this.leaving) {
        this.leaving = true;
        if (this.remote.joined.host) {
          // Host: auf den letzten Rück-Sync warten und alles speichern
          const done = new Promise<void>((resolve) => {
            this.syncWaiter = resolve;
            setTimeout(resolve, 8000);
          });
          t.sendAny({ t: 'leave' });
          await done;
          await Promise.allSettled([...this.pendingHostWrites]);
        } else t.sendAny({ t: 'leave' });
      }
      await Promise.allSettled([...this.pendingHostWrites]);
    } else await this.save();
    if (this.store && !this.options.bench) await copyWorld(this.store, this.meta.id);
    this.dispose();
  }

  dispose(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
    for (const c of this.cleanups) c();
    this.streamer?.dispose();
    this.pool?.dispose();
    this.transport.close();
    this.input.dispose();
    this.sound.dispose();
    this.players.dispose();
    roomInfo.value = null;
    sleepInfo.value = null;
    buildInfo.value = null;
    bossInfo.value = null;
    raidInfo.value = null;
    cooldowns.value = {};
    this.planTool.dispose();
    burning.value = false;
    aiming.value = false;
    this.renderer.dispose();
    this.world.clear();
    playerState.value = null;
    windowState.value = null;
  }

  // -------------------------------------------------------------------------
  // Benchmark
  // -------------------------------------------------------------------------

  private benchTick(): void {
    const b = this.player.body;
    b.prevX = b.x;
    b.prevY = b.y;
    b.prevZ = b.z;
    const t = this.seconds - this.benchStart;
    b.x += 12 * TICK_SECONDS;
    b.y = 100;
    this.player.yaw = -Math.PI / 2 + Math.sin(t * 0.25) * 0.9;
    this.player.pitch = -0.25 + Math.sin(t * 0.17) * 0.15;
  }

  private benchFrame(dt: number): void {
    if (this.benchResult) return;
    this.benchFrames.push(dt);
    const elapsed = this.seconds - this.benchStart;
    if (elapsed < (this.options.bench?.seconds ?? 60)) return;
    const frames = this.benchFrames.slice(5);
    const total = frames.reduce((a, b) => a + b, 0);
    const sorted = [...frames].sort((a, b) => b - a);
    const worst = sorted.slice(0, Math.max(1, Math.floor(sorted.length / 100)));
    const st = this.renderer.stats;
    this.benchResult = {
      avgFps: Math.round((frames.length / total) * 10) / 10,
      low1Fps: Math.round((worst.length / worst.reduce((a, b) => a + b, 0)) * 10) / 10,
      frames: frames.length,
      seconds: Math.round(total),
      renderDistance: this.renderer.renderDistance,
      calls: st.calls,
      triangles: st.triangles,
    };
    console.info('[Blockcraft] Benchmark', this.benchResult);
    showNotice(`Benchmark: Ø ${this.benchResult.avgFps} FPS, 1%-Low ${this.benchResult.low1Fps} FPS`, 600000);
  }
}
