import { replaceOnce } from './source-patch.mjs';

// Inverse affine maps for two independently proportioned student shapes.
// Apply the transpose to the analytic gradient so that its normal remains valid.
const shapes = `uniform int uKaopuShapeVariant;
mat3 kaopuShapeInverse(){
    if(uKaopuShapeVariant==1)return mat3(.90,.13,.03,-.23,1.09,.16,.05,-.08,1.07);
    return mat3(.82,-.12,.06,.13,1.30,-.09,-.07,.10,1.00);
}
`;

export function patchShapeVariant(source, file) {
  if (file === 'wet-studio.frag') {
    return replaceOnce(source, 'float rock(vec3 p) {', `${shapes}\nfloat rock(vec3 p) {\n  if(uKaopuShapeVariant!=0)p=kaopuShapeInverse()*p;`, file);
  }
  const iq = file === 'iq-studio.frag' || file === 'iq-study.frag';
  if (iq) {
    source = replaceOnce(source, 'vec3 world_to_object( in vec3 p, float time )', `${shapes}\nvec3 world_to_object( in vec3 p, float time )`, file);
    source = replaceOnce(source, '    return p;\n}\n\nconst float kBound', '    return uKaopuShapeVariant==0?p:kaopuShapeInverse()*p;\n}\n\nconst float kBound', file);
    source = replaceOnce(source, 'float activeBound(){return ', 'float activeBound(){if(uKaopuShapeVariant!=0)return 1.25*max(uShapeScale.x,max(uShapeScale.y,uShapeScale.z));return ', file);
    const planeSeed = 'if(uShapeSeed!=0)rp=vec3(1.4,-1.5,1.3)*sin(float(i)*vec3(63,103,4)+2.0+float(uShapeSeed)*vec3(.71,1.13,.39));';
    const newPlaneSeed = 'if(uShapeSeed!=0 || uKaopuShapeVariant!=0)rp=vec3(1.4,-1.5,1.3)*sin(float(i)*vec3(63,103,4)+2.0+float(uShapeSeed+13*uKaopuShapeVariant)*vec3(.71,1.13,.39));';
    source = source.replaceAll(planeSeed,newPlaneSeed);
    return source;
  }
  if (file === 'volcanic-studio.frag') {
    source = replaceOnce(source, 'vec2 map( in vec3 p )\n{', `${shapes}\nvec2 map( in vec3 p )\n{\n    if(uKaopuShapeVariant!=0)p=kaopuShapeInverse()*p;`, file);
    source = replaceOnce(source, '    return dt;\n}', '    if(uKaopuShapeVariant!=0)dt.x*=.75;\n    return dt;\n}', file);
    const box = 'uKaopuShapeVariant==0?vec3(1.0):vec3(1.45,1.2,1.30)';
    return replaceOnce(source,'iBox( ro, rd, vec3(1.0) )',`iBox( ro, rd, ${box} )`,file)
      .replace('iBox(ro,rd,vec3(1.0+.18))',`iBox(ro,rd,(${box})+vec3(.18))`);
  }
  source = replaceOnce(source, 'vec4 map( in vec3 p )\n{', `${shapes}\nvec4 map( in vec3 p )\n{\n    if(uKaopuShapeVariant!=0)p=kaopuShapeInverse()*p;`, file);
  source = replaceOnce(source, '    return (d1.x>d2.x) ? d1 : d2;', `    vec4 nearest=(d1.x>d2.x)?d1:d2;
    if(uKaopuShapeVariant!=0){nearest.x*=.75;nearest.yzw=normalize(transpose(kaopuShapeInverse())*nearest.yzw);}
    return nearest;`, file);
  const box = 'uKaopuShapeVariant==0?vec3(1.5):vec3(2.2,1.8,1.95)';
  return replaceOnce(source,'iBox( ro, rd, vec3(1.5) )',`iBox( ro, rd, ${box} )`,file)
    .replace('iBox(ro,rd,vec3(1.5+.18))',`iBox(ro,rd,(${box})+vec3(.18))`);
}
