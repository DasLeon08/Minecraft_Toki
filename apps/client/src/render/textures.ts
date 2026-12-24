import * as THREE from 'three';
import { paintAllTextures, TEXTURE_NAMES, TEXTURE_SIZE } from '@blockcraft/shared';

/**
 * Alle Block- und Gegenstandsbilder als Texture Array. WebGL 2 garantiert nur 256 Ebenen; Geräte, die nicht mehr
 * können, bekommen zwei Texturen, und der Shader wählt je nach Ebene. Alle anderen merken davon nichts.
 */
export interface AtlasUniforms {
  uAtlas: { value: THREE.DataArrayTexture };
  uAtlasB: { value: THREE.DataArrayTexture | null };
}

function arrayTexture(data: Uint8Array, layers: number): THREE.DataArrayTexture {
  const tex = new THREE.DataArrayTexture(data, TEXTURE_SIZE, TEXTURE_SIZE, layers);
  tex.format = THREE.RGBAFormat;
  tex.type = THREE.UnsignedByteType;
  tex.magFilter = THREE.NearestFilter;
  // Auch in der Ferne harte Pixelkanten (kein Weichzeichnen zwischen Mip-Stufen)
  tex.minFilter = THREE.NearestMipmapNearestFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Erzeugt die Bilder aus der prozeduralen Pixel-Art. `max` = so viele Ebenen kann das Gerät. */
export function createAtlas(max: number): AtlasUniforms {
  const data = paintAllTextures();
  const n = TEXTURE_NAMES.length;
  if (n <= max) return { uAtlas: { value: arrayTexture(data, n) }, uAtlasB: { value: null } };
  const cut = max * TEXTURE_SIZE * TEXTURE_SIZE * 4;
  return { uAtlas: { value: arrayTexture(data.slice(0, cut), max) }, uAtlasB: { value: arrayTexture(data.slice(cut), n - max) } };
}

/** Schalter für Materialien, die `ATLAS_GLSL` benutzen. */
export const atlasDefines = (u: AtlasUniforms): Record<string, string> => (u.uAtlasB.value ? { ATLAS_SPLIT: `${u.uAtlas.value.image.depth}.0` } : {});

/** `atlas(uv, ebene)`. Die Ableitungen stehen ausserhalb der Verzweigung, sonst wären die Mip-Stufen unbestimmt. */
export const ATLAS_GLSL = /* glsl */ `
precision highp sampler2DArray;
uniform sampler2DArray uAtlas;
#ifdef ATLAS_SPLIT
uniform sampler2DArray uAtlasB;
vec4 atlas(vec2 uv, float layer) {
  vec2 dx = dFdx(uv);
  vec2 dy = dFdy(uv);
  if (layer < ATLAS_SPLIT) return textureGrad(uAtlas, vec3(uv, layer), dx, dy);
  return textureGrad(uAtlasB, vec3(uv, layer - ATLAS_SPLIT), dx, dy);
}
vec4 atlasSharp(vec2 uv, float layer) {
  if (layer < ATLAS_SPLIT) return textureLod(uAtlas, vec3(uv, layer), 0.0);
  return textureLod(uAtlasB, vec3(uv, layer - ATLAS_SPLIT), 0.0);
}
#else
vec4 atlas(vec2 uv, float layer) { return texture(uAtlas, vec3(uv, layer)); }
vec4 atlasSharp(vec2 uv, float layer) { return textureLod(uAtlas, vec3(uv, layer), 0.0); }
#endif
`;
