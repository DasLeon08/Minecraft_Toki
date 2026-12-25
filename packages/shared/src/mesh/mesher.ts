/**
 * Greedy Mesher mit Face Culling, Ambient Occlusion und weichem Licht.
 *
 * Vertex-Format (pro Vertex):
 *  - pos   Uint16×4: x, y, z in 1/16-Block (lokal zur Section), w = Normalen-Index (0–5, 6 = Pflanze)
 *  - uvl   Uint16×4: u, v (in 1/16-Block, kachelt), Textur-Layer, Farbfaktor (5/6/5 Bit, siehe gen/tints.ts; 0 = keiner)
 *  - light Uint8×4 : AO (0–3), Sonnenlicht (0–15), Blocklicht (0–15), Einfärbung (0 = keine, 1 = Gras, 2 = Laub)
 */
import {
  CULL_SAME,
  IS_OPAQUE,
  LAYER,
  LIGHT_EMISSION,
  LIGHT_FILTER,
  RenderLayer,
  SHAPE,
  SLIPPERY,
  Shape,
  FLUID_HEIGHT,
  WATER,
  FLUID_KIND,
  RAIL_UP,
  TINT,
  defs as BLOCKS,
} from '../registry/blocks';
import { TINT_STRIDE, type TintMap } from '../gen/tints';
import { isWire, wireLinks, wirePoints } from '../world/glimmWire';
import { railShape } from '../world/rails';
import { renderBoxes } from '../world/shapes';
import { PAD, PAD_VOLUME, padIndex } from './padded';

const isFluid = (id: number): boolean => FLUID_KIND[id] !== 0;

export interface MeshLayerData {
  pos: Uint16Array;
  uvl: Uint16Array;
  light: Uint8Array;
  index: Uint32Array;
  vertexCount: number;
}

export interface SectionMeshData {
  opaque: MeshLayerData | null;
  cutout: MeshLayerData | null;
  translucent: MeshLayerData | null;
}

/** Farbkarte der Section, die gerade gebaut wird. */
let tintColors: TintMap | undefined;

class LayerBuilder {
  pos = new Uint16Array(4 * 1024);
  uvl = new Uint16Array(4 * 1024);
  light = new Uint8Array(4 * 1024);
  index = new Uint32Array(6 * 256);
  verts = 0;
  indices = 0;

  reset(): void {
    this.verts = 0;
    this.indices = 0;
  }

  private grow(): void {
    const g16 = (a: Uint16Array<ArrayBuffer>): Uint16Array<ArrayBuffer> => {
      const n = new Uint16Array(a.length * 2);
      n.set(a);
      return n;
    };
    this.pos = g16(this.pos);
    this.uvl = g16(this.uvl);
    const l = new Uint8Array(this.light.length * 2);
    l.set(this.light);
    this.light = l;
  }

  vertex(x: number, y: number, z: number, n: number, u: number, v: number, layer: number, ao: number, sky: number, blk: number, tint = 0): void {
    if ((this.verts + 1) * 4 > this.pos.length) this.grow();
    const o = this.verts * 4;
    this.pos[o] = x;
    this.pos[o + 1] = y;
    this.pos[o + 2] = z;
    this.pos[o + 3] = n;
    // UVs in 1/16-Block (erlaubt Ausschnitte wie bei der Fackel)
    this.uvl[o] = Math.round(u * 16);
    this.uvl[o + 1] = Math.round(v * 16);
    this.uvl[o + 2] = layer;
    this.uvl[o + 3] = tint && tintColors ? (tint === 1 ? tintColors.grass : tintColors.leaves)[((z + 8) >> 4) * TINT_STRIDE + ((x + 8) >> 4)] : 0;
    this.light[o] = ao;
    this.light[o + 1] = sky;
    this.light[o + 2] = blk;
    this.light[o + 3] = tint;
    this.verts++;
  }

  quadIndices(flip: boolean): void {
    if (this.indices + 6 > this.index.length) {
      const n = new Uint32Array(this.index.length * 2);
      n.set(this.index);
      this.index = n;
    }
    const b = this.verts - 4;
    const o = this.indices;
    if (flip) {
      this.index[o] = b + 1;
      this.index[o + 1] = b + 2;
      this.index[o + 2] = b + 3;
      this.index[o + 3] = b + 1;
      this.index[o + 4] = b + 3;
      this.index[o + 5] = b;
    } else {
      this.index[o] = b;
      this.index[o + 1] = b + 1;
      this.index[o + 2] = b + 2;
      this.index[o + 3] = b;
      this.index[o + 4] = b + 2;
      this.index[o + 5] = b + 3;
    }
    this.indices += 6;
  }

  result(): MeshLayerData | null {
    if (this.verts === 0) return null;
    return {
      pos: this.pos.slice(0, this.verts * 4),
      uvl: this.uvl.slice(0, this.verts * 4),
      light: this.light.slice(0, this.verts * 4),
      index: this.index.slice(0, this.indices),
      vertexCount: this.verts,
    };
  }
}

const builders = [new LayerBuilder(), new LayerBuilder(), new LayerBuilder()];
const maskA = new Uint32Array(256);
const maskB = new Uint32Array(256);
const maskC = new Uint32Array(256);

// Achsen-Vektoren
const AXES: [number, number, number][] = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];

// Masken-Layout A: Textur+1 (10 Bit) | AO×4 (8 Bit) | Absenkung der Oberkante in 1/16 (4 Bit, ab Bit 28)
// Masken-Layout C: Farbschlüssel (18 Bit) | Block-ID (ab Bit 18)

/** Erzeugt die Mesh-Daten einer Section aus gepaddeten Daten (18³). `tints`: Farben für Gras und Laub an den Blockecken der Spalte. */
const softLight = new Uint8Array(PAD_VOLUME);
/**
 * Stufen und Treppen lassen kein Licht durch, ihre eigene Zelle ist darum dunkel. Volle Blöcke daneben
 * stünden sonst schwarz da: für sie gilt in solchen Zellen das Licht des hellsten Nachbarn.
 */
function liftPartial(blocks: Uint16Array, light: Uint8Array): Uint8Array {
  let out = light;
  for (let p = 0; p < PAD_VOLUME; p++) {
    const id = blocks[p];
    if (id === 0 || light[p] !== 0 || SHAPE[id] !== Shape.Box || LIGHT_FILTER[id] < 15 || IS_OPAQUE[id]) continue;
    if (out === light) {
      softLight.set(light);
      out = softLight;
    }
    let s = 0;
    let b = 0;
    for (const o of NEIGHBOR) {
      const n = p + o;
      if (n < 0 || n >= PAD_VOLUME) continue;
      s = Math.max(s, light[n] >> 4);
      b = Math.max(b, light[n] & 15);
    }
    out[p] = (Math.max(0, s - 1) << 4) | Math.max(0, b - 1);
  }
  return out;
}

export function meshSection(blocks: Uint16Array, light: Uint8Array, tints?: TintMap): SectionMeshData {
  for (const b of builders) b.reset();
  const soft = liftPartial(blocks, light);
  tintColors = tints;
  /** Gleiche Schlüssel dürfen verschmelzen: nur Zellen, deren vier Ecken dieselbe Farbe haben. */
  const tintKey = (id: number, x: number, z: number, k: number): number => {
    const kind = TINT[id];
    if (!kind || !tints) return 0;
    const map = kind === 1 ? tints.grass : tints.leaves;
    const o = z * TINT_STRIDE + x;
    const c = map[o];
    return c === map[o + 1] && c === map[o + TINT_STRIDE] && c === map[o + TINT_STRIDE + 1] ? c + 1 : 0x10000 + k + 1;
  };

  const corner = [0, 0, 0];
  const ao = [0, 0, 0, 0];
  const sk = [0, 0, 0, 0];
  const bl = [0, 0, 0, 0];

  for (let d = 0; d < 6; d++) {
    const axis = d >> 1;
    const positive = (d & 1) === 0;
    const uAxis = (axis + 1) % 3;
    const vAxis = (axis + 2) % 3;
    const N = AXES[axis];
    const U = AXES[uAxis];
    const V = AXES[vAxis];
    const sign = positive ? 1 : -1;
    const nOff = sign * (N[0] + N[2] * PAD + N[1] * PAD * PAD);
    const uOff = U[0] + U[2] * PAD + U[1] * PAD * PAD;
    const vOff = V[0] + V[2] * PAD + V[1] * PAD * PAD;

    for (let s = 0; s < 16; s++) {
      // Maske aufbauen
      let any = false;
      for (let j = 0; j < 16; j++) {
        for (let i = 0; i < 16; i++) {
          corner[axis] = s;
          corner[uAxis] = i;
          corner[vAxis] = j;
          const p = padIndex(corner[0], corner[1], corner[2]);
          const b = blocks[p];
          const k = j * 16 + i;
          if (SHAPE[b] !== Shape.Cube) {
            maskA[k] = 0;
            continue;
          }
          const f = p + nOff; // Zelle vor der Fläche
          const nb = blocks[f];
          let drop = 0;
          if (isFluid(b)) {
            // Unter Eis keine Oberfläche: Zwei durchsichtige Schichten so dicht übereinander gäben Streifen an Spaltengrenzen
            if (axis === 1 && positive && SLIPPERY[nb]) {
              maskA[k] = 0;
              continue;
            }
            // Flüssigkeit: Höhe abhängig von der Stufe; Flächen zu gleich hoher/höherer Flüssigkeit entfallen
            const kind = FLUID_KIND[b];
            const myH = FLUID_KIND[blocks[p + PAD * PAD]] === kind ? 16 : FLUID_HEIGHT[b];
            drop = 16 - myH;
            if (FLUID_KIND[nb] === kind) {
              const nh = axis === 1 ? 99 : FLUID_KIND[blocks[f + PAD * PAD]] === kind ? 16 : FLUID_HEIGHT[nb];
              if (nh >= myH || axis === 1) {
                maskA[k] = 0;
                continue;
              }
            }
          }
          if (IS_OPAQUE[nb] || (CULL_SAME[b] && nb === b)) {
            maskA[k] = 0;
            continue;
          }
          // Wasser zeichnet keine Fläche gegen andere Flüssigkeit/undurchsichtige Blöcke (oben abgedeckt).
          any = true;
          // 4 Ecken: (−u,−v), (+u,−v), (+u,+v), (−u,+v)
          for (let c = 0; c < 4; c++) {
            const du = c === 1 || c === 2 ? uOff : -uOff;
            const dv = c >= 2 ? vOff : -vOff;
            const s1 = f + du;
            const s2 = f + dv;
            const cc = f + du + dv;
            const o1 = IS_OPAQUE[blocks[s1]];
            const o2 = IS_OPAQUE[blocks[s2]];
            const oc = IS_OPAQUE[blocks[cc]];
            ao[c] = o1 && o2 ? 0 : 3 - (o1 + o2 + oc);
            // Weiches Licht: Mittel der nicht-opaken Zellen
            let ss = soft[f] >> 4;
            let sb = soft[f] & 15;
            let cnt = 1;
            if (!o1) {
              ss += soft[s1] >> 4;
              sb += soft[s1] & 15;
              cnt++;
            }
            if (!o2) {
              ss += soft[s2] >> 4;
              sb += soft[s2] & 15;
              cnt++;
            }
            if (!oc && !(o1 && o2)) {
              ss += soft[cc] >> 4;
              sb += soft[cc] & 15;
              cnt++;
            }
            sk[c] = Math.round(ss / cnt);
            bl[c] = Math.round(sb / cnt);
          }
          // Leuchtende Blöcke erscheinen selbst immer voll hell
          if (LIGHT_EMISSION[b] > 0) {
            ao[0] = ao[1] = ao[2] = ao[3] = 3;
            bl[0] = bl[1] = bl[2] = bl[3] = 15;
          }
          const tex = BLOCKS[b].faces[d];
          maskC[k] = (tintKey(b, corner[0], corner[2], k) | (b << 18)) >>> 0;
          maskA[k] = ((tex + 1) | (ao[0] << 10) | (ao[1] << 12) | (ao[2] << 14) | (ao[3] << 16) | (drop << 28)) >>> 0;
          maskB[k] =
            (sk[0] | (sk[1] << 4) | (sk[2] << 8) | (sk[3] << 12) | (bl[0] << 16) | (bl[1] << 20) | (bl[2] << 24) | (bl[3] << 28)) >>> 0;
        }
      }
      if (!any) continue;

      // Greedy zusammenfassen
      for (let j = 0; j < 16; j++) {
        for (let i = 0; i < 16; ) {
          const k = j * 16 + i;
          const a = maskA[k];
          if (a === 0) {
            i++;
            continue;
          }
          const bm = maskB[k];
          const tint = maskC[k];
          let w = 1;
          while (i + w < 16 && maskA[k + w] === a && maskB[k + w] === bm && maskC[k + w] === tint) w++;
          let h = 1;
          outer: while (j + h < 16) {
            const row = (j + h) * 16 + i;
            for (let t = 0; t < w; t++) {
              if (maskA[row + t] !== a || maskB[row + t] !== bm || maskC[row + t] !== tint) break outer;
            }
            h++;
          }
          // Quad ausgeben
          const blockId = tint >>> 18;
          const tex = (a & 0x3ff) - 1;
          const drop = (a >>> 28) & 15;
          const layerKind = LAYER[blockId];
          const builder =
            layerKind === RenderLayer.Translucent ? builders[2] : layerKind === RenderLayer.Cutout ? builders[1] : builders[0];
          const plane = (positive ? s + 1 : s) * 16 - (positive && axis === 1 ? drop : 0);
          const a0 = (a >>> 10) & 3;
          const a1 = (a >>> 12) & 3;
          const a2 = (a >>> 14) & 3;
          const a3 = (a >>> 16) & 3;
          // Oberste Y-Koordinate dieses Quads (für abgesenkte Wasser-Seitenflächen)
          const topY = axis === 0 ? (i + w) * 16 : axis === 2 ? (j + h) * 16 : -1;
          const corners: [number, number][] = positive
            ? [
                [0, 0],
                [w, 0],
                [w, h],
                [0, h],
              ]
            : [
                [0, 0],
                [0, h],
                [w, h],
                [w, 0],
              ];
          const cornerIdx = positive ? [0, 1, 2, 3] : [0, 3, 2, 1];
          const aoArr = [a0, a1, a2, a3];
          for (let c = 0; c < 4; c++) {
            const [cu, cv] = corners[c];
            const ci = cornerIdx[c];
            const p3 = [0, 0, 0];
            p3[axis] = plane;
            p3[uAxis] = (i + cu) * 16;
            p3[vAxis] = (j + cv) * 16;
            // Texturkoordinaten: Seitenflächen mit v entlang Welt-Y (oben = 0)
            let tu: number;
            let tv: number;
            if (axis === 0) {
              tu = j + cv;
              tv = 16 - (i + cu);
            } else if (axis === 1) {
              tu = j + cv;
              tv = i + cu;
            } else {
              tu = i + cu;
              tv = 16 - (j + cv);
            }
            if (drop && axis !== 1 && p3[1] === topY) p3[1] -= drop;
            builder.vertex(
              p3[0],
              p3[1],
              p3[2],
              d,
              tu,
              tv,
              tex,
              aoArr[ci],
              (bm >>> (ci * 4)) & 15,
              (bm >>> (16 + ci * 4)) & 15,
              TINT[blockId],
            );
          }
          // Diagonale so wählen, dass AO nicht verzerrt
          const flip = aoArr[cornerIdx[0]] + aoArr[cornerIdx[2]] < aoArr[cornerIdx[1]] + aoArr[cornerIdx[3]];
          builder.quadIndices(flip);
          // Maske leeren
          for (let hh = 0; hh < h; hh++) for (let ww = 0; ww < w; ww++) maskA[(j + hh) * 16 + i + ww] = 0;
          i += w;
        }
      }
    }
  }

  // Alles, was kein voller Würfel ist
  for (let y = 0; y < 16; y++)
    for (let z = 0; z < 16; z++)
      for (let x = 0; x < 16; x++) {
        const p = padIndex(x, y, z);
        const id = blocks[p];
        const shape = SHAPE[id];
        if (shape === Shape.None || shape === Shape.Cube) continue;
        const tint = TINT[id];
        // Pflanze oder Muschel dicht unter der Oberfläche: Der Wasserspiegel geht darüber weiter
        if (FLUID_KIND[id] && !FLUID_KIND[blocks[p + PAD * PAD]] && !IS_OPAQUE[blocks[p + PAD * PAD]]) meshSurface(x, y, z, light[p + PAD * PAD]);
        if (shape === Shape.Cross) meshPlant(id, x, y, z, light[p], tint, CROSS_QUADS);
        else if (shape === Shape.Crop) meshPlant(id, x, y, z, light[p], tint, CROP_QUADS);
        else if (shape === Shape.Torch) meshTorch(id, x, y, z, light[p]);
        else if (shape === Shape.Rail) meshRail(id, x, y, z, light[p]);
        else if (shape === Shape.Pennant) meshPlant(id, x, y, z, light[p], 0, BLOCKS[id].state ? PENNANT_NS : PENNANT_EW);
        else if (isWire(id)) meshWire(blocks, light, id, x, y, z, p);
        else {
          meshBoxes(blocks, light, id, x, y, z, p, tint);
          if (BLOCKS[id].plant >= 0) meshPotted(BLOCKS[id].plant, x, y, z, light[p]);
        }
      }

  return {
    opaque: builders[0].result(),
    cutout: builders[1].result(),
    translucent: builders[2].result(),
  };
}

/** Senkrechte Pflanzenflächen als Linien (x0, z0, x1, z1) in 1/16. */
const CROSS_QUADS: [number, number, number, number][] = [
  [2, 2, 14, 14],
  [14, 2, 2, 14],
];
const CROP_QUADS: [number, number, number, number][] = [
  [0, 4, 16, 4],
  [0, 12, 16, 12],
  [4, 0, 4, 16],
  [12, 0, 12, 16],
];

const PENNANT_EW: [number, number, number, number][] = [[0, 8, 16, 8]];
const PENNANT_NS: [number, number, number, number][] = [[8, 0, 8, 16]];

/** Ecken von oben gesehen gegen den Uhrzeigersinn: x, z in Blockbreiten. */
const RAIL_CORNERS = [
  [0, 0],
  [0, 1],
  [1, 1],
  [1, 0],
] as const;

/** Schiene: eine Fläche knapp über dem Boden, am Hang schräg; beidseitig sichtbar. */
function meshRail(id: number, x: number, y: number, z: number, l: number): void {
  const shape = railShape(id);
  const up = RAIL_UP[shape];
  const tex = BLOCKS[id].faces[2];
  const builder = builders[1];
  const blk = Math.max(l & 15, LIGHT_EMISSION[id]);
  const pts = RAIL_CORNERS.map(([cx, cz]): [number, number, number, number, number] => {
    const high = up === 0 ? cz === 0 : up === 1 ? cx === 1 : up === 2 ? cz === 1 : up === 3 && cx === 0;
    // Kurven: gezeichnet ist Süd–Ost, die anderen sind Spiegelungen; am Hang zeigen Pfeile bergauf
    const u = shape >= 6 ? (shape === 7 || shape === 8 ? 1 - cx : cx) : shape === 1 || up === 1 || up === 3 ? cz : cx;
    const v = shape >= 6 ? (shape >= 8 ? 1 - cz : cz) : shape === 1 || up === 1 ? 1 - cx : up === 3 ? cx : up === 2 ? 1 - cz : cz;
    return [(x + cx) * 16, y * 16 + (high ? 17 : 1), (z + cz) * 16, u, v];
  });
  for (const back of [false, true]) {
    if (back) pts.reverse();
    for (const [px, py, pz, u, v] of pts) builder.vertex(px, py, pz, back ? 3 : 2, u, v, tex, 3, l >> 4, blk);
    builder.quadIndices(false);
  }
}

function meshPlant(id: number, x: number, y: number, z: number, l: number, tint: number, quads: [number, number, number, number][]): void {
  const tex = BLOCKS[id].faces[0];
  const builder = builders[1];
  const s = l >> 4;
  const bk = Math.max(l & 15, LIGHT_EMISSION[id]);
  // Feldfrüchte stehen auf dem etwas tieferen Acker
  const y0 = y * 16 - (quads === CROP_QUADS && y > 0 ? 1 : 0);
  const y1 = y0 + 16;
  for (const [ax, az, bx, bz] of quads) {
    for (const back of [false, true]) {
      const pts: [number, number, number, number, number][] = [
        [x * 16 + ax, y0, z * 16 + az, 0, 1],
        [x * 16 + bx, y0, z * 16 + bz, 1, 1],
        [x * 16 + bx, y1, z * 16 + bz, 1, 0],
        [x * 16 + ax, y1, z * 16 + az, 0, 0],
      ];
      if (back) pts.reverse();
      for (const [px, py, pz, u, v] of pts) builder.vertex(px, py, pz, 6, u, v, tex, 3, s, bk, tint);
      builder.quadIndices(false);
    }
  }
}

/** Ein Stück Wasserspiegel. */
function meshSurface(x: number, y: number, z: number, l: number): void {
  const builder = builders[2];
  const h = y * 16 + FLUID_HEIGHT[WATER];
  const [tex, tint] = [BLOCKS[WATER].faces[2], TINT[WATER]];
  for (const [px, pz, u, v] of [[0, 0, 0, 0], [0, 16, 1, 0], [16, 16, 1, 1], [16, 0, 0, 1]]) builder.vertex(x * 16 + px, h, z * 16 + pz, 2, u, v, tex, 3, l >> 4, l & 15, tint);
  builder.quadIndices(false);
}

/** Kleine Pflanze im Blumentopf. */
function meshPotted(tex: number, x: number, y: number, z: number, l: number): void {
  const builder = builders[1];
  const y0 = y * 16 + 6;
  const y1 = y0 + 10;
  for (const [ax, az, bx, bz] of [[4, 4, 12, 12], [12, 4, 4, 12]]) {
    for (const back of [false, true]) {
      const pts: [number, number, number, number, number][] = [
        [x * 16 + ax, y0, z * 16 + az, 0, 1],
        [x * 16 + bx, y0, z * 16 + bz, 1, 1],
        [x * 16 + bx, y1, z * 16 + bz, 1, 0],
        [x * 16 + ax, y1, z * 16 + az, 0, 0],
      ];
      if (back) pts.reverse();
      for (const [px, py, pz, u, v] of pts) builder.vertex(px, py, pz, 6, u, v, tex, 3, l >> 4, l & 15, 0);
      builder.quadIndices(false);
    }
  }
}

/** Fackel: dünner Stab (2×10 Pixel), an der Wand schräg gestellt. */
function meshTorch(id: number, x: number, y: number, z: number, l: number): void {
  const def = BLOCKS[id];
  const tex = def.faces[0];
  const builder = builders[1];
  const sky = l >> 4;
  // Verschiebung von Fuss und Kopf in 1/16 (nur Wandfackel)
  const glimm = def.kind === 'glimmfackel';
  const side = glimm ? (def.state % 5) - 1 : def.kind === 'torch' ? def.state : -1;
  const wall = side >= 0;
  const nx = wall ? [0, 1, 0, -1][side] : 0;
  const nz = wall ? [-1, 0, 1, 0][side] : 0;
  const glow = LIGHT_EMISSION[id] > 0 ? 15 : l & 15;
  const lift = wall ? 3 : 0;
  const f = wall ? -6 : 0;
  const t = wall ? -2 : 0;
  const bx = x * 16;
  const by = y * 16 + lift;
  const bz = z * 16;
  const X0 = (top: boolean): number => bx + 7 + nx * (top ? t : f);
  const Z0 = (top: boolean): number => bz + 7 + nz * (top ? t : f);
  const y0 = by;
  const y1 = by + 10;
  // [Normalen-Index, 4 Ecken (dx, oben?, dz, u, v)] mit u/v in Texeln
  const quads: [number, [number, boolean, number, number, number][]][] = [
    [4, [[0, false, 2, 7, 16], [2, false, 2, 9, 16], [2, true, 2, 9, 6], [0, true, 2, 7, 6]]],
    [5, [[2, false, 0, 7, 16], [0, false, 0, 9, 16], [0, true, 0, 9, 6], [2, true, 0, 7, 6]]],
    [0, [[2, false, 2, 7, 16], [2, false, 0, 9, 16], [2, true, 0, 9, 6], [2, true, 2, 7, 6]]],
    [1, [[0, false, 0, 7, 16], [0, false, 2, 9, 16], [0, true, 2, 9, 6], [0, true, 0, 7, 6]]],
    [2, [[0, true, 2, 7, 8], [2, true, 2, 9, 8], [2, true, 0, 9, 6], [0, true, 0, 7, 6]]],
  ];
  for (const [n, pts] of quads) {
    for (const [dx, top, dz, u, v] of pts) builder.vertex(X0(top) + dx, top ? y1 : y0, Z0(top) + dz, n, u / 16, v / 16, tex, 3, sky, glow);
    builder.quadIndices(false);
  }
}

/** Glimmstaub: flache Streifen in alle verbundenen Richtungen, an Wänden auch hinauf. */
function meshWire(blocks: Uint16Array, light: Uint8Array, id: number, x: number, y: number, z: number, p: number): void {
  const links = wireLinks((dx, dy, dz) => blocks[p + dx + dz * PAD + dy * PAD * PAD]);
  const mask = links.some(Boolean) ? wirePoints(links) : 0;
  const builder = builders[1];
  const tex = BLOCKS[id].faces[2];
  const sky = light[p] >> 4;
  // Leuchtet leicht mit dem Signal
  const glow = Math.max(light[p] & 15, BLOCKS[id].state ? 5 + (BLOCKS[id].state >> 1) : 0);
  const X = x * 16;
  const Y = y * 16 + 1;
  const Z = z * 16;
  const flat = (x0: number, z0: number, x1: number, z1: number): void => {
    for (const [px, pz] of [[x0, z1], [x1, z1], [x1, z0], [x0, z0]]) builder.vertex(X + px, Y, Z + pz, 2, px / 16, pz / 16, tex, 3, sky, glow);
    builder.quadIndices(false);
  };
  if (mask === 0) {
    // Einzelner Punkt mit kurzen Ausläufern
    flat(5, 5, 11, 11);
    flat(7, 3, 9, 13);
    flat(3, 7, 13, 9);
    return;
  }
  flat(6, 6, 10, 10);
  if (mask & 1) flat(6, 0, 10, 6);
  if (mask & 2) flat(10, 6, 16, 10);
  if (mask & 4) flat(6, 10, 10, 16);
  if (mask & 8) flat(0, 6, 6, 10);
  const wall = (pts: [number, number, number, number, number][], n: number): void => {
    for (const [px, py, pz, u, v] of pts) builder.vertex(X + px, y * 16 + py, Z + pz, n, u / 16, v / 16, tex, 3, sky, glow);
    builder.quadIndices(false);
  };
  if (links[0] === 2) wall([[6, 0, 1, 6, 16], [10, 0, 1, 10, 16], [10, 16, 1, 10, 0], [6, 16, 1, 6, 0]], 4);
  if (links[2] === 2) wall([[10, 0, 15, 6, 16], [6, 0, 15, 10, 16], [6, 16, 15, 10, 0], [10, 16, 15, 6, 0]], 5);
  if (links[1] === 2) wall([[15, 0, 6, 6, 16], [15, 0, 10, 10, 16], [15, 16, 10, 10, 0], [15, 16, 6, 6, 0]], 1);
  if (links[3] === 2) wall([[1, 0, 10, 6, 16], [1, 0, 6, 10, 16], [1, 16, 6, 10, 0], [1, 16, 10, 6, 0]], 0);
}

const NEIGHBOR = [1, -1, PAD * PAD, -PAD * PAD, PAD, -PAD];

/** Blöcke aus Quadern: pro Quader sechs Flächen, verdeckte Randflächen entfallen. */
function meshBoxes(blocks: Uint16Array, light: Uint8Array, id: number, x: number, y: number, z: number, p: number, tint: number): void {
  const def = BLOCKS[id];
  const boxes = renderBoxes(def, blocks[p - PAD], blocks[p + 1], blocks[p + PAD], blocks[p - 1]);
  const builder = LAYER[id] === RenderLayer.Cutout ? builders[1] : builders[0];
  // Licht: der Block selbst kann dunkel sein (Treppen filtern Licht) → hellster Nachbar
  let sMax = light[p] >> 4;
  let bMax = light[p] & 15;
  for (const o of NEIGHBOR) {
    const n = p + o;
    if (IS_OPAQUE[blocks[n]]) continue;
    sMax = Math.max(sMax, (light[n] >> 4) - (LIGHT_EMISSION[id] ? 0 : 1));
    bMax = Math.max(bMax, (light[n] & 15) - 1);
  }
  if (LIGHT_EMISSION[id] > 7) bMax = 15;
  const X = x * 16;
  const Y = y * 16;
  const Z = z * 16;
  for (let i = 0; i < boxes.length; i++) {
    const [x0, y0, z0, x1, y1, z1] = boxes[i];
    const own = def.boxTex?.[i] ?? -1;
    for (let d = 0; d < 6; d++) {
      const onEdge = d === 0 ? x1 === 16 : d === 1 ? x0 === 0 : d === 2 ? y1 === 16 : d === 3 ? y0 === 0 : d === 4 ? z1 === 16 : z0 === 0;
      const n = p + NEIGHBOR[d];
      let s = sMax;
      let b = bMax;
      if (onEdge) {
        const nb = blocks[n];
        if (IS_OPAQUE[nb]) continue;
        // Gleiche Blöcke mit voller Berührungsfläche (z. B. Acker neben Acker)
        if (nb === id && (d === 2 || d === 3 ? x1 - x0 === 16 && z1 - z0 === 16 && def.kind !== 'slab' : d < 2 ? z1 - z0 === 16 && boxes.length === 1 : x1 - x0 === 16 && boxes.length === 1)) continue;
        if (LIGHT_EMISSION[id] <= 7) {
          const ln = light[n];
          if (ln !== 0) {
            s = ln >> 4;
            b = Math.max(ln & 15, LIGHT_EMISSION[id]);
          }
        }
      }
      const tex = own >= 0 ? own : def.faces[d];
      // Ecken und Texturkoordinaten (Texel) je Fläche, gegen den Uhrzeigersinn von aussen
      let q: [number, number, number, number, number][];
      switch (d) {
        case 0:
          q = [[x1, y0, z1, 16 - z1, 16 - y0], [x1, y0, z0, 16 - z0, 16 - y0], [x1, y1, z0, 16 - z0, 16 - y1], [x1, y1, z1, 16 - z1, 16 - y1]];
          break;
        case 1:
          q = [[x0, y0, z0, z0, 16 - y0], [x0, y0, z1, z1, 16 - y0], [x0, y1, z1, z1, 16 - y1], [x0, y1, z0, z0, 16 - y1]];
          break;
        case 2:
          q = [[x0, y1, z1, x0, z1], [x1, y1, z1, x1, z1], [x1, y1, z0, x1, z0], [x0, y1, z0, x0, z0]];
          break;
        case 3:
          q = [[x0, y0, z0, x0, z0], [x1, y0, z0, x1, z0], [x1, y0, z1, x1, z1], [x0, y0, z1, x0, z1]];
          break;
        case 4:
          q = [[x0, y0, z1, x0, 16 - y0], [x1, y0, z1, x1, 16 - y0], [x1, y1, z1, x1, 16 - y1], [x0, y1, z1, x0, 16 - y1]];
          break;
        default:
          q = [[x1, y0, z0, 16 - x1, 16 - y0], [x0, y0, z0, 16 - x0, 16 - y0], [x0, y1, z0, 16 - x0, 16 - y1], [x1, y1, z0, 16 - x1, 16 - y1]];
      }
      for (const [px, py, pz, u0, v0] of q) {
        let u = u0;
        let v = v0;
        if (d === 2 && def.topRot && own < 0) {
          for (let r = 0; r < def.topRot; r++) [u, v] = [v, 16 - u];
        }
        builder.vertex(X + px, Y + py, Z + pz, d, u / 16, v / 16, tex, 3, s, b, tint);
      }
      builder.quadIndices(false);
    }
  }
}

/** Anzahl Quads (für Tests/Statistik). */
export function quadCount(data: SectionMeshData): number {
  let n = 0;
  for (const l of [data.opaque, data.cutout, data.translucent]) if (l) n += l.vertexCount / 4;
  return n;
}

