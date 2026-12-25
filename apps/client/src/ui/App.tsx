import { useEffect, useRef, useState } from 'preact/hooks';
import { BLIND_LANTERNS, RIM_LANTERNS, DIFFICULTY_NAMES, GAME_NAME, GAME_VERSION, MAX_AIR, type Difficulty, type GameMode } from '@blockcraft/shared';
import { benchMode, env } from '../config/env';
import { ACTION_LABELS, conflicts, keybindings, keyLabel, resetBindings, setBinding, type Action } from '../input/keybindings';
import { settings, updateSettings, DEFAULT_SETTINGS } from '../settings';
import { copyState } from '../storage/cloud';
import type { WorldMeta } from '../storage/WorldStore';
import {
  createWorld,
  currentGame,
  hostWorld,
  joinRoom,
  savedPlayerName,
  deleteWorld,
  exportWorld,
  formatBytes,
  importWorld,
  playWorld,
  quitGame,
  renameWorld,
  setGameContainer,
  storageInfo,
  worlds,
  worldSizes,
} from './controller';
import { hudIcon } from './icons';
import { GoalsScreen, GoalToast } from './Goals';
import { CompassBar, MapScreen } from './MapScreen';
import { BuildBar, PlansScreen } from './PlansScreen';
import { EffectList } from './Effects';
import { SignScreen } from './SignScreen';
import { Button } from './Button';
import { DailyEnd, DailyHud, DailyScreen } from './DailyScreens';
import { CatchToast, CodexScreen, CodexToasts } from './Codex';
import { PixelText } from './PixelText';
import { ExhibitInfo } from './ExhibitInfo';
import { LoomScreen } from './LoomScreen';
import { PotInfo } from './PotInfo';
import { PunchScreen } from './PunchScreen';
import { TouchControls } from './TouchControls';
import { Hotbar, InventoryScreen } from './Inventory';
import {
  bossInfo,
  raidInfo,
  buildInfo,
  aiming,
  attackCharge,
  burning,
  chatLog,
  dailyInfo,
  deathMessage,
  hurtAt,
  hudHidden,
  sleepInfo,
  worldRules,
  mpStatus,
  roomInfo,
  tabHeld,
  debugInfo,
  eatProgress,
  errorText,
  loadingProgress,
  loadingText,
  notice,
  playerState,
  invitedCode,
  pointerLocked,
  screen,
  settingsReturn,
  showDebug,
  showNotice,
  suggestedName,
  underwater,
  byInput,
  touchInfo,
  touchMode,
  zooming,
} from './state';

function Logo() {
  return (
    <h1 class="logo">
      <PixelText text={GAME_NAME} px={8} />
    </h1>
  );
}

/** Überschrift in der Pixel-Schrift. */
export function Title({ text }: { text: string }) {
  return (
    <h2 class="title">
      <PixelText text={text} px={3} />
    </h2>
  );
}

/** Vollbild umschalten; dort lässt sich in Chrome/Edge auch Strg+W abfangen. */
function FullscreenButton() {
  const [on, setOn] = useState(!!document.fullscreenElement);
  useEffect(() => {
    const f = (): void => setOn(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', f);
    return () => document.removeEventListener('fullscreenchange', f);
  }, []);
  if (!document.fullscreenEnabled) return null;
  return (
    <Button
      onClick={() => {
        if (document.fullscreenElement) {
          void document.exitFullscreen();
          return;
        }
        document.documentElement
          .requestFullscreen()
          .then(
            // In einem iframe verweigert der Browser die Sperre; das Vollbild gilt trotzdem
            () => (navigator as { keyboard?: { lock?: (k: string[]) => Promise<void> } }).keyboard?.lock?.(['KeyW', 'KeyQ', 'KeyS', 'KeyD', 'KeyT', 'KeyN']).catch(() => undefined),
            () => showNotice('Vollbild ist auf dieser Seite nicht erlaubt.'),
          );
      }}
    >
      {on ? 'Vollbild beenden' : 'Vollbild'}
    </Button>
  );
}

function MainMenu() {
  return (
    <div class="screen menu">
      <Logo />
      <p class="tagline">
        <PixelText text="Bauen · Graben · Überleben" px={2} />
      </p>
      <div class="menu-stack">
        <div class="wide-btn">
          <Button kind="primary" onClick={() => (screen.value = 'worlds')}>
            Einzelspieler
          </Button>
        </div>
        <div class="wide-btn">
          <Button
            onClick={() => {
              mpStatus.value = '';
              screen.value = 'multiplayer';
            }}
          >
            Mehrspieler
          </Button>
        </div>
        <Button onClick={() => (screen.value = 'daily')}>Tagesaufgabe</Button>
        <Button onClick={() => (screen.value = 'plans')}>Baupläne</Button>
        <Button
          onClick={() => {
            settingsReturn.value = 'menu';
            screen.value = 'settings';
          }}
        >
          Einstellungen
        </Button>
        <FullscreenButton />
      </div>
      <footer class="footer">
        {GAME_NAME} {GAME_VERSION} · eigenständiges Projekt
      </footer>
    </div>
  );
}

function formatDate(t: number): string {
  return new Date(t).toLocaleString('de-CH', { dateStyle: 'medium', timeStyle: 'short' });
}

function WorldList() {
  const [selected, setSelected] = useState<string | null>(worlds.value[0]?.id ?? null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const list = worlds.value;
  const sel = list.find((w) => w.id === selected) ?? null;

  return (
    <div class="screen panel-screen">
      <div class="panel wide">
        <Title text="Welt auswählen" />
        <div class="world-list" role="listbox">
          {list.length === 0 && <p class="empty">Noch keine Welten. Erstelle deine erste!</p>}
          {list.map((w) => (
            <div
              key={w.id}
              role="option"
              aria-selected={w.id === selected}
              class={`world ${w.id === selected ? 'selected' : ''}`}
              onClick={() => setSelected(w.id)}
              onDblClick={() => void playWorld(w)}
            >
              {renaming === w.id ? (
                <input
                  class="rename"
                  autoFocus
                  defaultValue={w.name}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      void renameWorld(w, (e.target as HTMLInputElement).value);
                      setRenaming(null);
                    } else if (e.key === 'Escape') setRenaming(null);
                  }}
                  onBlur={(e) => {
                    void renameWorld(w, (e.target as HTMLInputElement).value);
                    setRenaming(null);
                  }}
                />
              ) : (
                <div class="world-name">{w.name}</div>
              )}
              <div class="world-meta">
                {w.mode === 'creative' ? 'Kreativ' : 'Überleben'} · Seed {w.seedText} · {formatDate(w.lastPlayed)} ·{' '}
                {formatBytes(worldSizes.value[w.id] ?? 0)}
                {copyState.value[w.id] === 'ok' && <span class="copied"> · in Toki gesichert</span>}
                {copyState.value[w.id] === 'gross' && <span class="too-big"> · zu gross für die Toki-Sicherung, bitte exportieren</span>}
              </div>
            </div>
          ))}
        </div>
        {storageInfo.value && <p class="hint">{storageInfo.value}</p>}
        <div class="row">
          <Button kind="primary" disabled={!sel} onClick={() => sel && void playWorld(sel)}>
            Spielen
          </Button>
          <Button onClick={() => (screen.value = 'create')}>Neue Welt</Button>
        </div>
        <div class="row">
          <Button disabled={!sel} onClick={() => sel && setRenaming(sel.id)}>
            Umbenennen
          </Button>
          <Button disabled={!sel} onClick={() => sel && void exportWorld(sel)}>
            Exportieren
          </Button>
          <Button onClick={() => fileRef.current?.click()}>Importieren</Button>
          {confirmDelete && confirmDelete === sel?.id ? (
            <Button
              kind="danger"
              onClick={() => {
                void deleteWorld(confirmDelete);
                setConfirmDelete(null);
                setSelected(null);
              }}
            >
              Wirklich löschen?
            </Button>
          ) : (
            <Button kind="danger" disabled={!sel} onClick={() => sel && setConfirmDelete(sel.id)}>
              Löschen
            </Button>
          )}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept=".bcworld,application/octet-stream"
          hidden
          onChange={(e) => {
            const f = (e.target as HTMLInputElement).files?.[0];
            if (f) void importWorld(f);
            (e.target as HTMLInputElement).value = '';
          }}
        />
        <div class="row">
          <Button onClick={() => (screen.value = 'menu')}>Zurück</Button>
        </div>
      </div>
    </div>
  );
}

function CreateWorld() {
  const [name, setName] = useState('Neue Welt');
  const [seed, setSeed] = useState(env.VITE_DEFAULT_SEED);
  const [mode, setMode] = useState<GameMode>('survival');
  const [difficulty, setDifficulty] = useState<Difficulty>(2);
  const [blastBlocks, setBlast] = useState(true);
  const [keepInventory, setKeep] = useState(false);
  const create = (): void => void createWorld(name, seed, mode, { difficulty, blastBlocks, keepInventory });
  return (
    <div class="screen panel-screen">
      {/* Bewusst kein <form>: In einem iframe ohne «allow-forms» blockiert der Browser das Absenden */}
      <div class="panel" role="form" onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT' && create()}>
        <Title text="Neue Welt erstellen" />
        <label>
          Name der Welt
          <input value={name} maxLength={40} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
        </label>
        <label>
          Seed (leer = zufällig)
          <input value={seed} maxLength={64} placeholder="z. B. Abenteuer" onInput={(e) => setSeed((e.target as HTMLInputElement).value)} />
        </label>
        <fieldset class="modes inline">
          <legend>Spielmodus</legend>
          <label class="radio">
            <input type="radio" name="mode" checked={mode === 'survival'} onChange={() => setMode('survival')} /> Überleben
          </label>
          <label class="radio">
            <input type="radio" name="mode" checked={mode === 'creative'} onChange={() => setMode('creative')} /> Kreativ
          </label>
        </fieldset>
        <fieldset class="modes inline">
          <legend>Schwierigkeit</legend>
          {DIFFICULTY_NAMES.map((n, i) => (
            <label class="radio" key={n}>
              <input type="radio" name="difficulty" checked={difficulty === i} onChange={() => setDifficulty(i as Difficulty)} /> {n}
            </label>
          ))}
        </fieldset>
        <label class="check">
          <input type="checkbox" checked={blastBlocks} onChange={(e) => setBlast((e.target as HTMLInputElement).checked)} />
          Explosionen zerstören Blöcke
        </label>
        <label class="check">
          <input type="checkbox" checked={keepInventory} onChange={(e) => setKeep((e.target as HTMLInputElement).checked)} />
          Inventar bleibt beim Tod erhalten
        </label>
        <div class="row">
          <Button kind="primary" onClick={create}>
            Welt erstellen
          </Button>
          <Button onClick={() => (screen.value = 'worlds')}>Abbrechen</Button>
        </div>
      </div>
    </div>
  );
}

function Slider(props: { label: string; value: number; min: number; max: number; step?: number; format?: (v: number) => string; onChange: (v: number) => void }) {
  return (
    <label class="slider">
      <span>
        {props.label}: <b>{props.format ? props.format(props.value) : props.value}</b>
      </span>
      <input
        type="range"
        min={props.min}
        max={props.max}
        step={props.step ?? 1}
        value={props.value}
        onInput={(e) => props.onChange(Number((e.target as HTMLInputElement).value))}
      />
    </label>
  );
}

function SettingsScreen() {
  const s = settings.value;
  return (
    <div class="screen panel-screen">
      <div class="panel">
        <Title text="Einstellungen" />
        <Slider
          label="Sichtweite"
          value={s.renderDistance}
          min={2}
          max={env.VITE_MAX_RENDER_DISTANCE}
          format={(v) => `${v} Chunks`}
          onChange={(v) => updateSettings({ renderDistance: v })}
        />
        <Slider label="Sichtfeld (FOV)" value={s.fov} min={50} max={110} format={(v) => `${v}°`} onChange={(v) => updateSettings({ fov: v })} />
        <Slider
          label="Empfindlichkeit beim Umschauen"
          value={s.sensitivity}
          min={10}
          max={300}
          step={5}
          format={(v) => `${v} %`}
          onChange={(v) => updateSettings({ sensitivity: v })}
        />
        <Slider
          label="Auflösung"
          value={Math.round(s.renderScale * 100)}
          min={50}
          max={100}
          step={5}
          format={(v) => `${v} %`}
          onChange={(v) => updateSettings({ renderScale: v / 100 })}
        />
        <Slider label="Helligkeit" value={s.brightness} min={0} max={100} step={5} format={(v) => (v === 0 ? 'düster' : v === 100 ? 'hell' : `${v} %`)} onChange={(v) => updateSettings({ brightness: v })} />
        <Slider label="Lautstärke gesamt" value={s.volumeMaster} min={0} max={100} step={5} format={(v) => `${v} %`} onChange={(v) => updateSettings({ volumeMaster: v })} />
        <Slider label="Effekte" value={s.volumeEffects} min={0} max={100} step={5} format={(v) => `${v} %`} onChange={(v) => updateSettings({ volumeEffects: v })} />
        <Slider label="Musik" value={s.volumeMusic} min={0} max={100} step={5} format={(v) => `${v} %`} onChange={(v) => updateSettings({ volumeMusic: v })} />
        <fieldset class="modes inline">
          <legend>Texturstil</legend>
          {(
            [
              [1, 'Fein'],
              [2, 'Pixelig'],
              [4, 'Sehr pixelig'],
            ] as const
          ).map(([v, label]) => (
            <label class="radio" key={v}>
              <input type="radio" name="texstyle" checked={s.textureStyle === v} onChange={() => updateSettings({ textureStyle: v })} /> {label}
            </label>
          ))}
        </fieldset>
        <label class="check">
          <input type="checkbox" checked={s.invertY} onChange={(e) => updateSettings({ invertY: (e.target as HTMLInputElement).checked })} />
          Maus-Y-Achse umkehren
        </label>
        <label class="check">
          <input type="checkbox" checked={s.bobbing} onChange={(e) => updateSettings({ bobbing: (e.target as HTMLInputElement).checked })} />
          Kamera wippt beim Laufen
        </label>
        <label class="check">
          <input type="checkbox" checked={s.autoJump} onChange={(e) => updateSettings({ autoJump: (e.target as HTMLInputElement).checked })} />
          Von selbst auf Blöcke springen
        </label>
        {touchMode.value && (
          <>
            <fieldset class="modes inline">
              <legend>Zielen</legend>
              <label class="radio">
                <input type="radio" name="touchaim" checked={s.touchAim === 'finger'} onChange={() => updateSettings({ touchAim: 'finger' })} /> wo der Finger tippt
              </label>
              <label class="radio">
                <input type="radio" name="touchaim" checked={s.touchAim === 'kreuz'} onChange={() => updateSettings({ touchAim: 'kreuz' })} /> mit Fadenkreuz
              </label>
            </fieldset>
            <Slider label="Grösse der Knöpfe" value={s.touchScale} min={70} max={150} step={5} format={(v) => `${v} %`} onChange={(v) => updateSettings({ touchScale: v })} />
            <label class="check">
              <input type="checkbox" checked={s.touchLeft} onChange={(e) => updateSettings({ touchLeft: (e.target as HTMLInputElement).checked })} />
              Steuerknüppel rechts
            </label>
          </>
        )}
        <label class="check">
          <input
            type="checkbox"
            checked={s.showFps}
            onChange={(e) => {
              const v = (e.target as HTMLInputElement).checked;
              updateSettings({ showFps: v });
              showDebug.value = v;
            }}
          />
          Debug-Anzeige (F3) beim Start einblenden
        </label>
        <p class="hint">{byInput('Maus: Linksklick abbauen (halten) oder angreifen · Rechtsklick platzieren, benutzen, essen oder Bogen spannen (halten) · Mittelklick Block wählen · 1–9/Mausrad Hotbar · G Ziele · Esc Pause', 'Finger: ziehen schaut um · tippen benutzt, setzt oder schlägt zu · halten baut ab, isst oder spannt den Bogen · Steuerknüppel über den Rand nach vorn: sprinten · Hotbar-Platz halten: wegwerfen')}</p>
        <div class="row">
          {!touchMode.value && <Button onClick={() => (screen.value = 'keys')}>Tastenbelegung …</Button>}
          <Button onClick={() => updateSettings({ ...DEFAULT_SETTINGS })}>Zurücksetzen</Button>
          <Button kind="primary" onClick={() => (screen.value = settingsReturn.value)}>
            Fertig
          </Button>
        </div>
      </div>
    </div>
  );
}

function LoadingScreen() {
  return (
    <div class="screen loading">
      <Logo />
      <div class="progress" role="progressbar" aria-valuenow={Math.round(loadingProgress.value * 100)}>
        <div style={{ width: `${Math.round(loadingProgress.value * 100)}%` }} />
      </div>
      <p>{loadingText.value}</p>
    </div>
  );
}

function DebugOverlay() {
  const d = debugInfo.value;
  if (!d) return <div class="debug">…</div>;
  return (
    <div class="debug">
      <div>
        {GAME_NAME} {GAME_VERSION} · {d.fps} FPS ({d.frameMs} ms)
      </div>
      <div>
        XYZ: {d.x.toFixed(2)} / {d.y.toFixed(2)} / {d.z.toFixed(2)}
      </div>
      <div>
        Chunk: {d.chunkX} {d.chunkZ} · Blick: {d.facing}
      </div>
      <div>
        Biom: {d.biome} · Licht: {d.light} · Uhrzeit {d.time}
      </div>
      <div>Ziel: {d.target}</div>
      <div>
        Chunks geladen: {d.loaded} · Meshes: {d.meshes} · offen: {d.pending}
      </div>
      <div>
        Draw Calls: {d.calls} · Dreiecke: {(d.triangles / 1000).toFixed(0)}k
      </div>
      <div>
        Worker: {d.workers} · Gen {d.genMs} ms · Mesh {d.meshMs} ms {d.flying ? '· fliegt' : ''}
      </div>
    </div>
  );
}

function Stats() {
  const ps = playerState.value;
  if (!ps || ps.mode === 'creative') return null;
  const row = (value: number, full: 'heart' | 'heartRegen' | 'food' | 'armor', half: 'heartHalf' | null, empty: 'heartEmpty' | 'foodEmpty' | 'armorEmpty', reverse = false) => {
    const icons = Array.from({ length: 10 }, (_, i) => {
      const v = value - i * 2;
      const name = v >= 2 ? full : v >= 1 && half ? half : v >= 1 ? full : empty;
      return <img key={i} src={hudIcon(name)} alt="" />;
    });
    return <div class={`stat-row ${reverse ? 'reverse' : ''}`}>{reverse ? icons.reverse() : icons}</div>;
  };
  const bubbles = Math.ceil((Math.max(0, ps.air) / MAX_AIR) * 10);
  return (
    <div class="stats">
      <div class="stats-left">
        {ps.armorPoints > 0 && row(ps.armorPoints, 'armor', null, 'armorEmpty')}
        {row(Math.ceil(ps.health), ps.regen ? 'heartRegen' : 'heart', 'heartHalf', 'heartEmpty')}
      </div>
      <div class="stats-right">
        {ps.air < MAX_AIR && (
          <div class="stat-row reverse">
            {Array.from({ length: bubbles }, (_, i) => (
              <img key={i} src={hudIcon('bubble')} alt="" />
            ))}
          </div>
        )}
        {row(ps.hunger, 'food', null, 'foodEmpty', true)}
      </div>
    </div>
  );
}

/** Erfahrungsleiste mit Stufe über der Hotbar. */
function XpBar() {
  const ps = playerState.value;
  if (!ps || ps.mode === 'creative') return null;
  return (
    <div class="xp">
      <div class="xp-bar">
        <div style={{ width: `${Math.round(ps.xp * 100)}%` }} />
      </div>
      {ps.level > 0 && (
        <span class="xp-level">
          <PixelText text={String(ps.level)} px={2} />
        </span>
      )}
    </div>
  );
}

/** Kurzer roter Rand nach einem Treffer. */
function HurtFlash() {
  const at = hurtAt.value;
  const [, tick] = useState(0);
  useEffect(() => {
    if (!at) return;
    const t = setTimeout(() => tick((n) => n + 1), 260);
    return () => clearTimeout(t);
  }, [at]);
  return at && performance.now() - at < 240 ? <div class="hurt-flash" key={at} /> : null;
}

function SleepOverlay() {
  if (!playerState.value?.sleeping) return null;
  const s = sleepInfo.value;
  return (
    <div class="sleep">
      <p>{s && s.total > 1 ? `${s.sleeping} von ${s.total} schlafen …` : 'Gute Nacht …'}</p>
      <Button onClick={() => currentGame()?.wake()}>Aufstehen</Button>
    </div>
  );
}

function Hud() {
  const playing = screen.value === 'playing';
  const ps = playerState.value;
  const charge = attackCharge.value;
  // Ausgeblendet nur beim Spielen; Chat, Meldungen und Fenster bleiben erreichbar
  if (hudHidden.value && playing && pointerLocked.value) return null;
  return (
    <div class="hud">
      {underwater.value && <div class="underwater" />}
      {zooming.value && <div class="spyglass" />}
      {burning.value && ps?.mode === 'survival' && <div class="burning" />}
      <HurtFlash />
      {playing && !ps?.sleeping && (!touchMode.value || touchInfo.value.cross) && <div class={`crosshair ${aiming.value ? 'aim' : ''}`} />}
      {playing && charge < 1 && (
        <div class="charge">
          <div style={{ width: `${Math.round(charge * 100)}%` }} />
        </div>
      )}
      <SleepOverlay />
      <CompassBar />
      <EffectList />
      {playing && <PotInfo />}
      {playing && <ExhibitInfo />}
      <GoalToast />
      <CodexToasts />
      {playing && <CatchToast />}
      {buildInfo.value && <BuildBar info={buildInfo.value} />}
      {bossInfo.value && <BossBar />}
      {raidInfo.value && <RaidBar />}
      <DailyHud />
      {playing && eatProgress.value > 0 && (
        <div class="eat-bar">
          <div style={{ width: `${Math.round(eatProgress.value * 100)}%` }} />
        </div>
      )}
      {ps && ps.health < 6 && ps.mode === 'survival' && <div class="low-health" />}
      <Stats />
      <XpBar />
      <Hotbar />
      {roomInfo.value && screen.value !== 'chat' && <ChatLines all={false} />}
      <PlayerList />
      {showDebug.value && <DebugOverlay />}
      {playing && !pointerLocked.value && !benchMode && (
        <div class="click-to-play" onClick={() => void currentGame()?.lock()}>
          {byInput('Klicken zum Spielen', 'Tippen zum Spielen')}
        </div>
      )}
    </div>
  );
}

function RoomPanel() {
  const r = roomInfo.value;
  const [copied, setCopied] = useState(false);
  if (!r) return null;
  return (
    <div class="room-box">
      <span class="hint">Raumcode{r.host ? ' – gib ihn deinen Freunden' : ''}</span>
      <div class="room-code">
        <PixelText text={r.code} px={5} />
      </div>
      <Button
        onClick={() => {
          void navigator.clipboard
            ?.writeText(r.code)
            .then(() => setCopied(true))
            .catch(() => setCopied(false));
        }}
      >
        {copied ? 'Kopiert!' : 'Code kopieren'}
      </Button>
      {r.players.length > 0 && <p class="hint">Im Raum: {r.players.join(', ')}</p>}
    </div>
  );
}

/** Welt-Einstellungen im Pausemenü (im Mehrspieler nur für den Gastgeber). */
function RulesPanel() {
  const r = worldRules.value!;
  const set = (patch: Partial<typeof r>): void => currentGame()?.setRules(patch);
  const next = ((r.difficulty + 1) % 4) as Difficulty;
  return (
    <>
      <Button onClick={() => set({ difficulty: next })}>{`Stufe: ${DIFFICULTY_NAMES[r.difficulty]}`}</Button>
      <Button onClick={() => set({ blastBlocks: !r.blastBlocks })}>{`Sprengschäden: ${r.blastBlocks ? 'an' : 'aus'}`}</Button>
      <Button onClick={() => set({ keepInventory: !r.keepInventory })}>{`Beim Tod: ${r.keepInventory ? 'Inventar bleibt' : 'Items fallen'}`}</Button>
      {roomInfo.value && <Button onClick={() => set({ pvp: !r.pvp })}>{`Duelle: ${r.pvp ? 'an' : 'aus'}`}</Button>}
    </>
  );
}

function PauseMenu() {
  const r = roomInfo.value;
  const daily = !!dailyInfo.value;
  const canSwitchMode = !daily && (!r || r.host);
  return (
    <div class="screen overlay">
      <div class="panel pause">
        <Title text="Pause" />
        <RoomPanel />
        <div class="pause-grid">
          <div class="span">
            <Button kind="primary" onClick={() => currentGame()?.resume()}>
              Weiterspielen
            </Button>
          </div>
          <Button onClick={() => (screen.value = 'goals')}>{`Ziele (${playerState.value?.goals.length ?? 0})`}</Button>
          <Button onClick={() => (screen.value = 'map')}>Karte</Button>
          <Button onClick={() => (screen.value = 'book')}>Naturkundebuch</Button>
          <Button onClick={() => (screen.value = 'plans')}>Baupläne</Button>
          <Button
            onClick={() => {
              settingsReturn.value = 'paused';
              screen.value = 'settings';
            }}
          >
            Einstellungen
          </Button>
          <FullscreenButton />
          {touchMode.value && <Button onClick={() => (currentGame()?.nextView(), currentGame()?.resume())}>Ansicht wechseln</Button>}
          {canSwitchMode && (
            <Button
              onClick={() => {
                const g = currentGame();
                if (g) g.setMode(g.mode === 'creative' ? 'survival' : 'creative');
              }}
            >
              {`Modus: ${playerState.value?.mode === 'creative' ? 'Kreativ' : 'Überleben'}`}
            </Button>
          )}
          {canSwitchMode && worldRules.value && <RulesPanel />}
          <div class="span">
            <Button onClick={() => void quitGame(true)}>{r ? (r.host ? 'Raum schliessen & speichern' : 'Raum verlassen') : daily ? 'Lauf abbrechen' : 'Speichern & zum Menü'}</Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function MultiplayerScreen() {
  const [name, setName] = useState(savedPlayerName() || suggestedName.value);
  const [code, setCode] = useState(invitedCode.value);
  const [worldId, setWorldId] = useState(worlds.value[0]?.id ?? '');
  const list = worlds.value;
  const status = mpStatus.value;
  const nameOk = name.trim().length > 0;
  return (
    <div class="screen panel-screen">
      <div class="panel wide">
        <Title text="Mehrspieler" />
        <label>
          Dein Name
          <input value={name} maxLength={20} placeholder="z. B. Wanderer" onInput={(e) => setName((e.target as HTMLInputElement).value)} />
        </label>
        <div class="mp-grid">
          <section class="mp-box">
            <h3 class="subtitle">
              <PixelText text="Raum erstellen" px={2} />
            </h3>
            <p class="hint">Öffne eine deiner Welten für Freunde. Änderungen werden in deiner Welt gespeichert.</p>
            <label>
              Welt
              <select class="select" value={worldId} onChange={(e) => setWorldId((e.target as HTMLSelectElement).value)}>
                {list.length === 0 && <option value="">Keine Welt – erstelle zuerst eine im Einzelspieler</option>}
                {list.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </label>
            <Button
              kind="primary"
              disabled={!nameOk || !worldId}
              onClick={() => {
                const meta = list.find((w) => w.id === worldId);
                if (meta) void hostWorld(meta, name.trim());
              }}
            >
              Raum erstellen
            </Button>
          </section>
          <section class="mp-box">
            <h3 class="subtitle">
              <PixelText text="Beitreten" px={2} />
            </h3>
            <p class="hint">Gib den 6-stelligen Raumcode ein, den du bekommen hast.</p>
            <label>
              Raumcode
              <input
                class="code-input"
                value={code}
                maxLength={14}
                placeholder="z. B. K7QX2M"
                onInput={(e) => setCode((e.target as HTMLInputElement).value.toUpperCase())}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && nameOk) void joinRoom(code, name.trim());
                }}
              />
            </label>
            <Button kind="primary" disabled={!nameOk || code.trim().length < 4} onClick={() => void joinRoom(code, name.trim())}>
              Beitreten
            </Button>
          </section>
        </div>
        {status && <p class="mp-status">{status}</p>}
        <div class="row">
          <Button onClick={() => (screen.value = 'menu')}>Zurück</Button>
        </div>
      </div>
    </div>
  );
}

function ChatLines({ all }: { all: boolean }) {
  const now = Date.now();
  const lines = chatLog.value.filter((l) => all || now - l.at < 10_000).slice(all ? -12 : -6);
  const [, force] = useState(0);
  useEffect(() => {
    if (all) return;
    const id = setInterval(() => force((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [all]);
  if (lines.length === 0) return null;
  return (
    <div class={`chat-lines ${all ? 'all' : ''}`}>
      {lines.map((l, i) => (
        <div key={`${l.at}-${i}`} class={l.system ? 'sys' : ''}>
          {l.system ? l.text : `<${l.from}> ${l.text}`}
        </div>
      ))}
    </div>
  );
}

function ChatInput() {
  const [text, setText] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <div class="chat-input-wrap">
      <ChatLines all />
      <input
        ref={ref}
        class="chat-input"
        value={text}
        maxLength={200}
        placeholder={byInput('Nachricht … (Enter senden, Esc schliessen)', 'Nachricht …')}
        onInput={(e) => setText((e.target as HTMLInputElement).value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') {
            currentGame()?.sendChat(text);
            setText('');
            currentGame()?.closeChat();
          } else if (e.key === 'Escape') currentGame()?.closeChat();
        }}
      />
      {touchMode.value && (
        <div class="row">
          <Button
            kind="primary"
            onClick={() => {
              currentGame()?.sendChat(text);
              currentGame()?.closeChat();
            }}
          >
            Senden
          </Button>
          <Button onClick={() => currentGame()?.closeChat()}>Schliessen</Button>
        </div>
      )}
    </div>
  );
}

function PlayerList() {
  const r = roomInfo.value;
  if (!r || !tabHeld.value) return null;
  return (
    <div class="player-list">
      <PixelText text={`Raum ${r.code}`} px={2} />
      {(r.players.length ? r.players : ['nur du']).map((n) => (
        <div key={n}>{n}</div>
      ))}
    </div>
  );
}

function DeathScreen() {
  const ps = playerState.value;
  return (
    <div class="screen overlay death">
      <div class="panel">
        <Title text="Du bist gestorben" />
        <p>{deathMessage.value}</p>
        {ps && ps.score > 0 && (
          <p class="score">
            {ps.score} Punkte · {ps.days === 1 ? '1 Tag' : `${ps.days} Tage`} überlebt
          </p>
        )}
        <p class="hint">{worldRules.value?.keepInventory ? 'Dein Inventar bleibt dir erhalten.' : 'Deine Items liegen dort, wo du gestorben bist (5 Minuten lang).'}</p>
        <div class="stack">
          <Button kind="primary" onClick={() => currentGame()?.respawn()}>
            Wiederbeleben
          </Button>
          <Button onClick={() => void quitGame(true)}>Zum Hauptmenü</Button>
        </div>
      </div>
    </div>
  );
}

function KeysScreen() {
  const [waiting, setWaiting] = useState<{ action: Action; slot: 0 | 1 } | null>(null);
  const kb = keybindings.value;
  const bad = conflicts(kb);
  useEffect(() => {
    if (!waiting) return;
    const onKey = (e: KeyboardEvent): void => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') setBinding(waiting.action, waiting.slot, null);
      else setBinding(waiting.action, waiting.slot, e.code);
      setWaiting(null);
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [waiting]);
  return (
    <div class="screen panel-screen">
      <div class="panel wide">
        <Title text="Tastenbelegung" />
        <div class="keys">
          {(Object.keys(ACTION_LABELS) as Action[]).map((a) => (
            <div class="key-row" key={a}>
              <span>{ACTION_LABELS[a]}</span>
              {([0, 1] as const).map((slot) => {
                const code = kb[a][slot];
                const active = waiting?.action === a && waiting.slot === slot;
                return (
                  <button key={slot} class={`btn key ${code && bad.has(code) ? 'conflict' : ''}`} onClick={() => setWaiting({ action: a, slot })}>
                    {active ? 'Taste drücken …' : code ? keyLabel(code) : '–'}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        <p class="hint">Klicke ein Feld und drücke die neue Taste. Esc entfernt die Belegung. Rot = doppelt belegt.</p>
        <p class="hint">Strg+W schliesst im Browserfenster den Tab. Tippe Strg nur an, nimm R oder spiele im Vollbild.</p>
        <div class="row">
          <Button onClick={() => resetBindings()}>Standard wiederherstellen</Button>
          <Button kind="primary" onClick={() => (screen.value = 'settings')}>
            Fertig
          </Button>
        </div>
      </div>
    </div>
  );
}

function ErrorScreen() {
  return (
    <div class="screen panel-screen">
      <div class="panel">
        <Title text="Hoppla" />
        <p>{errorText.value}</p>
        <Button onClick={() => location.reload()}>Neu laden</Button>
      </div>
    </div>
  );
}

/** Lebensbalken der Fahlmotte; die Punkte zeigen, wie viele Sternlaternen brennen. */
/** Nachtansturm: Mut des Dorfes, Welle und verbliebene Gegner. */
function RaidBar() {
  const r = raidInfo.value!;
  const text = r.phase === 'welle' ? `Welle ${r.wave} von ${r.waves} · noch ${r.left}` : r.phase === 'warnung' ? `Sie kommen in ${r.seconds} s` : `Nächste Welle in ${r.seconds} s`;
  return (
    <div class={`boss-bar raid ${r.courage < 35 ? 'low' : ''}`}>
      <b>
        <PixelText text={`Ansturm auf ${r.village}`} px={2} />
      </b>
      <span class="boss-life" title="Mut des Dorfes">
        <i style={{ width: `${r.courage}%` }} />
        <em>Mut {r.courage}</em>
      </span>
      <small>{text}</small>
    </div>
  );
}

function BossBar() {
  const b = bossInfo.value!;
  const lamps = b.kind === 'koloss' ? 4 : RIM_LANTERNS;
  return (
    <div class={`boss-bar ${b.kind ?? ''} ${b.blind ? 'blind' : ''}`}>
      <b>
        <PixelText text={b.name} px={2} />
      </b>
      <span class="boss-life">
        <i style={{ width: `${b.health * 100}%` }} />
      </span>
      <span class="boss-lamps" title={b.kind === 'koloss' ? 'Volle Löschkübel' : 'Brennende Sternlaternen'}>
        {Array.from({ length: lamps }, (_, i) => (
          <i key={i} class={`${i < b.lit ? 'on' : ''} ${!b.kind && i === BLIND_LANTERNS - 1 ? 'mark' : ''}`} />
        ))}
      </span>
    </div>
  );
}

function Notice() {
  return notice.value ? <div class="notice">{notice.value}</div> : null;
}

export function App() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ref.current) setGameContainer(ref.current);
  }, []);
  const s = screen.value;
  const inGame =
    s === 'playing' ||
    s === 'paused' ||
    s === 'inventory' ||
    s === 'dead' ||
    s === 'chat' ||
    s === 'goals' ||
    s === 'map' ||
    s === 'book' ||
    s === 'sign' ||
    s === 'loom' ||
    s === 'punch' ||
    s === 'dailyEnd' ||
    (s === 'plans' && !!currentGame()) ||
    ((s === 'settings' || s === 'keys') && settingsReturn.value === 'paused');
  return (
    <div class={`app ${inGame ? 'in-game' : ''} ${touchMode.value ? 'touch-ui' : ''}`}>
      <div ref={ref} class="game-container" />
      {!inGame && s !== 'loading' && <div class="backdrop" />}
      {inGame && s !== 'settings' && s !== 'keys' && <TouchControls />}
      {inGame && s !== 'settings' && s !== 'keys' && <Hud />}
      {s === 'boot' && <div class="screen loading"><Logo /></div>}
      {s === 'menu' && <MainMenu />}
      {s === 'worlds' && <WorldList />}
      {s === 'create' && <CreateWorld />}
      {s === 'settings' && <SettingsScreen />}
      {s === 'loading' && <LoadingScreen />}
      {s === 'paused' && <PauseMenu />}
      {s === 'inventory' && <InventoryScreen />}
      {s === 'dead' && <DeathScreen />}
      {s === 'goals' && <GoalsScreen />}
      {s === 'map' && <MapScreen />}
      {s === 'book' && <CodexScreen />}
      {s === 'sign' && <SignScreen />}
      {s === 'loom' && <LoomScreen />}
      {s === 'punch' && <PunchScreen />}
      {s === 'plans' && <PlansScreen />}
      {s === 'daily' && <DailyScreen />}
      {s === 'dailyEnd' && <DailyEnd />}
      {s === 'keys' && <KeysScreen />}
      {s === 'multiplayer' && <MultiplayerScreen />}
      {s === 'chat' && <ChatInput />}
      {s === 'error' && <ErrorScreen />}
      <Notice />
    </div>
  );
}

export type { WorldMeta };
