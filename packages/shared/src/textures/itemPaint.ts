/** Item-Sprites: eigene Pixelmasken ('.' = durchsichtig). */
import { NACHT_ITEM_PAINTERS } from './nachtPaint';
import type { TextureName } from '../registry/textures';
import { shade, sprite, type Painter } from './canvas';
import { DEKO_ITEM_PAINTERS } from './dekoPaint';
import { RIM_ITEM_PAINTERS } from './rimPaint';
import { DORF_ITEM_PAINTERS } from './dorfPaint';
import { HOEHLE_ITEM_PAINTERS } from './hoehlePaint';
import { ITEM_PAINTERS_3 } from './itemPaint3';

const HANDLE = { h: 0x9a6c40, H: 0x5e4024 };
const TIER_PAL: Record<string, { d: number; m: number; l: number }> = {
  holz: { d: 0x5e4024, m: 0x9b6e3f, l: 0xc99c66 },
  stein: { d: 0x4b4852, m: 0x7a7685, l: 0xa6a2b0 },
  eisen: { d: 0x7f838d, m: 0xc3c7cf, l: 0xf2f4f7 },
  lumit: { d: 0x4e2780, m: 0x9558d4, l: 0xdcb8ff },
  leder: { d: 0x5e3116, m: 0xa8622f, l: 0xcf8a50 },
  kupfer: { d: 0x8a4424, m: 0xd07a4a, l: 0xf4b48c },
};

const TOOL_MASKS: Record<string, string[]> = {
  spitzhacke: [
    '................',
    '....dmmmmmmd....',
    '...dmllllllmd...',
    '..dmm..hH..mmd..',
    '..dm...Hh...md..',
    '..d....hH....d..',
    '.......Hh.......',
    '.......hH.......',
    '.......Hh.......',
    '.......hH.......',
    '.......Hh.......',
    '.......hH.......',
    '.......Hh.......',
    '.......hH.......',
    '.......HH.......',
  ],
  schaufel: [
    '................',
    '......dmmd......',
    '.....dmllmd.....',
    '.....dmllmd.....',
    '.....dmmmmd.....',
    '......dmmd......',
    '.......hH.......',
    '.......Hh.......',
    '.......hH.......',
    '.......Hh.......',
    '.......hH.......',
    '.......Hh.......',
    '.......hH.......',
    '......dHHd......',
    '.......dd.......',
  ],
  axt: [
    '................',
    '........dmmd....',
    '.......hdmlmd...',
    '.......Hdmllmd..',
    '.......hdmllmd..',
    '.......Hdmlmd...',
    '.......hHdmd....',
    '.......Hh.......',
    '.......hH.......',
    '.......Hh.......',
    '.......hH.......',
    '.......Hh.......',
    '.......hH.......',
    '.......Hh.......',
    '.......HH.......',
  ],
  schwert: [
    '................',
    '.......dd.......',
    '......dlmd......',
    '......dlmd......',
    '......dlmd......',
    '......dlmd......',
    '......dlmd......',
    '......dlmd......',
    '......dlmd......',
    '....dddmmddd....',
    '....dmmmmmmd....',
    '.......Hh.......',
    '.......hH.......',
    '.......Hh.......',
    '......dmmd......',
  ],
};

const ARMOR_MASKS: Record<string, string[]> = {
  helm: ['', '', '', '....dddddddd....', '...dmmllllmmd...', '...dmlmmmmlmd...', '...dmd....dmd...', '...dmd....dmd...', '...ddd....ddd...'],
  brustpanzer: [
    '',
    '...ddd....ddd...',
    '..dmmd....dmmd..',
    '..dmlmddddmlmd..',
    '..dmllmmmmllmd..',
    '...dmlmmmmlmd...',
    '...dmmmmmmmmd...',
    '...dmmlmmlmmd...',
    '...dmmmmmmmmd...',
    '...dmmmmmmmmd...',
    '...dmmmmmmmmd...',
    '...dddddddddd...',
  ],
  beinschutz: [
    '',
    '...dddddddddd...',
    '...dmmllllmmd...',
    '...dmmmmmmmmd...',
    '...dmmmddmmmd...',
    '...dmmd..dmmd...',
    '...dmld..dlmd...',
    '...dmmd..dmmd...',
    '...dmmd..dmmd...',
    '...dmld..dlmd...',
    '...dmmd..dmmd...',
    '...dddd..dddd...',
  ],
  stiefel: ['', '', '', '', '', '', '...ddd....ddd...', '...dmd....dmd...', '...dld....dld...', '..dmmd....dmmd..', '.dmmmd....dmmmd.', '.ddddd....ddddd.'],
};


const HOE_MASK = [
  '................',
  '....dmmmmd......',
  '...dmllllmd.....',
  '...dmdddhHd.....',
  '...dd...Hh......',
  '........hH......',
  '........Hh......',
  '........hH......',
  '........Hh......',
  '........hH......',
  '........Hh......',
  '........hH......',
  '........Hh......',
  '........hH......',
  '........HH......',
];
TOOL_MASKS.hacke = HOE_MASK;

const tool = (tier: string, type: string): Painter => sprite(TOOL_MASKS[type], { ...TIER_PAL[tier], ...HANDLE });
const armor = (tier: string, part: string): Painter => sprite(ARMOR_MASKS[part], TIER_PAL[tier]);

const stick = sprite(
  [
    '',
    '.............Hh.',
    '............hH..',
    '...........Hh...',
    '..........hH....',
    '.........Hh.....',
    '........hH......',
    '.......Hh.......',
    '......hH........',
    '.....Hh.........',
    '....hH..........',
    '...Hh...........',
    '..hH............',
  ],
  HANDLE,
);

const coal = sprite(
  ['', '', '', '.....dddd.......', '...ddmmmmdd.....', '..dmmlmmmmmd....', '..dmllmmmdmmd...', '.dmmlmmmmmmmd...', '.dmmmmmdmmmmd...', '.dmmmmmmmmmd....', '..ddmmmmmdd.....', '....ddddd.......'],
  { d: 0x121014, m: 0x2b2830, l: 0x57525f },
);

const ingot = sprite(
  ['', '', '', '', '', '.....dddddddd...', '....dllllllmd...', '...dlmmmmmmmd...', '..dlmmmmmmmd....', '..dmmmmmmmdd....', '..dddddddd......'],
  TIER_PAL.eisen,
);

const lumitGem = sprite(
  ['', '', '.......dd.......', '......dlld......', '.....dllmmd.....', '....dllmmmmd....', '...dllmmmmmmd...', '...dlmmmmmmdd...', '....dmmmmmdd....', '.....dmmmdd.....', '......dmdd......', '.......dd.......'],
  TIER_PAL.lumit,
);

const apple = sprite(
  [
    '',
    '',
    '.......H........',
    '.......Hgg......',
    '....rrrHrrr.....',
    '...rlrrrrrrr....',
    '..rllrrrrrrrr...',
    '..rlrrrrrrrrr...',
    '..rrrrrrrrrrr...',
    '..rrrrrrrrrrd...',
    '...rrrrrrrrd....',
    '....rrdrrdd.....',
  ],
  { r: 0xc8342c, l: 0xf08a6a, d: 0x86211c, H: 0x4f351f, g: 0x4c9a38 },
);

const berries = sprite(
  ['', '', '', '......gg........', '.....g..g.......', '....bb...bb.....', '...blbb.blbb....', '...bbbb.bbbb....', '....bb...bb.....', '.......bb.......', '......blbb......', '......bbbb......', '.......bb.......'],
  { b: 0x2a3f9a, l: 0x8aa0f0, g: 0x3e8a30 },
);


const INGOT = ['', '', '', '', '', '.....dddddddd...', '....dllllllmd...', '...dlmmmmmmmd...', '..dlmmmmmmmd....', '..dmmmmmmmdd....', '..dddddddd......'];
const barren = (m: number): Painter => sprite(INGOT, { d: shade(m, 0.55), m, l: shade(m, 1.3) });

const MEAT = ['', '', '', '......ddddd.....', '....ddmmmmmd....', '...dmmllmmmmd...', '..dmmlmmmmmmd...', '..dmmmmfmmmmd...', '..dmmmffmmmd....', '...dmmmmmmd.bb..', '....ddmmdd.bBb..', '......dd..bbb...', '...........b....'];
const meat = (raw: boolean, tint: number): Painter => sprite(MEAT, raw ? { d: shade(tint, 0.6), m: tint, l: shade(tint, 1.28), f: 0xf8dcd0, b: 0xf2ead8, B: 0xd6cab0 } : { d: 0x3f210e, m: shade(tint, 0.62), l: shade(tint, 0.92), f: 0xd89a58, b: 0xf2ead8, B: 0xd6cab0 });
const WING = ['', '', '', '.....ddddd......', '....dmmmmmd.....', '...dmllmmmmd....', '...dmlmmmmmd....', '...dmmmmmmmd....', '....dmmmmmd.....', '.....ddmmd......', '.......dmd......', '........bb......', '........bBb.....', '.........bb.....'];
const wing = (raw: boolean): Painter => sprite(WING, raw ? { d: 0xb0705a, m: 0xf0b8a0, l: 0xffdccc, b: 0xf2ead8, B: 0xd6cab0 } : { d: 0x5a2f12, m: 0xb8702c, l: 0xe0a050, b: 0xf2ead8, B: 0xd6cab0 });

const BUCKET = ['', '', '...kkkkkkkkkk...', '..k..........k..', '..kccccccccckk..', '..kdccccccccdk..', '...dmlmmmmmmd...', '...dmlmmmmmmd...', '...dmlmmmmmmd...', '....dmlmmmmd....', '....dmlmmmmd....', '....dmlmmmmd....', '.....dmmmmd.....', '.....dddddd.....'];
const bucket = (content: number): Painter => sprite(BUCKET, { k: 0x7f838d, c: content, d: 0x6a6e78, m: 0xb9bdc7, l: 0xf2f4f7 });

const BOW_ROWS = ['', '......HhHH......', '....Hh....Ht....', '...Hh......t....', '..Hh.......t....', '..hH.......t....', '.Hh........t....', '.hH........t....', '.Hh........t....', '.hH........t....', '..Hh.......t....', '..hH.......t....', '...Hh......t....', '....Hh....Ht....', '......HhHH......'];
/** Bogen; gespannt knickt die Sehne bis zur Spalte `nock` ein, der Pfeil reicht bis `tip`. */
function bow(nock = 0, tip = 0): Painter {
  const rows = BOW_ROWS.map((r) => [...r.padEnd(16, '.')]);
  if (nock) {
    for (let y = 1; y < 15; y++) for (let x = 11; x < 16; x++) if (rows[y][x] === 't') rows[y][x] = '.';
    for (let y = 2; y <= 13; y++) rows[y][Math.round(nock - (Math.abs(y - 7.5) - 0.5) * ((nock - 11) / 5))] = 't';
    for (let x = tip + 2; x < nock; x++) rows[7][x] = 'w';
    rows[7][tip] = rows[7][tip + 1] = 's';
    rows[6][tip + 1] = rows[8][tip + 1] = 's';
    rows[6][nock - 1] = rows[8][nock - 1] = 'f';
  }
  return sprite(rows.map((r) => r.join('')), { ...HANDLE, t: 0xe8ecf2, w: 0xb08850, s: 0xc3c7cf, f: 0xb84a3a });
}

const NEW: Partial<Record<TextureName, Painter>> = {
  kupferbarren: barren(0xd07a4a),
  goldbarren: barren(0xf0bd36),
  goldmuenze: sprite(['', '', '', '.....dddddd.....', '....dllllmmd....', '...dlmmmmmmmd...', '...dlmmssmmmd...', '...dlmsmmsmmd...', '...dlmsmmsmmd...', '...dlmmssmmmd...', '...dmmmmmmmmd...', '....dmmmmmmd....', '.....dddddd.....'], { d: 0x9a6a14, m: 0xf0bd36, l: 0xfff0a0, s: 0xb8861e }),
  runenkristall: sprite(['', '', '.......dd.......', '......dlmd......', '......dlmd......', '.....dllmmd.....', '..d..dlmmmd.....', '.dld.dlmmmd.d...', '.dlmddlmmmddmd..', '.dlmmdlmmmdlmd..', '..dmmdlmmddlmd..', '...dmmdmmdmmd...', '....dddddddd....'], { d: 0x0f544f, m: 0x2fc4b2, l: 0xc8fff4 }),
  leder: sprite(['', '', '', '...dd......dd...', '..dmmddddddmmd..', '..dmlllmmmmmmd..', '...dmlmmmmmmd...', '...dmlmmmmmmd...', '...dmmmmmmmmd...', '...dmmmmmmmmd...', '..dmmmmmmmmmmd..', '..dmmdddddmmmd..', '...dd.....ddd...'], { d: 0x5e3116, m: 0xa8622f, l: 0xcf8a50 }),
  feder: sprite(['', '............ww..', '..........wwWw..', '.........wwWww..', '........wwWwww..', '.......wwWwww...', '......wwWwww....', '.....wwWwww.....', '.....wWwww......', '....wWwww.......', '....Wwww........', '...kW...........', '..k.............', '.k..............'], { w: 0xf4f4f8, W: 0xc6cad8, k: 0x9a8c74 }),
  faden: sprite(['', '', '..........ww....', '........ww..w...', '.......w....w...', '......w....w....', '..ww..w...w.....', '.w..w..w.w......', '.w...w..w.......', '..w...ww.w......', '...w......w.....', '....w....w......', '.....wwww.......'], { w: 0xeef0f4 }),
  moosklumpen: sprite(['', '', '', '', '.....dddd.......', '...ddmlmmdd.....', '..dmllmmmmmd....', '.dmlmmgmmmmmd...', '.dmmmmmmgmmmd...', '.dmgmmmmmmmmd...', '..dmmmgmmmmd....', '...ddbbbbdd.....', '.....dddd.......'], { d: 0x2f4a22, m: 0x5f8f42, l: 0x92c266, g: 0x457032, b: 0x6b4329 }),
  dorn: sprite(['', '............ll..', '...........lmd..', '..........lmd...', '.........lmmd...', '........lmmd....', '.......lmmmd....', '......lmmmd.....', '.....lmmmmd.....', '....lmmmmd......', '...gmmmmdd......', '...ggmddd.......', '....ggg.........'], { d: 0x5a4420, m: 0xa07a3c, l: 0xe0c080, g: 0x4f8f3a }),
  sporenpulver: sprite(['', '', '', '', '.......l........', '.....l..m.l.....', '......mlm.......', '....m.mmm.m.....', '...lmmmlmmmd....', '..mmmlmmmmmmd...', '.dmmmmmmlmmmmd..', '.dmmlmmmmmmmdd..', '..dddddddddd....'], { d: 0x6a2850, m: 0xc05a92, l: 0xf6b0d4 }),
  feuerstein: sprite(['', '', '', '.......ddd......', '.....ddlmmd.....', '....dllmmmmd....', '...dlmmmmmmd....', '...dmmmmdmmd....', '...dmmmdmmmd....', '....dmmmmmd.....', '.....dmmmd......', '......ddd.......'], { d: 0x1d1d24, m: 0x474a56, l: 0x9aa0b0 }),
  papier: sprite(['', '', '...wwwwwwwwww...', '...wlllllllwd...', '...wlkkkkklwd...', '...wlllllllwd...', '...wlkkkkllwd...', '...wlllllllwd...', '...wlkkkkklwd...', '...wlllllllwd...', '...wlkkklllwd...', '...wlllllllwd...', '...wwwwwwwwwd...', '....dddddddd....'], { w: 0xe4e0d2, l: 0xfaf8f0, k: 0xb8b4a8, d: 0xb0aa98 }),
  buch: sprite(['', '', '..ddddddddddd...', '..dmmmmmmmmmdw..', '..dmllllllmmdw..', '..dmmmmmmmmmdw..', '..dmmmyyymmmdw..', '..dmmyymyymmdw..', '..dmmmyyymmmdw..', '..dmmmmmmmmmdw..', '..dmmmmmmmmmdw..', '..dmmmmmmmmmdw..', '..dddddddddddw..', '...wwwwwwwwwww..'], { d: 0x5a1e2c, m: 0x9a3a4c, l: 0xc86a78, y: 0xf0c850, w: 0xf0ead8 }),
  schale: sprite(['', '', '', '', '', '', '..dddddddddddd..', '..dmllllllllmd..', '..dmmmmmmmmmmd..', '...dmmmmmmmmd...', '...dmmmmmmmmd...', '....dmmmmmmd....', '.....dddddd.....'], { d: 0x4f351f, m: 0xa87846, l: 0x6b4a2b }),
  kompost: sprite(['', '', '', '', '', '......dd........', '....ddmgdd......', '...dmmmmmmd.....', '..dmgmmmmgmd....', '.dmmmmgmmmmmd...', '.dmgmmmmmgmmdd..', 'dmmmmmgmmmmmmmd.', 'dddddddddddddd..'], { d: 0x2f1f12, m: 0x5a3e26, g: 0x7fb04a }),
  weizensamen: sprite(['', '', '', '', '.....ll.........', '....lmd...ll....', '....mdd..lmd....', '.........mdd....', '..ll...ll.......', '.lmd..lmd...ll..', '.mdd..mdd..lmd..', '...........mdd..', '....ll..........', '...lmd..........', '...mdd..........'], { l: 0xd8e08a, m: 0x9ab048, d: 0x5e7a2c }),
  kuerbiskerne: sprite(['', '', '', '....ll..........', '...lmmd...ll....', '...lmmd..lmmd...', '....dd...lmmd...', '..........dd....', '..ll....ll......', '.lmmd..lmmd.....', '.lmmd..lmmd.....', '..dd....dd......'], { l: 0xfff8e0, m: 0xecdcae, d: 0xb89a60 }),
  weizengarbe: sprite(['', '...y..y..y......', '..yYy.yYy.y.....', '..Yy.yYy.yYy....', '...yYyYyYyYy....', '....yYyYyYy.....', '....yyyyyyy.....', '.....yYyYy......', '.....rrrrr......', '.....RRRRR......', '.....yYyYy......', '....yyYyYyy.....', '....yYyyyYy.....', '...yY.yYy.Yy....'], { y: 0xecca60, Y: 0xc49a34, r: 0xb85e3e, R: 0x8a4028 }),
  karotte: sprite(['', '..........g..g..', '.........g.gg...', '........ggGg.g..', '.........Ggg....', '.......ooog.....', '......olooo.....', '.....olooD......', '.....ooooD......', '....olooD.......', '....oooD........', '...oooD.........', '...ooD..........', '..oD............', '..D.............'], { o: 0xf08a2c, l: 0xffb866, D: 0xb85e14, g: 0x66b44e, G: 0x3f8a33 }),
  ei: sprite(['', '', '', '......dddd......', '.....dllmmd.....', '....dllmmmmd....', '....dlmmmmmd....', '...dlmmmmmmmd...', '...dlmmmmsmmd...', '...dmmmmmmmmd...', '...dmmsmmmmmd...', '....dmmmmmmd....', '.....dddddd.....'], { d: 0x9a7c58, m: 0xecd2b0, l: 0xfff2e0, s: 0xc89a70 }),
  pfeil: sprite(['', '............kk..', '...........klk..', '..........hkk...', '.........hH.....', '........hH......', '.......hH.......', '......hH........', '.....hH.........', '..w.hH..........', '..wwH...........', '..Wwww..........', '...WWww.........'], { k: 0x3a3d48, l: 0xa0a6b4, ...HANDLE, w: 0xf4f4f8, W: 0xb8bccc }),
  eimer: bucket(0x4a4e58),
  wassereimer: bucket(0x3879d4),
  lavaeimer: bucket(0xf08a24),
  milcheimer: bucket(0xfbfaf4),
  bogen: bow(),
  bogen_zug1: bow(12, 1),
  bogen_zug2: bow(13, 2),
  bogen_zug3: bow(14, 3),
  schere: sprite(['', '', '..........dl....', '.........dld....', '..dl....dld.....', '...dl..dld......', '....dldld.......', '.....dkd........', '....dldld.......', '...rr..rr.......', '..r..rr..r......', '..r..rr..r......', '...rr..rr.......'], { d: 0x7f838d, l: 0xf2f4f7, k: 0x3a3d48, r: 0xb84a3a }),
  feuerstahl: sprite(['', '', '....dddddd......', '...dllllmmd.....', '..dlm...dmd.....', '..dlm....d......', '..dmm.......y...', '..dmmd....yYy...', '...dmmddd..y....', '....dmmmd.......', '.....ddd.kkk....', '........klmmk...', '.......klmmmk...', '........kkkk....'], { d: 0x7f838d, m: 0xc3c7cf, l: 0xf2f4f7, k: 0x1d1d24, y: 0xffb22e, Y: 0xfff0a0 }),
  grunzel_roh: meat(true, 0xf08a90),
  grunzel_gebraten: meat(false, 0xf0a058),
  hornrind_roh: meat(true, 0xd0483e),
  hornrind_gebraten: meat(false, 0xb06a38),
  wollbock_roh: meat(true, 0xc85a5a),
  wollbock_gebraten: meat(false, 0xc88444),
  pickhuhn_roh: wing(true),
  pickhuhn_gebraten: wing(false),
  brot: sprite(['', '', '', '', '......dddddd....', '....ddlllmmmd...', '...dlldmmdmmd...', '..dllmmmmmmmmd..', '..dlmmdmmdmmmd..', '..dmmmmmmmmmd...', '..dmmmmmmmdd....', '...ddddddd......'], { d: 0x7a4a18, m: 0xcf8e3e, l: 0xf0be72 }),
  pilzeintopf: sprite(['', '', '', '......o..o......', '.....o..o.......', '..dddddddddddd..', '..dsspsscsspsd..', '..dmssssspssmd..', '..dmmmmmmmmmmd..', '...dmmmmmmmmd...', '...dmmmmmmmmd...', '....dmmmmmmd....', '.....dddddd.....'], { d: 0x4f351f, m: 0xa87846, s: 0xc08050, p: 0xe8a0b8, c: 0xe8d0a0, o: 0xd8dce4 }),
  kuerbiskuchen: sprite(['', '', '', '', '....cccccccc....', '..cclolololocc..', '.cooooowooooooc.', '.coooowwwoooooc.', '.cooooowoooooocc', '..cccccccccccc..', '..ddcddcddcddc..', '...dddddddddd...'], { c: 0xd89a4a, o: 0xe07a24, l: 0xf4a04c, w: 0xfff6ea, d: 0xa86a2c }),
  goldapfel: sprite(['', '', '.......H........', '.......Hgg......', '....rrrHrrr.....', '...rllrrrrrr....', '..rllrrrrrrrr...', '..rlrrrrrrrrr...', '..rrrrrrrrrrr...', '..rrrrrrrrrrd...', '...rrrrrrrrd....', '....rrdrrdd.....'], { r: 0xf0bd36, l: 0xfff4b8, d: 0xa8741a, H: 0x4f351f, g: 0x4c9a38 }),
  erfahrung: sprite(['', '', '', '', '......gggg......', '.....gllllg.....', '....gllwwllg....', '....glwwwwlg....', '....glwwwwlg....', '....gllwwllg....', '.....gllllg.....', '......gggg......'], { g: 0x5f9a2a, l: 0xb0e84c, w: 0xf4ffd0 }),
};

export const ITEM_PAINTERS: Partial<Record<TextureName, Painter>> = {
  ...NEW,
  ...ITEM_PAINTERS_3,
  ...DORF_ITEM_PAINTERS,
  ...HOEHLE_ITEM_PAINTERS,
  ...NACHT_ITEM_PAINTERS,
  ...DEKO_ITEM_PAINTERS,
  ...RIM_ITEM_PAINTERS,
  stock: stick,
  kohle: coal,
  eisenbarren: ingot,
  lumit: lumitGem,
  apfel: apple,
  waldbeeren: berries,
  ...Object.fromEntries(['holz', 'stein', 'eisen', 'lumit'].flatMap((t) => ['spitzhacke', 'schaufel', 'axt', 'schwert', 'hacke'].map((k) => [`${t}_${k}`, tool(t, k)]))),
  ...Object.fromEntries(['eisen', 'lumit', 'leder', 'kupfer'].flatMap((t) => ['helm', 'brustpanzer', 'beinschutz', 'stiefel'].map((k) => [`${t}_${k}`, armor(t, k)]))),
};
