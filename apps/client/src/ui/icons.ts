/**
 * Icons aus der prozeduralen Pixel-Art: Blöcke isometrisch, Items flach,
 * dazu HUD-Symbole (Herz, Hunger, Rüstung, Luft) als eigene Mini-Sprites.
 */
import { BLANK_DESIGN, BLOCKS, decodeDesign, DESIGN_H, DESIGN_W, displayState, getItem, paintTexture, renderBoxes, Shape, stateOf, type BlockDef, TEXTURE_NAMES, TEXTURE_SIZE, type TextureName, type ItemStack, YARN } from '@blockcraft/shared';

const urlCache = new Map<number, string>();
const canvasCache = new Map<number, HTMLCanvasElement>();
const texCache = new Map<string, HTMLCanvasElement>();

/** Leert alle Caches (nach Wechsel des Texturstils). */
export function clearIconCache(): void {
  urlCache.clear();
  canvasCache.clear();
  texCache.clear();
  stackCache.clear();
}

function texCanvas(layer: number, brightness: number): HTMLCanvasElement {
  const key = `${layer}:${brightness}`;
  const hit = texCache.get(key);
  if (hit) return hit;
  const px = paintTexture(TEXTURE_NAMES[layer] as TextureName);
  const c = document.createElement('canvas');
  c.width = c.height = TEXTURE_SIZE;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(TEXTURE_SIZE, TEXTURE_SIZE);
  for (let i = 0; i < px.length; i += 4) {
    img.data[i] = px[i] * brightness;
    img.data[i + 1] = px[i + 1] * brightness;
    img.data[i + 2] = px[i + 2] * brightness;
    img.data[i + 3] = px[i + 3];
  }
  ctx.putImageData(img, 0, 0);
  texCache.set(key, c);
  return c;
}

/** Zeichnet einen Block aus Quadern isometrisch (hinten nach vorn). */
function drawBoxes(ctx: CanvasRenderingContext2D, block: BlockDef): void {
  // Zaun und Mauer als kurzes Stück mit Verbindungen links und rechts
  const id = block.id;
  const boxes = block.kind === 'fence' || block.kind === 'wall' ? renderBoxes(block, 0, id, 0, id) : (block.boxes ?? []);
  const u = 20 / 16;
  const h = 22 / 16;
  // Weltpunkt (x, y, z) in 1/16 → Bildpunkt; gleiche Lage wie beim vollen Würfel (+Z links, +X rechts)
  const raw = (x: number, y: number, z: number): [number, number] => [24 + (x - z) * u, 4 + ((x + z) * 10) / 16 + (16 - y) * h];
  // Kleine Teile (Taster, Laterne) vergrössert und mittig zeigen
  const pts = boxes.flatMap((b) => [0, 3].flatMap((i) => [1, 4].flatMap((j) => [2, 5].map((k) => raw(b[i], b[j], b[k])))));
  const [minX, maxX] = [Math.min(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[0]))];
  const [minY, maxY] = [Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[1]))];
  const zoom = Math.min(2, Math.max(1, 30 / Math.max(maxX - minX, maxY - minY)));
  const [cx, cy] = zoom > 1 ? [(minX + maxX) / 2, (minY + maxY) / 2] : [24, 24];
  const at = (x: number, y: number, z: number): [number, number] => {
    const [a, b] = raw(x, y, z);
    return [24 + (a - cx) * zoom, 24 + (b - cy) * zoom];
  };
  const sorted = boxes.map((b, i) => ({ b, tex: block.boxTex?.[i] ?? -1 })).sort(({ b: a }, { b }) => a[1] - b[1] || a[0] + a[5] - (b[0] + b[5]));
  for (const { b: box, tex } of sorted) {
    const [x0, y0, z0, x1, y1, z1] = box;
    // Oben
    const face = (layer: number, bright: number, a: [number, number], ux: number, uy: number, vx: number, vy: number, sx: number, sy: number, sw: number, sh: number): void => {
      if (sw <= 0 || sh <= 0) return;
      ctx.setTransform(ux / sw, uy / sw, vx / sh, vy / sh, a[0], a[1]);
      ctx.drawImage(texCanvas(layer, bright), sx, sy, sw, sh, 0, 0, sw, sh);
    };
    const p = (x: number, y: number, z: number): [number, number] => at(x, y, z);
    const t0 = p(x0, y1, z1);
    const t1 = p(x1, y1, z1);
    const t2 = p(x0, y1, z0);
    face(tex >= 0 ? tex : block.faces[2], 1, t2, t1[0] - t0[0], t1[1] - t0[1], t0[0] - t2[0], t0[1] - t2[1], x0, z0, x1 - x0, z1 - z0);
    // Vorderseite (+Z) links, Seite (+X) rechts
    const f0 = p(x0, y1, z1);
    const f1 = p(x1, y1, z1);
    const f2 = p(x0, y0, z1);
    face(tex >= 0 ? tex : block.faces[4], 0.78, f0, f1[0] - f0[0], f1[1] - f0[1], f2[0] - f0[0], f2[1] - f0[1], x0, 16 - y1, x1 - x0, y1 - y0);
    const r0 = p(x1, y1, z1);
    const r1 = p(x1, y1, z0);
    const r2 = p(x1, y0, z1);
    face(tex >= 0 ? tex : block.faces[0], 0.62, r0, r1[0] - r0[0], r1[1] - r0[1], r2[0] - r0[0], r2[1] - r0[1], 16 - z1, 16 - y1, z1 - z0, y1 - y0);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

/** Icon als Canvas (48×48). */
export function itemIconCanvas(id: number): HTMLCanvasElement {
  const hit = canvasCache.get(id);
  if (hit) return hit;
  const size = 48;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  const k = 1 / TEXTURE_SIZE;
  const def = getItem(id);
  const block = def?.block !== undefined ? BLOCKS[displayState(def.block)] : undefined;
  if (!def) {
    // unbekannt: leer
  } else if (!block || (id >= 256 && block.shape !== Shape.Cube && block.kind !== 'kerze' && block.kind !== 'raetsel') || block.icon >= 0 || block.shape === Shape.Cross || block.shape === Shape.Torch || block.shape === Shape.Crop || block.kind === 'ladder') {
    ctx.drawImage(texCanvas(def.icon, 1), 4, 4, 40, 40);
  } else if (block.kind === 'door') {
    // Beide Hälften übereinander, schmal wie eine Tür
    ctx.drawImage(texCanvas(BLOCKS[stateOf(block.id, 8)]!.faces[0], 1), 13, 3, 22, 21);
    ctx.drawImage(texCanvas(block.faces[0], 1), 13, 24, 22, 21);
  } else if (block.shape === Shape.Box) {
    drawBoxes(ctx, block);
  } else {
    ctx.setTransform(20 * k, -10 * k, 20 * k, 10 * k, 4, 14);
    ctx.drawImage(texCanvas(block.faces[2], 1), 0, 0);
    ctx.setTransform(20 * k, 10 * k, 0, 22 * k, 4, 14);
    ctx.drawImage(texCanvas(block.faces[4], 0.78), 0, 0);
    ctx.setTransform(20 * k, -10 * k, 0, 22 * k, 24, 24);
    ctx.drawImage(texCanvas(block.faces[0], 0.62), 0, 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
  canvasCache.set(id, c);
  return c;
}

export function itemIcon(id: number): string {
  const hit = urlCache.get(id);
  if (hit) return hit;
  const url = itemIconCanvas(id).toDataURL();
  urlCache.set(id, url);
  return url;
}

const stackCache = new Map<string, string>();
const designCache = new Map<string, HTMLCanvasElement>();

/** Muster als kleines Bild (ein Bildpunkt je Feld). */
function designCanvas(design: string): HTMLCanvasElement {
  const hit = designCache.get(design);
  if (hit) return hit;
  const c = document.createElement('canvas');
  [c.width, c.height] = [DESIGN_W, DESIGN_H];
  const ctx = c.getContext('2d')!;
  decodeDesign(design).forEach((p, i) => {
    ctx.fillStyle = `#${YARN[p].toString(16).padStart(6, '0')}`;
    ctx.fillRect(i % DESIGN_W, Math.floor(i / DESIGN_W), 1, 1);
  });
  if (designCache.size > 300) designCache.clear();
  designCache.set(design, c);
  return c;
}

/** Kleine Fahne für Karten: Mast und Tuch, `s` Bildpunkte je Feld. Der Fuss steht bei (x, y). */
export function drawMapFlag(ctx: CanvasRenderingContext2D, design: string, x: number, y: number, s: number): void {
  const [w, h] = [Math.round(DESIGN_W * s), Math.round(DESIGN_H * s)];
  const [a, b] = [Math.round(x), Math.round(y)];
  ctx.fillStyle = '#1c1410';
  ctx.fillRect(a - 1, b - h - 6, 3, h + 6);
  ctx.fillRect(a, b - h - 6, w + 3, h + 2);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(designCanvas(design || BLANK_DESIGN), a + 2, b - h - 5, w, h);
}

export const designImage = (design: string): string => {
  const key = `muster ${design}`;
  let url = stackCache.get(key);
  if (!url) stackCache.set(key, (url = designCanvas(design).toDataURL()));
  return url;
};

/** Icon eines Stapels: Fahnen und Schilder zeigen ihr gewebtes Muster. */
export function stackIcon(s: ItemStack): string {
  if (!s.design) return itemIcon(s.id);
  const key = `${s.id} ${s.design}`;
  const hit = stackCache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = c.height = 48;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(itemIconCanvas(s.id), 0, 0);
  const cloth = designCanvas(s.design);
  if (getItem(s.id)?.shield) {
    // Rand und Buckel des Schilds bleiben sichtbar
    ctx.save();
    ctx.beginPath();
    ctx.arc(24, 24, 15.5, 0, Math.PI * 2);
    ctx.arc(24, 24, 5, 0, Math.PI * 2, true);
    ctx.clip();
    ctx.drawImage(cloth, 2, 0, 12, 12, 8, 8, 32, 32);
    ctx.restore();
  } else {
    ctx.fillStyle = '#4a443c';
    ctx.fillRect(11, 6, 35, 27);
    ctx.drawImage(cloth, 12, 7, 33, 25);
  }
  const url = c.toDataURL();
  if (stackCache.size > 400) stackCache.clear();
  stackCache.set(key, url);
  return url;
}

/** @deprecated Phase 1 – Blöcke sind jetzt Items mit gleicher ID. */
export const blockIcon = itemIcon;

// ---------------------------------------------------------------------------
// HUD-Symbole (9×9 Pixel, eigene Motive)
// ---------------------------------------------------------------------------

const HUD_MASKS: Record<string, { rows: string[]; pal: Record<string, string> }> = {
  heart: {
    rows: ['.dd...dd.', 'drrd.drrd', 'drlrrrrrd', 'drrrrrrrd', '.drrrrrd.', '..drrrd..', '...drd...', '....d....'],
    pal: { d: '#3a0c10', r: '#e0403a', l: '#ff9a8a' },
  },
  heartHalf: {
    rows: ['.dd...dd.', 'drrd.dggd', 'drlrrgggd', 'drrrrgggd', '.drrrggd.', '..drrgd..', '...drd...', '....d....'],
    pal: { d: '#3a0c10', r: '#e0403a', l: '#ff9a8a', g: '#3b3540' },
  },
  heartEmpty: {
    rows: ['.dd...dd.', 'dggd.dggd', 'dgggggggd', 'dgggggggd', '.dgggggd.', '..dgggd..', '...dgd...', '....d....'],
    pal: { d: '#1a1418', g: '#3b3540' },
  },
  food: {
    rows: ['......dd.', '.....dbbd', '..ddddbd.', '.dmmmmd..', 'dmllmmmd.', 'dmlmmmmd.', 'dmmmmmd..', '.dmmmd...', '..ddd....'],
    pal: { d: '#3a210c', m: '#c07a35', l: '#f0b46a', b: '#efe4cf' },
  },
  foodEmpty: {
    rows: ['......dd.', '.....dggd', '..ddddgd.', '.dggggd..', 'dgggggd..', 'dgggggggd', 'dggggggd.', '.dgggd...', '..ddd....'],
    pal: { d: '#1a1418', g: '#3b3540' },
  },
  armor: {
    rows: ['ddddddddd', 'dllmmmmmd', 'dlmmmmmmd', 'dmmmmmmmd', 'dmmmmmmmd', '.dmmmmmd.', '..dmmmd..', '...ddd...'],
    pal: { d: '#2f3340', m: '#aab0bd', l: '#eef1f5' },
  },
  armorEmpty: {
    rows: ['ddddddddd', 'dgggggggd', 'dgggggggd', 'dgggggggd', 'dgggggggd', '.dgggggd.', '..dgggd..', '...ddd...'],
    pal: { d: '#1a1418', g: '#3b3540' },
  },
  heartRegen: {
    rows: ['.dd...dd.', 'drrd.drrd', 'drlrrrrrd', 'drrrrrrrd', '.drrrrrd.', '..drrrd..', '...drd...', '....d....'],
    pal: { d: '#5a3a08', r: '#f0b83a', l: '#fff0a8' },
  },
  bubble: {
    rows: ['..ddddd..', '.dbbbbbd.', 'dbllbbbbd', 'dblbbbbbd', 'dbbbbbbbd', 'dbbbbbbbd', '.dbbbbbd.', '..ddddd..'],
    pal: { d: '#1d3f78', b: '#5a9de8', l: '#d8ecff' },
  },
};

const hudCache = new Map<string, string>();
export function hudIcon(name: keyof typeof HUD_MASKS): string {
  const hit = hudCache.get(name);
  if (hit) return hit;
  const { rows, pal } = HUD_MASKS[name];
  const c = document.createElement('canvas');
  c.width = c.height = 9;
  const ctx = c.getContext('2d')!;
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (ch === '.') return;
      ctx.fillStyle = pal[ch];
      ctx.fillRect(x, y, 1, 1);
    }),
  );
  const url = c.toDataURL();
  hudCache.set(name, url);
  return url;
}
