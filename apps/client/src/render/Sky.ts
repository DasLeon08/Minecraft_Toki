import * as THREE from 'three';
import { SimplexNoise } from '@blockcraft/shared';

/**
 * Himmel mit Tag-Nacht-Zyklus: Farbverlauf, eigene Sonne (Scheibe mit Ring),
 * Mond mit Kratern, Sterne und prozedurale Wolken.
 */
const DAY_TOP = new THREE.Color(0x4a94de);
const DAY_LOW = new THREE.Color(0xa9d6f2);
const DUSK_TOP = new THREE.Color(0x5a5a9c);
const DUSK_LOW = new THREE.Color(0xf79a58);
const NIGHT_TOP = new THREE.Color(0x05081a);
const NIGHT_LOW = new THREE.Color(0x121a36);
const STORM = new THREE.Color(0x5a6370);
const DAY_TINT = new THREE.Color(1, 1, 1);
const DUSK_TINT = new THREE.Color(1, 0.84, 0.7);
const NIGHT_TINT = new THREE.Color(0.55, 0.66, 1.0);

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
  private readonly clouds: THREE.Mesh;
  private readonly cloudMat: THREE.ShaderMaterial;
  private readonly dome: THREE.Mesh;
  private readonly domeMat: THREE.ShaderMaterial;
  private readonly moonMat: THREE.ShaderMaterial;
  /** 0–1: Bewölkung bei Regen; Blitz hellt kurz auf. */
  rain = 0;
  flash = 0;
  readonly state: SkyState = {
    daylight: 1,
    skyColor: DAY_LOW.clone(),
    fogColor: DAY_LOW.clone(),
    tint: DAY_TINT.clone(),
  };

  constructor(seed: number) {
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
    this.domeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      uniforms: { uTop: { value: new THREE.Color() }, uLow: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() }, uGlowDir: { value: new THREE.Vector3(1, 0, 0) }, uGlowAmount: { value: 0 } },
      vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }`,
      fragmentShader: `varying vec3 vDir; uniform vec3 uTop; uniform vec3 uLow; uniform vec3 uGlow; uniform vec3 uGlowDir; uniform float uGlowAmount;
        void main(){
          vec3 d = normalize(vDir);
          float h = clamp(d.y * 1.5, 0.0, 1.0);
          h = floor(h * 40.0) / 40.0;
          vec3 c = mix(uLow, uTop, pow(h, 0.65));
          float side = clamp(dot(normalize(vec3(d.x, 0.0, d.z) + 1e-4), uGlowDir) * 0.5 + 0.5, 0.0, 1.0);
          float g = uGlowAmount * pow(side, 2.5) * pow(1.0 - clamp(abs(d.y) * 2.2, 0.0, 1.0), 1.6);
          gl_FragColor = vec4(mix(c, uGlow, floor(g * 24.0) / 24.0), 1.0);
        }`,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(400, 24, 12), this.domeMat);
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
    const n = 900;
    const pos = new Float32Array(n * 3);
    let s = seed >>> 0;
    const rnd = (): number => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    for (let i = 0; i < n; i++) {
      const u = rnd() * 2 - 1;
      const t = rnd() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      pos[i * 3] = r * Math.cos(t) * 450;
      pos[i * 3 + 1] = Math.abs(u) * 450;
      pos[i * 3 + 2] = r * Math.sin(t) * 450;
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.stars = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, depthWrite: false, fog: false }),
    );
    this.stars.renderOrder = -11;
    this.stars.frustumCulled = false;

    // Wolken: kachelbare Noise-Textur
    const size = 128;
    const noise = new SimplexNoise(seed ^ 0x5bd1e995);
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        // Torus-Mapping für nahtlose Kachelung
        const a = (x / size) * Math.PI * 2;
        const b = (y / size) * Math.PI * 2;
        const v = noise.noise3(Math.cos(a) * 2.2, Math.sin(a) * 2.2 + Math.cos(b) * 2.2, Math.sin(b) * 2.2) * 0.7 +
          noise.noise3(Math.cos(a) * 5, Math.sin(b) * 5, Math.sin(a) * 5 + Math.cos(b) * 5) * 0.3;
        const o = (y * size + x) * 4;
        const on = v > 0.18 ? 255 : 0;
        data[o] = data[o + 1] = data[o + 2] = 255;
        data[o + 3] = on;
      }
    const cloudTex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    cloudTex.wrapS = cloudTex.wrapT = THREE.RepeatWrapping;
    cloudTex.magFilter = THREE.NearestFilter;
    cloudTex.minFilter = THREE.NearestFilter;
    cloudTex.needsUpdate = true;
    this.cloudMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTex: { value: cloudTex },
        uOffset: { value: new THREE.Vector2() },
        uColor: { value: new THREE.Color(1, 1, 1) },
        uFogColor: { value: new THREE.Color() },
      },
      vertexShader: `varying vec2 vWorld; varying float vDist; uniform vec2 uOffset;
        void main(){ vec4 w = modelMatrix * vec4(position,1.0); vWorld = w.xz / 12.0 / 128.0 + uOffset; vec4 mv = viewMatrix * w; vDist = length(mv.xz); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D uTex; uniform vec3 uColor; uniform vec3 uFogColor; varying vec2 vWorld; varying float vDist;
        void main(){ vec4 t = texture2D(uTex, vWorld); if (t.a < 0.5) discard; float f = smoothstep(180.0, 420.0, vDist); gl_FragColor = vec4(mix(uColor, uFogColor, f), 0.82 * (1.0 - f)); }`,
    });
    this.clouds = new THREE.Mesh(new THREE.PlaneGeometry(1000, 1000), this.cloudMat);
    this.clouds.rotation.x = -Math.PI / 2;
    this.clouds.renderOrder = 5;
    this.clouds.frustumCulled = false;

    this.group.add(this.dome, this.stars, this.sun, this.moon, this.clouds);
  }

  /**
   * Aktualisiert den Himmel. `dayFraction`: 0 = Sonnenaufgang, 0.25 = Mittag,
   * 0.5 = Sonnenuntergang, 0.75 = Mitternacht.
   */
  update(dayFraction: number, camera: THREE.Camera, totalSeconds: number, day = 0): void {
    const angle = dayFraction * Math.PI * 2;
    const sunY = Math.sin(angle);
    const wet = this.rain;
    this.flash = Math.max(0, this.flash - 0.06);
    this.state.daylight = Math.max(THREE.MathUtils.clamp(sunY * 2.2 + 0.45, 0.13, 1) * (1 - wet * 0.32), this.flash);

    // Nacht → Dämmerung → Tag
    const dusk = Math.max(0, 1 - Math.abs(sunY + 0.02) * 3.1);
    const dayAmount = THREE.MathUtils.clamp(sunY * 2 + 0.5, 0, 1);
    const u = this.domeMat.uniforms;
    const top = (u.uTop.value as THREE.Color).copy(NIGHT_TOP).lerp(DAY_TOP, dayAmount).lerp(DUSK_TOP, dusk * 0.6);
    const low = (u.uLow.value as THREE.Color).copy(NIGHT_LOW).lerp(DAY_LOW, dayAmount).lerp(DUSK_LOW, dusk * 0.42);
    const grey = STORM.clone().multiplyScalar(0.18 + 0.82 * dayAmount);
    top.lerp(grey, wet * 0.85);
    low.lerp(grey, wet * 0.8);
    if (this.flash > 0) {
      top.lerp(DAY_TINT, this.flash * 0.6);
      low.lerp(DAY_TINT, this.flash * 0.6);
    }
    (u.uGlow.value as THREE.Color).copy(DUSK_LOW);
    u.uGlowAmount.value = dusk * (1 - wet);
    (u.uGlowDir.value as THREE.Vector3).set(Math.cos(angle), 0, 0.25).normalize();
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
    this.moonMat.uniforms.uAlpha.value = 1 - wet;
    (this.sun.material as THREE.ShaderMaterial).uniforms.uAlpha.value = 1 - wet;
    this.stars.position.copy(cam);
    this.stars.rotation.z = angle;
    (this.stars.material as THREE.PointsMaterial).opacity = THREE.MathUtils.clamp(1 - dayAmount * 1.6, 0, 1) * (1 - wet);

    this.clouds.position.set(cam.x, 150, cam.z);
    this.cloudMat.uniforms.uOffset.value.set(totalSeconds * 0.0006, 0);
    const cloudBright = (0.3 + 0.7 * dayAmount) * (1 - wet * 0.42);
    (this.cloudMat.uniforms.uColor.value as THREE.Color).setRGB(cloudBright, cloudBright, cloudBright * 1.03).lerp(DUSK_LOW, dusk * 0.35 * (1 - wet));
    (this.cloudMat.uniforms.uFogColor.value as THREE.Color).copy(this.state.fogColor);
  }

  dispose(): void {
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.Points) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
    this.cloudMat.uniforms.uTex.value.dispose();
  }
}
