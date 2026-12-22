/** Item-Sprites ab Version 0.3: eigene Pixelmasken ('.' = durchsichtig). */
import type { TextureName } from '../registry/textures';
import { shade, sprite, type Painter } from './canvas';

const HANDLE = { h: 0x9a6c40, H: 0x5e4024 };

const FISH = ['', '', '', '..........ff....', '.....mmmmfff....', 'f..mmllllmmm....', 'fFmmlllllllmm...', '.FFmmlllllmekm..', '.FFmmmmmmmmmmm..', 'fFmmsmsmsmmmm...', 'f..mmbbbbbmm....', '....fbbbbf......', '.....ff.........'];
const fish = (m: number, l: number, fin: number, belly: number): Painter => sprite(FISH, { m, l, f: fin, F: shade(fin, 0.8), s: shade(m, 0.82), b: belly, e: 0xffffff, k: 0x141418 });

export const ITEM_PAINTERS_3: Partial<Record<TextureName, Painter>> = {
  kahn: sprite(
    ['', '', '.............o..', '............oOo.', '...........hoo..', '..........h.....', 'dd.......h....dd', 'dld.....h....dld', 'dmlddddddddddlmd', '.dmlllllllllllmd', '.dmmmmmmmmmmmmd.', '..dmmsmmmsmmmmd.', '..ddmmmmmmmmdd..', '....dddddddd....'],
    { d: 0x4a3018, m: 0x9b6e3f, l: 0xc99c66, s: 0x6e4a28, o: 0xb0834e, O: 0xd8b07a, h: 0x7a5530 },
  ),
  angel: sprite(
    ['', '..........hH....', '.........hH.t...', '........hH..t...', '.......hH...t...', '......hH....t...', '.....hH.....t...', '....hH......t...', '...hH.......t...', '..hHr.......t...', '.hHrr......rr...', 'hH.........ww...', 'H...........k...', '...........k....'],
    { ...HANDLE, t: 0xd8dce4, r: 0xd04a3a, w: 0xf4f4f8, k: 0x7f838d },
  ),
  silberling_roh: fish(0xa8b8cc, 0xdce8f4, 0x7a90b0, 0xf0f4f8),
  silberling_gebraten: fish(0x9a6234, 0xc88c50, 0x6a3e1c, 0xd8a468),
  goldbarsch_roh: fish(0xe09a2c, 0xffd060, 0xc8562a, 0xfff0c0),
  goldbarsch_gebraten: fish(0xb06a24, 0xe0a044, 0x7a3a16, 0xe8b868),
  fischeintopf: sprite(
    ['', '', '......o..o......', '.....o..o.......', '......o..o......', '..dddddddddddd..', '..dssofssscosd..', '..dmssfffssmmd..', '..dmmmmmmmmmmd..', '...dmmmmmmmmd...', '...dmmmmmmmmd...', '....dmmmmmmd....', '.....dddddd.....'],
    { d: 0x4f351f, m: 0xa87846, s: 0xe8c070, f: 0xdce8f4, c: 0xf08a2c, o: 0xd8dce4 },
  ),
  // Aufgerolltes blaues Papier mit weissem Grundriss
  bauplan: sprite(
    ['', '', '.dddddddddddd...', 'dbbbbbbbbbbbbd..', 'dbwwwwwwwwwbbd..', 'dbwbbbwbbbwbbd..', 'dbwbbbwbbbwbbd..', 'dbwbbbbbbbwbbd..', 'dbwwwbwwwwwbbdd.', 'dbbbbbbbbbbbbdLd', 'dbbwwwbbwbwbbdLd', 'dlllllllllllldLd', '.ddddddddddddLLd', '..dLLLLLLLLLLLd.', '...ddddddddddd..'],
    { d: 0x1c3a66, b: 0x2f62a8, w: 0xe8f2ff, l: 0x4a80c8, L: 0xb8d0f0 },
  ),
  kompass: sprite(
    ['', '', '.....kkkkkk.....', '....kccccccck...', '...kcwwwwwwck...', '..kcwwwrwwwwck..', '..kcwwwrwwwwck..', '..kcwwrrrwwwck..', '..kcwwwowwwwck..', '..kcwwbbbwwwck..', '..kcwwwbwwwwck..', '...kcwwbwwwck...', '....kccccccck...', '.....kkkkkk.....'],
    { k: 0x6a3a1c, c: 0xd07a4a, w: 0xf0e8d4, r: 0xe0502c, b: 0x4a5a78, o: 0x2a2830 },
  ),
};
