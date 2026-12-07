import { replaceOnce } from './source-patch.mjs';

// The inverse basis and construction seed are fixed by the selected student
// object. Presentation variants compose with the seeded basis in JavaScript.
const shapes = `uniform int uKaopuShapeVariant;
uniform int uKaopuObjectSeed;
uniform vec3 uKaopuSeedBasis0,uKaopuSeedBasis1,uKaopuSeedBasis2,uKaopuSeedDomain;
mat3 kaopuShapeInverse(){return mat3(uKaopuSeedBasis0,uKaopuSeedBasis1,uKaopuSeedBasis2);}
`;

export function patchShapeVariant(source, file) {
  if (file === 'wet-studio.frag') {
    source = replaceOnce(source, 'float rock(vec3 p) {', `${shapes}\nuniform vec4 uKaopuWetCuts[9];\nfloat rock(vec3 p) {\n  p=kaopuShapeInverse()*p;`, file);
    source = replaceOnce(source, 'float r = 2.5 + hash11(ii);', 'float r = 2.5 + hash11(ii) + uKaopuWetCuts[i].w;', file);
    return replaceOnce(source, 'vec3 v = normalize(hash31(ii) * 2.0 - 1.0);', 'vec3 v=normalize(hash31(ii)*2.0-1.0+uKaopuWetCuts[i].xyz);', file);
  }
  const iq = file === 'iq-studio.frag' || file === 'iq-study.frag';
  if (iq) {
    source = replaceOnce(source, 'vec3 world_to_object( in vec3 p, float time )', `${shapes}\nvec3 world_to_object( in vec3 p, float time )`, file);
    source = replaceOnce(source, '    return p;\n}\n\nconst float kBound', '    return kaopuShapeInverse()*p;\n}\n\nconst float kBound', file);
    source = replaceOnce(source, 'float activeBound(){return (uShapeSeed==0&&uNoiseSeed==0&&all(equal(uShapeScale,vec3(1.0)))&&uCutStrength==1.0)?kBound:1.15*max(uShapeScale.x,max(uShapeScale.y,uShapeScale.z));}', 'float activeBound(){return 1.50*max(uShapeScale.x,max(uShapeScale.y,uShapeScale.z));}', file);
    const planeSeed = 'if(uShapeSeed!=0)rp=vec3(1.4,-1.5,1.3)*sin(float(i)*vec3(63,103,4)+2.0+float(uShapeSeed)*vec3(.71,1.13,.39));';
    const newPlaneSeed = 'rp=vec3(1.4,-1.5,1.3)*sin(float(i)*vec3(63,103,4)+2.0+float(max(1,uKaopuObjectSeed+uShapeSeed)+13*uKaopuShapeVariant)*vec3(.71,1.13,.39));';
    source = source.replaceAll(planeSeed,newPlaneSeed);
    return source;
  }
  if (file === 'volcanic-studio.frag') {
    source = replaceOnce(source, 'vec2 map( in vec3 p )\n{', `${shapes}\nvec2 map( in vec3 p )\n{\n    p=kaopuShapeInverse()*p;`, file);
    source = replaceOnce(source, 'sdFbm( p+0.5, d )', 'sdFbm( p+0.5+uKaopuSeedDomain, d )', file);
    source = replaceOnce(source, '    return dt;\n}', '    dt.x*=.70;\n    return dt;\n}', file);
    const box = 'vec3(1.72,1.50,1.54)';
    return source.replaceAll('iBox( ro, rd, vec3(1.0) )',`iBox( ro, rd, ${box} )`)
      .replace('iBox(ro,rd,vec3(1.0+.18))',`iBox(ro,rd,(${box})+vec3(.18))`);
  }
  source = replaceOnce(source, 'vec4 map( in vec3 p )\n{', `${shapes}\nvec4 map( in vec3 p )\n{\n    p=kaopuShapeInverse()*p;`, file);
  source = replaceOnce(source, 'vec4 d1 = fbmd( p );', 'vec4 d1 = fbmd( p+uKaopuSeedDomain );', file);
  source = replaceOnce(source, '    return (d1.x>d2.x) ? d1 : d2;', `    vec4 nearest=(d1.x>d2.x)?d1:d2;
    nearest.x*=.70;nearest.yzw=normalize(transpose(kaopuShapeInverse())*nearest.yzw);
    return nearest;`, file);
  const box = 'vec3(2.50,2.12,2.21)';
  return replaceOnce(source,'iBox( ro, rd, vec3(1.5) )',`iBox( ro, rd, ${box} )`,file)
    .replace('iBox(ro,rd,vec3(1.5+.18))',`iBox(ro,rd,(${box})+vec3(.18))`);
}
