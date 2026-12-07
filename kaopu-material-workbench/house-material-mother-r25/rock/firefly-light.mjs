export const fireflyCount = 7;

const flyUniforms = Array.from({length:fireflyCount},(_,i)=>`uniform vec4 uKaopuFly${i};`).join('\n');
const flyLookup = Array.from({length:fireflyCount-1},(_,i)=>`if (i == ${i}) return uKaopuFly${i};`).join('\n  ');

export const fireflyUniforms = `
uniform float uKaopuGlowRange;
uniform int uKaopuGlowCount;
${flyUniforms}
`;

export const fireflyLight = `
vec4 kaopuFly(int i) {
  ${flyLookup}
  return uKaopuFly${fireflyCount-1};
}

vec3 kaopuEmission(int i) {
  float hue=fract(float(i)*.36);
  return mix(vec3(.46,.96,.16),vec3(.98,.73,.22),hue);
}

vec3 kaopuLanterns(vec3 p, vec3 n, vec3 v, vec3 base, float roughness, vec3 scale, vec3 center) {
  vec3 reflected=vec3(0.);
  float unitSize=max(.64,(scale.x+scale.y+scale.z)/3.);
  float spread=mix(.16,.61,uKaopuGlowRange)*unitSize;
  float outer=spread*spread;
  for (int i=0;i<uKaopuGlowCount;i++) {
    vec4 lightPoint=kaopuFly(i);
    vec3 delta=center+scale*lightPoint.xyz-p;
    float distance2=dot(delta,delta);
    if (distance2>=outer) continue;
    vec3 light=delta*inversesqrt(max(.000001,distance2));
    float normalLit=max(dot(n,light),0.);
    float nearFraction=distance2/outer;
    float feather=1.-nearFraction;
    float falloff=feather*feather/(.075+nearFraction);
    float spec=pow(max(dot(n,normalize(light+v)),0.),mix(52.,8.,clamp(roughness,0.,1.)));
    reflected+=kaopuEmission(i)*(base+.065*spec)*normalLit*falloff*lightPoint.w;
  }
  return reflected*uKaopuGlowAmount*.77;
}

vec3 kaopuFireflies(vec3 ro, vec3 rd, float depth, vec3 scale, vec3 center) {
  vec3 color=vec3(0.);
  float unitSize=max(.72,(scale.x+scale.y+scale.z)/3.);
  for (int i=0;i<uKaopuGlowCount;i++) {
    vec4 lightPoint=kaopuFly(i);
    vec3 point=center+scale*lightPoint.xyz;
    vec3 offset=point-ro;
    float travel=dot(offset,rd);
    if (travel<=0. || travel>=depth) continue;
    vec3 crossOffset=offset-rd*travel;
    float d2=dot(crossOffset,crossOffset);
    float vignette=.051*unitSize;
    if (d2>vignette*vignette) continue;
    float core=max(.0055*unitSize,studioFootprint(point)*1.1);
    float halo=.021*unitSize;
    float head=exp(-2.8*d2/(core*core));
    float scatter=.20*exp(-2.25*d2/(halo*halo))*(1.-smoothstep(.62,1.,d2/(vignette*vignette)));
    color += kaopuEmission(i)*lightPoint.w*(head*3.5+scatter);
  }
  return color*uKaopuGlowAmount;
}
`;
