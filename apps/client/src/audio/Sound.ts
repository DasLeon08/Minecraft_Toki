/**
 * Prozedurale Klänge (WebAudio): Rauschen + Hüllkurven + Filter, nichts wird
 * aus Dateien geladen. Dazu leise, generative Ambient-Musik.
 */
import { ROW_SEMITONES, getBlock, SAND, GRAVEL, GLASS, isLeaves, isWater, MOBS, MobType, Shape, type SoundName } from '@blockcraft/shared';
import { settings } from '../settings';

type Material = 'stone' | 'wood' | 'dirt' | 'sand' | 'grass' | 'glass' | 'water';

function materialOf(block: number | undefined): Material {
  if (block === undefined) return 'dirt';
  if (isWater(block)) return 'water';
  if (block === SAND || block === GRAVEL) return 'sand';
  if (block === GLASS) return 'glass';
  if (isLeaves(block)) return 'grass';
  const def = getBlock(block);
  if (def.shape === Shape.Cross || def.shape === Shape.Crop || def.key.startsWith('bc:wolle') || def.key === 'bc:strohballen') return 'grass';
  if (def.tool === 'spitzhacke') return 'stone';
  if (def.tool === 'axt') return 'wood';
  return 'dirt';
}

const MAT: Record<Material, { freq: number; q: number; len: number; type: BiquadFilterType }> = {
  stone: { freq: 1800, q: 1.2, len: 0.16, type: 'bandpass' },
  wood: { freq: 650, q: 3, len: 0.14, type: 'bandpass' },
  dirt: { freq: 420, q: 0.8, len: 0.16, type: 'lowpass' },
  sand: { freq: 2600, q: 0.5, len: 0.2, type: 'highpass' },
  grass: { freq: 1200, q: 0.7, len: 0.18, type: 'bandpass' },
  glass: { freq: 4200, q: 6, len: 0.25, type: 'bandpass' },
  water: { freq: 700, q: 0.6, len: 0.35, type: 'lowpass' },
};

export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private fx: GainNode | null = null;
  private music: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private listener = { x: 0, y: 0, z: 0, yaw: 0 };
  private nextMusic = 20;
  private elapsed = 0;
  private unsub: (() => void) | null = null;

  /** Muss nach einer Nutzer-Geste aufgerufen werden (Browser-Regel). */
  resume(): void {
    try {
      if (!this.ctx) {
        const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!Ctx) return;
        this.ctx = new Ctx();
        this.master = this.ctx.createGain();
        this.fx = this.ctx.createGain();
        this.music = this.ctx.createGain();
        this.fx.connect(this.master);
        this.music.connect(this.master);
        this.master.connect(this.ctx.destination);
        const len = this.ctx.sampleRate;
        this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = this.noise.getChannelData(0);
        let s = 12345;
        for (let i = 0; i < len; i++) {
          s = (s * 1103515245 + 12345) >>> 0;
          d[i] = (s / 4294967296) * 2 - 1;
        }
        this.unsub = settings.subscribe(() => this.applyVolumes());
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume();
    } catch {
      this.ctx = null;
    }
  }

  private applyVolumes(): void {
    const s = settings.value;
    if (!this.master || !this.fx || !this.music) return;
    this.master.gain.value = s.volumeMaster / 100;
    this.fx.gain.value = s.volumeEffects / 100;
    this.music.gain.value = (s.volumeMusic / 100) * 0.35;
  }

  setListener(x: number, y: number, z: number, yaw: number): void {
    this.listener = { x, y, z, yaw };
  }

  /** Lautstärke und Stereoposition relativ zum Hörer. */
  private spatial(x?: number, y?: number, z?: number): { gain: number; pan: number } {
    if (x === undefined || y === undefined || z === undefined) return { gain: 1, pan: 0 };
    const dx = x - this.listener.x;
    const dy = y - this.listener.y;
    const dz = z - this.listener.z;
    const d = Math.hypot(dx, dy, dz);
    const gain = Math.max(0, 1 - d / 24);
    // Rechts-Vektor (cos, −sin) der Blickrichtung
    const right = (dx * Math.cos(this.listener.yaw) - dz * Math.sin(this.listener.yaw)) / Math.max(1, d);
    return { gain, pan: Math.max(-1, Math.min(1, right)) };
  }

  /** Laute Quellen sind auch weit weg zu hören: höchstens `max` Blöcke entfernt abspielen. */
  private near(x: number | undefined, y: number | undefined, z: number | undefined, max: number): [number?, number?, number?] {
    if (x === undefined || y === undefined || z === undefined) return [];
    const l = this.listener;
    const d = Math.hypot(x - l.x, y - l.y, z - l.z);
    const k = d > max ? max / d : 1;
    return [l.x + (x - l.x) * k, l.y + (y - l.y) * k, l.z + (z - l.z) * k];
  }

  private burst(mat: Material, volume: number, x?: number, y?: number, z?: number, pitch = 1): void {
    const ctx = this.ctx;
    if (!ctx || !this.noise || !this.fx) return;
    const { gain, pan } = this.spatial(x, y, z);
    if (gain <= 0.01) return;
    const m = MAT[mat];
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = pitch * (0.9 + Math.random() * 0.2);
    const f = ctx.createBiquadFilter();
    f.type = m.type;
    f.frequency.value = m.freq * pitch;
    f.Q.value = m.q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(volume * gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0008, t + m.len);
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    src.connect(f).connect(g).connect(p).connect(this.fx);
    src.start(t, Math.random() * 0.5, m.len + 0.05);
  }

  private tone(freqFrom: number, freqTo: number, len: number, volume: number, type: OscillatorType = 'sine', x?: number, y?: number, z?: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.fx) return;
    const { gain, pan } = this.spatial(x, y, z);
    if (gain <= 0.01) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freqFrom, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, freqTo), t + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(volume * gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0008, t + len);
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    o.connect(g).connect(p).connect(this.fx);
    o.start(t);
    o.stop(t + len + 0.05);
  }

  /**
   * Stimme einer Kreatur: Grundton mit Verlauf, durch zwei «Mundstellungen» gefiltert.
   * `glide` = Verlauf der Tonhöhe, `wobble` = Zittern in Hz.
   */
  private voice(o: { freq: number; len: number; glide: [number, number]; type: OscillatorType; form: [number, number]; wobble?: number; noise?: number; vol?: number }, x?: number, y?: number, z?: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.fx || !this.noise) return;
    const { gain, pan } = this.spatial(x, y, z);
    if (gain <= 0.01) return;
    const t = ctx.currentTime;
    const jitter = 0.94 + Math.random() * 0.12;
    const osc = ctx.createOscillator();
    osc.type = o.type;
    osc.frequency.setValueAtTime(o.freq * jitter, t);
    osc.frequency.linearRampToValueAtTime(o.freq * o.glide[0] * jitter, t + o.len * 0.4);
    osc.frequency.linearRampToValueAtTime(Math.max(20, o.freq * o.glide[1] * jitter), t + o.len);
    if (o.wobble) {
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.frequency.value = o.wobble;
      depth.gain.value = o.freq * 0.12;
      lfo.connect(depth).connect(osc.frequency);
      lfo.start(t);
      lfo.stop(t + o.len);
    }
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 2.2;
    f.frequency.setValueAtTime(o.form[0], t);
    f.frequency.linearRampToValueAtTime(o.form[1], t + o.len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime((o.vol ?? 0.5) * gain, t + 0.03);
    g.gain.setValueAtTime((o.vol ?? 0.5) * gain, t + o.len * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0008, t + o.len);
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    osc.connect(f);
    if (o.noise) {
      const n = ctx.createBufferSource();
      n.buffer = this.noise;
      const ng = ctx.createGain();
      ng.gain.value = o.noise;
      n.connect(ng).connect(f);
      n.start(t, Math.random() * 0.4, o.len);
    }
    f.connect(g).connect(p).connect(this.fx);
    osc.start(t);
    osc.stop(t + o.len + 0.05);
  }

  /** Ein Ton einer Spieldose: Stimme 1 = Kamm, 2 = Flöte, 3 = Schlagwerk; `delay` = Sekunden bis zum Anschlag. */
  chime(voice: number, row: number, delay: number, x?: number, y?: number, z?: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.fx || !this.noise) return;
    // Solange eine Spieldose klingt, schweigt die Hintergrundmusik
    this.nextMusic = Math.max(this.nextMusic, this.elapsed + 25);
    const { gain, pan } = this.spatial(x, y, z);
    if (gain <= 0.01) return;
    const t = ctx.currentTime + delay + 0.005;
    const out = ctx.createStereoPanner();
    out.pan.value = pan;
    out.connect(this.fx);
    const part = (type: OscillatorType, from: number, to: number, vol: number, attack: number, hold: number, end: number): void => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(from, t);
      if (to !== from) o.frequency.exponentialRampToValueAtTime(to, t + end * 0.7);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol * gain, t + attack);
      if (hold) g.gain.setValueAtTime(vol * gain, t + hold);
      g.gain.exponentialRampToValueAtTime(0.0006, t + end);
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + end + 0.03);
    };
    const hiss = (type: BiquadFilterType, freq: number, vol: number, end: number): void => {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.setValueAtTime(vol * gain, t);
      g.gain.exponentialRampToValueAtTime(0.0006, t + end);
      src.connect(f).connect(g).connect(out);
      src.start(t, (row * 0.07) % 0.6, end + 0.03);
    };
    const pitch = 2 ** (ROW_SEMITONES[row] / 12);
    if (voice === 1) {
      const f = 523.25 * pitch;
      part('sine', f, f, 0.24, 0.003, 0, 1.3);
      part('sine', f * 2.01, f * 2.01, 0.09, 0.002, 0, 0.6);
      part('sine', f * 5.43, f * 5.43, 0.035, 0.001, 0, 0.12);
    } else if (voice === 2) {
      const f = 261.63 * pitch;
      part('triangle', f, f, 0.15, 0.045, 0.24, 0.62);
      part('sine', f * 2, f * 2, 0.03, 0.06, 0.2, 0.5);
    } else if (row < 4) part('sine', 130 + row * 12, 44, 0.42, 0.003, 0, 0.2);
    else if (row < 8) {
      hiss('bandpass', 1500 + (row - 4) * 260, 0.32, 0.13);
      part('triangle', 210, 150, 0.12, 0.002, 0, 0.09);
    } else hiss('highpass', 6200 + (row - 8) * 700, 0.13, 0.05);
  }

  private mobVoice(mob: number, kind: 'idle' | 'hurt' | 'death', x?: number, y?: number, z?: number): void {
    const k = kind === 'idle' ? 1 : kind === 'hurt' ? 1.35 : 0.8;
    const len = kind === 'hurt' ? 0.22 : kind === 'death' ? 0.7 : 0.45;
    const end = kind === 'death' ? 0.45 : 0.85;
    const v = (freq: number, type: OscillatorType, form: [number, number], extra: { wobble?: number; noise?: number; vol?: number; glide?: number } = {}): void =>
      this.voice({ ...extra, freq: freq * k, len, glide: [extra.glide ?? 1.15, end], type, form }, x, y, z);
    switch (mob as MobType) {
      case MobType.Wollbock:
        return v(260, 'sawtooth', [900, 700], { wobble: 17 });
      case MobType.Grunzel:
        return v(110, 'square', [500, 320], { noise: 0.35, wobble: 24 });
      case MobType.Hornrind:
        return v(88, 'sawtooth', [320, 520], { glide: 1.25, vol: 0.6 });
      case MobType.Pickhuhn:
        for (let i = 0; i < (kind === 'idle' ? 3 : 1); i++) setTimeout(() => this.voice({ freq: 620 * k, len: 0.09, glide: [1.5, 0.9], type: 'square', form: [1700, 1300], vol: 0.3 }, x, y, z), i * 120);
        return;
      case MobType.Moderling:
        return v(70, 'sawtooth', [260, 420], { noise: 0.5, wobble: 7, glide: 0.85 });
      case MobType.Dornling:
        return v(330, 'triangle', [1200, 2400], { noise: 0.6, wobble: 31, vol: 0.4 });
      case MobType.Krabbler:
        for (let i = 0; i < 5; i++) setTimeout(() => this.burst('stone', 0.16, x, y, z, 1.8 + Math.random() * 0.8), i * 45);
        return;
      case MobType.Sporling:
        return v(180, 'sine', [500, 900], { wobble: 5, vol: 0.45 });
      case MobType.Steinhueter:
        this.burst('stone', 0.7, x, y, z, 0.35);
        return v(46, 'sawtooth', [150, 220], { noise: 0.8, vol: 0.8, glide: 0.8 });
      case MobType.Moosfuchs:
        // Zwei kurze, heisere Laute
        for (let i = 0; i < (kind === 'idle' ? 2 : 1); i++) setTimeout(() => this.voice({ freq: 430 * k, len: 0.12, glide: [1.6, 0.7], type: 'triangle', form: [1500, 900], noise: 0.25, vol: 0.4 }, x, y, z), i * 170);
        return;
      case MobType.Huepfer:
        // Helles, trillerndes Fiepen
        for (let i = 0; i < (kind === 'idle' ? 3 : 1); i++) setTimeout(() => this.voice({ freq: (720 + i * 90) * k, len: 0.08, glide: [1.35, 1.1], type: 'triangle', form: [1900, 2600], wobble: 30, vol: 0.28 }, x, y, z), i * 95);
        return;
      case MobType.Sandlaeufer:
        for (let i = 0; i < 4; i++) setTimeout(() => this.burst('sand', 0.22, x, y, z, 1.5 + i * 0.25), i * 55);
        return v(240, 'square', [700, 1500], { noise: 0.7, wobble: 40, vol: 0.3 });
      case MobType.Schlickling:
        this.burst('water', 0.4, x, y, z, 0.45);
        return v(95, 'sine', [260, 180], { wobble: 9, noise: 0.3, vol: 0.6 });
      case MobType.Irrlicht:
        return;
      case MobType.Kraemer:
        return v(150, 'triangle', [620, 1080], { wobble: 6, vol: 0.4 });
      case MobType.Marktkroete:
        // Tiefes, zweiteiliges Quaken
        for (let i = 0; i < 2; i++) setTimeout(() => this.voice({ freq: (74 + i * 12) * k, len: 0.24, glide: [1.2, 0.85], type: 'square', form: [300, 560], wobble: 34, vol: 0.55 }, x, y, z), i * 260);
        return;
      case MobType.Schattling:
        // Heiseres Kichern
        for (let i = 0; i < (kind === 'idle' ? 4 : 2); i++) setTimeout(() => this.voice({ freq: (460 - i * 40) * k, len: 0.07, glide: [1.4, 0.8], type: 'sawtooth', form: [1300, 2300], noise: 0.6, vol: 0.24 }, x, y, z), i * 80);
        return;
      case MobType.Nachtvogt:
        this.burst('stone', 0.4, x, y, z, 0.5);
        return v(58, 'sawtooth', [210, 380], { noise: 0.5, wobble: 5, vol: 0.8, glide: 0.9 });
      case MobType.Riffrochen:
        // Langer, weicher Gesang aus der Tiefe
        this.voice({ freq: 132 * k, len: 1.1, glide: [1.5, 0.8], type: 'sine', form: [240, 420], wobble: 3, vol: 0.55 }, x, y, z);
        setTimeout(() => this.voice({ freq: 198 * k, len: 0.8, glide: [0.8, 1.25], type: 'sine', form: [300, 520], wobble: 4, vol: 0.35 }, x, y, z), 700);
        return;
      case MobType.Brummel:
        // Zufriedenes Brummen, das in der Tonhöhe schaukelt
        return this.voice({ freq: 118 * k, len: kind === 'idle' ? 0.7 : 0.35, glide: [1.18, 0.9], type: 'sawtooth', form: [520, 700], wobble: 34, vol: 0.16 }, x, y, z);
      case MobType.Schlackenkoloss:
        // Mahlendes Gestein und ein Grollen wie aus einem Hochofen
        this.burst('stone', 0.9, x, y, z, 0.28);
        setTimeout(() => this.burst('stone', 0.6, x, y, z, 0.4), 140);
        return v(38, 'sawtooth', [130, 260], { noise: 0.9, wobble: 11, vol: 0.95, glide: kind === 'death' ? 0.5 : 1.3 });
      case MobType.Lanzenmuraene:
        // Fauchen und ein trockenes Klacken der Kiefer
        this.burst('sand', 0.45, x, y, z, 0.7);
        setTimeout(() => this.burst('stone', 0.35, x, y, z, 2.1), 130);
        return v(120, 'sawtooth', [420, 1100], { noise: 0.9, wobble: 22, vol: 0.4, glide: 0.8 });
      case MobType.Glutfalter:
        if (kind !== 'idle') this.tone(1900, 1200, 0.12, 0.08, 'sine', x, y, z);
        return;
      case MobType.Fahlfalter:
        return v(520, 'sawtooth', [2200, 1500], { noise: 0.5, wobble: 60, vol: 0.22 });
      case MobType.Fahlmotte:
        this.burst('sand', 0.8, x, y, z, 0.4);
        return v(58, 'sawtooth', [420, 900], { noise: 0.5, wobble: 26, vol: 0.9, glide: 1.6 });
      case MobType.Grottling:
        return v(900, 'sine', [1200, 2600], { glide: 1.25, vol: 0.12 });
      case MobType.Kristallkrabbe:
        for (let i = 0; i < 3; i++) setTimeout(() => this.burst('glass', 0.18, x, y, z, 1.6 + Math.random() * 0.6), i * 70);
        return;
      case MobType.Lauscher:
        // Schnüffeln: zwei kurze Atemstösse, dann ein tiefes Brummen
        this.burst('sand', 0.3, x, y, z, 1.9);
        setTimeout(() => this.burst('sand', 0.3, x, y, z, 2.2), 160);
        return v(74, 'triangle', [160, 420], { glide: 0.8, vol: 0.3 });
      case MobType.Siedler:
        return v(MOBS[mob].pitch * 150, 'sawtooth', [600, 1000], { glide: 1.3, vol: 0.35 });
    }
  }

  /** Aufsteigende Blasen einer Luftquelle. */
  bubble(x: number, y: number, z: number): void {
    const f = 320 + Math.random() * 420;
    this.tone(f, f * 1.9, 0.07 + Math.random() * 0.05, 0.1, 'sine', x, y, z);
  }

  /** Neuer Eintrag im Naturkundebuch: leises Umblättern. */
  page(): void {
    this.burst('grass', 0.22, undefined, undefined, undefined, 2.2);
    this.tone(880, 1320, 0.09, 0.06, 'triangle');
  }

  /** Absprung zu einem Riesensatz: gespannte Feder. */
  leap(power: number): void {
    this.tone(150 + power * 60, 420 + power * 260, 0.16 + power * 0.08, 0.16, 'triangle');
    this.burst('grass', 0.4, undefined, undefined, undefined, 0.7);
  }

  /** Ein Biss beim Essen. */
  chew(): void {
    this.burst('dirt', 0.3, undefined, undefined, undefined, 1.4 + Math.random() * 0.4);
  }

  dig(block: number, x: number, y: number, z: number): void {
    this.burst(materialOf(block), 0.2, x, y, z, 0.95);
  }

  /** Klangstein: Klangfarbe nach dem Block darunter, `pitch` in Halbtönen (0–24). */
  private note(pitch: number, below: number, x?: number, y?: number, z?: number): void {
    const f = 185 * 2 ** (pitch / 12);
    const mat = below ? materialOf(below) : 'grass';
    switch (mat) {
      case 'stone': // dumpfe Trommel
        this.tone(f * 0.5, f * 0.25, 0.22, 0.6, 'sine', x, y, z);
        this.burst('dirt', 0.25, x, y, z, 0.7);
        break;
      case 'wood': // gezupfter Bass
        this.tone(f * 0.5, f * 0.495, 0.5, 0.45, 'triangle', x, y, z);
        break;
      case 'sand': // Rassel
        this.burst('sand', 0.5, x, y, z, 0.8 + pitch / 24);
        break;
      case 'glass': // helles Glöckchen
        this.tone(f * 4, f * 4, 0.5, 0.2, 'sine', x, y, z);
        this.tone(f * 8.1, f * 8.1, 0.2, 0.08, 'sine', x, y, z);
        break;
      default: // Zupfsaite
        this.tone(f * 2, f * 1.99, 0.45, 0.3, 'triangle', x, y, z);
        this.tone(f * 4, f * 3.98, 0.18, 0.08, 'sawtooth', x, y, z);
    }
  }

  play(name: SoundName, x?: number, y?: number, z?: number, block?: number, mob?: number, pitch = 1): void {
    if (!this.ctx) return;
    switch (name) {
      case 'mobIdle':
        return this.mobVoice(mob ?? 0, 'idle', x, y, z);
      case 'mobHurt':
        return this.mobVoice(mob ?? 0, 'hurt', x, y, z);
      case 'mobDeath':
        return this.mobVoice(mob ?? 0, 'death', x, y, z);
      case 'door':
        this.burst('wood', 0.5, x, y, z, 0.7);
        this.tone(210, 150, 0.12, 0.14, 'sawtooth', x, y, z);
        break;
      case 'click':
        this.tone(420 + pitch * 180, 380 + pitch * 180, 0.05, 0.22, 'square', x, y, z);
        break;
      case 'note':
        this.note(pitch, block ?? 0, x, y, z);
        break;
      case 'piston':
        this.burst('stone', 0.45, x, y, z, pitch ? 0.8 : 0.6);
        this.burst('wood', 0.4, x, y, z, pitch ? 1.1 : 0.8);
        this.tone(pitch ? 90 : 150, pitch ? 150 : 80, 0.16, 0.25, 'sawtooth', x, y, z);
        break;
      case 'dispense':
        this.burst('wood', 0.5, x, y, z, 1.4);
        this.tone(300, 160, 0.08, 0.2, 'square', x, y, z);
        break;
      case 'shield':
        this.burst('wood', 0.7, x, y, z, 0.6);
        this.tone(190, 120, 0.16, 0.3, 'triangle', x, y, z);
        break;
      case 'drink':
        for (let i = 0; i < 4; i++) setTimeout(() => this.tone(260 + i * 40, 180 + i * 30, 0.08, 0.2, 'sine', x, y, z), i * 130);
        break;
      case 'hoe':
        this.burst('dirt', 0.6, x, y, z, 0.8);
        break;
      case 'bucket':
        this.burst('water', 0.5, x, y, z, block !== undefined && !isWater(block) ? 0.5 : 1);
        break;
      case 'bow':
        this.tone(240, 90, 0.16, 0.25, 'triangle', x, y, z);
        this.burst('grass', 0.2, x, y, z, 2);
        break;
      case 'hit':
        this.burst('dirt', 0.6, x, y, z, 1.5);
        break;
      case 'arrowHit':
        this.burst('wood', 0.4, x, y, z, 1.7);
        break;
      case 'explosion':
        this.burst('water', 1, x, y, z, 0.35);
        this.burst('dirt', 1, x, y, z, 0.4);
        this.tone(90, 28, 0.9, 0.7, 'sine', x, y, z);
        break;
      case 'fuse':
        this.burst('sand', 0.4, x, y, z, 0.9);
        this.tone(500, 1400, 1.2, 0.08, 'sawtooth', x, y, z);
        break;
      case 'fizz':
        this.burst('sand', 0.35, x, y, z, 1.4);
        break;
      case 'xp':
        this.tone(900 + Math.random() * 500, 1500 + Math.random() * 400, 0.12, 0.12, 'sine', x, y, z);
        break;
      case 'levelUp':
        [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.tone(f, f, 0.35, 0.16, 'triangle'), i * 90));
        break;
      case 'rune':
        [392, 587, 880].forEach((f, i) => setTimeout(() => this.tone(f, f * 1.01, 0.6, 0.14, 'sine', x, y, z), i * 70));
        break;
      case 'anvil':
        this.tone(1250, 900, 0.5, 0.3, 'triangle', x, y, z);
        this.burst('glass', 0.4, x, y, z, 0.6);
        break;
      case 'shear':
        this.burst('glass', 0.3, x, y, z, 1.5);
        setTimeout(() => this.burst('glass', 0.3, x, y, z, 1.7), 110);
        break;
      case 'thunder':
        this.burst('water', 0.9, undefined, undefined, undefined, 0.18);
        this.tone(60, 24, 2, 0.5, 'sawtooth');
        break;
      case 'trade':
        this.tone(1200, 1600, 0.1, 0.16, 'triangle', x, y, z);
        setTimeout(() => this.tone(1500, 1900, 0.12, 0.16, 'triangle', x, y, z), 90);
        break;
      case 'order': {
        // Zwei weiche Töne wie ein Handschlag
        const k = pitch;
        this.tone(440 * k, 440 * k, 0.16, 0.16, 'triangle', x, y, z);
        setTimeout(() => this.tone(660 * k, 660 * k, 0.28, 0.16, 'triangle', x, y, z), 110);
        break;
      }
      case 'roll':
        this.burst('stone', 0.14, x, y, z, 2.4 * pitch);
        break;
      case 'bell':
        for (const [f, v] of [[523, 0.3], [1046, 0.16], [1396, 0.1], [2093, 0.05]]) this.tone(f, f * 0.995, 2.4, v, 'sine', x, y, z);
        break;
      case 'stomp':
      case 'burst':
        this.burst('stone', 1, x, y, z, 0.3);
        this.tone(70, 30, 0.5, 0.6, 'sine', x, y, z);
        break;
      case 'break':
        this.burst(materialOf(block), 0.5, x, y, z, 0.8);
        this.burst(materialOf(block), 0.3, x, y, z, 1.2);
        break;
      case 'place':
        this.burst(materialOf(block), 0.45, x, y, z, 1.1);
        break;
      case 'hurt':
        this.tone(320, 140, 0.25, 0.35, 'square');
        break;
      case 'death':
        this.tone(300, 60, 0.9, 0.4, 'sawtooth');
        break;
      case 'eat':
        for (let i = 0; i < 3; i++) setTimeout(() => this.burst('dirt', 0.35, undefined, undefined, undefined, 1.6), i * 110);
        break;
      case 'pickup':
        this.tone(600 + Math.random() * 200, 1200, 0.09, 0.18, 'triangle', x, y, z);
        break;
      case 'toolBreak':
        this.burst('glass', 0.5);
        this.tone(900, 300, 0.2, 0.2, 'square');
        break;
      case 'splash':
        this.burst('water', 0.5, x, y, z);
        break;
      case 'chime':
        // Kleines Glöckchen, dreimal kurz
        [0, 130, 310].forEach((at, i) => setTimeout(() => [2350, 3530].forEach((f, k) => this.tone(f * (1 + i * 0.012), f, 0.5, k ? 0.04 : 0.1, 'sine', ...this.near(x, y, z, 16))), at));
        break;
      case 'horn':
        // Zwei tiefe, blecherne Stösse; weithin zu hören
        for (const [at, f] of [[0, 98], [520, 131]] as const)
          setTimeout(() => {
            this.voice({ freq: f, len: at ? 1.3 : 0.45, glide: [1.05, 0.94], type: 'sawtooth', form: [420, 760], wobble: 5, vol: 0.9 }, ...this.near(x, y, z, 14));
            this.voice({ freq: f * 1.5, len: at ? 1.2 : 0.4, glide: [1.04, 0.95], type: 'square', form: [600, 1100], wobble: 5, vol: 0.3 }, ...this.near(x, y, z, 14));
          }, at);
        break;
      case 'wisp':
        // Zwei gläserne Töne, die ineinander übergehen
        this.tone(1250 * (pitch ?? 1), 1560 * (pitch ?? 1), 0.5, 0.1, 'sine', x, y, z);
        setTimeout(() => this.tone(1870 * (pitch ?? 1), 1660 * (pitch ?? 1), 0.6, 0.07, 'sine', x, y, z), 180);
        break;
      case 'simmer':
        // Blubbern im Topf
        for (let i = 0; i < 3; i++) setTimeout(() => this.tone(150 + Math.random() * 130, 260 + Math.random() * 120, 0.07, 0.07, 'sine', x, y, z), i * 130 + Math.random() * 60);
        break;
      case 'open':
        // `pitch` 0 = Deckel fällt zu
        if (pitch === 0) this.tone(130, 80, 0.12, 0.22, 'sawtooth', x, y, z);
        else this.tone(180, 120, 0.18, 0.2, 'sawtooth', x, y, z);
        break;
    }
  }

  step(block: number | undefined, sprinting: boolean): void {
    this.burst(materialOf(block), sprinting ? 0.16 : 0.11, undefined, undefined, undefined, 1.3);
  }

  private rainSrc: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private readonly loops = new Map<string, { src: AudioBufferSourceNode; gain: GainNode; f: BiquadFilterNode }>();
  private nextCave = 25;

  /** Regenrauschen als Dauerklang, Lautstärke folgt der Regenstärke. */
  /** Dauerrauschen (Wind, Seilrutsche): Lautstärke und Tonhöhe folgen dem Spiel, bei 0 verstummt es. */
  private loop(name: 'wind' | 'zip', v: number, freq: number, q: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.fx || !this.noise) return;
    let l = this.loops.get(name);
    if (v < 0.005) {
      l?.src.stop();
      this.loops.delete(name);
      return;
    }
    if (!l) {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.Q.value = q;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(f).connect(gain).connect(this.fx);
      src.start();
      l = { src, gain, f };
      this.loops.set(name, l);
    }
    l.f.frequency.setTargetAtTime(freq, ctx.currentTime, 0.15);
    l.gain.gain.setTargetAtTime(v, ctx.currentTime, 0.2);
  }

  /** Ein Brocken rauscht heran: tiefer werdendes Zischen bis zum Einschlag. */
  starfall(seconds: number): void {
    this.tone(1500, 160, seconds, 0.14, 'sawtooth');
    this.tone(720, 70, seconds, 0.2, 'triangle');
  }

  private rainLevel(v: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.fx || !this.noise) return;
    if (v < 0.02) {
      if (this.rainSrc) {
        this.rainSrc.src.stop();
        this.rainSrc = null;
      }
      return;
    }
    if (!this.rainSrc) {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 1500;
      f.Q.value = 0.35;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(f).connect(gain).connect(this.fx);
      src.start();
      this.rainSrc = { src, gain };
    }
    this.rainSrc.gain.gain.setTargetAtTime(v * 0.1, ctx.currentTime, 0.5);
  }

  /** Generative Ambient-Musik (pentatonische Motive über weichen Flächen), Regen und Höhlenklänge. */
  update(dt: number, daylight: number, rain = 0, cave = 0, wind = 0, zip = 0): void {
    if (!this.ctx || !this.music) return;
    const t = this.elapsed;
    this.loop('wind', wind * (0.24 + Math.sin(t * 0.9) * 0.08), 420 + Math.sin(t * 0.7) * 160 + Math.sin(t * 1.9) * 90, 2.4);
    // Surrende Laufrolle: je schneller, desto heller
    this.loop('zip', Math.min(0.3, zip * 0.34), 700 + zip * 2300, 5);
    this.rainLevel(rain * (cave ? 0 : 1));
    this.elapsed += dt;
    if (cave) {
      this.nextCave -= dt;
      if (this.nextCave <= 0) {
        this.nextCave = 35 + Math.random() * 60;
        const f = 70 + Math.random() * 60;
        this.tone(f, f * (0.6 + Math.random() * 0.7), 3.5, 0.13, 'sine');
        setTimeout(() => this.tone(f * 1.5, f * 1.2, 2.6, 0.06, 'triangle'), 700);
      }
    }
    if (this.elapsed < this.nextMusic) return;
    this.nextMusic = this.elapsed + 60 + Math.random() * 90;
    if (settings.value.volumeMusic <= 0) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + 0.1;
    const root = daylight > 0.5 ? 220 : 196; // nachts etwas tiefer
    const scale = [0, 2, 4, 7, 9, 12, 14, 16];
    const chords = [
      [0, 4, 7],
      [-3, 0, 4],
      [-5, -1, 2],
      [-7, -3, 0],
    ];
    const hz = (semi: number): number => root * Math.pow(2, semi / 12);
    chords.forEach((ch, i) => {
      for (const n of ch) this.pad(hz(n - 12), t0 + i * 6, 7);
    });
    for (let i = 0; i < 10; i++) {
      const n = scale[Math.floor(Math.random() * scale.length)];
      this.pad(hz(n), t0 + 1 + i * 2.2 + Math.random() * 0.6, 2.5, 0.05);
    }
  }

  private pad(freq: number, start: number, len: number, vol = 0.04): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(vol, start + len * 0.3);
    g.gain.linearRampToValueAtTime(0, start + len);
    o.connect(g).connect(this.music!);
    o.start(start);
    o.stop(start + len + 0.1);
  }

  dispose(): void {
    this.unsub?.();
    this.rainSrc = null;
    this.loops.clear();
    void this.ctx?.close();
    this.ctx = null;
  }
}
