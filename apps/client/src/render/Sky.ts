import './color';
import * as THREE from 'three';
import { SimplexNoise } from '@blockcraft/shared';
import type { ChunkUniforms } from './ChunkMeshStore';
import { SKY_GLSL } from './shaders';

/**
 * Himmel mit Tag-Nacht-Zyklus: Farbverlauf, eigene Sonne (Scheibe mit Ring),
 * Mond mit Kratern, Sterne und prozedurale Wolken.
 */
const DAY_TOP = new THREE.Color(0x3f86d8);
const DAY_LOW = new THREE.Color(0xa6d2f0);
const DUSK_TOP = new THREE.Color(0x5a5a9c);
const DUSK_LOW = new THREE.Color(0xf79a58);
const NIGHT_TOP = new THREE.Color(0x070d26);
const NIGHT_LOW = new THREE.Color(0x1b2850);
const STORM = new THREE.Color(0x5a6370);
const RIM_TOP = new THREE.Color(0x0b0720);
const RIM_LOW = new THREE.Color(0x2c1f5c);
const RIM_GLOW = new THREE.Color(0x3fa8b8);
const RIM_TINT = new THREE.Color(0.9, 0.88, 1.12);
const DAY_TINT = new THREE.Color(1, 1, 1);
const DUSK_TINT = new THREE.Color(1, 0.84, 0.7);
const NIGHT_TINT = new THREE.Color(0.74, 0.84, 1.08);

/** Wolken: Zellen zu 12 Blöcken, 4 Blöcke dick, 64 × 64 Zellen je Kachel. */
const CLOUD_CELL = 12;
const CLOUD_CELLS = 64;
const CLOUD_Y = 158;

export type SkyUniforms = Pick<ChunkUniforms, 'uSkyTop' | 'uSkyLow' | 'uSkyGlow' | 'uSkyGlowDir' | 'uSkyGlowAmount' | 'uFogSky'>;

export function createSkyUniforms(): SkyUniforms {
  return {
    uSkyTop: { value: new THREE.Color() },
    uSkyLow: { value: new THREE.Color() },
    uSkyGlow: { value: new THREE.Color() },
    uSkyGlowDir: { value: new THREE.Vector3(1, 0, 0) },
    uSkyGlowAmount: { value: 0 },
    uFogSky: { value: 1 },
  };
}

export interface SkyState {
  /** 0–1: Anteil Tageslicht für den Chunk-Shader. */
  daylight: number;
  skyColor: THREE.Color;
  fogColor: THREE.Color;
  tint: THREE.Color;
}

export class Sky {
  readonly group = new THREE.Group();
  private readonly sun: THREE.Mesh;
  private readonly moon: THREE.Mesh;
  private readonly stars: THREE.Points;
  private readonly starMat: THREE.ShaderMaterial;
  private readonly clouds = new THREE.Group();
  private readonly cloudMat: THREE.ShaderMaterial;
  private readonly dome: THREE.Mesh;
  private readonly moonMat: THREE.ShaderMaterial;
  /** 0–1: Bewölkung bei Regen; Blitz hellt kurz auf. */
  rain = 0;
  /** 0–1: tief in einer Höhle (Himmel schwarz). */
  cave = 0;
  flash = 0;
  /** 0–1: Nebel bzw. Flugsand vor dem Himmel, dazu die Farbe bei Tageslicht. */
  haze = 0;
  /** 0–1: ganz klarer Himmel ohne Wolken (Sternschnuppen, Polarlicht). */
  clear = 0;
  readonly hazeColor = new THREE.Color(0xc4d0d8);
  /** Am Sternenrand: ewige Nacht, Sterne auch unter den Füssen, ein grosser Mond. */
  rim = false;
  readonly state: SkyState = {
    daylight: 1,
    skyColor: DAY_LOW.clone(),
    fogColor: DAY_LOW.clone(),
    tint: DAY_TINT.clone(),
  };

  constructor(
    seed: number,
    private readonly u: SkyUniforms,
  ) {
    const discMat = (kind: 0 | 1): THREE.ShaderMaterial =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        fog: false,
        uniforms: { uKind: { value: kind }, uPhase: { value: 0 }, uAlpha: { value: 1 } },
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `
          varying vec2 vUv; uniform int uKind; uniform float uPhase; uniform float uAlpha;
          void main(){
            vec2 p = (vUv - 0.5) * 2.0;
            float d = length(p);
            // Pixelig: auf 16er-Raster quantisieren
            vec2 q = floor(vUv * 16.0) / 16.0 - 0.5 + 1.0/32.0;
            float dq = length(q * 2.0);
            vec4 c = vec4(0.0);
            if (uKind == 0) {
              if (dq < 0.55) c = vec4(1.0, 0.95, 0.72, 1.0);
              else if (dq < 0.66) c = vec4(1.0, 0.82, 0.45, 1.0);
              else if (dq > 0.8 && dq < 0.9) c = vec4(1.0, 0.85, 0.5, 0.55);
            } else {
              if (dq < 0.6) {
                c = vec4(0.86, 0.88, 0.96, 1.0);
                vec2 a = q - vec2(0.12, 0.08); vec2 b = q + vec2(0.14, -0.12); vec2 e = q + vec2(-0.05, 0.18);
                if (length(a) < 0.08 || length(b) < 0.06 || length(e) < 0.05) c.rgb *= 0.8;
                // Mondphase: ein Schatten wandert über die Scheibe
                float edge = cos(uPhase * 6.2831853);
                float lim = sqrt(max(0.0, 0.36 - q.y * q.y * 4.0)) * 0.5;
                float side = uPhase < 0.5 ? q.x : -q.x;
                if (side < -lim * edge) c.rgb *= 0.16;
              }
            }
            c.a *= uAlpha;
            if (c.a <= 0.01) discard;
            gl_FragColor = c;
          }`,
      });
    // Himmelskuppel: Verlauf vom Horizont zum Scheitel, in Pixelstufen; Abendrot nur auf der Sonnenseite
    const domeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      uniforms: { ...u },
      vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }`,
      fragmentShader: `varying vec3 vDir; ${SKY_GLSL}
        void main(){ gl_FragColor = vec4(skyAt(normalize(vDir)), 1.0); }`,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(400, 24, 12), domeMat);
    this.dome.renderOrder = -12;
    this.dome.frustumCulled = false;
    const plane = new THREE.PlaneGeometry(1, 1);
    this.sun = new THREE.Mesh(plane, discMat(0));
    this.sun.scale.setScalar(90);
    this.moonMat = discMat(1);
    this.moon = new THREE.Mesh(plane, this.moonMat);
    this.moon.scale.setScalar(60);
    for (const m of [this.sun, this.moon]) {
      m.renderOrder = -10;
      m.frustumCulled = false;
    }

    // Sterne
    const starGeo = new THREE.BufferGeometry();
    const n = 1500;
    const pos = new Float32Array(n * 3);
    let s = seed >>> 0;
    const rnd = (): number => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    for (let i = 0; i < n; i++) {
      const u = rnd() * 2 - 1; // ganze Kugel: Der Sternenhimmel dreht sich
      const t = rnd() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      pos[i * 3] = r * Math.cos(t) * 450;
      pos[i * 3 + 1] = u * 450;
      pos[i * 3 + 2] = r * Math.sin(t) * 450;
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.starMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uAlpha: { value: 0 }, uSize: { value: 2 }, uRim: { value: 0 } },
      // Am Horizont verblassen die Sterne, darunter gibt es keine
      vertexShader: `varying float vA; uniform float uSize; uniform float uRim; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vec3 d = normalize(w.xyz - cameraPosition);
        float big = step(0.86, fract(position.x * 0.37 + position.z * 0.71)); vA = max(uRim, smoothstep(0.0, 0.2, d.y)) * (0.45 + 0.55 * fract(position.y * 0.913));
        gl_PointSize = uSize * (1.0 + big * 0.7); gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `varying float vA; uniform float uAlpha; void main(){ gl_FragColor = vec4(0.92, 0.95, 1.0, vA * uAlpha); }`,
    });
    this.stars = new THREE.Points(starGeo, this.starMat);
    this.stars.renderOrder = -11;
    this.stars.frustumCulled = false;

    // Wolken: flache Quader aus einem kachelbaren Rauschmuster, 2 × 2 Kacheln um die Kamera
    this.cloudMat = new THREE.ShaderMaterial({
      uniforms: { ...u, uColor: { value: new THREE.Color(1, 1, 1) } },
      vertexShader: `attribute float aShade; varying float vShade; varying vec3 vRel;
        void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vShade = aShade; vRel = w.xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform vec3 uColor; varying float vShade; varying vec3 vRel; ${SKY_GLSL}
        void main(){ float d = length(vRel.xz); float f = smoothstep(150.0, 360.0, d); if (f >= 1.0) discard;
          gl_FragColor = vec4(mix(uColor * vShade, skyAt(normalize(vRel)), f), 1.0); }`,
    });
    const cloudGeo = cloudGeometry(seed);
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(cloudGeo, this.cloudMat);
      m.frustumCulled = false;
      this.clouds.add(m);
    }

    this.group.add(this.dome, this.stars, this.sun, this.moon, this.clouds);
  }

  /**
   * Aktualisiert den Himmel. `dayFraction`: 0 = Sonnenaufgang, 0.25 = Mittag,
   * 0.5 = Sonnenuntergang, 0.75 = Mitternacht.
   */
  update(dayFraction: number, camera: THREE.Camera, totalSeconds: number, day = 0): void {
    this.starMat.uniforms.uRim.value = this.rim ? 1 : 0;
    this.moon.scale.setScalar(this.rim ? 150 : 60);
    if (this.rim) {
      this.updateRim(camera, totalSeconds);
      return;
    }
    const angle = dayFraction * Math.PI * 2;
    const sunY = Math.sin(angle);
    const wet = this.rain;
    this.flash = Math.max(0, this.flash - 0.06);
    this.state.daylight = Math.max(THREE.MathUtils.clamp(sunY * 2.2 + 0.45, 0.42, 1) * (1 - wet * 0.32), this.flash);

    // Nacht → Dämmerung → Tag
    const dusk = Math.max(0, 1 - Math.abs(sunY + 0.02) * 3.1);
    const dayAmount = THREE.MathUtils.clamp(sunY * 2 + 0.5, 0, 1);
    const u = this.u;
    const top = u.uSkyTop.value.copy(NIGHT_TOP).lerp(DAY_TOP, dayAmount).lerp(DUSK_TOP, dusk * 0.6);
    const low = u.uSkyLow.value.copy(NIGHT_LOW).lerp(DAY_LOW, dayAmount).lerp(DUSK_LOW, dusk * 0.42);
    const grey = STORM.clone().multiplyScalar(0.18 + 0.82 * dayAmount);
    top.lerp(grey, wet * 0.85);
    low.lerp(grey, wet * 0.8);
    if (this.haze > 0) {
      const veil = this.hazeColor.clone().multiplyScalar(0.16 + 0.84 * dayAmount);
      top.lerp(veil, this.haze * 0.92);
      low.lerp(veil, this.haze);
    }
    if (this.flash > 0) {
      top.lerp(DAY_TINT, this.flash * 0.6);
      low.lerp(DAY_TINT, this.flash * 0.6);
    }
    const open = 1 - this.cave;
    top.multiplyScalar(open);
    low.multiplyScalar(open);
    u.uSkyGlow.value.copy(DUSK_LOW);
    u.uSkyGlowAmount.value = dusk * (1 - wet) * (1 - this.haze * 0.8) * open;
    u.uSkyGlowDir.value.set(Math.cos(angle), 0, 0.25).normalize();
    this.sun.visible = this.moon.visible = this.stars.visible = this.clouds.visible = open > 0.5;
    if (this.haze > 0.6 || this.clear > 0.5) this.clouds.visible = false;
    // Der Nebel verschmilzt mit dem Horizont
    this.state.fogColor.copy(low);
    this.state.skyColor.copy(low);
    this.state.tint.copy(NIGHT_TINT).lerp(DAY_TINT, dayAmount).lerp(DUSK_TINT, dusk * 0.55 * (1 - wet));

    const cam = camera.position;
    const dir = new THREE.Vector3(Math.cos(angle), Math.sin(angle), 0.25).normalize();
    this.dome.position.copy(cam);
    this.sun.position.copy(cam).addScaledVector(dir, 380);
    this.sun.lookAt(cam);
    this.moon.position.copy(cam).addScaledVector(dir, -380);
    this.moon.lookAt(cam);
    this.moonMat.uniforms.uPhase.value = (((day % 8) + 8) % 8) / 8;
    const clear = (1 - wet) * (1 - this.haze * 0.85);
    this.moonMat.uniforms.uAlpha.value = clear;
    (this.sun.material as THREE.ShaderMaterial).uniforms.uAlpha.value = clear;
    this.stars.position.copy(cam);
    this.stars.rotation.z = angle;
    this.starMat.uniforms.uAlpha.value = THREE.MathUtils.clamp(1 - dayAmount * 1.6, 0, 1) * clear;

    const size = CLOUD_CELL * CLOUD_CELLS;
    const drift = totalSeconds * 0.9;
    // Kachel-Ecke so wählen, dass die Kamera immer in der Mitte der 2 × 2 Kacheln steht
    const ox = Math.floor((cam.x + drift) / size - 0.5) * size - drift;
    const oz = Math.floor(cam.z / size - 0.5) * size;
    this.clouds.children.forEach((m, i) => m.position.set(ox + (i & 1) * size, CLOUD_Y, oz + (i >> 1) * size));
    const cloudBright = (0.2 + 0.8 * dayAmount) * (1 - wet * 0.42);
    (this.cloudMat.uniforms.uColor.value as THREE.Color).setRGB(cloudBright * (0.78 + 0.22 * dayAmount), cloudBright * (0.88 + 0.12 * dayAmount), cloudBright * (1.25 - 0.22 * dayAmount)).lerp(DUSK_LOW, dusk * 0.35 * (1 - wet));
  }

  private updateRim(camera: THREE.Camera, seconds: number): void {
    const u = this.u;
    this.flash = 0;
    this.state.daylight = 0.62;
    u.uSkyTop.value.copy(RIM_TOP);
    u.uSkyLow.value.copy(RIM_LOW);
    // Schimmer am Horizont, der langsam um die Welt wandert
    u.uSkyGlow.value.copy(RIM_GLOW);
    u.uSkyGlowAmount.value = 0.55 + Math.sin(seconds * 0.11) * 0.15;
    u.uSkyGlowDir.value.set(Math.cos(seconds * 0.01), 0, Math.sin(seconds * 0.01));
    this.sun.visible = this.clouds.visible = false;
    this.moon.visible = this.stars.visible = true;
    this.state.fogColor.copy(RIM_LOW);
    this.state.skyColor.copy(RIM_LOW);
    this.state.tint.copy(RIM_TINT);
    const cam = camera.position;
    this.dome.position.copy(cam);
    this.moon.position.set(cam.x - 210, cam.y + 130, cam.z - 285);
    this.moon.lookAt(cam);
    this.moonMat.uniforms.uPhase.value = 0;
    this.moonMat.uniforms.uAlpha.value = 1;
    this.stars.position.copy(cam);
    this.stars.rotation.z = seconds * 0.002;
    this.starMat.uniforms.uAlpha.value = 1;
  }

  dispose(): void {
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.Points) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
  }
}

/** Eine Wolken-Kachel als Quader; innere Flächen entfallen, das Muster läuft nahtlos weiter. */
function cloudGeometry(seed: number): THREE.BufferGeometry {
  const n = CLOUD_CELLS;
  const noise = new SimplexNoise(seed ^ 0x5bd1e995);
  const on = new Uint8Array(n * n);
  for (let z = 0; z < n; z++)
    for (let x = 0; x < n; x++) {
      // Torus-Abbildung für nahtlose Kachelung
      const a = (x / n) * Math.PI * 2;
      const b = (z / n) * Math.PI * 2;
      const v =
        noise.noise3(Math.cos(a) * 1.5, Math.sin(a) * 1.5 + Math.cos(b) * 1.5, Math.sin(b) * 1.5) * 0.62 +
        noise.noise3(Math.cos(a) * 4 + 9, Math.sin(b) * 4, Math.sin(a) * 4 + Math.cos(b) * 4) * 0.38;
      on[z * n + x] = v > 0.12 ? 1 : 0;
    }
  const at = (x: number, z: number): number => on[((z + n) % n) * n + ((x + n) % n)];
  const pos: number[] = [];
  const shade: number[] = [];
  const index: number[] = [];
  const quad = (c: number[], s: number): void => {
    const i = pos.length / 3;
    pos.push(...c);
    shade.push(s, s, s, s);
    index.push(i, i + 1, i + 2, i, i + 2, i + 3);
  };
  const S = CLOUD_CELL;
  const H = 5;
  for (let z = 0; z < n; z++)
    for (let x = 0; x < n; x++) {
      if (!at(x, z)) continue;
      const [x0, x1, z0, z1] = [x * S, (x + 1) * S, z * S, (z + 1) * S];
      quad([x0, H, z0, x0, H, z1, x1, H, z1, x1, H, z0], 1);
      quad([x0, 0, z0, x1, 0, z0, x1, 0, z1, x0, 0, z1], 0.84);
      if (!at(x + 1, z)) quad([x1, 0, z0, x1, H, z0, x1, H, z1, x1, 0, z1], 0.92);
      if (!at(x - 1, z)) quad([x0, 0, z0, x0, 0, z1, x0, H, z1, x0, H, z0], 0.92);
      if (!at(x, z + 1)) quad([x0, 0, z1, x1, 0, z1, x1, H, z1, x0, H, z1], 0.88);
      if (!at(x, z - 1)) quad([x0, 0, z0, x0, H, z0, x1, H, z0, x1, 0, z0], 0.88);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aShade', new THREE.Float32BufferAttribute(shade, 1));
  geo.setIndex(index);
  return geo;
}
