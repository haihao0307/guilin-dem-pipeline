import { replaceOnce } from './source-patch.mjs';

export const softShadow = `float kaopuStudioMatte(vec3 ro, vec3 rd, float planeY, float width) {
 if (rd.y >= -.0001 || ro.y <= planeY) return 0.;
 float travel = (planeY - ro.y) / rd.y;
 vec2 offset = ((ro + travel * rd).xz - vec2(.03, -.05)) / width;
 float distanceSquared = dot(offset, offset);
 float matte = .32 * exp(-distanceSquared * 3.9) + .13 * exp(-distanceSquared * 11.);
 return matte * smoothstep(.015, .16, -rd.y);
}
`;

export function patchRockShadow(source, file) {
  if (file === 'iq-studio.frag' || file === 'iq-study.frag') {
    source = replaceOnce(source, 'vec3 render( in vec2 p, in float time, in float dof_dis )', `uniform float uKaopuShadowOnly;\n${softShadow}\nvec3 render( in vec2 p, in float time, in float dof_dis )`, file);
    return replaceOnce(source, '    // gain\n    col = col*1.2/(1.0+col);', '    if (res.x < 0. && uKaopuShadowOnly > .5) col *= 1. - kaopuStudioMatte(ro, rd, -.91 * uShapeScale.y, .82 * max(uShapeScale.x, uShapeScale.z));\n\n    // gain\n    col = col*1.2/(1.0+col);', file);
  }

  const planeY = file === 'volcanic-studio.frag' ? '-2.10' : '-4.05';
  const width = file === 'volcanic-studio.frag' ? '1.17' : '2.0';
  source = replaceOnce(source, 'vec3 studioPixel(vec2 px)', `uniform float uKaopuShadowOnly;\n${softShadow}\nvec3 studioPixel(vec2 px)`, file);
  return replaceOnce(source, 'color=studioShade(m,pos,nor,-rd);}return pow', `color=studioShade(m,pos,nor,-rd);}\nelse if(uKaopuShadowOnly > .5) color *= 1. - kaopuStudioMatte(ro, rd, ${planeY}, ${width});\nreturn pow`, file);
}
