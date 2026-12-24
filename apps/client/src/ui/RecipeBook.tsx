/** Rezeptbuch: zeigt herstellbare Rezepte zuerst; ein Klick legt die Zutaten ins Raster. */
import { useMemo, useState } from 'preact/hooks';
import { getItem, planRecipe, recipeFits, RECIPES, type Recipe, type Slot } from '@blockcraft/shared';
import { currentGame } from './controller';
import { itemIcon } from './icons';
import { PixelText } from './PixelText';
import { byInput, playerState, windowState } from './state';

/** Zutaten eines Rezepts als Raster (erste passende Variante je Feld). */
function ingredients(r: Recipe, have: (id: number) => number): { id: number; ok: boolean }[] {
  const cells = r.type === 'shaped' ? r.pattern.flatMap((row) => [...row].filter((c) => c !== ' ').map((c) => r.keys[c])) : r.ingredients;
  const count = new Map<string, { options: number[]; n: number }>();
  for (const options of cells) {
    const k = options.join(',');
    const e = count.get(k) ?? { options, n: 0 };
    e.n++;
    count.set(k, e);
  }
  return [...count.values()].flatMap(({ options, n }) => {
    const best = options.reduce((a, b) => (have(b) > have(a) ? b : a), options[0]);
    const total = options.reduce((a, b) => a + have(b), 0);
    return Array.from({ length: n }, (_, i) => ({ id: best, ok: i < total }));
  });
}

export function RecipeBook({ size, onHover }: { size: 2 | 3; onHover: (s: Slot) => void }) {
  const [query, setQuery] = useState('');
  const [onlyReady, setOnlyReady] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const ps = playerState.value;
  const w = windowState.value;
  // Vorrat inklusive Raster (das Rezeptbuch räumt es vor dem Einlegen leer)
  const have = useMemo(() => {
    const m = new Map<number, number>();
    const add = (s: Slot | undefined): void => {
      if (s) m.set(s.id, (m.get(s.id) ?? 0) + s.count);
    };
    ps?.main.forEach(add);
    w?.slots.slice(1, 1 + size * size).forEach(add);
    return m;
  }, [ps, w, size]);
  const count = (id: number): number => have.get(id) ?? 0;
  const q = query.trim().toLowerCase();
  const list = RECIPES.map((r, i) => ({ r, i, ready: recipeFits(r, size) && planRecipe(r, count, size) !== null }))
    .filter(({ r, ready }) => (!onlyReady || ready) && (!q || (getItem(r.result.id)?.name.toLowerCase().includes(q) ?? false)))
    .sort((a, b) => Number(b.ready) - Number(a.ready));
  const detail = open === null ? null : RECIPES[open];
  return (
    <div class="recipes">
      <PixelText text="Rezepte" px={2} />
      <input class="search" placeholder="Suchen …" value={query} onInput={(e) => setQuery((e.target as HTMLInputElement).value)} onKeyDown={(e) => e.key !== 'Escape' && e.stopPropagation()} />
      <label class="check">
        <input type="checkbox" checked={onlyReady} onChange={(e) => setOnlyReady((e.target as HTMLInputElement).checked)} />
        nur herstellbare
      </label>
      <div class="recipe-list">
        {list.map(({ r, i, ready }) => (
          <button
            key={i}
            type="button"
            class={`slot recipe ${ready ? 'ready' : ''} ${open === i ? 'open' : ''}`}
            title={getItem(r.result.id)?.name}
            onClick={(e) => {
              setOpen(i);
              if (ready) currentGame()?.recipe(i, e.shiftKey);
            }}
            onMouseEnter={() => onHover(r.result)}
            onMouseLeave={() => onHover(null)}
          >
            <img src={itemIcon(r.result.id)} alt={getItem(r.result.id)?.name ?? ''} draggable={false} />
            {r.result.count > 1 && <span class="count">{r.result.count}</span>}
          </button>
        ))}
      </div>
      <div class="recipe-detail">
        {detail ? (
          <>
            <b>{getItem(detail.result.id)?.name}</b>
            <div class="recipe-parts">
              {ingredients(detail, count).map((c, k) => (
                <img key={k} class={c.ok ? '' : 'missing'} src={itemIcon(c.id)} alt={getItem(c.id)?.name ?? ''} title={getItem(c.id)?.name} draggable={false} />
              ))}
            </div>
            {!recipeFits(detail, size) && <span class="hint">Braucht einen Werktisch.</span>}
          </>
        ) : (
          <span class="hint">{byInput('Klick legt die Zutaten ins Raster, Shift-Klick so viele wie möglich.', 'Tippen legt die Zutaten ins Raster, nochmals tippen mehr davon.')}</span>
        )}
      </div>
    </div>
  );
}
