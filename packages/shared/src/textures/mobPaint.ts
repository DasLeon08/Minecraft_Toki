/**
 * Oberflächen der Kreaturen und Figuren: 16×16-Kacheln, 1 Texel = 1/16 Block.
 * Eigene Entwürfe – Gesichter liegen in der linken oberen Ecke der Kachel.
 */
import { hashString, Rng } from '../util/hash';
import { Canvas, patches, S, shade, sprite, tileNoise, type Painter } from './canvas';

const hide = (pal: number[], cell = 4): Painter => (c, rng) => patches(c, rng, pal, cell, 0.5);

/** Fell: kurze senkrechte Striche auf ruhigem Grund. */
const fur = (pal: number[]): Painter => (c, rng) => {
  patches(c, rng, pal.slice(0, 2), 4, 0.4);
  for (let i = 0; i < 26; i++) {
    const x = rng.int(0, 15);
    const y = rng.int(0, 15);
    c.set(x, y, pal[2]);
    c.set(x, y + 1, pal[2]);
    c.set(x + 1, y + 2, shade(pal[0], 0.88));
  }
};
/** Lockige Wolle: kleine Bögen. Wird mit der Wollfarbe eingefärbt. */
const curls: Painter = (c) => {
  c.fill((x, y) => {
    const u = (x + (Math.floor(y / 4) % 2) * 2) % 4;
    const v = y % 4;
    if (v === 3) return 0xb8b4ac;
    if (v === 0 && (u === 1 || u === 2)) return 0xffffff;
    return u === 0 || u === 3 ? 0xdad6cc : 0xeeeae0;
  });
};
/** Farbflächen in Rechtecken über einem Grundmuster (für Gesichter). */
const face = (base: Painter, rows: string[], pal: Record<string, number>): Painter => sprite(rows, pal, base);

const EARTH = [0x54402a, 0x66502f, 0x7a6238];
const MOSS = [0x3f6a2c, 0x528238, 0x6a9e48];
const earthMoss: Painter = (c, rng) => {
  patches(c, rng, EARTH, 4, 0.5);
  const n = tileNoise(rng, 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (n(x, y) > 0.6) c.set(x, y, MOSS[n(x, y) > 0.78 ? 2 : 1]);
  for (let i = 0; i < 4; i++) {
    const x = rng.int(0, 15);
    const y = rng.int(0, 15);
    for (let k = 0; k < 4; k++) c.set(x + (k >> 1), y + k, 0x33251a);
  }
};
const stem = (a: number, b: number): Painter => (c) => c.fill((x, y) => ((x + (y >> 3)) % 4 === 0 ? b : (x * 3 + y) % 11 === 0 ? shade(a, 1.15) : a));
const shell: Painter = (c) => {
  c.fill((x, y) => {
    const v = (y + Math.abs(x - 7.5) * 0.5) % 6;
    return v < 1 ? 0x2a1c38 : v < 2 ? 0x7a5aa0 : 0x4a3466;
  });
};
const cap = (a: number, spot: number): Painter => (c, rng) => {
  patches(c, rng, [shade(a, 0.9), a, shade(a, 1.1)], 4, 0.4);
  for (const [x, y, r] of [[3, 3, 1], [11, 2, 2], [7, 8, 1], [13, 11, 1], [3, 12, 2], [9, 13, 1]]) for (let dy = 0; dy <= r; dy++) for (let dx = 0; dx <= r; dx++) c.set(x + dx, y + dy, spot);
};
const stoneBrick: Painter = (c, rng) => {
  c.fill((x, y) => {
    const row = Math.floor(y / 5);
    if (y % 5 === 4 || (x + row * 4) % 8 === 7) return 0x3a3842;
    return y % 5 === 0 ? 0x8f8c9a : (x * 7 + y * 3) % 13 === 0 ? 0x6b6876 : 0x7c7988;
  });
  const n = tileNoise(rng, 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (n(x, y) > 0.72) c.set(x, y, 0x5c7a48);
};
const cloth = (a: number, trim: number): Painter => (c) => {
  c.fill((x, y) => (y % 16 === 15 || y % 16 === 0 ? trim : x % 5 === 2 ? shade(a, 0.9) : (x + y) % 9 === 0 ? shade(a, 1.1) : a));
};
const SKIN = 0xd9a27a;
const skin: Painter = (c) => c.fill((x, y) => ((x * 5 + y * 3) % 17 === 0 ? shade(SKIN, 0.94) : SKIN));
const plain = (a: number): Painter => (c) => c.fill((x, y) => ((x * 5 + y * 3) % 13 === 0 ? shade(a, 1.1) : a));

const COW = [0x55474a, 0x655659, 0x776669];
const cowHide: Painter = (c, rng) => {
  patches(c, rng, COW, 4, 0.4);
  const n = tileNoise(rng, 8);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (n(x, y) > 0.62) c.set(x, y, (x + y) % 7 ? 0xe2d8c8 : 0xd2c6b2);
};
const PIG = [0xa8683e, 0xba7848, 0xcc8a56];
const BIRD = [0x2f7f86, 0x3b949a, 0x4fabae];
const birdFeathers: Painter = (c) => c.fill((x, y) => ((x + (y >> 1) * 2) % 4 === 0 && y % 2 === 0 ? 0xe0a050 : y % 4 === 3 ? BIRD[0] : (x + y) % 5 === 0 ? BIRD[2] : BIRD[1]));

const PAINTERS: Record<string, Painter> = {
  // Wollbock
  wolle: curls,
  bock_haut: hide([0xcdb8a0, 0xd8c4ae, 0xe2d0bc]),
  bock_kopf: hide([0x4c4148, 0x5a4e55, 0x665a61]),
  bock_gesicht: face(hide([0x4c4148, 0x5a4e55, 0x665a61]), ['.......', '.......', 'yk...ky', 'yk...ky', '.......', '..nnn..', '..nkn..'], { y: 0xf0c850, k: 0x141018, n: 0x8a7a80 }),
  bock_horn: (c) => c.fill((x, y) => ((x + y) % 4 === 0 ? 0x9a8050 : 0xd6bc82)),
  bock_bein: hide([0x4c4148, 0x5a4e55]),
  // Grunzel
  grunzel: fur(PIG),
  grunzel_gesicht: face(fur(PIG), ['.........', '.........', '.kw...wk.', '.kk...kk.', '.........', '.........', '.........', '.........'], { k: 0x1c120c, w: 0xf6f0e4 }),
  grunzel_ruessel: sprite(['nnnnn', 'nknkn', 'nnnnn', 'nnnnn'], { n: 0xe0a88a, k: 0x5a3426 }, plain(0xe0a88a)),
  zahn: plain(0xf4ecd8),
  moos: (c, rng) => patches(c, rng, MOSS, 4, 0.5),
  // Hornrind
  rind: cowHide,
  rind_kopf: hide(COW),
  rind_gesicht: face(hide(COW), ['........', '.wwwwww.', 'k.wwww.k', 'k.wwww.k', '..wwww..', '.nnnnnn.', '.nknnkn.', '.nnnnnn.'], { w: 0xe2d8c8, k: 0x141014, n: 0xb89a94 }),
  rind_horn: (c) => c.fill((x) => (x < 3 ? 0x6a5a48 : x % 5 === 0 ? 0xc8b48c : 0xece0c4)),
  // Pickhuhn
  huhn: birdFeathers,
  huhn_gesicht: face(birdFeathers, ['....', 'k..k', 'k..k', '....', '....'], { k: 0x101418 }),
  huhn_schnabel: plain(0xf0a030),
  huhn_kamm: plain(0xe05a3c),
  huhn_bein: plain(0xe0a040),
  // Moderling
  moderling: earthMoss,
  moderling_gesicht: face(earthMoss, ['........', '........', '........', 'kaak.aak', 'kaAk.aAk', '........', '.kk.kk.k', '..k..k..'], { k: 0x1c140c, a: 0xf0a030, A: 0xfff0a0 }),
  moderling_moos: (c, rng) => {
    patches(c, rng, MOSS, 4, 0.5);
    for (let i = 0; i < 5; i++) c.set(rng.int(0, 15), rng.int(0, 15), 0xd8e070);
  },
  // Dornling
  dornling: stem(0x4f8a3c, 0x3a6a2c),
  dornling_kopf: (c, rng) => patches(c, rng, [0x8a2f58, 0xa33c6a, 0xbc4c7e], 4, 0.4),
  dornling_gesicht: face((c, rng) => patches(c, rng, [0x8a2f58, 0xa33c6a, 0xbc4c7e], 4, 0.4), ['.........', '.........', '.yy...yy.', '.yky.yky.', '..yy.yy..', '.........', '...kkk...', '..kkkkk..', '...kkk...'], { y: 0xf6e070, k: 0x260c18 }),
  dornling_blatt: (c) => c.fill((x, y) => (x === y || x === 15 - y ? 0x8fc85a : (x + y) % 6 === 0 ? 0x3f7a30 : 0x5fa044)),
  dornling_dorn: plain(0xe0c080),
  // Höhlenkrabbler
  krabbler_panzer: shell,
  krabbler_kopf: plain(0x2a1c38),
  krabbler_gesicht: face(plain(0x2a1c38), ['.......', 'gG...Gg', 'gG...Gg', '..g.g..', '.......'], { g: 0x4fe0c8, G: 0xd0fff4 }),
  krabbler_bein: (c) => c.fill((x) => (x % 5 === 4 ? 0x7a5aa0 : 0x33244a)),
  krabbler_kristall: (c) => c.fill((x, y) => ((x + y) % 5 < 2 ? 0xc8fff4 : 0x3fc8b4)),
  // Sporling
  sporling_stiel: (c, rng) => patches(c, rng, [0xd8c8b0, 0xe6d8c2, 0xf0e6d4], 4, 0.4),
  sporling_gesicht: face((c, rng) => patches(c, rng, [0xd8c8b0, 0xe6d8c2, 0xf0e6d4], 4, 0.4), ['........', '........', '........', '.kk..kk.', '.kk..kk.', '........', '..k..k..', '...kk...'], { k: 0x3a2430 }),
  sporling_hut: cap(0xb8406c, 0xffd8e6),
  sporling_lamellen: (c) => c.fill((x) => (x % 2 ? 0xc89aac : 0x9a6a80)),
  // Steinhüter
  hueter: stoneBrick,
  hueter_gesicht: face(stoneBrick, ['.........', '.........', '.ooo.ooo.', '.oOo.oOo.', '.........', '.kkkkkkk.', '.k.k.k.k.', '.........'], { o: 0xff8a2a, O: 0xffe29a, k: 0x24222a }),
  hueter_rune: face(stoneBrick, ['', '', '...ooo....ooo...', '...o.oo..oo.o...', '...ooo.oo.ooo...', '......oOOo......', '......oOOo......', '...ooo.oo.ooo...', '...o.oo..oo.o...', '...ooo....ooo...'], { o: 0xff8a2a, O: 0xffe29a }),
  // Siedler
  haut: skin,
  siedler_gesicht: face(skin, ['........', '........', '.w....w.', '.k....k.', '...nn...', '.bbbbbb.', '.b.mm.b.', '.bbbbbb.'], { w: 0xffffff, k: 0x2c3a50, n: 0xc48a64, b: 0x8a5a38, m: 0xa05048 }),
  siedler_gesicht2: face(skin, ['........', '.r....r.', '.w....w.', '.k....k.', '...nn...', '........', '..mmmm..', '........'], { w: 0xffffff, k: 0x3a5a3a, n: 0xc48a64, r: 0x8a5a38, m: 0xb05a50 }),
  robe_bauer: cloth(0x7a8a3c, 0xd8c070),
  robe_schmied: cloth(0x4c4a55, 0xb86a3a),
  robe_gelehrter: cloth(0x4a4a8c, 0xe0c060),
  robe_jaeger: cloth(0x6a4a30, 0x3f6a3a),
  robe_fischer: cloth(0x3a6a8a, 0xe8e0cc),
  robe_tueftler: cloth(0x6e5440, 0xffb63a),
  robe_karten: cloth(0x7a3a4c, 0xe8d6a8),
  hut_oel: (c) => c.fill((x, y) => (y % 8 === 7 ? 0xb8862a : (x + y) % 7 === 0 ? 0xf4cc5c : 0xe0b040)),
  hut_barett: (c) => c.fill((x, y) => ((x * 3 + y) % 7 === 0 ? 0x8f4458 : 0x7a3a4c)),
  brille: face(plain(0x5a3a24), ['gGg.gGg.', 'gyg.gyg.'], { g: 0xc8a050, G: 0xfff0a6, y: 0xffb63a }),
  hut_stroh: (c) => c.fill((x, y) => ((x + y) % 3 === 0 ? 0xc8a040 : 0xe6c468)),
  hut_leder: plain(0x5a3a24),
  // Wanderer (Spieler): Kleidung wird mit der Spielerfarbe eingefärbt
  wanderer_gesicht: face(skin, ['hhhhhhhh', 'hhh..hhh', 'h......h', '.wk..kw.', '.wk..kw.', '...nn...', '..mmmm..', '........'], { h: 0x4a3020, w: 0xffffff, k: 0x33506e, n: 0xc48a64, m: 0xb05a50 }),
  haar: (c) => c.fill((x, y) => ((x * 3 + y) % 5 === 0 ? 0x5e3e2a : 0x4a3020)),
  stoff: (c) => c.fill((x, y) => (y === 0 || y === 15 ? 0xb8b8b8 : x % 6 === 3 ? 0xdcdcdc : (x + y) % 8 === 0 ? 0xffffff : 0xeeeeee)),
  hose: cloth(0x2f3a55, 0x222a40),
  stiefel: plain(0x4f351f),
  schwimmer_rot: plain(0xd8452e),
  schwimmer_weiss: plain(0xf4f0e6),
  seil: (c) => c.fill((x, y) => [0xc8a468, 0xb08c50, 0x8a6a38, 0xdcbc84][(x + y) & 3]),
  // Kahn
  kahn_aussen: (c) => c.fill((x, y) => (y % 3 === 2 ? 0x5a3a1e : (x + (y > 2 ? 7 : 0)) % 13 === 0 ? 0x6e4a28 : y % 3 === 0 ? 0xb5834c : 0x9b6e3f)),
  kahn_innen: (c) => c.fill((x, y) => (x % 4 === 3 ? 0x6e4a28 : (y * 3 + x) % 17 === 0 ? 0x8a6034 : 0xa87846)),
  ruder: (c) => c.fill((x, y) => ((x + y) % 7 === 0 ? 0xb5834c : 0xcc9d68)),
  // Lore: vernietetes Blech mit Kupferrand
  lore_blech: (c) => c.fill((x, y) => (y % 8 === 0 ? 0x6c7280 : (x % 8 === 1 && y % 8 === 2) || (x % 8 === 6 && y % 8 === 6) ? 0xe0e6f0 : (x * 3 + y * 5) % 11 === 0 ? 0x8a909e : 0x9aa1b0)),
  lore_innen: (c) => c.fill((x, y) => ((x + y * 3) % 7 === 0 ? 0x4a4650 : 0x3a3842)),
  lore_rand: (c) => c.fill((x, y) => ((x + y) % 5 === 0 ? 0xe89a68 : 0xc8743e)),
  lore_rad: (c) => c.fill((x, y) => (Math.hypot((x % 4) - 1.5, (y % 4) - 1.5) < 1 ? 0xe0a44a : 0x2a2830)),
  // Grottling: bleicher Höhlenmolch mit leuchtenden Rückenpunkten und Federkiemen
  grottling: (c) => c.fill((x, y) => (y === 0 && x % 4 === 1 ? 0x8af0e0 : (x + y) % 6 === 0 ? 0xf6e4e0 : 0xe8cfcb)),
  grottling_kopf: face(plain(0xe8cfcb), ['......', '.n..n.', '......', '.mmmm.'], { n: 0xc8a8a8, m: 0xb88888 }),
  grottling_kieme: (c) => c.fill((x, y) => ((x + y) % 2 ? 0xff9ccc : 0xd86a9a)),
  // Kristallkrabbe: dunkler Panzer, auf dem Kristalle wachsen
  krabbe: (c, rng) => {
    patches(c, rng, [0x3a3450, 0x48405f, 0x564d70], 4, 0.45);
    for (let x = 0; x < S; x += 4) c.set(x, 0, 0x7a70a0);
  },
  krabbe_gesicht: face(hide([0x3a3450, 0x48405f]), ['..........', '.yk....ky.', '..........', '...mmmm...'], { y: 0xffe28a, k: 0x101018, m: 0x241f36 }),
  krabbe_schere: (c) => c.fill((x, y) => (y % 5 === 0 ? 0x8a80b0 : (x + y) % 4 === 0 ? 0x6a6090 : 0x564d70)),
  krabbe_kristall0: (c) => c.fill((x, y) => ((x + y * 2) % 6 < 2 ? 0xf0e4ff : (x + y) % 3 ? 0x9468e8 : 0xbc9cff)),
  krabbe_kristall1: (c) => c.fill((x, y) => ((x + y * 2) % 6 < 2 ? 0xe0ffff : (x + y) % 3 ? 0x3cb8c4 : 0x7ce8e8)),
  krabbe_kristall2: (c) => c.fill((x, y) => ((x + y * 2) % 6 < 2 ? 0xffe6f4 : (x + y) % 3 ? 0xdc6ca4 : 0xff9ccc)),
  // Lauscher: nachtblaues Fell, riesige Ohren, keine Augen
  lauscher: (c, rng) => {
    patches(c, rng, [0x262c42, 0x323a54, 0x3e4866], 4, 0.55);
    for (let i = 0; i < 12; i++) c.set(rng.int(0, 15), rng.int(0, 15), 0x55618a);
  },
  lauscher_gesicht: face(hide([0x262c42, 0x323a54]), ['........', '........', '..s..s..', '........', '...nn...', '.tktktk.', '.ktktkt.'], { s: 0x1c2032, n: 0x8a6a78, t: 0xf0ead8, k: 0x120c14 }),
  lauscher_ohr: (c) => c.fill((x, y) => (x % 8 === 0 || x % 8 === 7 || y === 0 ? 0x323a54 : (x + y) % 3 === 0 ? 0xb87a90 : 0x9a6078)),
  lauscher_pfote: (c) => c.fill((x, y) => (y % 12 > 9 ? 0xd8d0c0 : (x + y) % 5 === 0 ? 0x3e4866 : 0x2a3048)),
  // Silberling: Gesicht seitlich, Schuppen im Zickzack
  silberling: (c) => c.fill((x, y) => (y >= 3 ? 0xf2f6fa : (x + y) % 3 === 0 ? 0x8ea6c4 : y === 0 ? 0x5a769c : 0xbccfe2)),
  silberling_kopf: face((c) => c.fill((_x, y) => (y >= 3 ? 0xf2f6fa : y === 0 ? 0x5a769c : 0xa4bad4)), ['....', '.wk.', '.kk.', '....'], { w: 0xffffff, k: 0x141822 }),
  silberling_flosse: (c) => c.fill((x, y) => ((x + y) % 2 ? 0x6f8cb4 : 0x5a769c)),
  // Rifflinge: vier Zeichnungen
  riffling0: (c) => c.fill((x) => (x % 8 < 2 ? 0xf6f4ea : x % 8 === 2 || x % 8 === 7 ? 0x2a2430 : 0xf08a2c)),
  riffling1: (c) => c.fill((x, y) => (y % 5 === 2 ? 0xffe05a : (x + y) % 4 === 0 ? 0x2a62c8 : 0x3a86ec)),
  riffling2: (c) => c.fill((x, y) => ((x + y * 2) % 7 < 2 ? 0xb03ab8 : (x + y) % 5 === 0 ? 0xffe886 : 0xf6cc3a)),
  riffling3: (c) => c.fill((x, y) => (y % 5 < 2 ? 0xe04a6a : y % 5 === 2 ? 0xffd2dc : (x + y) % 3 ? 0x36b8a8 : 0x5ad8c4)),
  riffling_auge: face(plain(0xf0ece0), ['....', '.wk.', '.kk.', '....'], { w: 0xffffff, k: 0x101018 }),
  // Riffrochen: dunkler Rücken mit hellen Tupfen, weisser Bauch
  rochen: (c, rng) => {
    patches(c, rng, [0x2c4a68, 0x365a7c, 0x243e58], 4, 0.4);
    for (let i = 0; i < 9; i++) {
      const [x, y] = [rng.int(1, 14), rng.int(1, 14)];
      c.set(x, y, 0xc8e4ec);
      c.set(x + 1, y, 0x9cc4d4);
    }
  },
  rochen2: (c, rng) => {
    patches(c, rng, [0x6a4a58, 0x7c5a68, 0x583c4a], 4, 0.4);
    for (let i = 0; i < 9; i++) {
      const [x, y] = [rng.int(1, 14), rng.int(1, 14)];
      c.set(x, y, 0xf4d8b8);
      c.set(x + 1, y, 0xd8b090);
    }
  },
  rochen_gesicht: face(plain(0xdfeaee), ['........', '.k....k.', '........', '..mmmm..'], { k: 0x101820, m: 0x6a8494 }),
  rochen_schwanz: (c) => c.fill((x, y) => ((x + y) % 4 === 0 ? 0xc8e4ec : 0x1e3448)),
  // Brummel: dichter Pelz mit Ringeln, Laternenbauch und Blütenstaub
  brummel_pelz: (c, rng) => c.fill(() => { const t = rng.next(); return t < 0.2 ? 0xffe29a : t < 0.55 ? 0xf0b63c : t < 0.85 ? 0xdc9a28 : 0xb87818; }),
  brummel_dunkel: (c, rng) => c.fill(() => { const t = rng.next(); return t < 0.2 ? 0x5e4638 : t < 0.7 ? 0x3c2a22 : 0x2a1c18; }),
  brummel_licht: (c) => c.fill((x, y) => ((x + y) % 3 === 0 ? 0xfffbe0 : (x * 2 + y) % 5 === 0 ? 0xffe06a : 0xfff0a8)),
  brummel_gesicht: face((c, rng) => c.fill(() => (rng.next() < 0.4 ? 0xf0b63c : 0xdc9a28)), ['........', '.kk..kk.', '.kw..kw.', '.kk..kk.', '...rr...'], { k: 0x1c1412, w: 0xffffff, r: 0x8a4a2a }),
  brummel_fluegel: (c) => c.fill((x, y) => ((x + y) % 5 === 0 ? 0x9ac4d4 : 0xe4f4fa)),
  bluetenstaub: (c, rng) => c.fill(() => (rng.next() < 0.5 ? 0xffe23c : 0xffb81c)),
  // Schlackenkoloss: glühende Risse in schwarzer Schlacke; abgeschreckt grau mit hellen Sprüngen
  schlacke: (c, rng) => {
    patches(c, rng, [0x2a2426, 0x363030, 0x1e1a1c], 4, 0.5);
    for (let i = 0; i < 4; i++) {
      let [x, y] = [rng.int(0, 15), rng.int(0, 15)];
      for (let k = 0; k < 10; k++) {
        c.set(x, y, [0xffd05a, 0xff8a2a, 0xf0641c][k % 3]);
        if (rng.next() < 0.5) x = (x + 1) % S;
        else y = (y + 1) % S;
      }
    }
  },
  schlacke_kalt: (c, rng) => {
    patches(c, rng, [0x7c7c86, 0x8c8c96, 0x6c6c78], 4, 0.45);
    for (let i = 0; i < 4; i++) {
      let [x, y] = [rng.int(0, 15), rng.int(0, 15)];
      for (let k = 0; k < 10; k++) {
        c.set(x, y, k % 3 ? 0x3a3a48 : 0xd8e8f4);
        if (rng.next() < 0.5) x = (x + 1) % S;
        else y = (y + 1) % S;
      }
    }
  },
  // In der Mitte weiss, nach oben und unten rot; das Muster folgt dem 9 Texel hohen Spalt im Rumpf
  koloss_kern: (c, rng) => c.fill((x, y) => [0xfff8d8, 0xffe488, 0xffb838, 0xff8420, 0xe05014][Math.min(4, Math.max(0, Math.round(Math.abs(y - 4) + Math.sin(x * 1.3) * 0.7 + rng.next() * 0.6 - 0.3)))]),
  koloss_kern_kalt: (c, rng) => c.fill((x, y) => [0xffa860, 0xe0703a, 0xb04a28, 0x803424, 0x5a2a24][Math.min(4, Math.max(0, Math.round(Math.abs(y - 4) + Math.sin(x * 1.3) * 0.7 + rng.next() * 0.6 - 0.3)))]),
  koloss_gesicht: face((c, rng) => patches(c, rng, [0x2a2426, 0x363030], 4, 0.5), ['...........', 'kk.......kk', 'ooo.....ooo', '.oyoo.ooyo.', '..oyo.oyo..', '...o...o...', '...........', '.o..o.o..o.', '.yooyoyooy.', '..o..o..o..'], { o: 0xff6a14, y: 0xfff4b0, k: 0x141012 }),
  koloss_gesicht_kalt: face((c, rng) => patches(c, rng, [0x7c7c86, 0x8c8c96], 4, 0.5), ['...........', 'kk.......kk', 'kkk.....kkk', '.kOkk.kkOk.', '..kok.kok..', '...k...k...', '...........', '.k..k.k..k.', '.kkkkkkkkk.', '..k..k..k..'], { o: 0xa04a30, O: 0xe08050, k: 0x34343f }),
  // Lanzenmuräne: olivgrün marmoriert, helle Spitze
  muraene: (c, rng) => {
    patches(c, rng, [0x4a5a26, 0x5e7030, 0x38461c], 4, 0.55);
    for (let i = 0; i < 14; i++) c.set(rng.int(0, 15), rng.int(0, 15), 0xc8c05a);
  },
  muraene_kopf: face((c, rng) => patches(c, rng, [0x5e7030, 0x6e823a, 0x4a5a26], 4, 0.5), ['........', '.y....y.', '.k....k.', '........'], { y: 0xffe05a, k: 0x181408 }),
  muraene_lanze: (c) => c.fill((x, y) => ((x + y) % 5 === 0 ? 0xffffff : 0xe8e0c8)),
  muraene_flosse: (c) => c.fill((x, y) => (y % 4 === 0 ? 0xc8c05a : (x + y) % 3 ? 0x7a8a3a : 0x5e7030)),
  // Glimmqualle: bernsteinfarbener Schirm mit hellem Kern
  qualle: (c, rng) => patches(c, rng, [0xd88a2c, 0xf0a63a, 0xffc45c], 4, 0.5),
  qualle_rand: (c) => c.fill((x) => (x % 3 === 1 ? 0xfff0b0 : 0xc87420)),
  qualle_kern: plain(0xfff2b8),
  qualle_arm: (c) => c.fill((_x, y) => (y % 4 === 0 ? 0xfff0b0 : y % 4 === 2 ? 0xb8641c : 0xe0902e)),
  // Moosfuchs: graubraunes Fell, heller Bauch, Farnohren
  fuchs: (c, rng) => {
    patches(c, rng, [0x7a5f45, 0x8b6d4f, 0x9c7c5a], 4, 0.45);
    for (let x = 0; x < S; x++) for (let y = 12; y < S; y++) c.set(x, y, (x + y) % 3 ? 0xe4d6b8 : 0xd4c4a2);
  },
  fuchs_gesicht: face(hide([0x7a5f45, 0x8b6d4f, 0x9c7c5a]), ['......', 'mk..km', 'mk..km', 'ww..ww', 'wwwwww'], { m: 0xffc24a, k: 0x1a120c, w: 0xe8dcc0 }),
  fuchs_bauch: hide([0xd4c4a2, 0xe4d6b8, 0xf0e6cc]),
  fuchs_nase: face(plain(0xe4d6b8), ['..', 'kk'], { k: 0x1a120c }),
  fuchs_ohr: (c) => c.fill((x, y) => (x % 4 === 0 ? 0x5c7a3a : y % 3 === 0 ? 0x86a84e : 0x6f9040)),
  fuchs_schwanz: (c, rng) => {
    patches(c, rng, [0x6e8a42, 0x7f9c4c, 0x8b6d4f], 4, 0.5);
    for (let y = 0; y < S; y += 3) for (let x = 0; x < S; x += 2) c.set(x, y, 0xa8c468);
  },
  fuchs_bein: (c) => c.fill((x, y) => (y >= 3 ? 0x4a3626 : (x + y) % 5 === 0 ? 0x7a5f45 : 0x6b523a)),
  halsband: (c) => c.fill((x) => (x % 5 === 2 ? 0xffd35a : 0xc8453a)),
  // Sandläufer: Sandsteinplatten über dunklem Leib
  laeufer_platte: (c, rng) => {
    patches(c, rng, [0xcaa862, 0xd9bd7a, 0xe6cd92], 4, 0.45);
    for (let x = 0; x < S; x++) {
      c.set(x, 0, 0xf4e2b4);
      c.set(x, 5, 0x9a7a44);
      if (x % 6 === 4) for (let y = 1; y < 5; y++) c.set(x, y, 0xa88850);
    }
  },
  laeufer_leib: hide([0x5a4230, 0x6a4e38, 0x7a5c42]),
  laeufer_gesicht: face(hide([0x5a4230, 0x6a4e38, 0x7a5c42]), ['......', 'tT..Tt', '......', '.kkkk.'], { t: 0x2fb8c0, T: 0xd8ffff, k: 0x241810 }),
  laeufer_kralle: (c) => c.fill((x, y) => ((x + y) % 5 === 0 ? 0xf4e8c8 : 0xe0cfa0)),
  laeufer_bein: (c) => c.fill((x, y) => (y % 7 === 6 ? 0xd9bd7a : x % 3 === 0 ? 0x5a4230 : 0x7a5c42)),
  // Schlickling: nasser Schlamm mit Blasen
  schlick: (c, rng) => {
    patches(c, rng, [0x4a4030, 0x5c503a, 0x6e6046, 0x565f38], 4, 0.5);
    for (let i = 0; i < 6; i++) c.set(rng.int(1, 14), rng.int(1, 14), 0x8c8060);
  },
  schlick_gesicht: face((c, rng) => patches(c, rng, [0x4a4030, 0x5c503a, 0x6e6046], 4, 0.5), ['...........', '.gG.....Gg.', '.gg.....gg.', '...........', '..k.k.k.k..'], { g: 0xc8d85a, G: 0xf8ffc0, k: 0x1c160e }),
  schilfhalm: (c) => c.fill((_x, y) => (y < 3 ? 0x6e4a28 : y % 4 === 0 ? 0x9cb04c : 0x7a943c)),
  // Wanderkrämer und Marktkröte
  kraemer_mantel: (c, rng) => {
    // Flickenmantel: jedes Stück eine andere Farbe, mit Nähten
    const pal = [0x3a7a78, 0xb0583a, 0xd0a040, 0x5a4a88, 0x4a7a44, 0x8a3a4a];
    c.fill((x, y) => {
      const [u, v] = [x >> 2, y >> 2];
      if (x % 4 === 3 || y % 4 === 3) return 0x2a2430;
      return shade(pal[(u * 5 + v * 3 + ((u * v) % 2)) % pal.length], (x + y) % 3 === 0 ? 0.92 : 1);
    });
    for (let i = 0; i < 5; i++) c.set(rng.int(0, 15), rng.int(0, 15), 0xf0e0b0);
  },
  kraemer_gesicht: face(skin, ['........', '........', '.w....w.', '.k....k.', '...nn...', '..gggg..', '.gg..gg.', '.gggggg.', '..gggg..'], { w: 0xffffff, k: 0x3a2a1c, n: 0xc48a64, g: 0xb8b0a4 }),
  kraemer_hut: cloth(0x2f4a5c, 0xd8b050),
  kroete: (c, rng) => {
    patches(c, rng, [0x5a7a3a, 0x6a8c44, 0x4c6a32], 4, 0.4);
    for (let i = 0; i < 9; i++) {
      const [x, y] = [rng.int(0, 14), rng.int(0, 14)];
      c.set(x, y, 0x88a85a);
      c.set(x + 1, y, 0x9abc6a);
      c.set(x, y + 1, 0x3e582a);
    }
  },
  kroete_bauch: hide([0xc8c088, 0xd8d09c, 0xb4ac78]),
  kroete_maul: face((c, rng) => patches(c, rng, [0x5a7a3a, 0x6a8c44], 4, 0.4), ['................', '..kk........kk..', '................', 'dddddddddddddddd', 'bbbbbbbbbbbbbbbb', 'bbbbbbbbbbbbbbbb', 'bbbbbbbbbbbbbbbb'], { k: 0x2c3a1c, d: 0x34481e, b: 0xc8c088 }),
  kroete_auge: face(plain(0xe8b830), ['....', '.kk.', '.kk.', '....'], { k: 0x181410 }),
  markise: (c) => c.fill((x, y) => (y % 8 === 7 ? 0x9a2c28 : (x >> 1) % 2 ? 0xf0e6d4 : 0xc8403a)),
  ladenkiste: (c) => c.fill((x, y) => (y % 5 === 4 || x % 8 === 7 ? 0x4a3018 : (x * 3 + y) % 7 === 0 ? 0x9a6e40 : 0x86602f)),
  ladenlicht: plain(0xffe08a),
  // Schattling und Nachtvogt
  schattling: hide([0x241c34, 0x322748, 0x1a1428]),
  schattling_saum: (c, rng) => {
    patches(c, rng, [0x241c34, 0x322748, 0x1a1428], 4, 0.5);
    for (let x = 0; x < S; x += 2) for (let y = 1 + ((x * 5) % 3); y < 5; y++) c.set(x, y, 0x0e0a18);
  },
  schattling_gesicht: face(hide([0x120c1e, 0x1a1428, 0x120c1e]), ['.......', '.......', '.ww.ww.', '.wW.Ww.', '.......', '..vvv..'], { w: 0xa8f0d8, W: 0xffffff, v: 0x4a3a6a }),
  schattling_hand: plain(0x6a5a8a),
  vogt: (c) => c.fill((x, y) => (y % 8 === 7 || x % 8 === 7 ? 0x1e2230 : (x + y * 3) % 13 === 0 ? 0x5a647c : y % 8 === 0 ? 0x4a546c : 0x363e54)),
  vogt_umhang: (c, rng) => {
    patches(c, rng, [0x3a2a6a, 0x46347c, 0x2e2058], 4, 0.4);
    for (let y = 0; y < S; y++) c.set((y * 7) % S, y, 0x5c489a);
  },
  vogt_gesicht: face((c) => c.fill((x, y) => ((x + y) % 7 === 0 ? 0x4a546c : 0x363e54)), ['.........', '.........', '.kkkkkkk.', '.kaakaak.', '.kkkkkkk.', '...kkk...', '...k.k...', '...k.k...'], { k: 0x0c0e16, a: 0xff7a3a }),
  geweih: stem(0xcabb9a, 0xa8966e),
  vogt_horn: stem(0xe6dcc4, 0xb8a888),
  // Irrlicht: heller Kern, zwei blasse Hüllen
  irrlicht_kern: plain(0xf4fffc),
  irrlicht: (c) => c.fill((x, y) => ((x + y) % 4 === 0 ? 0xd8fff6 : (x * 3 + y) % 5 < 2 ? 0x7ae8d8 : 0x9af4e6)),
  irrlicht_rand: (c) => c.fill((x, y) => ((x * 5 + y * 3) % 7 < 3 ? 0x3ab8b0 : 0x58d0c4)),
  // Glutfalter
  falter_fluegel: (c) => c.fill((x, y) => ((x + y) % 6 === 0 ? 0x5a3018 : (x * 3 + y) % 7 < 2 ? 0xffd878 : 0xff9a2e)),
  falter_leib: plain(0x5a3018),
  falter_glut: plain(0xfff2b8),
  // Fahlfalter und Fahlmotte: staubiger Pelz, fahle Flügel mit dunklen Adern und Augenflecken
  motte_pelz: (c, rng) => {
    patches(c, rng, [0x9a9078, 0xb0a68c, 0xc6bca2, 0xd8d0b8], 4, 0.5);
    for (let y = 0; y < S; y += 4) for (let x = 0; x < S; x++) if ((x + y) % 3) c.set(x, y, 0x857b64);
  },
  motte_kragen: (c, rng) => {
    patches(c, rng, [0xcfc6ae, 0xe0d8c4, 0xf0eadc], 4, 0.5);
    for (let x = 0; x < S; x += 2) for (let y = 0; y < S; y += 5) c.set(x, y, 0xa89e86);
  },
  motte_gesicht: face(hide([0x9a9078, 0xb0a68c, 0xc6bca2]), ['..........', '.kkk..kkk.', 'kKrkk.kkrK', 'kkkkk.kkkk', '.kkk..kkk.', '....dd....', '...d..d...', '..d....d..', '..........'], { k: 0x14101c, K: 0x8a5cff, r: 0xe0c8ff, d: 0x5a503c }),
  motte_gesicht_klein: face(hide([0x9a9078, 0xb0a68c]), ['...', 'k.k', '...'], { k: 0x5a2a9a }),
  motte_fuehler: (c) => c.fill((x, y) => ((x + y) % 3 === 0 ? 0xe0d8c4 : 0x6e6450)),
  motte_fluegel: (c, rng) => {
    patches(c, rng, [0xa89e88, 0xbab09a, 0xccc4b0], 4, 0.5);
    for (let i = 0; i < S; i++) {
      c.set(i, (i * 5) % 16, 0x6e6450);
      c.set(i, 0, 0x5a503c);
    }
  },
  motte_fluegel_hinten: (c, rng) => {
    patches(c, rng, [0x8a7f98, 0xa094b0, 0xb6aac4], 4, 0.5);
    for (let i = 0; i < S; i++) c.set((i * 3) % 16, i, 0x5a4e6c);
  },
  motte_auge: (c, rng) => {
    patches(c, rng, [0xa89e88, 0xbab09a, 0xccc4b0], 4, 0.5);
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const d = Math.hypot(x - 9, y - 7.5);
        if (d < 1.4) c.set(x, y, 0xf4ecff);
        else if (d < 3) c.set(x, y, 0x2a1840);
        else if (d < 4.2) c.set(x, y, 0x8a5cc8);
        else if (d < 5) c.set(x, y, 0x4a3c50);
        else if ((x * 5 + y) % 16 === 0) c.set(x, y, 0x6e6450);
      }
  },
  // Steppenhüpfer: helles Fell (wird eingefärbt), cremefarbener Bauch, grosse Ohren
  huepfer: (c, rng) => {
    patches(c, rng, [0xd8d0c2, 0xe6dfd2, 0xf2ece0], 4, 0.45);
    for (let i = 0; i < 18; i++) {
      const [x, y] = [rng.int(0, 15), rng.int(0, 14)];
      c.set(x, y, 0xb8ae9c);
      c.set(x, y + 1, 0xc8bfae);
    }
  },
  huepfer_bauch: hide([0xf6f0e2, 0xfffaf0, 0xece4d2]),
  huepfer_gesicht: face(hide([0xd8d0c2, 0xe6dfd2, 0xf2ece0]), ['........', 'dddddddd', 'wkk..kkw', 'wKk..kKw', 'wkk..kkw', '........', '.f....f.', 'ffffffff'], { w: 0xffffff, k: 0x1a1410, K: 0xffffff, d: 0xa89c88, f: 0xfffaf0 }),
  huepfer_nase: face(plain(0xfffaf0), ['....', '.pp.', '.kk.', '....'], { p: 0xe89a94, k: 0x4a2a26 }),
  huepfer_ohr: (c) => c.fill((x, y) => (x % 8 === 0 || x % 8 === 5 || y === 0 ? 0xb8ae9c : (x + y) % 5 ? 0xf0b8a8 : 0xe0a090)),
  huepfer_pfote: (c) => c.fill((x, y) => ((x + y) % 5 === 0 ? 0xe4d8c4 : 0xf6eee0)),
  huepfer_quaste: (c) => c.fill((x, y) => (y % 6 < 3 ? ((x + y) % 4 ? 0x4a3828 : 0x5e4a36) : (x + y) % 4 ? 0xfaf4e6 : 0xe6dcc8)),
  sattel_leder: (c, rng) => {
    patches(c, rng, [0x7a421e, 0x8e5026, 0xa05e30], 4, 0.45);
    for (let x = 0; x < S; x++) c.set(x, 0, 0xc88a50);
  },
  sattel_decke: (c) => c.fill((x, y) => (y % 8 === 1 || y % 8 === 6 ? 0xf0c65a : (x + (y >> 1)) % 6 < 2 && y % 8 > 2 && y % 8 < 5 ? 0xf0c65a : 0x2f7d74)),
  metall: (c) => c.fill((x, y) => (y % 8 === 0 ? 0xffffff : y % 8 === 7 ? 0xa8a8a8 : (x + y) % 9 === 0 ? 0xf4f4f4 : 0xd8d8d8)),
};

export const MOB_SKINS: string[] = Object.keys(PAINTERS);
export function mobSkin(name: string): number {
  const i = MOB_SKINS.indexOf(name);
  if (i < 0) throw new Error(`Unbekannte Oberfläche: ${name}`);
  return i;
}

/** Alle Kacheln hintereinander (RGBA) für ein Texture Array. */
export function paintMobSkins(): Uint8Array {
  const out = new Uint8Array(S * S * 4 * MOB_SKINS.length);
  MOB_SKINS.forEach((name, i) => {
    const c = new Canvas();
    PAINTERS[name](c, new Rng(hashString(`skin:${name}`)));
    for (let k = 3; k < c.data.length; k += 4) c.data[k] = 255;
    out.set(c.data, i * S * S * 4);
  });
  return out;
}
