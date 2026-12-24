import { ATLAS_GLSL } from './textures';
/** GLSL-3-Shader für Chunk-Meshes (gepacktes Vertex-Format, Texture Array). */

/** Himmelsfarbe in Blickrichtung `d` – für Kuppel, Wolken und Nebel dieselbe Formel. */
export const SKY_GLSL = /* glsl */ `
uniform vec3 uSkyTop;
uniform vec3 uSkyLow;
uniform vec3 uSkyGlow;
uniform vec3 uSkyGlowDir;
uniform float uSkyGlowAmount;
vec3 skyAt(vec3 d) {
  float h = floor(clamp(d.y * 1.5, 0.0, 1.0) * 40.0) / 40.0;
  vec3 c = mix(uSkyLow, uSkyTop, pow(h, 0.65));
  float side = clamp(dot(normalize(vec3(d.x, 0.0, d.z) + 1e-4), uSkyGlowDir) * 0.5 + 0.5, 0.0, 1.0);
  float g = uSkyGlowAmount * pow(side, 2.5) * pow(1.0 - clamp(abs(d.y) * 2.2, 0.0, 1.0), 1.6);
  return mix(c, uSkyGlow, floor(g * 24.0) / 24.0);
}
`;

/** Nebel: verschmilzt mit dem Himmel dahinter (oder mit einer festen Farbe unter Wasser). */
export const FOG_GLSL = /* glsl */ `
${SKY_GLSL}
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
uniform float uFogSky;
vec3 applyFog(vec3 color, vec3 rel) {
  float dist = length(rel);
  float fog = smoothstep(uFogNear, uFogFar, dist);
  if (fog <= 0.0) return color;
  return mix(color, uFogSky > 0.5 ? skyAt(rel / dist) : uFogColor, fog);
}
`;

export const chunkVertex = /* glsl */ `
in vec4 aPos;
in vec4 aUvl;
in vec4 aLight;

uniform float uTime;

out vec2 vUv;
flat out float vLayer;
out float vShade;
out float vSky;
out float vBlock;
out vec3 vRel;
out vec3 vTint;
flat out float vOnlyGreen;

void main() {
  vec3 p = aPos.xyz / 16.0;
  int n = int(aPos.w + 0.5);
  // Richtungsabhängige Schattierung (oben hell, unten dunkel)
  float dirShade = n == 2 ? 1.0 : n == 3 ? 0.55 : (n == 0 || n == 1) ? 0.8 : n == 6 ? 0.94 : 0.68;
  float ao = aLight.x / 3.0;
  vShade = dirShade * (0.45 + 0.55 * ao);
  vSky = aLight.y / 15.0;
  vBlock = aLight.z / 15.0;
  vUv = aUvl.xy / 16.0;
  vLayer = aUvl.z;
  // Farbfaktor nach Biom (5/6/5 Bit); beim Gras nur auf grüne Pixel
  float c = aUvl.w;
  vTint = c > 0.5 ? vec3(floor(c / 2048.0) / 16.0, floor(mod(c, 2048.0) / 32.0) / 32.0, mod(c, 32.0) / 16.0) : vec3(1.0);
  vOnlyGreen = aLight.w > 0.5 && aLight.w < 1.5 ? 1.0 : 0.0;
  vec4 world = modelMatrix * vec4(p, 1.0);
  // Gras, Blumen und Feldfrüchte wiegen sich leicht im Wind (nur die Spitzen)
  if (n == 6 && aUvl.y < 8.0) {
    float w = sin(uTime * 1.7 + world.x * 0.9 + world.z * 0.7) * 0.045;
    world.x += w;
    world.z += w * 0.6;
  }
  vRel = world.xyz - cameraPosition;
  // Über modelViewMatrix gerechnet, damit weit draussen (Sternenrand) nichts zittert
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p + (world.xyz - (modelMatrix * vec4(p, 1.0)).xyz), 1.0);
}
`;

export const chunkFragment = /* glsl */ `
precision highp float;
${ATLAS_GLSL}
uniform float uDaylight;
uniform vec3 uSkyTint;
${FOG_GLSL}
uniform float uAlphaTest;
uniform float uOpacity;
uniform float uGamma;
/** Mindestens so viel Himmelslicht (unter Wasser, damit die Tiefe nicht schlagartig schwarz wird). */
uniform float uFloor;

in vec2 vUv;
flat in float vLayer;
in float vShade;
in float vSky;
in float vBlock;
in vec3 vRel;
in vec3 vTint;
flat in float vOnlyGreen;

layout(location = 0) out vec4 outColor;

// Höhlen sind wirklich dunkel; der Helligkeitsregler hebt nur die Tiefen an
float curve(float l) {
  float r = sqrt(l);
  float base = 0.035 + 0.965 * l * r;
  return base + (r * 0.75 + 0.16 - base) * uGamma * 0.55 * (1.0 - l);
}

void main() {
  vec4 tex = atlas(vUv, vLayer);
  if (tex.a < uAlphaTest) discard;
  // Beim Gras nur grüne Pixel färben (die Erde an der Seite bleibt braun)
  if (vOnlyGreen < 0.5 || tex.g > tex.r * 1.02) tex.rgb = min(tex.rgb * vTint, vec3(1.0));
  vec3 skyLight = uSkyTint * curve(max(vSky, uFloor) * uDaylight);
  vec3 blockLight = vec3(1.0, 0.86, 0.66) * curve(vBlock) * step(0.01, vBlock);
  vec3 light = max(skyLight, blockLight);
  vec3 color = tex.rgb * light * vShade;
  outColor = vec4(applyFog(color, vRel), tex.a * uOpacity);
}
`;
