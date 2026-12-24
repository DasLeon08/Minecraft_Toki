/** Kleine Pixelbilder der Himmelserscheinungen fürs Naturkundebuch (16 × 16). */
import type { SkySight } from '@blockcraft/shared';

type Art = { rows: string[]; colors: Record<string, string> };
const CLOUD = ['', '', '.....wwww.......', '...wwwwwwww.....', '..wwwwwwwwwww...', '.wwwwwwwwwwwwww.', '.gggggggggggggg.', '..gggggggggggg..'];
const ART: Record<SkySight, Art> = {
  regen: { rows: [...CLOUD, '', '...b...b...b....', '..b...b...b.....', '', '.....b...b...b..', '....b...b...b...'], colors: { w: '#c8d2de', g: '#8a98aa', b: '#6aa8f0' } },
  gewitter: { rows: [...CLOUD, '.......yy.......', '......yy........', '.....yyyy.......', '.......yy.......', '......yy........', '.....yy.........', '.....y..........'], colors: { w: '#76808e', g: '#4a5260', y: '#ffe05a' } },
  schnee: { rows: [...CLOUD, '', '...s....s....s..', '', '.....s....s.....', '', '..s....s....s...', '', '......s....s....'], colors: { w: '#dfe8f2', g: '#a8b8ca', s: '#ffffff' } },
  regenbogen: { rows: ['', '', '.....rrrrrr.....', '...rroooooorr...', '..roooyyyyooor..', '..royyyggyyyor..', '.rooyggggggyoor.', '.royggbbbbggyor.', '.royggbbbbggyor.', 'rooygbb..bbgyoor', 'royygb....bgyyor', 'royggb....bggyor', 'royggb....bggyor', '..ww........ww..', '.wwwww....wwwww.'], colors: { r: '#e8483c', o: '#f89a3a', y: '#ffe45a', g: '#6ace5a', b: '#4a90f0', w: '#ffffff' } },
  vollmond: { rows: ['s..............s', '.....mmmmmm.....', '...mmmmmmmmmm...', '..mmmmmmmmmmmm..', '..mmmcccmmmmmm..', '.mmmcccccmmmmmm.', '.mmmmcccmmmmmmm.', '.mmmmmmmmmccmmm.', '.mmmmmmmmccccmm.', '.mmcccmmmmccmmm.', '..mccccmmmmmmm..', '..mmccmmmmmmmm..', '...mmmmmmmmmm...', '.....mmmmmm.....', 's.............s.'], colors: { m: '#e8ecf8', c: '#b0b8d0', s: '#ffffff' } },
  polarlicht: { rows: ['', '..v......v......', '..v..v...v...v..', '.vv..v..vv...v..', '.vb.vv..vb..vv..', '.bb.vb.vbb..vb..', '.bg.bb.bbg.vbb..', '.gg.bg.bgg.bbg..', '.gg.gg.ggg.bgg..', '..g.gg..gg.ggg..', '..g..g...g..gg..', '', 'n......nn.......', 'nnn..nnnnnn...nn', 'nnnnnnnnnnnnnnnn'], colors: { v: '#a060f0', b: '#46b8f0', g: '#4af0a0', n: '#dfe8f4' } },
  sternschnuppen: { rows: ['..............yy', '............wyyy', 's..........wwyy.', '..........ww....', '........ww......', '.......w.......s', '.....w..........', '....w.....yy....', '.........wyy....', '.......ww.......', '......w.........', '....w......s....', '..s.............', '', '........s.......'], colors: { y: '#fff0a0', w: '#9ac0ff', s: '#e8f0ff' } },
  nebel: { rows: ['', '', '...aaaaaaaaa....', '', '.bbbbbbbbbbbbbb.', '......yy........', '..aaaayyaaaaaa..', '......yy........', 'bbbbbb..bbbbbbbb', '', '...aaaaaaaaaaa..', '', '.bbbbbbbbbbbb...', '', '....aaaaaaaa....'], colors: { a: '#c8d4dc', b: '#9aaab6', y: '#8af0e0' } },
  sandsturm: { rows: ['', '.....sssssss....', '..sssssssssssss.', '...........sss..', 'ooooooooooooo...', '.....sssssssssss', '..ss....oooo....', '...ooooooooooo..', '.sssssssss......', '......ooooooooo.', '..o.....sss.....', '....ssssss...o..', '.........o......', 'ddddd......ddddd', 'dddddddddddddddd'], colors: { s: '#f0d8a0', o: '#d0a860', d: '#b8904c' } },
};

const cache = new Map<SkySight, string>();
export function skyIcon(id: SkySight): string {
  let url = cache.get(id);
  if (url) return url;
  const c = document.createElement('canvas');
  c.width = c.height = 16;
  const g = c.getContext('2d')!;
  const { rows, colors } = ART[id];
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (!colors[ch]) return;
      g.fillStyle = colors[ch];
      g.fillRect(x, y, 1, 1);
    }),
  );
  cache.set(id, (url = c.toDataURL()));
  return url;
}
