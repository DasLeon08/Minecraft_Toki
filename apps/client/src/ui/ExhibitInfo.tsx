/** Schildchen unter dem Fadenkreuz: Was ist hier ausgestellt? */
import { itemName, runeLabel } from '@blockcraft/shared';
import { stackIcon } from './icons';
import { exhibitInfo, textureVersion } from './state';

export function ExhibitInfo() {
  void textureVersion.value;
  const e = exhibitInfo.value;
  if (!e) return null;
  const only = e.items.length === 1 ? e.items[0] : null;
  return (
    <div class="pot-info exhibit-info">
      {only ? (
        <>
          <img class="big" src={stackIcon(only)} alt="" />
          <span>
            <b>{itemName(only.id)}</b>
            {!!only.runes?.length && <small>{only.runes.map(runeLabel).join(' · ')}</small>}
            {e.note && <small>{e.note}</small>}
          </span>
        </>
      ) : (
        <span class="codex-icons">
          {e.items.map((s, i) => (
            <img key={i} src={stackIcon(s)} alt={itemName(s.id)} />
          ))}
        </span>
      )}
    </div>
  );
}
