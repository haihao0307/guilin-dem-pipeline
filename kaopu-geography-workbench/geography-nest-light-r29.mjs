const header=`#version 300 es
precision highp float;
`;
const inputs=`
uniform mat4 viewProjection;
uniform mat4 sunProjection;
uniform float worldTime;
uniform float winter;
uniform vec3 sunDirection;
`;
const vary=`
vec3 positionWorld;
vec3 normalWorld;
vec2 surfaceCoord;
vec2 materialId;
`;
const simpleNoise=`
float forestHash(vec3 p) {
  p=fract(p*vec3(.1187,.1357,.1139));
  p+=dot(p,p.yzx+19.37);
  return fract((p.x+p.z)*p.y);
}
float forestNoise(vec3 p) {
  vec3 c=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  vec4 a=vec4(forestHash(c),forestHash(c+vec3(1,0,0)),forestHash(c+vec3(0,1,0)),forestHash(c+vec3(1,1,0)));
  vec4 b=vec4(forestHash(c+vec3(0,0,1)),forestHash(c+vec3(1,0,1)),forestHash(c+vec3(0,1,1)),forestHash(c+1.));
  vec4 h=mix(a,b,f.z);
  return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y);
}
`;
const sunSampling=`
uniform sampler2D shadowMap;
uniform sampler2D leafMap;
uniform float shadowTexel;
float sampleTransmission(vec3 p,float bias,vec2 offset,float absorption) {
  vec4 clip=sunProjection*vec4(p,1.);
  vec3 v=clip.xyz/clip.w*.5+.5;
  if(any(lessThanEqual(v,vec3(0)))||any(greaterThanEqual(v,vec3(1)))) return 1.;
  vec2 at=v.xy+offset*shadowTexel;
  if(v.z-bias>texture(shadowMap,at).r) return .0;
  vec2 wind=.0018*vec2(sin(worldTime*.94+v.y*21.7),cos(worldTime*.71+v.x*32.));
  vec4 layers=texture(leafMap,at-wind);
  float reach=max(0.,(v.z-.166-bias)*5.85);
  vec4 path=clamp(vec4(reach)-vec4(0.,1.,2.,3.),0.,1.);
  return exp(-absorption*dot(layers,path));
}
float sampleShadow(vec3 p,float bias,vec2 offset) {
  return sampleTransmission(p,bias,offset,5.8);
}
`;
const bladeEdge=`
float cuticle(float along,float seed) {
  float rail=sin(6.283*(along*9.4+seed*.8));
  return .966-.081*pow(.5+.5*rail,1.96);
}
`;

export const forestSolidVertex=header+inputs+vary.replaceAll(/\b(vec[23]) /g,'out $1 ')+`
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec2 uv;
layout(location=3) in vec2 part;
uniform mat3 modelAxes;
uniform vec3 birdPosition;
uniform vec4 wingBeat;
uniform int bird;
vec3 birdFlex(vec3 p) {
  float span=max(0.,abs(p.x)-.13);
  float arm=clamp(span/2.25,0.,1.);
  float upper=mix(wingBeat.x,wingBeat.y,smoothstep(.04,.38,arm));
  float lower=mix(wingBeat.z,wingBeat.w,smoothstep(.65,.98,arm));
  float angle=mix(upper,lower,smoothstep(.33,.77,arm))-.137*arm;
  float height=p.y*cos(angle)+span*sin(angle);
  float width=span*cos(angle)-p.y*sin(angle);
  return vec3(sign(p.x)*(.13+width),height,p.z+wingBeat.z*arm*arm*.15);
}
void main() {
  vec3 local=position,n=normal;
  if(bird==1 && (part.x==3. || part.x==4. || part.x==6.)) {
    vec3 displaced=birdFlex(position);
    vec3 dx=birdFlex(position+vec3(.003,0,0))-displaced;
    n=normalize(vec3(n.x+dx.y*100.*sign(n.y),n.y,n.z));
    local=displaced;
  }
  positionWorld=modelAxes*local+birdPosition;
  vec3 axesSquared=vec3(dot(modelAxes[0],modelAxes[0]),dot(modelAxes[1],modelAxes[1]),dot(modelAxes[2],modelAxes[2]));
  normalWorld=normalize(modelAxes*(n/axesSquared));
  surfaceCoord=uv;
  materialId=part;
  gl_Position=viewProjection*vec4(positionWorld,1.);
}
`;

export const forestLeafVertex=header+inputs+vary.replaceAll(/\b(vec[23]) /g,'out $1 ')+`
layout(location=0) in vec2 blade;
layout(location=1) in vec3 anchor;
layout(location=2) in vec3 axis;
layout(location=3) in vec3 lateral;
layout(location=4) in vec3 variation;
void main() {
  float along=blade.y;
  vec3 baseNormal=normalize(cross(lateral,axis));
  float width=pow(max(.0,sin(3.14159265*along)),.82);
  width*=.92+.08*cos(13.5*along+variation.x*2.);
  vec3 stem=anchor+axis*along;
  float wind=sin(worldTime*1.32+.44*anchor.x+.91*anchor.z)
       +.45*sin(worldTime*2.16+.83*anchor.y+variation.x*5.);
  float flex=sin(along*2.57)*(.07+.05*wind);
  positionWorld=stem+lateral*blade.x*width
    +baseNormal*length(axis)*(flex+.135*abs(blade.x)*width
      +.015*cos(17.*along+6.*abs(blade.x)+variation.x*3.)*abs(blade.x));
  positionWorld+=vec3(.045,.010,.026)*wind*along;
  normalWorld=normalize(baseNormal-.29*blade.x*normalize(lateral)-.23*cos(along*2.57)*normalize(axis));
  surfaceCoord=blade;
  materialId=variation.xy;
  bool fallen=variation.y<winter*.82;
  gl_Position=fallen?vec4(2.,2.,2.,1.):viewProjection*vec4(positionWorld,1.);
}
`;

export const depthOnly=header+`
void main(){}
`;

export const leafExtinction=header+inputs+vary.replaceAll(/\b(vec[23]) /g,'in $1 ')+bladeEdge+`
out vec4 opacity;
void main() {
  if(abs(surfaceCoord.x)>cuticle(surfaceCoord.y,materialId.x)) discard;
  float angle=.35+.65*abs(dot(normalize(normalWorld),sunDirection));
  float optical=.076*mix(.76,1.20,materialId.x)*angle;
  int layer=int(clamp(floor((gl_FragCoord.z-.166)*5.85),0.,3.));
  vec4 bands=vec4(0);
  bands[layer]=optical;
  opacity=bands;
}
`;

const lighting=header+inputs+vary.replaceAll(/\b(vec[23]) /g,'in $1 ')+simpleNoise+sunSampling+`
uniform vec3 cameraEye;
uniform float autumn;
out vec4 result;
vec3 storeRadiance(vec3 lit) {
  lit=max(vec3(0),lit);
  return lit/(1.+lit);
}
float surfaceShadow(vec3 p,vec3 n,float lam) {
  p+=n*.033;
  float bias=mix(.0012,.00036,lam);
  return .25*(sampleShadow(p,bias,vec2(-.76,-.44))+sampleShadow(p,bias,vec2(.88,-.52))
      +sampleShadow(p,bias,vec2(-.50,.90))+sampleShadow(p,bias,vec2(.66,.73)));
}
`;

export const forestSolidFragment=lighting+`
void main() {
  vec3 p=positionWorld;
  vec3 n=normalize(normalWorld);
  vec3 view=normalize(cameraEye-p);
  float lam=max(0.,dot(n,sunDirection));
  float shade=surfaceShadow(p,n,lam);
  float sky=.4+.6*smoothstep(-.21,.82,n.y);
  float distanceFog=1.-exp(-length(cameraEye-p)*.017);
  vec3 lit;
  if(materialId.x<.5) {
    float seed=materialId.y*13.7;
    float grain=forestNoise(p*vec3(9.6,3.9,9.6)+seed);
    float broad=forestNoise(p*vec3(.90,2.76,.91)+7.4);
    float lenticel=forestNoise(vec3(p.x*17.3,p.y*12.3,p.z*17.3)+seed);
    float scar=smoothstep(.57,.72,forestNoise(p*vec3(2.1,8.6,2.1)+8.9));
    vec3 bark=mix(vec3(.031,.043,.045),vec3(.101,.124,.118),smoothstep(.21,.78,.49*grain+.51*broad));
    vec2 pores=vec2(p.x*13.+p.z*9.,p.y*38.);
    float striation=forestNoise(vec3(pores*vec2(1.,.22),seed+1.8));
    float ridge=forestNoise(vec3(pores*vec2(.62,1.25)+vec2(striation*2.,0),seed));
    float detailFade=1.-smoothstep(.023,.105,max(length(dFdx(p)),length(dFdy(p))));
    float crease=smoothstep(.60,.83,ridge)*smoothstep(.44,.71,striation);
    float lichen=smoothstep(.56,.75,forestNoise(p*vec3(3.8,4.9,3.8)+2.9))
        *(1.-.48*lenticel);
    bark=mix(bark,bark*vec3(1.22,1.16,1.02),lichen*.46);
    bark*=mix(.80,1.15,lenticel)*(1.-scar*.34)*(1.-.35*crease*detailFade);
    float moss=smoothstep(.38,.78,broad)*(1.-smoothstep(6.,11.,p.y));
    bark=mix(bark,vec3(.054,.067,.030),moss*.41);
    lit=bark*(vec3(.22,.53,.63)*(.66+.34*sky)+vec3(2.52,1.87,.99)*shade*lam);
    lit*=.82+.18*smoothstep(.04,4.9,p.y);
  } else if(materialId.x<1.5) {
    float f=forestNoise(p*3.4)*.65+forestNoise(p*14.4)*.35;
    vec3 soil=mix(vec3(.017,.021,.010),vec3(.116,.098,.037),f);
    soil=mix(soil,vec3(.245,.284,.287),winter*smoothstep(.39,.68,f));
    lit=soil*(vec3(.27,.43,.49)+vec3(1.32,1.06,.68)*shade*lam);
  } else {
    float skin=forestNoise(p*14.7+materialId.y*17.0);
    float stripe=.48+.52*cos((surfaceCoord.y*6.6+.11*skin+.56*materialId.y)*6.283);
    float vane=.88+.12*cos((surfaceCoord.y*45.+.53*abs(surfaceCoord.x-.5))*6.283);
    float tip=smoothstep(.73,1.0,surfaceCoord.y);
    float overlap=smoothstep(.047,.21,min(surfaceCoord.x,1.-surfaceCoord.x));
    vec3 umber=mix(vec3(.031,.030,.025),vec3(.091,.081,.065),smoothstep(.18,.79,skin));
    float lightVane=step(3.5,materialId.x)*(1.-step(5.5,materialId.x));
    float layered=step(5.5,materialId.x);
    if(materialId.x>3.5) umber*=mix(.77,1.22,stripe)*vane*mix(.67,1.,overlap)*(1.-.37*tip);
    umber*=mix(1.,.74,layered);
    float shaft=(1.-smoothstep(.014,.068,abs(surfaceCoord.x-.5)))
        *smoothstep(.14,.37,surfaceCoord.y)*(1.-smoothstep(.78,.99,surfaceCoord.y));
    vec3 visibleNormal=materialId.x>2.5&&dot(n,view)<0.?-n:n;
    float sunlit=max(0.,dot(visibleNormal,sunDirection));
    float rim=pow(1.-abs(dot(visibleNormal,view)),3.);
    float spec=pow(max(dot(reflect(-sunDirection,visibleNormal),view),0.),19.);
    lit=umber*(vec3(.24,.42,.50)+vec3(1.31,1.07,.74)*sunlit*shade);
    lit+=rim*vec3(.031,.049,.047)*(.42+.58*shade)+vec3(.40,.31,.16)*spec*shade;
    float behind=pow(max(0.,dot(-view,sunDirection)),4.4);
    float thin=lightVane*behind*max(.085,shade)*(1.-.59*stripe)*overlap;
    lit+=vec3(.112,.076,.034)*thin*smoothstep(.28,.83,surfaceCoord.y);
    lit+=vec3(.027,.030,.027)*shaft*(lightVane+layered)*(.46+.54*shade);
  }
  lit=mix(lit,vec3(.014,.040,.052),distanceFog*.30);
  result=vec4(storeRadiance(lit),1.);
}
`;

export const forestLeafFragment=lighting+bladeEdge+`
void main() {
  vec3 p=positionWorld;
  vec3 n=normalize(normalWorld);
  vec3 view=normalize(cameraEye-p);
  float lat=surfaceCoord.x, along=surfaceCoord.y;
  float pixel=max(length(dFdx(p)),length(dFdy(p)));
  float channel=along*9.2-abs(lat)*(.78+.33*along)+materialId.x*.25;
  float veinWidth=fwidth(lat);
  float ribWidth=fwidth(channel);
  if(abs(lat)>cuticle(along,materialId.x)) discard;
  float lam=abs(dot(n,sunDirection));
  float shade=surfaceShadow(p,dot(n,sunDirection)<0.?-n:n,lam);
  float veins=(1.-smoothstep(.017,.063+veinWidth*.22,abs(lat)))*(1.-smoothstep(.72,1.,along));
  float ribs=(1.-smoothstep(.032,.14+ribWidth*.21,abs(fract(channel)-.5)))*(1.-smoothstep(.013,.071,pixel));
  float edge=smoothstep(.78,.97,abs(lat));
  float grain=forestNoise(p*61.+materialId.y*17.);
  float blotch=forestNoise(p*32.6+materialId.x*19.);
  float colorKey=clamp(.73*materialId.x+.27*blotch,0.,1.);
  vec3 leaf=mix(vec3(.024,.071,.016),vec3(.129,.229,.032),colorKey);
  vec3 fall=mix(vec3(.065,.032,.008),vec3(.32,.180,.033),colorKey);
  leaf=mix(leaf,mix(fall,vec3(.085,.092,.055),winter*.90),autumn);
  leaf*=mix(.71,1.23,.75*blotch+.25*grain)*(.66+.34*smoothstep(.0,.19,along));
  leaf=mix(leaf,leaf*vec3(1.29,1.16,.82),veins*.53+ribs*.19);
  leaf*=1.-.19*edge;
  float backlight=pow(max(0.,dot(-view,sunDirection)),2.0);
  float glint=pow(max(0.,dot(reflect(-sunDirection,gl_FrontFacing?n:-n),view)),22.);
  vec3 lit=leaf*(vec3(.107,.23,.267)+vec3(2.25,1.95,.97)*shade*lam*(.45+.85*backlight));
  lit+=vec3(.19,.215,.11)*glint*shade*.31;
  float thin=backlight*shade*pow(1.-abs(dot(view,n)),.49);
  lit+=vec3(.208,.274,.068)*thin*(.49+.51*blotch)*(1.-.28*ribs);
  result=vec4(storeRadiance(lit),1.);
}
`;

export const fullVertex=header+`
out vec2 uv;
void main() {
  vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  gl_Position=vec4(p*2.-1.,0.,1.);
  uv=p;
}
`;
const rayInputs=`
in vec2 uv;
uniform vec3 cameraEye;
uniform vec3 cameraRight;
uniform vec3 cameraUp;
uniform vec3 cameraForward;
uniform vec2 lens;
vec3 viewRay(){return normalize(cameraForward+cameraRight*(uv.x*2.-1.)*lens.x+cameraUp*(uv.y*2.-1.)*lens.y);}
`;
export const forestSky=header+inputs+rayInputs+`
out vec4 result;
void main() {
  vec3 ray=viewRay();
  float star=max(0.,dot(ray,sunDirection));
  vec3 cool=mix(vec3(.007,.028,.048),vec3(.035,.093,.129),smoothstep(.09,.94,ray.y));
  vec3 light=vec3(.76,.62,.37)*pow(star,28.)+vec3(4.1,2.94,1.45)*pow(star,160.);
  light=mix(light,light*vec3(.68,.86,1.17),winter*.68);
  vec3 radiance=cool+light;
  result=vec4(radiance/(1.+radiance),1.);
}
`;

export const forestMist=header+inputs+rayInputs+sunSampling+simpleNoise+`
uniform sampler2D depthMap;
uniform vec2 clipping;
out vec4 result;
void main() {
  vec3 ray=viewRay();
  float farPlane=clipping.y;
  float nearPlane=clipping.x;
  float ndc=texture(depthMap,uv).r*2.-1.;
  float viewDepth=2.*nearPlane*farPlane/(farPlane+nearPlane-ndc*(farPlane-nearPlane));
  float best=min(42.,viewDepth/max(.10,dot(ray,cameraForward)));
  float light=max(0.,dot(ray,sunDirection));
  float glare=pow(light,8.);
  float phase=.24+.85*pow(light,3.)+.89*glare;
  float transmission=1.;
  vec3 fog=vec3(0.);
  float clearSpace=min(best,5.35);
  float stepSize=(best-clearSpace)/24.;
  float jitter=forestHash(vec3(floor(gl_FragCoord.xy),2.2))*.20+.39;
  for(int i=0;i<24;i++){
    float t=clearSpace+stepSize*(float(i)+jitter);
    vec3 p=cameraEye+ray*t;
    float humidity=.59+.41*forestNoise(p*vec3(.20,.31,.20)+vec3(0,0,worldTime*.033));
    float band=exp(-abs(p.y-6.5)*.056);
    float rho=.046*humidity*band*smoothstep(5.35,8.15,t);
    vec3 slit=p+sunDirection*max(0.,(14.0-p.y)/sunDirection.y);
    float separation=(slit.x+.06*(slit.z-10.)+.74)/2.45;
    float port=exp(-separation*separation);
    float fine=forestNoise(vec3(slit.xz*vec2(1.30,.58),3.6));
    float streak=smoothstep(.31,.72,fine);
    float direct=sampleTransmission(p,.0008,vec2(-.12,.20),10.4);
    float sun=direct*(.16+.84*port)*(.26+.74*streak);
    vec3 ambient=vec3(.014,.061,.093);
    vec3 beams=mix(vec3(.15,.49,.66),vec3(1.45,1.11,.75),glare)*phase;
    beams=mix(beams,beams*vec3(.72,.91,1.27),winter*.78);
    float a=1.-exp(-rho*stepSize);
    fog+=transmission*a*(ambient+sun*beams);
    transmission*=1.-a;
  }
  result=vec4(fog/(1.+fog),transmission);
}
`;

export const forestResolve=header+inputs+rayInputs+`
uniform sampler2D radianceMap;
uniform sampler2D fogMap;
uniform sampler2D depthMap;
uniform vec2 clipping;
out vec4 result;
vec3 unpack(vec3 value){return value/max(vec3(.01),1.-value);}
float distanceAt(vec2 point) {
  float nearPlane=clipping.x,farPlane=clipping.y;
  float ndc=texture(depthMap,point).r*2.-1.;
  return 2.*nearPlane*farPlane/(farPlane+nearPlane-ndc*(farPlane-nearPlane));
}
vec4 depthAwareFog(){
  ivec2 size=textureSize(fogMap,0);
  vec2 grid=uv*vec2(size)-.5;
  ivec2 origin=ivec2(floor(grid));
  vec2 fraction=fract(grid);
  float depth=distanceAt(uv),weightSum=0.;
  vec4 integrated=vec4(0);
  for(int i=0;i<4;i++){
    ivec2 offset=ivec2(i&1,i>>1);
    ivec2 index=clamp(origin+offset,ivec2(0),size-1);
    vec2 delta=abs(vec2(offset)-fraction);
    float a=(1.-delta.x)*(1.-delta.y);
    vec2 center=(vec2(index)+.5)/vec2(size);
    float w=a*exp(-min(8.,abs(distanceAt(center)-depth)*1.10));
    integrated+=w*texelFetch(fogMap,index,0);
    weightSum+=w;
  }
  return integrated/max(.0001,weightSum);
}
void main(){
  vec3 ray=viewRay();
  vec4 mist=depthAwareFog();
  vec3 radiance=unpack(texture(radianceMap,uv).rgb)*mist.w+unpack(mist.rgb);
  float sun=max(0.,dot(ray,sunDirection));
  vec2 edges=(uv-.5)*vec2(1.12,1.);
  radiance+=vec3(.15,.091,.038)*pow(sun,19.)*(1.-mist.w);
  float canopyShade=smoothstep(.39,.98,abs(2.*uv.x-1.));
  radiance*=(1.-.55*dot(edges,edges))*(1.-.31*canopyShade);
  vec3 response=radiance*(1.85* radiance+.20)/(radiance*(1.8*radiance+.56)+.08);
  vec3 outputColor=pow(clamp(response,0.,1.),vec3(.91));
  result=vec4(outputColor,1.);
}
`;

export const forestMoteVertex=header+inputs+sunSampling+`
layout(location=0) in vec3 start;
layout(location=1) in vec2 seed;
uniform vec3 cameraEye;
uniform float screenHeight;
out vec3 moteLight;
out vec2 particle;
void main(){
  vec3 p=start+vec3(.31*sin(worldTime*.8+seed.y*11.),.28*cos(worldTime*.35+seed.x*21.),.12*worldTime);
  vec4 clip=viewProjection*vec4(p,1.);
  gl_Position=clip;
  float distanceToEye=length(cameraEye-p);
  float radius=.009+.031*pow(seed.x,1.30)+.051*smoothstep(.950,.995,seed.y);
  gl_PointSize=clamp(screenHeight*radius/max(2.3,clip.w),.56,screenHeight*.020);
  moteLight=mix(vec3(.14,.33,.43),vec3(.94,.85,.62),seed.y);
  float shade=sampleTransmission(p,.0006,vec2(0),8.6);
  float inBeam=.025+.975*pow(shade,.43);
  float twinkle=.76+.24*sin(worldTime*(1.4+seed.x*2.4)+seed.y*63.);
  float falloff=smoothstep(1.65,3.7,distanceToEye)*exp(-distanceToEye*.029);
  particle=vec2(falloff*inBeam*twinkle,p.y);
}
`;

export const forestMoteFragment=header+inputs+`
in vec3 moteLight;
in vec2 particle;
uniform sampler2D depthMap;
uniform vec2 frameSize;
out vec4 result;
void main(){
  if(gl_FragCoord.z>texture(depthMap,gl_FragCoord.xy/frameSize).r+.0002) discard;
  vec2 uv=gl_PointCoord*2.-1.;
  float r2=dot(uv,uv);
  float spot=.85*exp(-6.9*r2)+.23*exp(-2.9*r2);
  float opacity=spot*(1.-smoothstep(.60,1.,r2))*particle.x;
  opacity*=.49+.51*exp(-.084*abs(particle.y-6.));
  vec3 color=moteLight*opacity;
  result=vec4(color,opacity);
}
`;
