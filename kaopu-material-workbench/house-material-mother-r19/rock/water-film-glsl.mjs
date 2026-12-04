import { replaceOnce } from './source-patch.mjs';

// Retain the material's own substrate and use the same water IOR as Wet Stone.
// The film is sampled once at the ray hit. Its reflection uses the real studio lights.
const waterFilm = `
uniform float uKaopuRockFilm, uKaopuLeafFilm;
uniform float uKaopuFilmRoughness, uKaopuFilmBreakup, uKaopuFilmScale;

vec4 kaopuFilmHash(vec4 cells) {
  cells = fract(cells * .1031);
  cells *= cells + 33.33;
  return fract(cells * (cells + cells));
}

float kaopuFilmNoise(vec3 point) {
  vec3 cell = floor(point), f = fract(point);
  f = f * f * (3.0 - 2.0 * f);
  const vec3 strides = vec3(1.0, 47.191, 107.64);
  vec4 nearCorners = dot(cell, strides) + vec4(0.0, strides.x, strides.y, strides.x + strides.y);
  vec4 corners = mix(kaopuFilmHash(nearCorners), kaopuFilmHash(nearCorners + strides.z), f.z);
  return mix(mix(corners.x, corners.y, f.x), mix(corners.z, corners.w, f.x), f.y);
}

vec2 kaopuFilmPatch(vec3 point, float rockRoughness, float cavity,
                    float stoneShare, float footprint) {
  float scale = max(.01, 9.0 * uKaopuFilmScale);
  float broad = kaopuFilmNoise(point * scale);
  float detail = kaopuFilmNoise(point * (scale * 3.3) + 7.9);
  float resolved = 1.0 - smoothstep(.24, 1.0, footprint * scale * 3.3);
  float pool = .66 * broad + .34 * mix(.5, detail, resolved) + .12 * (1.0 - cavity);
  float breakup = uKaopuFilmBreakup;
  float patches = .16 + .84 * smoothstep(.22 + .17 * breakup, .60 + .20 * breakup, pool);
  float coverage = uKaopuRockFilm * stoneShare * mix(1.0, patches, breakup);
  float roughness = uKaopuFilmRoughness + .09 * clamp(rockRoughness, 0.0, 1.0)
                    + .13 * breakup * (1.0 - patches) + .04 * (1.0 - resolved);
  return vec2(coverage, clamp(roughness, .085, .8));
}

float kaopuFilmTint(float coverage) {
  return 1.0 - .19 * coverage;
}

void kaopuBlendStoneFilm(vec2 film, inout vec3 albedo,
                         inout float coat, inout float coatRoughness) {
  albedo *= kaopuFilmTint(film.x);
  coat += (1.0 - coat) * film.x;
  coatRoughness = mix(coatRoughness, film.y, film.x);
}

float kaopuFilmFresnel(float cosAngle) {
  float falloff = 1.0 - cosAngle;
  float squared = falloff * falloff;
  return .0204 + .9796 * squared * squared * falloff;
}

// Incidence and shadow already belong to the caller's light sample.
vec2 kaopuFilmBRDF(float nv, float nl, float nh, float hv, float roughness) {
  float fresnel = kaopuFilmFresnel(hv);
  float alpha = roughness * roughness, alpha2 = alpha * alpha;
  float denominator = nh * nh * (alpha2 - 1.0) + 1.0;
  float ggx = alpha2 / max(3.14159265 * denominator * denominator, 1e-6);
  float smith = .5 / max(nl * sqrt(nv * nv * (1.0 - alpha2) + alpha2)
                         + nv * sqrt(nl * nl * (1.0 - alpha2) + alpha2), 1e-5);
  return vec2(fresnel, fresnel * ggx * smith);
}

vec2 kaopuFilmLobe(vec3 normal, vec3 view, vec3 light, float roughness) {
  vec3 halfVector = view + light;
  halfVector *= inversesqrt(max(dot(halfVector, halfVector), 1e-6));
  return kaopuFilmBRDF(max(dot(normal, view), .001), max(dot(normal, light), 0.0),
                      max(dot(normal, halfVector), 0.0), clamp(dot(halfVector, view), 0.0, 1.0), roughness);
}
`;

export function patchWaterFilm(source, file) {
  return replaceOnce(source, '// KAOPU_WATER_FILM_FUNCTIONS', waterFilm, file);
}
