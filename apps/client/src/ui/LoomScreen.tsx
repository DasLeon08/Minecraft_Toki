/** Webstuhl: ein Muster aus 16 × 12 Feldern malen und auf Fahne oder Schild weben. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { BLANK_DESIGN, decodeDesign, DESIGN_H, DESIGN_TEMPLATES, DESIGN_W, encodeDesign, isDesign, itemName, THREAD, weavable, YARN, YARN_NAMES } from '@blockcraft/shared';
import { currentGame } from './controller';
import { designImage, stackIcon } from './icons';
import { PixelText } from './PixelText';
import { loomAt, playerState, screen, textureVersion } from './state';

const STORE = 'bc.muster.v1';
const KEEP = 8;
const css = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;

/** Zuletzt gewebte Muster dieses Geräts. */
function mine(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(STORE) ?? '[]') as unknown;
    return Array.isArray(list) ? list.filter(isDesign).slice(0, KEEP) : [];
  } catch {
    return [];
  }
}

export function LoomScreen() {
  void textureVersion.value;
  const at = loomAt.value;
  const ps = playerState.value;
  const targets = (ps?.main ?? []).map((s, slot) => ({ s, slot })).filter(({ s }) => s && weavable(s.id));
  const [slot, setSlot] = useState<number>(() => targets.find((t) => t.slot === ps?.selected)?.slot ?? targets[0]?.slot ?? -1);
  const target = targets.find((t) => t.slot === slot) ?? targets[0] ?? null;
  const [px, setPx] = useState<Uint8Array>(() => decodeDesign(target?.s?.design));
  const [color, setColor] = useState(3);
  const [fill, setFill] = useState(false);
  const [mirror, setMirror] = useState(false);
  const [saved, setSaved] = useState(mine);
  const undo = useRef<Uint8Array[]>([]);
  const painting = useRef(false);
  const latest = useRef(px);
  latest.current = px;
  const canvas = useRef<HTMLCanvasElement>(null);

  const close = (): void => currentGame()?.closeLoom();
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (screen.value !== 'loom') return;
      if (e.code === 'KeyZ' && (e.ctrlKey || e.metaKey)) back();
      else if (e.code !== 'Escape' && e.code !== 'KeyE') return;
      else close();
      e.preventDefault();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    px.forEach((c, i) => {
      const [x, y] = [i % DESIGN_W, Math.floor(i / DESIGN_W)];
      ctx.fillStyle = css(YARN[c]);
      ctx.fillRect(x * 10, y * 10, 10, 10);
      ctx.fillStyle = 'rgba(0,0,0,0.13)';
      ctx.fillRect(x * 10 + 9, y * 10, 1, 10);
      ctx.fillRect(x * 10, y * 10 + 9, 10, 1);
    });
  }, [px]);

  const set = (next: Uint8Array): void => {
    latest.current = next;
    setPx(next);
  };
  /** Vor jedem Strich merken, damit «Zurück» ganze Striche aufhebt. */
  const mark = (): void => {
    undo.current.push(latest.current);
    if (undo.current.length > 60) undo.current.shift();
  };
  const back = (): void => {
    const old = undo.current.pop();
    if (old) set(old);
  };
  const load = (d: string): void => {
    mark();
    set(decodeDesign(d));
  };
  const cell = (e: PointerEvent): [number, number] | null => {
    const r = canvas.current!.getBoundingClientRect();
    const x = Math.floor(((e.clientX - r.left) / r.width) * DESIGN_W);
    const y = Math.floor(((e.clientY - r.top) / r.height) * DESIGN_H);
    return x >= 0 && y >= 0 && x < DESIGN_W && y < DESIGN_H ? [x, y] : null;
  };
  const dab = (x: number, y: number): void => {
    const next = latest.current.slice();
    const spots = mirror ? [[x, y], [DESIGN_W - 1 - x, y]] : [[x, y]];
    for (const [a, b] of spots) {
      const from = next[b * DESIGN_W + a];
      if (from === color) continue;
      if (!fill) {
        next[b * DESIGN_W + a] = color;
        continue;
      }
      const queue = [[a, b]];
      while (queue.length) {
        const [i, j] = queue.pop()!;
        if (i < 0 || j < 0 || i >= DESIGN_W || j >= DESIGN_H || next[j * DESIGN_W + i] !== from) continue;
        next[j * DESIGN_W + i] = color;
        queue.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]);
      }
    }
    if (next.some((c, i) => c !== latest.current[i])) set(next);
  };

  if (!at) return null;
  const design = encodeDesign(px);
  const thread = ps?.mode === 'creative' || (ps?.main ?? []).some((s) => s?.id === THREAD);
  const same = !!target && (target.s?.design ?? BLANK_DESIGN) === design;
  const why = !target ? 'Du brauchst eine Fahne oder einen Rundschild im Inventar.' : !thread ? 'Zum Weben brauchst du einen Faden.' : same ? 'Dieses Muster ist schon darauf.' : 'Weben kostet einen Faden.';
  const weave = (): void => {
    if (!target || !thread || same) return;
    currentGame()?.weave(target.slot, design);
    const list = [design, ...saved.filter((d) => d !== design)].slice(0, KEEP);
    setSaved(list);
    try {
      localStorage.setItem(STORE, JSON.stringify(list));
    } catch {
      // Ohne Speicher gibt es eben keine eigene Sammlung
    }
  };
  return (
    <div class="screen overlay">
      <div class="panel loom-panel">
        <h2 class="title">
          <PixelText text="Webstuhl" px={3} />
        </h2>
        <div class="loom-cols">
          <canvas
            ref={canvas}
            class="loom-canvas"
            width={DESIGN_W * 10}
            height={DESIGN_H * 10}
            aria-label="Malfläche"
            onPointerDown={(e) => {
              const c = cell(e);
              if (!c) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              painting.current = true;
              mark();
              dab(...c);
            }}
            onPointerMove={(e) => {
              const c = painting.current && !fill ? cell(e) : null;
              if (c) dab(...c);
            }}
            onPointerUp={() => (painting.current = false)}
            onPointerCancel={() => (painting.current = false)}
          />
          <div class="loom-side">
            <div class="loom-yarn">
              {YARN.map((c, i) => (
                <button key={i} type="button" class={i === color ? 'on' : ''} style={{ background: css(c) }} aria-label={YARN_NAMES[i]} title={YARN_NAMES[i]} onClick={() => setColor(i)} />
              ))}
            </div>
            <div class="loom-tools">
              <button type="button" class={`btn small ${fill ? 'on' : ''}`} onClick={() => setFill(!fill)}>
                Füllen
              </button>
              <button type="button" class={`btn small ${mirror ? 'on' : ''}`} onClick={() => setMirror(!mirror)}>
                Spiegeln
              </button>
              <button type="button" class="btn small" onClick={back}>
                Zurück
              </button>
              <button type="button" class="btn small" onClick={() => load(BLANK_DESIGN)}>
                Leeren
              </button>
            </div>
          </div>
        </div>
        <div class="loom-row" aria-label="Vorlagen">
          {[...saved.map((d) => ({ name: 'Eigenes Muster', design: d })), ...DESIGN_TEMPLATES].map((t, i) => (
            <button key={i} type="button" class="loom-thumb" title={t.name} aria-label={t.name} onClick={() => load(t.design)}>
              <img src={designImage(t.design)} alt="" />
            </button>
          ))}
        </div>
        <div class="loom-foot">
          <div class="loom-targets">
            {targets.map(({ s, slot: i }) => (
              <button key={i} type="button" class={`loom-target ${i === target?.slot ? 'on' : ''}`} title={itemName(s!.id)} aria-label={itemName(s!.id)} onClick={() => setSlot(i)}>
                <img src={stackIcon(s!)} alt="" />
              </button>
            ))}
          </div>
          <small>{why}</small>
          <button class="btn primary" type="button" disabled={!target || !thread || same} onClick={weave}>
            <PixelText text="Weben" px={2} />
          </button>
          <button class="btn" type="button" onClick={close}>
            <PixelText text="Fertig" px={2} />
          </button>
        </div>
      </div>
    </div>
  );
}
