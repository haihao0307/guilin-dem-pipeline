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
uniform float shadowTexel;
float sampleShadow(vec3 p,float bias,vec2 offset) {
  vec4 clip=sunProjection*vec4(p,1.);
  vec3 v=clip.xyz/clip.w*.5+.5;
  if(any(lessThanEqual(v,vec3(0)))||any(greaterThanEqual(v,vec3(1)))) return 1.;
  return step(v.z-bias,texture(shadowMap,v.xy+offset*shadowTexel).r);
}
`;

export const forestSolidVertex=header+inputs+vary.replaceAll(/\b(vec[23]) /g,'out $1 ')+`
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec2 uv;
layout(location=3) in vec2 part;
uniform mat3 modelAxes;
uniform vec3 birdPosition;
uniform vec2 wingBeat;
uniform int bird;
vec3 birdFlex(vec3 p) {
  float span=max(0.,abs(p.x)-.13);
  float arm=clamp(span/2.25,0.,1.);
  float angle=mix(wingBeat.x*.63,wingBeat.y*.93,arm*arm)-.137*arm;
  float height=p.y*cos(angle)+span*sin(angle);
  float width=span*cos(angle)-p.y*sin(angle);
  return vec3(sign(p.x)*(.13+width),height,p.z+wingBeat.y*arm*arm*.15);
}
void main() {
  vec3 local=position,n=normal;
  if(bird==1 && (part.x==3. || part.x==4.)) {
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
    +baseNormal*length(axis)*(flex+.115*abs(blade.x)*width);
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
    bark*=mix(.73,1.13,lenticel)*(1.-scar*.4);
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
    if(materialId.x>3.5) umber*=mix(.72,1.27,stripe)*vane*mix(.71,1.,overlap)*(1.-.38*tip);
    vec3 visibleNormal=materialId.x>2.5&&dot(n,view)<0.?-n:n;
    float sunlit=max(0.,dot(visibleNormal,sunDirection));
    float rim=pow(1.-abs(dot(visibleNormal,view)),3.);
    float spec=pow(max(dot(reflect(-sunDirection,visibleNormal),view),0.),19.);
    lit=umber*(vec3(.24,.42,.50)+vec3(1.31,1.07,.74)*sunlit*shade);
    lit+=rim*vec3(.031,.049,.047)*(.42+.58*shade)+vec3(.40,.31,.16)*spec*shade;
  }
  lit=mix(lit,vec3(.014,.040,.052),distanceFog*.30);
  result=vec4(storeRadiance(lit),materialId.x>1.5?.66:1.);
}
`;

export const forestLeafFragment=lighting+`
void main() {
  vec3 p=positionWorld;
  vec3 n=normalize(normalWorld);
  vec3 view=normalize(cameraEye-p);
  float lat=surfaceCoord.x, along=surfaceCoord.y;
  float lam=abs(dot(n,sunDirection));
  float shade=surfaceShadow(p,dot(n,sunDirection)<0.?-n:n,lam);
  float veins=1.-smoothstep(.015,.066,abs(lat));
  float sideVeins=pow(.5+.5*cos(6.283*(along*6.8-abs(lat)*.75)),11.)*.27;
  float blotch=forestNoise(p*32.6+materialId.x*19.);
  float colorKey=clamp(.73*materialId.x+.27*blotch,0.,1.);
  vec3 leaf=mix(vec3(.025,.088,.012),vec3(.135,.289,.027),colorKey);
  vec3 fall=mix(vec3(.065,.032,.008),vec3(.32,.180,.033),colorKey);
  leaf=mix(leaf,mix(fall,vec3(.085,.092,.055),winter*.90),autumn);
  leaf*=mix(.74,1.23,blotch)*(.66+.34*smoothstep(.0,.19,along));
  leaf=mix(leaf,leaf*1.42,veins*.46+sideVeins);
  float backlight=pow(max(0.,dot(-view,sunDirection)),2.2);
  float glint=pow(max(0.,dot(reflect(-sunDirection,gl_FrontFacing?n:-n),view)),22.);
  vec3 lit=leaf*(vec3(.107,.23,.267)+vec3(2.25,1.95,.97)*shade*lam*(.45+.85*backlight));
  lit+=vec3(.19,.215,.11)*glint*shade*.31;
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
  float stepSize=best/22.;
  float jitter=forestHash(vec3(floor(gl_FragCoord.xy),2.2))*.20+.39;
  for(int i=0;i<22;i++){
    float t=stepSize*(float(i)+jitter);
    vec3 p=cameraEye+ray*t;
    float humidity=.59+.41*forestNoise(p*vec3(.20,.31,.20)+vec3(0,0,worldTime*.033));
    float band=exp(-abs(p.y-6.5)*.056);
    float rho=.028*humidity*band;
    vec3 slit=p+sunDirection*max(0.,(14.0-p.y)/sunDirection.y);
    float separation=(slit.x+.06*(slit.z-10.)+.74)/2.45;
    float port=exp(-separation*separation);
    float fine=forestNoise(vec3(slit.xz*vec2(1.30,.58),3.6));
    float streak=smoothstep(.31,.72,fine);
    float direct=.5*(sampleShadow(p,.0008,vec2(-.4,.3))+sampleShadow(p,.0008,vec2(.48,-.34)));
    float sun=direct*(.16+.84*port)*(.26+.74*streak);
    vec3 ambient=vec3(.016,.065,.089);
    vec3 beams=mix(vec3(.20,.53,.66),vec3(1.53,1.13,.71),glare)*phase;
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
  vec4 surface=texture(radianceMap,uv);
  float veil=mix(.76,1.,smoothstep(.73,.94,surface.a));
  vec3 radiance=unpack(surface.rgb)*(1.-veil*(1.-mist.w))+unpack(mist.rgb)*veil;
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

export const forestMoteVertex=header+inputs+`
layout(location=0) in vec3 start;
layout(location=1) in vec2 seed;
uniform vec3 cameraEye;
uniform float screenHeight;
out vec3 moteLight;
out vec3 particle;
void main(){
  vec3 p=start+vec3(.31*sin(worldTime*.8+seed.y*11.),.28*cos(worldTime*.35+seed.x*21.),.12*worldTime);
  vec4 clip=viewProjection*vec4(p,1.);
  gl_Position=clip;
  float distanceToEye=length(cameraEye-p);
  gl_PointSize=clamp(screenHeight*(.021+.031*seed.x)/max(1.9,clip.w),.65,screenHeight*.018);
  moteLight=mix(vec3(.19,.38,.45),vec3(.81,.79,.62),seed.y);
  particle=vec3(clamp(.75-distanceToEye*.021,0.,.7),p.x,p.y);
}
`;

export const forestMoteFragment=header+inputs+`
in vec3 moteLight;
in vec3 particle;
uniform sampler2D depthMap;
uniform vec2 frameSize;
out vec4 result;
void main(){
  if(gl_FragCoord.z>texture(depthMap,gl_FragCoord.xy/frameSize).r+.0002) discard;
  vec2 uv=gl_PointCoord*2.-1.;
  float r2=dot(uv,uv);
  float opacity=exp(-5.2*r2)*(1.-smoothstep(.56,1.,r2))*particle.x;
  opacity*=.38+.62*exp(-.10*abs(particle.y-5.));
  vec3 color=moteLight*opacity;
  result=vec4(color,opacity);
}
`;
