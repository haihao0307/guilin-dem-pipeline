import {canopyLight,projection,depthFragment} from './plant-shadow.mjs';
// Codevember 05 / Theo Tillberg, 2026, MIT. See codevember-moss.mjs.
// The ribbon curves, species colours and straw shape share the original units.
// The root, projection, wind and light come from the current material workbench.
import {fbm3,mulberry32,referenceGrade} from './codevember-moss.mjs';
import {bindPlantUniforms,plantNear,plantFar} from './plant-surface.mjs';
import {fireflyUniforms,fireflyLight} from './firefly-light.mjs';

const ramp=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};
const vary=`
vec3 vNormal;
vec3 vWorldPos;
vec3 vSurfN;
float vT;
float vAge;
float vHue;
float vStrip;
float vClump;
float vSpecies;
float vDead;
float vShade;
float vCavity;
float vStraw;
float vShadeOcclusion;
float vTone;`;
const frondVertex=`#version 300 es
precision highp float;
#ifdef CAST_SHADOW
${projection}
#endif
layout(location=0) in vec3 position;
layout(location=1) in vec4 base;
layout(location=2) in vec4 normal;
layout(location=3) in vec4 iSeed;
layout(location=4) in vec4 traits;
layout(location=5) in vec4 field;
uniform vec3 uCameraOrigin,uCameraTarget,iResolution;
uniform vec2 uInspectPan;
uniform float uCameraLens,uInspectZoom,uKaopuMossWind,uKaopuFxTime,uPlantUnit;
${vary.replaceAll('\n','\nout ')}
float hash(float x) { return fract(sin(x * 127.1) * 43758.5453); }

vec3 bezier(vec3 p0, vec3 p1, vec3 p2, vec3 p3, float t) {
  float s = 1.0 - t;
  return s*s*s*p0 + 3.0*s*s*t*p1 + 3.0*s*t*t*p2 + t*t*t*p3;
}
vec3 bezierTangent(vec3 p0, vec3 p1, vec3 p2, vec3 p3, float t) {
  float s = 1.0 - t;
  return 3.0*s*s*(p1-p0) + 6.0*s*t*(p2-p1) + 3.0*t*t*(p3-p2);
}


void main(){
  vec3 iNor=normalize(normal.xyz);
  vec3 iTan=abs(iNor.y)>.90?vec3(1.,0.,0.):vec3(0.,1.,0.);
  float age=base.w,clumpV=normal.w,iCavity=field.z,iDead=field.y;
  float uLen=.056*traits.y,uStarLen=.0665*traits.y,uLichenLen=.1225*traits.y,uWidth=.00735*traits.z;
  float t=position.y,strip=position.z,species=traits.x,straw=field.x;
  float upness=smoothstep(-.1,.9,iNor.y);
  bool unused;
  if(straw>.5) unused=strip>.5;
  else if(species<.5) unused=strip>=2.;
  else if(species<1.5) unused=strip==1. || iSeed.w<.25;
  else unused=false;
  if(unused){gl_Position=vec4(2.,2.,2.,1.);return;}
  // local frame, spun by a random yaw
  vec3 N = normalize(iNor);
  vec3 T0 = normalize(iTan - N * dot(iTan, N));
  vec3 B0 = cross(N, T0);
  float yaw = iSeed.x * 6.2831853;
  vec3 T = T0 * cos(yaw) + B0 * sin(yaw);
  vec3 B = cross(N, T);

  float grown = smoothstep(0.0, 1.0, age) * mix(1.0, 0.75, iDead); // dead moss sits lower
  vec3 C, D, across;
  float w;

  if (straw > 0.5) {
    // ---- grass straw: tall, very thin, a gentle lean and a slight S-curve
    // height and bend both random per straw: most stand nearly straight, a few lean hard
    // most straws short, a long tail of taller ones: quarter height is the norm, 4x is rare
    // straws on upward faces grow a lot longer
    float L = uLen * (0.6 + 4.0 * pow(iSeed.y, 4.0)) * (0.5 + 0.5 * grown) * mix(1.0, 2.2, upness);
    float bend = pow(hash(iSeed.x * 9.1 + iSeed.w * 3.3), 2.5) * 1.3;
    vec3 leanDir = T * bend;
    vec3 wob = B * 0.1 * L * hash(iSeed.z * 5.7 + iSeed.x * 2.9);
    C = N * t * L + leanDir * t * t * L * 0.7 + wob * sin(t * 4.0 + iSeed.w * 6.0);
    D = normalize(N * L + leanDir * 2.0 * t * L * 0.7 + wob * 4.0 * cos(t * 4.0 + iSeed.w * 6.0));
    across = normalize(cross(D, B));
    w = uWidth * 0.16 * (1.0 - 0.7 * t);
  } else if (species >= 1.5) {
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
  vec3 local = C + across * position.x * w;


  // Interpolated raised triangle, including brush compression. Never estimate
  // root height from the camera, coverage rank or an independent per-shoot dome.
  float wave=sin(uKaopuFxTime*2.96+dot(base.xyz/uPlantUnit,vec3(2.75,.9,2.17))+.45*iSeed.y)
    +.26*sin(4.91*uKaopuFxTime+3.1*iSeed.x);
  vec3 wind=vec3(.68,.018,.74);wind-=N*dot(N,wind);
  vec3 p=base.xyz+local*mix(1.,.45,iCavity)
            +wind*wave*uKaopuMossWind*dot(local,N)*t*(straw>.5?.13:.19);
  vCavity=iCavity;vSurfN=N;vWorldPos=p;
  vNormal=normalize(cross(D,across));vT=t;vAge=age;vHue=iSeed.x;
  vStrip=strip;vClump=clumpV;vSpecies=species;
  vDead=step(.90,hash(iSeed.w*17.3+iSeed.x*4.1))*(.6+.4*iSeed.z);
  vShade=iDead; vStraw=straw; vShadeOcclusion=field.w; vTone=traits.w;
  #ifdef CAST_SHADOW
  gl_Position=vec4(projectCanopy(p),1.);
  #else
  vec3 fw=normalize(uCameraTarget-uCameraOrigin),rt=normalize(cross(fw,vec3(0.,1.,0.))),up=cross(rt,fw);
  vec3 delta=p-uCameraOrigin;
  float z=dot(fw,delta);
  vec2 ndc=vec2(dot(rt,delta),dot(up,delta))*uCameraLens*uInspectZoom-uInspectPan*z;
  ndc.x*=iResolution.y/iResolution.x;
  gl_Position=vec4(ndc,z*(${plantFar}.0+${plantNear})/(${plantFar}.0-${plantNear})-2.*${plantFar}.0*${plantNear}/(${plantFar}.0-${plantNear}),z);
  #endif
}`;
const frondFragment=`#version 300 es
precision highp float;
${vary.replaceAll('\n','\nin ')}
out vec4 outColor;
${canopyLight}
uniform vec3 uCameraOrigin,uKeyTint,uFillTint,uPlantLightScale,uPlantLightCentre,iResolution;
uniform vec2 uKeyAngles,uFillAngles;
uniform float uKeyPower,uFillPower,uCameraLens,uInspectZoom,uKaopuLeafFilm,uKaopuFilmRoughness,uKaopuGlowAmount;
uniform int uIsWet;
${fireflyUniforms}
float studioFootprint(vec3 p){return max(.0001,length(p-uCameraOrigin)/(iResolution.y*uCameraLens*max(uInspectZoom,.35)));}
${fireflyLight}
${referenceGrade}
vec3 spinLight(vec3 p,vec2 a){
  float c=cos(a.x),s=sin(a.x);p.xz=mat2(c,-s,s,c)*p.xz;
  c=cos(a.y);s=sin(a.y);p.yz=mat2(c,-s,s,c)*p.yz;return p;
}
void main(){
  vec3 N=normalize(vNormal);if(!gl_FrontFacing)N=-N;
  vec3 V=normalize(uCameraOrigin-vWorldPos);
  vec3 L=normalize(spinLight(4.*normalize(vec3(1.,.6,.1)),uKeyAngles)-vWorldPos);
  vec3 F=normalize(spinLight(4.*normalize(vec3(-1.,.3,-.3)),uFillAngles)-vWorldPos);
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
  // bright towards the top and on upward faces, darker down the sides; dark patches only low down
  float top = smoothstep(-0.4, 0.9, N.y) * 0.55 + smoothstep(-0.7, 1.9, vWorldPos.y) * 0.45;
  float bottomDark = mix(0.72, 1.0, smoothstep(-0.75, 0.5, vWorldPos.y));
  float lift = vSpecies >= 3.5 ? 0.5 : 1.0; // coral stays deep green even on top
  col *= mix(1.0 - 0.22 * lift, 1.0 + 0.22 * lift, top) * bottomDark;
  tip *= mix(1.0 - 0.22 * lift, 1.0 + 0.22 * lift, top) * bottomDark;
  float shade = vShade * (1.0 - 0.75 * top) * 0.8;
  col *= mix(1.0, 0.55, shade);
  tip *= mix(1.0, 0.6, shade);

  float ao = mix(0.3, 1.0, vT) * mix(0.85, 1.0, vClump);

  float shadow=canopyAt(vWorldPos,N)*vShadeOcclusion*(1.-.39*vCavity);
  float wrap=pow(max(dot(N,L)*.65+.35,0.),1.4)*shadow;
  float back=max(dot(-N,L),0.)*.35;
  float rim=pow(1.-clamp(dot(N,V),0.,1.),3.)*.2;
  bool lichen=vSpecies>=1.5&&vSpecies<3.5&&vStraw<.5;
  float gain=lichen?.9:(vSpecies>=3.5?.8:vSpecies>=.5?.75:1.);
  float ambient=lichen?.55:.34;
  ao*=mix(1.,.45,vCavity);
  vec3 sky=mix(vec3(1.28,1.10,.45),vec3(.60,.84,1.32),smoothstep(-.6,.8,vSurfN.y));
  if(lichen) {
    vec3 dye=mix(vec3(1.16,.96,.69),vec3(.86,1.04,1.31),smoothstep(-.47,.65,.72*vSurfN.y+.28*N.y));
    col*=mix(vec3(1.),dye,vTone);
  }
  // Keep the cold and warm sources on the same sides as the rock. Ambient
  // tint and transmission belong to the fibres, never the background.
  vec3 fill=uFillTint*uFillPower*vec3(.115,.14,.172)*max(0.,dot(N,F));
  vec3 illumination=vec3(ambient*mix(.7,1.,shadow))+fill+uKeyTint*uKeyPower*((lichen?.45:.75)*wrap+back*shadow);
  vec3 lit=col*ao*illumination*gain+tip*rim*shadow;
  lit*=mix(vec3(1.),sky,clamp(.88-.57*wrap,0.,1.));
  float edge=pow(1.-clamp(dot(normalize(vSurfN),V),0.,1.),3.)*smoothstep(-.1,.7,dot(normalize(vSurfN),F));
  lit+=edge*uFillTint*uFillPower*(col*1.32+tip*.35)*(.2+.8*vT)*mix(1.,.3,vCavity);
  vec3 pigment=specimenGrade(lit);
  if(uKaopuLeafFilm>0.){
    float gloss=pow(max(dot(N,normalize(L+V)),0.),mix(104.,16.,uKaopuFilmRoughness));
    pigment=pigment*(1.-.18*uKaopuLeafFilm)+uKeyTint*gloss*.3*uKaopuLeafFilm*uKeyPower*max(0.,dot(N,L));
  }
  vec3 glow=vec3(0.);
  if(uKaopuGlowAmount>0.){
    pigment+=kaopuLanterns(vWorldPos,N,V,col,.73,uPlantLightScale,uPlantLightCentre);
    glow=kaopuFireflies(uCameraOrigin,-V,length(vWorldPos-uCameraOrigin),uPlantLightScale,uPlantLightCentre);
  }
  if(uIsWet==0)pigment+=glow;
  vec3 color=mossDisplay(pigment);
  if(uIsWet==1)color+=pow(glow/(1.+glow),vec3(.4545))*.84;
  outColor=vec4(clamp(color,0.,1.),0.);
}`;

// Each trial site is sampled by actual triangle area on the signed surface.
// A triangle and three weights bind the root to the deforming moss. Only active
// triads are submitted. The surface itself is never saved as the plant model.
function createPopulation(bed,coarse){
  const {skin,unit}=bed;
  const {points,indices}=skin;
  const count=coarse?40000:140000;
  const random=mulberry32(3);
  const cum=new Float64Array(indices.length/3);
  let total=0;
  for(let t=0;t<cum.length;t++){
    const i=t*3,a=points[indices[i]],b=points[indices[i+1]],c=points[indices[i+2]];
    const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2],u=c[0]-a[0],v=c[1]-a[1],w=c[2]-a[2];
    const area=.5*Math.hypot(y*w-z*v,z*u-x*w,x*v-y*u);
    const hollow=(bed.data[indices[i]*20+10]+bed.data[indices[i+1]*20+10]+bed.data[indices[i+2]*20+10])/3;
    total+=area*Math.pow(1-.55*hollow,1.5);cum[t]=total;
  }
  const ids=new Uint32Array(count*4),traits=new Float32Array(count*11);
  for(let i=0;i<count;i++){
    let lo=0,hi=cum.length-1;
    const r=random()*total;
    while(lo<hi){const mid=(lo+hi)>>1;if(cum[mid]<r)lo=mid+1;else hi=mid;}
    const j=lo*3,A=indices[j],B=indices[j+1],C=indices[j+2];
    let u=random(),v=random();if(u+v>1){u=1-u;v=1-v;}
    const w=1-u-v,a=points[A],b=points[B],c=points[C];
    ids[4*i]=A;ids[4*i+1]=B;ids[4*i+2]=C;ids[4*i+3]=w>=u&&w>=v?A:u>=v?B:C;
    const x=(a[0]*w+b[0]*u+c[0]*v)/unit,y=(a[1]*w+b[1]*u+c[1]*v)/unit,z=(a[2]*w+b[2]*u+c[2]*v)/unit;
    const o=i*11;
    traits[o]=w;traits[o+1]=u;traits[o+2]=v;
    for(let k=0;k<4;k++)traits[o+3+k]=random();
    traits[o+7]=ramp(.22,.38,fbm3(1.7*x,1.7*y,1.7*z,3,61));
    traits[o+8]=Math.min(.999999,Math.max(.000001,.5+.90*fbm3(4.5*x,4.5*y,4.5*z,3,83)+(random()-.5)*.12));
    traits[o+9]=random();traits[o+10]=random();
  }
  return {ids,traits,count};
}

const rank=[0,1,3,2,4];
const tierRate=[1,.31,.14,.20,.17,.085],tierHeight=[1,.51,1.56,.29,.83,1.88];
const wrap=x=>x-Math.floor(x);
function scales(settings,unit){
  return rank.map(kind=>{
    const v=settings.variants[kind];
    return v.layerSpecs.slice(0,v.tiers).map((layer,t)=>{
      const size=(.14+1.72*v.size)*(.48+1.04*layer.size);
      const length=(.18+1.52*v.height)*(.48+1.04*layer.height)*tierHeight[t];
      return {length:unit*length*Math.sqrt(size),width:unit*size*(t===0?1:.86),tone:kind===3?v.tone:0};
    });
  });
}

export function createFrondDraw(gl,link) {
  const shader=link(gl,frondVertex,frondFragment);
  const shadow=link(gl,frondVertex.replace('#version 300 es','#version 300 es\n#define CAST_SHADOW'),depthFragment);
  const vao=gl.createVertexArray(),index=gl.createBuffer(),template=gl.createBuffer(),bases=gl.createBuffer();
  const verts=[],tris=[];
  for(let k=0;k<8;k++){
    const seg=k===0?4:k===1?2:1;
    for(let j=0;j<=seg;j++){
      const a=verts.length/3;
      verts.push(-1,j/seg,k,1,j/seg,k);
      if(j<seg)tris.push(a,a+1,a+2,a+1,a+3,a+2);
    }
  }
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,index);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(tris),gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER,template);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(verts),gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,12,0);
  gl.bindBuffer(gl.ARRAY_BUFFER,bases);
  for(let k=0;k<5;k++){
    gl.enableVertexAttribArray(k+1);gl.vertexAttribPointer(k+1,4,gl.FLOAT,false,80,16*k);gl.vertexAttribDivisor(k+1,1);
  }
  let sites,bed,count=0,packed=new Float32Array(0),capacity=0;
  return {
    set(next) {
      if(bed?.skin!==next.skin)sites=createPopulation(next,gl.canvas.ownerDocument.defaultView.matchMedia('(pointer: coarse)').matches);
      bed=next;count=0;
      return sites.count;
    },
    update(settings){
      count=0;
      if(!bed.active||!rank.some(i=>settings.amounts[i]>0))return;
      const {raised,data,refWeights}=bed;
      const {ids,traits}=sites;
      const factors=scales(settings,bed.unit);
      if(packed.length<sites.count*20)packed=new Float32Array(sites.count*20);
      for(let i=0;i<sites.count;i++){
        const id=ids[i*4+3],d=id*20,age=data[d];
        if(age<.03)continue;
        const q=i*11;
        const pick=traits[q+8];
        let limit=0,sp=0;
        for(;sp<5;sp++){limit+=refWeights[5*id+sp];if(limit>pick)break;}
        if(sp===5)continue;
        const A=ids[i*4],B=ids[i*4+1],C=ids[i*4+2],w=traits[q],u=traits[q+1],v=traits[q+2];
        const ia=A*20,ib=B*20,ic=C*20;
        const ny=data[ia+17]*w+data[ib+17]*u+data[ic+17]*v;
        const straw=traits[q+9]<(.01+.08*traits[q+7])*(.3+1.3*ramp(-.1,.9,ny));
        if((sp===3&&!straw)||(straw&&age<.30))continue;
        const a=raised[A],b=raised[B],c=raised[C];
        for(let tier=0;tier<factors[sp].length;tier++) {
          if(tier&&(straw||wrap(traits[q+10]+tier*.6180339)>tierRate[tier]))continue;
          const scale=factors[sp][tier];
          const off=count*20;
          if(off>=packed.length){const larger=new Float32Array(packed.length+sites.count*10);larger.set(packed);packed=larger;}
          for(let k=0;k<3;k++){
            packed[off+k]=a[k]*w+b[k]*u+c[k]*v;
            packed[off+4+k]=data[ia+16+k]*w+data[ib+16+k]*u+data[ic+16+k]*v;
          }
          packed[off+3]=age;packed[off+7]=data[d+8];
          for(let k=0;k<4;k++)packed[off+8+k]=wrap(traits[q+3+k]+tier*(.419+.17*k));
          packed[off+12]=sp;packed[off+13]=scale.length;packed[off+14]=scale.width;packed[off+15]=scale.tone;
          packed[off+16]=straw?1:0;packed[off+17]=data[d+11];
          packed[off+18]=data[d+10];packed[off+19]=data[d+15];
          count++;
        }
      }
      if(!count)return;
      gl.bindBuffer(gl.ARRAY_BUFFER,bases);
      if(capacity<packed.byteLength){capacity=packed.byteLength;gl.bufferData(gl.ARRAY_BUFFER,capacity,gl.DYNAMIC_DRAW);}
      gl.bufferSubData(gl.ARRAY_BUFFER,0,packed,0,count*20);
    },
    get count(){return count;},
    cast(uniforms){
      if(!count)return;
      gl.useProgram(shadow.program);gl.bindVertexArray(vao);
      bindPlantUniforms(gl,shadow.fields,uniforms);
      gl.drawElementsInstanced(gl.TRIANGLES,tris.length,gl.UNSIGNED_SHORT,0,count);
    },
    draw(uniforms){
      if(!count)return;
      gl.useProgram(shader.program);gl.bindVertexArray(vao);
      bindPlantUniforms(gl,shader.fields,uniforms);
      gl.drawElementsInstanced(gl.TRIANGLES,tris.length,gl.UNSIGNED_SHORT,0,count);
    },
    dispose(){
      gl.deleteProgram(shadow.program);gl.deleteProgram(shader.program);gl.deleteVertexArray(vao);
      gl.deleteBuffer(index);gl.deleteBuffer(template);gl.deleteBuffer(bases);
      bed=sites=packed=null;
    }
  };
}

