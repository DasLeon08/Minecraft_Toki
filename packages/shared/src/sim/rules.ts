/** Welt-Einstellungen, die das Spielgeschehen beeinflussen. */
export type Difficulty = 0 | 1 | 2 | 3;
export const DIFFICULTY_NAMES = ['Friedlich', 'Leicht', 'Normal', 'Schwer'] as const;

export interface WorldRules {
  difficulty: Difficulty;
  /** Explosionen zerstören Blöcke. */
  blastBlocks: boolean;
  /** Inventar und Erfahrung bleiben beim Tod erhalten. */
  keepInventory: boolean;
  /** Spieler können sich gegenseitig verletzen (Mehrspieler). */
  pvp: boolean;
}

export const DEFAULT_RULES: WorldRules = { difficulty: 2, blastBlocks: true, keepInventory: false, pvp: false };

/** Übernimmt nur gültige Werte aus gespeicherten oder empfangenen Daten. */
export function cleanRules(data: unknown, base: WorldRules = DEFAULT_RULES): WorldRules {
  const d = (typeof data === 'object' && data ? data : {}) as Partial<WorldRules>;
  const bool = (v: unknown, f: boolean): boolean => (typeof v === 'boolean' ? v : f);
  return {
    difficulty: [0, 1, 2, 3].includes(d.difficulty as number) ? (d.difficulty as Difficulty) : base.difficulty,
    blastBlocks: bool(d.blastBlocks, base.blastBlocks),
    keepInventory: bool(d.keepInventory, base.keepInventory),
    pvp: bool(d.pvp, base.pvp),
  };
}
