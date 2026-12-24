/** Naturkundebuch (Taste N): Kapitel, Einträge und Einblendung neuer Entdeckungen. */
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  blockDrops,
  BREW_PLANTS,
  CHAPTERS,
  chapterName,
  codexEntry,
  codexFor,
  codexReward,
  defs,
  fishDef,
  getBlock,
  getItem,
  getItemByKey,
  knows,
  lootOf,
  MOBS,
  RECIPES,
  smeltResult,
  steps,
  TOOLS,
  type ChapterId,
  type CodexEntry,
} from '@blockcraft/shared';
import { currentGame } from './controller';
import { itemIcon } from './icons';
import { PixelText } from './PixelText';
import { drawPortrait } from './portrait';
import { skyIcon } from './skyIcons';
import { catchToast, chapterToast, codex, fishRecords, foundToasts, screen, textureVersion } from './state';

const firstBlock = (e: CodexEntry): number => defs.find((d) => d?.key === `bc:${e.blocks?.[0]}`)?.id ?? 0;
/** Bild eines Eintrags als Item-ID (Kreaturen haben eigene Bilder). */
const iconOf = (e: CodexEntry): number => (e.icon ? (getItemByKey(e.icon)?.id ?? 0) : (getBlock(firstBlock(e)).item ?? firstBlock(e)));
const imageOf = (e: CodexEntry): string => (e.sky ? skyIcon(e.sky) : itemIcon(iconOf(e)));

/** Schräg von vorn, die Nase zeigt nach links unten. */
const FRONT = Math.PI - 0.65;

function Portrait({ entry, size, alive, known }: { entry: CodexEntry; size: number; alive?: boolean; known: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const turn = useRef(FRONT);
  const drag = useRef<number | null>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    if (!alive || !known) {
      drawPortrait(c, entry.mob!, FRONT, 0.4, !known);
      return;
    }
    let raf = 0;
    let last = 0;
    const loop = (now: number): void => {
      raf = requestAnimationFrame(loop);
      if (now - last < 48) return;
      last = now;
      if (drag.current === null) turn.current += 0.012;
      drawPortrait(c, entry.mob!, turn.current, now / 1000);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [entry.id, alive, known]);
  return (
    <canvas
      ref={ref}
      width={size * 2}
      height={size * 2}
      class={`portrait ${alive && known ? 'alive' : ''}`}
      style={{ width: `${size}px`, height: `${size}px` }}
      aria-label={known ? entry.name : 'Unbekannt'}
      onPointerDown={(e) => {
        if (!alive) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = e.clientX;
      }}
      onPointerMove={(e) => {
        if (drag.current === null) return;
        turn.current += (e.clientX - drag.current) * 0.02;
        drag.current = e.clientX;
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
    />
  );
}

function Icons({ ids, label }: { ids: number[]; label: string }) {
  if (!ids.length) return null;
  return (
    <div class="codex-row">
      <span>{label}</span>
      <div class="codex-icons">
        {ids.slice(0, 9).map((id) => (
          <img key={id} src={itemIcon(id)} alt={getItem(id)?.name ?? ''} title={getItem(id)?.name} />
        ))}
      </div>
    </div>
  );
}

const TOOL_NAMES: Record<string, string> = { spitzhacke: 'Spitzhacke', schaufel: 'Schaufel', axt: 'Axt', schere: 'Schere' };
const TIERS = ['', 'ab Stein', 'ab Eisen', 'ab Lumit'];

function MobFacts({ entry, close }: { entry: CodexEntry; close: boolean }) {
  const def = MOBS[entry.mob!];
  if (!close) return <p class="hint">Füttere es, handle mit ihm oder miss dich mit ihm, um mehr zu erfahren.</p>;
  return (
    <div class="codex-facts">
      <div class="codex-row">
        <span>Leben</span>
        <b>{def.health / 2} Herzen</b>
      </div>
      <div class="codex-row">
        <span>Art</span>
        <b>{def.hostile ? 'greift an' : def.attack > 0 ? 'wehrt sich' : 'friedlich'}</b>
      </div>
      <Icons ids={def.food} label="Mag" />
      <Icons ids={lootOf(def.loot)} label="Hinterlässt" />
    </div>
  );
}

function BlockFacts({ entry }: { entry: CodexEntry }) {
  const id = firstBlock(entry);
  const def = getBlock(id);
  // Reifste Form fragen: Feldfrüchte geben erst dann etwas her
  const ripe = [...defs].reverse().find((d) => d?.key.split('#')[0] === def.key)?.id ?? id;
  const drops = lootOf((rand) => blockDrops(ripe, TOOLS.spitzhacke[3], rand));
  const molten = [...new Set(drops.map((d) => smeltResult(d)?.id).filter((d): d is number => d !== undefined))];
  const parts = new Set([id, def.item ?? id, ...drops, ...molten]);
  const uses = [...new Set(RECIPES.filter((r) => (r.type === 'shaped' ? Object.values(r.keys) : r.ingredients).some((alt) => alt.some((i) => parts.has(i)))).map((r) => r.result.id))].filter((i) => !parts.has(i));
  const brew = [...parts].map((i) => BREW_PLANTS.get(i)).find(Boolean);
  return (
    <div class="codex-facts">
      {def.tool && TOOL_NAMES[def.tool] && (
        <div class="codex-row">
          <span>Werkzeug</span>
          <b>
            {TOOL_NAMES[def.tool]} {TIERS[Math.max(0, def.harvestTier)] ?? ''}
          </b>
        </div>
      )}
      <Icons ids={drops} label="Ergibt" />
      <Icons ids={molten} label="In der Schmelze" />
      <Icons ids={uses} label="Daraus entsteht" />
      {brew && (
        <div class="codex-row">
          <span>Im Kräuterkessel</span>
          <b>{getItemByKey(`elixier_${brew}`)?.name}</b>
        </div>
      )}
    </div>
  );
}

function FishFacts({ entry }: { entry: CodexEntry }) {
  const f = fishDef(entry.fish!)!;
  const best = fishRecords.value[f.id];
  return (
    <div class="codex-facts">
      <div class="codex-row">
        <span>Ort</span>
        <b>{f.where}</b>
      </div>
      <div class="codex-row">
        <span>Beisst</span>
        <b>{f.when}</b>
      </div>
      <div class="codex-row">
        <span>Grösse</span>
        <b>
          {f.size[0]} bis {f.size[1]} cm
        </b>
      </div>
      <div class="codex-row">
        <span>Dein Rekord</span>
        <b>{best ? `${best} cm` : 'noch keiner'}</b>
      </div>
    </div>
  );
}

function Detail({ entry }: { entry: CodexEntry }) {
  void textureVersion.value;
  const known = codex.value.has(entry.id);
  return (
    <div class="codex-detail">
      {entry.mob !== undefined ? <Portrait key={entry.id} entry={entry} size={168} alive known={known} /> : <img class={`codex-big ${known ? '' : 'unknown'}`} src={imageOf(entry)} alt="" />}
      <div class="codex-text">
        <h3>{known ? entry.name : '???'}</h3>
        <p>{known ? entry.text : entry.hint}</p>
        {known && entry.mob !== undefined && <MobFacts entry={entry} close={codex.value.has(knows(entry.id))} />}
        {known && entry.blocks && <BlockFacts entry={entry} />}
        {known && entry.fish && <FishFacts entry={entry} />}
      </div>
    </div>
  );
}

/** Nächste Belohnung eines Kapitels. */
function NextReward({ chapter, have, total }: { chapter: ChapterId; have: number; total: number }) {
  const all = steps(total);
  const step = all.findIndex((n) => have < n);
  if (step < 0) return <p class="hint">Kapitel vollständig. Grossartig!</p>;
  const r = codexReward(chapter, step);
  return (
    <p class="hint codex-next">
      Noch {all[step] - have} bis zur nächsten Belohnung:
      {r.items.map((s) => (
        <span key={s.id}>
          <img src={itemIcon(s.id)} alt={getItem(s.id)?.name ?? ''} title={getItem(s.id)?.name} />
          {s.count}
        </span>
      ))}
      <span>{r.xp} Erfahrung</span>
    </p>
  );
}

export function CodexScreen() {
  const [chapter, setChapter] = useState<ChapterId>('kreaturen');
  const [picked, setPicked] = useState<string | null>(null);
  const version = currentGame()?.generatorVersion ?? 99;
  const known = codex.value;
  const all = codexFor(version);
  const list = all.filter((e) => e.chapter === chapter);
  const found = (c: ChapterId): number => all.filter((e) => e.chapter === c && known.has(e.id)).length;
  const entry = list.find((e) => e.id === picked) ?? list.find((e) => known.has(e.id)) ?? list[0];
  const info = CHAPTERS.find((c) => c.id === chapter)!;
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.code !== 'Escape' && e.code !== 'KeyN') return;
      e.preventDefault();
      if (screen.value === 'book') currentGame()?.resume();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  return (
    <div class="screen overlay">
      <div class="panel wide codex">
        <h2 class="title">
          <PixelText text="Naturkundebuch" px={3} />
          <PixelText text={`${all.filter((e) => known.has(e.id)).length}/${all.length}`} px={2} class="codex-sum" />
        </h2>
        <div class="codex-tabs" role="tablist">
          {CHAPTERS.map((c) => {
            const total = all.filter((e) => e.chapter === c.id).length;
            return (
              <button key={c.id} type="button" role="tab" aria-selected={c.id === chapter} class={`codex-tab ${c.id === chapter ? 'active' : ''}`} onClick={() => (setChapter(c.id), setPicked(null))}>
                <img src={itemIcon(getItemByKey(c.icon)?.id ?? 0)} alt="" />
                <span>{c.name}</span>
                <i style={{ width: `${(found(c.id) / Math.max(1, total)) * 100}%` }} />
              </button>
            );
          })}
        </div>
        <div class="codex-pages">
          <div class="codex-grid">
            {list.map((e) => {
              const has = known.has(e.id);
              return (
                <button key={e.id} type="button" class={`codex-card ${has ? '' : 'unknown'} ${entry?.id === e.id ? 'active' : ''}`} title={has ? e.name : '???'} onClick={() => setPicked(e.id)}>
                  {e.mob !== undefined ? <Portrait entry={e} size={48} known={has} /> : <img src={imageOf(e)} alt="" />}
                  {has && known.has(knows(e.id)) && <b class="star" title="Gut bekannt" />}
                </button>
              );
            })}
          </div>
          {entry && <Detail entry={entry} />}
        </div>
        {known.size < 3 ? <p class="hint">{info.intro}</p> : <NextReward chapter={chapter} have={found(chapter)} total={list.length} />}
        <div class="row">
          <button class="btn primary" type="button" onClick={() => currentGame()?.resume()}>
            <PixelText text="Weiterspielen" px={2} />
          </button>
        </div>
      </div>
    </div>
  );
}

/** Fang an der Angel: Art, Grösse und ob es ein Rekord ist. */
export function CatchToast() {
  const c = catchToast.value;
  useEffect(() => {
    if (!c) return;
    const t = setTimeout(() => (catchToast.value = null), 4200);
    return () => clearTimeout(t);
  }, [c]);
  const f = c && fishDef(c.fish);
  if (!c || !f) return null;
  return (
    <div class={`catch-toast ${c.best && !c.first ? 'best' : ''}`} key={c.at}>
      <img src={itemIcon(f.item)} alt="" />
      <span>
        <b>{codexEntry(`f:${f.id}`)?.name}</b>
        <small>
          {c.cm} cm{c.first ? ' · dein erster!' : c.best ? ' · neuer Rekord!' : ` · Rekord ${fishRecords.value[f.id]} cm`}
        </small>
      </span>
    </div>
  );
}

/** Neue Entdeckungen: klein am Rand, volle Kapitel gross. */
export function CodexToasts() {
  const list = foundToasts.value;
  const done = chapterToast.value;
  const playing = screen.value === 'playing';
  useEffect(() => {
    if (!list.length) return;
    const t = setTimeout(() => (foundToasts.value = foundToasts.value.slice(1)), 3600);
    return () => clearTimeout(t);
  }, [list]);
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => (chapterToast.value = null), 6000);
    return () => clearTimeout(t);
  }, [done]);
  return (
    <>
      <div class={`found-toasts ${done ? 'below' : ''}`}>
        {(playing ? list.slice(0, 3) : []).map((id) => {
          const e = codexEntry(id);
          if (!e) return null;
          return (
            <div class="found-toast" key={id}>
              {e.mob !== undefined ? <Portrait entry={e} size={30} known /> : <img src={imageOf(e)} alt="" />}
              <span>
                <small>Neu im Buch</small>
                {e.name}
              </span>
            </div>
          );
        })}
      </div>
      {done && (
        <div class="goal-toast chapter-toast" key={`${done.chapter}${done.step}`}>
          <img src={itemIcon(getItemByKey('buch')?.id ?? 0)} alt="" />
          <div>
            <small>{done.step === 2 ? 'Kapitel vollständig' : 'Naturkundebuch'}</small>
            <b>{done.step === 2 ? chapterName(done.chapter) : `${chapterName(done.chapter)}: ${done.step === 0 ? 'ein Drittel' : 'zwei Drittel'} entdeckt`}</b>
            <span class="codex-next">
              {codexReward(done.chapter, done.step).items.map((s) => (
                <span key={s.id}>
                  <img src={itemIcon(s.id)} alt="" />
                  {s.count}
                </span>
              ))}
            </span>
          </div>
        </div>
      )}
    </>
  );
}
