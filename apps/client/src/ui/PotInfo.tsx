/** Kleine Tafel über der Kochstelle: Was ist drin, brennt das Feuer, wie lange noch? */
import { cookMeal, dishItem, EFFECTS, getItem } from '@blockcraft/shared';
import { effectTime } from './Effects';
import { itemIcon } from './icons';
import { potInfo, textureVersion } from './state';

export function PotInfo() {
  void textureVersion.value;
  const p = potInfo.value;
  if (!p) return null;
  const meal = p.items.length ? cookMeal(p.items) : null;
  return (
    <div class="pot-info">
      {p.ready && meal ? (
        <>
          <img class="big" src={itemIcon(dishItem(meal.dish))} alt="" />
          <span>
            <b>
              {getItem(dishItem(meal.dish))?.name} · noch {meal.portions - p.served}
            </b>
            <small>mit einer Schale schöpfen</small>
          </span>
        </>
      ) : p.items.length ? (
        <>
          <span class="codex-icons">
            {p.items.map((id, i) => (
              <img key={i} src={itemIcon(id)} alt={getItem(id)?.name ?? ''} />
            ))}
          </span>
          <small>{p.burning ? `köchelt noch ${p.left} s` : 'Das Feuer ist aus: Holz oder Kohle nachlegen'}</small>
        </>
      ) : (
        <small>{p.burning ? 'Der Topf ist leer: Zutaten hineinwerfen' : 'Holz oder Kohle ins Feuer, Zutaten in den Topf'}</small>
      )}
    </div>
  );
}

/** Sättigung und Wirkung eines Gerichts für die Beschreibung. */
export function mealText(m: { hunger: number; effect: number; ticks: number }): string {
  const e = m.effect >= 0 ? EFFECTS[m.effect] : undefined;
  return `${m.hunger ? ` · Nahrung +${m.hunger}` : ''}${e && m.ticks ? ` · ${e.info} · ${effectTime(m.ticks)}` : ''}`;
}
