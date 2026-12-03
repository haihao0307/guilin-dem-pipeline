import {inhouseStudies} from './geography-inhouse-studies-r15.mjs';

const stormLibrary=inhouseStudies.storm.library+String.raw`
float cloudInterior(vec3 p,float time,float stormPhase) {
  vec3 wind=vec3(.12,-.03,.36)*time;
  vec3 domain=p*vec3(1.22,1.72,.81)+wind;
  float bend=gmN(domain*.59+7.1)-.5;
  float shape=gmF(domain+vec3(.43*bend,.68*bend,-1.13*bend));
  float fold=gmN(p*vec3(.81,1.8,1.1)-wind*.47);
  float deck=-p.y*.157+.51+.093*stormPhase;
  return smoothstep(.25,.63,.87*shape+.13*fold+deck-.40);
}
vec3 stormInterior(vec2 uv,float time) {
  float cut=floor(time/5.5);
  float chapter=fract(time/5.5);
  float stormPhase=smoothstep(4.8,11.7,time)-smoothstep(22.,29.,time)
              +smoothstep(39.,46.,time)-smoothstep(55.,63.,time);
  float heading=1.88+6.283*gmHash(vec3(cut,2.3,8.1))+.16*chapter;
  vec3 eye=vec3(cos(heading)*3.65,.44+.27*sin(time*.21),sin(heading)*3.65);
  vec3 aim=vec3(.12*sin(time*.41),-.47,.18*cos(time*.49));
  vec3 ray=gmRay(uv,eye,aim,1.27+.48*gmHash(vec3(cut,7.2,12.)));
  eye=gmEye(eye,aim);
  vec3 light=normalize(vec3(-.67,.62,-.41));
  float depth=.25;
  float remaining=1.;
  vec3 color=vec3(0.);
  vec3 base=mix(vec3(.17,.24,.21),vec3(.09,.17,.20),stormPhase);
  for(int i=0;i<72;i++){
    vec3 p=eye+depth*ray;
    float amount=cloudInterior(p,time,stormPhase);
    float stepLength=.095+depth*.040;
    if(amount>.006){
      float upper=cloudInterior(p+light*.42,time,stormPhase);
      float lighting=clamp(.50+2.9*(amount-upper),.12,1.3);
      float exposed=smoothstep(-1.56,.62,p.y+.57*gmF(p*1.17+8.));
      vec3 shade=mix(vec3(.21,.32,.239),vec3(.98,.92,.62),exposed);
      shade=mix(shade,mix(vec3(.082,.17,.22),vec3(.63,.69,.59),exposed),stormPhase*.52);
      float pulse=pow(max(0.,sin(time*.89+cut*2.12)),30.);
      shade=shade*(.42+.81*lighting)
        +stormPhase*pulse*vec3(.59,.44,.23)*smoothstep(.47,.69,gmN(p*.61+3.8));
      float opacity=1.-exp(-amount*stepLength*1.18);
      color+=remaining*opacity*mix(shade,base,1.-exp(-depth*.073));
      remaining*=1.-opacity;
      if(remaining<.012) break;
    }
    depth+=stepLength;
  }
  vec3 graded=pow(max(color+remaining*base,vec3(0)),vec3(.57));
  float cutFade=1.-.25*(1.-stormPhase)*smoothstep(.432,.50,abs(chapter-.5));
  return graded*cutFade*(1.-.47*dot(uv,uv));
}
`;

const rockLibrary=inhouseStudies.volcanic.library.replace(
  'return -1.1+cone-cavity+1.05*ridge*ridge+.97*gmF(vec3(p*.70,8.));',
  'return -.9+2.8*gmF(vec3(p*.145,3.7))+.84*ridge*ridge+1.42*gmF(vec3(p*.91,8.))+.32*cone-.22*cavity;'
).replace('i<94','i<158')+String.raw`
void ashCamera(float time,out vec3 eye,out mat3 camera) {
  vec2 path=vec2(4.8+2.4*sin(time*.19),8.4-time*.62);
  eye=vec3(path.x,gmTerrain(path,true)+.93,path.y);
  vec3 forward=normalize(vec3(-.27+.14*sin(time*.21),-.156,-1.));
  vec3 right=normalize(cross(forward,vec3(0,1,0)));
  vec3 up=cross(right,forward);
  float tilt=.20+.15*sin(time*.17+.28);
  camera=mat3(right*cos(tilt)+up*sin(tilt),up*cos(tilt)-right*sin(tilt),forward);
}
vec3 volcanicFlight(vec2 pixel,vec2 size,float time,out vec4 velocity) {
  velocity=vec4(0);
  vec2 uv=(pixel-.5*size)/size.y;
  vec3 eye;
  mat3 camera;
  ashCamera(time,eye,camera);
  vec3 view=vec3(uv,1.48);
  if(uGeoOn>.5){
    view=geoLens(view);
    eye+=camera*uGeoOffset;
    eye.y=max(eye.y,gmTerrain(eye.xz,true)+.30);
  }
  vec3 ray=normalize(camera*view);
  vec3 sun=normalize(vec3(-.57,.52,-.52));
  vec3 sky=mix(vec3(.69,.74,.78),vec3(.39,.51,.61),smoothstep(0.,.4,ray.y));
  float depth=gmTrace(eye,ray,true);
  if(depth<0.) return gmTone(sky);
  vec3 p=eye+depth*ray;
  float eps=.028+depth*.0017,h=gmTerrain(p.xz,true);
  vec3 n=normalize(vec3(h-gmTerrain(p.xz+vec2(eps,0),true),eps,h-gmTerrain(p.xz+vec2(0,eps),true)));
  float erosion=gmF(p*vec3(2.2,1.42,2.2));
  float grit=gmN(p*10.8);
  float pits=abs(2.*gmN(p*vec3(6.5,12.,6.5))-1.);
  float warm=smoothstep(.29,.62,gmF(p*.71+8.2));
  vec3 rock=mix(vec3(.113,.106,.092),vec3(.62,.56,.43),smoothstep(.25,.70,.72*erosion+.28*grit));
  float moss=smoothstep(.35,.71,n.y)*smoothstep(.33,.61,gmF(p*.49+9.9));
  rock=mix(rock,vec3(.26,.31,.10),moss*.93);
  rock*=mix(.68,1.22,.67*pits+.33*grit);
  float vent=gmF(vec3(.63*p.x,.37*p.z,8.1));
  float glow=smoothstep(.49,.75,vent)*smoothstep(.34,.71,warm)*(1.-smoothstep(.48,1.,n.y));
  float direct=max(0.,dot(sun,n));
  float shade=1.;
  for(int i=1;i<=6;i++){
    float offset=.14*float(i*i);
    vec3 at=p+sun*offset;
    shade=min(shade,smoothstep(-.06,.23,at.y-gmTerrain(at.xz,true)));
  }
  vec3 color=rock*(vec3(.21,.25,.29)+shade*direct*vec3(1.55,1.31,.99));
  color+=glow*vec3(1.45,.36,.071);
  float smoke=.0;
  for(int i=1;i<=7;i++){
    vec3 q=eye+ray*(depth*float(i)/8.);
    float signal=gmF(vec3(.63*q.x,.37*q.z,8.1));
    float plume=gmF(q*vec3(.99,.48,.86)-vec3(time*.15,time*.1,0));
    smoke+=smoothstep(.48,.71,signal)*smoothstep(.43,.69,plume);
  }
  color=mix(color,sky,1.-exp(-depth*(.006+.012*smoke)));
  if(uGeoOn<.5){
    vec3 older;
    mat3 previous;
    ashCamera(time-.065,older,previous);
    vec3 oldPos=transpose(previous)*(p-older);
    if(oldPos.z>.15){
      vec2 motion=((1.48*oldPos.xy/oldPos.z)-uv)*vec2(size.y/size.x,1.);
      vec2 code=round(clamp(motion*1.45,-.14,.14)*(32766./.14)+32768.);
      velocity=vec4(floor(code/256.),mod(code,256.))/255.;
    }
  }
  return gmTone(color)*(1.-.16*dot(uv,uv));
}
`;

export const stormStudy={...inhouseStudies.storm,library:stormLibrary,
  source:'o=vec4(stormInterior((FC.xy-.5*r)/r.y,t),1.);'};
export const volcanicStudy={...inhouseStudies.volcanic,library:rockLibrary,
  source:'o=vec4(volcanicFlight(FC.xy,r,t,motionField),1.);',
  depthMotionBlur:true,motionFalloff:1.};
