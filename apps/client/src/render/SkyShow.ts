/** Sichtbarer Teil der Himmelsereignisse: Sternschnuppen, fallende Brocken, Regenbogen, Polarlicht und Flugsand. */
import * as THREE from 'three';
import type { World } from '@blockcraft/shared';

const STREAKS = 40;
const GRAINS = 1100;
const R = 14;

interface Streak {
  /** Richtung zum Kopf und Bewegung (beides auf der Himmelskugel). */
  dir: THREE.Vector3;
  move: THREE.Vector3;
  age: number;
  life: number;
  width: number;
}

/** Ein Brocken im Anflug. */
interface Falling {
  to: THREE.Vector3;
  from: THREE.Vector3;
  age: number;
  life: number;
}

export interface ShowState {
  meteors: number;
  aurora: number;
  storm: number;
  rainbow: number;
  /** Sonnenstand als Tagesanteil. */
  day: number;
  wind: readonly [number, number];
}

const quadIndex = (n: number): number[] => Array.from({ length: n }, (_, i) => [0, 1, 2, 0, 2, 3].map((k) => i * 4 + k)).flat();

export class SkyShow {
  readonly group = new THREE.Group();
  private readonly trails: THREE.Mesh;
  private readonly pos = new Float32Array((STREAKS + 8) * 4 * 3);
  private readonly col = new Float32Array((STREAKS + 8) * 4 * 4);
  private readonly streaks: Streak[] = [];
  private readonly fallings: Falling[] = [];
  private readonly balls: THREE.Mesh[] = [];
  private readonly ballGeo = new THREE.PlaneGeometry(1, 1);
  private readonly ballMat: THREE.ShaderMaterial;
  private readonly halos: THREE.Mesh[] = [];
  private readonly haloMat: THREE.ShaderMaterial;
  private readonly bow: THREE.Mesh;
  private readonly bowMat: THREE.ShaderMaterial;
  private readonly curtain: THREE.Mesh;
  private readonly curtainMat: THREE.ShaderMaterial;
  private readonly sand: THREE.Points;
  private readonly sandPos = new Float32Array(GRAINS * 3);
  private readonly grains = Array.from({ length: GRAINS }, () => new THREE.Vector3((Math.random() * 2 - 1) * R, Math.random() * 12 - 4, (Math.random() * 2 - 1) * R));
  private timer = 0;

  constructor() {
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    tg.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    tg.setIndex(quadIndex(STREAKS + 8));
    this.trails = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }));

    this.ballMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      // Harte Stufen statt weichem Verlauf, wie Sonne und Mond
      fragmentShader: `varying vec2 vUv; void main(){ vec2 q = floor(vUv * 14.0) / 14.0 - 0.5 + 1.0 / 28.0; float d = length(q) * 2.0;
        vec3 c = d < 0.3 ? vec3(1.0) : d < 0.52 ? vec3(1.0, 0.86, 0.42) : vec3(1.0, 0.45, 0.12); float a = d < 0.52 ? 1.0 : d < 0.76 ? 0.55 : d < 0.96 ? 0.2 : 0.0; if (a <= 0.0) discard; gl_FragColor = vec4(c, a); }`,
    });

    this.haloMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 vUv; uniform float uTime; void main(){ vec2 q = floor(vUv * 18.0) / 18.0 - 0.5 + 1.0 / 36.0; float d = length(q) * 2.0 + sin(uTime * 3.0) * 0.05;
        float a = d < 0.22 ? 0.85 : d < 0.42 ? 0.55 : d < 0.66 ? 0.32 : d < 0.92 ? 0.14 : 0.0; if (a <= 0.0) discard; gl_FragColor = vec4(mix(vec3(0.85, 1.0, 0.96), vec3(0.05, 0.72, 0.7), smoothstep(0.1, 0.45, d)), a); }`,
    });

    this.bowMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { uAlpha: { value: 0 } },
      vertexShader: 'varying float vBand; varying float vUp; uniform float uAlpha; void main(){ vBand = uv.x; vec4 w = modelMatrix * vec4(position, 1.0); vUp = normalize(w.xyz - cameraPosition).y; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `varying float vBand; varying float vUp; uniform float uAlpha;
        void main(){ float b = floor(vBand * 7.0); vec3 c = b < 1.0 ? vec3(0.55, 0.3, 0.85) : b < 2.0 ? vec3(0.28, 0.35, 0.9) : b < 3.0 ? vec3(0.25, 0.65, 0.95) : b < 4.0 ? vec3(0.35, 0.85, 0.4) : b < 5.0 ? vec3(0.98, 0.92, 0.35) : b < 6.0 ? vec3(1.0, 0.6, 0.2) : vec3(0.95, 0.25, 0.25);
          gl_FragColor = vec4(c, uAlpha * smoothstep(0.0, 0.14, vUp)); }`,
    });
    this.bow = new THREE.Mesh(arch(), this.bowMat);

    this.curtainMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uAlpha: { value: 0 }, uTime: { value: 0 } },
      vertexShader: `varying vec2 vUv; uniform float uTime; void main(){ vUv = uv; vec3 p = position; float w = sin(uv.x * 19.0 + uTime * 0.23) * 26.0 + sin(uv.x * 43.0 - uTime * 0.31) * 11.0; p.xz *= 1.0 + w / 330.0; p.y += sin(uv.x * 11.0 + uTime * 0.17) * 16.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
      fragmentShader: `varying vec2 vUv; uniform float uAlpha; uniform float uTime;
        float h(float n){ return fract(sin(n * 91.7) * 4375.5); }
        void main(){ float x = floor(vUv.x * 220.0); float y = floor(vUv.y * 26.0) / 26.0;
          float ray = 0.55 + 0.45 * sin(x * 0.23 + uTime * 0.5 + h(floor(x / 9.0)) * 6.0); ray *= 0.65 + 0.35 * h(x);
          float fold = 0.5 + 0.5 * sin(vUv.x * 24.0 - uTime * 0.12);
          float a = smoothstep(0.0, 0.1, y) * pow(1.0 - y, 1.7) * ray * (0.55 + 0.6 * fold) * smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
          vec3 c = mix(vec3(0.2, 1.0, 0.55), vec3(0.25, 0.75, 0.95), smoothstep(0.15, 0.5, y)); c = mix(c, vec3(0.65, 0.3, 0.95), smoothstep(0.5, 0.95, y)); gl_FragColor = vec4(c, a * uAlpha); }`,
    });
    this.curtain = new THREE.Mesh(curtainGeometry(), this.curtainMat);

    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(this.sandPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.sand = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xe8cc8c, size: 0.075, transparent: true, opacity: 0.85, depthWrite: false }));

    for (const [m, order] of [
      [this.curtain, -11],
      [this.bow, -9],
      [this.trails, 6],
      [this.sand, 7],
    ] as const) {
      m.frustumCulled = false;
      m.renderOrder = order;
      m.visible = false;
      this.group.add(m);
    }
  }

  /** Ein Brocken fällt auf (x, y, z) zu, schräg aus Richtung (dx, dz). */
  star(x: number, y: number, z: number, dx: number, dz: number, seconds: number): void {
    if (this.fallings.length >= 8) return;
    this.fallings.push({ to: new THREE.Vector3(x, y, z), from: new THREE.Vector3(x + dx * 85, y + 120, z + dz * 85), age: 0, life: seconds });
  }

  /** Zahl der gerade fallenden Brocken bzw. sichtbaren Schweife (Tests). */
  get counts(): { falling: number; streaks: number } {
    return { falling: this.fallings.length, streaks: this.streaks.length };
  }

  update(dt: number, seconds: number, cam: THREE.Vector3, world: World, s: ShowState): void {
    this.trail(dt, cam, s.meteors);
    this.bow.visible = s.rainbow > 0.01;
    if (this.bow.visible) {
      this.bowMat.uniforms.uAlpha.value = s.rainbow * 0.5;
      // Gegenüber der Sonne, aber nie ganz hinter dem Horizont
      const a = s.day * Math.PI * 2;
      const side = Math.cos(a) >= 0 ? -1 : 1;
      this.bow.position.set(cam.x + side * 270, cam.y - 70, cam.z);
      this.bow.rotation.y = Math.PI / 2;
    }
    this.curtain.visible = s.aurora > 0.01;
    if (this.curtain.visible) {
      this.curtainMat.uniforms.uAlpha.value = Math.min(1, s.aurora * 1.25);
      this.curtainMat.uniforms.uTime.value = seconds;
      this.curtain.position.copy(cam);
    }
    this.blow(dt, cam, world, s.storm, s.wind);
  }

  /** Schein um Irrlichter. */
  glow(at: readonly (readonly [number, number, number])[], cam: THREE.Vector3, seconds: number): void {
    this.haloMat.uniforms.uTime.value = seconds;
    while (this.halos.length < Math.min(8, at.length)) {
      const m = new THREE.Mesh(this.ballGeo, this.haloMat);
      m.renderOrder = 6;
      this.halos.push(m);
      this.group.add(m);
    }
    this.halos.forEach((m, i) => {
      m.visible = i < at.length;
      if (!m.visible) return;
      m.position.set(...at[i]);
      m.scale.setScalar(2.4);
      m.lookAt(cam);
    });
  }

  private trail(dt: number, cam: THREE.Vector3, strength: number): void {
    if (strength > 0.05 && dt > 0) {
      this.timer -= dt * strength;
      if (this.timer <= 0 && this.streaks.length < STREAKS) {
        this.timer = 0.05 + Math.random() * 0.26;
        const a = Math.random() * Math.PI * 2;
        const h = 0.22 + Math.random() * 0.6;
        const dir = new THREE.Vector3(Math.cos(a) * Math.sqrt(1 - h * h), h, Math.sin(a) * Math.sqrt(1 - h * h));
        // Alle kommen grob aus derselben Himmelsgegend
        const move = new THREE.Vector3(0.5 + Math.random() * 0.25, -0.35 - Math.random() * 0.2, 0.2 + Math.random() * 0.3).multiplyScalar(0.6 + Math.random() * 0.5);
        this.streaks.push({ dir, move, age: 0, life: 0.7 + Math.random() * 1.1, width: Math.random() < 0.18 ? 4.4 : 2.3 });
      }
    }
    let q = 0;
    const [head, tail, side, view] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const quad = (width: number, r: number, g: number, b: number, alpha: number): void => {
      view.copy(head).sub(cam);
      side.copy(tail).sub(head).cross(view).normalize().multiplyScalar(width);
      const o = q * 12;
      [head.x - side.x, head.y - side.y, head.z - side.z, head.x + side.x, head.y + side.y, head.z + side.z, tail.x + side.x * 0.3, tail.y + side.y * 0.3, tail.z + side.z * 0.3, tail.x - side.x * 0.3, tail.y - side.y * 0.3, tail.z - side.z * 0.3].forEach((v, i) => (this.pos[o + i] = v));
      for (let i = 0; i < 4; i++) this.col.set([r, g, b, i < 2 ? alpha : 0], q * 16 + i * 4);
      q++;
    };
    for (let i = this.streaks.length - 1; i >= 0; i--) {
      const s = this.streaks[i];
      s.age += dt;
      if (s.age >= s.life) {
        this.streaks.splice(i, 1);
        continue;
      }
      head.copy(s.dir).addScaledVector(s.move, s.age).normalize();
      if (head.y < 0.06) continue;
      tail.copy(s.dir).addScaledVector(s.move, Math.max(0, s.age - 0.5)).normalize().multiplyScalar(420).add(cam);
      head.multiplyScalar(420).add(cam);
      quad(s.width, 0.9, 0.95, 1, Math.sin((s.age / s.life) * Math.PI) * 0.95);
    }
    for (let i = this.fallings.length - 1; i >= 0; i--) {
      const f = this.fallings[i];
      f.age += dt;
      if (f.age >= f.life) {
        this.fallings.splice(i, 1);
        continue;
      }
      const t = f.age / f.life;
      head.lerpVectors(f.from, f.to, t);
      tail.lerpVectors(f.from, f.to, Math.max(0, t - 0.32));
      quad(0.9, 1, 0.62, 0.2, 0.9);
      quad(0.4, 1, 0.95, 0.75, 1);
    }
    while (this.balls.length < this.fallings.length) {
      const m = new THREE.Mesh(this.ballGeo, this.ballMat);
      m.frustumCulled = false;
      m.renderOrder = 6;
      this.balls.push(m);
      this.group.add(m);
    }
    this.balls.forEach((m, i) => {
      const f = this.fallings[i];
      m.visible = !!f;
      if (!f) return;
      m.position.lerpVectors(f.from, f.to, f.age / f.life);
      m.scale.setScalar(3.6 + Math.sin(f.age * 40) * 0.4);
      m.lookAt(cam);
    });
    this.trails.visible = q > 0;
    if (!q) return;
    this.trails.geometry.setDrawRange(0, q * 6);
    (this.trails.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.trails.geometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }

  /** Sandkörner jagen waagrecht vorbei, nur unter freiem Himmel. */
  private blow(dt: number, cam: THREE.Vector3, world: World, strength: number, wind: readonly [number, number]): void {
    this.sand.visible = strength > 0.03;
    if (!this.sand.visible) return;
    const n = Math.floor(GRAINS * strength);
    let o = 0;
    const wrap = (v: number): number => ((((v + R) % (2 * R)) + 2 * R) % (2 * R)) - R;
    for (let i = 0; i < n; i++) {
      const g = this.grains[i];
      const v = 13 + (i % 7) * 1.4;
      g.x += wind[0] * v * dt;
      g.z += wind[1] * v * dt;
      g.y += Math.sin(i + g.x * 0.6 + g.z * 0.4) * dt * 1.6;
      if (g.y > 8) g.y -= 12;
      if (g.y < -4) g.y += 12;
      const x = wrap(g.x - cam.x) + cam.x;
      const z = wrap(g.z - cam.z) + cam.z;
      const y = cam.y + g.y;
      if (Math.abs(x - cam.x) + Math.abs(z - cam.z) < 1.2 || world.getLight(Math.floor(x), Math.floor(y), Math.floor(z)) >> 4 < 14) continue;
      this.sandPos[o++] = x;
      this.sandPos[o++] = y;
      this.sandPos[o++] = z;
    }
    this.sand.geometry.setDrawRange(0, o / 3);
    (this.sand.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose(): void {
    for (const m of [this.trails, this.bow, this.curtain, this.sand]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
    this.ballGeo.dispose();
    this.ballMat.dispose();
    this.haloMat.dispose();
  }
}

/** Bogen aus geraden Stücken; `uv.x` läuft von innen nach aussen. */
function arch(): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const n = 48;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI;
    for (const [r, u] of [
      [205, 0],
      [229, 1],
    ]) {
      pos.push(Math.cos(a) * r, Math.sin(a) * r, 0);
      uv.push(u, i / n);
    }
    if (i < n) index.push(i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

/** Vorhang am Nordhimmel (Richtung −Z). */
function curtainGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const n = 90;
  for (let i = 0; i <= n; i++) {
    const a = -Math.PI / 2 + (i / n - 0.5) * 2.5;
    for (const [y, v] of [
      [62, 0],
      [235, 1],
    ]) {
      const r = 330 - y * 0.25;
      pos.push(Math.cos(a) * r, y, Math.sin(a) * r);
      uv.push(i / n, v);
    }
    if (i < n) index.push(i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}
