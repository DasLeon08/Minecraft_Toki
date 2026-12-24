/**
 * Prozedurale Pixel-Art für alle Texturen (16×16 RGBA).
 * Vollständig eigene Motive und Farbpaletten – keine fremden Assets.
 * Wird im Client zur Laufzeit erzeugt und vom Galerie-Tool als PNG exportiert.
 */
import { TEXTURE_NAMES, type TextureName } from '../registry/textures';
import { hashString, Rng } from '../util/hash';
import { BLOCK_PAINTERS } from './blockPaint';
import { Canvas, S, type Painter, type Pixels } from './canvas';
import { DEKO_BLOCK_PAINTERS } from './dekoPaint';
import { DORF_BLOCK_PAINTERS } from './dorfPaint';
import { HOEHLE_BLOCK_PAINTERS } from './hoehlePaint';
import { NACHT_BLOCK_PAINTERS } from './nachtPaint';
import { RIM_BLOCK_PAINTERS } from './rimPaint';
import { GLIMM_PAINTERS } from './glimmPaint';
import { ITEM_PAINTERS } from './itemPaint';

export type { Pixels } from './canvas';

/** Texturen von Blöcken (in groben Stilen gröber) und von Items (immer fein). */
const BLOCKS: Partial<Record<TextureName, Painter>> = { ...BLOCK_PAINTERS, ...GLIMM_PAINTERS, ...DEKO_BLOCK_PAINTERS, ...RIM_BLOCK_PAINTERS, ...DORF_BLOCK_PAINTERS, ...HOEHLE_BLOCK_PAINTERS, ...NACHT_BLOCK_PAINTERS };

/** Grösse eines «Pixels» in Texeln (1 = fein, 2 = pixelig, 4 = sehr pixelig). */
let pixelSize = 1;

export const PIXEL_STYLES = [1, 2, 4] as const;
export type PixelStyle = (typeof PIXEL_STYLES)[number];

/** Stellt den Pixel-Stil ein (vor dem Erzeugen der Texturen aufrufen). */
export function setPixelStyle(size: PixelStyle): void {
  pixelSize = size;
}

export function getPixelStyle(): PixelStyle {
  return pixelSize as PixelStyle;
}

/**
 * Gröbere Pixel: fasst n×n Texel zu einem zusammen. Genommen wird die häufigste Farbe im Feld,
 * damit Fugen, Kristalle und Kanten erkennbar bleiben.
 */
function chunky(c: Canvas, size: number): void {
  const d = c.data;
  for (let y = 0; y < S; y += size)
    for (let x = 0; x < S; x += size) {
      const votes = new Map<number, number>();
      let best = 0;
      let bestN = -1;
      for (let dy = 0; dy < size; dy++)
        for (let dx = 0; dx < size; dx++) {
          const o = ((y + dy) * S + x + dx) * 4;
          const key = ((d[o] << 24) | (d[o + 1] << 16) | (d[o + 2] << 8) | d[o + 3]) >>> 0;
          const n = (votes.get(key) ?? 0) + 1;
          votes.set(key, n);
          if (n > bestN) {
            bestN = n;
            best = key;
          }
        }
      for (let dy = 0; dy < size; dy++)
        for (let dx = 0; dx < size; dx++) {
          const o = ((y + dy) * S + x + dx) * 4;
          d[o] = best >>> 24;
          d[o + 1] = (best >>> 16) & 255;
          d[o + 2] = (best >>> 8) & 255;
          d[o + 3] = best & 255;
        }
    }
}

/** Feine Motive, die auch in groben Stilen scharf bleiben (Items, dünne Bauteile, Pflanzen). */
const KEEP_FINE = new Set<string>(['fackel', 'leiter', 'laterne', 'brutstein', 'glas', 'seerose', 'schilf', 'farn', 'duerrstrauch', 'grasbueschel', 'glimmstaub', 'hebel', 'glimmfackel', 'glimmfackel_aus', 'falltuer', 'eisenfalltuer', 'topf', 'topf_oben']);

/** Erzeugt die Pixel einer Textur (deterministisch). */
export function paintTexture(name: TextureName): Pixels {
  const painter = BLOCKS[name] ?? ITEM_PAINTERS[name];
  if (!painter) throw new Error(`Keine Textur für ${name}`);
  const c = new Canvas();
  painter(c, new Rng(hashString(`tex:${name}`)));
  const plant = /^(weizen_|karotten_|ranke_|setzling_|.*blume$|.*pilz$|lavendel|margerite|glutmohn|sonnenkelch|tuer_)/.test(name);
  if (pixelSize > 1 && BLOCKS[name] && !KEEP_FINE.has(name) && !plant) chunky(c, pixelSize);
  return c.data;
}

/** Erzeugt alle Texturen als ein Array (Layer hintereinander) für das Texture Array. */
export function paintAllTextures(): Uint8Array {
  const out = new Uint8Array(S * S * 4 * TEXTURE_NAMES.length);
  TEXTURE_NAMES.forEach((name, i) => out.set(paintTexture(name), i * S * S * 4));
  return out;
}

/** Alle Texturen, für die ein Maler fehlt (für Tests). */
export function missingPainters(): string[] {
  return TEXTURE_NAMES.filter((n) => !BLOCKS[n] && !ITEM_PAINTERS[n]);
}
