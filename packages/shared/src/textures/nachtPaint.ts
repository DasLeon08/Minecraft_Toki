/** Texturen für die Neuheiten aus Version 0.7. */
import type { TextureName } from '../registry/textures';
import { sprite, type Painter } from './canvas';

export const NACHT_ITEM_PAINTERS: Partial<Record<TextureName, Painter>> = {
  // Messingrohr in zwei Auszügen, vorn die Linse
  fernglas: sprite(
    ['', '............kk..', '...........kbwk.', '..........kbbbwk', '.........kmkbbk.', '........kmlmkk..', '.......kmlmdk...', '......kklmdk....', '.....kclkdk.....', '....kcokkk......', '...kcockk.......', '..kcocdk........', '.kkocdk.........', '.kgkdk..........', '..kkk...........'],
    { k: 0x2c1c12, d: 0x7a3f1c, c: 0xb86a34, o: 0xe8a064, m: 0xc8963c, l: 0xf2d27a, b: 0x5aa8d8, w: 0xe4f6ff, g: 0x3a4a5c },
  ),
  // Sattel von der Seite: Sitz, Knauf, Decke und Steigbügel
  sattel: sprite(
    ['', '', '..kk........kk..', '.kllk......klkk.', '.klmlkkkkkkllmk.', '..kmmlllllllmmk.', '..kdmmmmmmmmmdk.', '...kddmmmmmddk..', '..rrrkddddddrrr.', '..ryrryrryrryrr.', '..rrrrrrrrrrrrr.', '....kk....kk....', '....g......g....', '...ggg....ggg...', '...g.g....g.g...', '...ggg....ggg...'],
    { k: 0x3a1f10, d: 0x6e3a1c, m: 0x96522a, l: 0xc27a42, r: 0x2f7d74, y: 0xf0c65a, g: 0xb8bcc6 },
  ),
};
