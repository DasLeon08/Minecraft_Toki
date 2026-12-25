import './color';
import * as THREE from 'three';
import { BreakOverlay } from './BreakOverlay';
import { ChunkMeshStore } from './ChunkMeshStore';
import { BoxBatch } from './BoxBatch';
import { HandRenderer } from './HandRenderer';
import { ItemModels } from './itemModels';
import { ItemRenderer } from './ItemRenderer';
import { MobRenderer } from './MobRenderer';
import { ChestLids } from './ChestLids';
import { ExhibitRenderer } from './ExhibitRenderer';
import { FlagRenderer } from './FlagRenderer';
import { KitchenRenderer } from './KitchenRenderer';
import { ObjectRenderer } from './ObjectRenderer';
import { SignRenderer } from './SignRenderer';
import { Particles } from './Particles';
import { RopeRenderer } from './RopeRenderer';
import { EchoRenderer } from './EchoRenderer';
import { SkyShow } from './SkyShow';
import { Weather } from './Weather';
import type { LightEnv } from './entityLight';
import { createSkyUniforms, Sky } from './Sky';
import { SEA_LEVEL } from '@blockcraft/shared';
import { maxTextureLayers } from '../config/env';
import { createAtlas } from './textures';

const SHALLOW_FOG = new THREE.Color(0x3a9cc8);
const UNDERWATER_FOG = new THREE.Color(0x143a72);

/** Bündelt WebGL-Renderer, Szene, Kamera, Chunk-Meshes, Himmel und Blockauswahl. */
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** So viele Bilder dürfen gleichzeitig unterwegs sein. */
const MAX_IN_FLIGHT = 3;

export class Renderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly chunks: ChunkMeshStore;
  readonly sky: Sky;
  private readonly highlight: THREE.LineSegments;
  readonly breakOverlay: BreakOverlay;
  readonly models: ItemModels;
  /** Alle Figuren (Kreaturen und Spieler) in einem Draw Call. */
  readonly figures: BoxBatch;
  readonly items: ItemRenderer;
  readonly mobs: MobRenderer;
  readonly objects: ObjectRenderer;
  readonly lids: ChestLids;
  readonly kitchens: KitchenRenderer;
  readonly exhibits: ExhibitRenderer;
  readonly flags: FlagRenderer;
  readonly particles = new Particles();
  readonly weather = new Weather();
  readonly show = new SkyShow();
  readonly echo: EchoRenderer;
  readonly ropes = new RopeRenderer();
  /** Sichtweite im dichtesten Dunst (Nebel bzw. Sandsturm). */
  hazeRange = 34;
  readonly signs = new SignRenderer();
  readonly hand: HandRenderer;
  showHand = false;
  gamma = 0;
  /** Elixier der Nachtsicht: alles hell sehen. */
  nightVision = false;
  private vision = 0;
  /** Kamera-Neigung bei Treffern (Bogenmass). */
  roll = 0;
  inLava = false;
  /** So weit ist die Landschaft rundum gezeichnet (Blöcke); der Nebel folgt weich. */
  visibleDistance = 64;
  private fogRange = 48;
  /** 0–1: tief unter der Erde ohne Tageslicht – der Himmel wird schwarz. */
  cave = 0;
  private readonly resizeObserver: ResizeObserver;
  /** So viele Bildebenen kann das Gerät je Textur (mindestens 256). */
  private readonly maxLayers: number;
  renderDistance = 8;
  renderScale = 1;
  underwater = false;
  /** Trägt einen Taucherhelm. */
  diving = false;
  contextLost = false;
  /** Bilder, an denen die Grafik noch zeichnet. */
  private readonly inFlight: { sync: WebGLSync; at: number }[] = [];
  /** Ausgelassene Bilder (für Tests und Messungen). */
  skipped = 0;

  constructor(
    readonly container: HTMLElement,
    seed: number,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    // Hand und Welt sind zwei Durchgänge – die Statistik soll beide zählen
    this.renderer.info.autoReset = false;
    this.renderer.domElement.className = 'game-canvas';
    this.renderer.domElement.tabIndex = 0;
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.contextLost = true;
    });
    this.renderer.domElement.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
    });

    this.camera = new THREE.PerspectiveCamera(75, 1, 0.05, 1000);
    this.camera.rotation.order = 'YXZ';

    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    this.maxLayers = Math.min(maxTextureLayers, gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS) as number);
    this.chunks = new ChunkMeshStore({
      ...createAtlas(this.maxLayers),
      uDaylight: { value: 1 },
      uSkyTint: { value: new THREE.Color(1, 1, 1) },
      uFogColor: { value: new THREE.Color() },
      uFogNear: { value: 80 },
      uFogFar: { value: 120 },
      uGamma: { value: 0 },
      uTime: { value: 0 },
      uFloor: { value: 0 },
      ...createSkyUniforms(),
    });
    const u = this.chunks.uniforms;
    this.models = new ItemModels(u);
    this.figures = new BoxBatch(u);
    this.items = new ItemRenderer(this.models);
    this.mobs = new MobRenderer(this.figures);
    this.objects = new ObjectRenderer(this.models);
    this.lids = new ChestLids(this.models);
    this.kitchens = new KitchenRenderer(this.models);
    this.exhibits = new ExhibitRenderer(this.models);
    this.flags = new FlagRenderer(u);
    this.hand = new HandRenderer(this.models, u);
    this.sky = new Sky(seed, u);
    this.scene.add(this.sky.group, this.chunks.group);

    const box = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
    this.highlight = new THREE.LineSegments(
      box,
      new THREE.LineBasicMaterial({ color: 0x101010, transparent: true, opacity: 0.55, depthWrite: false }),
    );
    this.highlight.visible = false;
    this.highlight.renderOrder = 4;
    this.scene.add(this.highlight);
    this.echo = new EchoRenderer(this.scene);
    this.breakOverlay = new BreakOverlay(u);
    this.scene.add(this.breakOverlay.mesh, this.items.group, this.objects.group, this.lids.group, this.kitchens.group, this.exhibits.group, this.flags.group, this.figures.mesh, this.particles.points, this.weather.group, this.show.group, this.signs.group);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
  }

  private disposeAtlas(): void {
    this.chunks.uniforms.uAtlas.value.dispose();
    this.chunks.uniforms.uAtlasB.value?.dispose();
  }

  /** Erzeugt die Block-Texturen neu (z. B. nach Wechsel des Texturstils). */
  reloadTextures(): void {
    const u = this.chunks.uniforms;
    const next = createAtlas(this.maxLayers);
    this.disposeAtlas();
    u.uAtlas.value = next.uAtlas.value;
    u.uAtlasB.value = next.uAtlasB.value;
    this.models.clear();
    this.items.clearTextures();
    this.hand.clearTextures();
    this.lids.clearTextures();
    this.kitchens.clearTextures();
    this.exhibits.clearTextures();
    this.particles.clearPalettes();
  }

  get canvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  resize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2) * this.renderScale);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Senkrechtes Sichtfeld in Grad; im Hochformat (Handy) weiter, damit man seitlich noch genug sieht. */
  setFov(degrees: number): void {
    const { aspect } = this.camera;
    const fov = aspect < 1 ? (Math.atan(Math.tan((degrees * Math.PI) / 360) * aspect ** -0.55) * 360) / Math.PI : degrees;
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }

  /** Lichtumgebung für Figuren, Items und Partikel. */
  get lightEnv(): LightEnv {
    return { daylight: this.sky.state.daylight, tint: this.sky.state.tint, gamma: this.gamma + this.vision, floor: this.chunks.uniforms.uFloor.value };
  }

  /** Umriss des anvisierten Blocks; `box` in 1/16-Block. */
  setHighlight(pos: { x: number; y: number; z: number } | null, box: readonly number[] = [0, 0, 0, 16, 16, 16]): void {
    if (!pos) {
      this.highlight.visible = false;
      return;
    }
    this.highlight.visible = true;
    this.highlight.position.set(pos.x + (box[0] + box[3]) / 32, pos.y + (box[1] + box[4]) / 32, pos.z + (box[2] + box[5]) / 32);
    this.highlight.scale.set((box[3] - box[0]) / 16 + 0.002, (box[4] - box[1]) / 16 + 0.002, (box[5] - box[2]) / 16 + 0.002);
  }

  /**
   * Kommt die Grafik nicht nach? Dann ein Bild auslassen, statt immer mehr Arbeit anzustauen: Sonst sieht man
   * Eingaben erst Sekunden später, und beim Verlassen der Welt müsste der Browser den ganzen Stau abarbeiten.
   */
  private behind(): boolean {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const q = this.inFlight;
    while (q.length && gl.getSyncParameter(q[0].sync, gl.SYNC_STATUS) === gl.SIGNALED) gl.deleteSync(q.shift()!.sync);
    if (q.length < MAX_IN_FLIGHT) return false;
    // Meldet ein Treiber nie Vollzug, darf das Bild trotzdem nicht stehen bleiben
    if (performance.now() - q[q.length - 1].at < 3000) return true;
    for (const f of q.splice(0)) gl.deleteSync(f.sync);
    return false;
  }

  render(dayFraction: number, seconds: number, day = 0): void {
    if (this.contextLost) {
      this.inFlight.length = 0;
      return;
    }
    if (this.behind()) {
      this.skipped++;
      return;
    }
    this.sky.rain = this.weather.strength;
    this.sky.cave = this.cave;
    this.sky.update(dayFraction, this.camera, seconds, day);
    const u = this.chunks.uniforms;
    const st = this.sky.state;
    u.uDaylight.value = st.daylight;
    // Unter Wasser gewöhnen sich die Augen ans gedämpfte Licht, mit Taucherhelm noch besser
    const wet = this.underwater && !this.inLava ? (this.diving ? 4 : 2.6) * (0.25 + 0.75 * st.daylight) : 0;
    this.vision += ((this.nightVision ? 4 : wet) - this.vision) * 0.08;
    if (Math.abs(this.vision) < 0.01) this.vision = 0;
    u.uGamma.value = this.gamma + this.vision;
    u.uTime.value = seconds;
    u.uFloor.value += ((wet ? (this.diving ? 0.3 : 0.2) : 0) - u.uFloor.value) * 0.1;
    u.uSkyTint.value.copy(st.tint);
    const full = this.renderDistance * 16;
    const goal = Math.min(full, Math.max(40, this.visibleDistance));
    this.fogRange += Math.max(-1.2, Math.min(0.6, goal - this.fogRange));
    const far = this.fogRange;
    u.uFogSky.value = this.inLava || this.underwater ? 0 : 1;
    if (this.inLava) {
      u.uFogColor.value.set(0xd8541a);
      u.uFogNear.value = 0;
      u.uFogFar.value = 2.2;
      this.scene.background = u.uFogColor.value;
    } else if (this.underwater) {
      // Oben türkis, in der Tiefe dunkelblau
      const deep = Math.max(0, Math.min(1, (SEA_LEVEL - this.camera.position.y) / 30));
      u.uFogColor.value.copy(SHALLOW_FOG).lerp(UNDERWATER_FOG, Math.sqrt(deep)).multiplyScalar(0.3 + 0.7 * st.daylight);
      u.uFogNear.value = 2;
      // Durch den Taucherhelm sieht man klarer
      u.uFogFar.value = this.nightVision || this.diving ? 62 : 34;
      this.scene.background = u.uFogColor.value;
    } else {
      u.uFogColor.value.copy(st.fogColor);
      const dim = 1 - this.weather.strength * 0.3;
      const haze = this.sky.haze * (1 - this.cave);
      u.uFogNear.value = lerp(far * 0.62 * dim, 0.5, haze);
      u.uFogFar.value = lerp((far - 4) * dim, Math.min(far - 4, this.hazeRange), haze);
      this.scene.background = st.skyColor;
    }
    this.sky.group.visible = this.show.group.visible = !this.underwater && !this.inLava;
    this.camera.far = Math.max(500, full + 64);
    this.camera.updateProjectionMatrix();
    this.renderer.info.reset();
    this.renderer.render(this.scene, this.camera);
    if (this.showHand) this.hand.render(this.renderer, this.camera.aspect);
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (sync) this.inFlight.push({ sync, at: performance.now() });
    gl.flush();
  }

  get stats(): { calls: number; triangles: number } {
    const r = this.renderer.info.render;
    return { calls: r.calls, triangles: r.triangles };
  }

  dispose(): void {
    this.resizeObserver.disconnect();
    this.chunks.dispose();
    this.breakOverlay.dispose();
    this.items.dispose();
    this.objects.dispose();
    this.lids.dispose();
    this.kitchens.dispose();
    this.exhibits.dispose();
    this.flags.dispose();
    this.figures.dispose();
    this.particles.dispose();
    this.weather.dispose();
    this.show.dispose();
    this.echo.clear();
    this.signs.dispose();
    this.hand.dispose();
    this.models.dispose();
    this.sky.dispose();
    this.disposeAtlas();
    this.highlight.geometry.dispose();
    (this.highlight.material as THREE.Material).dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
