import { replaceOnce } from './source-patch.mjs';
import { softShadow } from './soft-shadow.mjs';

export function patchWetShadow(source) {
  const edits = [
    ['const int NUM_STEPS = 32;', 'uniform float uKaopuShadowOnly;\nuniform int uKaopuWetIterationScale;\nconst int NUM_STEPS = 32;'],
    ['float map(vec3 p) {\n  float d = rock(p) + fbm3(p*4.0,0.4,2.96) * DISPLACEMENT;', 'float wetRockMap(vec3 p) {return rock(p) + fbm3(p*4.0,0.4,2.96) * DISPLACEMENT;}\nfloat map(vec3 p) {\n  float d = wetRockMap(p);'],
    ['  d = boolUnion(d,plane(p,vec4(0.0,1.0,0.0,1.0)));\n  return d;\n}\n\nvec3 getNormal', '  if (uKaopuShadowOnly < .5) d = boolUnion(d,plane(p,vec4(0.0,1.0,0.0,1.0)));\n  return d;\n}\n\nvec3 getNormal'],
    ['  for(int i = 0; i < NUM_STEPS; i++) {\n    p = ori + dir * td.x;\n    td.y = map(p);\n    if(td.y < TRESHOLD) break;', '  int traceSteps=(uKaopuShadowOnly < .5 ? NUM_STEPS : 64)*uKaopuWetIterationScale;\n  for(int i = 0; i < traceSteps; i++) {\n    p = ori + dir * td.x;\n    td.y = uKaopuShadowOnly > .5 ? wetRockMap(p) : map(p);\n    if(td.y < TRESHOLD + (uKaopuShadowOnly > .5 ? .0007 : 0.)) break;'],
    ['    td.x += (td.y-TRESHOLD) * 0.9;','    td.x += (td.y-TRESHOLD) * 0.9;\n    if (uKaopuShadowOnly > .5 && td.x > 9.) break;'],
    ['float worldField(vec3 p){return min(surfaceField(p),p.y+.9);}', 'float worldField(vec3 p){return uKaopuShadowOnly > .5 ? surfaceField(p) : min(surfaceField(p),p.y+.9);}'],
    ['{vec2 td=spheretracing(ro,rd,p);return td.x;}', '{vec2 td=spheretracing(ro,rd,p);return uKaopuShadowOnly > .5 && td.y >= TRESHOLD + .0007 ? 99. : td.x;}'],
    ['void shadeWetAt(vec2 pixel){', `${softShadow}\nvoid shadeWetAt(vec2 pixel){`],
    [' if(t<3.5&&p.y>-.887){', ' bool hit = uKaopuShadowOnly > .5 ? t < 9. : t < 3.5 && p.y > -.887;\n if(hit){'],
    [' }else if(t<9.0){', ' }else if(uKaopuShadowOnly < .5 && t<9.0){'],
    [' if(uSharedRig==1&&!(t<3.5&&p.y>-.887))color=studioBackdrop(ro,rd);', ' if(!hit) color=studioBackdrop(ro,rd);\n if(uKaopuShadowOnly > .5 && !hit) color *= 1. - kaopuStudioMatte(ro,rd,-1.36,.95);'],
    // Ref mode links a separate teacher shader. These runtime choices are
    // fixed for every use of the student Wet shader, regardless of controls.
    [' if(uBaseline==1){mainImage(outColor,pixel);return;}',''],
    ['uSharedRig==1?wetStudioLight(m,p,n,v):(uPBR==1?shadePBR(m,n,v):shadeLegacy(m,p,n,v,cavity))','wetStudioLight(m,p,n,v)'],
    ['uniform int uRigLook,uHD,uAASamples;', 'const int uRigLook=0;uniform int uHD,uAASamples;'],
    // Preserve the sample count and order without compiling one copy of
    // the raymarch/material shader per literal-loop iteration on D3D11.
    ['for(int i=0;i<112;i++)','for(int i=0;i<112*uKaopuWetIterationScale;i++)'],
    ['for(int j=0;j<7;j++)','for(int j=0;j<7*uKaopuWetIterationScale;j++)'],
    ['for(int i = 0; i < AO_SAMPLES; i++)','for(int i = 0; i < AO_SAMPLES*uKaopuWetIterationScale; i++)'],
    ['for(int i=1;i<=4;i++)','for(int i=1;i<=4*uKaopuWetIterationScale;i++)'],
    ['for(int m=0;m<2;m++){if(m>=samples)break;for(int n=0;n<2;n++){if(n>=samples)break;', 'for(int m=0;m<samples;m++){for(int n=0;n<samples;n++){']
  ];
  return edits.reduce((shader, [before, after]) => replaceOnce(shader, before, after, 'Wet Stone'), source);
}

export function specializeWetDefault(source) {
  // The caller has inspected these exact material values. Changes in controls
  // select the general shader, retaining the full range of native inputs.
  const fixed = [
    ['uniform float uKaopuShadowOnly;', 'const float uKaopuShadowOnly=1.0;'],
    ['uniform float uCrack;', 'const float uCrack=0.0;'],
    ['uniform float uMoss;', 'const float uMoss=0.0;'],
    ['uniform float uLichen;', 'const float uLichen=0.0;'],
    ['uniform int uView;', 'const int uView=0;'],
  ];
  return fixed.reduce((shader,[before,after])=>replaceOnce(shader,before,after,'Wet Stone 默认材质'),source);
}
