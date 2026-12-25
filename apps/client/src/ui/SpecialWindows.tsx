/** Inhalte der Fenster Runentisch, Amboss und Handel. */
import { BREW_PLANTS, brewResult, EFFECTS, ELIXIRS, getItem, GLIMM_DUST, isAgent, RUNE_CRYSTAL, runeLabel, RUNES, STANDING_FROM, STANDING_NAMES, WATER_BOTTLE, type WindowSnapshot, stackName } from '@blockcraft/shared';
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

/** Ansehen im Dorf und der heutige Auftrag des Siedlers. */
export function OrderCard({ w }: { w: WindowSnapshot }) {
  const v = w.village;
  const o = w.order;
  const from = v ? STANDING_FROM[v.level] : 0;
  return (
    <div class="order-card">
      {v && (
        <div class="standing" title={v.next ? `Noch ${v.next - v.fame} Punkte bis ${STANDING_NAMES[v.level + 1]}` : 'Höchstes Ansehen erreicht'}>
          <span>
            <b>{v.name}</b> · {STANDING_NAMES[v.level]}
          </span>
          <div class="standing-bar">
            <div style={{ width: `${v.next ? Math.round(((v.fame - from) / (v.next - from)) * 100) : 100}%` }} />
          </div>
        </div>
      )}
      {o ? (
        <div class={`order ${o.state}`}>
          <span class="slot">
            <img src={itemIcon(o.icon)} alt="" draggable={false} />
            {o.count > 1 && <span class="count">{o.count}</span>}
          </span>
          <div class="order-text">
            <span>«{o.text}»</span>
            <small>
              Lohn: {o.coins} {o.coins === 1 ? 'Goldmünze' : 'Goldmünzen'} und Ansehen
              {o.state === 'laeuft' && ` · ${o.progress} von ${o.count}`}
            </small>
          </div>
          <button class="btn small primary" type="button" disabled={o.state === 'laeuft' || o.state === 'voll'} onClick={() => currentGame()?.order(o.state === 'fertig' ? 'deliver' : 'accept')}>
            {o.state === 'offen' ? 'Annehmen' : o.state === 'fertig' ? 'Abgeben' : o.state === 'voll' ? 'Schon drei Aufträge' : 'Läuft'}
          </button>
        </div>
      ) : (
        <p class="hint order-none">{v?.name === 'Stammkundschaft' ? '«Nur heute, nur hier! Morgen bin ich längst über alle Berge.»' : 'Heute habe ich keinen Auftrag mehr für dich. Schau morgen wieder vorbei!'}</p>
      )}
    </div>
  );
}

export function TradeList({ w }: { w: WindowSnapshot }) {
  const ps = playerState.value;
  const have = (id: number): number => (ps?.main ?? []).reduce((n, s) => n + (s?.id === id ? s.count : 0), 0);
  return (
    <div class={`trades ${(w.trades?.length ?? 0) > 6 ? 'many' : ''}`}>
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
              {stackName(t.result)}
              <small>{t.left > 0 ? `noch ${t.left}× heute` : 'heute ausverkauft'}</small>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Kräuterkessel: Was entsteht gerade, und welche Pflanzen wirken wie? */
export function KettleHelp({ w }: { w: WindowSnapshot }) {
  const [plant, agent] = w.slots;
  const bottle = [3, 4, 5].map((i) => w.slots[i]).find((s) => s && brewResult(s.id, plant?.id ?? null, agent?.id ?? null));
  const result = brewResult(bottle?.id ?? WATER_BOTTLE, plant?.id ?? null, agent?.id ?? null);
  if (result) return <p class="hint kettle-hint">{`Ergibt: ${getItem(result)?.name}${bottle ? '' : ' – lege noch Wasserflaschen hinein'}`}</p>;
  if (plant && agent && isAgent(agent.id)) return <p class="hint kettle-hint">Diese Zutat passt nicht zu dieser Pflanze.</p>;
  return (
    <div class="kettle-list">
      {[...BREW_PLANTS].map(([id, key]) => {
        const e = getItem(ELIXIRS[key].normal ?? 0)?.elixir;
        return (
          <span key={id} title={getItem(id)?.name}>
            <img src={itemIcon(id)} alt={getItem(id)?.name ?? ''} />
            {e && e.effect >= 0 ? EFFECTS[e.effect].name : 'Heilung'}
          </span>
        );
      })}
      <p class="hint">
        <img src={itemIcon(GLIMM_DUST[0])} alt="Glimmstaub" /> wirkt länger · <img src={itemIcon(RUNE_CRYSTAL)} alt="Runenkristall" /> wirkt stärker
      </p>
    </div>
  );
}
