export const fireflyCount = 7;

const flyUniforms = Array.from({length:fireflyCount},(_,i)=>`uniform vec4 uKaopuFly${i};`).join('\n');
const flyLookup = Array.from({length:fireflyCount-1},(_,i)=>`if (i == ${i}) return uKaopuFly${i};`).join('\n  ');

export const mossGeometry = `
uniform float uKaopuFiberAmount, uKaopuFiberLength, uKaopuGlowRange;
${flyUniforms}

bool kaopuGrowing() {
  return uKaopuMossAmount > 0. && uKaopuFiberAmount > 0. && uKaopuFiberLength > 0.;
}

// Keep the closest exterior sample from the original primary ray. A rock miss can
// therefore still hit strands without introducing a second full rock traversal.
vec2 kaopuNearMoss;
void kaopuMossBegin() { kaopuNearMoss=vec2(-1.,1000.); }
void kaopuMossSample(float travel, float distanceToRock) {
  if (travel > 0. && distanceToRock >= 0. && distanceToRock < kaopuNearMoss.y) {
    kaopuNearMoss=vec2(travel,distanceToRock);
  }
}

float kaopuLength(float unitSize) {
  return unitSize * mix(.004,.057,uKaopuFiberLength);
}

vec3 kaopuCoatColor(vec3 p, vec3 n, float h, float random, float colony) {
  vec3 low=vec3(.017,.048,.008), tip=vec3(.18,.30,.054);
  float shade=.46+.54*max(dot(n,normalize(vec3(-.55,1.,.4))),0.);
  float warmth=.64+.36*random+.22*colony;
  return mix(low,tip,smoothstep(.04,1.,h)) * shade * warmth;
}

// Each selected world cell contains a rooted tapered cylinder. The rasterizer
// evaluates the distance between the viewing ray and the 3-D stem centerline.
// Depth clipping makes a fiber participate at silhouettes and in front of stone.
vec4 kaopuStrands(vec3 ro, vec3 rd, float rockDepth, vec3 point, vec3 normal,
                  float unitSize, inout float layerDepth) {
  float size=kaopuLength(unitSize);
  vec3 n=normalize(normal);
  vec3 axes=abs(n);
  vec3 xAxis, yAxis, upAxis;
  if (axes.y>=max(axes.x,axes.z)) {
    xAxis=vec3(1,0,0); yAxis=vec3(0,0,1); upAxis=vec3(0,1,0);
  } else if (axes.x>=axes.z) {
    xAxis=vec3(0,1,0); yAxis=vec3(0,0,1); upAxis=vec3(1,0,0);
  } else {
    xAxis=vec3(1,0,0); yAxis=vec3(0,1,0); upAxis=vec3(0,0,1);
  }
  vec3 growth=normalize(n+upAxis*sign(dot(n,upAxis))*.29);
  float nUp=dot(n,upAxis);
  vec2 anchor=vec2(dot(point,xAxis),dot(point,yAxis));
  float at=dot(point-ro,rd);
  float facing=clamp(dot(-rd,n),.10,1.);
  float band=min(size*3.15,size/facing);
  float nearest=min(layerDepth,rockDepth);
  float pitch=.0155*unitSize;
  float radius=.00132*unitSize;
  float aa=max(radius*.32,.65*studioFootprint(point));
  vec2 previousCell=vec2(-100000.);
  vec4 result=vec4(0.);
  float seedLayer=dot(upAxis,vec3(11.3,26.7,49.1));
  for (int entry=0;entry<8;entry++) {
    float travel=at + band*(.20-float(entry)*.165);
    vec3 q=ro+travel*rd;
    vec2 cell=floor(vec2(dot(q,xAxis),dot(q,yAxis))/pitch);
    if (all(equal(cell,previousCell))) continue;
    previousCell=cell;
    vec3 id=vec3(cell,seedLayer+sign(nUp)*2.);
    float rnd=kaopuMossHash(id);
    vec2 jitter=vec2(kaopuMossHash(id+4.3),kaopuMossHash(id+11.9));
    vec2 grid=(cell+.14+.72*jitter)*pitch;
    vec2 delta=grid-anchor;
    vec3 planar=delta.x*xAxis+delta.y*yAxis;
    vec3 root=point+planar-upAxis*dot(n,planar)/nUp;
    float colony=kaopuMossNoise(root*18./unitSize+1.3*kaopuMossNoise(root*6./unitSize));
    float leafy=kaopuMossCoverage(kaopuMossFields(root),n);
    float density=leafy*uKaopuFiberAmount*smoothstep(.16,.62,colony)*.98;
    if (rnd>=density) continue;
    float height=size*mix(.42,1.35,kaopuMossHash(id+28.2));
    vec3 tangent=normalize(planar-dot(planar,n)*n + .00001*xAxis);
    vec3 top=root + height*(growth + tangent*(jitter.x-.36)*.52);
    vec3 axis=top-root;
    vec3 rel=ro-root;
    float alongRay=dot(rd,axis);
    float axial=max(1.e-8,dot(axis,axis)-alongRay*alongRay);
    float h=clamp((dot(rel,axis)-dot(rel,rd)*alongRay)/axial,0.,1.);
    vec3 stem=root+h*axis;
    float depth=dot(stem-ro,rd);
    if (depth<=0. || depth>=nearest+aa*.45) continue;
    float d=length(stem-ro-depth*rd);
    float taper=radius*mix(1.35,.38,h)*mix(.75,1.4,jitter.y);
    float opacity=(1.-smoothstep(max(0.,taper-aa),taper+aa,d));
    opacity *= min(1.,taper/max(taper,aa*.61));
    if (opacity<=.005) continue;
    result=vec4(kaopuCoatColor(root,n,h,rnd,colony),opacity);
    nearest=depth;
  }
  if (result.a>.08) layerDepth=nearest;
  return result;
}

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
  for (int i=0;i<${fireflyCount};i++) {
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
  for (int i=0;i<${fireflyCount};i++) {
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
