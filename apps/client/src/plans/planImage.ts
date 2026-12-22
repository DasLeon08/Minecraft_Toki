/** Schrägbild eines Bauplans für Liste, Datei und Toki: Quader in den Kartenfarben, von hinten nach vorn gemalt. */
import { defs, IS_OPAQUE, planIndex, Shape, type Blueprint } from '@blockcraft/shared';

const SMALL: readonly number[][] = [[5, 0, 5, 11, 10, 11]];
const FULL: readonly number[][] = [[0, 0, 0, 16, 16, 16]];

const rgb = (c: number, f: number): string => `rgb(${Math.min(255, ((c >> 16) & 255) * f) | 0},${Math.min(255, ((c >> 8) & 255) * f) | 0},${Math.min(255, (c & 255) * f) | 0})`;

export function drawPlan(b: Blueprint, width: number, height: number, canvas = document.createElement('canvas')): HTMLCanvasElement {
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, '#7db4e6');
  sky.addColorStop(1, '#cfe4f4');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);
  // Kante eines Blocks in Pixeln, so dass alles samt Rand hineinpasst
  const a = Math.min((width * 0.9) / (b.w + b.d), (height * 0.86) / ((b.w + b.d) / 2 + b.h * 1.1));
  const up = a * 1.1;
  const ox = width / 2 - ((b.w - b.d) / 2) * a;
  const oy = height / 2 + (b.h * up) / 2 - ((b.w + b.d) / 4) * a;
  const px = (x: number, z: number): number => ox + (x - z) * a;
  const py = (x: number, y: number, z: number): number => oy + ((x + z) * a) / 2 - y * up;
  const quad = (color: string, p: number[]): void => {
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  };
  // Bodenplatte
  quad('#6f9a4e', [px(-0.6, -0.6), py(-0.6, 0, -0.6), px(b.w + 0.6, -0.6), py(b.w + 0.6, 0, -0.6), px(b.w + 0.6, b.d + 0.6), py(b.w + 0.6, 0, b.d + 0.6), px(-0.6, b.d + 0.6), py(-0.6, 0, b.d + 0.6)]);
  const at = (x: number, y: number, z: number): number => (x >= b.w || y >= b.h || z >= b.d ? 0 : b.cells[planIndex(b, x, y, z)]);
  for (let y = 0; y < b.h; y++)
    for (let z = 0; z < b.d; z++)
      for (let x = 0; x < b.w; x++) {
        const id = at(x, y, z);
        if (!id) continue;
        const d = defs[id];
        const full = IS_OPAQUE[id] === 1;
        if (full && IS_OPAQUE[at(x + 1, y, z)] && IS_OPAQUE[at(x, y + 1, z)] && IS_OPAQUE[at(x, y, z + 1)]) continue;
        const boxes = d.shape === Shape.Box && d.boxes ? d.boxes : d.shape === Shape.Cube ? FULL : SMALL;
        const glassy = d.shape === Shape.Cube && !full;
        const c = d.mapColor;
        ctx.globalAlpha = glassy ? 0.55 : 1;
        for (const q of boxes) {
          const [x0, y0, z0, x1, y1, z1] = [x + q[0] / 16, y + q[1] / 16, z + q[2] / 16, x + q[3] / 16, y + q[4] / 16, z + q[5] / 16];
          // links (+z), rechts (+x), oben
          quad(rgb(c, 0.78), [px(x0, z1), py(x0, y1, z1), px(x1, z1), py(x1, y1, z1), px(x1, z1), py(x1, y0, z1), px(x0, z1), py(x0, y0, z1)]);
          quad(rgb(c, 0.6), [px(x1, z1), py(x1, y1, z1), px(x1, z0), py(x1, y1, z0), px(x1, z0), py(x1, y0, z0), px(x1, z1), py(x1, y0, z1)]);
          quad(rgb(c, 1.06), [px(x0, z0), py(x0, y1, z0), px(x1, z0), py(x1, y1, z0), px(x1, z1), py(x1, y1, z1), px(x0, z1), py(x0, y1, z1)]);
        }
        ctx.globalAlpha = 1;
      }
  return canvas;
}

/** Bild für Toki: WebP oder JPEG unter 300 KB (`null`, wenn der Browser keines davon kann). */
export function planPicture(b: Blueprint): string | null {
  const c = drawPlan(b, 640, 480);
  for (const [type, q] of [['image/webp', 0.85], ['image/jpeg', 0.85], ['image/jpeg', 0.6]] as const) {
    const url = c.toDataURL(type, q);
    if (url.startsWith(`data:${type}`) && url.length * 0.75 < 290 * 1024) return url;
  }
  return null;
}
