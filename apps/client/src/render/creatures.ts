/** Figuren aus Quadern: Bauplan und Bewegung jeder Kreatur (eigene Entwürfe). */
import * as THREE from 'three';
import { getItem, mobSkin, MobType, WOOL_COLORS } from '@blockcraft/shared';
import type { Part } from './BoxBatch';
import { figureSwing } from './motion';

/** Zustand einer Figur für ein Bild. */
export interface Pose {
  /** Lauf-Phase und Stärke des Schwungs (0–1) für Leib, Fühler, Ruder … */
  walk: number;
  swing: number;
  /** Gang der Beine (und Arme der Spielfigur): Phase und Ausschlag nach Tempo. */
  stride: number;
  gait: number;
  headYaw: number;
  headPitch: number;
  /** Laufende Zeit in Sekunden (für Atmen, Zappeln). */
  time: number;
  /** 0–1: Angriff bzw. drohende Haltung. */
  attack: number;
  /** 0–1: aufgebläht. */
  swell: number;
  sheared: boolean;
  grazing: boolean;
  /** 0–1: Kopf beim Fressen am Boden (weich übergeblendet); 0–1: in der Luft (Flügel schlagen). */
  graze?: number;
  air?: number;
  variant: number;
  /** −1 … 1: fällt bzw. steigt (Sprünge). */
  rise?: number;
  /** 0–1: geduckt (weich übergeblendet). */
  crouch?: number;
  /** Fortschritt des Armschlags 0–1 (1 = Ruhe). */
  strike?: number;
  /** Trägt etwas in der Haupthand bzw. Nebenhand; zielt mit dem Bogen. */
  holds?: readonly [boolean, boolean];
  bow?: boolean;
  /** Rüstung des Spielers: Farbe je Platz (Helm, Brust, Beine, Stiefel) oder −1. */
  armor?: readonly number[];
  /** Grundfarbe der Kleidung (Spieler). */
  color?: number;
  /** Sitzt im Kahn; `rowing` = Phase des Ruderschlags (nur am Ruderplatz). */
  sitting?: boolean;
  /** Hängt mit beiden Händen an einem Seil. */
  hang?: boolean;
  /** Schild oben: `RIGHT` = Haupthand, `-RIGHT` = Nebenhand. */
  guard?: number;
  rowing?: number;
  /** 0–1: sitzt am Boden (Begleiter). */
  resting?: number;
}

/** Ruderschlag: beide Arme und beide Ruder im Gleichtakt. */
const stroke = (p: Pose): number => Math.sin(p.walk * 0.5) * Math.min(1, p.swing * 1.4);
const oar = (side: 1 | -1): Limb[] => {
  const rot = (p: Pose): V3 => (p.variant & 1 ? [0, side * (0.1 + stroke(p) * 0.55), side * (-0.42 + Math.cos(p.walk * 0.5) * 0.2 * p.swing)] : [0, side * 1.45, side * -0.05]);
  return [
    { size: [19, 1.3, 1.3], pivot: [9.5 * side, 8, -1], at: [6.5 * side, 0, 0], side: s('ruder'), rot },
    { size: [7, 0.8, 3.6], pivot: [9.5 * side, 8, -1], at: [18 * side, 0, 0], side: s('ruder'), rot },
  ];
};

/** Ein Teil mit optionaler Einfärbung und Drehung im Bild. */
interface Limb extends Part {
  rot?: (p: Pose) => [number, number, number];
  shift?: (p: Pose) => [number, number, number];
  tint?: (p: Pose) => number;
  show?: (p: Pose) => boolean;
  /** Vergrösserung in Pixeln. */
  grow?: (p: Pose) => number;
}

const s = mobSkin;
type V3 = [number, number, number];
const leg = (x: number, z: number, y: number, size: V3, side: string, phase: 1 | -1, front?: string): Limb => ({
  size,
  pivot: [x, y, z],
  at: [0, -size[1] / 2, 0],
  side: s(side),
  front: s(front ?? side),
  rot: (p) => (p.sitting ? [1.42, x > 0 ? -0.16 : 0.16, 0] : [Math.cos(p.stride) * 1.4 * p.gait * phase, 0, 0]),
});
/** Kopfteile drehen sich gemeinsam um den Halsansatz. */
const headRot = (p: Pose): V3 => {
  // Beim Fressen senkt sich der Kopf und zupft am Gras
  const g = p.graze ?? (p.grazing ? 1 : 0);
  return [p.headPitch * (1 - g) + g * (-0.95 + Math.sin(p.time * 18) * 0.13), p.headYaw * (1 - g), 0];
};
/** Pendeln eines Arms gegenläufig zum Bein derselben Seite. */
const armSway = (p: Pose, side: number, amount = 1): number => -Math.cos(p.stride) * p.gait * amount * side;
const head = (pivot: V3, at: V3, size: V3, side: string, front?: string, extra: Partial<Limb> = {}): Limb => ({ size, pivot, at, side: s(side), front: s(front ?? side), rot: headRot, ...extra });

const WOOL_TINT: number[] = WOOL_COLORS.map((c) => ({ weiss: 0xffffff, grau: 0x9a969e, schwarz: 0x47424c, rot: 0xd05048, gelb: 0xf0c850, gruen: 0x70b050, blau: 0x5080d8, violett: 0xa068d0 })[c]);

const BOCK_NECK: V3 = [0, 17, -8];
const RIND_NECK: V3 = [0, 18, -9];
const HUHN_NECK: V3 = [0, 9, -3];

const MODELS: Partial<Record<MobType, Limb[]>> = {
  [MobType.Wollbock]: [
    { size: [10, 9, 14], pivot: [0, 13, 0], at: [0, 0, 0], side: s('bock_haut') },
    { size: [13, 12, 16], pivot: [0, 14, 0], at: [0, 0, 0], side: s('wolle'), tint: (p) => WOOL_TINT[p.variant] ?? 0xffffff, show: (p) => !p.sheared },
    { size: [8, 4, 6], pivot: [0, 20, -5], at: [0, 0, 0], side: s('wolle'), tint: (p) => WOOL_TINT[p.variant] ?? 0xffffff, show: (p) => !p.sheared },
    head(BOCK_NECK, [0, 1, -4], [7, 7, 8], 'bock_kopf', 'bock_gesicht'),
    // Gerollte Hörner aus drei Stücken je Seite
    head(BOCK_NECK, [4.5, 3.5, -2], [3, 3, 4], 'bock_horn'),
    head(BOCK_NECK, [-4.5, 3.5, -2], [3, 3, 4], 'bock_horn'),
    head(BOCK_NECK, [6, 1, -1], [2, 5, 3], 'bock_horn'),
    head(BOCK_NECK, [-6, 1, -1], [2, 5, 3], 'bock_horn'),
    head(BOCK_NECK, [6, -1.5, -3.5], [2, 2, 4], 'bock_horn'),
    head(BOCK_NECK, [-6, -1.5, -3.5], [2, 2, 4], 'bock_horn'),
    leg(3.2, -5, 9, [3, 9, 3], 'bock_bein', 1),
    leg(-3.2, -5, 9, [3, 9, 3], 'bock_bein', -1),
    leg(3.2, 5, 9, [3, 9, 3], 'bock_bein', -1),
    leg(-3.2, 5, 9, [3, 9, 3], 'bock_bein', 1),
  ],
  [MobType.Grunzel]: [
    { size: [11, 9, 15], pivot: [0, 9, 1], at: [0, 0, 0], side: s('grunzel') },
    // Moosbüschel auf dem Rücken
    { size: [7, 2, 10], pivot: [0, 14, 1], at: [0, 0, 0], side: s('moos') },
    { size: [3, 3, 4], pivot: [0, 15.5, -1], at: [0, 0, 0], side: s('moos') },
    head([0, 9, -6], [0, 0.5, -3.5], [9, 8, 7], 'grunzel', 'grunzel_gesicht'),
    head([0, 9, -6], [0, -1.5, -8], [5, 4, 3], 'grunzel_ruessel', 'grunzel_ruessel'),
    head([0, 9, -6], [3.4, -2.5, -8], [1, 4, 1], 'zahn'),
    head([0, 9, -6], [-3.4, -2.5, -8], [1, 4, 1], 'zahn'),
    head([0, 9, -6], [4.5, 4.5, -2], [3, 3, 1], 'grunzel'),
    head([0, 9, -6], [-4.5, 4.5, -2], [3, 3, 1], 'grunzel'),
    { size: [1, 1, 5], pivot: [0, 11, 8.5], at: [0, 0, 2], side: s('grunzel_ruessel'), rot: (p) => [0.6, Math.sin(p.time * 5) * 0.5, 0] },
    leg(3.6, -4, 5, [3, 5, 3], 'grunzel', 1),
    leg(-3.6, -4, 5, [3, 5, 3], 'grunzel', -1),
    leg(3.6, 6, 5, [3, 5, 3], 'grunzel', -1),
    leg(-3.6, 6, 5, [3, 5, 3], 'grunzel', 1),
  ],
  [MobType.Hornrind]: [
    { size: [13, 12, 19], pivot: [0, 15, 1], at: [0, 0, 0], side: s('rind') },
    { size: [10, 4, 8], pivot: [0, 22, -4], at: [0, 0, 0], side: s('rind_kopf') },
    head(RIND_NECK, [0, 0, -4], [8, 8, 8], 'rind_kopf', 'rind_gesicht'),
    // Weit ausladende Hörner, die nach oben schwingen
    head(RIND_NECK, [7.5, 3, -3], [8, 2, 2], 'rind_horn'),
    head(RIND_NECK, [-7.5, 3, -3], [8, 2, 2], 'rind_horn', undefined, {}),
    head(RIND_NECK, [11, 6, -3], [2, 5, 2], 'rind_horn'),
    head(RIND_NECK, [-11, 6, -3], [2, 5, 2], 'rind_horn'),
    { size: [1, 9, 1], pivot: [0, 20, 10.5], at: [0, -4.5, 0], side: s('rind_kopf'), rot: (p) => [0.25, 0, Math.sin(p.time * 1.7) * 0.3] },
    leg(4.2, -6, 9, [4, 9, 4], 'rind_kopf', 1),
    leg(-4.2, -6, 9, [4, 9, 4], 'rind_kopf', -1),
    leg(4.2, 8, 9, [4, 9, 4], 'rind_kopf', -1),
    leg(-4.2, 8, 9, [4, 9, 4], 'rind_kopf', 1),
  ],
  [MobType.Pickhuhn]: [
    { size: [6, 6, 8], pivot: [0, 7, 0.5], at: [0, 0, 0], side: s('huhn') },
    head(HUHN_NECK, [0, 2, -1], [4, 6, 4], 'huhn', 'huhn_gesicht'),
    head(HUHN_NECK, [0, 2, -4], [2, 2, 3], 'huhn_schnabel'),
    head(HUHN_NECK, [0, 6.5, -0.5], [1, 4, 4], 'huhn_kamm'),
    // Aufgestellter Schwanzfächer
    { size: [6, 6, 1], pivot: [0, 9, 4.5], at: [0, 2.5, 0.5], side: s('huhn'), rot: () => [-0.5, 0, 0] },
    { size: [1, 4, 6], pivot: [3.5, 9, 0.5], at: [0, -2, 0], side: s('huhn'), rot: (p) => [0, 0, 0.06 + (p.air ?? 0) * (0.9 + Math.sin(p.time * 26) * 0.75)] },
    { size: [1, 4, 6], pivot: [-3.5, 9, 0.5], at: [0, -2, 0], side: s('huhn'), rot: (p) => [0, 0, -0.06 - (p.air ?? 0) * (0.9 + Math.sin(p.time * 26) * 0.75)] },
    leg(1.6, 0.5, 4, [1, 4, 1], 'huhn_bein', 1),
    leg(-1.6, 0.5, 4, [1, 4, 1], 'huhn_bein', -1),
  ],
  [MobType.Moderling]: [
    // Gebeugter Rumpf aus Erde, langes Moos auf Kopf und Schultern
    { size: [9, 12, 6], pivot: [0, 9, 1], at: [0, 6, 0], side: s('moderling'), rot: () => [-0.22, 0, 0] },
    { size: [12, 3, 8], pivot: [0, 20, -1.5], at: [0, 0, 0], side: s('moderling_moos'), rot: () => [-0.22, 0, 0] },
    head([0, 20, -2.5], [0, 3.5, -2], [8, 7, 8], 'moderling', 'moderling_gesicht'),
    head([0, 20, -2.5], [0, 7.6, -2], [9, 2, 9], 'moderling_moos'),
    head([0, 20, -2.5], [3.8, 4.5, 1], [2, 6, 3], 'moderling_moos'),
    head([0, 20, -2.5], [-3.8, 4.5, 1], [2, 6, 3], 'moderling_moos'),
    { size: [3, 14, 3], pivot: [6, 19, -1], at: [0, -6, 0], side: s('moderling'), rot: (p) => [0.35 + p.attack * 1.1 + armSway(p, 1, 0.5) + Math.sin(p.time * 1.34) * 0.05, 0, -0.08] },
    { size: [3, 14, 3], pivot: [-6, 19, -1], at: [0, -6, 0], side: s('moderling'), rot: (p) => [0.35 + p.attack * 1.1 + armSway(p, -1, 0.5) - Math.sin(p.time * 1.34) * 0.05, 0, 0.08] },
    leg(2.4, 1, 9, [4, 9, 4], 'moderling', 1),
    leg(-2.4, 1, 9, [4, 9, 4], 'moderling', -1),
  ],
  [MobType.Dornling]: [
    { size: [4, 13, 4], pivot: [0, 6, 0], at: [0, 6, 0], side: s('dornling'), rot: (p) => [0, 0, Math.sin(p.time * 1.6) * 0.05] },
    // Blätterkragen
    { size: [15, 1, 6], pivot: [0, 19, 0], at: [0, 0, 0], side: s('dornling_blatt') },
    { size: [6, 1, 15], pivot: [0, 19, 0], at: [0, 0, 0], side: s('dornling_blatt') },
    head([0, 19, 0], [0, 4.5, 0], [9, 9, 9], 'dornling_kopf', 'dornling_gesicht'),
    head([0, 19, 0], [0, 10, 0], [5, 2, 5], 'dornling_blatt'),
    head([0, 19, 0], [5.5, 5, 0], [2, 2, 2], 'dornling_dorn'),
    head([0, 19, 0], [-5.5, 5, 0], [2, 2, 2], 'dornling_dorn'),
    head([0, 19, 0], [0, 5, 5.5], [2, 2, 2], 'dornling_dorn'),
    // Rankenarme mit Dornen
    { size: [2, 11, 2], pivot: [3, 16, 0], at: [0, -5, 0], side: s('dornling'), rot: (p) => [0.3 + p.attack * 1.4, 0, 0.55 + Math.sin(p.time * 2) * 0.08] },
    { size: [2, 11, 2], pivot: [-3, 16, 0], at: [0, -5, 0], side: s('dornling'), rot: (p) => [0.3 + p.attack * 1.4, 0, -0.55 - Math.sin(p.time * 2) * 0.08] },
    // Drei Wurzelbeine
    leg(3.5, -2.5, 7, [2, 7, 2], 'dornling', 1),
    leg(-3.5, -2.5, 7, [2, 7, 2], 'dornling', -1),
    leg(0, 4, 7, [2, 7, 2], 'dornling', 1),
  ],
  [MobType.Krabbler]: [
    { size: [13, 6, 14], pivot: [0, 6, 2], at: [0, 0, 0], side: s('krabbler_panzer') },
    { size: [9, 2, 10], pivot: [0, 10, 2], at: [0, 0, 0], side: s('krabbler_panzer') },
    // Kristalle auf dem Panzer
    { size: [2, 4, 2], pivot: [2, 12, 0], at: [0, 1, 0], side: s('krabbler_kristall'), rot: () => [0.2, 0, -0.3] },
    { size: [2, 5, 2], pivot: [-2, 12, 3], at: [0, 1, 0], side: s('krabbler_kristall'), rot: () => [-0.2, 0, 0.35] },
    { size: [1, 3, 1], pivot: [1, 12, 6], at: [0, 1, 0], side: s('krabbler_kristall'), rot: () => [-0.4, 0, -0.1] },
    head([0, 6, -5], [0, 0, -2.5], [7, 5, 5], 'krabbler_kopf', 'krabbler_gesicht'),
    head([0, 6, -5], [2.5, -1.5, -6.5], [1, 1, 4], 'krabbler_kristall'),
    head([0, 6, -5], [-2.5, -1.5, -6.5], [1, 1, 4], 'krabbler_kristall'),
    ...[-3, 2, 7].flatMap((z, i): Limb[] =>
      ([1, -1] as const).map((side) => ({
        size: [9, 1.6, 1.6] as V3,
        pivot: [6 * side, 6, z] as V3,
        at: [4.5 * side, 0, 0] as V3,
        side: s('krabbler_bein'),
        rot: (p: Pose): V3 => [0, Math.cos(p.stride * 2 + i * 2.1) * 0.45 * p.gait + (i - 1) * -0.35 * side, (-0.55 + Math.abs(Math.sin(p.stride + i * 2.1)) * 0.4 * p.gait) * side],
      })),
    ),
  ],
  [MobType.Sporling]: [
    { size: [8, 13, 8], pivot: [0, 3, 0], at: [0, 6.5, 0], side: s('sporling_stiel'), front: s('sporling_gesicht'), grow: (p) => p.swell * 3 },
    head([0, 15, 0], [0, 2, 0], [16, 5, 16], 'sporling_hut', undefined, { rot: (p) => [p.headPitch * 0.3, p.headYaw * 0.5, Math.sin(p.time * 2.2) * 0.04], grow: (p) => p.swell * 7 }),
    head([0, 15, 0], [0, 5.5, 0], [10, 3, 10], 'sporling_hut', undefined, { rot: (p) => [p.headPitch * 0.3, p.headYaw * 0.5, Math.sin(p.time * 2.2) * 0.04], grow: (p) => p.swell * 7 }),
    head([0, 15, 0], [0, -0.8, 0], [13, 1, 13], 'sporling_lamellen', undefined, { rot: (p) => [p.headPitch * 0.3, p.headYaw * 0.5, Math.sin(p.time * 2.2) * 0.04], grow: (p) => p.swell * 6 }),
    // Kleiner Pilz am Stiel
    { size: [5, 2, 5], pivot: [5, 7, 1], at: [0, 0, 0], side: s('sporling_hut') },
    { size: [1.5, 3, 1.5], pivot: [5, 4.5, 1], at: [0, 0, 0], side: s('sporling_stiel') },
    leg(2.5, 0, 4, [4, 4, 5], 'sporling_stiel', 1),
    leg(-2.5, 0, 4, [4, 4, 5], 'sporling_stiel', -1),
  ],
  [MobType.Steinhueter]: [
    { size: [20, 16, 12], pivot: [0, 24, 0], at: [0, 0, 0], side: s('hueter'), front: s('hueter_rune') },
    { size: [12, 6, 9], pivot: [0, 14, 0], at: [0, 0, 0], side: s('hueter') },
    { size: [8, 6, 14], pivot: [11, 32, 0], at: [0, 0, 0], side: s('hueter'), rot: () => [0, 0, -0.18] },
    { size: [8, 6, 14], pivot: [-11, 32, 0], at: [0, 0, 0], side: s('hueter'), rot: () => [0, 0, 0.18] },
    head([0, 32, -4], [0, 4, -2], [9, 8, 9], 'hueter', 'hueter_gesicht'),
    { size: [7, 20, 7], pivot: [13.5, 30, 0], at: [0, -9, 0], side: s('hueter'), rot: (p) => [0.1 + p.attack * 2 + armSway(p, 1, 0.9), 0, 0.06] },
    { size: [7, 20, 7], pivot: [-13.5, 30, 0], at: [0, -9, 0], side: s('hueter'), rot: (p) => [0.1 + p.attack * 2 + armSway(p, -1, 0.9), 0, -0.06] },
    leg(4.5, 0, 12, [7, 12, 8], 'hueter', 1),
    leg(-4.5, 0, 12, [7, 12, 8], 'hueter', -1),
  ],
  [MobType.Siedler]: [
    ...['robe_bauer', 'robe_schmied', 'robe_gelehrter', 'robe_jaeger', 'robe_fischer', 'robe_tueftler', 'robe_karten'].flatMap((robe, i): Limb[] => [
      { size: [8, 12, 5], pivot: [0, 17, 0], at: [0, 0, 0], side: s(robe), show: (p) => p.variant % 7 === i },
      { size: [9, 9, 6], pivot: [0, 7, 0], at: [0, 0, 0], side: s(robe), show: (p) => p.variant % 7 === i },
      { size: [3, 10, 4], pivot: [5.5, 22, 0], at: [0, -4, 0], side: s(robe), show: (p) => p.variant % 7 === i, rot: (p) => [0.5 + armSway(p, 1, 0.6), 0, 0] },
      { size: [3, 10, 4], pivot: [-5.5, 22, 0], at: [0, -4, 0], side: s(robe), show: (p) => p.variant % 7 === i, rot: (p) => [0.5 + armSway(p, -1, 0.6), 0, 0] },
    ]),
    head([0, 23, 0], [0, 4, 0], [8, 8, 8], 'haut', 'siedler_gesicht', { show: (p) => p.variant % 2 === 0 }),
    head([0, 23, 0], [0, 4, 0], [8, 8, 8], 'haut', 'siedler_gesicht2', { show: (p) => p.variant % 2 === 1 }),
    // Bauer: Strohhut, Fischer: Südwester, Glimmtüftler: Schutzbrille, Kartenzeichner: Barett, andere: Lederkappe
    head([0, 23, 0], [0, 7.5, 0], [14, 1, 14], 'hut_stroh', undefined, { show: (p) => p.variant % 7 === 0 }),
    head([0, 23, 0], [0, 9, 0], [8, 3, 8], 'hut_stroh', undefined, { show: (p) => p.variant % 7 === 0 }),
    head([0, 23, 0], [0, 8, 0.5], [9, 3, 9], 'hut_leder', undefined, { show: (p) => [1, 2, 3, 5].includes(p.variant % 7) }),
    head([0, 23, 0], [0, 7.2, 1.2], [11, 1, 13], 'hut_oel', undefined, { show: (p) => p.variant % 7 === 4 }),
    head([0, 23, 0], [0, 8.8, 0], [9, 2.6, 9], 'hut_oel', undefined, { show: (p) => p.variant % 7 === 4 }),
    head([0, 23, 0], [0, 6.4, -4.4], [8.6, 2.4, 1.4], 'brille', undefined, { show: (p) => p.variant % 7 === 5 }),
    head([0, 23, 0], [1, 8.4, 0.4], [10.5, 2, 10.5], 'hut_barett', undefined, { show: (p) => p.variant % 7 === 6, rot: (p) => [headRot(p)[0], headRot(p)[1], -0.12] }),
    leg(2, 0, 4, [3, 4, 4], 'stiefel', 1),
    leg(-2, 0, 4, [3, 4, 4], 'stiefel', -1),
  ],
  [MobType.Kahn]: [
    // Der Boden liegt über der Wasserlinie, sonst stünde Wasser im Kahn
    { size: [16, 4, 24], pivot: [0, 2, 0], at: [0, 0, 0], side: s('kahn_aussen'), top: s('kahn_innen') },
    { size: [2, 7, 24], pivot: [9, 4.5, 0], at: [0, 0, 0], side: s('kahn_aussen') },
    { size: [2, 7, 24], pivot: [-9, 4.5, 0], at: [0, 0, 0], side: s('kahn_aussen') },
    { size: [16, 7, 2], pivot: [0, 4.5, 13], at: [0, 0, 0], side: s('kahn_aussen') },
    // Spitz zulaufender Bug mit aufragendem Steven
    { size: [12, 7, 2], pivot: [0, 5, -13], at: [0, 0, 0], side: s('kahn_aussen') },
    { size: [7, 7, 2], pivot: [0, 5.6, -15], at: [0, 0, 0], side: s('kahn_aussen') },
    { size: [2, 10, 2], pivot: [0, 7, -16.6], at: [0, 0, 0], side: s('kahn_innen') },
    // Bänke
    { size: [16, 1.2, 4], pivot: [0, 5, 3], at: [0, 0, 0], side: s('kahn_innen') },
    { size: [16, 1.2, 4], pivot: [0, 5, 10.5], at: [0, 0, 0], side: s('kahn_innen') },
    ...oar(1),
    ...oar(-1),
  ],
  [MobType.Lore]: [
    // Kupferbeschlagener Trog auf vier Rädern, innen dunkel
    { size: [12, 1.5, 14], pivot: [0, 3.6, 0], at: [0, 0, 0], side: s('lore_blech'), top: s('lore_innen') },
    { size: [1.6, 7.5, 15], pivot: [6.4, 7.6, 0], at: [0, 0, 0], side: s('lore_blech'), rot: () => [0, 0, -0.1] },
    { size: [1.6, 7.5, 15], pivot: [-6.4, 7.6, 0], at: [0, 0, 0], side: s('lore_blech'), rot: () => [0, 0, 0.1] },
    { size: [12, 7.5, 1.6], pivot: [0, 7.6, 6.8], at: [0, 0, 0], side: s('lore_blech') },
    { size: [12, 7.5, 1.6], pivot: [0, 7.6, -6.8], at: [0, 0, 0], side: s('lore_blech') },
    { size: [15.6, 1.4, 1.8], pivot: [0, 10.6, 7.1], at: [0, 0, 0], side: s('lore_rand') },
    { size: [15.6, 1.4, 1.8], pivot: [0, 10.6, -7.1], at: [0, 0, 0], side: s('lore_rand') },
    { size: [1.8, 1.4, 13], pivot: [7, 10.6, 0], at: [0, 0, 0], side: s('lore_rand') },
    { size: [1.8, 1.4, 13], pivot: [-7, 10.6, 0], at: [0, 0, 0], side: s('lore_rand') },
    ...[[4.2, 4.4], [4.2, -4.4], [-4.2, 4.4], [-4.2, -4.4]].map(([x, z]): Limb => ({ size: [1.4, 3.6, 3.6], pivot: [x, 1.8, z], at: [0, 0, 0], side: s('lore_rad'), rot: (p) => [-p.walk, 0, 0] })),
  ],
  [MobType.Grottling]: [
    { size: [4, 3, 8], pivot: [0, 2, 0], at: [0, 0, 0.6], side: s('grottling') },
    { size: [5, 3.2, 4], pivot: [0, 2.2, -3.4], at: [0, 0, -2], side: s('grottling'), front: s('grottling_kopf'), rot: (p) => [0, Math.sin(p.time * 3) * 0.12, 0] },
    // Federkiemen fächeln
    ...[1, -1].flatMap((k): Limb[] => [
      { size: [3.4, 3, 0.8], pivot: [2.4 * k, 3, -3.6], at: [1.4 * k, 0.6, 0], side: s('grottling_kieme'), rot: (p) => [0, k * (0.5 + Math.sin(p.time * 4) * 0.2), k * 0.4] },
      { size: [1, 2, 1], pivot: [2 * k, 1.2, 2.6], at: [0.6 * k, -0.6, 0], side: s('grottling'), rot: (p) => [Math.sin(p.walk + k) * 0.6, 0, k * 0.5] },
    ]),
    { size: [1.4, 2.6, 6], pivot: [0, 2, 4.4], at: [0, 0, 2.6], side: s('grottling'), rot: (p) => [0, Math.sin(p.time * 7) * 0.5 * (0.4 + p.swing), 0] },
  ],
  [MobType.Kristallkrabbe]: [
    { size: [14, 6, 11], pivot: [0, 6, 0], at: [0, 0, 0], side: s('krabbe'), front: s('krabbe_gesicht') },
    { size: [10, 2, 8], pivot: [0, 9.6, 0.6], at: [0, 0, 0], side: s('krabbe') },
    ...[0, 1, 2].flatMap((c): Limb[] => [
      { size: [2.6, 6.5, 2.6], pivot: [-1, 10, 1], at: [0, 3, 0], side: s(`krabbe_kristall${c}`), rot: () => [0.15, 0.4, 0.12], show: (p) => p.variant % 3 === c },
      { size: [2, 4.6, 2], pivot: [3, 10, 2], at: [0, 2, 0], side: s(`krabbe_kristall${c}`), rot: () => [0.3, 0, -0.4], show: (p) => p.variant % 3 === c },
      { size: [1.8, 3.8, 1.8], pivot: [-4, 10, -1], at: [0, 1.6, 0], side: s(`krabbe_kristall${c}`), rot: () => [-0.2, 0, 0.5], show: (p) => p.variant % 3 === c },
    ]),
    ...[1, -1].flatMap((k): Limb[] => [
      { size: [3.4, 3, 6], pivot: [8 * k, 6, -4], at: [0, 0, -3.4], side: s('krabbe_schere'), rot: (p) => [-0.2 - p.attack * 0.6, k * -0.35 + Math.sin(p.time * 1.6 + k) * 0.08, 0] },
      { size: [2.2, 1.2, 4], pivot: [8 * k, 8.2, -5], at: [0, 0, -3.6], side: s('krabbe_schere'), rot: (p) => [0.15 + Math.abs(Math.sin(p.time * 2.2 + k)) * 0.25, k * -0.35, 0] },
      ...[-3, 0.4, 3.8].map((z, i): Limb => ({ size: [6, 1.6, 1.6], pivot: [6.6 * k, 5, z], at: [2.8 * k, 0, 0], side: s('krabbe_schere'), rot: (p) => [0, Math.sin(p.walk * 1.4 + i * 2 + (k > 0 ? 0 : Math.PI)) * 0.35 * p.swing, k * -0.75] })),
    ]),
  ],
  [MobType.Lauscher]: [
    // Gebeugter Rumpf, Kopf mit riesigen Ohren, lange Arme
    { size: [9, 11, 7], pivot: [0, 14, 1], at: [0, 4, 0], side: s('lauscher'), rot: () => [-0.28, 0, 0] },
    { size: [7, 5, 6], pivot: [0, 12, 1], at: [0, 0, 0], side: s('lauscher') },
    head([0, 23, -2], [0, 2.5, -1.5], [7, 6, 7], 'lauscher', 'lauscher_gesicht'),
    ...[1, -1].flatMap((k): Limb[] => [
      head([0, 23, -2], [6.2 * k, 7, -0.5], [6, 9, 1.2], 'lauscher_ohr', undefined, { rot: (p) => [headRot(p)[0], headRot(p)[1] + k * (0.25 - p.attack * 0.35), k * (-0.28 + Math.sin(p.time * 2.4 + k) * 0.06 + p.attack * 0.2)] }),
      { size: [3, 13, 3], pivot: [5.8 * k, 20, -1], at: [0, -6, 0], side: s('lauscher'), rot: (p) => [0.35 + p.attack * 1.1 + armSway(p, k, 0.8), 0, k * 0.08] },
      { size: [3.6, 3, 4], pivot: [5.8 * k, 20, -1], at: [0, -13, -0.6], side: s('lauscher_pfote'), rot: (p) => [0.35 + p.attack * 1.1 + armSway(p, k, 0.8), 0, k * 0.08] },
    ]),
    leg(2.6, 1, 11, [3.4, 11, 4], 'lauscher', 1),
    leg(-2.6, 1, 11, [3.4, 11, 4], 'lauscher', -1),
  ],
  [MobType.Silberling]: [
    { size: [3, 4.6, 7], pivot: [0, 2.8, 0], at: [0, 0, 0.6], side: s('silberling'), rot: (p) => [p.headPitch, 0, 0] },
    { size: [2.6, 4, 4], pivot: [0, 2.8, 0], at: [0, 0, -4.6], side: s('silberling_kopf'), front: s('silberling'), rot: (p) => [p.headPitch, 0, 0] },
    { size: [0.8, 4, 3.6], pivot: [0, 2.8, 0], at: [0, 0.2, 5.6], side: s('silberling_flosse'), rot: (p) => [p.headPitch, Math.sin(p.time * 11) * 0.35, 0] },
    { size: [0.8, 1.8, 3], pivot: [0, 2.8, 0], at: [0, 3, 0.6], side: s('silberling_flosse'), rot: (p) => [p.headPitch, 0, 0] },
    { size: [3, 0.6, 1.8], pivot: [1.4, 2, -1], at: [1.2, 0, 0], side: s('silberling_flosse'), rot: (p) => [0, 0, -0.5 + Math.sin(p.time * 9) * 0.3] },
    { size: [3, 0.6, 1.8], pivot: [-1.4, 2, -1], at: [-1.2, 0, 0], side: s('silberling_flosse'), rot: (p) => [0, 0, 0.5 - Math.sin(p.time * 9) * 0.3] },
  ],
  [MobType.Glimmqualle]: [
    { size: [10, 5, 10], pivot: [0, 9, 0], at: [0, 0, 0], side: s('qualle'), grow: (p) => Math.sin(p.time * 3.2) * 1.3 },
    { size: [6.5, 2.4, 6.5], pivot: [0, 12.4, 0], at: [0, 0, 0], side: s('qualle'), grow: (p) => Math.sin(p.time * 3.2) },
    { size: [11, 1.4, 11], pivot: [0, 6.4, 0], at: [0, 0, 0], side: s('qualle_rand'), grow: (p) => Math.sin(p.time * 3.2 - 0.5) * 1.8 },
    { size: [4, 4, 4], pivot: [0, 5.6, 0], at: [0, 0, 0], side: s('qualle_kern') },
    ...([[3.6, 3.6], [-3.6, 3.6], [3.6, -3.6], [-3.6, -3.6], [0, 4.4], [0, -4.4], [4.4, 0], [-4.4, 0]] as const).map(
      ([x, z], i): Limb => ({
        size: [1, i < 4 ? 8 : 5.5, 1],
        pivot: [x, 6, z],
        at: [0, i < 4 ? -4 : -2.75, 0],
        side: s('qualle_arm'),
        rot: (p) => [Math.sin(p.time * 2.4 + i) * 0.22 - z * 0.03, 0, Math.cos(p.time * 2.1 + i * 1.3) * 0.22 + x * 0.03],
      }),
    ),
  ],
};

/** Fuchs: im Sitzen sinkt das Hinterteil ab, die Vorderbeine bleiben gestreckt. */
const rest = (p: Pose): number => p.resting ?? 0;
const FOX_NECK: V3 = [0, 9.5, -5];
const foxHead = (at: V3, size: V3, side: string, front?: string, extra: Partial<Limb> = {}): Limb => head(FOX_NECK, at, size, side, front, { shift: (p) => [0, rest(p) * 2.2, rest(p) * 1.4], ...extra });
const foxTail = (p: Pose): V3 => [-0.35 - rest(p) * 0.35 + p.swing * 0.35, Math.sin(p.time * (rest(p) > 0.5 ? 1.6 : 4)) * 0.3, 0];
MODELS[MobType.Moosfuchs] = [
  { size: [5.5, 5.5, 11], pivot: [0, 7.5, 0.5], at: [0, 0, 0], side: s('fuchs'), rot: (p) => [rest(p) * 0.62, 0, 0], shift: (p) => [0, rest(p) * -0.8, 0] },
  // Moos auf dem Rücken
  { size: [3.6, 1.6, 8], pivot: [0, 7.5, 0.5], at: [0, 3.4, 0.4], side: s('moos'), rot: (p) => [rest(p) * 0.62, 0, 0], shift: (p) => [0, rest(p) * -0.8, 0] },
  { size: [6, 1.4, 1.6], pivot: [0, 8.6, -4.6], at: [0, 0, 0], side: s('halsband'), show: (p) => p.variant > 0, rot: (p) => [rest(p) * 0.4, 0, 0], shift: (p) => [0, rest(p) * 1.4, rest(p) * 0.8] },
  foxHead([0, 1.5, -2.5], [6, 5, 5], 'fuchs', 'fuchs_gesicht'),
  foxHead([0, 0.2, -6], [2.4, 2, 2.6], 'fuchs_bauch', 'fuchs_nase'),
  // Ohren wie eingerollte Farnblätter
  foxHead([2.2, 5.4, -1.6], [1.8, 4, 1], 'fuchs_ohr', undefined, {}),
  foxHead([-2.2, 5.4, -1.6], [1.8, 4, 1], 'fuchs_ohr', undefined, {}),
  foxHead([3.4, 6.6, -1.6], [1.4, 1.4, 1], 'moos', undefined, {}),
  foxHead([-3.4, 6.6, -1.6], [1.4, 1.4, 1], 'moos', undefined, {}),
  { size: [3.4, 3.4, 8], pivot: [0, 8.5, 6], at: [0, 0, 4], side: s('fuchs_schwanz'), rot: foxTail, shift: (p) => [0, rest(p) * -4.6, rest(p) * -1.2] },
  { size: [2.4, 2.4, 2.4], pivot: [0, 8.5, 6], at: [0, 0, 8.6], side: s('moos'), rot: foxTail, shift: (p) => [0, rest(p) * -4.6, rest(p) * -1.2] },
  leg(1.7, -3.4, 5, [1.8, 5, 1.8], 'fuchs_bein', 1),
  leg(-1.7, -3.4, 5, [1.8, 5, 1.8], 'fuchs_bein', -1),
  { ...leg(1.7, 4.4, 5, [1.8, 5, 1.8], 'fuchs_bein', -1), rot: (p) => [rest(p) > 0.05 ? rest(p) * 1.35 : -Math.cos(p.stride) * 1.4 * p.gait, 0, 0], shift: (p) => [0, rest(p) * -3.6, 0] },
  { ...leg(-1.7, 4.4, 5, [1.8, 5, 1.8], 'fuchs_bein', 1), rot: (p) => [rest(p) > 0.05 ? rest(p) * 1.35 : Math.cos(p.stride) * 1.4 * p.gait, 0, 0], shift: (p) => [0, rest(p) * -3.6, 0] },
];

/** Steppenhüpfer: Hinterbeine aus drei Gliedern, die sich beim Absprung strecken und vor der Landung nach vorn greifen. */
const FUR = [0xe2b26c, 0xb4a08c, 0xf4dcb0, 0xd08a58];
const furTint = (p: Pose): number => FUR[p.variant & 3];
const hopLeg = (p: Pose): { thigh: number; shank: number; foot: number; hip: V3 } => {
  const air = p.air ?? 0;
  const rise = p.rise ?? 0;
  const duck = p.crouch ?? 0;
  // Stand, gestreckt (steigt), Griff nach vorn (fällt)
  const mix = (stand: number, up: number, down: number): number => stand + air * ((rise > 0 ? up : down) - stand) * Math.min(1, 0.35 + Math.abs(rise));
  const step = Math.cos(p.stride) * p.gait * 0.25 * (1 - air);
  return { thigh: mix(0.95, -0.75, 1.15) + duck * 0.35 + step, shank: mix(-0.8, -1.25, 0.15) - duck * 0.4, foot: mix(0, -1.35, 0.35), hip: [5.2, 13.4 - duck * 3, 4] };
};
/** Punkt am Ende eines Glieds der Länge `len` mit Winkel `a` (0 = nach unten, positiv = nach vorn). */
const joint = (from: V3, len: number, a: number): V3 => [from[0], from[1] - Math.cos(a) * len, from[2] - Math.sin(a) * len];
const hindLeg = (side: 1 | -1): Limb[] => {
  const at = (p: Pose, part: 0 | 1 | 2): V3 => {
    const l = hopLeg(p);
    const knee = joint(l.hip, 7.5, l.thigh);
    const v = part === 0 ? l.hip : part === 1 ? knee : joint(knee, 9, l.shank);
    return [v[0] * side, v[1], v[2]];
  };
  return [
    { size: [3.6, 9.5, 6], pivot: [0, 0, 0], at: [0, -3.6, 0], side: s('huepfer'), tint: furTint, rot: (p) => [hopLeg(p).thigh, 0, 0], shift: (p) => at(p, 0) },
    { size: [2.2, 9.6, 2.4], pivot: [0, 0, 0], at: [0, -4.4, 0], side: s('huepfer'), tint: furTint, rot: (p) => [hopLeg(p).shank, 0, 0], shift: (p) => at(p, 1) },
    { size: [2.8, 1.8, 9.5], pivot: [0, 0, 0], at: [0, -0.4, -3], side: s('huepfer_pfote'), rot: (p) => [hopLeg(p).foot, 0, 0], shift: (p) => at(p, 2) },
  ];
};
/** Der Rumpf sinkt beim Ducken; der Kopf schaut mit. */
const low = (p: Pose): V3 => [0, -(p.crouch ?? 0) * 3, 0];
const HUEPF_NECK: V3 = [0, 18, -7.5];
const hopHead = (at: V3, size: V3, side: string, front?: string, extra: Partial<Limb> = {}): Limb => head(HUEPF_NECK, at, size, side, front, { shift: low, ...extra });
const hopTail = (p: Pose): V3 => [0.5 - (p.air ?? 0) * (0.35 + (p.rise ?? 0) * 0.5), Math.sin(p.time * 1.7) * 0.16, 0];
const hopEar = (d: 1 | -1) => (p: Pose): V3 => {
  const h = headRot(p);
  return [h[0] - (p.air ?? 0) * 0.35, h[1], d * (-0.24 + Math.sin(p.time * 1.3 + d) * 0.05)];
};
const saddled = (p: Pose): boolean => (p.variant & 16) !== 0;
MODELS[MobType.Huepfer] = [
  { size: [11, 11, 13], pivot: [0, 15, 2.6], at: [0, 0, 0], side: s('huepfer'), tint: furTint, shift: low },
  { size: [9.4, 3, 12], pivot: [0, 9.8, 2.2], at: [0, 0, 0], side: s('huepfer_bauch'), shift: low },
  { size: [8.6, 9, 7.4], pivot: [0, 15.6, -5.4], at: [0, 0, 0], side: s('huepfer'), tint: furTint, shift: low },
  { size: [7, 6, 1.6], pivot: [0, 14.4, -8.8], at: [0, 0, 0], side: s('huepfer_bauch'), shift: low },
  hopHead([0, 2.6, -4.4], [8, 8, 8.6], 'huepfer', 'huepfer_gesicht', { tint: furTint }),
  hopHead([0, 0.8, -9.4], [4, 4, 3], 'huepfer_bauch', 'huepfer_nase'),
  ...([1, -1] as const).flatMap((d): Limb[] => [
    hopHead([4.4 * d, 11, -1.6], [5.4, 9.6, 1.2], 'huepfer', 'huepfer_ohr', { rot: hopEar(d), tint: undefined }),
    // Winzige Vorderpfoten
    { size: [1.8, 6, 2], pivot: [2.6 * d, 12.6, -7.4], at: [0, -2.6, 0], side: s('huepfer_pfote'), shift: low, rot: (p) => [0.55 + (p.air ?? 0) * 0.5 + Math.sin(p.stride + d) * 0.3 * p.gait, 0, 0] },
    ...hindLeg(d),
  ]),
  { size: [1.7, 1.7, 17], pivot: [0, 14.6, 8.6], at: [0, 0, 8.2], side: s('huepfer'), tint: furTint, rot: hopTail, shift: low },
  { size: [4, 4, 6.4], pivot: [0, 14.6, 8.6], at: [0, 0, 18.4], side: s('huepfer_quaste'), rot: hopTail, shift: low },
  // Decke und Sattel mit Steigbügeln
  { size: [11.8, 5, 8.4], pivot: [0, 18.8, 1.6], at: [0, 0, 0], side: s('sattel_decke'), show: saddled, shift: low },
  { size: [7.4, 2, 7], pivot: [0, 22, 1.6], at: [0, 0, 0], side: s('sattel_leder'), show: saddled, shift: low },
  { size: [5, 2.6, 1.6], pivot: [0, 23.4, -2], at: [0, 0, 0], side: s('sattel_leder'), show: saddled, shift: low },
  { size: [7, 2.4, 1.6], pivot: [0, 23.4, 5.4], at: [0, 0, 0], side: s('sattel_leder'), show: saddled, shift: low },
  ...([1, -1] as const).map((d): Limb => ({ size: [0.8, 7, 1.6], pivot: [6.4 * d, 17, 0.6], at: [0, -3, 0], side: s('sattel_leder'), show: saddled, shift: low })),
];

const LAUF_NECK: V3 = [0, 17, -6.5];
MODELS[MobType.Sandlaeufer] = [
  // Flacher Rumpf unter drei überlappenden Sandsteinplatten
  { size: [8, 4, 13], pivot: [0, 14.5, 0], at: [0, 0, 0], side: s('laeufer_leib') },
  { size: [11, 1.6, 6], pivot: [0, 17.2, -4], at: [0, 0, 0], side: s('laeufer_platte'), rot: () => [0.16, 0, 0] },
  { size: [12.5, 1.6, 6], pivot: [0, 17.8, 1], at: [0, 0, 0], side: s('laeufer_platte'), rot: () => [0.1, 0, 0] },
  { size: [9.5, 1.6, 6], pivot: [0, 17, 5.6], at: [0, 0, 0], side: s('laeufer_platte'), rot: () => [-0.12, 0, 0] },
  head(LAUF_NECK, [0, 0.5, -3.5], [6, 4, 7], 'laeufer_leib', 'laeufer_gesicht'),
  head(LAUF_NECK, [0, 3, -2.6], [7, 1.4, 6], 'laeufer_platte'),
  // Zwei Greifhaken, die beim Angriff vorschnellen
  { size: [1.4, 1.4, 6], pivot: [3.4, 13.4, -6], at: [0, 0, -3], side: s('laeufer_kralle'), rot: (p) => [-0.5 + p.attack * 0.9, 0.35 - p.attack * 0.5, 0] },
  { size: [1.4, 1.4, 6], pivot: [-3.4, 13.4, -6], at: [0, 0, -3], side: s('laeufer_kralle'), rot: (p) => [-0.5 + p.attack * 0.9, -0.35 + p.attack * 0.5, 0] },
  { size: [2, 2, 8], pivot: [0, 15, 6.5], at: [0, 0, 4], side: s('laeufer_leib'), rot: (p) => [0.45, Math.sin(p.time * 2.6) * 0.25, 0] },
  ...([[4.4, -4.6, 1], [-4.4, -4.6, -1], [4.4, 4.6, -1], [-4.4, 4.6, 1]] as const).flatMap(([x, z, ph]): Limb[] => [
    // Schenkel nach aussen, Schienbein senkrecht: hoch gestellte, sehnige Beine
    { size: [2, 13.5, 2], pivot: [x, 13.6, z], at: [0, -6.8, 0], side: s('laeufer_bein'), rot: (p) => [Math.cos(p.stride) * 1.1 * p.gait * ph, 0, x > 0 ? 0.13 : -0.13] },
  ]),
];

const BLOB = (p: Pose): number => Math.sin(p.time * 2.3) * 0.5;
MODELS[MobType.Schlickling] = [
  { size: [14, 6, 14], pivot: [0, 3, 0], at: [0, 0, 0], side: s('schlick'), grow: BLOB },
  { size: [11.5, 5, 11.5], pivot: [0, 8, 0], at: [0, 0, 0], side: s('schlick'), front: s('schlick_gesicht'), grow: (p) => -BLOB(p) * 0.8 },
  { size: [7.5, 3, 7.5], pivot: [0, 11.8, 0.5], at: [0, 0, 0], side: s('moos'), grow: (p) => -BLOB(p) * 0.5 },
  // Halme und ein Pilz, die im Schlamm mitgewachsen sind
  { size: [0.9, 7, 0.9], pivot: [2.4, 13, 2], at: [0, 3, 0], side: s('schilfhalm'), rot: (p) => [0.1, 0, -0.16 + Math.sin(p.time * 1.9) * 0.08] },
  { size: [0.9, 5, 0.9], pivot: [0.8, 13, 2.8], at: [0, 2.4, 0], side: s('schilfhalm'), rot: (p) => [0.2, 0, 0.12 + Math.sin(p.time * 1.7 + 1) * 0.08] },
  { size: [3, 1.4, 3], pivot: [-2.4, 15, 0.6], at: [0, 0, 0], side: s('sporling_hut') },
  { size: [1.1, 2.4, 1.1], pivot: [-2.4, 13.4, 0.6], at: [0, 0, 0], side: s('sporling_stiel') },
  { size: [3.4, 3.4, 9], pivot: [6.4, 6.4, -2], at: [0, 0, -4], side: s('schlick'), rot: (p) => [-0.55 + p.attack * 1.2 + Math.sin(p.walk) * 0.2 * p.swing, -0.12, 0] },
  { size: [3.4, 3.4, 9], pivot: [-6.4, 6.4, -2], at: [0, 0, -4], side: s('schlick'), rot: (p) => [-0.55 + p.attack * 1.2 - Math.sin(p.walk) * 0.2 * p.swing, 0.12, 0] },
];

const flap = (side: 1 | -1, lag: number) => (p: Pose): V3 => [0, side * -0.15, side * (0.25 + Math.sin(p.time * 17 - lag) * 0.85)];
MODELS[MobType.Glutfalter] = [
  { size: [1.2, 1.2, 3.2], pivot: [0, 3, 0], at: [0, 0, -0.4], side: s('falter_leib') },
  { size: [1.8, 1.8, 2], pivot: [0, 3, 0], at: [0, 0, 1.9], side: s('falter_glut'), grow: (p) => 0.2 + Math.sin(p.time * 5) * 0.3 },
  ...([1, -1] as const).flatMap((d): Limb[] => [
    { size: [4.6, 0.4, 3.6], pivot: [0.6 * d, 3.2, -0.8], at: [2.4 * d, 0, 0], side: s('falter_fluegel'), rot: flap(d, 0) },
    { size: [3.2, 0.4, 2.8], pivot: [0.6 * d, 3, 1], at: [1.7 * d, 0, 0.4], side: s('falter_fluegel'), rot: flap(d, 0.5) },
    { size: [0.3, 0.3, 1.8], pivot: [0.4 * d, 3.6, -1.8], at: [0, 0, -0.8], side: s('falter_leib'), rot: () => [0.5, -0.4 * d, 0] },
  ]),
];

/** Wanderkrämer: Flickenmantel, breiter Hut mit Feder, hoher Rucksack mit Schlafrolle. */
MODELS[MobType.Kraemer] = [
  { size: [8, 12, 5.4], pivot: [0, 17, 0], at: [0, 0, 0], side: s('kraemer_mantel') },
  { size: [9.6, 8, 7], pivot: [0, 8, 0], at: [0, 0, 0], side: s('kraemer_mantel'), rot: (p) => [Math.sin(p.stride) * 0.04 * p.gait, 0, 0] },
  { size: [3, 10, 4], pivot: [5.6, 22, 0], at: [0, -4, 0], side: s('kraemer_mantel'), rot: (p) => [0.35 + armSway(p, 1, 0.6), 0, 0] },
  { size: [3, 10, 4], pivot: [-5.6, 22, 0], at: [0, -4, 0], side: s('kraemer_mantel'), rot: (p) => [0.35 + armSway(p, -1, 0.6), 0, 0] },
  head([0, 23, 0], [0, 4, 0], [8, 8, 8], 'haut', 'kraemer_gesicht'),
  head([0, 23, 0], [0, 7.4, 0], [15, 1.2, 15], 'kraemer_hut'),
  head([0, 23, 0], [0, 9.6, 0.6], [8.4, 4, 8.4], 'kraemer_hut'),
  head([0, 23, 0], [4.8, 12, 1], [0.8, 7, 2], 'markise', undefined, { rot: (p) => [headRot(p)[0] - 0.4, headRot(p)[1], -0.3 + Math.sin(p.time * 2) * 0.05] }),
  { size: [9, 13, 6], pivot: [0, 17, 5.6], at: [0, 0, 0], side: s('ladenkiste') },
  { size: [12, 4, 4], pivot: [0, 25.6, 5.6], at: [0, 0, 0], side: s('kraemer_mantel') },
  { size: [2.6, 3.4, 2.6], pivot: [6.4, 13, 6], at: [0, -2, 0], side: s('ladenlicht'), rot: (p) => [Math.sin(p.time * 2.3) * 0.1, 0, Math.cos(p.stride) * 0.15 * p.gait] },
  leg(2, 0, 4, [3, 4, 4], 'stiefel', 1),
  leg(-2, 0, 4, [3, 4, 4], 'stiefel', -1),
];

/** Marktkröte: breiter, warziger Leib; auf dem Rücken Regale unter einer gestreiften Markise mit Laterne und Glöckchen. */
const breathe = (p: Pose): number => Math.sin(p.time * 1.6) * 0.35;
const load = (p: Pose): V3 => [Math.sin(p.stride) * 0.025 * p.gait, 0, Math.cos(p.stride) * 0.03 * p.gait];
MODELS[MobType.Marktkroete] = [
  { size: [20, 9, 22], pivot: [0, 8, 1], at: [0, 0, 0], side: s('kroete'), grow: breathe },
  { size: [17, 3, 19], pivot: [0, 3.4, 1], at: [0, 0, 0], side: s('kroete_bauch'), grow: breathe },
  head([0, 9, -9], [0, 0, -4], [18, 8, 9], 'kroete', 'kroete_maul', { rot: (p) => [headRot(p)[0] * 0.3, headRot(p)[1] * 0.4, 0] }),
  ...([1, -1] as const).flatMap((d): Limb[] => [
    head([0, 9, -9], [5.6 * d, 5.4, -3.4], [5, 4.4, 5], 'kroete', 'kroete_auge', { rot: (p) => [headRot(p)[0] * 0.3, headRot(p)[1] * 0.4, 0] }),
    // Vorn kurze Beine mit breiten Füssen, hinten gewinkelte Sprungbeine
    { size: [5, 8, 5], pivot: [9.4 * d, 7, -6], at: [0, -3.4, 0], side: s('kroete'), rot: (p) => [Math.cos(p.stride) * 0.6 * p.gait * d, 0, 0.12 * d] },
    { size: [7, 1.6, 6.4], pivot: [9.4 * d, 7, -6], at: [0.6 * d, -6.4, -1], side: s('kroete_bauch'), rot: (p) => [Math.cos(p.stride) * 0.6 * p.gait * d, 0, 0] },
    { size: [6, 7, 12], pivot: [10.4 * d, 6.4, 7], at: [0, 0, 0], side: s('kroete'), rot: (p) => [-Math.cos(p.stride) * 0.35 * p.gait * d, 0.15 * d, 0] },
    { size: [7, 1.8, 11], pivot: [11 * d, 1, 5], at: [0, 0, 0], side: s('kroete_bauch'), rot: (p) => [-Math.cos(p.stride) * 0.25 * p.gait * d, 0.25 * d, 0] },
  ]),
  // Laden
  { size: [16, 2, 17], pivot: [0, 13.4, 2], at: [0, 0, 0], side: s('ladenkiste'), rot: load },
  { size: [6, 6, 7], pivot: [0, 13.4, 2], at: [-4.6, 4, -4], side: s('ladenkiste'), rot: load },
  { size: [7, 5, 6], pivot: [0, 13.4, 2], at: [4, 3.4, -4.4], side: s('kraemer_mantel'), rot: load },
  { size: [14, 9, 6], pivot: [0, 13.4, 2], at: [0, 5.4, 5], side: s('ladenkiste'), rot: load },
  { size: [4, 4, 4], pivot: [0, 13.4, 2], at: [-4, 12, 5], side: s('kraemer_hut'), rot: load },
  ...([1, -1] as const).flatMap((d): Limb[] => [
    { size: [1.2, 17, 1.2], pivot: [0, 13.4, 2], at: [7.4 * d, 9, -7.6], side: s('ladenkiste'), rot: load },
    { size: [1.2, 19, 1.2], pivot: [0, 13.4, 2], at: [7.4 * d, 10, 7.6], side: s('ladenkiste'), rot: load },
  ]),
  { size: [20, 1.4, 21], pivot: [0, 13.4, 2], at: [0, 18.4, -0.6], side: s('markise'), rot: (p) => [load(p)[0] + 0.1, 0, load(p)[2]] },
  { size: [20, 3, 0.8], pivot: [0, 13.4, 2], at: [0, 15.8, -11.2], side: s('markise'), rot: (p) => [load(p)[0] + 0.1 + Math.sin(p.time * 2.1) * 0.03, 0, load(p)[2]] },
  { size: [3, 4, 3], pivot: [7.4, 29.4, -8.4], at: [0, -3.4, 0], side: s('ladenlicht'), rot: (p) => [Math.sin(p.time * 2) * 0.12, 0, Math.cos(p.stride) * 0.2 * p.gait] },
  { size: [2.2, 2.4, 2.2], pivot: [-7.4, 29.4, -8.4], at: [0, -2.4, 0], side: s('brille'), rot: (p) => [0, 0, Math.sin(p.time * 3.2) * 0.2 + Math.cos(p.stride) * 0.35 * p.gait] },
];

/** Schattling: Kapuze mit zwei blassen Augen, lange dünne Arme, unten nur wehender Saum. */
const drift = (p: Pose): number => Math.sin(p.time * 4.2) * 0.07;
MODELS[MobType.Schattling] = [
  { size: [7, 7, 5.5], pivot: [0, 6, 0], at: [0, 2.5, 0], side: s('schattling'), rot: (p) => [-0.18 - p.gait * 0.25, 0, drift(p)] },
  { size: [8.5, 5, 7], pivot: [0, 5, 0], at: [0, -1.5, 0.4], side: s('schattling_saum'), rot: (p) => [0.12 + p.gait * 0.35, 0, -drift(p) * 1.6] },
  { size: [6, 3, 5], pivot: [0, 2, 0], at: [0, -0.4, 1.2], side: s('schattling_saum'), rot: (p) => [0.25 + p.gait * 0.6, 0, drift(p) * 2.4] },
  head([0, 11.5, -0.5], [0, 2.4, -0.6], [7, 6.4, 7], 'schattling', 'schattling_gesicht'),
  head([0, 11.5, -0.5], [0, 5.8, 1.2], [4.4, 2.2, 5], 'schattling', undefined, { rot: (p) => [headRot(p)[0] - 0.35, headRot(p)[1], drift(p) * 2] }),
  head([0, 11.5, -0.5], [0, 6.2, 4.6], [2, 1.8, 3.4], 'schattling', undefined, { rot: (p) => [headRot(p)[0] - 0.6, headRot(p)[1], drift(p) * 3] }),
  ...([1, -1] as const).flatMap((d): Limb[] => [
    { size: [1.5, 8.5, 1.5], pivot: [4 * d, 10.6, -0.4], at: [0, -4, 0], side: s('schattling'), rot: (p) => [0.5 + p.attack * 1.2 + armSway(p, d, 1.1), 0, d * -0.16] },
    { size: [2, 2.2, 2.2], pivot: [4 * d, 10.6, -0.4], at: [0, -8.6, 0], side: s('schattling_hand'), rot: (p) => [0.5 + p.attack * 1.2 + armSway(p, d, 1.1), 0, d * -0.16] },
  ]),
];

/** Nachtvogt: Plattenrüstung, Geweihhelm, zerschlissener Umhang, Streitkolben rechts und das Horn links. */
const blowing = (p: Pose): V3 => (p.grazing ? [2.15, 0.5, 0.25] : [0.15 + armSway(p, -1, 0.7), 0, 0.12]);
const clubArm = (p: Pose): V3 => [0.2 + p.attack * 1.7 + armSway(p, 1, 0.7), 0, -0.12];
const HELM: V3 = [0, 33, -1];
MODELS[MobType.Nachtvogt] = [
  { size: [14, 12, 8], pivot: [0, 26, 0], at: [0, 0, 0], side: s('vogt') },
  { size: [11, 5, 7], pivot: [0, 18, 0], at: [0, 0, 0], side: s('vogt') },
  { size: [13, 21, 1.4], pivot: [0, 32, 4.6], at: [0, -10, 0], side: s('vogt_umhang'), rot: (p) => [-0.1 - p.gait * 0.4 + Math.sin(p.time * 1.9) * 0.05, 0, 0] },
  { size: [6, 5, 10], pivot: [8.6, 31, 0], at: [0, 0, 0], side: s('vogt'), rot: () => [0, 0, -0.22] },
  { size: [6, 5, 10], pivot: [-8.6, 31, 0], at: [0, 0, 0], side: s('vogt'), rot: () => [0, 0, 0.22] },
  head(HELM, [0, 3.6, -0.5], [9, 8.5, 9], 'vogt', 'vogt_gesicht'),
  // Geweih: je Seite ein Stamm mit drei Enden
  ...([1, -1] as const).flatMap((d): Limb[] => [
    head(HELM, [6.4 * d, 8.4, 0], [5, 1.5, 1.5], 'geweih'),
    head(HELM, [8.6 * d, 11.6, 0], [1.5, 6.5, 1.5], 'geweih'),
    head(HELM, [6.4 * d, 11, 0], [1.2, 4, 1.2], 'geweih'),
    head(HELM, [10.4 * d, 13.4, 0], [2.4, 1.2, 1.2], 'geweih'),
    head(HELM, [8.6 * d, 13.6, -1.8], [1.2, 1.2, 2.6], 'geweih'),
  ]),
  { size: [4.6, 14, 4.6], pivot: [9.6, 30, 0], at: [0, -6, 0], side: s('vogt'), rot: clubArm },
  { size: [1.8, 1.8, 15], pivot: [9.6, 30, 0], at: [0, -13, -5.5], side: s('geweih'), rot: clubArm },
  { size: [5.4, 5.4, 5.4], pivot: [9.6, 30, 0], at: [0, -13, -14], side: s('vogt'), rot: clubArm },
  { size: [7.4, 1.6, 1.6], pivot: [9.6, 30, 0], at: [0, -13, -14], side: s('geweih'), rot: clubArm },
  { size: [1.6, 7.4, 1.6], pivot: [9.6, 30, 0], at: [0, -13, -14], side: s('geweih'), rot: clubArm },
  { size: [4.6, 14, 4.6], pivot: [-9.6, 30, 0], at: [0, -6, 0], side: s('vogt'), rot: blowing },
  { size: [2.4, 2.4, 6], pivot: [-9.6, 30, 0], at: [0, -13, -3], side: s('vogt_horn'), rot: blowing },
  { size: [3.8, 3.8, 4], pivot: [-9.6, 30, 0], at: [0, -12.4, -7.6], side: s('vogt_horn'), rot: blowing },
  leg(3.4, 0, 16, [5.4, 16, 5.4], 'vogt', 1),
  leg(-3.4, 0, 16, [5.4, 16, 5.4], 'vogt', -1),
];

/** Irrlicht: ein heller Kern, um den gebrochene Ringe und drei Funken kreisen. */
MODELS[MobType.Irrlicht] = [
  { size: [3, 3, 3], pivot: [0, 5, 0], at: [0, 0, 0], side: s('irrlicht_kern'), rot: (p) => [p.time * 0.9, p.time * 1.3, 0], grow: (p) => Math.sin(p.time * 4) * 0.35 },
  ...([0, 1] as const).flatMap((k): Limb[] =>
    [0, 1, 2, 3].map((i): Limb => {
      const a = (i / 4) * Math.PI * 2;
      const turn = (p: Pose): V3 => (k ? [0.9, p.time * -1.6 + a, 0.4] : [-0.5, p.time * 1.9 + a, -0.3]);
      return { size: [2.2 - k * 0.5, 0.7, 0.7], pivot: [0, 5, 0], at: [0, 0, 3.6 + k * 1.5], side: s(k ? 'irrlicht_rand' : 'irrlicht'), rot: turn };
    }),
  ),
  ...[0, 1, 2].map((i): Limb => ({ size: [0.9, 0.9, 0.9], pivot: [0, 5, 0], at: [0, 2.4 - i * 2.4, 5.4], side: s('irrlicht'), rot: (p) => [Math.sin(p.time * 1.7 + i * 2) * 0.4, p.time * (2.2 + i * 0.5) + i * 2.1, 0] })),
];

/** Fahlfalter: Schädelzeichnung auf dem Rücken, gefiederte Fühler, lange Hinterflügel. */
const pale = (d: 1 | -1, slow: number, lag: number) => (p: Pose): V3 => [0, d * -0.12, d * (0.2 + Math.sin(p.time * slow - lag) * (p.grazing ? 0.25 : 0.75))];
MODELS[MobType.Fahlfalter] = [
  { size: [3, 2.6, 7], pivot: [0, 5, 0.5], at: [0, 0, 0], side: s('motte_pelz') },
  { size: [2.8, 2.6, 2.6], pivot: [0, 5.4, -3.6], at: [0, 0, 0], side: s('motte_pelz'), front: s('motte_gesicht_klein') },
  ...([1, -1] as const).flatMap((d): Limb[] => [
    { size: [8, 0.5, 6], pivot: [1.2 * d, 6, -1], at: [4 * d, 0, 0], side: s('motte_fluegel'), rot: pale(d, 15, 0) },
    { size: [5.6, 0.5, 6], pivot: [1.2 * d, 5.7, 2], at: [2.8 * d, 0, 1.6], side: s('motte_fluegel_hinten'), rot: pale(d, 15, 0.6) },
    { size: [0.5, 0.5, 3.4], pivot: [0.8 * d, 6.8, -4.6], at: [0, 0, -1.6], side: s('motte_fuehler'), rot: () => [0.55, -0.45 * d, 0] },
  ]),
];

/** Fahlmotte: gewaltiger Pelzkörper, vier zerschlissene Flügel mit Augenflecken, Mantel aus Staubschuppen. */
MODELS[MobType.Fahlmotte] = [
  { size: [13, 12, 18], pivot: [0, 13, 0], at: [0, 0, 0], side: s('motte_pelz'), rot: (p) => [p.grazing ? -0.2 : Math.sin(p.time * 1.4) * 0.05, 0, 0] },
  { size: [16, 7, 10], pivot: [0, 17, -5], at: [0, 0, 0], side: s('motte_kragen'), rot: (p) => [0.12 + Math.sin(p.time * 1.4) * 0.04, 0, 0] },
  { size: [9, 9, 12], pivot: [0, 12, 9], at: [0, 0, 6], side: s('motte_pelz'), rot: (p) => [-0.25 + Math.sin(p.time * 1.4 + 1) * 0.08, 0, 0] },
  { size: [6, 6, 7], pivot: [0, 10.4, 20], at: [0, 0, 3], side: s('motte_pelz'), rot: (p) => [-0.4 + Math.sin(p.time * 1.4 + 1.6) * 0.1, 0, 0] },
  head([0, 14, -9], [0, 0, -4], [10, 9, 8], 'motte_pelz', 'motte_gesicht'),
  head([0, 14, -9], [0, -5, -7], [2, 2, 5], 'motte_fuehler', undefined, { rot: (p) => [p.headPitch - 0.6 + p.attack * 0.4, p.headYaw, 0] }),
  ...([1, -1] as const).flatMap((d): Limb[] => [
    { size: [34, 1.2, 22], pivot: [6 * d, 18, -3], at: [17 * d, 0, 0], side: s('motte_auge'), rot: pale(d, 5.2, 0) },
    { size: [22, 1, 22], pivot: [6 * d, 16.5, 6], at: [11 * d, 0, 6], side: s('motte_fluegel_hinten'), rot: pale(d, 5.2, 0.7) },
    // Gefiederte Fühler aus zwei Gliedern
    head([0, 14, -9], [3 * d, 7, -5], [1.2, 6, 1.2], 'motte_fuehler', undefined, { rot: (p) => [p.headPitch + 0.35, p.headYaw, -0.35 * d] }),
    head([0, 14, -9], [4 * d, 9, -8], [4, 1.2, 1.2], 'motte_fuehler', undefined, { rot: (p) => [p.headPitch + 0.35, p.headYaw, -0.35 * d] }),
    ...[-6, 0, 5].map((z, i): Limb => ({ size: [1.6, 8, 1.6], pivot: [5 * d, 9, z], at: [0, -3.6, 0], side: s('motte_fuehler'), rot: (p) => [0.3 - i * 0.25 + Math.sin(p.time * 3 + i) * 0.12, 0, 0.45 * d] })),
  ]),
];

const ARMOR_COLOR: [string, number][] = [
  ['leder_', 0xa8622f],
  ['kupfer_', 0xd07a4a],
  ['eisen_', 0xd0d4dc],
  ['lumit_', 0x9a5ada],
  ['grubenhelm', 0xe0a040],
  ['taucherhelm', 0xc8743c],
  ['flossen', 0x3a7a5a],
];
/** Farben der vier Rüstungsteile an einer Figur (−1 = nichts). */
export function armorColors(ids: readonly number[] | undefined): number[] {
  return [0, 1, 2, 3].map((i) => {
    const key = getItem(ids?.[i] ?? 0)?.key;
    return ARMOR_COLOR.find(([k]) => key?.includes(k))?.[1] ?? -1;
  });
}

const armorShow = (slot: number) => (p: Pose): boolean => (p.armor?.[slot] ?? -1) >= 0;
const armorTint = (slot: number) => (p: Pose): number => Math.max(0, p.armor?.[slot] ?? 0xffffff);
const WANDERER_HEAD: V3 = [0, 23, 0];
/** Seite der Haupthand: Mit Blick nach −Z liegt rechts bei +X. */
export const RIGHT = 1;

/** Haltung eines Arms der Spielfigur: Drehung und Lage der Schulter (Pixel). */
function armPose(p: Pose, side: 1 | -1): { rot: V3; at: V3 } {
  const main = side === RIGHT;
  const crouch = p.crouch ?? 0;
  const hit = figureSwing(p.strike ?? 1, p.headPitch);
  const twist = -RIGHT * hit.twist;
  const at: V3 = [5.6 * side * Math.cos(twist), 22 - 3.2 * crouch, -5.6 * side * Math.sin(twist)];
  if (p.hang) return { rot: [Math.PI - 0.12, 0, 0.16 * side], at };
  if (p.guard === side) return { rot: [1.25 - 0.3 * crouch, 0, -0.25 * side], at };
  if (p.bow) return { rot: [Math.PI / 2 + p.headPitch, p.headYaw + (main ? 0.1 : -0.5) * RIGHT, 0], at };
  let x: number;
  let z = side * (0.05 + Math.cos(p.time * 1.8) * 0.05);
  if (p.sitting) {
    x = p.rowing === undefined ? 0.6 : 0.95 + Math.sin(p.rowing) * 0.4;
    if (p.rowing !== undefined) z += side * 0.15;
  } else {
    x = -Math.cos(p.stride) * p.gait * side;
    // Wer etwas trägt, hält den Arm leicht vor und pendelt weniger
    if (p.holds?.[main ? 0 : 1]) x = x * 0.5 + 0.314;
  }
  x += Math.sin(p.time * 1.34) * 0.05 * side - 0.4 * crouch;
  if (main) return { rot: [x + hit.raise, twist * 3, z - side * hit.inward], at };
  return { rot: [x - hit.twist, twist, z], at };
}

const armEuler = new THREE.Euler();
/** Matrix des Arms relativ zu den Füssen (für Gegenstände in der Hand). */
export function armMatrix(p: Pose, side: 1 | -1, out: THREE.Matrix4): THREE.Matrix4 {
  const { rot, at } = armPose(p, side);
  return out.makeRotationFromEuler(armEuler.set(rot[0], rot[1], rot[2], 'YXZ')).setPosition(at[0] / 16, at[1] / 16, at[2] / 16);
}

/** Teil am Arm: sitzt `down` Pixel unter der Schulter. */
const onArm = (side: 1 | -1, size: V3, down: number, skin: string, extra: Partial<Limb> = {}): Limb => ({ size, pivot: [0, 0, 0], at: [0, -down, 0], side: s(skin), rot: (p) => armPose(p, side).rot, shift: (p) => armPose(p, side).at, ...extra });
/** Teil am Rumpf: Drehpunkt ist der Hals, geduckt neigt er sich nach vorn. */
const onBody = (size: V3, down: number, skin: string, extra: Partial<Limb> = {}): Limb => ({
  size,
  pivot: [0, 23, 0],
  at: [0, -down, 0],
  side: s(skin),
  rot: (p) => [-0.5 * (p.crouch ?? 0), -RIGHT * figureSwing(p.strike ?? 1, 0).twist, 0],
  shift: (p) => [0, -3.2 * (p.crouch ?? 0), 0],
  ...extra,
});
const onHead = (at: V3, size: V3, skin: string, front?: string, extra: Partial<Limb> = {}): Limb => head(WANDERER_HEAD, at, size, skin, front, { shift: (p) => [0, -4.2 * (p.crouch ?? 0), 0], ...extra });
const onLeg = (side: 1 | -1, size: V3, skin: string, extra: Partial<Limb> = {}): Limb => {
  const l = leg(2.1 * side, 0, 11, size, skin, side);
  // Am Seil baumeln die Beine leicht nach hinten
  const rot = (p: Pose): V3 => (p.hang ? [-0.35 + Math.sin(p.time * 3.1 + side) * 0.14, 0, 0] : (l.rot?.(p) ?? [0, 0, 0]));
  return { ...l, rot, shift: (p) => [0, 0, 4 * (p.crouch ?? 0)], ...extra };
};
const cloth = (p: Pose): number => p.color ?? 0xffffff;
const BOTH = [1, -1] as const;

/** Spielfigur «Wanderer» (Blick nach −Z, Haupthand auf der +X-Seite). */
export const WANDERER: Limb[] = [
  onHead([0, 4, 0], [8, 8, 8], 'haar', 'wanderer_gesicht'),
  onHead([0, 5.6, 0.6], [8, 6, 8], 'metall', undefined, { show: armorShow(0), tint: armorTint(0), grow: () => 1.4 }),
  onBody([8, 12, 5], 6, 'stoff', { tint: cloth }),
  // Schal
  onBody([9, 2, 7], 0.5, 'stoff', { tint: () => 0xe8dcc0 }),
  onBody([8, 12, 5], 6, 'metall', { show: armorShow(1), tint: armorTint(1), grow: () => 1.2 }),
  ...BOTH.flatMap((side) => [
    onArm(side, [3, 11, 4], 4.5, 'stoff', { tint: cloth }),
    onArm(side, [3.2, 3, 4.2], 9.6, 'haut'),
    onLeg(side, [4, 11, 4], 'hose'),
    onLeg(side, [4, 7, 4], 'metall', { show: armorShow(2), tint: armorTint(2), grow: () => 0.9 }),
    onLeg(side, [4, 4, 4.6], 'stiefel', { at: [0, -9.4, -0.2], grow: () => 0.4 }),
    onLeg(side, [4, 4, 4.6], 'metall', { at: [0, -9.4, -0.2], show: armorShow(3), tint: armorTint(3), grow: () => 1.3 }),
  ]),
];

/** Arme des Rüstungsständers je Haltung: [rechts, links] als Drehung nach vorn, zur Seite und nach aussen. */
const STAND_ARMS: [V3, V3][] = [
  [[0.1, 0, 0.12], [0.1, 0, 0.12]],
  [[2.75, 0, 0.42], [0.08, 0, 0.16]],
  [[1.45, 0, 0.1], [0.55, 0, 0.35]],
  [[1.15, -0.3, 0], [1.15, -0.3, 0]],
  [[2.8, 0, 0.5], [2.8, 0, 0.5]],
];
const standRot = (turn: number, side: 1 | -1): V3 => {
  const [x, y, z] = (STAND_ARMS[turn] ?? STAND_ARMS[0])[side === RIGHT ? 0 : 1];
  return [x, y * -side, z * side];
};
const STAND_SHOULDER = (side: 1 | -1): V3 => [4.6 * side, 21.4, 0];
/** Matrix eines Arms am Rüstungsständer relativ zu dessen Standfläche. */
export function standArm(turn: number, side: 1 | -1, out: THREE.Matrix4): THREE.Matrix4 {
  const [x, y, z] = standRot(turn, side);
  const at = STAND_SHOULDER(side);
  return out.makeRotationFromEuler(armEuler.set(x, y, z, 'YXZ')).setPosition(at[0] / 16, at[1] / 16, at[2] / 16);
}
/** Was am Rüstungsständer beweglich ist: Arme und Rüstung. Das Gestell ist ein gewöhnlicher Block. */
export const STAND_FIGURE: Limb[] = [
  onHead([0, 4.6, 0], [8, 8, 8], 'metall', undefined, { show: armorShow(0), tint: armorTint(0), grow: () => 1 }),
  onBody([8, 12, 5], 6, 'metall', { show: armorShow(1), tint: armorTint(1), grow: () => 1.2 }),
  ...BOTH.flatMap((side): Limb[] => [
    { size: [1.8, 10, 1.8], pivot: STAND_SHOULDER(side), at: [0, -4.6, 0], side: s('ruder'), rot: (p) => standRot(p.variant, side) },
    { size: [3.4, 4, 4.4], pivot: STAND_SHOULDER(side), at: [0, -1, 0], side: s('metall'), rot: (p) => standRot(p.variant, side), show: armorShow(1), tint: armorTint(1) },
    onLeg(side, [4, 7, 4], 'metall', { show: armorShow(2), tint: armorTint(2), grow: () => 0.9 }),
    onLeg(side, [4, 4, 4.6], 'metall', { at: [0, -9, -0.2], show: armorShow(3), tint: armorTint(3), grow: () => 1.3 }),
  ]),
];

export function modelFor(type: MobType): Limb[] {
  return MODELS[type] ?? [];
}

const partMatrix = new THREE.Matrix4();
const local = new THREE.Matrix4();
const euler = new THREE.Euler();

/** Zeichnet alle Teile einer Figur in den Stapel. `base` = Lage der Füsse in der Welt. */
export function drawModel(
  batch: { add: (m: THREE.Matrix4, p: Part, r: number, g: number, b: number, flash: number, grow?: number) => void },
  model: Limb[],
  base: THREE.Matrix4,
  pose: Pose,
  light: readonly [number, number, number],
  flash: number,
): void {
  for (const l of model) {
    if (l.show && !l.show(pose)) continue;
    const r = l.rot?.(pose);
    if (r) local.makeRotationFromEuler(euler.set(r[0], r[1], r[2], 'YXZ'));
    else local.identity();
    const o = l.shift?.(pose);
    local.setPosition((l.pivot[0] + (o?.[0] ?? 0)) / 16, (l.pivot[1] + (o?.[1] ?? 0)) / 16, (l.pivot[2] + (o?.[2] ?? 0)) / 16);
    partMatrix.multiplyMatrices(base, local);
    const t = l.tint?.(pose) ?? 0xffffff;
    batch.add(partMatrix, l, (light[0] * ((t >> 16) & 255)) / 255, (light[1] * ((t >> 8) & 255)) / 255, (light[2] * (t & 255)) / 255, flash, l.grow?.(pose) ?? 0);
  }
}

/** Riffling: hoch gebauter kleiner Fisch, die Zeichnung steckt in der Variante. */
MODELS[MobType.Riffling] = [0, 1, 2, 3].flatMap((k): Limb[] => {
  const show = (p: Pose): boolean => p.variant % 4 === k;
  return [
    { size: [2, k === 2 ? 5.4 : 4, 5], pivot: [0, 2.8, 0], at: [0, 0, 0], side: s(`riffling${k}`), show, rot: (p) => [p.headPitch, 0, 0] },
    { size: [1.8, 2.6, 1.6], pivot: [0, 2.8, 0], at: [0, 0, -3.1], side: s('riffling_auge'), front: s(`riffling${k}`), show, rot: (p) => [p.headPitch, 0, 0] },
    { size: [0.6, 3.6, 2.4], pivot: [0, 2.8, 0], at: [0, 0, 3.6], side: s(`riffling${k}`), show, rot: (p) => [p.headPitch, Math.sin(p.time * 14) * 0.45, 0] },
    { size: [0.5, 1.8, 3], pivot: [0, 2.8, 0], at: [0, k === 2 ? 3.4 : 2.6, 0.4], side: s(`riffling${k}`), show, rot: (p) => [p.headPitch, 0, 0] },
  ];
});

/** Flügelschlag des Rochens: Die Spitzen folgen den Ansätzen verzögert. */
const wing = (p: Pose, lag: number): number => Math.sin(p.time * (1.7 + p.swing * 2.2) - lag) * (0.2 + p.swing * 0.22);
MODELS[MobType.Riffrochen] = [
  ...(['rochen', 'rochen2'] as const).flatMap((skin, k): Limb[] => {
    const show = (p: Pose): boolean => p.variant % 2 === k;
    return [
      { size: [13, 3.4, 18], pivot: [0, 3, 0], at: [0, 0, 0], side: s(skin), front: s('rochen_gesicht'), show, rot: (p) => [p.headPitch * 0.8, 0, 0] },
      { size: [8, 1.6, 11], pivot: [0, 4.8, 0], at: [0, 0, 1], side: s(skin), show, rot: (p) => [p.headPitch * 0.8, 0, 0] },
      ...[1, -1].flatMap((d): Limb[] => [
        { size: [10, 2.2, 14], pivot: [6 * d, 3, 0.5], at: [5 * d, 0, 0], side: s(skin), show, rot: (p) => [p.headPitch * 0.8, 0, d * wing(p, 0)] },
        // Die Spitze hängt am Ende des ersten Stücks
        { size: [9, 1.5, 8], pivot: [6 * d, 3, 1.5], at: [4.2 * d, 0, 0.6], side: s(skin), show, rot: (p) => [p.headPitch * 0.8, d * -0.24, d * wing(p, 0.8) * 1.7], shift: (p) => [d * 9.6 * Math.cos(wing(p, 0)), 9.6 * Math.sin(wing(p, 0)), 0] },
        { size: [2, 1.8, 5], pivot: [4.4 * d, 2.6, -8.6], at: [0, 0, -2.2], side: s(skin), show, rot: (p) => [p.headPitch * 0.8 + 0.15, d * 0.22, 0] },
      ]),
    ];
  }),
  ...[0, 1, 2].map((i): Limb => ({ size: [1.4 - i * 0.3, 1.2 - i * 0.2, 9], pivot: [0, 3.2, 9 + i * 8.4], at: [0, 0, 4], side: s('rochen_schwanz'), rot: (p) => [0, Math.sin(p.time * 1.9 - i * 0.9) * 0.16 * (i + 1) * 0.6, 0] })),
];

/** Lanzenmuräne: Eine Welle läuft durch den langen Leib; vorn sitzt ein spitzer Zahn. */
const slither = (p: Pose, i: number): number => Math.sin(p.time * (2.2 + p.swing * 9) - i * 0.85) * (0.6 + i * 0.42) * (1 - p.attack * 0.55);
MODELS[MobType.Lanzenmuraene] = [
  { size: [5.4, 5, 8], pivot: [0, 4.6, -12], at: [0, 0.8, -3], side: s('muraene_kopf'), front: s('muraene'), rot: (p) => [p.headPitch - p.attack * 0.3, 0, 0] },
  { size: [4.6, 1.8, 7], pivot: [0, 3, -12], at: [0, -0.6, -3], side: s('muraene'), rot: (p) => [p.headPitch + 0.08 + p.attack * 0.6, 0, 0] },
  { size: [1.1, 1.1, 7], pivot: [0, 5.4, -12], at: [0, 1.4, -10], side: s('muraene_lanze'), rot: (p) => [p.headPitch - p.attack * 0.3, 0, 0] },
  ...[0, 1, 2, 3, 4, 5].flatMap((i): Limb[] => [
    { size: [5 - i * 0.55, 6 - i * 0.65, 6.6], pivot: [0, 4.4, -8 + i * 6], at: [0, 0, 0], side: s('muraene'), shift: (p) => [slither(p, i), 0, 0], rot: (p) => [0, (slither(p, i) - slither(p, i + 1)) * 0.13, 0] },
    { size: [0.7, 2.4, 6.6], pivot: [0, 8 - i * 0.35, -8 + i * 6], at: [0, 0, 0], side: s('muraene_flosse'), shift: (p) => [slither(p, i), 0, 0], rot: (p) => [0, (slither(p, i) - slither(p, i + 1)) * 0.13, 0] },
  ]),
];

/**
 * Schlackenkoloss: Brocken aus Schlacke, gehalten von einem glühenden Kern. Beim Ausholen gehen beide Fäuste
 * über den Kopf; abgeschreckt sackt er zusammen, wird grau, und der Kern liegt frei.
 */
const cold = (p: Pose): boolean => p.grazing;
const sag = (p: Pose): number => (p.graze ?? 0) * 1;
const slag = (hot: string, dull: string, limb: Omit<Limb, 'side'> & { front?: number }): Limb[] => [
  { ...limb, side: s(hot), show: (p) => !cold(p) },
  { ...limb, side: s(dull), show: cold },
];
const heave = (p: Pose): number => Math.sin(p.time * 1.6) * 0.03;
const fist = (p: Pose, d: 1 | -1): V3 => {
  const raise = p.attack * 2.5 - sag(p) * 0.35;
  return [raise + Math.sin(p.walk * 0.6 + (d > 0 ? 0 : Math.PI)) * 0.35 * p.swing + heave(p), 0, d * (0.12 + sag(p) * 0.2)];
};
MODELS[MobType.Schlackenkoloss] = [
  // Beine: kurze, schwere Klötze
  ...([1, -1] as const).flatMap((d) => [
    ...slag('schlacke', 'schlacke_kalt', { size: [9, 15, 10], pivot: [7 * d, 15, 0], at: [0, -7.5, 0], rot: (p) => [Math.sin(p.walk * 0.6 + (d > 0 ? Math.PI : 0)) * 0.42 * p.swing, 0, 0] }),
    ...slag('schlacke', 'schlacke_kalt', { size: [11, 4, 13], pivot: [7 * d, 15, 0], at: [0, -13, -1], rot: (p) => [Math.sin(p.walk * 0.6 + (d > 0 ? Math.PI : 0)) * 0.42 * p.swing, 0, 0] }),
  ]),
  // Rumpf aus drei Brocken, dazwischen glimmt der Kern
  ...slag('schlacke', 'schlacke_kalt', { size: [22, 9, 14], pivot: [0, 15, 0], at: [0, 4, 0], rot: (p) => [sag(p) * 0.2, 0, 0] }),
  { size: [15, 9, 10], pivot: [0, 15, 0], at: [0, 12, 0], side: s('koloss_kern'), show: (p) => !cold(p), rot: (p) => [sag(p) * 0.3, 0, 0], grow: (p) => Math.sin(p.time * 5) * 0.5 },
  { size: [15, 9, 10], pivot: [0, 15, 0], at: [0, 12, 0], side: s('koloss_kern_kalt'), show: cold, rot: (p) => [sag(p) * 0.3, 0, 0], grow: (p) => 1.2 + Math.sin(p.time * 9) * 0.6 },
  ...slag('schlacke', 'schlacke_kalt', { size: [30, 14, 18], pivot: [0, 15, 0], at: [0, 23, 0], rot: (p) => [sag(p) * 0.42 + heave(p) - p.attack * 0.22, 0, 0] }),
  ...slag('schlacke', 'schlacke_kalt', { size: [18, 6, 14], pivot: [0, 15, 0], at: [2, 32, 2], rot: (p) => [sag(p) * 0.42 + heave(p) - p.attack * 0.22, 0.2, 0] }),
  // Kopf, tief zwischen den Schultern
  { size: [11, 10, 11], pivot: [0, 41, -8], at: [0, 1, -3], side: s('schlacke'), front: s('koloss_gesicht'), show: (p) => !cold(p), rot: (p) => [p.headPitch * 0.7 + sag(p) * 0.5, p.headYaw * 0.8, 0] },
  { size: [11, 10, 11], pivot: [0, 38, -12], at: [0, 0, -3], side: s('schlacke_kalt'), front: s('koloss_gesicht_kalt'), show: cold, rot: (p) => [0.5 + Math.sin(p.time * 2) * 0.05, p.headYaw * 0.3, 0.08] },
  // Arme bis fast zum Boden, Fäuste wie Ambosse
  ...([1, -1] as const).flatMap((d) => [
    ...slag('schlacke', 'schlacke_kalt', { size: [9, 16, 10], pivot: [19 * d, 40, 0], at: [0, -7, 0], rot: (p) => fist(p, d) }),
    ...slag('koloss_kern', 'koloss_kern_kalt', { size: [6, 5, 6], pivot: [19 * d, 40, 0], at: [0, -17, 0], rot: (p) => fist(p, d) }),
    ...slag('schlacke', 'schlacke_kalt', { size: [13, 14, 13], pivot: [19 * d, 40, 0], at: [0, -26, -1], rot: (p) => fist(p, d) }),
    // Zacken auf den Schultern
    ...slag('schlacke', 'schlacke_kalt', { size: [5, 9, 5], pivot: [0, 15, 0], at: [11 * d, 33, 5], rot: (p) => [sag(p) * 0.42 + 0.25 - p.attack * 0.22, 0, d * -0.3] }),
  ]),
];

/** Brummel: runder Pelz, winzige schwirrende Flügel, leuchtender Bauch; mit Blütenstaub hängen gelbe Höschen an den Beinen. */
const buzz = (d: 1 | -1, lag: number) => (p: Pose): V3 => [0.15, 0, d * (0.55 + Math.sin(p.time * 46 + lag) * 0.62)];
const hover = (p: Pose): number => Math.sin(p.time * 3.1) * 0.05;
MODELS[MobType.Brummel] = [
  { size: [6.4, 5.8, 4], pivot: [0, 3.6, -1.6], at: [0, 0, 0], side: s('brummel_pelz'), rot: (p) => [hover(p), 0, 0], tint: (p) => [0xffffff, 0xffe0c0, 0xf0ffd0, 0xffd8e4][p.variant & 3] },
  { size: [7, 6.4, 2.2], pivot: [0, 3.6, 1.2], at: [0, 0, 0], side: s('brummel_dunkel'), rot: (p) => [hover(p), 0, 0] },
  { size: [6.6, 6, 2.4], pivot: [0, 3.5, 3.3], at: [0, 0, 0], side: s('brummel_licht'), rot: (p) => [hover(p), 0, 0], grow: (p) => 0.15 + Math.sin(p.time * 2.4) * 0.2 },
  { size: [5, 4.6, 1.8], pivot: [0, 3.3, 5.2], at: [0, 0, 0], side: s('brummel_dunkel'), rot: (p) => [hover(p), 0, 0] },
  head([0, 3.8, -3.6], [0, 0, -1.4], [5, 4.6, 3.2], 'brummel_pelz', 'brummel_gesicht'),
  ...([1, -1] as const).flatMap((d): Limb[] => [
    head([0, 3.8, -3.6], [1.3 * d, 3.2, -2.2], [0.5, 2.4, 0.5], 'brummel_dunkel', undefined, { rot: (p) => [p.headPitch - 0.4, p.headYaw, -0.25 * d] }),
    { size: [6, 0.3, 3.6], pivot: [1.4 * d, 6.4, -0.6], at: [3 * d, 0, 0], side: s('brummel_fluegel'), rot: buzz(d, 0) },
    { size: [4.2, 0.3, 2.6], pivot: [1.4 * d, 6.2, 1.8], at: [2.1 * d, 0, 0], side: s('brummel_fluegel'), rot: buzz(d, 0.7) },
    ...[-2, 0.4, 2.4].map((z, i): Limb => ({ size: [0.8, 1.8, 0.8], pivot: [2 * d, 1, z], at: [0, -0.7, 0], side: s('brummel_dunkel'), rot: (p) => [0.25 + Math.sin(p.time * 5 + i) * 0.1, 0, 0.3 * d] })),
    { size: [1.8, 1.8, 2], pivot: [2.4 * d, 0.6, 2.2], at: [0, -0.4, 0], side: s('bluetenstaub'), show: (p) => p.sheared },
  ]),
];
