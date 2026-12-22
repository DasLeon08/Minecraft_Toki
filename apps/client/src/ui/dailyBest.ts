/** Bestwert der heutigen Tagesaufgabe (nur auf diesem Gerät). */
const KEY = 'bc.tagesaufgabe';

export function bestDaily(day: number): number {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { day?: number; best?: number } | null;
    return v?.day === day ? Number(v.best) || 0 : 0;
  } catch {
    return 0;
  }
}

export function rememberDaily(day: number, points: number): void {
  try {
    if (points > bestDaily(day)) localStorage.setItem(KEY, JSON.stringify({ day, best: points }));
  } catch {
    // Ohne Speicher zählt der Lauf trotzdem auf Toki
  }
}
