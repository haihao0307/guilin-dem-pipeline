// Optional procedural layers for the R06 continuous rock surfaces. The underlying
// distance field, intersections, normals, and original material are kept intact.
const materialFunctions = `
uniform float uKaopuMossAmount;
uniform float uKaopuGlowAmount;

float kaopuMossHash(vec3 cell) {
  vec3 p = fract(cell * vec3(.1031, .11369, .13787));
  p += dot(p, p.yxz + 19.19);
  return fract((p.x + p.y) * p.z);
}

float kaopuMossNoise(vec3 p) {
  vec3 cell = floor(p);
  vec3 f = fract(p);
  f = f*f*(3.0-2.0*f);
  return mix(
    mix(mix(kaopuMossHash(cell), kaopuMossHash(cell+vec3(1,0,0)), f.x),
        mix(kaopuMossHash(cell+vec3(0,1,0)), kaopuMossHash(cell+vec3(1,1,0)), f.x), f.y),
    mix(mix(kaopuMossHash(cell+vec3(0,0,1)), kaopuMossHash(cell+vec3(1,0,1)), f.x),
        mix(kaopuMossHash(cell+vec3(0,1,1)), kaopuMossHash(cell+vec3(1,1,1)), f.x), f.y), f.z);
}

float kaopuMossMaterial(vec3 p, vec3 n, float pixelSize, inout vec3 base, inout float roughness) {
  float substrate = kaopuMossNoise(3.2*p);
  float colony = kaopuMossNoise(9.4*p + 2.2*substrate);
  float rim = kaopuMossNoise(29.0*p);
  float inclination = smoothstep(-.52,.69,n.y);
  float seed = .46*substrate + .25*colony + .075*rim + .31*inclination;
  float threshold = mix(.78,.38,uKaopuMossAmount);
  float coverage = smoothstep(threshold-.028,threshold+.048,seed) * smoothstep(0.,.17,uKaopuMossAmount);
  if (coverage > 0.0) {
    float visibleTips = 1.0-smoothstep(.0014,.007,pixelSize);
    float tips = mix(.5,kaopuMossNoise(122.0*p + 1.8*rim),visibleTips);
    float patches = smoothstep(.25,.78,.58*colony+.27*rim+.15*tips);
    vec3 pigment = mix(vec3(.012,.023,.005),vec3(.128,.202,.037),patches);
    pigment *= mix(.62,1.38,smoothstep(.19,.79,tips));
    float nativeRelief = clamp(.76+.62*dot(base,vec3(.2126,.7152,.0722)),.76,1.2);
    base = mix(base, pigment*nativeRelief, coverage);
    roughness = mix(roughness, .78-.18*tips, coverage);
  }
  return coverage;
}

vec3 kaopuLanterns(vec3 p, vec3 n, vec3 v, vec3 base, float roughness, float time) {
  vec3 reflected = vec3(0.);
  for (int i=0; i<3; i++) {
    float index = float(i);
    float orbit = 1.25 + index*2.0943951 + .31*sin(time*.6 + index*2.);
    float height = .50 + .41*sin(index*2.34+.4) + .10*sin(time*.91+index);
    vec3 emitter = vec3(1.08*cos(orbit),height,1.08*sin(orbit));
    vec3 delta = emitter-p;
    float distance2 = max(dot(delta,delta),.001);
    vec3 light = delta*inversesqrt(distance2);
    float facing = max(dot(n,light),0.);
    float falloff = (1.-smoothstep(.48,1.45,sqrt(distance2)))/(.12+distance2);
    float flicker = .34 + .66*pow(.5 + .5*cos(time*1.46 + index*2.17),2.);
    vec3 halfVector = normalize(light+v);
    float specular = pow(max(dot(n,halfVector),0.),mix(60.,8.,clamp(roughness,0.,1.)));
    reflected += vec3(1.,.70,.25)*(base + .055*specular)*facing*falloff*flicker;
  }
  return reflected * (.65*uKaopuGlowAmount);
}
`;

const surfaceLayer = (position, normal) => `
    if (uKaopuMossAmount > 0.) {
      float mossCoverage = kaopuMossMaterial(${position}, ${normal}, studioFootprint(${position}), m.baseColor, m.roughness);
      m.metallic *= 1.-mossCoverage;
      m.coat *= 1.-.87*mossCoverage;
      m.moss = max(m.moss, mossCoverage);
    }
`;

function replaceOnce(source, anchor, replacement) {
  const location = source.indexOf(anchor);
  if (location < 0 || source.indexOf(anchor, location + anchor.length) >= 0) {
    throw new Error(`Unexpected rock shader contract for: ${anchor}`);
  }
  return source.replace(anchor, replacement);
}

function append(source, anchor, addition) {
  return replaceOnce(source, anchor, anchor + addition);
}

function patchWet(source) {
  source = append(source, 'SurfaceSample m=evaluateMaterial(p,n,cavity);', surfaceLayer('p', 'n'));
  return replaceOnce(source, 'linear*=uExposure;',
    'if (uKaopuGlowAmount>0.) linear += kaopuLanterns(p,n,v,m.baseColor,m.roughness,iTime); linear*=uExposure;');
}

function patchStudio(source) {
  source = append(source, 'SurfaceSample m=studioMaterial(pos,nor,hit.y);', surfaceLayer('pos', 'nor'));
  return append(source, 'color=studioShade(m,pos,nor,-rd);',
    'if (uKaopuGlowAmount>0.) color += kaopuLanterns(pos,nor,-rd,m.baseColor,m.roughness,iTime);');
}

function patchIq(source, study) {
  const roughness = study ? 'lessonRough' : 'kaopuSurfaceRough';
  if (!study) {
    source = append(source, 'vec3 mate_alb = layeredBase(opos,onor,layerMasks)*uTone;',
      '\n        float kaopuSurfaceRough = uSurfaceRough;');
    source = replaceOnce(source, '64.0*mate_ks/uSurfaceRough', '64.0*mate_ks/kaopuSurfaceRough');
  }
  source = append(source, 'mate_alb *= mix(vec3(1.0),uMicaTint,is_mica);', `
        if (uKaopuMossAmount > 0.) {
          kaopuMossMaterial(opos, onor, studioFootprint(pos), mate_alb, ${roughness});
        }
        if (uSurfaceView==1) return pow(clamp(mate_alb,0.,1.),vec3(.4545));
  `);
  source = replaceOnce(source, 'if(uSurfaceView==1)return pow(clamp(mate_alb,0.,1.),vec3(.4545));',
    'if(uSurfaceView==1&&uKaopuMossAmount<=0.)return pow(clamp(mate_alb,0.,1.),vec3(.4545));');
  return append(source, 'col += 0.01*mate_alb*(1.0-o)*(0.5-0.5*nor.y);', `
        if (uKaopuGlowAmount>0.) col += kaopuLanterns(pos,nor,-rd,mate_alb,${roughness},iTime);
  `);
}

export function patchMossShader(source, shaderName) {
  const name = shaderName.split(/[\\/?#]/).filter(Boolean).findLast(part => part.endsWith('.frag'));
  const patches = {
    'wet-studio.frag': patchWet,
    'analytic-studio.frag': patchStudio,
    'volcanic-studio.frag': patchStudio,
    'iq-studio.frag': value => patchIq(value, false),
    'iq-study.frag': value => patchIq(value, true),
  };
  const patch = patches[name];
  if (!patch) return source;
  return append(patch(source), 'float studioFootprint(vec3 p){return max(.0001,length(p-uCameraOrigin)/(iResolution.y*uCameraLens*max(uInspectZoom,.35)));}', materialFunctions);
}

function strength(value) {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

export function mossUniforms({ mossAmount = 0, glowAmount = 0 } = {}) {
  return { uKaopuMossAmount: strength(mossAmount), uKaopuGlowAmount: strength(glowAmount) };
}
