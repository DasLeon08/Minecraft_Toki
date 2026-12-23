/**
 * Bewegungskurven für Hand, Kamera, Figuren und Kreaturen – reine Funktionen, damit alle Ansichten
 * im selben Takt laufen und sich die Kurven testen lassen. Zeiten in Sekunden, Winkel in Radiant.
 */
const { abs, cos, max, min, PI, sin, sqrt } = Math;
const DEG = PI / 180;

/** Dauer eines Armschlags; ab der Hälfte darf der nächste ansetzen (Abbauen wirkt so wie ein Pendeln). */
export const SWING_SECONDS = 0.3;
/** Wippen der Kamera: Phase je Block und grösster Ausschlag in Blöcken. */
export const BOB_PER_BLOCK = 0.6 * PI;
export const BOB_MAX = 0.1;
/** So lange kippt die Kamera nach einem Treffer bzw. leuchtet eine Kreatur rot. */
export const HURT_SECONDS = 0.5;

/** Anteil, um den sich ein Wert in `dt` annähert, wenn er je Tick (50 ms) den Anteil `perTick` zurücklegt. */
export const approach = (perTick: number, dt: number): number => 1 - (1 - perTick) ** (dt * 20);

export interface Bob {
  x: number;
  y: number;
  roll: number;
  pitch: number;
}

/** Versatz von Kamera und Hand beim Laufen: pro Schritt ein Tiefpunkt, seitlich im halben Takt. */
export function viewBob(phase: number, amount: number): Bob {
  return { x: sin(phase) * amount * 0.5, y: -abs(cos(phase)) * amount, roll: sin(phase) * amount * 3 * DEG, pitch: abs(cos(phase - 0.2)) * amount * 5 * DEG };
}

export interface Swing {
  x: number;
  y: number;
  z: number;
  yaw: number;
  roll: number;
  pitch: number;
}

/** Schlag mit einem Gegenstand in der Ich-Ansicht: schnell hinein, langsam zurück. */
export function itemSwing(p: number): Swing {
  const fast = sin(sqrt(p) * PI);
  return { x: -0.42 * fast, y: 0.21 * sin(sqrt(p) * PI * 2), z: -0.21 * sin(p * PI), yaw: -20 * DEG * sin(p * p * PI), roll: -20 * DEG * fast, pitch: -80 * DEG * fast };
}

/** Schlag mit der blossen Hand: weiter ausholend, quer durchs Bild. */
export function armSwing(p: number): Swing {
  const fast = sin(sqrt(p) * PI);
  return { x: -0.3 * fast, y: 0.4 * sin(sqrt(p) * PI * 2), z: -0.4 * sin(p * PI), yaw: 70 * DEG * fast, roll: -20 * DEG * sin(p * p * PI), pitch: 0 };
}

/** Kauen: Nach kurzem Hinführen (`near` 0–1) nickt das Essen alle vier Ticks. `p` = Fortschritt 0–1, `seconds` = Dauer. */
export function chew(p: number, seconds: number): { near: number; nod: number } {
  const left = 1 - p;
  return { near: 1 - left ** 27, nod: left < 0.8 ? abs(cos(((left * seconds * 20) / 4) * PI)) * 0.1 : 0 };
}

/** Kippwinkel der Kamera nach einem Treffer; `left` läuft von 1 nach 0. Harter Ausschlag, weiches Zurück. */
export const hurtTilt = (left: number): number => (left > 0 ? sin(min(1, left) ** 4 * PI) * 14 * DEG : 0);

/** Umkippen beim Tod: `t` = Sekunden seit dem Ende, Ergebnis 0–1 (1 = liegt). */
export const topple = (t: number): number => min(1, sqrt(max(0, t) * 1.6));

/** Gang: Phase und Ausschlag (0–1) der Beine. */
export interface Gait {
  stride: number;
  gait: number;
}

/** Führt den Gang nach; `speed` in Blöcken pro Sekunde, `quick` = schnellere Schritte (Jungtiere). */
export function stepGait(g: Gait, speed: number, dt: number, quick = 1): void {
  g.gait += (min(1, speed / 5) - g.gait) * approach(0.4, dt);
  if (g.gait < 0.001) g.gait = 0;
  g.stride += g.gait * 13.32 * quick * dt;
}

/** Schlag einer Figur von aussen: Schulter holt aus, Arm schnellt vor. `look` = Blick nach oben (Radiant). */
export function figureSwing(p: number, look: number): { twist: number; raise: number; inward: number } {
  if (p <= 0 || p >= 1) return { twist: 0, raise: 0, inward: 0 };
  return { twist: sin(sqrt(p) * PI * 2) * 0.2, raise: sin((1 - (1 - p) ** 4) * PI) * 1.2 + sin(p * PI) * (0.7 + look) * 0.75, inward: sin(p * PI) * 0.4 };
}

export const wrapAngle = (a: number): number => ((((a + PI) % (PI * 2)) + PI * 2) % (PI * 2)) - PI;
/** So weit dreht sich der Kopf, bevor der Körper mitmuss. */
const NECK = 50 * DEG;

/** Körper einer Figur dreht sich in Laufrichtung (rückwärts bleibt er vorn) und folgt sonst erst spät dem Kopf. */
export function turnBody(body: number, look: number, dx: number, dz: number, swinging: boolean, dt: number): number {
  let goal = body;
  if (dx * dx + dz * dz > (1.1 * dt) ** 2) {
    goal = Math.atan2(-dx, -dz);
    if (abs(wrapAngle(goal - look)) > 95 * DEG) goal += PI;
  }
  if (swinging) goal = look;
  let next = body + wrapAngle(goal - body) * approach(0.3, dt);
  const off = wrapAngle(look - next);
  if (abs(off) > NECK) next = look - Math.sign(off) * NECK;
  return next;
}
