/** Bilder der Kreaturen fürs Naturkundebuch: dieselben Figuren wie im Spiel, auf eine 2D-Fläche gezeichnet. */
import * as THREE from 'three';
import { MOB_SKINS, MOBS, paintMobSkins, type MobType } from '@blockcraft/shared';
import type { Part } from '../render/BoxBatch';
import { drawModel, modelFor, type Pose } from '../render/creatures';

let skins: HTMLCanvasElement[] | null = null;

/** Jede Kachel einmal als kleine Zeichenfläche. */
function skin(layer: number): HTMLCanvasElement {
  if (!skins) {
    const px = paintMobSkins();
    skins = MOB_SKINS.map((_, i) => {
      const c = document.createElement('canvas');
      c.width = c.height = 16;
      const ctx = c.getContext('2d')!;
      const img = ctx.createImageData(16, 16);
      img.data.set(px.subarray(i * 1024, (i + 1) * 1024));
      ctx.putImageData(img, 0, 0);
      return c;
    });
  }
  return skins[layer] ?? skins[0];
}

interface Face {
  depth: number;
  /** Ecke links oben und die beiden Kanten im Bild. */
  o: THREE.Vector3;
  u: THREE.Vector3;
  v: THREE.Vector3;
  w: number;
  h: number;
  layer: number;
  shade: number;
  tint: [number, number, number];
}

/** Flächen eines Quaders: Achse der Normalen, Richtung, und welche Achsen Breite und Höhe sind. */
const SIDES = [
  { n: 0, s: 1, u: 2, us: -1, v: 1, vs: -1 },
  { n: 0, s: -1, u: 2, us: 1, v: 1, vs: -1 },
  { n: 1, s: 1, u: 0, us: 1, v: 2, vs: 1 },
  { n: 1, s: -1, u: 0, us: 1, v: 2, vs: -1 },
  { n: 2, s: 1, u: 0, us: 1, v: 1, vs: -1 },
  { n: 2, s: -1, u: 0, us: -1, v: 1, vs: -1 },
] as const;

const POSE: Pose = { walk: 0, swing: 0, stride: 0, gait: 0, headYaw: 0, headPitch: 0, time: 0, attack: 0, swell: 0, sheared: false, grazing: false, variant: 0 };

/**
 * Zeichnet eine Kreatur schräg von vorn. `turn` dreht sie (Radiant), `silhouette` zeigt nur den Schatten.
 * `time` bewegt Flügel, Fühler und Beine.
 */
export function drawPortrait(canvas: HTMLCanvasElement, type: MobType, turn: number, time: number, silhouette = false): void {
  const ctx = canvas.getContext('2d')!;
  const [W, H] = [canvas.width, canvas.height];
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.imageSmoothingEnabled = false;
  const def = MOBS[type];
  const faces: Face[] = [];
  const view = new THREE.Matrix4().makeRotationX(0.32).multiply(new THREE.Matrix4().makeRotationY(turn));
  const m = new THREE.Matrix4();
  const collect = {
    add: (world: THREE.Matrix4, p: Part, r: number, g: number, b: number, _flash: number, grow = 0): void => {
      m.multiplyMatrices(view, world);
      const half = [(p.size[0] + grow) / 32, (p.size[1] + grow) / 32, (p.size[2] + grow) / 32];
      const at = new THREE.Vector3(p.at[0] / 16, p.at[1] / 16, p.at[2] / 16);
      for (const f of SIDES) {
        const n = new THREE.Vector3().setComponent(f.n, f.s).transformDirection(m);
        if (n.z <= 0.01) continue;
        const o = at.clone();
        o.setComponent(f.n, o.getComponent(f.n) + half[f.n] * f.s);
        const u = new THREE.Vector3().setComponent(f.u, f.us * 2 * half[f.u]);
        const v = new THREE.Vector3().setComponent(f.v, f.vs * 2 * half[f.v]);
        const centre = o.clone().applyMatrix4(m);
        o.addScaledVector(u, -0.5).addScaledVector(v, -0.5).applyMatrix4(m);
        const dir = (x: THREE.Vector3): THREE.Vector3 => {
          const len = x.length();
          return x.transformDirection(m).multiplyScalar(len);
        };
        const layer = f.n === 2 && f.s === -1 ? (p.front ?? p.side) : f.n === 1 ? (p.top ?? p.side) : p.side;
        faces.push({ depth: centre.z, o, u: dir(u), v: dir(v), w: p.size[f.u], h: p.size[f.v], layer, shade: f.n === 1 ? (f.s > 0 ? 1 : 0.5) : f.n === 0 ? 0.82 : 0.94, tint: [r, g, b] });
      }
    },
  };
  drawModel(collect, modelFor(type), new THREE.Matrix4(), { ...POSE, time, walk: time * 2 }, [1, 1, 1], 0);
  if (!faces.length) return;
  faces.sort((a, b) => a.depth - b.depth);
  // Grösse und Lage aus den Umrissen
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const f of faces)
    for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const x = f.o.x + f.u.x * a + f.v.x * b;
      const y = f.o.y + f.u.y * a + f.v.y * b;
      [x0, x1, y0, y1] = [Math.min(x0, x), Math.max(x1, x), Math.min(y0, y), Math.max(y1, y)];
    }
  const size = Math.max(def.height * 1.1, def.width * 1.5, y1 - y0, (x1 - x0) * 0.9);
  const scale = Math.min(W, H) / (size * 1.12);
  const [cx, cy] = [W / 2 - ((x0 + x1) / 2) * scale, H / 2 + ((y0 + y1) / 2) * scale];
  for (const f of faces) {
    const [w, h] = [Math.max(1, Math.round(f.w)), Math.max(1, Math.round(f.h))];
    // Kachel in Pixel-Einheiten auf das Parallelogramm der Fläche legen (y zeigt im Bild nach unten)
    ctx.setTransform((f.u.x * scale) / w, (-f.u.y * scale) / w, (f.v.x * scale) / h, (-f.v.y * scale) / h, cx + f.o.x * scale, cy - f.o.y * scale);
    const tile = skin(f.layer);
    // Grosse Teile wiederholen die Kachel wie im Spiel
    for (let y = 0; y < h; y += 16) for (let x = 0; x < w; x += 16) ctx.drawImage(tile, 0, 0, Math.min(16, w - x), Math.min(16, h - y), x - 0.02, y - 0.02, Math.min(16, w - x) + 0.04, Math.min(16, h - y) + 0.04);
    const [r, g, b] = f.tint.map((c) => Math.round(c * f.shade * 255));
    if (r < 250 || g < 250 || b < 250) {
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
      ctx.fillRect(-0.02, -0.02, w + 0.04, h + 0.04);
      ctx.globalCompositeOperation = 'source-over';
    }
  }
  if (!silhouette) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = '#33435f';
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'source-over';
}
