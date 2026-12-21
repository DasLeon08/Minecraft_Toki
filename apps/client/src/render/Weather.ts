import * as THREE from 'three';
import type { World } from '@blockcraft/shared';

const DROPS = 1500;
const FLAKES = 700;
const R = 15;

/** Regenstriche bzw. Schneeflocken rund um die Kamera – nur unter freiem Himmel. */
export class Weather {
  readonly group = new THREE.Group();
  private readonly rainPos = new Float32Array(DROPS * 6);
  private readonly snowPos = new Float32Array(FLAKES * 3);
  private readonly rain: THREE.LineSegments;
  private readonly snow: THREE.Points;
  private readonly drops = Array.from({ length: DROPS }, () => new THREE.Vector3((Math.random() * 2 - 1) * R, Math.random() * 20 - 8, (Math.random() * 2 - 1) * R));
  /** Stärke 0–1 (weich ein- und ausgeblendet). */
  strength = 0;

  constructor() {
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0x9ebbe6, transparent: true, opacity: 0.5, depthWrite: false }));
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(this.snowPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.snow = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 0.09, transparent: true, opacity: 0.9, depthWrite: false }));
    for (const o of [this.rain, this.snow]) {
      o.frustumCulled = false;
      o.renderOrder = 7;
      o.visible = false;
      this.group.add(o);
    }
  }

  /** `kind`: 0 = nichts, 1 = Regen, 2 = Schnee an der Kameraposition. */
  update(dt: number, camera: THREE.Vector3, world: World, active: boolean, kind: 0 | 1 | 2): void {
    this.strength += ((active ? 1 : 0) - this.strength) * Math.min(1, dt * 0.7);
    if (this.strength < 0.03 || kind === 0) {
      this.rain.visible = this.snow.visible = false;
      return;
    }
    const snowing = kind === 2;
    this.rain.visible = !snowing;
    this.snow.visible = snowing;
    const fall = snowing ? 2.2 : 20;
    const target = snowing ? this.snowPos : this.rainPos;
    const n = Math.floor((snowing ? FLAKES : DROPS) * this.strength);
    let o = 0;
    for (let i = 0; i < n; i++) {
      const d = this.drops[i];
      d.y -= fall * dt * (0.85 + (i % 7) * 0.05);
      if (snowing) d.x += Math.sin(i + d.y) * dt * 0.5;
      if (d.y < -8) {
        d.y += 20;
        d.x = (Math.random() * 2 - 1) * R;
        d.z = (Math.random() * 2 - 1) * R;
      }
      // Feste Weltpositionen: Die Tropfen wandern nicht mit der Kamera mit
      const x = wrap(d.x - camera.x) + camera.x;
      const z = wrap(d.z - camera.z) + camera.z;
      if (Math.abs(x - camera.x) + Math.abs(z - camera.z) < 1.5) continue; // nicht direkt vor der Nase
      const y = camera.y + d.y;
      if (world.getLight(Math.floor(x), Math.floor(y), Math.floor(z)) >> 4 < 15) continue;
      target[o++] = x;
      target[o++] = y;
      target[o++] = z;
      if (!snowing) {
        target[o++] = x;
        target[o++] = y + 0.75;
        target[o++] = z;
      }
    }
    const geo = snowing ? this.snow.geometry : this.rain.geometry;
    geo.setDrawRange(0, o / 3);
    (geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose(): void {
    for (const o of [this.rain, this.snow]) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  }
}

function wrap(v: number): number {
  const w = R * 2;
  return ((((v + R) % w) + w) % w) - R;
}
