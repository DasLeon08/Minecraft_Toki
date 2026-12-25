import { keybindings, type Action } from './keybindings';

/** Tasten, mit denen der Browser sonst die (einbettende) Seite scrollt oder den Fokus verschiebt. */
const SCROLL_KEYS = new Set(['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End']);

/** Direkt nach dem Einfangen zählen Mausbewegungen noch nicht. */
const SETTLE_MS = 90;
/** So lange kann der Sprung zur Bildmitte auf langsamen Rechnern auf sich warten lassen. */
const JUMP_MS = 1500;
/** Grösser als jede Handbewegung zwischen zwei Ereignissen: als erste bzw. als spätere Bewegung. */
const FIRST_JUMP_PX = 40;
const JUMP_PX = 120;
/** Rührt man die Maus nach dem Einfangen erst später an, kommt der Sprung auch erst dann (höchstens so oft). */
const LATE_JUMP_PX = 200;
const LATE_JUMPS = 3;

function isTextField(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  return t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable;
}

/**
 * Sammelt Tastatur-, Maus- und Fingereingaben. Mausbewegung wird nur bei aktivem
 * Pointer Lock ausgewertet; am Handy füllen Knöpfe, Steuerknüppel und Gesten dieselben Felder.
 */
export class Input {
  private readonly down = new Set<string>();
  private readonly pressedOnce = new Set<string>();
  mouseDX = 0;
  mouseDY = 0;
  wheel = 0;
  readonly buttons = new Set<number>();
  readonly clicked = new Set<number>();
  /** Maus steuert das Spiel (eingefangen oder im freien Modus). */
  locked = false;
  /** Freier Modus: Der Browser erlaubt kein Einfangen, die Maus steuert trotzdem die Kamera. */
  free = false;
  /** Finger steuern: Es gibt nichts einzufangen, Mausereignisse (aus Berührungen) zählen nicht. */
  touch = false;
  /** Steuerknüppel: rechts bzw. vorwärts positiv, −1 … 1. */
  stickX = 0;
  stickY = 0;
  /** Bildstelle unter dem Finger (−1 … 1, y nach oben), auf die gezielt wird; null = Bildmitte. */
  aim: { x: number; y: number } | null = null;
  /** In diesem Bild kurz getippt: Benutzen oder Zuschlagen entscheidet das Spiel. */
  tapped = false;
  /** Finger liegt noch auf (die Zielstelle bleibt). */
  aimHeld = false;
  /** Gedrückte Knöpfe auf dem Bildschirm, mit dem Zeitpunkt des Loslassens. */
  private readonly virtual = new Map<Action, number>();
  private readonly virtualOnce = new Set<Action>();
  /** Pro Bild, vor der Auswertung (Gesten erkennen dort das Halten). */
  onUpdate: (() => void) | null = null;
  onLockChange: ((locked: boolean) => void) | null = null;
  private everLocked = false;
  /** Zeitpunkt des Einfangens (Ereigniszeit). */
  private lockedAt = 0;
  /** Seit dem Einfangen ist noch keine echte Bewegung angekommen. */
  private fresh = false;
  private lateJumps = 0;
  /** Mausposition im Spielfeld (−1 … 1) für das Weiterdrehen am Rand. */
  private edgeX = 0;
  private edgeY = 0;
  private readonly cleanup: (() => void)[] = [];

  constructor(private readonly element: HTMLElement) {
    const on = <K extends keyof DocumentEventMap>(target: Document | Window, type: K, fn: (e: DocumentEventMap[K]) => void, opts?: AddEventListenerOptions) => {
      target.addEventListener(type, fn as EventListener, opts);
      this.cleanup.push(() => target.removeEventListener(type, fn as EventListener, opts));
    };
    on(document, 'keydown', (e) => {
      // Tippen in Textfeldern (Chat, Namen, Suche) steuert nicht das Spiel
      if (isTextField(e.target)) return;
      if (this.locked && SCROLL_KEYS.has(e.code)) e.preventDefault(); // auch bei gehaltener Taste
      // Strg+S, Strg+D, Strg+1 … gehören beim Spielen dem Spiel – auch, wenn die Taste gehalten wird
      if (this.locked && (/^F[135]$/.test(e.code) || e.ctrlKey)) e.preventDefault();
      if (e.repeat) return;
      this.down.add(e.code);
      this.pressedOnce.add(e.code);
    });
    on(document, 'keyup', (e) => {
      this.down.delete(e.code);
    });
    // Beim Fokus auf ein Textfeld alle gehaltenen Tasten loslassen (sonst läuft die Figur weiter)
    on(document, 'focusin', (e) => {
      if (isTextField(e.target)) this.down.clear();
    });
    on(window, 'blur', () => {
      this.down.clear();
      this.buttons.clear();
      if (this.free || this.touch) this.setLocked(false);
    });
    on(document, 'mouseleave', () => {
      this.edgeX = this.edgeY = 0;
    });
    on(document, 'mousemove', (e) => {
      if (this.touch) return;
      if (this.free) {
        const r = this.element.getBoundingClientRect();
        this.edgeX = ((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
        this.edgeY = ((e.clientY - r.top) / Math.max(1, r.height)) * 2 - 1;
      }
      if (!this.locked) return;
      if (!this.free && this.isJump(e)) return;
      this.mouseDX += e.movementX;
      this.mouseDY += e.movementY;
    });
    on(document, 'mousedown', (e) => {
      if (!this.locked || this.touch) return;
      this.buttons.add(e.button);
      this.clicked.add(e.button);
      e.preventDefault();
    });
    on(document, 'mouseup', (e) => {
      this.buttons.delete(e.button);
    });
    on(
      document,
      'wheel',
      (e) => {
        if (!this.locked) return;
        this.wheel += Math.sign(e.deltaY);
        e.preventDefault();
      },
      { passive: false },
    );
    on(document, 'contextmenu', (e) => {
      if (this.locked) e.preventDefault();
    });
    on(document, 'pointerlockchange', (e) => {
      const locked = document.pointerLockElement === this.element;
      if (locked) {
        this.lockedAt = e.timeStamp;
        this.fresh = true;
        this.lateJumps = 0;
        this.everLocked = true;
        this.free = false;
      }
      this.setLocked(locked);
    });
  }

  /**
   * Nach dem Einfangen meldet der Browser den Sprung der Maus zur Bildmitte als Bewegung – manchmal sofort,
   * auf langsamen Rechnern erst später. Der Blick soll dabei nicht mitspringen.
   */
  private isJump(e: MouseEvent): boolean {
    const size = Math.abs(e.movementX) + Math.abs(e.movementY);
    const age = e.timeStamp - this.lockedAt;
    if (size === 0 || age < SETTLE_MS) return true;
    const late = age >= JUMP_MS && this.fresh && size > LATE_JUMP_PX && this.lateJumps < LATE_JUMPS;
    if (late) this.lateJumps++;
    const jump = late || (age < JUMP_MS && size > (this.fresh ? FIRST_JUMP_PX : JUMP_PX));
    if (!jump) this.fresh = false;
    return jump;
  }

  private setLocked(locked: boolean): void {
    this.locked = locked;
    if (!locked) {
      this.releaseAll();
    }
    this.element.style.cursor = locked && this.free ? 'none' : '';
    this.onLockChange?.(locked);
  }

  /** Pro Frame: Im freien Modus dreht die Kamera weiter, solange die Maus am Rand steht. */
  update(dt: number): void {
    this.onUpdate?.();
    const now = performance.now();
    for (const [a, until] of this.virtual) if (now > until) this.virtual.delete(a);
    if (!this.free || !this.locked) return;
    const push = (v: number): number => (Math.abs(v) < 0.75 ? 0 : (Math.sign(v) * (Math.abs(v) - 0.75)) / 0.25);
    this.mouseDX += push(this.edgeX) * dt * 900;
    this.mouseDY += push(this.edgeY) * dt * 500;
  }

  isDown(action: Action): boolean {
    return this.virtual.has(action) || keybindings.value[action].some((c) => this.down.has(c));
  }

  /** Wurde die Taste seit dem letzten `endFrame` gedrückt? */
  wasPressed(action: Action): boolean {
    return this.virtualOnce.has(action) || keybindings.value[action].some((c) => this.pressedOnce.has(c));
  }

  isCodeDown(code: string): boolean {
    return this.down.has(code);
  }

  wasCodePressed(code: string): boolean {
    return this.pressedOnce.has(code);
  }

  /** Knopf auf dem Bildschirm drücken bzw. loslassen. Kurz Getipptes wirkt mindestens zwei Ticks lang. */
  press(action: Action, on: boolean): void {
    if (on) {
      this.virtual.set(action, Infinity);
      this.virtualOnce.add(action);
    } else if (this.virtual.has(action)) this.virtual.set(action, performance.now() + 110);
  }

  /** Alles loslassen. */
  private releaseAll(): void {
    this.buttons.clear();
    this.down.clear();
    this.virtual.clear();
    this.stickX = this.stickY = 0;
    this.aim = null;
    this.aimHeld = false;
  }

  endFrame(): void {
    this.pressedOnce.clear();
    this.virtualOnce.clear();
    this.tapped = false;
    if (!this.aimHeld) this.aim = null;
    this.clicked.clear();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheel = 0;
  }

  /**
   * Fängt die Maus ein. `gesture` = Aufruf nach einem Klick: Verweigert der Browser das Einfangen dann
   * grundsätzlich (z. B. iframe ohne Erlaubnis), wird in den freien Modus gewechselt.
   */
  async lock(gesture = false): Promise<'locked' | 'free' | 'failed'> {
    // Tastatur ins Spiel holen: im iframe gehen Tasten sonst an die einbettende Seite (und scrollen sie)
    window.focus();
    this.element.focus({ preventScroll: true });
    if (this.touch) {
      this.setLocked(true);
      return 'locked';
    }
    if (this.free) {
      this.setLocked(true);
      return 'free';
    }
    if (await this.request()) return 'locked';
    // Nach Esc sperrt der Browser das Einfangen kurz – dann nicht umschalten
    if (!gesture || this.everLocked) return 'failed';
    this.free = true;
    this.setLocked(true);
    return 'free';
  }

  private request(): Promise<boolean> {
    return new Promise((resolve) => {
      const done = (ok: boolean): void => {
        clearTimeout(timer);
        document.removeEventListener('pointerlockchange', onChange);
        document.removeEventListener('pointerlockerror', onError);
        resolve(ok);
      };
      const onChange = (): void => done(document.pointerLockElement === this.element);
      const onError = (): void => done(false);
      // Ältere Browser liefern kein Promise, sondern nur Ereignisse
      const timer = setTimeout(() => done(document.pointerLockElement === this.element), 1500);
      document.addEventListener('pointerlockchange', onChange);
      document.addEventListener('pointerlockerror', onError);
      try {
        const r = this.element.requestPointerLock() as unknown;
        if (r instanceof Promise) r.then(() => done(true), () => done(false));
      } catch {
        done(false);
      }
    });
  }

  unlock(): void {
    if (this.free || this.touch) this.setLocked(false);
    else if (document.pointerLockElement) document.exitPointerLock();
    // Nur gemerkt, aber nicht (mehr) wirklich eingefangen
    else if (this.locked) this.setLocked(false);
  }

  dispose(): void {
    this.onLockChange = null;
    for (const c of this.cleanup) c();
    this.unlock();
  }
}
