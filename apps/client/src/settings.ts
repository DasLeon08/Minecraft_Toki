import { signal } from '@preact/signals';
import type { PixelStyle } from '@blockcraft/shared';
import { env } from './config/env';

/** Gerät mit Touchscreen und ohne Maus (Handy, Tablet). */
export const touchDevice = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;

export interface Settings {
  renderDistance: number;
  fov: number;
  /** Maus-Sensitivität in Prozent (100 = Standard). */
  sensitivity: number;
  invertY: boolean;
  /** Kamera wippt beim Laufen und kippt bei Treffern. */
  bobbing: boolean;
  showFps: boolean;
  /** Springt beim Laufen von selbst auf Blöcke. */
  autoJump: boolean;
  /** Handy: tippen, wo man hinzeigt – oder zielen mit dem Fadenkreuz. */
  touchAim: 'finger' | 'kreuz';
  /** Handy: Grösse der Knöpfe in Prozent; Steuerknüppel rechts. */
  touchScale: number;
  touchLeft: boolean;
  /** Auflösungsfaktor (0.5–1). */
  renderScale: number;
  /** Texturstil: 1 = fein, 2 = pixelig, 4 = sehr pixelig. */
  textureStyle: PixelStyle;
  /** Lautstärken in Prozent. */
  volumeMaster: number;
  volumeEffects: number;
  volumeMusic: number;
  /** Helligkeit dunkler Bereiche in Prozent (0–100). */
  brightness: number;
}

const KEY = 'bc.settings.v1';

const onTouch = touchDevice();

/** Handys haben weniger Leistung: kürzere Sicht und gröbere Auflösung als Start. */
export const DEFAULT_SETTINGS: Settings = {
  renderDistance: Math.min(onTouch ? 5 : env.VITE_DEFAULT_RENDER_DISTANCE, env.VITE_MAX_RENDER_DISTANCE),
  fov: 70,
  sensitivity: 100,
  invertY: false,
  bobbing: true,
  showFps: false,
  autoJump: onTouch,
  touchAim: 'finger',
  touchScale: 100,
  touchLeft: false,
  renderScale: onTouch ? 0.6 : 1,
  textureStyle: 1,
  volumeMaster: 80,
  volumeEffects: 100,
  volumeMusic: 50,
  brightness: 30,
};

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) };
      s.renderDistance = Math.max(2, Math.min(env.VITE_MAX_RENDER_DISTANCE, Math.round(s.renderDistance)));
      s.fov = Math.max(50, Math.min(110, s.fov));
      s.sensitivity = Math.max(10, Math.min(300, s.sensitivity));
      s.renderScale = Math.max(0.5, Math.min(1, s.renderScale));
      if (![1, 2, 4].includes(s.textureStyle)) s.textureStyle = 1;
      if (s.touchAim !== 'kreuz') s.touchAim = 'finger';
      s.touchScale = Math.max(70, Math.min(150, Number(s.touchScale) || 100));
      s.brightness = Math.max(0, Math.min(100, Number(s.brightness) || 0));
      return s;
    }
  } catch {
    // Speicher nicht verfügbar (privater Modus, iframe-Sandbox): Standardwerte nutzen
  }
  return { ...DEFAULT_SETTINGS };
}

export const settings = signal<Settings>(load());

export function updateSettings(patch: Partial<Settings>): void {
  settings.value = { ...settings.value, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(settings.value));
  } catch {
    // ignorieren
  }
}
