/**
 * Anbindung an Toki (https://playtoki.app/agents.md): Toki fügt gehosteten Spielen `window.toki` hinzu.
 * Ausserhalb von Toki passiert hier nichts – das Spiel braucht Toki nicht.
 */
interface TokiApi {
  room?: (code: string | null) => void;
  onHost?: (fn: () => void) => void;
  onName?: (fn: (name: string) => void) => void;
  achievement?: (id: string) => void;
  score?: (points: number, board?: string) => void;
  event?: (name: string) => void;
}

const api = (): TokiApi | undefined => (window as { toki?: TokiApi }).toki;

function safely(fn: () => void): void {
  try {
    fn();
  } catch (err) {
    console.warn('Toki-Schnittstelle', err);
  }
}

/** Raumcode melden, damit Freunde auf Toki eingeladen werden können (null = Raum verlassen). */
export function tokiRoom(code: string | null): void {
  safely(() => api()?.room?.(code));
}

/** Erreichtes Ziel als Toki-Erfolg melden (gleiche IDs wie in `toki.json`). */
export function tokiAchievement(id: string): void {
  safely(() => api()?.achievement?.(id));
}

/** Bestenlisten aus `toki.json`: '' = Punkte in einem Leben, 'tage' = überlebte Tage. */
export function tokiScore(points: number, board: '' | 'tage' = ''): void {
  if (points > 0) safely(() => (board ? api()?.score?.(points, board) : api()?.score?.(points)));
}

/** Ereignis für die Statistik des Entwicklers (zählt je Spieler und Tag einmal). */
export function tokiEvent(name: string): void {
  safely(() => api()?.event?.(name));
}

/** Name, unter dem der Spieler auf Toki bekannt ist. */
export function onTokiName(fn: (name: string) => void): void {
  safely(() => api()?.onName?.((n) => typeof n === 'string' && n.trim() && fn(n.trim().slice(0, 20))));
}

/** Toki bittet darum, einen Raum für eingeladene Freunde zu öffnen. */
export function onTokiHost(fn: () => void): void {
  safely(() => api()?.onHost?.(fn));
}

/** Raumcode aus einer Einladung (`?room=CODE`). */
export function invitedRoom(): string | null {
  const code = new URLSearchParams(location.search).get('room')?.trim();
  return code ? code.slice(0, 32) : null;
}
