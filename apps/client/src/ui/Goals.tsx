/** Ziele: Übersicht (Taste G) und Einblendung beim Erreichen. */
import { useEffect } from 'preact/hooks';
import { getItemByKey, GOALS } from '@blockcraft/shared';
import { currentGame } from './controller';
import { itemIcon } from './icons';
import { PixelText } from './PixelText';
import { goalToast, playerState, screen } from './state';

export function GoalsScreen() {
  const done = new Set(playerState.value?.goals ?? []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.code !== 'Escape' && e.code !== 'KeyG') return;
      e.preventDefault();
      if (screen.value === 'goals') currentGame()?.resume();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  return (
    <div class="screen overlay">
      <div class="panel wide">
        <h2 class="title">
          <PixelText text={`Ziele ${done.size}/${GOALS.length}`} px={3} />
        </h2>
        <div class="goals">
          {GOALS.map((g) => {
            const reached = done.has(g.id);
            const open = reached || !g.needs || done.has(g.needs);
            return (
              <div key={g.id} class={`goal ${reached ? 'done' : open ? 'open' : 'locked'}`}>
                <img src={itemIcon(getItemByKey(g.icon)?.id ?? 0)} alt="" />
                <div>
                  <b>{g.name}</b>
                  <small>{open ? g.info : `Zuerst: ${GOALS.find((x) => x.id === g.needs)?.name ?? ''}`}</small>
                </div>
              </div>
            );
          })}
        </div>
        {playerState.value?.mode === 'creative' && <p class="hint">Im Kreativmodus zählen Ziele nicht.</p>}
        <div class="row">
          <button class="btn primary" type="button" onClick={() => currentGame()?.resume()}>
            <PixelText text="Weiterspielen" px={2} />
          </button>
        </div>
      </div>
    </div>
  );
}

export function GoalToast() {
  const id = goalToast.value;
  useEffect(() => {
    if (!id) return;
    const t = setTimeout(() => (goalToast.value = null), 5000);
    return () => clearTimeout(t);
  }, [id]);
  const g = GOALS.find((x) => x.id === id);
  if (!g) return null;
  return (
    <div class="goal-toast" key={id}>
      <img src={itemIcon(getItemByKey(g.icon)?.id ?? 0)} alt="" />
      <div>
        <small>Ziel erreicht</small>
        <b>{g.name}</b>
      </div>
    </div>
  );
}
