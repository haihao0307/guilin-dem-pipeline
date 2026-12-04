const alpineLibrary = String.raw`
float alpineHash(vec2 cell) {
  vec3 p = fract(vec3(cell.xyx) * vec3(.1277,.1039,.1373));
  p += dot(p,p.yzx+19.19);
  return fract((p.x+p.z)*p.y);
}
float alpineNoise(vec2 p) {
  vec2 cell=floor(p), section=fract(p);
  vec2 weight=section*section*(3.-2.*section);
  float lower=mix(alpineHash(cell),alpineHash(cell+vec2(1,0)),weight.x);
  float upper=mix(alpineHash(cell+vec2(0,1)),alpineHash(cell+vec2(1,1)),weight.x);
  return mix(lower,upper,weight.y);
}
const mat2 alpineTurn=mat2(.866,.5,-.5,.866);
const vec3 alpineSun=vec3(-.701,.615,.360);

float alpineRidge(vec2 p) {
  return 1.-abs(2.*alpineNoise(p)-1.);
}
float alpineTerrainBase(vec2 p) {
  float fold=3.2*sin(p.y*.082+.8)+1.0*sin(p.y*.22);
  float shoulder=smoothstep(-1.8,13.6,p.x-fold);
  float ridgeWide=alpineRidge(alpineTurn*p*.104+8.1);
  float ridgeMid=alpineRidge(alpineTurn*p*.29+6.9);
  float noise=alpineNoise(vec2(.118*p.x,.20*p.y)+vec2(5,7));
  float right=shoulder*(3.2+2.12*ridgeWide+2.25*noise);
  float left=1.0-smoothstep(-20.,-1.5,p.x+3.*sin(.10*p.y));
  float back=smoothstep(11.,36.,p.y);
  vec2 flank=p-vec2(7.65,2.65);
  vec2 apron=vec2(flank.x*.143,(flank.y-.43*flank.x)*.185);
  float frontMass=3.95*exp(-dot(apron,apron));
  vec2 spur=p-vec2(2.9,8.1);
  float spurMass=1.82*exp(-dot(spur*vec2(.36,.184),spur*vec2(.36,.184)));
  vec2 slab=p-vec2(6.3,6.2);
  slab.y+=.61*slab.x;
  float ledge=1.34*exp(-dot(slab*vec2(.24,.39),slab*vec2(.24,.39)));
  vec2 rib=p-vec2(-3.6,9.6);
  float leftRib=1.94*exp(-dot(rib*vec2(.221,.134),rib*vec2(.221,.134)));
  float westPeak=6.3*exp(-dot((p-vec2(-11.,23.))*vec2(.132,.12),(p-vec2(-11.,23.))*vec2(.132,.12)));
  float basin=2.7*alpineNoise(p*.12+1.6);
  return -.43+right+left*(2.1+4.45*ridgeWide)*back
      +back*(2.5+4.68*ridgeWide)+frontMass+spurMass+ledge+leftRib+westPeak+basin+ridgeMid*.64;
}
float alpineGradedRidges(vec2 p) {
  float outHeight=0.;
  float amplitude=.48;
  float wear=1.;
  for(int i=0;i<4;i++) {
    float shape=alpineNoise(p);
    float ridge=1.-abs(2.*shape-1.);
    outHeight+=amplitude*mix(shape,ridge,.69)*wear;
    wear*=mix(.58,.90,ridge);
    p=alpineTurn*p*2.13+vec2(1.26,6.6);
    amplitude*=.53;
  }
  return outHeight;
}
float alpineBedrock(vec2 pos) {
  vec2 p=alpineTurn*pos;
  vec2 warp=vec2(alpineNoise(p*.29+16.5),alpineNoise(p*.32-6.6))-.5;
  vec2 q=p+warp*1.71;
  float blocks=alpineGradedRidges(q*vec2(.52,.73));
  vec2 fall=vec2(.72*q.x-.31*q.y,.28*q.x+.30*q.y);
  float drainage=alpineRidge(fall+vec2(.17*pos.x,-.12*pos.y));
  float gullies=alpineRidge(fall*2.26+vec2(1.8,4.1));
  float strataBend=alpineNoise(q*vec2(.65,.84)+vec2(6.,3.));
  float bedding=fall.x*9.2+3.1*fall.y+7.1*strataBend;
  float bare=alpineNoise(q*vec2(1.12,.64)+2.0);
  float folded=pow(abs(sin(bedding)),1.4);
  float exposed=1.-smoothstep(5.9,9.1,alpineTerrainBase(pos));
  return alpineTerrainBase(pos)+1.57*blocks-.39*drainage*drainage-.16*gullies*gullies
      +.096*folded*exposed*smoothstep(.28,.72,bare)*(.38+.62*drainage);
}
float alpineSnowDepth(vec2 pos,float rockHeight) {
  vec2 q=alpineTurn*pos;
  float arm=alpineNoise(q*vec2(.39,.76)+21.5);
  float roll=alpineNoise(q*.20+8.5);
  float exposed=smoothstep(.37,.65,arm*.64+.36*roll);
  float height=smoothstep(5.0+1.4*roll,8.5+roll,rockHeight);
  return .34*exposed*height;
}
float alpineElevation(vec2 pos) {
  float rock=alpineBedrock(pos);
  return rock+alpineSnowDepth(pos,rock);
}
float alpineRelief(vec2 pos, float pixelSpan) {
  vec2 p=alpineTurn*pos;
  p+=.27*(vec2(alpineNoise(p*2.2),alpineNoise(p*2.7-1.))-.5);
  float plate=alpineRidge(p*vec2(4.1,5.1));
  float grit=alpineNoise(p*vec2(9.1,10.4)+7.6);
  float chip=alpineRidge(p*18.6);
  float sand=alpineNoise(p*37.7);
  return .065*plate*(1.-smoothstep(.075,.20,pixelSpan))
       +.022*grit*(1.-smoothstep(.035,.115,pixelSpan))
       +.009*chip*(1.-smoothstep(.015,.056,pixelSpan))
       +.004*sand*(1.-smoothstep(.007,.029,pixelSpan));
}
float alpineGap(vec3 eye,vec3 ray,float distance) {
  vec3 p=eye+ray*distance;
  return p.y-alpineElevation(p.xz);
}
float alpineTrace(vec3 eye,vec3 ray) {
  if(ray.y>.002 && eye.y>36.) return -1.;
  float t=.06;
  float gap=alpineGap(eye,ray,t);
  for(int i=0;i<172;i++) {
    if(t>=200.) break;
    float next=min(t+clamp(gap*.30,.018,3.9),200.);
    float nextGap=alpineGap(eye,ray,next);
    float before=gap-(.003+min(.070,t*.00056));
    float after=nextGap-(.003+min(.070,next*.00056));
    if(before>0. && after<=0.) {
      float low=t, high=next;
      for(int j=0;j<5;j++){
        float span=before-after;
        float fraction=span>1e-6?clamp(before/span,.14,.86):.5;
        float mid=mix(low,high,fraction);
        float residual=alpineGap(eye,ray,mid)-(.003+min(.070,mid*.00056));
        if(residual>0.) { low=mid; before=residual; }
        else { high=mid; after=residual; }
      }
      return (low+high)*.5;
    }
    if(before<=0.) return t;
    t=next;
    gap=nextGap;
  }
  return -1.;
}

vec2 alpineTrack(float time) {
  return vec2(1.6+2.95*sin(time*.120-.48)-.054*time,-10.8+time*1.03);
}
void alpineCamera(float time,out vec3 eye,out mat3 basis) {
  vec2 track=alpineTrack(time);
  float height=0.;
  for(int i=-2;i<=2;i++) {
    float w=(i==0?3.:abs(i)==1?2.:1.);
    height+=w*alpineTerrainBase(alpineTrack(time+.53*float(i)));
  }
  float reveal=.5-.5*cos(time*.22);
  float clearance=4.55+3.0*reveal;
  eye=vec3(track.x,max(height/9.+clearance,alpineElevation(track)+1.57),track.y);
  float opening=sin(time*.186+.25);
  vec3 aim=normalize(vec3(.021+.122*cos(time*.175)-.139*(1.-smoothstep(3.,10.,time))-.273*reveal,-.053-.038*opening+.020*reveal,1.));
  vec3 right=normalize(cross(vec3(0,1,0),aim));
  vec3 up=cross(aim,right);
  float bank=.068+.13*cos(time*.194+.7);
  basis=mat3(right*cos(bank)-up*sin(bank),up*cos(bank)+right*sin(bank),aim);
}
vec3 alpineSky(vec3 eye,vec3 ray,float time) {
  float level=max(0.,ray.y);
  vec3 sky=mix(vec3(.81,.86,.98),vec3(.53,.64,.89),smoothstep(0.,.56,level+.10));
  float towardSun=max(dot(ray,alpineSun),0.);
  sky+=vec3(.14,.10,.081)*pow(towardSun,8.);
  if(ray.y>.006) {
    vec2 q=(eye.xz+ray.xz*(39.-eye.y)/max(.016,ray.y))*vec2(.015,.055);
    q+=vec2(time*.012,-time*.008);
    float drift=alpineNoise(q*.61+5.8);
    q.y+=.77*drift;
    float wisp=.60*alpineNoise(q)+.27*alpineNoise(q*2.36+7.1)+.13*alpineNoise(q*5.19);
    float veil=smoothstep(.43,.76,wisp)*smoothstep(.012,.054,ray.y);
    sky=mix(sky,vec3(.88,.91,.98),veil*.42);
  }
  return sky;
}
vec3 alpineColor(vec3 eye,vec3 ray,float time,float pixelAngle,out float distanceHit) {
  vec3 sun=alpineSun;
  float hit=alpineTrace(eye,ray);
  distanceHit=hit;
  if(hit<0.) return alpineSky(eye,ray,time);
  vec3 p=eye+ray*hit;
  float pixelSpan=hit*pixelAngle;
  float e=max(.013,min(pixelSpan*.71,.088));
  vec2 x=vec2(e,0),z=x.yx;
  float h0=alpineElevation(p.xz);
  float hx=alpineElevation(p.xz+x), lx=alpineElevation(p.xz-x);
  float hz=alpineElevation(p.xz+z), lz=alpineElevation(p.xz-z);
  vec3 slope=normalize(vec3(lx-hx,2.*e,lz-hz));
  float reliefX=alpineRelief(p.xz+x,pixelSpan)-alpineRelief(p.xz-x,pixelSpan);
  float reliefZ=alpineRelief(p.xz+z,pixelSpan)-alpineRelief(p.xz-z,pixelSpan);
  vec3 n=normalize(vec3(lx-hx-reliefX,2.*e,lz-hz-reliefZ));

  vec2 bed=vec2(p.x*.60+p.z*.29,p.y*1.73+p.z*.37-p.x*.27);
  float seam=alpineNoise(bed*1.47+2.6);
  float grain=alpineNoise(alpineTurn*p.xz*3.8+vec2(p.y*.63));
  float grit=mix(alpineNoise(p.xz*19.3+vec2(p.y*.91)),.5,smoothstep(.019,.075,pixelSpan));
  float iron=smoothstep(.29,.76,alpineNoise(p.xz*1.19+vec2(6.9,p.y*.49)));
  float fracture=1.-smoothstep(.026,.14+min(pixelSpan,.08),abs(alpineNoise(bed*vec2(1.56,1.15)+4.7)*2.-1.));
  vec3 rock=mix(vec3(.16,.129,.103),vec3(.43,.263,.148),iron);
  rock*=mix(.75,1.19,.60*grain+.32*seam+.08*grit)*(1.-.15*fracture);

  float trough=clamp((hx+lx+hz+lz-4.*h0)/max(.019,4.*e*e),-1.,1.);
  float shelter=.50+.50*dot(slope,vec3(.777,.205,-.595));
  float drift=alpineNoise(alpineTurn*p.xz*vec2(.91,1.73)+3.4);
  float pocket=.62*alpineNoise(p.xz*4.8+vec2(p.y*.59,-p.y*.96))+.38*alpineRidge(alpineTurn*p.xz*9.8+vec2(.62*p.y));
  float frost=alpineNoise(p.xz*9.4+.4*p.y);
  float windBand=alpineNoise(p.xz*.29+vec2(3.5,p.y*.53));
  float snowLine=4.25+1.12*windBand+.6*(1.-shelter);
  float shelteredHeight=p.y+1.5*(drift-.5)+.65*trough;
  float height=smoothstep(snowLine-.17,snowLine+3.95,shelteredHeight);
  float bank=slope.y+.13*trough+.21*shelter;
  float hold=smoothstep(.32,.86,bank+.10*(pocket-.5));
  float snow=smoothstep(.19,.76,height*hold+.12*(pocket-.5)+.060*(grain-.5)+.03*(frost-.5));
  snow*=smoothstep(.09,.42,slope.y+.11*pocket);
  float scoured=smoothstep(.46,.71,.43*windBand+.28*drift+.20*grain+.09*pocket);
  snow*=1.-scoured*(.48+.45*(1.-slope.y));
  float pack=alpineSnowDepth(p.xz,p.y);
  snow=max(snow,smoothstep(.074,.21,pack)*smoothstep(.23,.65,slope.y)*.88);
  vec3 snowColor=mix(vec3(.55,.65,.80),vec3(.87,.89,.94),.49+.26*pocket+.14*grit);
  n=normalize(mix(n,slope,snow*mix(.25,.63,smoothstep(.04,.21,pack))));
  snowColor*=mix(.93,1.06,.29*grit+.71*frost);
  vec3 surface=mix(rock,snowColor,snow);
  float light=max(dot(sun,n),0.);
  float face=smoothstep(.6,3.1,p.y+.55*seam);
  float shadow=1.;
  float stepLength=.35;
  for(int i=0;i<12;i++) {
    vec3 shade=p+sun*stepLength;
    float separation=shade.y-alpineElevation(shade.xz);
    shadow=min(shadow,smoothstep(-.08,.27+stepLength*.045,separation));
    stepLength=stepLength*1.37+.12;
    if(shadow<.015) break;
  }
  vec3 color=surface*(vec3(.34,.45,.67)*(.63+.37*n.y)
    +vec3(2.86,2.16,1.60)*light*mix(.09,1.,shadow*(.65+.35*shadow))*mix(.72,1.,face));
  color+=vec3(.23,.34,.48)*snow*.15*(.53+.47*shadow);
  color+=vec3(.12,.077,.048)*light*shadow*(1.-snow)*fracture*grain;
  float haze=1.-exp(-pow(hit*.0175,1.41));
  return mix(color,vec3(.43,.59,.80),haze*.91);
}

vec3 alpineFrame(vec2 pixel,vec2 size,float time,out vec4 flow) {
  flow=vec4(0.);
  vec2 uv=(pixel-.5*size)/size.y;
  vec3 eye;
  mat3 camera;
  alpineCamera(time,eye,camera);
  vec3 view=vec3(uv,1.50);
  if(uGeoOn>.5) {
    view=geoLens(view);
    eye+=camera*uGeoOffset;
    eye.y=max(eye.y,alpineElevation(eye.xz)+.65);
  }
  vec3 ray=normalize(camera*view);
  float distanceHit;
  float pixelAngle=1./(1.50*size.y);
  vec3 color=alpineColor(eye,ray,time,pixelAngle,distanceHit);
  if(distanceHit>0. && uGeoOn<.5) {
    vec3 before;
    mat3 earlier;
    alpineCamera(time-.0667,before,earlier);
    vec3 previous=transpose(earlier)*(eye+ray*distanceHit-before);
    if(previous.z>.15) {
      vec2 oldPosition=1.50*previous.xy/previous.z;
      vec2 displacement=(oldPosition-uv)*vec2(size.y/size.x,1.);
      vec2 quantized=round(clamp(displacement*(.96+1.62*smoothstep(2.,8.,time)),-.14,.14)*(32766./.14)+32768.);
      flow=vec4(floor(quantized/256.),mod(quantized,256.))/255.;
    }
  }
  vec3 graded=pow(max(color,0.)/(1.+max(color,0.)*.24),vec3(.78));
  return graded*(1.-.22*dot(uv,uv));
}
`;

export const alpineFlight = {
  name:'高山飞越',
  english:'Alpine Flyover',
  high:true,
  initialWidth:640,
  travel:[18,10,32],
  stride:.55,
  source:'o=vec4(alpineFrame(FC.xy,r,t,motionField),1.);',
  depthMotionBlur:true,
  library:alpineLibrary
};
