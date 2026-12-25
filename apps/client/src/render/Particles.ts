import * as THREE from 'three';
import { getBlock, getItem, paintTexture, TEXTURE_NAMES, type ParticleKind, type TextureName, type World } from '@blockcraft/shared';
import { entityLight, type LightEnv } from './entityLight';

const MAX = 1500;

interface P {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  max: number;
  size: number;
  r: number;
  g: number;
  b: number;
  gravity: number;
  drag: number;
  collide: boolean;
  glow: boolean;
}

const rnd = (a: number, b: number): number => a + Math.random() * (b - a);

/** Quadratische Partikel in einem einzigen Draw Call. */
export class Particles {
  readonly points: THREE.Points;
  private readonly list: P[] = [];
  private readonly pos = new Float32Array(MAX * 3);
  private readonly col = new Float32Array(MAX * 3);
  private readonly size = new Float32Array(MAX);
  private readonly geo = new THREE.BufferGeometry();
  private readonly mat: THREE.ShaderMaterial;
  private readonly palettes = new Map<number, number[]>();
  private readonly light: [number, number, number] = [1, 1, 1];

  constructor() {
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uHeight: { value: 720 } },
      vertexShader: `attribute vec3 aColor; attribute float aSize; uniform float uHeight; varying vec3 vC;
        void main(){ vC = aColor; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = max(1.0, aSize * uHeight * projectionMatrix[1][1] * 0.5 / max(0.1, -mv.z)); }`,
      fragmentShader: `varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.0); }`,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
  }

  private add(p: P): void {
    if (this.list.length >= MAX) this.list.shift();
    this.list.push(p);
  }

  /** Einige typische Farben eines Blocks (aus seiner Textur). */
  private palette(block: number): number[] {
    return this.colorsOf(block, getBlock(block).faces[0], getBlock(block).mapColor);
  }

  private colorsOf(key: number, layer: number, fallback: number): number[] {
    let p = this.palettes.get(key);
    if (!p) {
      const px = paintTexture(TEXTURE_NAMES[layer] as TextureName);
      p = [];
      for (let i = 0; i < 40 && p.length < 12; i++) {
        const o = ((i * 37) % 256) * 4;
        if (px[o + 3] > 120) p.push((px[o] << 16) | (px[o + 1] << 8) | px[o + 2]);
      }
      if (!p.length) p.push(fallback);
      this.palettes.set(key, p);
    }
    return p;
  }

  private burst(x: number, y: number, z: number, n: number, colors: number[], o: Partial<P> & { spread?: number; speed?: number; up?: number }): void {
    const spread = o.spread ?? 0.4;
    const speed = o.speed ?? 1.6;
    for (let i = 0; i < n; i++) {
      const c = colors[(Math.random() * colors.length) | 0];
      const max = (o.max ?? 0.7) * rnd(0.6, 1.3);
      this.add({
        x: x + rnd(-spread, spread),
        y: y + rnd(-spread, spread),
        z: z + rnd(-spread, spread),
        vx: rnd(-speed, speed),
        vy: rnd(-speed * 0.3, speed) + (o.up ?? 0),
        vz: rnd(-speed, speed),
        life: max,
        max,
        size: (o.size ?? 0.09) * rnd(0.7, 1.3),
        r: ((c >> 16) & 255) / 255,
        g: ((c >> 8) & 255) / 255,
        b: (c & 255) / 255,
        gravity: o.gravity ?? 12,
        drag: o.drag ?? 1.5,
        collide: o.collide ?? true,
        glow: o.glow ?? false,
      });
    }
  }

  emit(kind: ParticleKind, x: number, y: number, z: number, count: number, block?: number): void {
    const colors = block && kind !== 'note' ? this.palette(block) : [0xffffff];
    switch (kind) {
      case 'break':
        return this.burst(x, y, z, count, colors, { spread: 0.38, speed: 1.7, up: 1 });
      case 'land':
        return this.burst(x, y + 0.05, z, count, colors, { spread: 0.3, speed: 1.8, up: 0.8, max: 0.45 });
      case 'hit':
        return this.burst(x, y, z, count, [0xd84838, 0xa82a24], { spread: 0.25, speed: 2, max: 0.4 });
      case 'crit':
        return this.burst(x, y, z, count, [0xfff0a0, 0xffd050, 0xffffff], { spread: 0.3, speed: 2.4, max: 0.5, gravity: 4, glow: true, collide: false });
      case 'smoke':
        return this.burst(x, y, z, count, [0x4a4a50, 0x6a6a72, 0x8a8a92], { spread: 0.25, speed: 0.35, up: 0.7, gravity: -1.2, size: 0.15, max: 1.1, collide: false });
      case 'steam':
        return this.burst(x, y, z, count, [0xffffff, 0xe4f2f6, 0xcfe6ec], { spread: 0.3, speed: 0.5, up: 7.5, gravity: 2.4, drag: 0.4, size: 0.3, max: 1.9, collide: false });
      case 'bubble':
        return this.burst(x, y, z, count, [0xd8f6ff, 0xffffff, 0x9ad8f0], { spread: 0.35, speed: 0.35, up: 2.4, gravity: -1.2, drag: 0.35, size: 0.09, max: 2.6, collide: false });
      case 'leaf':
        return this.burst(x, y, z, count, [0xf0b83c, 0xe07e2c, 0xc23c2e, 0xd89a28], { spread: 0.4, speed: 0.7, gravity: 0.75, drag: 0.25, size: 0.1, max: 7 });
      case 'ash':
        return this.burst(x, y, z, count, [0x7a7678, 0x5a5658, 0x9a9698, 0xff8a3a], { spread: 0.4, speed: 0.4, gravity: 0.5, drag: 0.2, size: 0.055, max: 8 });
      case 'spores':
        return this.burst(x, y, z, count, [0xc05a92, 0xf6b0d4, 0xe080b8], { spread: 1.8, speed: 0.25, gravity: -0.15, size: 0.1, max: 1.8, collide: false, glow: true });
      case 'heart':
        return this.burst(x, y, z, count, [0xe83a5a, 0xff7a94], { spread: 0.35, speed: 0.25, up: 0.9, gravity: 0, size: 0.13, max: 0.9, collide: false, glow: true });
      case 'frost':
        return this.burst(x, y, z, count, [0xffffff, 0xbfeaff, 0x7accf4], { spread: 0.5, speed: 1.1, up: 0.8, gravity: 0.7, drag: 1.4, size: 0.11, max: 1.3, collide: false, glow: true });
      case 'splash':
        return this.burst(x, y, z, count, [0x8cbcf4, 0xc8e2ff, 0x4a8be0], { spread: 0.4, speed: 1.6, up: 2.2, max: 0.6 });
      case 'flame':
        return this.burst(x, y, z, count, [0xffde6a, 0xffa02e, 0xe0701e], { spread: 0.45, speed: 0.2, up: 0.5, gravity: -0.6, max: 0.7, collide: false, glow: true });
      case 'crumble':
        return this.burst(x, y, z, count, [0x66502f, 0x528238, 0x7a6238, 0x6a9e48], { spread: 0.35, speed: 0.7, max: 0.9 });
      case 'rune':
        return this.burst(x, y, z, count, [0x2fc4b2, 0xb6fff0, 0x7ae8d8], { spread: 0.5, speed: 0.5, up: 1, gravity: -0.8, max: 1.2, collide: false, glow: true });
      case 'growth':
        return this.burst(x, y, z, count, [0x9ae05a, 0x66c83a, 0xd8ff9a], { spread: 0.45, speed: 0.25, up: 0.4, gravity: -0.3, max: 0.9, collide: false, glow: true });
      case 'note': {
        // Farbe nach Tonhöhe (hier in `block`)
        const h = new THREE.Color().setHSL(((block ?? 0) / 25) * 0.85, 0.9, 0.6);
        return this.burst(x, y, z, count, [h.getHex()], { spread: 0.05, speed: 0.1, up: 1.2, gravity: 0, size: 0.16, max: 0.8, collide: false, glow: true });
      }
      case 'explosion':
        this.burst(x, y, z, count, [0xffe29a, 0xffa03a, 0xf06a24], { spread: 0.8, speed: 5, gravity: 1, max: 0.45, size: 0.32, collide: false, glow: true, drag: 4 });
        return this.burst(x, y, z, count, [0x55555c, 0x77777f, 0x9a9aa2], { spread: 1.2, speed: 3, gravity: -0.8, max: 1.5, size: 0.36, collide: false, drag: 3 });
    }
  }

  /** Splitter an der gerade bearbeiteten Blockfläche. */
  chip(x: number, y: number, z: number, nx: number, ny: number, nz: number, block: number): void {
    const c = this.palette(block);
    this.burst(x + nx * 0.06, y + ny * 0.06, z + nz * 0.06, 1, c, { spread: 0.12, speed: 0.8, up: 0.5, max: 0.45, size: 0.07 });
  }

  /** Krümel beim Essen: fallen vor dem Mund in Blickrichtung (`dir`) herunter. */
  crumbs(eye: THREE.Vector3, dir: THREE.Vector3, item: number): void {
    const c = this.colorsOf(-1 - item, getItem(item)?.icon ?? 0, 0xc08a4a);
    this.burst(eye.x + dir.x * 0.6, eye.y - 0.3 + dir.y * 0.6, eye.z + dir.z * 0.6, 5, c, { spread: 0.1, speed: 0.5, up: 0.7, max: 0.5, size: 0.03 });
  }

  clearPalettes(): void {
    this.palettes.clear();
  }

  get count(): number {
    return this.list.length;
  }

  update(dt: number, world: World, env: LightEnv, viewHeight: number): void {
    this.mat.uniforms.uHeight.value = viewHeight;
    let n = 0;
    for (let i = 0; i < this.list.length; i++) {
      const p = this.list[i];
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vy -= p.gravity * dt;
      const d = Math.max(0, 1 - p.drag * dt);
      p.vx *= d;
      p.vz *= d;
      if (p.gravity <= 0) p.vy *= d;
      const ny = p.y + p.vy * dt;
      if (p.collide && getBlock(world.getBlock(Math.floor(p.x), Math.floor(ny), Math.floor(p.z))).opaque) {
        p.vy = 0;
        p.vx *= 0.7;
        p.vz *= 0.7;
      } else p.y = ny;
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      if (p.glow) this.light[0] = this.light[1] = this.light[2] = 1;
      else entityLight(world, p.x, p.y + 0.1, p.z, env, this.light);
      this.pos[n * 3] = p.x;
      this.pos[n * 3 + 1] = p.y;
      this.pos[n * 3 + 2] = p.z;
      this.col[n * 3] = p.r * this.light[0];
      this.col[n * 3 + 1] = p.g * this.light[1];
      this.col[n * 3 + 2] = p.b * this.light[2];
      this.size[n] = p.size * Math.min(1, 0.35 + p.life / p.max);
      this.list[n] = p;
      n++;
    }
    this.list.length = n;
    this.geo.setDrawRange(0, n);
    this.points.visible = n > 0;
    for (const a of ['position', 'aColor', 'aSize']) (this.geo.getAttribute(a) as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }
}
