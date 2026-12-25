/** Stanzfenster: eine Melodie aus 64 Schritten in eine Notenrolle setzen und vorher anhören. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { decodeTune, encodeTune, NOTE_ROLL, ROW_NAMES, TEMPO_NAMES, TUNE_BAR, TUNE_BARS, TUNE_ROWS, tuneIsEmpty, tuneName, VOICES, type Tune } from '@blockcraft/shared';
import { currentGame } from './controller';
import { PixelText } from './PixelText';
import { byInput, playerState, punchSlot, screen } from './state';

const CW = 24;
const CH = 18;
const LEFT = 30;
const INK = ['', '#f2b544', '#5ab0ff', '#e86a5a'];

export function PunchScreen() {
  const slot = punchSlot.value;
  const stack = playerState.value?.main[slot] ?? null;
  const [tune, setTune] = useState<Tune>(() => decodeTune(stack?.tune));
  const [voice, setVoice] = useState(1);
  const [page, setPage] = useState(0);
  const [head, setHead] = useState(-1);
  const canvas = useRef<HTMLCanvasElement>(null);
  const undo = useRef<Tune[]>([]);
  const stroke = useRef<{ value: number; last: number } | null>(null);
  const latest = useRef(tune);
  latest.current = tune;
  const pageRef = useRef(page);
  pageRef.current = page;

  const game = currentGame();
  const close = (): void => {
    game?.previewTune(null);
    game?.closePunch();
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (screen.value !== 'punch') return;
      if (e.code === 'KeyZ' && (e.ctrlKey || e.metaKey)) back();
      else if (e.code === 'Space') toggle();
      else if (e.code === 'Escape' || e.code === 'KeyE') close();
      else return;
      e.preventDefault();
    };
    document.addEventListener('keydown', onKey);
    // Zeiger beim Vorhören; blättert von selbst zum gespielten Takt
    let raf = 0;
    const loop = (): void => {
      const s = game?.previewStep() ?? -1;
      setHead(s);
      if (s >= 0 && Math.floor(s / TUNE_BAR) !== pageRef.current && s < TUNE_BAR * TUNE_BARS) setPage(Math.floor(s / TUNE_BAR));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      document.removeEventListener('keydown', onKey);
      cancelAnimationFrame(raf);
      game?.previewTune(null);
    };
  }, []);

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#e9dbb2';
    ctx.fillRect(0, 0, LEFT + CW * TUNE_BAR, CH * TUNE_ROWS);
    ctx.font = 'bold 11px Inter, system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    for (let r = 0; r < TUNE_ROWS; r++) {
      const y = (TUNE_ROWS - 1 - r) * CH;
      if (r % 7 === 0) {
        ctx.fillStyle = 'rgba(120, 84, 40, 0.16)';
        ctx.fillRect(LEFT, y, CW * TUNE_BAR, CH);
      }
      ctx.fillStyle = '#5a4022';
      ctx.fillText(ROW_NAMES[r], 8, y + CH / 2 + 1);
      ctx.fillStyle = 'rgba(90, 64, 34, 0.22)';
      ctx.fillRect(LEFT, y + CH - 1, CW * TUNE_BAR, 1);
    }
    for (let i = 0; i < TUNE_BAR; i++) {
      ctx.fillStyle = i % 4 === 0 ? 'rgba(90, 64, 34, 0.6)' : 'rgba(90, 64, 34, 0.2)';
      ctx.fillRect(LEFT + i * CW, 0, i % 4 === 0 ? 2 : 1, CH * TUNE_ROWS);
    }
    if (head >= 0 && Math.floor(head / TUNE_BAR) === page) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.fillRect(LEFT + (head % TUNE_BAR) * CW, 0, CW, CH * TUNE_ROWS);
    }
    for (let i = 0; i < TUNE_BAR; i++)
      for (let r = 0; r < TUNE_ROWS; r++) {
        const v = tune.cells[(page * TUNE_BAR + i) * TUNE_ROWS + r];
        if (!v) continue;
        const [x, y] = [LEFT + i * CW + 3, (TUNE_ROWS - 1 - r) * CH + 3];
        ctx.fillStyle = '#2b1c0e';
        ctx.fillRect(x, y, CW - 5, CH - 6);
        ctx.fillStyle = INK[v];
        ctx.fillRect(x + 2, y + 2, CW - 9, CH - 10);
      }
    if (page >= tune.bars) {
      ctx.fillStyle = 'rgba(30, 24, 16, 0.45)';
      ctx.fillRect(LEFT, 0, CW * TUNE_BAR, CH * TUNE_ROWS);
    }
  }, [tune, page, head]);

  const mark = (): void => {
    undo.current.push(latest.current);
    if (undo.current.length > 60) undo.current.shift();
  };
  const apply = (next: Tune): void => {
    latest.current = next;
    setTune(next);
  };
  const back = (): void => {
    const old = undo.current.pop();
    if (old) apply(old);
  };
  const cellAt = (e: PointerEvent): number => {
    const r = canvas.current!.getBoundingClientRect();
    const x = Math.floor((((e.clientX - r.left) / r.width) * (LEFT + CW * TUNE_BAR) - LEFT) / CW);
    const y = Math.floor(((e.clientY - r.top) / r.height) * TUNE_ROWS);
    return x >= 0 && y >= 0 && x < TUNE_BAR && y < TUNE_ROWS ? (pageRef.current * TUNE_BAR + x) * TUNE_ROWS + (TUNE_ROWS - 1 - y) : -1;
  };
  const dab = (cell: number): void => {
    const s = stroke.current;
    if (!s || cell < 0 || cell === s.last) return;
    s.last = cell;
    if (latest.current.cells[cell] === s.value) return;
    const cells = latest.current.cells.slice();
    cells[cell] = s.value;
    if (s.value) game?.ping(s.value, cell % TUNE_ROWS);
    // Wer hinter dem Ende stanzt, verlängert die Melodie
    const bars = s.value ? Math.max(latest.current.bars, Math.floor(cell / TUNE_ROWS / TUNE_BAR) + 1) : latest.current.bars;
    apply({ ...latest.current, cells, bars });
  };
  function toggle(): void {
    if ((game?.previewStep() ?? -1) >= 0) game?.previewTune(null);
    else game?.previewTune(latest.current);
  }
  const copyBar = (): void => {
    if (page + 1 >= TUNE_BARS) return;
    mark();
    const cells = tune.cells.slice();
    const n = TUNE_BAR * TUNE_ROWS;
    cells.set(tune.cells.subarray(page * n, (page + 1) * n), (page + 1) * n);
    apply({ ...tune, cells, bars: Math.max(tune.bars, page + 2) });
    setPage(page + 1);
  };

  if (!stack || stack.id !== NOTE_ROLL) return null;
  const text = encodeTune(tune);
  const same = (stack.tune ?? '') === text || (!stack.tune && tuneIsEmpty(tune));
  const punch = (): void => {
    if (!same) game?.punch(slot, text);
  };
  return (
    <div class="screen overlay">
      <div class="panel punch-panel">
        <h2 class="title">
          <PixelText text="Notenrolle" px={3} />
        </h2>
        <div class="punch-tools">
          {VOICES.map((n, i) => (
            <button key={n} type="button" class={`btn small ${voice === i + 1 ? 'on' : ''}`} onClick={() => setVoice(i + 1)}>
              <i style={{ background: INK[i + 1] }} />
              {n}
            </button>
          ))}
          <button
            type="button"
            class="btn small"
            aria-label="Tempo"
            onClick={() => {
              mark();
              apply({ ...tune, tempo: (tune.tempo + 1) % TEMPO_NAMES.length });
            }}
          >
            {TEMPO_NAMES[tune.tempo]}
          </button>
        </div>
        <canvas
          ref={canvas}
          class="punch-canvas"
          width={LEFT + CW * TUNE_BAR}
          height={CH * TUNE_ROWS}
          aria-label="Notenrolle"
          onPointerDown={(e) => {
            const c = cellAt(e);
            if (c < 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            mark();
            // Auf ein Loch derselben Stimme: zukleben, sonst stanzen
            stroke.current = { value: latest.current.cells[c] === voice ? 0 : voice, last: -1 };
            dab(c);
          }}
          onPointerMove={(e) => stroke.current && dab(cellAt(e))}
          onPointerUp={() => (stroke.current = null)}
          onPointerCancel={() => (stroke.current = null)}
        />
        <div class="punch-tools">
          {Array.from({ length: TUNE_BARS }, (_, i) => (
            <button key={i} type="button" class={`btn small ${page === i ? 'on' : ''} ${i >= tune.bars ? 'dim' : ''}`} aria-label={`Takt ${i + 1}`} onClick={() => setPage(i)}>
              {i + 1}
            </button>
          ))}
          <button
            type="button"
            class="btn small"
            title="Melodie endet nach diesem Takt"
            onClick={() => {
              mark();
              apply({ ...tune, bars: page + 1 });
            }}
          >
            Ende hier
          </button>
          <button type="button" class="btn small" disabled={page + 1 >= TUNE_BARS} title="Diesen Takt in den nächsten kopieren" onClick={copyBar}>
            Weiterkopieren
          </button>
          <button type="button" class="btn small" onClick={back}>
            Zurück
          </button>
          <button
            type="button"
            class="btn small"
            onClick={() => {
              mark();
              apply({ ...tune, cells: new Uint8Array(tune.cells.length) });
            }}
          >
            Leeren
          </button>
        </div>
        <div class="loom-foot">
          <small>{same ? (stack.tune ? tuneName(stack.tune) : byInput('Klick auf das Papier, um ein Loch zu stanzen.', 'Tipp auf das Papier, um ein Loch zu stanzen.')) : 'Noch nicht gestanzt'}</small>
          <button class="btn" type="button" onClick={toggle}>
            <PixelText text={head >= 0 ? 'Halt' : 'Hören'} px={2} />
          </button>
          <button class="btn primary" type="button" disabled={same} onClick={punch}>
            <PixelText text="Stanzen" px={2} />
          </button>
          <button class="btn" type="button" onClick={close}>
            <PixelText text="Fertig" px={2} />
          </button>
        </div>
      </div>
    </div>
  );
}
