/** Steuerung mit den Fingern: Spielfeld zum Umschauen und Handeln, Steuerknüppel und Knöpfe. */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Game } from '../game/Game';
import type { Action } from '../input/keybindings';
import { stickValue, TouchGestures } from '../input/touch';
import { settings } from '../settings';
import { currentGame } from './controller';
import { PixelIcon, type IconName } from './PixelIcon';
import { playerState, pointerLocked, roomInfo, screen, touchInfo, touchMode } from './state';

export function TouchControls() {
  const g = currentGame();
  if (!touchMode.value || !g || screen.value !== 'playing' || !pointerLocked.value || playerState.value?.sleeping) return null;
  const s = settings.value;
  return (
    <div class={`touch ${s.touchLeft ? 'mirrored' : ''}`} style={{ '--ts': s.touchScale / 100 }}>
      <LookPad g={g} />
      <StickPad g={g} />
      <ActionPad g={g} />
      <div class="touch-top">
        <TapButton icon="pause" label="Pause" onTap={() => g.pause()} />
        <TapButton icon="karte" label="Karte" onTap={() => g.openMap()} />
        <TapButton icon="buch" label="Naturkundebuch" onTap={() => g.openScreen('book')} />
        {roomInfo.value && <TapButton icon="chat" label="Chat" onTap={() => g.openChat()} />}
      </div>
    </div>
  );
}

const capture = (e: PointerEvent): void => {
  // Verhindert die nachgeahmten Mausereignisse und dass der Finger beim Verlassen verloren geht
  e.preventDefault();
  try {
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  } catch {
    // Zeiger schon wieder weg
  }
};

/** Das ganze Bild: ziehen schaut um, tippen benutzt, halten baut ab. */
function LookPad({ g }: { g: Game }) {
  const ref = useRef<HTMLDivElement>(null);
  const gestures = useRef<TouchGestures | null>(null);
  useEffect(() => {
    const inp = g.input;
    const pad = new TouchGestures(
      {
        look: (dx, dy) => {
          inp.mouseDX += dx;
          inp.mouseDY += dy;
        },
        tap: (x, y) => {
          inp.aim = { x, y };
          inp.tapped = true;
        },
        hold: (on, x, y) => {
          const button = g.player.holdButton();
          if (on) {
            inp.aim = { x, y };
            inp.aimHeld = true;
            inp.buttons.add(button);
            inp.clicked.add(button);
            navigator.vibrate?.(8);
          } else {
            inp.aimHeld = false;
            inp.buttons.clear();
          }
        },
        aim: (x, y) => {
          inp.aim = { x, y };
        },
      },
      (x, y) => {
        const r = ref.current!.getBoundingClientRect();
        return { x: ((x - r.left) / Math.max(1, r.width)) * 2 - 1, y: 1 - ((y - r.top) / Math.max(1, r.height)) * 2 };
      },
    );
    gestures.current = pad;
    inp.onUpdate = () => pad.update(performance.now());
    return () => {
      inp.onUpdate = null;
      pad.reset();
    };
  }, [g]);
  const up = (e: PointerEvent, cancelled: boolean): void => gestures.current?.end(e.pointerId, cancelled, e.timeStamp);
  return (
    <div
      ref={ref}
      class="touch-look"
      onPointerDown={(e) => {
        capture(e);
        gestures.current?.start(e.pointerId, e.clientX, e.clientY, e.timeStamp);
      }}
      onPointerMove={(e) => gestures.current?.move(e.pointerId, e.clientX, e.clientY)}
      onPointerUp={(e) => up(e, false)}
      onPointerCancel={(e) => up(e, true)}
      onContextMenu={(e) => e.preventDefault()}
    />
  );
}

function StickPad({ g }: { g: Game }) {
  const base = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const id = useRef<number | null>(null);
  const move = (e: PointerEvent): void => {
    if (e.pointerId !== id.current || !base.current || !knob.current) return;
    const r = base.current.getBoundingClientRect();
    const radius = r.width / 2;
    const dx = e.clientX - (r.left + radius);
    const dy = e.clientY - (r.top + radius);
    const v = stickValue(dx, dy, radius);
    g.input.stickX = v.x;
    g.input.stickY = v.y;
    if (v.sprint) g.input.press('sprint', true);
    g.input.press('sprint', false);
    const k = Math.min(1, radius / Math.max(1, Math.hypot(dx, dy)));
    knob.current.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
    base.current.classList.toggle('sprint', v.sprint);
  };
  const end = (e: PointerEvent): void => {
    if (e.pointerId !== id.current) return;
    id.current = null;
    g.input.stickX = g.input.stickY = 0;
    if (knob.current) knob.current.style.transform = '';
    base.current?.classList.remove('sprint');
  };
  return (
    <div
      ref={base}
      class="touch-stick"
      aria-label="Laufen"
      onPointerDown={(e) => {
        capture(e);
        if (id.current !== null) return;
        id.current = e.pointerId;
        move(e);
      }}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div ref={knob} class="touch-knob" />
    </div>
  );
}

function TapButton({ icon, label, onTap, kind }: { icon: IconName; label: string; onTap: () => void; kind?: string }) {
  return (
    <button
      type="button"
      class={`touch-btn ${kind ?? ''}`}
      aria-label={label}
      onPointerDown={(e) => e.preventDefault()}
      onClick={onTap}
      onContextMenu={(e) => e.preventDefault()}
    >
      <PixelIcon name={icon} />
    </button>
  );
}

/** Knopf, der wirkt, solange der Finger darauf liegt. */
function HoldButton({ g, action, icon, label, kind }: { g: Game; action: Action; icon: IconName; label: string; kind?: string }) {
  const release = (e: PointerEvent): void => {
    g.input.press(action, false);
    (e.currentTarget as Element).classList.remove('on');
  };
  return (
    <button
      type="button"
      class={`touch-btn ${kind ?? ''}`}
      aria-label={label}
      onPointerDown={(e) => {
        capture(e);
        (e.currentTarget as Element).classList.add('on');
        g.input.press(action, true);
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onContextMenu={(e) => e.preventDefault()}
    >
      <PixelIcon name={icon} px={4} />
    </button>
  );
}

function ActionPad({ g }: { g: Game }) {
  const info = touchInfo.value;
  const [sneak, setSneak] = useState(false);
  // Beim Fliegen und Mitfahren heisst der Knopf etwas anderes: kein Einrasten
  const latch = !info.flying && !info.riding;
  useEffect(() => {
    if (!latch && sneak) {
      setSneak(false);
      g.input.press('sneak', false);
    }
  }, [latch, sneak, g]);
  return (
    <div class="touch-actions">
      {info.plan && (
        <div class="touch-plan">
          <TapButton icon="plan" label="Baupläne" onTap={() => g.openPlans()} />
          <TapButton icon="drehen" label="Bauplan drehen" onTap={() => g.turnPlan()} />
          <TapButton icon="kreuz" label="Bauplan weglegen" onTap={() => g.clearPlan()} />
        </div>
      )}
      {latch ? (
        <TapButton
          icon="ducken"
          label="Schleichen"
          kind={sneak ? 'on sneak' : 'sneak'}
          onTap={() => {
            g.input.press('sneak', !sneak);
            setSneak(!sneak);
          }}
        />
      ) : (
        <HoldButton g={g} action="sneak" icon={info.riding ? 'raus' : 'runter'} label={info.riding ? 'Aussteigen' : 'Sinken'} kind="sneak" />
      )}
      <HoldButton g={g} action="jump" icon="hoch" label="Springen" kind="jump" />
    </div>
  );
}
