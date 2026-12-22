/** Anzeige der aktiven Elixiere oben rechts. */
import { useEffect, useState } from 'preact/hooks';
import { EFFECTS } from '@blockcraft/shared';
import { playerState } from './state';

export function effectTime(ticks: number): string {
  const s = Math.max(0, Math.ceil(ticks / 20));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function EffectList() {
  const ps = playerState.value;
  const [since, setSince] = useState(0);
  // Zwischen zwei Meldungen der Simulation selbst herunterzählen
  useEffect(() => {
    setSince(0);
    if (!ps?.effects.length) return;
    const t = setInterval(() => setSince((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [ps]);
  if (!ps?.effects.length) return null;
  return (
    <div class="effects">
      {ps.effects.map(([id, level, ticks]) => {
        const e = EFFECTS[id];
        return (
          <div key={id} class={`effect ${ticks - since * 20 < 200 ? 'ending' : ''}`}>
            <i style={{ background: `#${e.color.toString(16).padStart(6, '0')}` }} />
            <b>{e.name}{level > 1 ? ' II' : ''}</b>
            <small>{effectTime(ticks - since * 20)}</small>
          </div>
        );
      })}
    </div>
  );
}
