/** Inhalte der Fenster Runentisch, Amboss und Handel. */
import { getItem, runeLabel, RUNES, type WindowSnapshot } from '@blockcraft/shared';
import { currentGame } from './controller';
import { itemIcon } from './icons';
import { playerState } from './state';

export function RuneOffers({ w }: { w: WindowSnapshot }) {
  const ps = playerState.value;
  const crystals = w.slots[1]?.count ?? 0;
  const creative = ps?.mode === 'creative';
  const offers = w.offers ?? [null, null, null];
  const empty = offers.every((o) => !o);
  return (
    <div class="rune-offers">
      {offers.map((o, i) => {
        const ok = !!o && (creative || ((ps?.level ?? 0) >= o.level && crystals >= o.cost));
        return (
          <button key={i} type="button" class={`rune-offer ${ok ? 'ready' : ''}`} disabled={!ok} onClick={() => currentGame()?.runeChoose(i)}>
            {o ? (
              <>
                <span class="rune-name">{runeLabel(o.runes[0])}{o.runes.length > 1 ? ' …' : ''}</span>
                <span class="rune-info">{RUNES[o.runes[0][0]]?.info}</span>
                <span class="rune-cost">
                  ab Stufe {o.level} · {o.cost} {o.cost === 1 ? 'Kristall' : 'Kristalle'}
                </span>
              </>
            ) : (
              <span class="rune-info">–</span>
            )}
          </button>
        );
      })}
      <p class="hint">
        {empty ? 'Lege ein Werkzeug, eine Waffe oder Rüstung ohne Runen hinein, dazu Runenkristalle.' : `Bücherregale ringsum: ${w.shelves ?? 0}/15 – mehr Regale bringen stärkere Runen.`}
      </p>
    </div>
  );
}

export function AnvilInfo({ w }: { w: WindowSnapshot }) {
  const ps = playerState.value;
  const cost = w.anvilCost ?? 0;
  const ok = ps?.mode === 'creative' || (ps?.level ?? 0) >= cost;
  return (
    <p class={`hint center ${w.slots[2] && !ok ? 'warn' : ''}`}>
      {w.slots[2] ? `Kosten: ${cost} ${cost === 1 ? 'Stufe' : 'Stufen'}${ok ? '' : ' – dir fehlt Erfahrung'}` : 'Verbinde zwei gleiche Items oder repariere mit dem passenden Material.'}
    </p>
  );
}

export function TradeList({ w }: { w: WindowSnapshot }) {
  const ps = playerState.value;
  const have = (id: number): number => (ps?.main ?? []).reduce((n, s) => n + (s?.id === id ? s.count : 0), 0);
  return (
    <div class="trades">
      {(w.trades ?? []).map((t, i) => {
        const ok = t.left > 0 && have(t.cost.id) >= t.cost.count;
        const cell = (s: { id: number; count: number }) => (
          <span class="slot">
            <img src={itemIcon(s.id)} alt={getItem(s.id)?.name ?? ''} title={getItem(s.id)?.name} draggable={false} />
            {s.count > 1 && <span class="count">{s.count}</span>}
          </span>
        );
        return (
          <button key={i} type="button" class={`trade ${ok ? 'ready' : ''}`} disabled={!ok} onClick={() => currentGame()?.trade(i)}>
            {cell(t.cost)}
            <span class="trade-arrow">→</span>
            {cell(t.result)}
            <span class="trade-text">
              {getItem(t.result.id)?.name}
              <small>{t.left > 0 ? `noch ${t.left}× heute` : 'heute ausverkauft'}</small>
            </span>
          </button>
        );
      })}
    </div>
  );
}
