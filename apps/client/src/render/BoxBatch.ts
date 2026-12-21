import * as THREE from 'three';
import { MOB_SKINS, paintMobSkins } from '@blockcraft/shared';
import type { ChunkUniforms } from './ChunkMeshStore';

/** Ein Teil einer Figur in Pixeln (1/16 Block). */
export interface Part {
  /** Breite, Höhe, Tiefe. */
  size: readonly [number, number, number];
  /** Drehpunkt relativ zu den Füssen. */
  pivot: readonly [number, number, number];
  /** Mitte des Quaders relativ zum Drehpunkt. */
  at: readonly [number, number, number];
  /** Kacheln: Seiten, Vorderseite, Oberseite. */
  side: number;
  front?: number;
  top?: number;
}

const FLOATS = 16 + 3 + 3 + 4;

/**
 * Zeichnet beliebig viele texturierte Quader in einem einzigen Draw Call.
 * Pro Frame werden alle Teile neu eingetragen (`begin` → `add` → `end`).
 */
export class BoxBatch {
  readonly mesh: THREE.Mesh;
  private readonly geo = new THREE.InstancedBufferGeometry();
  private data: Float32Array;
  private buffer: THREE.InstancedInterleavedBuffer;
  private capacity = 512;
  private count = 0;
  private readonly material: THREE.ShaderMaterial;
  private readonly atlas: THREE.DataArrayTexture;

  constructor(uniforms: ChunkUniforms) {
    this.atlas = new THREE.DataArrayTexture(paintMobSkins(), 16, 16, MOB_SKINS.length);
    this.atlas.format = THREE.RGBAFormat;
    this.atlas.type = THREE.UnsignedByteType;
    this.atlas.magFilter = this.atlas.minFilter = THREE.NearestFilter;
    this.atlas.wrapS = this.atlas.wrapT = THREE.RepeatWrapping;
    this.atlas.colorSpace = THREE.NoColorSpace;
    this.atlas.needsUpdate = true;

    // Einheitswürfel mit Flächennummer
    const box = new THREE.BoxGeometry(1, 1, 1);
    const face = new Float32Array(24);
    for (let i = 0; i < 24; i++) face[i] = i >> 2; // +X, −X, +Y, −Y, +Z, −Z
    this.geo.setAttribute('position', box.getAttribute('position'));
    this.geo.setAttribute('uv', box.getAttribute('uv'));
    this.geo.setAttribute('aFace', new THREE.BufferAttribute(face, 1));
    this.geo.setIndex(box.getIndex());
    this.data = new Float32Array(this.capacity * FLOATS);
    this.buffer = this.bind();

    this.material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: { uSkins: { value: this.atlas }, uFogColor: uniforms.uFogColor, uFogNear: uniforms.uFogNear, uFogFar: uniforms.uFogFar },
      vertexShader: /* glsl */ `
        in float aFace; in vec4 aM0; in vec4 aM1; in vec4 aM2; in vec4 aM3; in vec3 aSize; in vec3 aTile; in vec4 aLight;
        out vec2 vUv; flat out float vLayer; out vec3 vLight; out float vFlash; out float vFogDepth;
        void main() {
          mat4 m = mat4(aM0, aM1, aM2, aM3);
          int f = int(aFace + 0.5);
          vec2 size = f < 2 ? vec2(aSize.z, aSize.y) : f < 4 ? vec2(aSize.x, aSize.z) : vec2(aSize.x, aSize.y);
          vUv = vec2(uv.x, 1.0 - uv.y) * size / 16.0;
          vLayer = f == 5 ? aTile.y : (f == 2 || f == 3) ? aTile.z : aTile.x;
          vec3 n = normalize(mat3(m) * (f == 0 ? vec3(1,0,0) : f == 1 ? vec3(-1,0,0) : f == 2 ? vec3(0,1,0) : f == 3 ? vec3(0,-1,0) : f == 4 ? vec3(0,0,1) : vec3(0,0,-1)));
          float shade = n.x * n.x * 0.8 + n.z * n.z * 0.68 + n.y * n.y * (n.y > 0.0 ? 1.0 : 0.55);
          vLight = aLight.rgb * shade;
          vFlash = aLight.a;
          vec4 mv = viewMatrix * m * vec4(position, 1.0);
          vFogDepth = length(mv.xyz);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        precision highp float; precision highp sampler2DArray;
        uniform sampler2DArray uSkins; uniform vec3 uFogColor; uniform float uFogNear; uniform float uFogFar;
        in vec2 vUv; flat in float vLayer; in vec3 vLight; in float vFlash; in float vFogDepth;
        layout(location = 0) out vec4 outColor;
        void main() {
          vec3 c = texture(uSkins, vec3(vUv, vLayer)).rgb * vLight;
          // vFlash > 0: getroffen (rot), < 0: kurz vor dem Platzen (weiss)
          c = mix(c, vFlash > 0.0 ? vec3(0.95, 0.22, 0.16) : vec3(1.0), abs(vFlash));
          outColor = vec4(mix(c, uFogColor, smoothstep(uFogNear, uFogFar, vFogDepth)), 1.0);
        }`,
    });
    this.mesh = new THREE.Mesh(this.geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }

  private bind(): THREE.InstancedInterleavedBuffer {
    const b = new THREE.InstancedInterleavedBuffer(this.data, FLOATS, 1);
    b.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < 4; i++) this.geo.setAttribute(`aM${i}`, new THREE.InterleavedBufferAttribute(b, 4, i * 4));
    this.geo.setAttribute('aSize', new THREE.InterleavedBufferAttribute(b, 3, 16));
    this.geo.setAttribute('aTile', new THREE.InterleavedBufferAttribute(b, 3, 19));
    this.geo.setAttribute('aLight', new THREE.InterleavedBufferAttribute(b, 4, 22));
    return b;
  }

  begin(): void {
    this.count = 0;
  }

  /** Trägt einen Quader ein. `m` = Matrix des Teils (Drehpunkt), Licht als RGB, `flash` siehe Shader. */
  add(m: THREE.Matrix4, p: Part, r: number, g: number, b: number, flash: number, grow = 0): void {
    if (this.count >= this.capacity) {
      this.capacity *= 2;
      const next = new Float32Array(this.capacity * FLOATS);
      next.set(this.data);
      this.data = next;
      this.geo.dispose();
      this.buffer = this.bind();
    }
    const e = m.elements;
    const d = this.data;
    const o = this.count++ * FLOATS;
    const sx = (p.size[0] + grow) / 16;
    const sy = (p.size[1] + grow) / 16;
    const sz = (p.size[2] + grow) / 16;
    const ax = p.at[0] / 16;
    const ay = p.at[1] / 16;
    const az = p.at[2] / 16;
    for (let i = 0; i < 3; i++) {
      d[o + i] = e[i] * sx;
      d[o + 4 + i] = e[4 + i] * sy;
      d[o + 8 + i] = e[8 + i] * sz;
      d[o + 12 + i] = e[i] * ax + e[4 + i] * ay + e[8 + i] * az + e[12 + i];
    }
    d[o + 3] = d[o + 7] = d[o + 11] = 0;
    d[o + 15] = 1;
    d[o + 16] = p.size[0];
    d[o + 17] = p.size[1];
    d[o + 18] = p.size[2];
    d[o + 19] = p.side;
    d[o + 20] = p.front ?? p.side;
    d[o + 21] = p.top ?? p.side;
    d[o + 22] = r;
    d[o + 23] = g;
    d[o + 24] = b;
    d[o + 25] = flash;
  }

  end(): void {
    this.geo.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    this.buffer.clearUpdateRanges();
    this.buffer.addUpdateRange(0, this.count * FLOATS);
    this.buffer.needsUpdate = true;
  }

  dispose(): void {
    this.geo.dispose();
    this.material.dispose();
    this.atlas.dispose();
  }
}
