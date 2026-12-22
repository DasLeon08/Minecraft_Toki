/** Texturen für Dörfer und Gleise (Version 0.5). */
import type { TextureName } from '../registry/textures';
import { bevel, cut, ramp, S, shade, sprite, tileNoise, type Canvas, type Painter } from './canvas';

const WOOD = [0x5a3d22, 0x6e4c2b, 0x845d36];
const STEEL = [0x6c7280, 0x9aa1b0, 0xd4dae6];

/** Schwelle mit Maserung; `k` = Zeile innerhalb der Schwelle. */
const sleeper = (x: number, k: number): number => (k === 1 ? WOOD[0] : (x * 5) % 7 === 0 ? WOOD[1] : WOOD[2]);

const straight = (middle?: (c: Canvas) => void): Painter =>
  cut((c) => {
    for (const y0 of [1, 5, 9, 13]) for (let x = 1; x < 15; x++) for (let k = 0; k < 2; k++) c.set(x, y0 + k, sleeper(x + y0, k));
    middle?.(c);
    for (const x0 of [3, 11])
      for (let y = 0; y < S; y++) {
        c.set(x0, y, STEEL[1]);
        c.set(x0 + 1, y, y % 4 === 1 ? STEEL[1] : STEEL[2]);
        if (y % 4 === 3) c.set(x0, y, STEEL[0]);
      }
  });

/** Kurve von unten (Süden) nach rechts (Osten): Kreisbögen um die Ecke rechts unten. */
const curve: Painter = cut((c) => {
  const each = (fn: (x: number, y: number, r: number, a: number) => void): void => {
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) fn(x, y, Math.hypot(15.5 - x, 15.5 - y), Math.atan2(15.5 - y, 15.5 - x) / (Math.PI / 2));
  };
  each((x, y, r, a) => {
    const w = (a * 4) % 1;
    if (r > 1.6 && r < 14.8 && w > 0.28 && w < 0.72) c.set(x, y, w > 0.58 ? WOOD[0] : (x * 5 + y * 3) % 7 === 0 ? WOOD[1] : WOOD[2]);
  });
  each((x, y, r, a) => {
    if ((r >= 3.4 && r < 5.2) || (r >= 11.2 && r < 13)) c.set(x, y, (r >= 4.3 && r < 5.2) || r >= 12.1 ? STEEL[1] : (a * 12) % 3 < 0.8 ? STEEL[1] : STEEL[2]);
  });
});

/** Mittelschiene der Triebschiene: Pfeile aus Glimm, hell oder erloschen. */
const drive = (on: boolean): Painter =>
  straight((c) => {
    const [d, m, h] = on ? [0xb87420, 0xffb63a, 0xfff0a6] : [0x3a2a1c, 0x5e4426, 0x74552e];
    for (let y = 0; y < S; y++) for (let x = 6; x < 10; x++) c.set(x, y, x === 6 || x === 9 ? d : m);
    for (const y0 of [2, 10]) for (const [x, y] of [[7, 0], [8, 0], [6, 1], [9, 1], [7, 2], [8, 2]]) c.set(x, y0 + y, h);
  });
const sensor = (on: boolean): Painter =>
  straight((c) => {
    for (let y = 4; y < 12; y++) for (let x = 6; x < 10; x++) c.set(x, y, y === 4 || y === 11 || x === 6 || x === 9 ? 0x6e6b78 : on ? 0xffb63a : 0xa8a5b0);
    c.set(7, 7, on ? 0xfff0a6 : 0xc8c5d0);
  });

const bell: Painter = (c, rng) => {
  const n = tileNoise(rng, 8);
  c.fill((x, y) => (y === 4 || y === 12 ? 0x9a6420 : ramp([0xb87c2a, 0xd29a3a, 0xe8b650, 0xf6d074], n(x, y) * 0.99)));
  bevel(c, 0xffe49a, 0x8a5a1c);
};

/** Schnur mit drei Wimpeln in Rot, Gelb und Blau. */
const pennants: Painter = cut((c) => {
  for (let x = 0; x < S; x++) c.set(x, x % 8 < 2 || x % 8 > 5 ? 1 : 2, 0xe8dcc0);
  const colors = [0xd8503c, 0xf0c040, 0x3f74c8];
  [0, 5, 10].forEach((x0, i) => {
    for (let y = 0; y < 8; y++) {
      const half = 2.6 - y * 0.33;
      for (let x = 0; x < 6; x++) if (Math.abs(x - 2.5) <= half) c.set(x0 + x, 2 + y, x < 2 ? shade(colors[i], 1.12) : x > 3 ? shade(colors[i], 0.82) : colors[i]);
    }
  });
});

export const DORF_BLOCK_PAINTERS: Partial<Record<TextureName, Painter>> = {
  schiene: straight(),
  schiene_kurve: curve,
  triebschiene: drive(false),
  triebschiene_an: drive(true),
  meldeschiene: sensor(false),
  meldeschiene_an: sensor(true),
  glocke: bell,
  wimpel: pennants,
};

export const DORF_ITEM_PAINTERS: Partial<Record<TextureName, Painter>> = {
  lore: sprite(
    ['', '', '', 'dd............dd', 'dld..........dld', 'dmldddddddddddld', 'dmmllllllllllmmd', 'dkmmmmmmmmmmmmkd', '.dbbbbbbbbbbbbd.', '.dmsmmmsmmmsmmd.', '.dmmmmmmmmmmmmd.', '..dddddddddddd..', '...doo....ood...', '...oOOo..oOOo...', '....oo....oo....'],
    { d: 0x3c4150, l: 0xd4dae6, m: 0x9aa1b0, k: 0x6c7280, s: 0x6c7280, b: 0xd07a4a, o: 0x2a2830, O: 0xe0a44a },
  ),
  // Zerknitterter Zettel: Weg, Baum und ein rotes Kreuz
  lageskizze: sprite(
    ['', '..eeeeeeeeeee...', '.eppppppppppPe..', '.eptppppppppPe..', '.etttpppprprPe..', '.eptpppppprpPe..', '.epwppppprprPe..', '.eppkkpppppppe..', '.epppppkkppkpe..', '.epbbpppppkppe..', '.ebbbbppppppPe..', '.epbbppppppPPe..', '.eppppppppPPee..', '..eeeeeeeeeee...'],
    { e: 0x6e5230, p: 0xe8d6a8, P: 0xd0b880, t: 0x5a8a3c, w: 0x6e4a28, r: 0xd0402c, k: 0x6a5a40, b: 0x4a80b8 },
  ),
};
