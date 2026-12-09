// WebGL2 GLSL ES 3.00 shaders for SmartWorld + SmartClouds in Geography Mother R30.
// Atmosphere, cloud scattering, and filmic tonemapping ported from SamG-Coder/SmartCore (MIT License).

const COMMON_GLSL = `#version 300 es
precision highp float;
precision highp int;

const float PI = 3.14159265359;
const float PLANET_RADIUS = 6360000.0;
const float ATMOSPHERE_RADIUS = 6460000.0;
const vec3 RAYLEIGH_SCATTERING = vec3(5.802e-6, 13.558e-6, 33.1e-6);
const float RAYLEIGH_SCALE_HEIGHT = 8000.0;
const float MIE_SCATTERING = 1.4e-6;
const float MIE_ABSORPTION = 0.3e-6;
const float MIE_SCALE_HEIGHT = 1200.0;
const float MIE_ANISOTROPY = 0.8;
const vec3 OZONE_ABSORPTION = vec3(0.650e-6, 1.881e-6, 0.085e-6);
const float OZONE_CENTRE = 25000.0;
const float OZONE_HALF_WIDTH = 15000.0;
const vec3 GROUND_ALBEDO = vec3(0.20, 0.19, 0.16);
const float MULTIPLE_SCATTERING = 0.25;

// SmartCore/Shaders/include/tonemap.glsl
const vec3 DAYLIGHT = vec3(0.96, 0.90, 0.84);
const vec3 WHITE_BALANCE = vec3(0.916384) / DAYLIGHT;

vec3 acesFilmic(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

vec3 smartTonemap(vec3 radiance, float exposure, vec3 veil) {
  vec3 c = acesFilmic(radiance * WHITE_BALANCE * exposure);
  c = c + veil * (1.0 - c);
  return pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2));
}

vec2 raySphere(vec3 origin, vec3 dir, float radius) {
  float b = dot(origin, dir);
  float c = dot(origin, origin) - radius * radius;
  float h = b * b - c;
  if (h < 0.0) return vec2(-1.0);
  h = sqrt(h);
  return vec2(-b - h, -b + h);
}

struct AtmosphereSample {
  vec3 rayleigh;
  float mie;
  vec3 extinction;
};

AtmosphereSample sampleAtmosphere(float altitude) {
  float a = max(altitude, 0.0);
  float rD = exp(-a / RAYLEIGH_SCALE_HEIGHT);
  float mD = exp(-a / MIE_SCALE_HEIGHT);
  float oD = max(0.0, 1.0 - abs(a - OZONE_CENTRE) / OZONE_HALF_WIDTH);
  AtmosphereSample s;
  s.rayleigh = RAYLEIGH_SCATTERING * rD;
  s.mie = MIE_SCATTERING * mD;
  s.extinction = s.rayleigh + (MIE_SCATTERING + MIE_ABSORPTION) * mD + OZONE_ABSORPTION * oD;
  return s;
}

float rayleighPhase(float mu) {
  return (3.0 / (16.0 * PI)) * (1.0 + mu * mu);
}

float miePhase(float mu) {
  float g = MIE_ANISOTROPY;
  float g2 = g * g;
  return (3.0 / (8.0 * PI)) * ((1.0 - g2) * (1.0 + mu * mu)) / ((2.0 + g2) * pow(max(1.0 + g2 - 2.0 * g * mu, 1e-4), 1.5));
}

vec3 atmosphereTransmittance(vec3 origin, vec3 dir) {
  if (raySphere(origin, dir, PLANET_RADIUS).x > 0.0) return vec3(0.0);
  float tMax = raySphere(origin, dir, ATMOSPHERE_RADIUS).y;
  if (tMax <= 0.0) return vec3(1.0);
  vec3 od = vec3(0.0);
  const int STEPS = 8;
  for (int i = 0; i < STEPS; i++) {
    float u0 = float(i) / float(STEPS);
    float u1 = float(i + 1) / float(STEPS);
    float t0 = tMax * u0 * u0;
    float t1 = tMax * u1 * u1;
    vec3 p = origin + dir * (0.5 * (t0 + t1));
    od += sampleAtmosphere(length(p) - PLANET_RADIUS).extinction * (t1 - t0);
  }
  return exp(-od);
}

vec3 skyRadiance(vec3 origin, vec3 dir, vec3 sunDir, vec3 sunIllum) {
  vec2 ground = raySphere(origin, dir, PLANET_RADIUS);
  bool hitsGround = ground.x > 0.0;
  float tMax = hitsGround ? ground.x : raySphere(origin, dir, ATMOSPHERE_RADIUS).y;
  if (tMax <= 0.0) return vec3(0.0);
  float mu = dot(dir, sunDir);
  float phaseR = rayleighPhase(mu);
  float phaseM = miePhase(mu);
  vec3 rad = vec3(0.0);
  vec3 tr = vec3(1.0);
  const int STEPS = 14;
  for (int i = 0; i < STEPS; i++) {
    float u0 = float(i) / float(STEPS);
    float u1 = float(i + 1) / float(STEPS);
    float t0 = tMax * u0 * u0;
    float t1 = tMax * u1 * u1;
    float ds = t1 - t0;
    vec3 p = origin + dir * (0.5 * (t0 + t1));
    AtmosphereSample air = sampleAtmosphere(length(p) - PLANET_RADIUS);
    vec3 sunTr = atmosphereTransmittance(p, sunDir);
    vec3 single = air.rayleigh * phaseR + vec3(air.mie * phaseM);
    vec3 multi = (air.rayleigh + vec3(air.mie)) * (MULTIPLE_SCATTERING / (4.0 * PI));
    vec3 inScat = sunIllum * sunTr * (single + multi);
    vec3 stepTr = exp(-air.extinction * ds);
    rad += tr * inScat * (1.0 - stepTr) / max(air.extinction, vec3(1e-9));
    tr *= stepTr;
  }
  if (hitsGround) {
    // Blend rays below horizon smoothly into atmospheric ocean horizon (no bare brown sphere seam)
    vec3 horizDir = normalize(vec3(dir.x, 0.008, dir.z));
    vec3 deepOcean = vec3(0.025, 0.085, 0.19) * (sunIllum * max(sunDir.y, 0.08) / PI);
    float hBlend = smoothstep(-0.22, -0.002, dir.y);
    rad = mix(deepOcean * 0.8 + rad, rad * 1.15 + deepOcean * 0.25, hBlend);
  }
  return rad;
}

// Fast 3D procedural cloud noise shared by sky raymarch and ground cloud shadows (One light for everything)
float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float vnoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  float n000 = hash13(i + vec3(0,0,0));
  float n100 = hash13(i + vec3(1,0,0));
  float n010 = hash13(i + vec3(0,1,0));
  float n110 = hash13(i + vec3(1,1,0));
  float n001 = hash13(i + vec3(0,0,1));
  float n101 = hash13(i + vec3(1,0,1));
  float n011 = hash13(i + vec3(0,1,1));
  float n111 = hash13(i + vec3(1,1,1));
  return mix(
    mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y),
    mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y),
    u.z
  );
}

float fbmCloud(vec3 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) {
    s += a * vnoise3(p);
    p = p * 2.04 + vec3(13.7, -7.3, 19.1);
    a *= 0.5;
  }
  return s;
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float vnoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash12(i + vec2(0.0, 0.0)), hash12(i + vec2(1.0, 0.0)), u.x),
    mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm2(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) {
    s += a * vnoise2(p);
    p = mat2(0.8, 0.6, -0.6, 0.8) * p * 2.03 + vec2(7.1, 11.3);
    a *= 0.5;
  }
  return s;
}

// Cloud deck parameters: base = 1350 m, top = 3150 m
const float CLOUD_BASE = 1350.0;
const float CLOUD_TOP = 3150.0;

float cloudDensityAt(vec3 worldPos, float time, float coverage, bool detail) {
  float h = (worldPos.y - CLOUD_BASE) / (CLOUD_TOP - CLOUD_BASE);
  if (h <= 0.0 || h >= 1.0) return 0.0;
  // Cumulus vertical profile (flat base, billowing rounded turrets)
  float profile = smoothstep(0.0, 0.12, h) * (1.0 - smoothstep(0.55, 1.0, h));
  vec2 wind = vec2(26.0, 14.0) * time;
  vec2 wp = (worldPos.xz - wind) * 0.00028;
  float macro = fbm2(wp);
  float anvil = mix(macro, fbm2(wp * 0.52 + vec2(3.1, -2.4)), 0.30);
  float thresh = mix(0.74, 0.24, coverage);
  float baseShape = smoothstep(thresh, thresh + 0.26, anvil);
  if (baseShape <= 0.001) return 0.0;
  float d = baseShape * profile;
  if (detail) {
    vec3 q = (worldPos - vec3(wind.x, 0.0, wind.y)) * vec3(0.00095, 0.0014, 0.00095);
    float billow = fbmCloud(q);
    d = clamp(d - (1.0 - billow) * 0.56 * (1.0 - 0.30 * d), 0.0, 1.0);
  }
  return d * 0.022;
}

// Unified cloud shadow transmittance cast onto terrain & water (SmartClouds -> ground light)
float cloudShadowAt(vec3 worldPos, vec3 sunDir, float time, float coverage) {
  if (sunDir.y <= 0.03 || coverage <= 0.05) return 1.0;
  float tMid = (0.5 * (CLOUD_BASE + CLOUD_TOP) - worldPos.y) / sunDir.y;
  if (tMid <= 0.0) return 1.0;
  vec3 p1 = worldPos + sunDir * ((CLOUD_BASE + 320.0 - worldPos.y) / sunDir.y);
  vec3 p2 = worldPos + sunDir * ((CLOUD_BASE + 920.0 - worldPos.y) / sunDir.y);
  float od = (cloudDensityAt(p1, time, coverage, false) + cloudDensityAt(p2, time, coverage, false)) * 760.0;
  return mix(0.28, 1.0, exp(-od * 1.35));
}

// Manual bilinear sample of RGBA32F height/water texture (100% WebGL2 compatible without float-linear ext)
vec4 sampleGeoBilinear(sampler2D tex, vec2 uv, vec2 texSize) {
  vec2 p = clamp(uv, 0.0, 1.0) * (texSize - 1.0);
  ivec2 i0 = ivec2(floor(p));
  ivec2 i1 = min(i0 + ivec2(1), ivec2(texSize) - ivec2(1));
  vec2 f = fract(p);
  vec4 c00 = texelFetch(tex, i0, 0);
  vec4 c10 = texelFetch(tex, ivec2(i1.x, i0.y), 0);
  vec4 c01 = texelFetch(tex, ivec2(i0.x, i1.y), 0);
  vec4 c11 = texelFetch(tex, i1, 0);
  return mix(mix(c00, c10, f.x), mix(c01, c11, f.x), f.y);
}
`;

export const FULLSCREEN_VERT = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 pos = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
  vUv = pos * 0.5 + 0.5;
  gl_Position = vec4(pos, 0.0, 1.0);
}
`;

export const SKY_FRAG = `${COMMON_GLSL}
in vec2 vUv;
out vec4 fragColor;

uniform vec3 uCamPos;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform vec3 uCamFwd;
uniform vec2 uLens;
uniform vec3 uSunDir;
uniform vec3 uSunIllum;
uniform float uTime;
uniform float uCoverage;
uniform float uExposure;

float henyeyGreenstein(float mu, float g) {
  float g2 = g * g;
  return (1.0 - g2) / (4.0 * PI * pow(max(1.0 + g2 - 2.0 * g * mu, 1e-4), 1.5));
}

float cloudPhase(float mu, float spread) {
  float broad = mix(henyeyGreenstein(mu, -0.25 * spread), henyeyGreenstein(mu, 0.80 * spread), 0.55);
  return mix(broad, henyeyGreenstein(mu, 0.96 * spread), 0.08);
}

vec3 iridescence(float mu, float opticalDepth) {
  float angle = degrees(acos(clamp(mu, -1.0, 1.0)));
  float nearSun = smoothstep(3.0, 8.0, angle) * (1.0 - smoothstep(12.0, 24.0, angle));
  float thin = exp(-1.5 * opticalDepth);
  float band = angle * 0.07 + opticalDepth * 0.9;
  vec3 spec = 1.0 + cos(2.0 * PI * (band + vec3(0.0, 0.33, 0.67)));
  return mix(vec3(1.0), spec, 0.16 * nearSun * thin);
}

float sunScattering(float od, float mu) {
  float scat = 0.0, energy = 1.0, pen = 1.0, spread = 1.0;
  for (int i = 0; i < 6; i++) {
    scat += energy * cloudPhase(mu, spread) * exp(-od * pen);
    energy *= 0.6;
    pen *= 0.3;
    spread *= 0.5;
  }
  return scat;
}

void main() {
  vec2 ndc = vUv * 2.0 - 1.0;
  vec3 rayDir = normalize(uCamFwd + uCamRight * (ndc.x * uLens.x) + uCamUp * (ndc.y * uLens.y));
  vec3 planetOrigin = vec3(0.0, PLANET_RADIUS + max(uCamPos.y, 10.0), 0.0);

  vec3 sky;
  if (rayDir.y >= 0.0) {
    sky = skyRadiance(planetOrigin, rayDir, uSunDir, uSunIllum);
  } else {
    // Seamless horizon mist blending from sky horizon into distant ocean haze (matches terrain borderFade)
    vec3 horizSky = skyRadiance(planetOrigin, normalize(vec3(rayDir.x, 0.025, rayDir.z)), uSunDir, uSunIllum);
    vec3 oceanBase = vec3(0.03, 0.11, 0.22) * (uSunIllum * max(uSunDir.y, 0.08) / PI) + horizSky * 0.28;
    float downT = smoothstep(0.0, -0.24, rayDir.y);
    sky = mix(horizSky, oceanBase, downT * 0.72);
  }

  // Sun disc + corona
  float mu = dot(rayDir, uSunDir);
  vec3 sunTr = atmosphereTransmittance(planetOrigin, uSunDir);
  float disc = smoothstep(0.99972, 0.99988, mu);
  float halo = pow(max(mu, 0.0), 420.0) * 0.65;
  vec3 col = sky + uSunIllum * sunTr * (disc * 28.0 + halo);

  // Raymarch volumetric SmartClouds layer above camera
  if (rayDir.y > 0.012 && uCoverage > 0.04) {
    float t0 = (CLOUD_BASE - uCamPos.y) / rayDir.y;
    float t1 = (CLOUD_TOP - uCamPos.y) / rayDir.y;
    t0 = max(t0, 0.0);
    t1 = min(t1, 36000.0);
    if (t1 > t0) {
      const int STEPS = 28;
      float dt = (t1 - t0) / float(STEPS);
      float jitter = hash12(gl_FragCoord.xy + fract(uTime * 0.13) * 17.0);
      vec3 sunAtCloud = uSunIllum * atmosphereTransmittance(vec3(0.0, PLANET_RADIUS + 2250.0, 0.0), uSunDir);
      vec3 skyAmb = skyRadiance(vec3(0.0, PLANET_RADIUS + 2250.0, 0.0), vec3(0.0, 1.0, 0.0), uSunDir, uSunIllum) * 0.85;
      vec3 groundAmb = (GROUND_ALBEDO / PI) * (sunAtCloud * max(uSunDir.y, 0.0) * (1.0 - 0.6 * uCoverage) + PI * skyAmb) + skyAmb * 0.16;

      vec3 cloudLight = vec3(0.0);
      float tr = 1.0;
      for (int i = 0; i < STEPS; i++) {
        float t = t0 + (float(i) + jitter) * dt;
        vec3 p = uCamPos + rayDir * t;
        float dens = cloudDensityAt(p, uTime, uCoverage, true);
        if (dens > 0.0002) {
          // 4-step sun optical depth (growing step sizes as in cloud_lighting.glsl)
          float sunOd = 0.0;
          float ls = 70.0;
          float lt = 0.0;
          for (int j = 0; j < 4; j++) {
            vec3 lp = p + uSunDir * (lt + 0.5 * ls);
            sunOd += cloudDensityAt(lp, uTime, uCoverage, false) * ls;
            lt += ls;
            ls *= 1.65;
          }
          float hf = clamp((p.y - CLOUD_BASE) / (CLOUD_TOP - CLOUD_BASE), 0.0, 1.0);
          vec3 amb = 0.5 * (skyAmb * mix(0.3, 1.0, hf) + groundAmb * mix(1.0, 0.3, hf));
          vec3 rad = sunAtCloud * sunScattering(sunOd, mu) * iridescence(mu, sunOd) + amb;
          float stepTr = exp(-dens * dt);
          cloudLight += tr * rad * (1.0 - stepTr);
          tr *= stepTr;
          if (tr < 0.015) break;
        }
      }
      // Aerial perspective fade toward distant horizon
      float horizonFade = exp(-t0 * 0.000048);
      vec3 blendedCloud = mix(sky * (1.0 - tr), cloudLight, horizonFade);
      col = col * tr + blendedCloud;
    }
  }

  fragColor = vec4(smartTonemap(col, uExposure, vec3(0.010, 0.011, 0.013)), 1.0);
}
`;

export const TERRAIN_VERT = `${COMMON_GLSL}
layout(location = 0) in vec2 aUv;

uniform sampler2D uGeoTex;
uniform vec2 uTexSize;
uniform float uSpanM;
uniform mat4 uViewProj;

out vec2 vUv;
out vec3 vWorldPos;

void main() {
  vUv = aUv;
  vec4 geo = sampleGeoBilinear(uGeoTex, aUv, uTexSize);
  float groundH = geo.r;
  float waterDepth = geo.g;
  float surfaceH = groundH + waterDepth;
  // Slightly lift outer border below sea to avoid edge gap
  vec2 xz = (aUv - 0.5) * uSpanM;
  vWorldPos = vec3(xz.x, surfaceH, xz.y);
  gl_Position = uViewProj * vec4(vWorldPos, 1.0);
}
`;

export const TERRAIN_FRAG = `${COMMON_GLSL}
in vec2 vUv;
in vec3 vWorldPos;
out vec4 fragColor;

uniform sampler2D uGeoTex;
uniform sampler2D uColTex;
uniform sampler2D uAuxTex;
uniform vec2 uTexSize;
uniform float uSpanM;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunIllum;
uniform float uTime;
uniform float uCoverage;
uniform float uExposure;

void main() {
  float cellM = uSpanM / (uTexSize.x - 1.0);
  vec2 du = vec2(1.0 / (uTexSize.x - 1.0), 0.0);
  vec2 dv = vec2(0.0, 1.0 / (uTexSize.y - 1.0));

  vec4 geo = sampleGeoBilinear(uGeoTex, vUv, uTexSize);
  float hC = geo.r;
  float waterDepth = geo.g;
  float wet = geo.b;
  float mountains = geo.a;

  float hL = sampleGeoBilinear(uGeoTex, vUv - du, uTexSize).r;
  float hR = sampleGeoBilinear(uGeoTex, vUv + du, uTexSize).r;
  float hD = sampleGeoBilinear(uGeoTex, vUv - dv, uTexSize).r;
  float hU = sampleGeoBilinear(uGeoTex, vUv + dv, uTexSize).r;

  vec3 N = normalize(vec3(hL - hR, 2.0 * cellM, hD - hU));
  float slope = 1.0 - N.y;

  vec4 colData = texture(uColTex, vUv);
  vec4 auxData = texture(uAuxTex, vUv);
  vec3 biomeAlbedo = colData.rgb;
  float lush = colData.a;
  float riverMask = auxData.r;
  float valleyFloor = auxData.g;

  vec3 V = normalize(uCamPos - vWorldPos);
  float viewDist = length(uCamPos - vWorldPos);
  vec3 planetOrigin = vec3(0.0, PLANET_RADIUS + max(uCamPos.y, 10.0), 0.0);

  // Unified SmartClouds sun + sky + cloud shadow lighting
  vec3 sunTr = atmosphereTransmittance(vec3(0.0, PLANET_RADIUS + max(vWorldPos.y, 1.0), 0.0), uSunDir);
  float cloudShad = cloudShadowAt(vWorldPos, uSunDir, uTime, uCoverage);
  vec3 sunLight = uSunIllum * sunTr * cloudShad;
  vec3 skyZenith = skyRadiance(planetOrigin, vec3(0.0, 1.0, 0.0), uSunDir, uSunIllum);
  vec3 skyHoriz = skyRadiance(planetOrigin, normalize(vec3(V.x, 0.16, V.z)), uSunDir, uSunIllum);
  vec3 skyAmb = mix(skyHoriz, skyZenith, 0.55) * (1.0 - 0.25 * uCoverage);

  // Multi-scale procedural ground detail (rock strata, soil crust, grass tufts, woodland canopy)
  float micro1 = fbm2(vWorldPos.xz * 0.032);
  float micro2 = fbm2(vWorldPos.xz * 0.14 + vec2(17.3, -9.1));
  float micro3 = fbm2(vWorldPos.xz * 0.48 + vec2(-5.2, 23.7));
  float grain = micro1 * 0.45 + micro2 * 0.35 + micro3 * 0.20;

  // Perturb ground normal for crisp rocky crags & tree canopy texture
  vec2 gGrad = vec2(
    fbm2((vWorldPos.xz + vec2(2.2, 0.0)) * 0.055) - fbm2((vWorldPos.xz - vec2(2.2, 0.0)) * 0.055),
    fbm2((vWorldPos.xz + vec2(0.0, 2.2)) * 0.055) - fbm2((vWorldPos.xz - vec2(0.0, 2.2)) * 0.055)
  );
  float detailStrength = mix(0.32, 0.82, smoothstep(0.10, 0.42, slope) + mountains * 0.45) * smoothstep(3800.0, 250.0, viewDist);
  vec3 landN = normalize(N + vec3(gGrad.x, 0.0, gGrad.y) * detailStrength);

  // Exposed stratified rock on steep slopes & alpine crests
  float strata = 0.86 + 0.22 * sin(hC * 0.18 + micro1 * 4.5);
  vec3 rockCol = vec3(0.24, 0.23, 0.21) * (0.72 + 0.48 * grain) * strata;
  float cliffMask = smoothstep(0.18, 0.44, slope) * (1.0 - smoothstep(0.82, 0.96, biomeAlbedo.b));
  vec3 albedo = mix(biomeAlbedo * (0.76 + 0.44 * grain), rockCol, cliffMask * 0.80);

  // Lush foliage canopy clumping (woodland/rainforest depth + sunlit grass tufts)
  vec3 foliageTint = mix(vec3(0.62, 0.82, 0.54), vec3(1.06, 1.10, 0.88), smoothstep(0.28, 0.72, micro2));
  albedo = mix(albedo, albedo * foliageTint, lush * 0.62);

  // Riparian wetness darkens soil near rivers & pools
  albedo *= mix(1.0, 0.62, wet * 0.65);

  // 4-step terrain self-shadowing towards sun (crisp mountain valleys & ridge relief)
  float maxOcc = 0.0;
  float shadowDists[4] = float[4](55.0, 140.0, 310.0, 620.0);
  for (int i = 0; i < 4; i++) {
    float d = shadowDists[i];
    vec2 suv = vUv + uSunDir.xz * (d / uSpanM);
    if (suv.x > 0.0 && suv.x < 1.0 && suv.y > 0.0 && suv.y < 1.0) {
      float hs = sampleGeoBilinear(uGeoTex, suv, uTexSize).r;
      float occ = (hs - hC) / max(d * max(uSunDir.y, 0.08), 5.0);
      maxOcc = max(maxOcc, occ);
    }
  }
  float terrainShadow = 1.0 - 0.82 * smoothstep(0.42, 1.15, maxOcc);

  float ndotl = max(dot(landN, uSunDir), 0.0);
  // Balanced direct sun vs cool sky ambient (prevents milky washed-out shadows)
  vec3 skyFill = skyAmb * (0.32 + 0.42 * landN.y) * 1.45;
  vec3 landRad = (albedo / PI) * (sunLight * ndotl * terrainShadow * 1.35 + skyFill * PI);
  // Subtle bounce & snow sparkle
  float snowAmt = smoothstep(0.76, 0.88, min(biomeAlbedo.r, min(biomeAlbedo.g, biomeAlbedo.b)));
  vec3 Hland = normalize(uSunDir + V);
  landRad += sunLight * pow(max(dot(landN, Hland), 0.0), 48.0) * (0.03 + 0.24 * snowAmt) * terrainShadow;

  // Water shading: Sea vs Connected Rivers & Lakes
  vec3 surfRad = landRad;
  float isWater = smoothstep(0.08, 0.34, waterDepth);
  if (isWater > 0.001) {
    bool isSea = (hC < 0.05) && (riverMask < 0.22);
    // Animated flowing ripples (faster along rivers, broader swell on sea)
    vec2 wCoord = vWorldPos.xz * (isSea ? 0.045 : 0.18);
    float w1 = fbm2(wCoord + vec2(uTime * 0.42, -uTime * 0.28));
    float w2 = fbm2(wCoord * 1.9 - vec2(uTime * 0.31, uTime * 0.51));
    vec3 waterN = normalize(vec3((w1 - 0.5) * 0.12, 1.0, (w2 - 0.5) * 0.12));

    vec3 R = reflect(-V, waterN);
    R.y = max(R.y, 0.02);
    vec3 skyRefl = skyRadiance(planetOrigin, R, uSunDir, uSunIllum);
    // Cloud reflection hint in water
    float cloudReflMask = smoothstep(0.32, 0.74, fbm2((vWorldPos.xz + R.xz * 2600.0 - vec2(26.0, 14.0) * uTime) * 0.00028)) * uCoverage;
    skyRefl = mix(skyRefl, skyRefl * 0.65 + (sunLight * 0.16 + skyAmb * 0.75), cloudReflMask * 0.45);
    // Valley-shaded reflection damping on narrow mountain streams so they don't glow neon blue
    if (!isSea) skyRefl *= mix(0.45, 0.78, terrainShadow);

    float cosTheta = max(dot(waterN, V), 0.0);
    float fresnel = 0.02 + 0.96 * pow(1.0 - cosTheta, 5.0);

    // Exact WorldPicture.cs sea/river water absorption colours (rivers deeper slate-emerald in shaded valleys)
    vec3 deepSea = vec3(0.015, 0.06, 0.18);
    vec3 shallowSea = vec3(0.08, 0.28, 0.40);
    vec3 riverCol = vec3(0.04, 0.15, 0.26);
    vec3 waterBody = isSea
      ? mix(shallowSea, deepSea, clamp(waterDepth / 26.0, 0.0, 1.0))
      : mix(riverCol * 1.15, riverCol * 0.68, clamp(waterDepth / 2.2, 0.0, 1.0));

    vec3 waterDiff = (waterBody / PI) * (sunLight * max(uSunDir.y, 0.08) * terrainShadow * 1.15 + skyFill * PI);
    float opacity = isSea ? clamp(0.60 + waterDepth / 5.5, 0.0, 1.0) : clamp(0.68 + waterDepth * 0.42, 0.0, 0.94);
    vec3 refracted = mix(landRad * 0.65, waterDiff, opacity);

    // Sun glint on water (damped by valley shadow on rivers)
    vec3 Hw = normalize(uSunDir + V);
    float spec = pow(max(dot(waterN, Hw), 0.0), isSea ? 220.0 : 140.0) * (isSea ? 1.65 : 0.85 * terrainShadow);
    vec3 waterRad = mix(refracted, skyRefl, fresnel * (isSea ? 0.76 : 0.46)) + sunLight * spec;

    // Gentle shoreline foam at very shallow sea edge
    if (isSea && waterDepth < 0.95) {
      float foam = (1.0 - smoothstep(0.05, 0.85, waterDepth)) * smoothstep(0.38, 0.74, w1 + 0.15 * sin(uTime * 1.4 - waterDepth * 5.0));
      waterRad = mix(waterRad, (vec3(0.86, 0.90, 0.93) / PI) * (sunLight * max(uSunDir.y, 0.1) + skyFill * PI), foam * 0.50);
    }

    surfRad = mix(landRad, waterRad, isWater);
  }

  // Crisp physical aerial perspective toward horizon sky (clear dry air as in SmartClouds)
  vec3 viewDir = -V;
  vec3 hazeSky = skyRadiance(planetOrigin, normalize(vec3(viewDir.x, max(viewDir.y, 0.025), viewDir.z)), uSunDir, uSunIllum);
  float fogAmt = 1.0 - exp(-viewDist * 0.000075 * (1.0 + 0.30 * uCoverage));
  // Soft edge fade at outer boundary of the 4.8 km world tile into distant atmosphere
  vec2 edgeDist = abs(vUv - 0.5) * 2.0;
  float borderFade = smoothstep(0.88, 0.995, max(edgeDist.x, edgeDist.y));
  vec3 finalRad = mix(surfRad, hazeSky, max(fogAmt, borderFade));

  fragColor = vec4(smartTonemap(finalRad, uExposure, vec3(0.006, 0.007, 0.009)), 1.0);
}
`;

// Cartographic top-down WorldPicture mode (direct port of src/SmartWorld/Maps/WorldPicture.cs + cloud shadows)
export const MAP_FRAG = `${COMMON_GLSL}
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uGeoTex;
uniform sampler2D uColTex;
uniform sampler2D uAuxTex;
uniform vec2 uTexSize;
uniform float uSpanM;
uniform float uAspect;
uniform vec3 uSunDir;
uniform float uTime;
uniform float uCoverage;
uniform vec3 uMapPanZoom; // xy = pan offset in uv, z = zoom

void main() {
  // Fit square world map cleanly into 16:9 viewport with subtle dark slate surround
  vec2 p = vUv - 0.5;
  p.x *= uAspect;
  vec2 uv = p / uMapPanZoom.z + 0.5 + uMapPanZoom.xy;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    fragColor = vec4(0.04, 0.055, 0.075, 1.0);
    return;
  }

  float cellM = uSpanM / (uTexSize.x - 1.0);
  vec2 du = vec2(1.0 / (uTexSize.x - 1.0), 0.0);
  vec2 dv = vec2(0.0, 1.0 / (uTexSize.y - 1.0));

  vec4 geo = sampleGeoBilinear(uGeoTex, uv, uTexSize);
  float h = geo.r;
  float waterDepth = geo.g;
  float hL = sampleGeoBilinear(uGeoTex, uv - du, uTexSize).r;
  float hR = sampleGeoBilinear(uGeoTex, uv + du, uTexSize).r;
  float hD = sampleGeoBilinear(uGeoTex, uv - dv, uTexSize).r;
  float hU = sampleGeoBilinear(uGeoTex, uv + dv, uTexSize).r;

  // WorldPicture.cs NW cartographic hillshade
  float steep = uSpanM > 3000.0 ? 2.6 : 1.6;
  vec3 normal = normalize(vec3((hL - hR) * steep, 2.0 * cellM, (hD - hU) * steep));
  vec3 toSun = normalize(vec3(-0.6, 0.62, -0.5));
  float light = 0.35 + 0.75 * max(dot(normal, toSun), 0.0);

  // Subtle moving SmartClouds shadow across the relief map
  vec3 worldPos = vec3((uv.x - 0.5) * uSpanM, max(h, 0.0), (uv.y - 0.5) * uSpanM);
  float cShad = mix(0.65, 1.0, cloudShadowAt(worldPos, uSunDir, uTime, uCoverage));

  vec3 col = texture(uColTex, uv).rgb * light * cShad;
  float riverMask = texture(uAuxTex, uv).r;

  // Subtle 50 m elevation contour lines on land
  if (h > 0.5 && waterDepth <= 0.02) {
    float contour = abs(fract(h / 50.0 + 0.5) - 0.5);
    float line = 1.0 - smoothstep(0.0, 0.045, contour);
    col = mix(col, col * 0.78, line * 0.35);
  }

  if (waterDepth > 0.01 || riverMask > 0.22) {
    bool isSea = (h < 0.02) && (riverMask < 0.22);
    vec3 wCol = isSea
      ? mix(vec3(0.10, 0.30, 0.42), vec3(0.02, 0.07, 0.20), clamp(waterDepth / 30.0, 0.0, 1.0))
      : vec3(0.10, 0.33, 0.62);
    float alpha = isSea ? clamp(0.55 + waterDepth / 6.0, 0.0, 1.0) : clamp(max(riverMask, waterDepth * 1.8) * 0.92, 0.0, 0.92);
    col = mix(col, wCol * cShad, alpha);
  }

  fragColor = vec4(pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);
}
`;
