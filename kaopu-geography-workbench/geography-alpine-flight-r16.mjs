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
      +.42*alpineNoise(alpineTurn*pos*1.68)+.16*alpineNoise(pos*3.85);
}
float alpineSurface(vec2 pos) {
  return alpineElevation(pos)+.10*alpineNoise(alpineTurn*pos*7.2)+.045*alpineNoise(pos*16.);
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
vec3 alpineSky(vec3 ray,vec3 sun) {
  float level=max(0.,ray.y);
  vec3 sky=mix(vec3(.79,.83,.92),vec3(.37,.55,.82),smoothstep(0.,.55,level+.04));
  vec2 at=ray.xz/max(.13,ray.y+.31);
  float wisp=.68*alpineNoise(at*vec2(2.5,19.)+7.)+.32*alpineNoise(at*vec2(5.,45.));
  sky=mix(sky,vec3(.81,.84,.93),smoothstep(.48,.79,wisp)*.49);
  return sky+vec3(.27,.16,.073)*pow(max(dot(ray,sun),0.),13.);
}
vec3 alpineColor(vec3 eye,vec3 ray,out float distanceHit) {
  vec3 sun=normalize(vec3(-.68,.48,.31));
  vec3 sky=alpineSky(ray,sun);
  float hit=alpineTrace(eye,ray);
  distanceHit=hit;
  if(hit<0.) return sky;
  vec3 p=eye+ray*hit;
  float e=.024+min(hit*.00065,.08);
  float dx=alpineSurface(p.xz+vec2(e,0))-alpineSurface(p.xz-vec2(e,0));
  float dz=alpineSurface(p.xz+vec2(0,e))-alpineSurface(p.xz-vec2(0,e));
  vec3 n=normalize(vec3(-dx,2.*e,-dz));
  float stone=alpineNoise(alpineTurn*p.xz*1.45+vec2(p.y*.7,p.y*.35));
  float band=alpineNoise(vec2(p.x*.65+p.z*.12,p.y*2.55+p.z*.26));
  float fine=alpineNoise(p.xz*15.1+vec2(p.y*1.2));
  vec3 rock=mix(vec3(.17,.107,.069),vec3(.46,.30,.18),.44*stone+.36*band+.20*fine);
  float snowHeight=smoothstep(5.65,9.8,p.y+1.45*(stone-.5)+.75*band+1.55*smoothstep(13.,38.,p.z)*(1.-smoothstep(-2.,7.,p.x)));
  float snow=snowHeight*smoothstep(.40,.81,n.y+n.z*.15+.19*band);
  vec3 surface=mix(rock,mix(vec3(.52,.60,.74),vec3(.83,.87,.94),fine),snow);
  float light=max(dot(sun,n),0.);
  float face=smoothstep(.9,3.5,p.y+.55*band);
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
  color+=vec3(.21,.32,.47)*snow*.11;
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
  vec3 color=alpineColor(eye,ray,distanceHit);
  if(distanceHit>0. && uGeoOn<.5) {
    vec3 before;
    mat3 earlier;
    alpineCamera(time-.04167,before,earlier);
    vec3 previous=transpose(earlier)*(eye+ray*distanceHit-before);
    vec2 motion=1.50*previous.xy/max(.15,previous.z)-uv;
    if(length(motion)>.005) {
      vec2 trail=uv+clamp(motion,vec2(-.015),vec2(.015))*.48;
      vec3 other=alpineColor(eye,normalize(camera*vec3(trail,1.50)),distanceHit);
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
