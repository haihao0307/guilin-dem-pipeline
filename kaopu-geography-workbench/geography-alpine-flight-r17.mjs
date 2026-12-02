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
const vec3 alpineSun=vec3(-.775,.547,.353);

float alpineLayers(vec2 pos) {
  float bend=alpineNoise(pos*.31+vec2(11.,5.));
  float bedding=pos.y+.58*pos.x+.68*bend;
  float seam=1.-abs(2.*alpineNoise(vec2(pos.x*.93,bedding*2.05))-1.);
  return seam*seam;
}

float alpineElevation(vec2 pos) {
  float spur=5.6+1.30*sin(pos.y*.115+.35);
  float right=smoothstep(-3.6,11.5,pos.x-spur);
  float left=smoothstep(-.5,11.0,-pos.x+1.6*sin(pos.y*.147))*smoothstep(12.,37.,pos.y);
  float deep=smoothstep(13.,33.,pos.y);
  float ridge=1.-abs(2.*alpineNoise(pos*vec2(.125,.156)+8.4)-1.);
  float buttress=alpineNoise(pos*vec2(.39,.24)+vec2(22,14));
  float rib=1.-abs(2.*alpineNoise(alpineTurn*pos*vec2(.44,.70)+2.7)-1.);
  float coarse=right*(5.25+3.1*ridge*ridge+2.65*buttress)
              +left*(2.1+2.8*ridge*ridge)+deep*(4.0+3.3*ridge*ridge+1.7*buttress);
  float foothill=3.9*exp(-dot((pos-vec2(-2.8,4.8))*vec2(.20,.14),(pos-vec2(-2.8,4.8))*vec2(.20,.14)));
  vec2 nearSpur=(pos-vec2(5.7,.6))*vec2(.30,.22);
  float shoulder=3.45*exp(-dot(nearSpur,nearSpur));
  return -.70+coarse+foothill+shoulder+(.50+.85*max(right,left))*rib
       +.37*alpineNoise(alpineTurn*pos*1.68)+.14*alpineNoise(pos*3.85)
      +(.07+.16*right)*alpineLayers(pos);
}
float alpineRelief(vec2 pos, float pixelSpan) {
  float ledge=alpineLayers(pos*2.3);
  float grit=alpineNoise(alpineTurn*pos*9.2);
  float chips=alpineNoise(pos*23.1);
  return .069*ledge*(1.-smoothstep(.07,.20,pixelSpan))
       +.045*grit*(1.-smoothstep(.025,.095,pixelSpan))
       +.018*chips*(1.-smoothstep(.010,.044,pixelSpan));
}

float alpineTrace(vec3 eye,vec3 ray) {
  float t=.12;
  float previous=t;
  for(int i=0;i<115;i++) {
    if(t>120.) break;
    vec3 p=eye+ray*t;
    float gap=p.y-alpineElevation(p.xz);
    if(gap<.008) {
      float low=previous, high=t;
      for(int j=0;j<6;j++) {
        float mid=(low+high)*.5;
        vec3 q=eye+ray*mid;
        if(q.y>alpineElevation(q.xz)) low=mid; else high=mid;
      }
      return (low+high)*.5;
    }
    previous=t;
    t+=clamp(gap*.26,.026,2.65);
  }
  return -1.;
}

void alpineCamera(float time,out vec3 eye,out mat3 basis) {
  float z=-8.4+time*.63;
  float x=-1.2+sin(time*.11)*1.75;
  eye=vec3(x,max(8.15,alpineElevation(vec2(x,z))+2.65),z);
  vec3 aim=normalize(vec3(.065+.034*sin(time*.13),-.105,1.));
  vec3 right=normalize(cross(vec3(0,1,0),aim));
  vec3 up=cross(aim,right);
  float bank=.115+.035*cos(time*.16);
  basis=mat3(right*cos(bank)-up*sin(bank),up*cos(bank)+right*sin(bank),aim);
}
float alpineCloudShape(vec2 world, float height, float time) {
  vec2 q=alpineTurn*(world+vec2(time*.095+height*5.1,-time*.032+height*2.4));
  q*=vec2(.063,.085);
  vec2 warp=vec2(alpineNoise(q*.6+3.1),alpineNoise(q*.63+12.8))-.5;
  q+=warp*.95;
  float mass=.59*alpineNoise(q)+.27*alpineNoise(q*2.17+8.6)
      +.10*alpineNoise(q*4.41-2.9)+.04*alpineNoise(q*8.9);
  return mass;
}
vec3 alpineSky(vec3 eye,vec3 ray,float time) {
  float level=max(0.,ray.y);
  float towardSun=max(dot(ray,alpineSun),0.);
  vec3 sky=mix(vec3(.77,.84,.94),vec3(.33,.53,.82),smoothstep(0.,.50,level+.036));
  sky+=vec3(.37,.23,.11)*pow(towardSun,9.);
  vec2 upper=ray.xz/max(.11,ray.y+.24);
  float veil=alpineNoise(alpineTurn*upper*vec2(3.3,10.8)+vec2(time*.025,6.2));
  sky=mix(sky,vec3(.87,.90,.95),.24*smoothstep(.61,.84,veil)*smoothstep(.04,.22,level));
  if(ray.y<=.018) return sky;

  // A wind-driven cloud bank with a rounded core and a thinner upper edge.
  float base=max(0.,(16.6-eye.y)/ray.y);
  float cap=(22.5-eye.y)/ray.y;
  float stepLength=(cap-base)/20.;
  if(stepLength<=0. || base>250.) return sky;
  float transmission=1.;
  vec3 clouds=vec3(0);
  for(int i=0;i<20;i++) {
    float distance=base+(float(i)+.18+.64*alpineHash(gl_FragCoord.xy))*stepLength;
    vec3 p=eye+distance*ray;
    float z=(p.y-16.6)/5.9;
    float body=smoothstep(0.,.22,z)*(1.-smoothstep(.58,1.,z));
    float field=alpineCloudShape(p.xz,z,time);
    float cover=smoothstep(.49,.68,field)*body;
    if(cover<.012) continue;
    float upwind=alpineCloudShape(p.xz+alpineSun.xz*2.05,z+.08,time);
    float light=smoothstep(-.06,.21,field-upwind+.11*z);
    vec3 top=mix(vec3(.72,.77,.86),vec3(1.28,1.17,1.03),light);
    vec3 tone=mix(vec3(.54,.60,.72),top,smoothstep(.03,.79,z+light*.33));
    tone+=vec3(.24,.17,.090)*light*smoothstep(.47,.57,field)*(1.-smoothstep(.58,.73,field));
    float a=(1.-exp(-.45*cover*stepLength))*smoothstep(.018,.062,ray.y);
    tone=mix(tone,sky,1.-exp(-distance*.004));
    clouds+=transmission*a*tone;
    transmission*=1.-a;
    if(transmission<.04) break;
  }
  return clouds+transmission*sky;
}
vec3 alpineColor(vec3 eye,vec3 ray,float time,float pixelAngle,out float distanceHit) {
  vec3 sun=alpineSun;
  float hit=alpineTrace(eye,ray);
  distanceHit=hit;
  if(hit<0.) return alpineSky(eye,ray,time);
  vec3 p=eye+ray*hit;
  float pixelSpan=hit*pixelAngle;
  float e=max(.021,min(pixelSpan*.65,.105));
  vec2 x=vec2(e,0),z=x.yx;
  float h0=alpineElevation(p.xz);
  float hx=alpineElevation(p.xz+x), lx=alpineElevation(p.xz-x);
  float hz=alpineElevation(p.xz+z), lz=alpineElevation(p.xz-z);
  vec3 slope=normalize(vec3(lx-hx,2.*e,lz-hz));
  float reliefX=alpineRelief(p.xz+x,pixelSpan)-alpineRelief(p.xz-x,pixelSpan);
  float reliefZ=alpineRelief(p.xz+z,pixelSpan)-alpineRelief(p.xz-z,pixelSpan);
  vec3 n=normalize(vec3(lx-hx-reliefX,2.*e,lz-hz-reliefZ));

  vec2 bed=vec2(p.x*.71+p.z*.17,p.y*2.18+p.z*.37-p.x*.26);
  float grain=alpineNoise(alpineTurn*p.xz*2.1+vec2(p.y*.41));
  float fault=alpineNoise(bed*.43+7.6);
  float stratum=alpineNoise(vec2(bed.x*.67,bed.y+1.45*fault));
  float iron=smoothstep(.31,.67,alpineNoise(p.xz*.79+vec2(6.9,p.y*.24)));
  float fracture=1.-smoothstep(.035,.16+min(pixelSpan,.12),abs(alpineNoise(bed*vec2(1.56,1.15)+4.7)*2.-1.));
  float grit=mix(alpineNoise(p.xz*19.3+vec2(p.y*.91)),.5,smoothstep(.019,.075,pixelSpan));
  vec3 slate=mix(vec3(.14,.123,.117),vec3(.41,.35,.30),stratum);
  vec3 shale=mix(vec3(.24,.133,.075),vec3(.56,.35,.21),stratum);
  vec3 rock=mix(slate,shale,iron)*mix(.65,1.15,.62*grain+.38*grit);
  rock*=1.-.34*fracture;

  // Snow survives in sheltered hollows and on gently inclined ledges.
  float bowl=clamp((hx+lx+hz+lz-4.*h0)/max(.019,4.*e*e),-1.,1.);
  float leeward=.50+.50*dot(slope,normalize(vec3(.77,.20,-.60)));
  float drift=alpineNoise(alpineTurn*p.xz*vec2(.73,1.85)+3.4);
  float distant=smoothstep(13.,38.,p.z)*(1.-smoothstep(-2.,7.,p.x));
  float cold=smoothstep(5.24,8.7,p.y+1.35*distant+1.15*(drift-.5));
  float hold=slope.y+.13*bowl+.11*leeward+.26*(drift-.5);
  float rim=smoothstep(.49,.82,hold+.18*cold);
  float snow=smoothstep(.24,.69,cold*rim+.18*(grain-.5)+.08*(stratum-.5));
  snow*=smoothstep(.16,.49,slope.y+.06*drift);
  vec3 snowColor=mix(vec3(.51,.60,.71),vec3(.81,.86,.93),.38+.44*drift+.18*grit);
  snowColor=mix(snowColor,vec3(.76,.81,.88),snow*.58);
  n=normalize(mix(n,slope,snow*.62));
  float crust=alpineNoise(p.xz*7.4+vec2(p.y*1.2,p.y*.4));
  snowColor*=mix(.88,1.05,mix(.50,crust,1.-smoothstep(.07,.22,pixelSpan)));
  vec3 surface=mix(rock,snowColor,snow);
  float light=max(dot(sun,n),0.);
  float face=smoothstep(.9,3.5,p.y+.55*stratum);
  float shadow=1.;
  float stepLength=.35;
  for(int i=0;i<12;i++) {
    vec3 shade=p+sun*stepLength;
    float separation=shade.y-alpineElevation(shade.xz);
    shadow=min(shadow,smoothstep(-.08,.27+stepLength*.045,separation));
    stepLength=stepLength*1.37+.12;
    if(shadow<.015) break;
  }
  vec3 color=surface*(vec3(.27,.36,.54)*(.52+.48*n.y)
    +vec3(1.89,1.38,.98)*light*mix(.16,1.,shadow)*mix(.51,1.,face));
  color+=vec3(.23,.34,.48)*snow*.15*(.53+.47*shadow);
  color+=vec3(.12,.077,.048)*light*shadow*(1.-snow)*fracture*grain;
  float haze=1.-exp(-pow(hit*.018,1.53));
  return mix(color,vec3(.49,.57,.73),haze*.80);
}

vec3 alpineFrame(vec2 pixel,vec2 size,float time) {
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
    alpineCamera(time-.04167,before,earlier);
    vec3 previous=transpose(earlier)*(eye+ray*distanceHit-before);
    vec2 motion=1.50*previous.xy/max(.15,previous.z)-uv;
    if(length(motion)>.005) {
      vec2 trail=uv+clamp(motion,vec2(-.015),vec2(.015))*.48;
      vec3 other=alpineColor(eye,normalize(camera*vec3(trail,1.50)),time,pixelAngle,distanceHit);
      color=mix(color,other,.26);
    }
  }
  vec3 graded=pow(max(color,0.),vec3(.79));
  return graded*(1.-.22*dot(uv,uv));
}
`;

export const alpineFlight = {
  name:'高山飞越',
  english:'Alpine Flyover',
  high:true,
  travel:[18,10,32],
  stride:.55,
  source:'o=vec4(alpineFrame(FC.xy,r,t),1.);',
  library:alpineLibrary
};
