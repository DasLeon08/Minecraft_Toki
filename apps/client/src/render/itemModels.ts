/** 3D-Formen für Items: Blöcke als Würfel bzw. Quader, alles andere als dickes Pixelbild. */
import * as THREE from 'three';
import { decodeDesign, DESIGN_H, DESIGN_W, FLAG, weavable, type ItemDef, defs, displayState, getItem, meshSection, PAD_VOLUME, padIndex, paintTexture, Shape, stateOf, TEXTURE_NAMES, TEXTURE_SIZE, type MeshLayerData, type TextureName } from '@blockcraft/shared';
import type { ChunkUniforms } from './ChunkMeshStore';
import { ATLAS_GLSL, atlasDefines } from './textures';

const S = TEXTURE_SIZE;

export interface ItemModel {
  geometry: THREE.BufferGeometry;
  /** Flaches Pixelbild (true) oder Block (false). */
  flat: boolean;
}

function toGeometry(pos: Int16Array | Float32Array, uvl: Uint16Array, light: Uint8Array, index: Uint32Array | number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('aPos', new THREE.BufferAttribute(pos, 4, false));
  g.setAttribute('aUvl', new THREE.BufferAttribute(uvl, 4, false));
  g.setAttribute('aLight', new THREE.BufferAttribute(light, 4, false));
  g.setIndex(new THREE.BufferAttribute(index instanceof Uint32Array ? index : new Uint32Array(index), 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 1.2);
  return g;
}

/** Vermascht einen einzelnen Block und zentriert ihn um den Ursprung. */
function blockGeometry(id: number): THREE.BufferGeometry {
  const blocks = new Uint16Array(PAD_VOLUME);
  const light = new Uint8Array(PAD_VOLUME).fill(0xf0);
  blocks[padIndex(8, 8, 8)] = id;
  const d = meshSection(blocks, light);
  const layers = [d.opaque, d.cutout, d.translucent].filter((l): l is MeshLayerData => !!l);
  const n = layers.reduce((a, l) => a + l.vertexCount, 0);
  const pos = new Int16Array(n * 4);
  const uvl = new Uint16Array(n * 4);
  const li = new Uint8Array(n * 4);
  const index: number[] = [];
  let v = 0;
  for (const l of layers) {
    for (let i = 0; i < l.vertexCount; i++) {
      const o = (v + i) * 4;
      pos[o] = l.pos[i * 4] - 136;
      pos[o + 1] = l.pos[i * 4 + 1] - 136;
      pos[o + 2] = l.pos[i * 4 + 2] - 136;
      pos[o + 3] = l.pos[i * 4 + 3];
      uvl.set(l.uvl.subarray(i * 4, i * 4 + 4), o);
      li.set(l.light.subarray(i * 4, i * 4 + 4), o);
    }
    for (const k of l.index) index.push(k + v);
    v += l.vertexCount;
  }
  return toGeometry(pos, uvl, li, index);
}

interface Raw {
  pos: number[];
  uvl: number[];
  li: number[];
  index: number[];
}

/** Flaches Item: eine Textur, bei Türen obere und untere Hälfte übereinander. */
function flatGeometry(icon: number, upper?: number): THREE.BufferGeometry {
  const raw: Raw = { pos: [], uvl: [], li: [], index: [] };
  if (upper === undefined) extrude(raw, icon, 1, 0);
  else {
    extrude(raw, upper, 0.5, 4);
    extrude(raw, icon, 0.5, -4);
  }
  return toGeometry(new Float32Array(raw.pos), new Uint16Array(raw.uvl), new Uint8Array(raw.li), raw.index);
}

/** Extrudiert die sichtbaren Pixel einer Textur um einen Texel. */
function extrude({ pos, uvl, li, index }: Raw, layer: number, scale: number, lift: number): void {
  const px = paintTexture(TEXTURE_NAMES[layer] as TextureName);
  const solid = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < S && y < S && px[(y * S + x) * 4 + 3] > 100;
  const quad = (n: number, pts: [number, number, number, number, number][]): void => {
    const b = pos.length / 4;
    for (const [x, y, z, u, v] of pts) {
      pos.push(x * scale, y * scale + lift, z, n);
      uvl.push(u, v, layer, 0);
      li.push(3, 15, 0, 0);
    }
    index.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      if (!solid(x, y)) continue;
      const x0 = x - 8;
      const x1 = x0 + 1;
      const y1 = 8 - y;
      const y0 = y1 - 1;
      // UVs in 1/16-Block; ein Texel hat genau diese Breite
      quad(4, [[x0, y0, 1, x, y + 1], [x1, y0, 1, x + 1, y + 1], [x1, y1, 1, x + 1, y], [x0, y1, 1, x, y]]);
      quad(5, [[x1, y0, 0, x + 1, y + 1], [x0, y0, 0, x, y + 1], [x0, y1, 0, x, y], [x1, y1, 0, x + 1, y]]);
      if (!solid(x + 1, y)) quad(0, [[x1, y0, 1, x, y + 1], [x1, y0, 0, x + 1, y + 1], [x1, y1, 0, x + 1, y], [x1, y1, 1, x, y]]);
      if (!solid(x - 1, y)) quad(1, [[x0, y0, 0, x, y + 1], [x0, y0, 1, x + 1, y + 1], [x0, y1, 1, x + 1, y], [x0, y1, 0, x, y]]);
      if (!solid(x, y - 1)) quad(2, [[x0, y1, 1, x, y + 1], [x1, y1, 1, x + 1, y + 1], [x1, y1, 0, x + 1, y], [x0, y1, 0, x, y]]);
      if (!solid(x, y + 1)) quad(3, [[x0, y0, 0, x, y + 1], [x1, y0, 0, x + 1, y + 1], [x1, y0, 1, x + 1, y], [x0, y0, 1, x, y]]);
    }
}

/** Webt ein Muster aus Feldern in den Wolltexturen; gleiche Felder einer Zeile werden zusammengefasst. */
function weaveCells(raw: Raw, w: number, h: number, colorAt: (x: number, y: number) => number, x0: number, y0: number, size: number, front: number | null, back: number | null): void {
  const { pos, uvl, li, index } = raw;
  const quad = (n: number, pts: [number, number, number, number, number][], layer: number): void => {
    const b = pos.length / 4;
    for (const [x, y, z, u, v] of pts) {
      pos.push(x, y, z, n);
      uvl.push(u, v, layer, 0);
      li.push(3, 15, 0, 0);
    }
    index.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; ) {
      const c = colorAt(x, y);
      let end = x + 1;
      while (end < w && colorAt(end, y) === c) end++;
      if (c >= 0) {
        const layer = WOOL_LAYERS[c];
        const [a, b] = [x0 + x * size, x0 + end * size];
        const [top, low] = [y0 - y * size, y0 - (y + 1) * size];
        if (front !== null) quad(4, [[a, low, front, x, y + 1], [b, low, front, end, y + 1], [b, top, front, end, y], [a, top, front, x, y]], layer);
        if (back !== null) quad(5, [[b, low, back, end, y + 1], [a, low, back, x, y + 1], [a, top, back, x, y], [b, top, back, end, y]], layer);
      }
      x = end;
    }
}
const WOOL_LAYERS = ['weiss', 'grau', 'schwarz', 'rot', 'gelb', 'gruen', 'blau', 'violett'].map((c) => TEXTURE_NAMES.indexOf(`wolle_${c}` as TextureName));

/** Fahne am Stock bzw. Schild mit bemalter Fläche. */
function designGeometry(def: ItemDef, design: string | undefined): THREE.BufferGeometry {
  const raw: Raw = { pos: [], uvl: [], li: [], index: [] };
  const px = decodeDesign(design);
  if (def.shield) {
    extrude(raw, def.icon, 1, 0);
    // Zwischen Rand und Buckel; die Mitte des Musters liegt in der Mitte des Schilds
    const at = (x: number, y: number, col: number): number => (Math.hypot(x - 7.5, y - 7.5) < 6.2 && Math.hypot(x - 7.5, y - 7.5) > 2.2 ? px[Math.min(DESIGN_H - 1, Math.max(0, y - 2)) * DESIGN_W + col] : -1);
    weaveCells(raw, 16, 16, (x, y) => at(x, y, x), -8, 8, 1, 1.12, null);
    // Am Arm zeigt diese Seite nach aussen: hier läuft das Bild andersherum, damit es richtig zu lesen ist
    weaveCells(raw, 16, 16, (x, y) => at(x, y, 15 - x), -8, 8, 1, null, -0.12);
  } else {
    const pole = TEXTURE_NAMES.indexOf('eiche_rinde');
    const [x0, x1, y0, y1] = [-7, -5.8, -8, 8];
    const side = (n: number, pts: [number, number, number][]): void => {
      const b = raw.pos.length / 4;
      pts.forEach(([x, y, z], i) => {
        raw.pos.push(x, y, z, n);
        raw.uvl.push(i === 1 || i === 2 ? 2 : 0, i < 2 ? 16 : 0, pole, 0);
        raw.li.push(3, 15, 0, 0);
      });
      raw.index.push(b, b + 1, b + 2, b, b + 2, b + 3);
    };
    side(4, [[x0, y0, 1.1], [x1, y0, 1.1], [x1, y1, 1.1], [x0, y1, 1.1]]);
    side(5, [[x1, y0, -0.1], [x0, y0, -0.1], [x0, y1, -0.1], [x1, y1, -0.1]]);
    side(0, [[x1, y0, 1.1], [x1, y0, -0.1], [x1, y1, -0.1], [x1, y1, 1.1]]);
    side(1, [[x0, y0, -0.1], [x0, y0, 1.1], [x0, y1, 1.1], [x0, y1, -0.1]]);
    side(2, [[x0, y1, 1.1], [x1, y1, 1.1], [x1, y1, -0.1], [x0, y1, -0.1]]);
    weaveCells(raw, DESIGN_W, DESIGN_H, (x, y) => px[y * DESIGN_W + x], -5.8, 7.4, 0.8, 0.7, 0.3);
  }
  return toGeometry(new Float32Array(raw.pos), new Uint16Array(raw.uvl), new Uint8Array(raw.li), raw.index);
}

/** Zustände, die flach statt als Quader gezeigt werden. */
const FLAT_KINDS = new Set(['door', 'ladder', 'crop', 'sapling']);

/** Gemeinsames Material und zwischengespeicherte Formen aller Items. */
export class ItemModels {
  readonly material: THREE.ShaderMaterial;
  private readonly cache = new Map<number, ItemModel>();
  private readonly woven = new Map<string, ItemModel>();

  constructor(uniforms: ChunkUniforms) {
    this.material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      side: THREE.DoubleSide,
      defines: atlasDefines(uniforms),
      uniforms: { uAtlas: uniforms.uAtlas, uAtlasB: uniforms.uAtlasB, uLight: { value: new THREE.Vector3(1, 1, 1) }, uFlash: { value: 0 } },
      vertexShader: /* glsl */ `
        in vec4 aPos; in vec4 aUvl;
        out vec2 vUv; flat out float vLayer; out float vShade;
        void main() {
          int n = int(aPos.w + 0.5);
          vShade = n == 2 ? 1.0 : n == 3 ? 0.6 : (n == 0 || n == 1) ? 0.82 : n == 6 ? 0.95 : 0.72;
          vUv = aUvl.xy / 16.0; vLayer = aUvl.z;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(aPos.xyz / 16.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        precision highp float;
        ${ATLAS_GLSL}
        uniform vec3 uLight; uniform float uFlash;
        in vec2 vUv; flat in float vLayer; in float vShade; layout(location = 0) out vec4 outColor;
        void main() {
          vec4 t = atlasSharp(vUv, vLayer);
          if (t.a < 0.4) discard;
          outColor = vec4(mix(t.rgb * uLight * vShade, vec3(1.0), uFlash), 1.0);
        }`,
    });
  }

  get(itemId: number): ItemModel {
    let m = this.cache.get(itemId);
    if (!m) {
      const def = getItem(itemId);
      const block = def?.block !== undefined ? defs[def.block] : undefined;
      const solid = block && (block.shape === Shape.Cube || block.shape === Shape.Box) && !FLAT_KINDS.has(block.kind) && block.icon < 0;
      m = solid ? { geometry: blockGeometry(displayState(block.id)), flat: false } : { geometry: flatGeometry(def?.icon ?? 0, block?.kind === 'door' ? defs[stateOf(block.id, 8)].faces[0] : undefined), flat: true };
      this.cache.set(itemId, m);
    }
    return m;
  }

  /** Form eines Stapels: Fahnen und gewebte Schilder tragen ihr Muster. */
  of(itemId: number, design?: string): ItemModel {
    if (!weavable(itemId) || (!design && itemId !== FLAG[0])) return this.get(itemId);
    const key = `${itemId} ${design ?? ''}`;
    let m = this.woven.get(key);
    if (!m) {
      if (this.woven.size > 200) for (const [k, old] of [...this.woven].slice(0, 100)) {
        old.geometry.dispose();
        this.woven.delete(k);
      }
      m = { geometry: designGeometry(getItem(itemId)!, design), flat: true };
      this.woven.set(key, m);
    }
    return m;
  }

  /** Flaches Bild einer Textur, die zu keinem eigenen Item gehört (gespannter Bogen). */
  icon(name: TextureName): ItemModel {
    const layer = TEXTURE_NAMES.indexOf(name);
    const key = 200000 + layer;
    let m = this.cache.get(key);
    if (!m) {
      m = { geometry: flatGeometry(layer), flat: true };
      this.cache.set(key, m);
    }
    return m;
  }

  /** Form eines Blockzustands (fallende Blöcke). */
  block(id: number): ItemModel {
    const key = 100000 + id;
    let m = this.cache.get(key);
    if (!m) {
      m = { geometry: blockGeometry(id), flat: false };
      this.cache.set(key, m);
    }
    return m;
  }

  /** Neues Objekt mit eigener Helligkeit. */
  mesh(model: ItemModel): THREE.Mesh & { light: [number, number, number]; flash: number } {
    const mesh = new THREE.Mesh(model.geometry, this.material) as unknown as THREE.Mesh & { light: [number, number, number]; flash: number };
    mesh.light = [1, 1, 1];
    mesh.flash = 0;
    mesh.onBeforeRender = () => {
      (this.material.uniforms.uLight.value as THREE.Vector3).set(...mesh.light);
      this.material.uniforms.uFlash.value = mesh.flash;
      this.material.uniformsNeedUpdate = true;
    };
    return mesh;
  }

  /** Texturen haben sich geändert: flache Formen neu bilden. */
  clear(): void {
    for (const m of this.cache.values()) m.geometry.dispose();
    this.cache.clear();
    for (const m of this.woven.values()) m.geometry.dispose();
    this.woven.clear();
  }

  dispose(): void {
    this.clear();
    this.material.dispose();
  }
}
export type ItemMesh = ReturnType<ItemModels['mesh']>;
