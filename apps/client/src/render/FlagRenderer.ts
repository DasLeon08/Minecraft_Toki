import * as THREE from 'three';
import { decodeDesign, defs, DESIGN_H, DESIGN_W, mobSkin, YARN, type World } from '@blockcraft/shared';
import type { BoxBatch } from './BoxBatch';
import type { ChunkUniforms } from './ChunkMeshStore';
import { entityLight, type LightEnv } from './entityLight';
import { FOG_GLSL } from './shaders';

const RANGE = 72;
/** Texel je Feld: genug für eine sichtbare Webung. */
const FINE = 6;
/** Grösse des Tuchs in Blöcken. */
export const CLOTH_W = 1.5;
export const CLOTH_H = 1.125;

/** Tuch mit feiner Webung aus einem Muster. */
function paintCloth(design: string | undefined): THREE.DataTexture {
  const px = decodeDesign(design);
  const [w, h] = [DESIGN_W * FINE, DESIGN_H * FINE];
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = YARN[px[Math.floor(y / FINE) * DESIGN_W + Math.floor(x / FINE)]];
      // Kette und Schuss abwechselnd etwas heller und dunkler, Saum ringsum
      const thread = ((x >> 1) + (y >> 1)) % 2 ? 1.02 : 0.93;
      const hem = x < 2 || y < 2 || x >= w - 2 || y >= h - 2 ? 0.82 : 1;
      const o = ((h - 1 - y) * w + x) * 4;
      for (let k = 0; k < 3; k++) data[o + k] = Math.min(255, ((c >> (16 - k * 8)) & 255) * thread * hem);
      data[o + 3] = 255;
    }
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.LinearFilter;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

interface View {
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  state: number;
  design: string;
  light: [number, number, number];
}

/** Fahnen: Am Mast wehen sie in Windrichtung, an der Wand hängen sie als Behang. */
export class FlagRenderer {
  readonly group = new THREE.Group();
  private readonly views = new Map<string, View>();
  private readonly cloths = new Map<string, { tex: THREE.DataTexture; users: number }>();
  private readonly geo = new THREE.PlaneGeometry(1, 1, 18, 6).translate(0.5, -0.5, 0);
  private readonly material: THREE.ShaderMaterial;
  private readonly base = new THREE.Matrix4();
  private timer = 0;
  private yaw = 0;
  /** Windrichtung (Einheitsvektor) und Stärke 0–1.4. */
  wind: [number, number] = [1, 0];
  strength = 0.6;

  constructor(uniforms: ChunkUniforms) {
    this.material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      side: THREE.DoubleSide,
      uniforms: { ...uniforms, uCloth: { value: null }, uLit: { value: new THREE.Vector3(1, 1, 1) }, uNow: { value: 0 }, uPhase: { value: 0 }, uWind: { value: 0.6 }, uHang: { value: 0 } },
      vertexShader: /* glsl */ `
        uniform float uNow, uPhase, uWind, uHang;
        out vec2 vUv; out float vShade; out vec3 vRel;
        const vec2 SIZE = vec2(${CLOTH_W.toFixed(4)}, ${CLOTH_H.toFixed(4)});
        void main() {
          vUv = uv;
          vec3 p;
          if (uHang > 0.5) {
            // Behang: oben fest, unten bewegt er sich leicht
            float d = -position.y;
            float w = sin(uNow * 1.3 + uPhase + position.x * 3.0) * 0.035 * d * d * (0.5 + uWind);
            p = vec3((position.x - 0.5) * SIZE.x, position.y * SIZE.y, abs(w));
            vShade = 0.94 + w * 1.6;
          } else {
            // Am Mast: Die Welle läuft vom Mast zum freien Ende und wird dabei grösser; bei Flaute hängt das Tuch
            float s = position.x;
            float t = uNow * (3.2 + uWind * 4.5) + uPhase;
            float a = s * 7.5 - t;
            float amp = 0.17 * s * (0.35 + uWind * 0.65);
            float droop = max(0.0, 0.85 - uWind) * 1.15;
            float k = droop * (0.55 + 0.45 * s);
            p = vec3(s * SIZE.x * cos(k), position.y * SIZE.y - s * SIZE.x * sin(k), sin(a) * amp + sin(a * 0.5 + position.y * 2.2) * amp * 0.5);
            vShade = 0.9 + cos(a) * 0.16 * min(1.0, s * 2.0);
          }
          vec4 world = modelMatrix * vec4(p, 1.0);
          vRel = world.xyz - cameraPosition;
          gl_Position = projectionMatrix * viewMatrix * world;
        }`,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform sampler2D uCloth; uniform vec3 uLit;
        ${FOG_GLSL}
        in vec2 vUv; in float vShade; in vec3 vRel; layout(location = 0) out vec4 outColor;
        void main() {
          vec3 c = texture(uCloth, vUv).rgb * uLit * vShade;
          outColor = vec4(applyFog(c, vRel), 1.0);
        }`,
    });
  }

  private cloth(design: string): THREE.DataTexture {
    let c = this.cloths.get(design);
    if (!c) {
      c = { tex: paintCloth(design), users: 0 };
      this.cloths.set(design, c);
    }
    c.users++;
    return c.tex;
  }

  private release(design: string): void {
    const c = this.cloths.get(design);
    if (!c || --c.users > 0) return;
    c.tex.dispose();
    this.cloths.delete(design);
  }

  /** Obere Hälfte des Masts mit Knauf (gehört zu den Figuren, das spart Zeichenaufrufe). */
  drawPoles(batch: BoxBatch, world: World, env: LightEnv): void {
    for (const v of this.views.values()) {
      entityLight(world, v.x + 0.5, v.y + 1.2, v.z + 0.5, env, v.light);
      if (v.state) continue;
      this.base.makeTranslation(v.x + 0.5, v.y, v.z + 0.5);
      const [r, g, b] = v.light;
      batch.add(this.base, { size: [2, 15, 2], pivot: [0, 0, 0], at: [0, 23.5, 0], side: mobSkin('ruder') }, r * 0.86, g * 0.78, b * 0.7, 0);
      batch.add(this.base, { size: [3, 2, 3], pivot: [0, 0, 0], at: [0, 32, 0], side: mobSkin('metall') }, r, g * 0.78, b * 0.3, 0);
    }
  }

  update(dt: number, seconds: number, px: number, pz: number, world: World): void {
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = 0.35;
      this.collect(px, pz, world);
    }
    // Der Wind dreht sich nie ruckartig
    const want = Math.atan2(-this.wind[1], this.wind[0]);
    let d = want - this.yaw;
    d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2;
    this.yaw += d * Math.min(1, dt * 0.6);
    const u = this.material.uniforms;
    u.uNow.value = seconds;
    for (const v of this.views.values()) if (!v.state) v.mesh.rotation.y = this.yaw + Math.sin(seconds * 0.6 + v.x * 0.15 + v.z * 0.11) * 0.16;
  }

  private collect(px: number, pz: number, world: World): void {
    const seen = new Set<string>();
    const r = Math.ceil(RANGE / 16);
    const [cx, cz] = [Math.floor(px) >> 4, Math.floor(pz) >> 4];
    for (let dz = -r; dz <= r; dz++)
      for (let dx = -r; dx <= r; dx++) {
        const col = world.getColumn(cx + dx, cz + dz);
        if (!col || col.blockEntities.size === 0) continue;
        for (const [i, be] of col.blockEntities) {
          if (be.type !== 'fahne') continue;
          const [x, y, z] = [col.cx * 16 + (i & 15), i >> 8, col.cz * 16 + ((i >> 4) & 15)];
          const block = defs[world.getBlock(x, y, z)];
          if (block.kind !== 'fahne' || Math.hypot(x - px, z - pz) > RANGE) continue;
          const key = `${x},${y},${z}`;
          const design = be.container.slots[0]?.design ?? '';
          seen.add(key);
          const old = this.views.get(key);
          if (old && old.design === design && old.state === block.state) continue;
          if (old) this.drop(key, old);
          this.views.set(key, this.create(x, y, z, block.state, design));
        }
      }
    for (const [k, v] of this.views) if (!seen.has(k)) this.drop(k, v);
  }

  private create(x: number, y: number, z: number, state: number, design: string): View {
    const mesh = new THREE.Mesh(this.geo, this.material);
    const v: View = { mesh, x, y, z, state, design, light: [1, 1, 1] };
    const tex = this.cloth(design);
    if (state) {
      const f = state - 1;
      const yaw = [Math.PI, Math.PI / 2, 0, -Math.PI / 2][f];
      const out = -0.5 + 1.6 / 16;
      mesh.rotation.y = yaw;
      mesh.position.set(x + 0.5 + Math.sin(yaw) * out, y + 15 / 16, z + 0.5 + Math.cos(yaw) * out);
    } else mesh.position.set(x + 0.5, y + 1.92, z + 0.5);
    mesh.frustumCulled = false;
    const phase = (x * 1.7 + z * 2.3) % 6.28;
    mesh.onBeforeRender = () => {
      const u = this.material.uniforms;
      u.uCloth.value = tex;
      (u.uLit.value as THREE.Vector3).set(...v.light);
      u.uPhase.value = phase;
      u.uHang.value = state ? 1 : 0;
      // Böen: jede Fahne spürt sie ein wenig später
      const gust = Math.sin(u.uNow.value * 0.37 + x * 0.05) * 0.5 + Math.sin(u.uNow.value * 0.83 + z * 0.07) * 0.3;
      u.uWind.value = Math.max(0.15, this.strength * (1 + gust * 0.3));
      this.material.uniformsNeedUpdate = true;
    };
    this.group.add(mesh);
    return v;
  }

  private drop(key: string, v: View): void {
    this.group.remove(v.mesh);
    this.release(v.design);
    this.views.delete(key);
  }

  get count(): number {
    return this.views.size;
  }

  dispose(): void {
    for (const [k, v] of [...this.views]) this.drop(k, v);
    this.geo.dispose();
    this.material.dispose();
  }
}
