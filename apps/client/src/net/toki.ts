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
  share?: (c: { name: string; data: string; picture: string; remixOf: string | null }) => Promise<{ id: string }>;
  creations?: (o: { list: 'new' | 'friends' | 'mine'; after?: string | null; limit?: number }) => Promise<{ items: TokiCreation[]; next: string | null }>;
  creation?: (id: string) => Promise<TokiCreation & { data: string }>;
  unshare?: (id: string) => Promise<unknown>;
  report?: (id: string) => Promise<unknown>;
  onCreation?: (fn: (id: string) => void) => void;
  onShare?: (fn: (state: ShareState) => void) => void;
}

/** «ready» = teilen und stöbern, «login» = nur stöbern, «off» = nicht verfügbar. */
export type ShareState = 'ready' | 'login' | 'off';

/** Auf Toki geteilter Bauplan. */
export interface TokiCreation {
  id: string;
  name: string;
  by: string;
  picture: string;
  remixOf: string | null;
  at: number | string;
  mine: boolean;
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

/** Bestenlisten aus `toki.json`: '' = Punkte in einem Leben, 'tage' = überlebte Tage, 'tag' = Tagesaufgabe. */
export function tokiScore(points: number, board: '' | 'tage' | 'tag' = ''): void {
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

// ---------------------------------------------------------------------------
// Baupläne teilen (Toki «Creations»)
// ---------------------------------------------------------------------------

const REASONS: Record<string, string> = {
  not_in_toki: 'Teilen geht nur auf Toki.',
  login: 'Melde dich auf Toki an, um Baupläne zu teilen.',
  off: 'Teilen ist für dieses Spiel gerade ausgeschaltet.',
  too_big: 'Der Bauplan ist zu gross zum Teilen.',
  limit: 'Du hast heute schon genug geteilt. Versuche es später wieder.',
  name: 'Dieser Name geht nicht. Wähle einen anderen.',
  gone: 'Diesen Bauplan gibt es nicht mehr.',
  busy: 'Toki antwortet gerade nicht. Versuche es später wieder.',
};

/** Kurzer deutscher Text zu einem Fehler der Toki-Schnittstelle. */
export function tokiReason(err: unknown): string {
  return REASONS[String((err as { code?: unknown })?.code)] ?? 'Das hat nicht geklappt. Versuche es später wieder.';
}

const missing = (): Promise<never> => Promise.reject(Object.assign(new Error('Toki fehlt'), { code: 'not_in_toki' }));

export const shareCreation = (name: string, data: string, picture: string, remixOf: string | null): Promise<{ id: string }> => api()?.share?.({ name, data, picture, remixOf }) ?? missing();
export const listCreations = (list: 'new' | 'mine', after: string | null): Promise<{ items: TokiCreation[]; next: string | null }> => api()?.creations?.({ list, after, limit: 12 }) ?? missing();
export const loadCreation = (id: string): Promise<TokiCreation & { data: string }> => api()?.creation?.(id) ?? missing();
export const unshareCreation = (id: string): Promise<unknown> => api()?.unshare?.(id) ?? missing();
export const reportCreation = (id: string): Promise<unknown> => api()?.report?.(id) ?? missing();

/** Meldet, ob Teilen möglich ist. */
export function onShareState(fn: (s: ShareState) => void): void {
  safely(() => api()?.onShare?.((s) => fn(s === 'ready' || s === 'login' ? s : 'off')));
}

/** Toki öffnet das Spiel, um einen geteilten Bauplan zu zeigen. */
export function onCreationOpened(fn: (id: string) => void): void {
  safely(() => api()?.onCreation?.((id) => typeof id === 'string' && /^[A-Za-z0-9]{1,20}$/.test(id) && fn(id)));
}

/** Raumcode aus einer Einladung (`?room=CODE`). */
export function invitedRoom(): string | null {
  const code = new URLSearchParams(location.search).get('room')?.trim();
  return code ? code.slice(0, 32) : null;
}
