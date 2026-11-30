import { replaceOnce } from './source-patch.mjs';
import { softShadow } from './soft-shadow.mjs';

export function patchWetShadow(source) {
  const edits = [
    ['const int NUM_STEPS = 32;', 'uniform float uKaopuShadowOnly;\nconst int NUM_STEPS = 32;'],
    ['float map(vec3 p) {\n  float d = rock(p) + fbm3(p*4.0,0.4,2.96) * DISPLACEMENT;', 'float wetRockMap(vec3 p) {return rock(p) + fbm3(p*4.0,0.4,2.96) * DISPLACEMENT;}\nfloat map(vec3 p) {\n  float d = wetRockMap(p);'],
    ['  d = boolUnion(d,plane(p,vec4(0.0,1.0,0.0,1.0)));\n  return d;\n}\n\nvec3 getNormal', '  if (uKaopuShadowOnly < .5) d = boolUnion(d,plane(p,vec4(0.0,1.0,0.0,1.0)));\n  return d;\n}\n\nvec3 getNormal'],
    ['  for(int i = 0; i < NUM_STEPS; i++) {\n    p = ori + dir * td.x;\n    td.y = map(p);\n    if(td.y < TRESHOLD) break;', '  for(int i = 0; i < 64; i++) {\n    if (uKaopuShadowOnly < .5 && i >= NUM_STEPS) break;\n    p = ori + dir * td.x;\n    td.y = uKaopuShadowOnly > .5 ? wetRockMap(p) : map(p);\n    if(td.y < TRESHOLD + (uKaopuShadowOnly > .5 ? .0007 : 0.)) break;'],
    ['    td.x += (td.y-TRESHOLD) * 0.9;','    td.x += (td.y-TRESHOLD) * 0.9;\n    if (uKaopuShadowOnly > .5 && td.x > 9.) break;'],
    ['float worldField(vec3 p){return min(surfaceField(p),p.y+.9);}', 'float worldField(vec3 p){return uKaopuShadowOnly > .5 ? surfaceField(p) : min(surfaceField(p),p.y+.9);}'],
    ['{vec2 td=spheretracing(ro,rd,p);return td.x;}', '{vec2 td=spheretracing(ro,rd,p);return uKaopuShadowOnly > .5 && td.y >= TRESHOLD + .0007 ? 99. : td.x;}'],
    ['void shadeWetAt(vec2 pixel){', `${softShadow}\nvoid shadeWetAt(vec2 pixel){`],
    [' if(t<3.5&&p.y>-.887){', ' bool hit = uKaopuShadowOnly > .5 ? t < 9. : t < 3.5 && p.y > -.887;\n if(hit){'],
    [' }else if(t<9.0){', ' }else if(uKaopuShadowOnly < .5 && t<9.0){'],
    [' if(uSharedRig==1&&!(t<3.5&&p.y>-.887))color=studioBackdrop(ro,rd);', ' if(uSharedRig==1 && !hit) color=studioBackdrop(ro,rd);\n if(uKaopuShadowOnly > .5 && !hit) color *= 1. - kaopuStudioMatte(ro,rd,-1.36,.95);']
  ];
  return edits.reduce((shader, [before, after]) => replaceOnce(shader, before, after, 'Wet Stone'), source);
}
