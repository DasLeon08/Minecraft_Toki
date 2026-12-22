import { keybindings, type Action } from './keybindings';

/** Tasten, mit denen der Browser sonst die (einbettende) Seite scrollt oder den Fokus verschiebt. */
const SCROLL_KEYS = new Set(['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End']);

/** So lange nach dem Einfangen zählen Mausbewegungen noch nicht. */
const SETTLE_MS = 90;

function isTextField(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  return t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable;
}

/**
 * Sammelt Tastatur- und Mauseingaben. Mausbewegung wird nur bei aktivem
 * Pointer Lock ausgewertet.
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
  onLockChange: ((locked: boolean) => void) | null = null;
  private everLocked = false;
  /** Mausbewegungen vor diesem Zeitpunkt (Ereigniszeit) werden verworfen. */
  private settleUntil = 0;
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
      if (e.repeat) return;
      this.down.add(e.code);
      this.pressedOnce.add(e.code);
      if (this.locked && (/^F[135]$/.test(e.code) || e.ctrlKey)) e.preventDefault();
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
      if (this.free) this.setLocked(false);
    });
    on(document, 'mouseleave', () => {
      this.edgeX = this.edgeY = 0;
    });
    on(document, 'mousemove', (e) => {
      if (this.free) {
        const r = this.element.getBoundingClientRect();
        this.edgeX = ((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
        this.edgeY = ((e.clientY - r.top) / Math.max(1, r.height)) * 2 - 1;
      }
      if (!this.locked) return;
      // Beim Einfangen meldet der Browser oft noch den Sprung der Maus zur Bildmitte: nicht mitdrehen
      if (!this.free && e.timeStamp < this.settleUntil) return;
      this.mouseDX += e.movementX;
      this.mouseDY += e.movementY;
    });
    on(document, 'mousedown', (e) => {
      if (!this.locked) return;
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
        this.settleUntil = e.timeStamp + SETTLE_MS;
        this.everLocked = true;
        this.free = false;
      }
      this.setLocked(locked);
    });
  }

  private setLocked(locked: boolean): void {
    this.locked = locked;
    if (!locked) {
      this.buttons.clear();
      this.down.clear();
    }
    this.element.style.cursor = locked && this.free ? 'none' : '';
    this.onLockChange?.(locked);
  }

  /** Pro Frame: Im freien Modus dreht die Kamera weiter, solange die Maus am Rand steht. */
  update(dt: number): void {
    if (!this.free || !this.locked) return;
    const push = (v: number): number => (Math.abs(v) < 0.75 ? 0 : (Math.sign(v) * (Math.abs(v) - 0.75)) / 0.25);
    this.mouseDX += push(this.edgeX) * dt * 900;
    this.mouseDY += push(this.edgeY) * dt * 500;
  }

  isDown(action: Action): boolean {
    return keybindings.value[action].some((c) => this.down.has(c));
  }

  /** Wurde die Taste seit dem letzten `endFrame` gedrückt? */
  wasPressed(action: Action): boolean {
    return keybindings.value[action].some((c) => this.pressedOnce.has(c));
  }

  isCodeDown(code: string): boolean {
    return this.down.has(code);
  }

  wasCodePressed(code: string): boolean {
    return this.pressedOnce.has(code);
  }

  endFrame(): void {
    this.pressedOnce.clear();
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
    if (this.free) this.setLocked(false);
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
