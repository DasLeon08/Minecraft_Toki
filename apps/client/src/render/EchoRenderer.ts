/** Klangschale: Kanten der gefundenen Blöcke leuchten durch die Wände hindurch, der Klang läuft als Welle nach aussen. */
import * as THREE from 'three';
import { defs } from '@blockcraft/shared';

/** So lange leuchtet jeder Fund, und so schnell läuft die Welle (Blöcke je Sekunde). */
const GLOW = 7;
const WAVE = 9;
const EDGES = [0, 1, 1, 3, 3, 2, 2, 0, 4, 5, 5, 7, 7, 6, 6, 4, 0, 4, 1, 5, 2, 6, 3, 7];

export class EchoRenderer {
  private lines: THREE.LineSegments<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  private age = 0;

  constructor(private readonly scene: THREE.Scene) {}

  /** Zahl der Funde, die gerade zu sehen sind (Tests). */
  get count(): number {
    return this.lines ? this.lines.geometry.getAttribute('position').count / EDGES.length : 0;
  }

  show(x: number, y: number, z: number, list: readonly (readonly [number, number, number, number])[]): void {
    this.clear();
    if (!list.length) return;
    const pos = new Float32Array(list.length * EDGES.length * 3);
    const color = new Float32Array(pos.length);
    const delay = new Float32Array(list.length * EDGES.length);
    const c = new THREE.Color();
    list.forEach(([bx, by, bz, id], n) => {
      c.set(defs[id]?.mapColor ?? 0xffffff);
      // Kräftige, helle Fassung der Blockfarbe, damit auch Kohle auffällt
      const hsl = c.getHSL({ h: 0, s: 0, l: 0 });
      c.setHSL(hsl.h, Math.min(1, hsl.s * 1.8), Math.max(0.62, hsl.l));
      const wait = Math.hypot(bx + 0.5 - x, by + 0.5 - y, bz + 0.5 - z) / WAVE;
      EDGES.forEach((corner, k) => {
        const i = n * EDGES.length + k;
        pos.set([bx - x + (corner & 1 ? 0.96 : 0.04), by - y + (corner & 2 ? 0.96 : 0.04), bz - z + (corner & 4 ? 0.96 : 0.04)], i * 3);
        color.set([c.r, c.g, c.b], i * 3);
        delay[i] = wait;
      });
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(color, 3));
    g.setAttribute('aDelay', new THREE.BufferAttribute(delay, 1));
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uAge: { value: 0 } },
      vertexShader: `attribute vec3 aColor; attribute float aDelay; uniform float uAge; varying vec3 vColor; varying float vA;
        void main(){ float a = uAge - aDelay; vColor = mix(vec3(1.0), aColor, smoothstep(0.0, 0.5, a));
          vA = step(0.0, a) * (1.0 - smoothstep(${(GLOW - 1.5).toFixed(1)}, ${GLOW.toFixed(1)}, a)) * (0.72 + 0.28 * sin(a * 5.0));
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: 'varying vec3 vColor; varying float vA; void main(){ if (vA <= 0.01) discard; gl_FragColor = vec4(vColor, vA); }',
    });
    this.lines = new THREE.LineSegments(g, m);
    this.lines.position.set(x, y, z);
    this.lines.frustumCulled = false;
    this.lines.renderOrder = 6;
    this.age = 0;
    this.scene.add(this.lines);
  }

  update(dt: number): void {
    if (!this.lines) return;
    this.age += dt;
    this.lines.material.uniforms.uAge.value = this.age;
    if (this.age > GLOW + 3) this.clear();
  }

  clear(): void {
    if (!this.lines) return;
    this.scene.remove(this.lines);
    this.lines.geometry.dispose();
    this.lines.material.dispose();
    this.lines = null;
  }
}
