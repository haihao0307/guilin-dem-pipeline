/*
Adapted from Codevember 2026 / 05 by Theo Tillberg.
https://github.com/ttillberg/codevember-2026/tree/1e29bfd7a1ccb8ffdf07a8833a0f8ee68512cbe6/05

MIT License

Copyright (c) 2026 Theo Tillberg

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
const smoothDome = value => {const t=Math.max(0,Math.min(1,value));return t*t*(3-2*t);};
const DOME_CELL = 0.3;
function cellHash(x, y, z, k) {
  let h = (x * 374761393 + y * 668265263 + z * 1442695041 + k * 1274126177) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function domeAt(x, y, z) {
  const px = x / DOME_CELL, py = y / DOME_CELL, pz = z / DOME_CELL;
  const ix = Math.floor(px), iy = Math.floor(py), iz = Math.floor(pz);
  let f1 = 1e9, f2 = 1e9;
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
    const cx = ix + dx, cy = iy + dy, cz = iz + dz;
    const ox = cx + 0.15 + 0.7 * cellHash(cx, cy, cz, 1) - px;
    const oy = cy + 0.15 + 0.7 * cellHash(cx, cy, cz, 2) - py;
    const oz = cz + 0.15 + 0.7 * cellHash(cx, cy, cz, 3) - pz;
    const d = ox * ox + oy * oy + oz * oz;
    if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
  }
  const edge = Math.sqrt(f2) - Math.sqrt(f1); // 0 on the border between two cells
  // smooth both ends: a sharp V at the crevice gets linearly interpolated across the triangles
  // and shows the mesh as straight ridges, a rounded valley does not
  return smoothDome(edge / .85);
}


export const referenceFronds = `
float hash(float x) { return fract(sin(x * 127.1) * 43758.5453); }

vec3 bezier(vec3 p0, vec3 p1, vec3 p2, vec3 p3, float t) {
  float s = 1.0 - t;
  return s*s*s*p0 + 3.0*s*s*t*p1 + 3.0*s*t*t*p2 + t*t*t*p3;
}
vec3 bezierTangent(vec3 p0, vec3 p1, vec3 p2, vec3 p3, float t) {
  float s = 1.0 - t;
  return 3.0*s*s*(p1-p0) + 6.0*s*t*(p2-p1) + 3.0*t*t*(p3-p2);
}


vec3 referenceFrond(float species,float strip,float t,float flank,vec3 N,vec3 T,vec3 B,
    vec4 iSeed,float grown,float clumpV,float lengthScale,float widthScale) {
  float uLen=.056*lengthScale, uStarLen=.0665*lengthScale;
  float uLichenLen=.1225*lengthScale, uWidth=.00735*widthScale;
  vec3 C,D,across;
  float w;
  if (species >= 1.5) {
    // ---- reindeer lichen: a curving stem with twigs forking off along its length.
    // Coral (green reindeer moss) is the same build: shorter, thicker, twigs spread wider into round clumps.
    float coral = step(3.5, species);
    // wide spread of heights, skewed short with a few tall ones poking out
    float L = uLichenLen * (0.5 + 1.1 * pow(iSeed.y, 1.4)) * (0.3 + 0.7 * grown) * mix(0.7, 1.0, clumpV) * mix(1.0, 0.7, coral);
    vec3 leanDir = T * (iSeed.z - 0.5) * 0.8;
    vec3 wob = B * 0.12 * L;
    if (strip < 0.5) {
      C = N * t * L + leanDir * t * t * L + wob * sin(t * 5.0 + iSeed.w * 6.0);
      D = normalize(N * L + leanDir * 2.0 * t * L + wob * 5.0 * cos(t * 5.0 + iSeed.w * 6.0));
      across = normalize(cross(D, B));
      w = uWidth * 0.5 * (1.0 - 0.5 * t) * mix(1.0, 1.25, coral);
    } else {
      float k = strip - 1.0;                                     // 0..6
      float h0 = 0.25 + 0.1 * k + 0.08 * hash(iSeed.z * 9.0 + k);
      vec3 root = N * h0 * L + leanDir * h0 * h0 * L + wob * sin(h0 * 5.0 + iSeed.w * 6.0);
      float ang = k * 2.4 + (hash(iSeed.w * 7.0 + k) - 0.5) * 1.2;
      vec3 side = T * cos(ang) + B * sin(ang);
      float elev = mix(0.55 + 0.5 * hash(iSeed.x * 3.0 + k), 0.25 + 0.55 * hash(iSeed.x * 3.0 + k), coral);
      float Lb = L * (0.45 + 0.3 * hash(iSeed.y * 5.0 + k)) * (1.15 - h0) * mix(1.0, 1.35, coral);
      vec3 d0 = normalize(side * cos(elev) + N * sin(elev));
      C = root + d0 * t * Lb + N * t * t * Lb * 0.25;
      D = normalize(d0 + N * t * 0.5);
      across = normalize(cross(D, side));
      w = uWidth * 0.36 * (1.0 - 0.75 * t) * mix(1.0, 1.2, coral);
    }
  } else if (species >= 0.5) {
    // ---- star moss: straight stem, rosette of stiff pointed leaves at the top
    float L = uStarLen * (0.6 + 0.4 * iSeed.y) * (0.3 + 0.7 * grown) * mix(0.55, 1.0, clumpV);
    vec3 leanDir = T * (iSeed.z - 0.5) * 0.5;
    if (strip < 0.5) {
      C = N * t * L + leanDir * t * t * L;
      D = normalize(N * L + leanDir * 2.0 * t * L);
      across = normalize(cross(D, B));
      w = uWidth * 0.3 * (1.0 - 0.3 * t);
    } else {
      float k = strip - 2.0;
      float ang = k * 1.0472 + (hash(iSeed.w * 7.0 + k) - 0.5) * 0.9;
      vec3 dir = T * cos(ang) + B * sin(ang);
      float elev = 0.2 + 0.45 * hash(iSeed.x * 3.0 + k);      // radians above the tangent plane
      float Ll = L * (0.6 + 0.3 * hash(iSeed.y * 5.0 + k));
      float h0 = 0.75 + 0.25 * hash(iSeed.z * 9.0 + k);       // where on the stem it sits
      vec3 top = N * h0 * L + leanDir * h0 * h0 * L;
      vec3 d0 = dir * cos(elev) + N * sin(elev);
      C = top + d0 * t * Ll - N * t * t * Ll * 0.25;            // slight droop
      D = normalize(d0 - N * t * 0.5);
      across = normalize(cross(D, N));
      w = uWidth * 0.6 * (1.0 - t);                             // pointed
    }
  } else {
  // ---- feather moss
  // same skewed height spread as the lichen, a bit tighter
  float L = uLen * (0.4 + 0.9 * pow(iSeed.y, 1.5)) * (0.35 + 0.65 * grown) * mix(0.45, 1.0, clumpV);
  float lean = 0.3 + 0.7 * iSeed.z;      // how far it tips over
  float hook = 0.4 + 0.6 * iSeed.w;      // how hard the tip curls back

  // main stem: rises, leans along T, tip hooks back down and sideways
  vec3 p0 = vec3(0.0);
  vec3 p1 = N * 0.45 * L + T * 0.12 * L * lean;
  vec3 p2 = N * 0.80 * L + T * 0.55 * L * lean + B * 0.1 * L;
  vec3 p3 = N * (0.80 - 0.35 * hook) * L + T * (0.55 + 0.35 * hook) * L * lean + B * 0.25 * L * (iSeed.w - 0.5);

  if (strip < 0.5) {
    C = bezier(p0, p1, p2, p3, t);
    D = bezierTangent(p0, p1, p2, p3, t);
  } else {
    // side branch leaving the stem at 45%, heading off to the side, smaller, own hook
    float tb = 0.45;
    vec3 root = bezier(p0, p1, p2, p3, tb);
    vec3 dir = normalize(bezierTangent(p0, p1, p2, p3, tb));
    vec3 side = normalize(B * (iSeed.z > 0.5 ? 1.0 : -1.0) + T * 0.3);
    float Lb = L * 0.5;
    vec3 q1 = root + (dir * 0.5 + side * 0.5) * Lb * 0.4;
    vec3 q2 = root + (dir * 0.3 + side * 0.9) * Lb * 0.8;
    vec3 q3 = root + (dir * -0.1 + side * 1.0) * Lb;
    C = bezier(root, q1, q2, q3, t);
    D = bezierTangent(root, q1, q2, q3, t);
  }
  D = normalize(D);
  across = normalize(cross(D, N + B * 0.3));

  // serrated, tapering leaf edge
  float serr = 0.55 + 0.45 * abs(sin(t * 22.0 + iSeed.y * 9.0));
  w = uWidth * (1.0 - 0.75 * t) * serr * (strip < 0.5 ? 1.0 : 0.65) * (0.5 + 0.5 * grown);
  }
  return C+across*flank*w;
}
`;
export const referencePalette = `
vec3 referencePigment(float vSpecies,float vT,float vStrip,float vHue,float vAge,float vDead){
  const float vStraw=0.;
  vec3 root, tip, col;
  if (vStraw > 0.5) {
    // pale straw, lighter towards the tip
    root = vec3(0.10, 0.11, 0.03);
    tip = mix(vec3(0.34, 0.40, 0.12), vec3(0.42, 0.44, 0.18), vHue);
    col = mix(root, tip, pow(vT, 0.7));
  } else if (vSpecies >= 3.5) {
    // green reindeer moss: dark green in the clump, mid green twig tips
    root = vec3(0.004, 0.018, 0.004);
    tip = mix(vec3(0.07, 0.17, 0.035), vec3(0.11, 0.22, 0.05), vHue);
    col = mix(root, tip, smoothstep(0.1, 0.9, vT));
  } else if (vSpecies >= 1.5) {
    // reindeer lichen: pale sage, matte, brown at the very base
    root = vec3(0.14, 0.09, 0.04);
    tip = mix(vec3(0.42, 0.47, 0.30), vec3(0.50, 0.52, 0.34), vHue);
    col = mix(root, tip, smoothstep(0.0, 0.25, vT));
  } else if (vSpecies >= 0.5) {
    // star moss: reddish stem, deep green leaves, pale yellow-green tips
    bool stem = vStrip < 0.5;
    root = stem ? vec3(0.08, 0.03, 0.01) : vec3(0.015, 0.07, 0.01);
    vec3 tipOld = vec3(0.12, 0.32, 0.04);
    vec3 tipYoung = vec3(0.13, 0.19, 0.03);
    tip = mix(tipYoung, tipOld, smoothstep(0.2, 0.9, vAge));
    tip = mix(tip, vec3(0.05, 0.16, 0.02), vHue * 0.5);
    col = stem ? mix(root, vec3(0.05, 0.14, 0.02), vT) : mix(root, tip, pow(vT, 1.6));
    // pale tips on the leaves
    if (!stem) col = mix(col, vec3(0.28, 0.46, 0.09), smoothstep(0.7, 1.0, vT) * 0.55);
  } else {
    root = vec3(0.03, 0.03, 0.006);
    vec3 tipYoung = vec3(0.34, 0.33, 0.07);
    vec3 tipOld = vec3(0.22, 0.50, 0.045);
    tip = mix(tipYoung, tipOld, smoothstep(0.2, 0.9, vAge));
    tip = mix(tip, vec3(0.38, 0.42, 0.07), vHue * 0.35);
    col = mix(root, tip, pow(vT, 0.6));
  }

  // bleached patches: yellow-brown, a little paler at the tips
  vec3 deadCol = vSpecies >= 1.5 ? vec3(0.30, 0.24, 0.14) : mix(vec3(0.30, 0.20, 0.05), vec3(0.56, 0.44, 0.12), vT);
  deadCol *= 0.85 + 0.3 * vHue;
  col = mix(col, deadCol, vDead);
  tip = mix(tip, deadCol, vDead);
  return col;
}
`;

export const referenceGrade = `
vec3 specimenGrade(vec3 c) {
  c *= 1.3;
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(l), c, 1.35);
  c = (c - 0.18) * 1.1 + 0.18;
  return max(c, 0.0);
}
`;

export const referenceCoatFragment = `#version 300 es
precision highp float;
in float vShell,vMoss,vSpecies2,vDead,vPillow,vDome,vCavity,vFibreScale,vVisible;
in vec4 vSpecies;
in vec3 vLocal,vLocalNormal,vWorldPos,vMossNormal,vPigmentScale;
uniform vec3 uCameraOrigin,uKeyTint,uFillTint;
uniform vec2 uKeyAngles,uFillAngles;
uniform float uKeyPower,uFillPower;
out vec4 outColor;
${referenceGrade}
float hash31(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float value=mix(
    mix(mix(hash31(i), hash31(i + vec3(1,0,0)), f.x), mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x), mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x), f.y),
    f.z);
  vec3 footprint=fwidth(p);
  return mix(value,.5,smoothstep(.55,1.6,max(footprint.x,max(footprint.y,footprint.z))));
}

// One model for every species. Per-species numbers live in these tables and are
// blended by the vertex weights, so a 50/50 mix is a real in-between, never a switch.
//                              feather  star    lichen  cushion
const vec4 kHeight   = vec4(   1.0,     0.9,    1.0,    0.7  );   // shell height factor (cushion short: velvet, not strands)
const vec4 kAgePow   = vec4(   1.0,     1.0,    1.0,    2.0  );   // height vs age curve
const vec4 kDensity  = vec4(   0.35,    0.4,    0.5,    0.14 );   // fuzz threshold at the root (higher = sparser)
const vec4 kSheen    = vec4(   0.35,    0.2,    0.15,   0.7  );   // velvet rim strength
const vec4 kBase     = vec4(   0.7,     0.8,    0.5,    1.0  );   // how much the ground takes the species shade
// the fifth species, green reindeer moss (coral): height, age curve, density, sheen, base
const float kHeight5 = 1.0, kAgePow5 = 1.0, kDensity5 = 0.42, kSheen5 = 0.2, kBase5 = 0.8;

vec3 blend4(vec3 a, vec3 b, vec3 c, vec3 d, vec4 w) { return a * w.x + b * w.y + c * w.z + d * w.w; }
vec3 blend5(vec3 a, vec3 b, vec3 c, vec3 d, vec3 e, vec4 w, float w5) { return blend4(a, b, c, d, w) + e * w5; }


vec3 angleLight(vec3 p,vec2 angle) {
 float c=cos(angle.x),s=sin(angle.x);p.xz=mat2(c,-s,s,c)*p.xz;
 c=cos(angle.y);s=sin(angle.y);p.yz=mat2(c,-s,s,c)*p.yz;
 return normalize(p-vWorldPos);
}
vec3 studioFill(vec3 n,float shade){
 vec3 fill=angleLight(4.*normalize(vec3(-1.,.3,-.3)),uFillAngles);
 vec3 hue=mix(vec3(1.17,1.06,.65),vec3(.72,.88,1.18),smoothstep(-.6,.8,n.y));
 return mix(vec3(1.),hue,clamp(shade,0.,1.)*.72)*(.85+.22*uFillPower*uFillTint*max(0.,dot(n,fill)));
}
vec3 encodeCoat(vec3 c){
 vec3 radiance=specimenGrade(c*vPigmentScale);
 return pow(max(1.22*radiance/(1.+radiance),vec3(0.)),vec3(.4545));
}
void main(){
 if(vVisible < .010+.025*noise3(vLocal*98.+11.) || vMoss<.012)discard;
 vec3 L=angleLight(4.*normalize(vec3(1.,.6,.1)),uKeyAngles);
 vec3 V=normalize(uCameraOrigin-vWorldPos);
  vec4 w = vSpecies;
  float w5 = vSpecies2;
  float age = vMoss;

  // the mounds are real geometry now: light them with the geometric normal, softened a little
  vec3 gN = normalize(cross(dFdx(vWorldPos), dFdy(vWorldPos))); if(dot(gN,vMossNormal)<0.)gN=-gN;
  vec3 N = normalize(mix(normalize(vMossNormal), gN, 0.09)); // moss is lit along its own smooth field

  float ndv = max(dot(N, V), 0.0);
  // ---- fuzz shells decide first whether this fragment exists at all: the density test needs no light,
  // so discarded fragments never pay for the shadow taps below
  float pillow = vPillow;
  float top = 0.0, uu = 0.0;
  if (vShell >= 0.001) {
    float lump = noise3(vLocal * 9.0 + 5.0) * 0.5 + 0.5;
    float ageH = pow(age, dot(w, kAgePow) + w5 * kAgePow5);
    top = ageH * mix(mix(0.5, 0.94, w.w), 1.0, lump) * mix(mix(0.35, 0.95, w.w), 1.0, pillow) * (dot(w, kHeight) + w5 * kHeight5);
    top *= mix(1.0, mix(0.7, 1.0, vDome), w.w); // short in the crevices between cushion clumps
    // seen edge-on the stacked layers read as streaks too: short fuzz at grazing angles, the velvet base carries it
    float facing = smoothstep(0.15, 0.6, abs(dot(normalize(vMossNormal), V)));
    top *= mix(1.0, mix(0.2, 1.0, facing), w.w);
    if (vShell > top) discard;
    uu = vShell / max(top, 0.001);

    // lean the sample point as we go up so strands curve instead of standing in straight columns,
    // which at grazing angles would show the shell layers as streaks
    vec3 lean = (vec3(noise3(vLocal * 60.0 / vFibreScale), noise3(vLocal * 60.0 / vFibreScale + 17.0), noise3(vLocal * 60.0 / vFibreScale + 31.0)) - 0.5) * 2.0;
    lean -= vLocalNormal * dot(lean, vLocalNormal);
    vec3 q = vLocal + lean * uu * uu * 0.006;
    // cushion moss: more fine grain than the others, so it reads as dense short strands
    float fineW = mix(0.2, 0.45, w.w);
    float midW = mix(0.3, 0.4, w.w);
    // the voxel hash reads as a grid on cushion's smooth domes: there it fades to smooth noise
    // sampled in a rotated frame, so no lattice lines up with the surface
    const mat3 rot = mat3(0.80, 0.36, -0.48, -0.60, 0.48, -0.64, 0.0, 0.80, 0.60);
    float grain = mix(hash31(floor(q * 420.0 / vFibreScale)), noise3(rot * q * 520.0 / vFibreScale + 7.0), w.w);
    // same for the mid and coarse terms: each in its own rotated frame so no two lattices line up
    const mat3 rot2 = mat3(0.36, 0.48, 0.80, 0.80, -0.60, 0.0, 0.48, 0.64, -0.60);
    vec3 qm = mix(q, rot2 * q + 3.0, w.w);
    vec3 qc = mix(q, rot * rot2 * q + 11.0, w.w);
    float dens = noise3(qc * 140.0 / vFibreScale) * (1.0 - fineW - midW) + noise3(qm * 380.0 / vFibreScale) * midW + grain * fineW;
    // thin out more at grazing angles: the silhouette stays fuzzy but layers cannot line up
    float graze = 1.0 - ndv;
    if (dens < (dot(w, kDensity) + w5 * kDensity5) + 0.6 * uu + 0.35 * uu * graze) discard;
  }

  float shadow = (1.-.40*vCavity);
  float sheen = pow(1.0 - ndv, 2.5) * (dot(w, kSheen) + w5 * kSheen5) * mix(0.4, 1.0, shadow);
  // directional, not wrapped: sides facing away from the light go properly dark
  float wrap = pow(max(dot(N, L) * 0.65 + 0.35, 0.0), 1.6) * shadow*uKeyPower;
  float hemi = 0.5 + 0.5 * N.y;

  // species palettes (linear)
  vec3 deep = blend5(vec3(0.02, 0.045, 0.008), vec3(0.012, 0.05, 0.008), vec3(0.18, 0.18, 0.11), vec3(0.06, 0.15, 0.012), vec3(0.006, 0.03, 0.006), w, w5);
  vec3 lime = blend5(vec3(0.20, 0.56, 0.04),   vec3(0.05, 0.20, 0.015), vec3(0.34, 0.38, 0.24), vec3(0.40, 0.74, 0.06), vec3(0.05, 0.14, 0.03), w, w5);
  vec3 young = blend5(vec3(0.33, 0.31, 0.07),  vec3(0.13, 0.19, 0.03),   vec3(0.30, 0.30, 0.18), vec3(0.36, 0.58, 0.06), vec3(0.06, 0.13, 0.03), w, w5);
  lime = mix(young, lime, smoothstep(0.2, 0.9, age));
  vec3 deadCol = blend5(vec3(0.50, 0.38, 0.11), vec3(0.40, 0.30, 0.09), vec3(0.30, 0.24, 0.14), vec3(0.50, 0.38, 0.11), vec3(0.30, 0.26, 0.12), w, w5);
  // yellow only as a per-strand sprinkle; the area field makes patches of darker, deeper moss instead
  float deadMix = step(0.92, hash31(floor(vLocal * 260.0 / vFibreScale) + 3.0)) * 0.8 * (1.0 - w.w) * (1.0 - 0.6 * w.y); // cushion even, star mostly even
  deep = mix(deep, vec3(0.12, 0.08, 0.02), deadMix);
  lime = mix(lime, deadCol, deadMix);
  // bright green towards the top and on upward faces, darker down the sides; the dark patch field only bites low down
  float upTop = smoothstep(-0.4, 0.9, N.y) * 0.55 + smoothstep(-0.7, 1.9, vWorldPos.y) * 0.45;
  lime = mix(lime * 0.78, lime * 1.22, upTop);
  // a slight gradient: darker towards the bottom
  float bottomDark = mix(0.72, 1.0, smoothstep(-0.75, 0.5, vWorldPos.y));
  lime *= bottomDark;
  deep *= bottomDark;
  float shade = vDead * (1.0 - 0.75 * upTop) * 0.8 * (1.0 - w.w);
  lime = mix(lime, lime * vec3(0.5, 0.6, 0.45), shade);
  deep *= mix(1.0, 0.7, shade);

  // shared fields
  float bump = noise3(vLocal * 70.0 / vFibreScale) * 0.6 + noise3(vLocal * 180.0 / vFibreScale) * 0.4;      // micro height


  lime*=mix(vec3(1.),uKeyTint,clamp(wrap,0.,1.));
  if(vShell<.001){
    float baseNap=noise3(vLocal*167./vFibreScale+7.)*.57+noise3(vLocal.zxy*297./vFibreScale+18.)*.43;
    vec3 velvet=mix(deep,lime,(0.1+.75*bump)*wrap)+lime*sheen;
    velvet*=.64+.72*baseNap;
    velvet *= mix(mix(0.85, 0.96, w.w), 1.0, pillow);
    velvet *= mix(1.0, mix(0.65, 1.0, vDome), w.w); // dark crevice between cushion clumps  // valleys a touch darker, the mounds carry the shape not the colour
    velvet *= studioFill(N,1.-.6*wrap);
    velvet += lime*sheen*.23;
    vec3 ground = mix(vec3(0.03, 0.025, 0.012), velvet, (dot(w, kBase) + w5 * kBase5));
    outColor=vec4(encodeCoat(ground*(1.-.40*vCavity)),1.);
    return;
  }
  // ---- fuzz: coloured strands, dense at the root and thinning upward
  vec3 col = mix(deep, lime, pow(uu, 1.2) * (0.25 + 0.75 * wrap)) + lime * sheen * uu;
  // young sparse moss at a patch edge reads as light specks, not dirt
  col = mix(col, lime * 0.8, (1.0 - smoothstep(0.1, 0.5, age)) * 0.7);
  col *= mix(mix(0.85, 0.96, w.w), 1.0, pillow) * (0.8 + 0.2 * hemi) * mix(0.6, 1.0, shadow);
  col *= mix(1.0, mix(0.75, 1.0, vDome), w.w);
  // cushion hair has pale yellow-green tips
  col = mix(col, vec3(0.55, 0.76, 0.18), smoothstep(0.75, 1.0, uu) * 0.15 * w.w * vDome);
  col *= studioFill(N,1.-.6*wrap);
  col += lime*sheen*.65*uu;
  col *= mix(1.0, 0.45, vCavity);
  outColor=vec4(encodeCoat(col),1.);
}
`;
