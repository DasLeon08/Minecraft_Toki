/** Fenster für Inventar, Werktisch, Schmelze und Truhe sowie der Kreativ-Katalog. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { BREW_TICKS, CATALOG_ITEMS, getItem, maxDurability, EFFECTS, runeLabel, SMELT_TICKS, TIER_NAMES, type Slot, type WindowSnapshot } from '@blockcraft/shared';
import { effectTime } from './Effects';
import { currentGame } from './controller';
import { itemIcon } from './icons';
import { PixelText } from './PixelText';
import { RecipeBook } from './RecipeBook';
import { AnvilInfo, KettleHelp, RuneOffers, OrderCard, TradeList } from './SpecialWindows';
import { playerState, selectedSlot, textureVersion, windowState } from './state';

function Durability({ stack }: { stack: NonNullable<Slot> }) {
  const max = maxDurability(stack.id);
  if (!max || !stack.damage) return null;
  const f = 1 - stack.damage / max;
  return (
    <div class="durability">
      <div style={{ width: `${Math.max(0, f) * 100}%`, background: `hsl(${f * 120}, 80%, 50%)` }} />
    </div>
  );
}

export function ItemView({ stack }: { stack: Slot }) {
  void textureVersion.value;
  if (!stack) return null;
  const def = getItem(stack.id);
  return (
    <>
      <img class={stack.runes?.length ? 'runed' : ''} src={itemIcon(stack.id)} alt={def?.name ?? ''} draggable={false} />
      {stack.count > 1 && <span class="count">{stack.count}</span>}
      <Durability stack={stack} />
    </>
  );
}

export function tooltipFor(stack: Slot): string {
  if (!stack) return '';
  const def = getItem(stack.id);
  if (!def) return '';
  let t = def.name;
  if (def.tool && ['spitzhacke', 'schaufel', 'axt', 'schwert', 'hacke'].includes(def.tool.type)) t += ` · Stufe ${TIER_NAMES[def.tool.tier]}`;
  if (def.tool && def.tool.attack > 1) t += ` · Schaden ${def.tool.attack}`;
  if (def.armor) t += ` · Rüstung +${def.armor.points}`;
  if (def.elixir) t += def.elixir.effect < 0 ? ` · heilt ${def.elixir.level * 3} Herzen` : ` · ${EFFECTS[def.elixir.effect].info} · ${effectTime(def.elixir.ticks)}`;
  else if (def.food) t += ` · Nahrung +${def.food.hunger}`;
  const max = maxDurability(stack.id);
  if (max) t += ` · ${max - (stack.damage ?? 0)}/${max}`;
  if (stack.runes?.length) t += `\n${stack.runes.map(runeLabel).join(' · ')}`;
  return t;
}

interface SlotProps {
  index: number;
  stack: Slot;
  onHover: (i: number | null, stack: Slot) => void;
  kind?: string;
}

let dragButton: number | null = null;
const dragged = new Set<number>();
const lastClick = { index: -1, at: 0 };

export function SlotBox({ index, stack, onHover, kind }: SlotProps) {
  return (
    <div
      class={`slot ${kind ?? ''}`}
      data-slot={index}
      onMouseDown={(e) => {
        e.preventDefault();
        const button = e.button === 2 ? 1 : 0;
        dragButton = e.button;
        dragged.clear();
        dragged.add(index);
        // Doppelklick mit Item an der Maus: gleiche Items einsammeln
        const now = performance.now();
        if (button === 0 && !e.shiftKey && playerState.value?.cursor && lastClick.index === index && now - lastClick.at < 280) {
          lastClick.at = 0;
          currentGame()?.windowCollect();
          return;
        }
        lastClick.index = index;
        lastClick.at = now;
        currentGame()?.windowClick(index, button, e.shiftKey);
      }}
      onMouseEnter={() => {
        onHover(index, stack);
        // Rechts-Ziehen: je ein Item auf jeden überfahrenen Platz
        if (dragButton === 2 && !dragged.has(index) && playerState.value?.cursor) {
          dragged.add(index);
          currentGame()?.windowClick(index, 1, false);
        }
      }}
      onMouseLeave={() => onHover(null, null)}
      onContextMenu={(e) => e.preventDefault()}
    >
      <ItemView stack={stack} />
    </div>
  );
}

function Grid({ from, count, cols, slots, onHover, kind }: { from: number; count: number; cols: number; slots: Slot[]; onHover: SlotProps['onHover']; kind?: string }) {
  return (
    <div class="grid" style={{ gridTemplateColumns: `repeat(${cols}, var(--slot))` }}>
      {Array.from({ length: count }, (_, k) => (
        <SlotBox key={from + k} index={from + k} stack={slots[from + k] ?? null} onHover={onHover} kind={kind} />
      ))}
    </div>
  );
}

/** Spielerinventar: 27 Hauptplätze + Hotbar, beginnend bei `from`. */
function PlayerGrid({ from, slots, onHover }: { from: number; slots: Slot[]; onHover: SlotProps['onHover'] }) {
  return (
    <div class="player-grid">
      <Grid from={from} count={27} cols={9} slots={slots} onHover={onHover} />
      <div class="gap" />
      <Grid from={from + 27} count={9} cols={9} slots={slots} onHover={onHover} />
    </div>
  );
}

function Arrow({ progress }: { progress?: number }) {
  return (
    <div class="arrow">
      <div style={{ width: `${Math.round((progress ?? 1) * 100)}%` }} />
    </div>
  );
}

function Silhouette() {
  return (
    <div class="silhouette" aria-hidden="true">
      <div class="head" />
      <div class="body" />
      <div class="legs" />
    </div>
  );
}

function WindowBody({ w, onHover }: { w: WindowSnapshot; onHover: SlotProps['onHover'] }) {
  const s = w.slots;
  switch (w.kind) {
    case 'inventory':
      return (
        <>
          <div class="win-top">
            <Grid from={5} count={4} cols={1} slots={s} onHover={onHover} kind="armor-slot" />
            <div class="figure-col">
              <Silhouette />
              <SlotBox index={45} stack={s[45]} onHover={onHover} kind="offhand-slot" />
            </div>
            <div class="craft">
              <span class="label">Herstellen</span>
              <div class="craft-row">
                <Grid from={1} count={4} cols={2} slots={s} onHover={onHover} />
                <Arrow />
                <SlotBox index={0} stack={s[0]} onHover={onHover} kind="output" />
              </div>
            </div>
          </div>
          <PlayerGrid from={9} slots={s} onHover={onHover} />
        </>
      );
    case 'crafting':
      return (
        <>
          <div class="win-top center">
            <div class="craft-row">
              <Grid from={1} count={9} cols={3} slots={s} onHover={onHover} />
              <Arrow />
              <SlotBox index={0} stack={s[0]} onHover={onHover} kind="output big" />
            </div>
          </div>
          <PlayerGrid from={10} slots={s} onHover={onHover} />
        </>
      );
    case 'furnace': {
      const burn = w.burnMax ? (w.burn ?? 0) / w.burnMax : 0;
      return (
        <>
          <div class="win-top center">
            <div class="furnace">
              <div class="furnace-in">
                <SlotBox index={0} stack={s[0]} onHover={onHover} />
                <div class="flame">
                  <div style={{ height: `${Math.round(burn * 100)}%` }} />
                </div>
                <SlotBox index={1} stack={s[1]} onHover={onHover} kind="fuel" />
              </div>
              <Arrow progress={(w.cook ?? 0) / SMELT_TICKS} />
              <SlotBox index={2} stack={s[2]} onHover={onHover} kind="output big" />
            </div>
          </div>
          <PlayerGrid from={3} slots={s} onHover={onHover} />
        </>
      );
    }
    case 'runes':
      return (
        <>
          <div class="win-top center">
            <div class="rune-slots">
              <SlotBox index={0} stack={s[0]} onHover={onHover} kind="rune-slot" />
              <SlotBox index={1} stack={s[1]} onHover={onHover} kind="crystal-slot" />
            </div>
            <RuneOffers w={w} />
          </div>
          <PlayerGrid from={2} slots={s} onHover={onHover} />
        </>
      );
    case 'anvil':
      return (
        <>
          <div class="win-top center">
            <div class="craft-row">
              <SlotBox index={0} stack={s[0]} onHover={onHover} />
              <PixelText text="+" px={3} />
              <SlotBox index={1} stack={s[1]} onHover={onHover} />
              <Arrow />
              <SlotBox index={2} stack={s[2]} onHover={onHover} kind="output big" />
            </div>
          </div>
          <AnvilInfo w={w} />
          <PlayerGrid from={3} slots={s} onHover={onHover} />
        </>
      );
    case 'trade':
      return (
        <>
          <OrderCard w={w} />
          <TradeList w={w} />
          <PlayerGrid from={0} slots={s} onHover={onHover} />
        </>
      );
    case 'kessel': {
      const burn = w.burnMax ? (w.burn ?? 0) / w.burnMax : 0;
      return (
        <>
          <div class="win-top center">
            <div class="kettle">
              <div class="kettle-in">
                <SlotBox index={0} stack={s[0]} onHover={onHover} kind="plant-slot" />
                <SlotBox index={1} stack={s[1]} onHover={onHover} kind="agent-slot" />
              </div>
              <Arrow progress={(w.cook ?? 0) / BREW_TICKS} />
              <Grid from={3} count={3} cols={3} slots={s} onHover={onHover} kind="bottle-slot" />
              <div class="kettle-fuel">
                <div class="flame">
                  <div style={{ height: `${Math.round(burn * 100)}%` }} />
                </div>
                <SlotBox index={2} stack={s[2]} onHover={onHover} kind="fuel" />
              </div>
            </div>
          </div>
          <KettleHelp w={w} />
          <PlayerGrid from={6} slots={s} onHover={onHover} />
        </>
      );
    }
    case 'werfer':
    case 'trichter': {
      const n = w.kind === 'werfer' ? 9 : 5;
      return (
        <>
          <div class="win-top center">
            <Grid from={0} count={n} cols={w.kind === 'werfer' ? 3 : 5} slots={s} onHover={onHover} />
          </div>
          <PlayerGrid from={n} slots={s} onHover={onHover} />
        </>
      );
    }
    case 'chest':
      return (
        <>
          <Grid from={0} count={27} cols={9} slots={s} onHover={onHover} />
          <div class="gap" />
          <PlayerGrid from={27} slots={s} onHover={onHover} />
        </>
      );
  }
}

const TITLES: Record<WindowSnapshot['kind'], string> = {
  inventory: 'Inventar',
  crafting: 'Werktisch',
  furnace: 'Schmelze',
  chest: 'Truhe',
  werfer: 'Werfer',
  trichter: 'Trichter',
  kessel: 'Kräuterkessel',
  runes: 'Runentisch',
  anvil: 'Amboss',
  trade: 'Handel',
};

function CreativeCatalog({ onHover }: { onHover: (stack: Slot) => void }) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const items = CATALOG_ITEMS.filter((id) => !q || (getItem(id)?.name.toLowerCase().includes(q) ?? false));
  return (
    <div class="catalog-wrap">
      <input class="search" placeholder="Suchen …" value={query} onInput={(e) => setQuery((e.target as HTMLInputElement).value)} onKeyDown={(e) => e.key !== 'Escape' && e.stopPropagation()} />
      <div class="catalog">
        {items.map((id) => (
          <div
            key={id}
            class="slot"
            onMouseDown={(e) => {
              e.preventDefault();
              const g = currentGame();
              const def = getItem(id);
              if (!g || !def) return;
              if (playerState.value?.cursor) g.creativePick(0, 0);
              else g.creativePick(id, e.button === 2 ? 1 : def.maxStack);
            }}
            onMouseEnter={() => onHover({ id, count: 1 })}
            onMouseLeave={() => onHover(null)}
            onContextMenu={(e) => e.preventDefault()}
          >
            <ItemView stack={{ id, count: 1 }} />
          </div>
        ))}
      </div>
    </div>
  );
}

export function InventoryScreen() {
  const w = windowState.value;
  const ps = playerState.value;
  const [hover, setHover] = useState<{ index: number | null; stack: Slot }>({ index: null, stack: null });
  const [mouse, setMouse] = useState({ x: -100, y: -100 });
  const hoverRef = useRef<number | null>(null);
  hoverRef.current = hover.index;

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const g = currentGame();
      if (!g) return;
      if (e.code === 'Escape') {
        e.preventDefault();
        g.closeInventory();
        return;
      }
      const m = /^Digit([1-9])$/.exec(e.code);
      if (m && hoverRef.current !== null) g.windowSwap(hoverRef.current, Number(m[1]) - 1);
    };
    const onUp = (): void => {
      dragButton = null;
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mouseup', onUp);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mouseup', onUp);
    };
  }, []);

  if (!w || !ps) return null;
  const creative = ps.mode === 'creative' && w.kind === 'inventory';
  return (
    <div
      class="screen overlay"
      onMouseMove={(e) => setMouse({ x: e.clientX, y: e.clientY })}
      onMouseDown={(e) => {
        // Klick ausserhalb des Fensters: Cursor-Item zurücklegen bzw. Fenster schliessen
        if (e.target === e.currentTarget) currentGame()?.closeInventory();
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div class={`panel window win-${w.kind} ${creative ? 'creative' : ''}`}>
        <h2 class="title">
          <PixelText text={creative ? 'Kreativ-Inventar' : (w.title ?? TITLES[w.kind])} px={3} />
        </h2>
        {creative ? (
          <>
            <CreativeCatalog onHover={(stack) => setHover({ index: null, stack })} />
            <p class="hint">Klick: Stapel nehmen · Rechtsklick: einzeln · Item auf den Katalog legen löscht es</p>
            <PlayerGrid from={9} slots={w.slots} onHover={(index, stack) => setHover({ index, stack })} />
          </>
        ) : (
          <div class="win-cols">
            <div>
              <WindowBody w={w} onHover={(index, stack) => setHover({ index, stack })} />
            </div>
            {(w.kind === 'inventory' || w.kind === 'crafting') && <RecipeBook size={w.kind === 'crafting' ? 3 : 2} onHover={(stack) => setHover({ index: null, stack })} />}
          </div>
        )}
        <p class="hint">Shift-Klick verschiebt · Rechtsklick halbiert · Zahlentasten tauschen mit der Hotbar · Esc oder Inventar-Taste schliesst</p>
      </div>
      {ps.cursor && (
        <div class="cursor-item" style={{ left: `${mouse.x - 22}px`, top: `${mouse.y - 22}px` }}>
          <div class="slot ghost">
            <ItemView stack={ps.cursor} />
          </div>
        </div>
      )}
      {!ps.cursor && hover.stack && (
        <div class="tooltip" style={{ left: `${mouse.x + 16}px`, top: `${mouse.y + 12}px` }}>
          {tooltipFor(hover.stack)}
        </div>
      )}
    </div>
  );
}

/** Hotbar aus dem Spielerinventar (Plätze 0–8), links daneben die Nebenhand. */
export function Hotbar() {
  void textureVersion.value;
  const ps = playerState.value;
  const sel = selectedSlot.value;
  const slots = ps?.main.slice(0, 9) ?? Array<Slot>(9).fill(null);
  const held = slots[sel];
  return (
    <div class="hotbar">
      {ps?.offhand && (
        <div class="slot offhand">
          <ItemView stack={ps.offhand} />
        </div>
      )}
      {slots.map((stack, i) => (
        <div key={i} class={`slot ${i === sel ? 'active' : ''}`} onClick={() => currentGame()?.selectSlot(i)}>
          <ItemView stack={stack} />
          <span class="num">{i + 1}</span>
        </div>
      ))}
      {held && (
        <div class="held-name" key={`${sel}-${held.id}`}>
          {getItem(held.id)?.name}
        </div>
      )}
    </div>
  );
}
