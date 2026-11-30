export const fireflyCount = 7;

const flyUniforms = Array.from({length:fireflyCount},(_,i)=>`uniform vec4 uKaopuFly${i};`).join('\n');
const flyLookup = Array.from({length:fireflyCount-1},(_,i)=>`if (i == ${i}) return uKaopuFly${i};`).join('\n  ');

export const mossGeometry = `
uniform float uKaopuFiberAmount, uKaopuFiberLength, uKaopuGlowRange;
uniform vec3 uKaopuTuftBudgets;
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
  return unitSize * mix(.004,.039,uKaopuFiberLength);
}

float kaopuMossRootField(vec3 point);

void kaopuMossAccept(inout vec4 coat, inout float nearest, vec3 pigment,
                     float depth, float coverage) {
  if (coverage>0.004 && depth>0. && depth<nearest) {
    coat=vec4(pigment,coverage);
    nearest=depth;
  }
}

vec3 kaopuLeafColor(vec3 face, float along, float edge, float age, float colony) {
  vec3 rhizoid=vec3(.031,.027,.012);
  vec3 mature=mix(vec3(.026,.046,.017),vec3(.056,.074,.024),colony);
  vec3 fresh=mix(vec3(.085,.117,.034),vec3(.135,.153,.053),age);
  vec3 pigment=mix(rhizoid,mix(mature,fresh,smoothstep(.28,1.,along)),smoothstep(.04,.57,along));
  const vec3 key=vec3(-.423,.846,.325);
  float lamp=.49+.45*max(dot(face,key),0.)+.14*abs(dot(face,key));
  return pigment*lamp*mix(1.13,.74,edge);
}

void kaopuMossStem(vec3 ro, vec3 rd, vec3 a, vec3 b, float radius, float pixel,
                   inout vec4 coat, inout float nearest) {
  vec3 axis=b-a, relative=ro-a;
  float parallel=dot(rd,axis);
  float denom=max(1.e-9,dot(axis,axis)-parallel*parallel);
  float u=clamp((dot(relative,axis)-dot(relative,rd)*parallel)/denom,0.,1.);
  vec3 head=a+u*axis-ro;
  float depth=dot(head,rd);
  if (depth<=0. || depth>=nearest) return;
  float d=length(head-depth*rd);
  float width=radius*mix(1.25,.40,u);
  float aa=max(.00012,min(width*.8,pixel*.46));
  float opacity=1.-smoothstep(max(0.,width-aa),width+aa,d);
  vec3 pigment=mix(vec3(.033,.023,.009),vec3(.054,.071,.020),u);
  kaopuMossAccept(coat,nearest,pigment,depth,opacity);
}

// The two planes share a central keel. The cross section tapers to a point at
// both ends, so grazing rays can see actual leaf tips beyond the stone.
void kaopuMossBlade(vec3 ro, vec3 rd, vec3 base, vec3 tip, vec3 across, float width,
                    float pixel, float freshness, float colony, float rootShade,
                    inout vec4 coat, inout float nearest) {
  vec3 axis=tip-base;
  float len2=dot(axis,axis);
  vec3 face=normalize(cross(axis,across));
  for (int side=0;side<int(uKaopuTuftBudgets.z);side++) {
    float signOfSide=side==0 ? -1. : 1.;
    vec3 slope=across-.34*signOfSide*face;
    vec3 leafNormal=normalize(cross(axis,slope));
    float slopeDot=dot(rd,leafNormal);
    if (abs(slopeDot)<.0002) continue;
    float depth=dot(base-ro,leafNormal)/slopeDot;
    if (depth<=0. || depth>=nearest) continue;
    vec3 local=ro+rd*depth-base;
    float u=dot(local,axis)/len2;
    if (u<=0. || u>=1.) continue;
    float v=dot(local,across)*signOfSide;
    if (v<0.) continue;
    float profile=4.*u*(1.-u)*(1.16-.48*u);
    float margin=width*profile;
    float aa=max(.0001,min(pixel*.27,width*.23));
    float opacity=1.-smoothstep(margin-aa,margin+aa,v);
    float age=mix(freshness*.48,freshness,u);
    vec3 color=kaopuLeafColor(leafNormal,u,clamp(v/max(.0001,margin),0.,1.),age,colony);
    kaopuMossAccept(coat,nearest,color*rootShade,depth,opacity);
  }
}

void kaopuMossShoot(vec3 ro, vec3 rd, vec3 root, vec3 n, vec3 flow, float height,
                    float bias, float unitSize, float pixel, float seed, float colony,
                    inout vec4 coat, inout float nearest) {
  vec3 binormal=normalize(cross(n,flow));
  vec3 run=normalize(flow+binormal*bias);
  vec3 crossRun=normalize(cross(n,run));
  vec3 node=root+height*(.44*n+.10*run);
  vec3 crown=root+height*(n+(.20+.19*seed)*run);
  kaopuMossStem(ro,rd,root,node,.00110*unitSize,pixel,coat,nearest);
  kaopuMossStem(ro,rd,node,crown,.00075*unitSize,pixel,coat,nearest);
  // A small fan of staggered, upward-pointing blades evokes the lanceolate
  // spiral tips of the garden sprouts without costing a full meshlet per ray.
  for (int leaf=0;leaf<int(uKaopuTuftBudgets.y);leaf++) {
    float level=float(leaf);
    float t=.18+level*.30;
    float handedness=(leaf==1 ? -1. : 1.)*(bias<0. ? -1. : 1.);
    vec3 branch=normalize(run*(.64-.18*level)+handedness*crossRun*(.88-.17*level));
    vec3 base=t<.44 ? mix(root,node,t/.44) : mix(node,crown,(t-.44)/.56);
    vec3 tip=base+height*(branch*(.59-.087*level)+n*(.34+.05*level));
    vec3 across=normalize(cross(n,branch));
    float width=height*(.159-.021*level)*mix(.82,1.22,seed);
    float rootShade=.62+.15*level;
    kaopuMossBlade(ro,rd,base,tip,across,width,pixel,seed,colony,rootShade,coat,nearest);
  }
}

vec3 kaopuMossFlow(vec3 root, vec3 tangent, vec3 bitangent, float unitSize, float random) {
  vec3 drift=vec3(.73,.37,-.42)
    +.88*vec3(kaopuMossNoise(root*8./unitSize),kaopuMossNoise(root*7./unitSize+5.43),kaopuMossNoise(root*8./unitSize+13.51));
  vec2 v=vec2(dot(drift,tangent),dot(drift,bitangent));
  v+=.27*vec2(random,1.-random)-.13;
  return normalize(v.x*tangent+v.y*bitangent+.0001*tangent);
}

// Overlapping rounded lobes form the compact moss mat at the foot of a tuft.
// They are partly buried in stone. Their depth and normals participate before
// the shoot fan, giving the planted layer a continuous raking-light silhouette.
void kaopuMossCushion(vec3 ro, vec3 rd, vec3 root, vec3 n, vec3 flow,
                     float width, float height, float colony, float seed, float pixel,
                     inout vec4 coat, inout float nearest) {
  vec3 side=normalize(cross(n,flow));
  for (int blob=0;blob<int(uKaopuTuftBudgets.z);blob++) {
    float partner=float(blob);
    vec3 center=root + partner*width*(.41*flow+(.32-seed*.64)*side) - n*height*.21;
    vec3 size=vec3(width*mix(1.,.68,partner),width*mix(.68,.81,seed),height*mix(1.,.73,partner));
    vec3 origin=ro-center;
    vec3 start=vec3(dot(origin,flow),dot(origin,side),dot(origin,n))/size;
    vec3 direction=vec3(dot(rd,flow),dot(rd,side),dot(rd,n))/size;
    float a=dot(direction,direction), b=dot(start,direction);
    float discriminant=b*b-a*(dot(start,start)-1.);
    if (discriminant<=0.) continue;
    float depth=(-b-sqrt(discriminant))/a;
    if (depth<=0. || depth>=nearest) continue;
    vec3 local=start+depth*direction;
    if (local.z<.07) continue;
    vec3 q=local/size;
    vec3 face=normalize(q.x*flow+q.y*side+q.z*n);
    vec3 moss= mix(vec3(.035,.043,.012),vec3(.059,.071,.022),clamp(colony*.70+seed*.19,0.,1.));
    float form=.62+.37*max(0.,dot(face,vec3(-.423,.846,.325)));
    float rootShade=mix(.73,1.15,smoothstep(.05,.85,local.z));
    float grain=kaopuMossNoise((ro+depth*rd)*112.);
    float acoverage=smoothstep(0.,clamp(pixel*sqrt(a)*.42,.018,.30),sqrt(discriminant/a));
    kaopuMossAccept(coat,nearest,moss*form*rootShade*mix(.78,1.24,grain),depth,acoverage*.9);
  }
}

// Intersect seeded tufts in a thin shell around the continuous stone. A tuft
// starts on the native rock field even when the primary ray misses the rock.
vec4 kaopuStrands(vec3 ro, vec3 rd, float rockDepth, vec3 point, vec3 normal,
                  float unitSize, inout float layerDepth) {
  float size=kaopuLength(unitSize);
  vec3 n=normalize(normal), axes=abs(n);
  vec3 xAxis, yAxis, upAxis;
  if (axes.y>=max(axes.x,axes.z)) {
    xAxis=vec3(1,0,0); yAxis=vec3(0,0,1); upAxis=vec3(0,1,0);
  } else if (axes.x>=axes.z) {
    xAxis=vec3(0,1,0); yAxis=vec3(0,0,1); upAxis=vec3(1,0,0);
  } else {
    xAxis=vec3(1,0,0); yAxis=vec3(0,1,0); upAxis=vec3(0,0,1);
  }
  vec3 tx=normalize(xAxis-n*dot(n,xAxis));
  vec3 ty=normalize(cross(n,tx));
  float nUp=dot(n,upAxis);
  vec2 anchor=vec2(dot(point,xAxis),dot(point,yAxis));
  float at=dot(point-ro,rd);
  float facing=clamp(dot(-rd,n),.11,1.);
  float zone=min(size*3.9,size/facing);
  float nearest=min(layerDepth,rockDepth);
  float pitch=.024*unitSize;
  float pixel=studioFootprint(point);
  vec3 fields=kaopuMossFields(point);
  float coverage=kaopuMossCoverage(fields,n);
  if (coverage<.021) return vec4(0.);
  vec2 previous=vec2(-100000.);
  vec4 coat=vec4(0.);
  float seedLayer=dot(upAxis,vec3(11.3,26.7,49.1))+sign(nUp)*2.;
  for (int entry=0;entry<int(uKaopuTuftBudgets.x);entry++) {
    float sampleIndex=entry>=4 ? 1. : float(entry);
    float travel=at+zone*(.10-sampleIndex*.32);
    vec3 q=ro+travel*rd;
    vec2 probe=vec2(dot(q,xAxis),dot(q,yAxis))/pitch;
    vec2 toward=sign(fract(probe)-.5);
    if (entry==4) probe+=vec2(toward.x,0.);
    if (entry==5) probe+=vec2(0.,toward.y);
    if (entry==6) probe+=toward;
    vec2 cell=floor(probe);
    if (all(equal(cell,previous))) continue;
    previous=cell;
    vec3 id=vec3(cell,seedLayer);
    vec2 jitter=vec2(kaopuMossHash(id+4.3),kaopuMossHash(id+11.9));
    float random=kaopuMossHash(id);
    if (random>=uKaopuFiberAmount*min(1.,.14+.93*coverage)) continue;
    vec2 delta=(cell+.23+.54*jitter)*pitch-anchor;
    vec3 planar=delta.x*xAxis+delta.y*yAxis;
    vec3 root=point+planar-upAxis*dot(n,planar)/nUp;
    float height=size*mix(.62,1.42,jitter.x);
    vec3 center=root+n*height*.63-ro;
    float centerDepth=dot(center,rd);
    float envelope=height*.89+.0015*unitSize;
    vec3 crossOffset=center-rd*centerDepth;
    if (dot(crossOffset,crossOffset)>envelope*envelope || centerDepth-envelope>=nearest) continue;
    float support=kaopuMossRootField(root);
    if (abs(support)>size*.92) continue;
    float derivativeStep=.004*unitSize;
    float slope=(kaopuMossRootField(root+upAxis*derivativeStep)-support)/derivativeStep;
    if (slope*nUp<.12) slope=nUp;
    float correction=support/slope;
    if (abs(correction)>size) continue;
    // Preserve both planar coordinates while finding the surface height. All
    // rays which see the cell converge on the same seeded root and leaf tips.
    root-=upAxis*correction;
    float colony=kaopuMossNoise(root*15./unitSize+fields.x*2.1);
    if (colony<.24+.13*random) continue;
    height*=.68+.52*colony;
    vec3 flow=kaopuMossFlow(root,tx,ty,unitSize,jitter.x);
    vec3 side=normalize(cross(n,flow));
    vec3 growth=normalize(n*.64+sign(nUp)*upAxis*.36);
    flow=normalize(flow-growth*dot(flow,growth));
    float padWidth=pitch*mix(.47,.76,mix(colony,coverage,.57));
    float padHeight=max(.0016*unitSize,height*(.26+.08*jitter.y));
    kaopuMossCushion(ro,rd,root,growth,flow,padWidth,padHeight,colony,jitter.x,pixel,coat,nearest);
    int shoots=random<coverage*.69 && uKaopuFiberAmount>.34 ? 2 : 1;
    for (int shoot=0;shoot<shoots;shoot++) {
      float companion=float(shoot);
      vec3 nest=root+companion*.0022*unitSize*side*sign(jitter.y-.5);
      float shootHeight=height*mix(1.,.66+.16*jitter.y,companion);
      float shootBias=mix((jitter.y-.5)*.63,(.62-jitter.x)*1.5,companion);
      float shootSeed=mix(jitter.y,.44+.45*jitter.x,companion);
      kaopuMossShoot(ro,rd,nest,growth,flow,shootHeight,shootBias,unitSize,pixel,shootSeed,colony,coat,nearest);
    }
  }
  if (coat.a>.12) layerDepth=nearest;
  return coat;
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
