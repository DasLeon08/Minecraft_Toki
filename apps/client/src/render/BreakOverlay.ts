import * as THREE from 'three';
import { textureLayer } from '@blockcraft/shared';
import { ATLAS_GLSL, atlasDefines, type AtlasUniforms } from './textures';

const LAYERS = [textureLayer('risse_0'), textureLayer('risse_1'), textureLayer('risse_2'), textureLayer('risse_3')];

/** Risse über dem Block, der gerade abgebaut wird. */
export class BreakOverlay {
  readonly mesh: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;

  constructor(atlas: AtlasUniforms) {
    this.material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -4,
      defines: atlasDefines(atlas),
      uniforms: { uAtlas: atlas.uAtlas, uAtlasB: atlas.uAtlasB, uLayer: { value: LAYERS[0] } },
      vertexShader: `out vec2 vUv; void main(){ vUv = vec2(uv.x, 1.0 - uv.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `precision highp float;
        ${ATLAS_GLSL}
        uniform float uLayer; in vec2 vUv; layout(location = 0) out vec4 outColor;
        void main(){ vec4 t = atlas(vUv, uLayer); if (t.a < 0.1) discard; outColor = vec4(t.rgb, t.a * 0.85); }`,
    });
    this.mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), this.material);
    this.mesh.visible = false;
    this.mesh.renderOrder = 6;
  }

  /** `box` = Umriss des Blocks in 1/16 (Treppen, Türen …). */
  update(target: { x: number; y: number; z: number } | null, progress: number, box: readonly number[] = [0, 0, 0, 16, 16, 16]): void {
    if (!target || progress <= 0) {
      this.mesh.visible = false;
      return;
    }
    this.mesh.visible = true;
    this.mesh.position.set(target.x + (box[0] + box[3]) / 32, target.y + (box[1] + box[4]) / 32, target.z + (box[2] + box[5]) / 32);
    this.mesh.scale.set((box[3] - box[0]) / 16 + 0.002, (box[4] - box[1]) / 16 + 0.002, (box[5] - box[2]) / 16 + 0.002);
    this.material.uniforms.uLayer.value = LAYERS[Math.min(3, Math.floor(progress * 4))];
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
