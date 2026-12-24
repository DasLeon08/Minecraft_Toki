import type { World } from '@blockcraft/shared';
import type * as THREE from 'three';

/** Lichtumgebung für alles, was kein Chunk ist (gleiche Kurve wie im Chunk-Shader). */
export interface LightEnv {
  daylight: number;
  tint: THREE.Color;
  /** Zusatzhelligkeit aus den Einstellungen (0–1). */
  gamma: number;
  /** Mindestens so viel Himmelslicht (unter Wasser). */
  floor?: number;
}

export function lightCurve(l: number, gamma: number): number {
  const base = 0.035 + 0.965 * l * Math.sqrt(l);
  return base + (Math.sqrt(l) * 0.75 + 0.16 - base) * gamma * 0.55 * (1 - l);
}

/** RGB-Helligkeit an einer Position. */
export function entityLight(world: World, x: number, y: number, z: number, env: LightEnv, out: [number, number, number]): [number, number, number] {
  const l = world.getLight(Math.floor(x), Math.floor(y), Math.floor(z));
  const sky = lightCurve(Math.max((l >> 4) / 15, env.floor ?? 0) * env.daylight, env.gamma);
  const b = l & 15 ? lightCurve((l & 15) / 15, env.gamma) : 0;
  out[0] = Math.max(sky * env.tint.r, b);
  out[1] = Math.max(sky * env.tint.g, b * 0.86);
  out[2] = Math.max(sky * env.tint.b, b * 0.66);
  return out;
}
