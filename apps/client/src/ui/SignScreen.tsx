/** Eingabefenster für Schrifttafeln. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { SIGN_CHARS, SIGN_LINES } from '@blockcraft/shared';
import { currentGame } from './controller';
import { PixelText } from './PixelText';
import { screen, signEdit } from './state';

export function SignScreen() {
  const edit = signEdit.value;
  const [lines, setLines] = useState<string[]>(() => Array.from({ length: SIGN_LINES }, (_, i) => edit?.lines[i] ?? ''));
  const box = useRef<HTMLDivElement>(null);
  const latest = useRef(lines);
  latest.current = lines;
  const done = (): void => currentGame()?.finishSign(latest.current);
  useEffect(() => {
    box.current?.querySelector('input')?.focus();
    // Kein «E» oder «Esc» darf den Text verlieren
    const onKey = (e: KeyboardEvent): void => {
      if (e.code !== 'Escape' || screen.value !== 'sign') return;
      e.preventDefault();
      done();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  if (!edit) return null;
  return (
    <div class="screen overlay">
      <div class="panel sign-panel">
        <h2 class="title">
          <PixelText text="Schrifttafel" px={3} />
        </h2>
        <div class="sign-board" ref={box}>
          {lines.map((l, i) => (
            <input
              key={i}
              value={l}
              maxLength={SIGN_CHARS}
              aria-label={`Zeile ${i + 1}`}
              onInput={(e) => {
                const v = (e.target as HTMLInputElement).value;
                setLines((old) => old.map((o, k) => (k === i ? v : o)));
              }}
              onKeyDown={(e) => {
                e.stopPropagation();
                const inputs = box.current!.querySelectorAll('input');
                if (e.key === 'Escape' || (e.key === 'Enter' && i === SIGN_LINES - 1)) done();
                else if (e.key === 'Enter' || e.key === 'ArrowDown') inputs[Math.min(SIGN_LINES - 1, i + 1)].focus();
                else if (e.key === 'ArrowUp') inputs[Math.max(0, i - 1)].focus();
              }}
            />
          ))}
        </div>
        <div class="row">
          <button class="btn primary" type="button" onClick={done}>
            <PixelText text="Fertig" px={2} />
          </button>
        </div>
      </div>
    </div>
  );
}
