/** GLSL-3-Shader für Chunk-Meshes (gepacktes Vertex-Format, Texture Array). */

export const chunkVertex = /* glsl */ `
in vec4 aPos;
in vec4 aUvl;
in vec4 aLight;

uniform vec3 uGrassTint[14];
uniform vec3 uLeafTint[14];
uniform float uTime;

out vec2 vUv;
flat out float vLayer;
out float vShade;
out float vSky;
out float vBlock;
out float vFogDepth;
flat out vec3 vTint;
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
  // Einfärbung nach Biom: Art × 32 + Biom
  int t = int(aLight.w + 0.5);
  int kind = t / 32;
  int biome = min(t - kind * 32, 13);
  vTint = kind == 1 ? uGrassTint[biome] : kind == 2 ? uLeafTint[biome] : vec3(1.0);
  vOnlyGreen = kind == 1 ? 1.0 : 0.0;
  vec4 world = modelMatrix * vec4(p, 1.0);
  // Gras, Blumen und Feldfrüchte wiegen sich leicht im Wind (nur die Spitzen)
  if (n == 6 && aUvl.y < 8.0) {
    float w = sin(uTime * 1.7 + world.x * 0.9 + world.z * 0.7) * 0.045;
    world.x += w;
    world.z += w * 0.6;
  }
  vec4 mv = viewMatrix * world;
  vFogDepth = length(mv.xyz);
  gl_Position = projectionMatrix * mv;
}
`;

export const chunkFragment = /* glsl */ `
precision highp float;
precision highp sampler2DArray;

uniform sampler2DArray uAtlas;
uniform float uDaylight;
uniform vec3 uSkyTint;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
uniform float uAlphaTest;
uniform float uOpacity;
uniform float uGamma;

in vec2 vUv;
flat in float vLayer;
in float vShade;
in float vSky;
in float vBlock;
in float vFogDepth;
flat in vec3 vTint;
flat in float vOnlyGreen;

layout(location = 0) out vec4 outColor;

// Höhlen sind wirklich dunkel; der Helligkeitsregler hebt nur die Tiefen an
float curve(float l) {
  float base = 0.02 + 0.98 * pow(l, 1.6);
  return base + (sqrt(l) * 0.75 + 0.09 - base) * uGamma * 0.55 * (1.0 - l);
}

void main() {
  vec4 tex = texture(uAtlas, vec3(vUv, vLayer));
  if (tex.a < uAlphaTest) discard;
  // Beim Gras nur grüne Pixel färben (die Erde an der Seite bleibt braun)
  if (vOnlyGreen < 0.5 || tex.g > tex.r * 1.02) tex.rgb = min(tex.rgb * vTint, vec3(1.0));
  vec3 skyLight = uSkyTint * curve(vSky * uDaylight);
  vec3 blockLight = vec3(1.0, 0.86, 0.66) * curve(vBlock) * step(0.01, vBlock);
  vec3 light = max(skyLight, blockLight);
  vec3 color = tex.rgb * light * vShade;
  float fog = smoothstep(uFogNear, uFogFar, vFogDepth);
  color = mix(color, uFogColor, fog);
  outColor = vec4(color, tex.a * uOpacity);
}
`;
