import {fireflyCount, mossGeometry} from './rock/moss-geometry.mjs';
import {anchoredCoat} from './rock/coat-mat.mjs';

// Optional additions to the continuous rock surfaces. The native distance
// field and material remain in charge of the rock behind these additions.
const materialFunctions = `
uniform float uKaopuMossAmount;
uniform float uKaopuGlowAmount;
uniform float uKaopuPaleAmount;
uniform float uKaopuMossGrowth, uKaopuMossWind, uKaopuFxTime;

float kaopuActiveMoss() {
  return uKaopuMossAmount * smoothstep(0.,.72,uKaopuMossGrowth);
}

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

vec3 kaopuMossFields(vec3 p) {
  float substrate = kaopuMossNoise(p*3.35+vec3(2.6,-.7,4.3));
  float colony = kaopuMossNoise(10.6*p + 1.47*substrate);
  float rim = kaopuMossNoise(34.0*p + 1.5*colony);
  return vec3(substrate,colony,rim);
}

float kaopuMossPotential(vec3 fields, vec3 n) {
  float inclination = smoothstep(-.62,.63,n.y);
  return dot(fields,vec3(.43,.29,.105)) + .25*inclination;
}

float kaopuMossCoverage(vec3 fields, vec3 n) {
  float seed = kaopuMossPotential(fields,n);
  float occupied = kaopuActiveMoss();
  float threshold = mix(.83,.35,occupied);
  return smoothstep(threshold-.045,threshold+.053,seed) * smoothstep(0.,.17,occupied);
}

void kaopuPaleDeposit(vec3 p, float pixelSize, inout vec3 base, inout float roughness) {
  if (uKaopuPaleAmount<=0.) return;
  float envelope=kaopuMossNoise(7.0*p+vec3(12.1,-4.7,9.4));
  float cells=kaopuMossNoise(39.0*p+5.4*envelope);
  float close=1.-smoothstep(.0012,.005,pixelSize);
  float flecks=mix(.5,kaopuMossNoise(119.*p+7.7*envelope),close);
  float growth=mix(.77,.47,uKaopuPaleAmount);
  float coverage=smoothstep(growth-.045,growth+.04,.72*envelope+.28*cells)
                 *smoothstep(.20,.48,cells)*uKaopuPaleAmount;
  vec3 mineral=mix(vec3(.112,.135,.102),vec3(.225,.246,.195),.46*cells+.54*flecks);
  base=mix(base,mineral,coverage*.79);
  roughness=mix(roughness,.79+.10*flecks,coverage*.55);
}

float kaopuMossMaterial(vec3 p, vec3 n, float pixelSize, float tint,
                        inout vec3 base, inout float roughness) {
  vec3 fields=kaopuMossFields(p);
  float coverage=kaopuMossCoverage(fields,n);
  if (coverage > 0.0) {
    float closeEnough = 1.-smoothstep(.0011,.006,pixelSize);
    float grain = mix(.5,kaopuMossNoise(147.0*p + 2.4*fields.z),closeEnough);
    float age = smoothstep(.22,.79,.69*fields.y+.31*fields.z);
    vec3 brownMoss = vec3(.041,.041,.020);
    vec3 greenMoss = mix(vec3(.022,.039,.013),vec3(.067,.092,.027),age);
    vec3 pigment = mix(brownMoss,greenMoss,smoothstep(.16,.63,fields.x));
    pigment *= mix(.68,1.27,grain);
    float nativeRelief = clamp(.66+.9*dot(base,vec3(.2126,.7152,.0722)),.66,1.22);
    base = mix(base,pigment*nativeRelief,coverage*.93*tint);
    roughness = mix(roughness,.87-.18*grain,coverage);
  }
  return coverage;
}

${mossGeometry}
`;

function effectSpace(scale, center, normal, field, useAnchoredCoat = false) {
  return `
vec3 kaopuEffectScale() { return ${scale}; }
vec3 kaopuEffectCenter() { return ${center}; }
float kaopuMossRootField(vec3 point) { return ${field}; }
vec3 kaopuMossLightDirection(vec3 point) {
  return normalize(rotateLight(4.*normalize(vec3(1.,.6,.1)),uKeyAngles)-point);
}
vec3 kaopuMossLightTint() { return uKeyTint*uKeyPower; }

${useAnchoredCoat ? `
vec3 kaopuMossSupportDirection(vec3 point, vec3 visibleNormal, float unitSize) {
  vec3 slope=vec3(0.);
  for (int i=0;i<=int(uKaopuCoatBudget.y);i++) {
    vec3 offset=2.*vec3(((i+3)>>1)&1,(i>>1)&1,i&1)-1.;
    slope+=offset*map_coarse(point+offset*(.018*unitSize),iTime);
  }
  return normalize(slope+.007*visibleNormal);
}
` : ''}

vec4 kaopuMossDepth(vec3 ro, vec3 rd, float depth, vec3 normal, inout float occlusionDepth) {
  vec3 scale=kaopuEffectScale();
  float unitSize=max(.64,(scale.x+scale.y+scale.z)/3.);
  ${useAnchoredCoat ? `
  // Do not synthesize geometry for the background or widen the rock cast.
  if (depth>=100.) return vec4(0.);
  return kaopuAnchoredCoat(ro,rd,ro+rd*depth,normal,depth,unitSize,occlusionDepth);
  ` : `vec3 point;
  if (depth<100.) point=ro+rd*depth;
  else {
    if (kaopuNearMoss.x<=0. || kaopuNearMoss.y>kaopuLength(unitSize)*1.48) return vec4(0.);
    point=ro+rd*kaopuNearMoss.x;
    normal=${normal};
    point-=normal*kaopuNearMoss.y*.82;
  }
  return kaopuStrands(ro,rd,depth,point,normal,unitSize,occlusionDepth);`}
}
`;
}

const coatAndFlies = (depth, normal, color, encoding, useAnchoredCoat = false) => `
  float kaopuRockDepth=${depth};
  float kaopuOcclusionDepth=kaopuRockDepth;
  if (${useAnchoredCoat ? 'kaopuActiveMoss()>0. && kaopuRockDepth<100.' : 'kaopuGrowing()'}) {
    vec4 strands=kaopuMossDepth(ro,rd,kaopuRockDepth,${normal},kaopuOcclusionDepth);
    // Carry the observed illumination of the substrate into the micro geometry.
    // A tall exposed blade can pick up the key while roots remain shaded.
    float substrateLight=dot(${encoding === 'srgb' ? `pow(max(${color},vec3(0.)),vec3(2.2))` : color},vec3(.2126,.7152,.0722));
    float response=kaopuRockDepth>100. ? 1. : clamp(sqrt((.045+substrateLight)/.103),.63,2.55);
    ${color}=mix(${color},${encoding === 'srgb' ? 'pow(strands.rgb*response,vec3(.4545))' : 'strands.rgb*response*1.35'},strands.a);
  }
  if (uKaopuGlowAmount>0.) {
    vec3 emission=kaopuFireflies(ro,rd,kaopuOcclusionDepth,kaopuEffectScale(),kaopuEffectCenter());
    ${color}+=${encoding === 'srgb' ? 'pow(emission/(1.+emission),vec3(.4545))*.84' : 'emission'};
  }
`;

const surfaceLayer = (position, normal) => `
    kaopuPaleDeposit(${position},studioFootprint(${position}),m.baseColor,m.roughness);
    if (uKaopuMossAmount > 0.) {
      float mossCoverage = kaopuMossMaterial(${position}, ${normal}, studioFootprint(${position}), 1., m.baseColor, m.roughness);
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
  source = append(source,'    td.y = uKaopuShadowOnly > .5 ? wetRockMap(p) : map(p);',
    '\n    if (kaopuGrowing()) kaopuMossSample(td.x,td.y-TRESHOLD);');
  source = append(source,'  p=ro+rd*t;float d=worldField(p);',
    '\n  if (kaopuGrowing()) kaopuMossSample(t,d);');
  const wetField = 'uCrack<=0.&&(uMoss<=0.||uRelief<=0.) ? wetRockMap(point)-TRESHOLD : worldField(point)';
  source = replaceOnce(source,'void shadeWetAt(vec2 pixel){',`${effectSpace('vec3(1.01,.85,1.01)','vec3(.01,-.05,0.)','fieldNormal(point)',wetField)}\nvoid shadeWetAt(vec2 pixel){`);
  source = replaceOnce(source,' vec3 p;float t=traceSurface(ro,rd,p);',
    ' vec3 mossNormal=vec3(0.); if (kaopuGrowing()) kaopuMossBegin();\n vec3 p;float t=traceSurface(ro,rd,p);');
  source = append(source,'  vec3 n=shadingNormal(p),v=-rd;float cavity=getOcclusion(p,n).y;', '\n  mossNormal=n;');
  source = append(source, 'SurfaceSample m=evaluateMaterial(p,n,cavity);', surfaceLayer('p', 'n'));
  source = replaceOnce(source, 'linear*=uExposure;',
    'if (uKaopuGlowAmount>0.) linear += kaopuLanterns(p,n,v,m.baseColor,m.roughness,kaopuEffectScale(),kaopuEffectCenter()); linear*=uExposure;');
  return replaceOnce(source,' outColor=vec4(clamp(color,0.0,1.0),1.0);',
    `if (uView==0) {${coatAndFlies('hit?t:1000.','mossNormal','color','srgb')}}\n outColor=vec4(clamp(color,0.0,1.0),1.0);`);
}

function patchStudio(source, analytic) {
  const bound = analytic ? '1.5' : '1.0';
  const size = analytic ? 'vec3(1.55,1.53,1.55)' : 'vec3(1.07,1.02,1.07)';
  const box = `vec2 dis = iBox( ro, rd, vec3(${bound}) ) ;`;
  source = replaceOnce(source,`${box}\n    if( dis.y<0.0 ) return res;`,
    `${box}\n    if(kaopuGrowing()) dis=iBox(ro,rd,vec3(${bound}+.18));\n    if( dis.y<0.0 ) return res;`);
  const sample = analytic ? 'vec4 hnor = map( pos );' : 'vec2 h = map( pos );';
  source = append(source,sample,`\n        if(kaopuGrowing()) kaopuMossSample(t,${analytic ? 'hnor':'h'}.x);`);
  source = replaceOnce(source,'vec3 studioPixel(vec2 px)',`${effectSpace(size,'vec3(0.)','studioNormal(point)','map(point).x')}\nvec3 studioPixel(vec2 px)`);
  source = replaceOnce(source,'vec2 hit=studioHit(ro,rd);',
    'vec3 mossNormal=vec3(0.);if (kaopuGrowing()) kaopuMossBegin();vec2 hit=studioHit(ro,rd);');
  source = append(source,'vec3 nor=studioNormal(pos);','mossNormal=nor;');
  source = append(source, 'SurfaceSample m=studioMaterial(pos,nor,hit.y);', surfaceLayer('pos', 'nor'));
  source = append(source, 'color=studioShade(m,pos,nor,-rd);',
    'if(uKaopuGlowAmount>0.) color+=kaopuLanterns(pos,nor,-rd,m.baseColor,m.roughness,kaopuEffectScale(),kaopuEffectCenter());');
  return replaceOnce(source,'return pow(max(color*1.2/(1.+color),vec3(0.)),vec3(.4545));',
    `${coatAndFlies('hit.x>0.?hit.x:1000.','mossNormal','color','linear')}\nreturn pow(max(color*1.2/(1.+color),vec3(0.)),vec3(.4545));`);
}

function patchIq(source, study) {
  const iqEffectSpace = effectSpace('uShapeScale*vec3(.76,.76,.76)','vec3(0.)','calc_normal(point,1.0,iTime)','map(point,1.0,iTime).x',true);
  source = replaceOnce(source,'vec3 render( in vec2 p, in float time, in float dof_dis )',`${iqEffectSpace}\nvec3 render( in vec2 p, in float time, in float dof_dis )`);
  source = replaceOnce(source,'    vec2 res = intersect(ro,rd,1.0,time);',
    '    vec3 mossNormal=vec3(0.);\n    vec2 res = intersect(ro,rd,1.0,time);');
  source = append(source,'vec3 nor = calc_normal(pos,1.0,time);','mossNormal=nor;');
  const roughness = study ? 'lessonRough' : 'kaopuSurfaceRough';
  if (!study) {
    source = append(source, 'vec3 mate_alb = layeredBase(opos,onor,layerMasks)*uTone;',
      '\n        float kaopuSurfaceRough = uSurfaceRough;');
    source = replaceOnce(source, '64.0*mate_ks/uSurfaceRough', '64.0*mate_ks/kaopuSurfaceRough');
  }
  source = append(source, 'mate_alb *= mix(vec3(1.0),uMicaTint,is_mica);', `
        kaopuPaleDeposit(pos,studioFootprint(pos),mate_alb,${roughness});
        if (uKaopuMossAmount > 0.) {
          float mossCoverage=kaopuMossMaterial(pos, nor, studioFootprint(pos), .21, mate_alb, ${roughness});
          kaopuFilmRockShare=1.-.96*mossCoverage;
        }
        if (uSurfaceView==1) return pow(clamp(mate_alb,0.,1.),vec3(.4545));
  `);
  source = replaceOnce(source, 'if(uSurfaceView==1)return pow(clamp(mate_alb,0.,1.),vec3(.4545));',
    'if(uSurfaceView==1&&uKaopuMossAmount<=0.&&uKaopuPaleAmount<=0.)return pow(clamp(mate_alb,0.,1.),vec3(.4545));');
  source = append(source, 'col += 0.01*mate_alb*(1.0-o)*(0.5-0.5*nor.y);', `
        if (uKaopuGlowAmount>0.) col += kaopuLanterns(pos,nor,-rd,mate_alb,${roughness},kaopuEffectScale(),kaopuEffectCenter());
  `);
  return replaceOnce(source,'    // gain\n    col = col*1.2/(1.0+col);',
    `${coatAndFlies('res.x>0.?res.x:1000.','mossNormal','col','linear',true)}\n    // gain\n    col = col*1.2/(1.0+col);`);
}

export function patchMossShader(source, shaderName) {
  const name = shaderName.split(/[\\/?#]/).filter(Boolean).findLast(part => part.endsWith('.frag'));
  const patches = {
    'wet-studio.frag': patchWet,
    'analytic-studio.frag': value => patchStudio(value,true),
    'volcanic-studio.frag': value => patchStudio(value,false),
    'iq-studio.frag': value => patchIq(value, false),
    'iq-study.frag': value => patchIq(value, true),
  };
  const patch = patches[name];
  if (!patch) return source;
  return append(patch(source), 'float studioFootprint(vec3 p){return max(.0001,length(p-uCameraOrigin)/(iResolution.y*uCameraLens*max(uInspectZoom,.35)));}',
    (['wet-studio.frag','iq-studio.frag','volcanic-studio.frag'].includes(name) ? '\n#define KAOPU_MOSS_STUDY 1\n' : '') +
    materialFunctions+((name==='iq-studio.frag'||name==='iq-study.frag') ? anchoredCoat : ''));
}

function strength(value) {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

export function mossUniforms({mossAmount=0,fiberAmount=.78,fiberLength=.52,paleAmount=0,glowAmount=0,glowSpeed=.5,glowRange=.5,glowCount=7,fxTime=0,mossGrowth=1,mossWind=0,legacyFine=0}={}) {
  const time=Number.isFinite(fxTime) ? fxTime : 0;
  const speed=strength(glowSpeed);
  const count=Number.isFinite(glowCount) ? Math.min(fireflyCount,Math.max(0,Math.round(glowCount))) : fireflyCount;
  const uniforms={
    uKaopuMossAmount:strength(mossAmount),uKaopuFiberAmount:strength(fiberAmount),uKaopuFiberLength:strength(fiberLength),uKaopuPaleAmount:strength(paleAmount),
    uKaopuGlowAmount:strength(glowAmount),uKaopuGlowSpeed:speed,uKaopuGlowRange:strength(glowRange),uKaopuFxTime:time,
    uKaopuMossGrowth:strength(mossGrowth),uKaopuMossWind:strength(mossWind),uKaopuLegacyFine:strength(legacyFine),
    uKaopuGlowCount:count,uKaopuTuftBudgets:[7,3,2],uKaopuCoatBudget:[7,3,5],uKaopuCrownCount:2,
  };
  if (uniforms.uKaopuGlowAmount>0. && count>0) {
    const step=Math.PI*2/count;
    const travel=time*(.12+speed*.92);
    for(let i=0;i<count;i++) {
      const phase=(i*.477)*Math.PI*2;
      const angle=travel+i*step+.23*Math.sin(.81*travel+phase);
      const orbit=.91+(i%3)*.20+.14*Math.sin(1.38*travel+phase);
      const hover=.04+(i%4-1.5)*.36+.27*Math.sin(1.04*travel+phase);
      const pulse=.48+.52*Math.pow(.5+.5*Math.cos(2.09*time+phase),2);
      uniforms[`uKaopuFly${i}`]=[Math.cos(angle)*orbit,hover,Math.sin(angle)*orbit,pulse];
    }
  }
  return uniforms;
}
