import {inhouseStudies} from './geography-inhouse-studies-r15.mjs';

const stormLibrary=inhouseStudies.storm.library+String.raw`
float cloudInterior(vec3 p,float time,float stormPhase) {
  vec3 wind=vec3(.16,-.026,.28)*time;
  vec3 domain=p*vec3(1.22,1.62,.78)+wind;
  vec3 warp=vec3(gmN(domain*.66+vec3(4,9,1)),gmN(domain*.52+vec3(2,4,8)),gmN(domain*.55-vec3(6,2,3)))-.5;
  vec3 curl=domain+warp*1.37;
  float bank=gmN(curl*.68+4.0);
  float shoulder=gmN(curl*1.83-8.6);
  float wisps=gmN(curl*vec3(3.4,4.2,3.3)+9.2);
  float seam=gmN(p*vec3(.81,1.61,.64)+wind*.70);
  float mass=.49*bank+.31*shoulder+.20*wisps;
  float slab=.15-p.y*.135+.07*stormPhase;
  float pocket=smoothstep(.25,.61,seam+.20*shoulder);
  return smoothstep(.46,.70,mass+slab)*mix(.32,1.,pocket);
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
  float depth=.18;
  float remaining=1.;
  vec3 color=vec3(0.);
  vec3 base=mix(vec3(.17,.24,.21),vec3(.09,.17,.20),stormPhase);
  for(int i=0;i<72;i++){
    vec3 p=eye+depth*ray;
    float amount=cloudInterior(p,time,stormPhase);
    float stepLength=.095+depth*.040;
    if(amount>.006){
      float upper=cloudInterior(p+light*.42,time,stormPhase);
      float broadShade=cloudInterior(p+light*.91,time,stormPhase);
      float edge=clamp((amount-upper)*3.75,-.37,.57);
      float lighting=clamp(.62+edge-.40*broadShade,.12,1.18);
      float exposed=smoothstep(-1.28,.63,p.y+1.75*(gmN(p*.86+8.)-.40)+.35*(gmN(p*2.3+19.)-.5));
      vec3 shade=mix(vec3(.17,.32,.247),vec3(.89,.84,.56),exposed);
      shade=mix(shade,mix(vec3(.082,.17,.22),vec3(.63,.69,.59),exposed),stormPhase*.52);
      float pulse=pow(max(0.,sin(time*.89+cut*2.12)),30.);
      shade=shade*(.50+.75*lighting)
        +stormPhase*pulse*vec3(.59,.44,.23)*smoothstep(.47,.69,gmN(p*.61+3.8));
      float opacity=1.-exp(-amount*stepLength*1.62);
      color+=remaining*opacity*mix(shade,base,1.-exp(-depth*.073));
      remaining*=1.-opacity;
      if(remaining<.012) break;
    }
    depth+=stepLength;
  }
  vec3 lit=max(color+remaining*base,vec3(0));
  vec3 graded=pow(lit/(.87+.25*lit),vec3(.61));
  float cutFade=1.-.25*(1.-stormPhase)*smoothstep(.432,.50,abs(chapter-.5));
  return graded*cutFade*(1.-.17*dot(uv,uv));
}
`;

const rockField=String.raw`
float ashRockField(vec2 p) {
  vec2 q=mat2(.84,.54,-.54,.84)*p;
  q+=.27*(vec2(gmN(vec3(q*.68,1.1)),gmN(vec3(q*.71,7.4)))-.5);
  float ridge=abs(2.*gmN(vec3(q*vec2(1.20,1.78),7.3))-1.);
  float plate=gmN(vec3(q*vec2(1.98,1.35)+2.7,1.9));
  float cleavage=abs(2.*gmN(vec3(q*vec2(3.14,3.91)-6.6,2.5))-1.);
  float notch=1.-smoothstep(.035,.24,cleavage);
  return .35*pow(ridge,.69)+.41*smoothstep(.18,.70,plate)-.11*notch;
}
`;
const rockLibrary=inhouseStudies.volcanic.library
.replace('float gmTerrain(',rockField+'float gmTerrain(')
.replace('return -1.1+cone-cavity+1.05*ridge*ridge+.97*gmF(vec3(p*.70,8.));',
  'return -.9+2.65*gmF(vec3(p*.145,3.7))+.68*ridge*ridge+1.10*gmF(vec3(p*.91,8.))+.32*cone-.22*cavity+1.16*exp(-dot((p-vec2(4.1,4.05))*vec2(.76,.43),(p-vec2(4.1,4.05))*vec2(.76,.43)))+ashRockField(p);'
)+String.raw`
float traceAsh(vec3 eye,vec3 ray) {
  float at=.03;
  float gap=eye.y-gmTerrain(eye.xz,true);
  for(int i=0;i<148;i++){
    vec3 p=eye+ray*at;
    if(p.y>7.2 && ray.y>0.) break;
    float span=clamp(gap*.50,.012,mix(.78,2.4,smoothstep(18.,55.,at)));
    float next=at+span;
    vec3 probe=eye+ray*next;
    float h=probe.y-gmTerrain(probe.xz,true);
    if(h<=0.){
      float lo=at,hi=next;
      for(int j=0;j<7;j++){
        float mid=(lo+hi)*.5;
        vec3 q=eye+ray*mid;
        if(q.y>gmTerrain(q.xz,true)) lo=mid;else hi=mid;
      }
      return (lo+hi)*.5;
    }
    if(h<.002+next*.00011) return next;
    if(next>91.) break;
    gap=h;
    at=next;
  }
  return -1.;
}
void ashCamera(float time,out vec3 eye,out mat3 camera) {
  vec2 path=vec2(4.8+2.4*sin(time*.19),8.4-time*.62);
  float lo=gmTerrain(path+vec2(0,-.62),true);
  float hi=gmTerrain(path+vec2(0,.62),true);
  float center=gmTerrain(path,true);
  eye=vec3(path.x,max(center+.59,(lo+hi+2.*center)*.25+.92),path.y);
  vec3 forward=normalize(vec3(-.31+.13*sin(time*.21),-.214,-1.));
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
  float depth=traceAsh(eye,ray);
  if(depth<0.) return gmTone(sky);
  vec3 p=eye+depth*ray;
  float eps=.014+depth*.0017,h=gmTerrain(p.xz,true);
  vec3 n=normalize(vec3(h-gmTerrain(p.xz+vec2(eps,0),true),eps,h-gmTerrain(p.xz+vec2(0,eps),true)));
  float relief=gmN(p*8.4);
  vec2 ripple=vec2(gmN((p+vec3(eps,0,0))*8.4),gmN((p+vec3(0,0,eps))*8.4));
  float bump=.064*(1.-smoothstep(7.,23.,depth))/eps;
  n=normalize(n+bump*vec3(relief-ripple.x,0.,relief-ripple.y));
  float erosion=gmF(p*vec3(2.2,1.42,2.2));
  float grit=gmN(p*10.8);
  float slabs=gmN(vec3(p.x*.81,p.y*3.2+p.z*.29,p.z*.88));
  float joint=abs(2.*gmN(vec3(.71*p.x+p.z*.46,2.8*p.y,.92*p.z))-1.);
  float fissure=1.-smoothstep(.021,.091,joint);
  float chips=gmN(p*vec3(16.8,22.0,16.8));
  float grainFade=1.-smoothstep(10.,32.,depth);
  float pores=abs(gmN(p*43.1)*2.-1.);
  float fracturedDust=gmN(p*vec3(24.,58.,24.));
  float aggregate=mix(.68,1.28,smoothstep(.22,.75,.47*pores+.53*fracturedDust));
  float pits=abs(2.*gmN(p*vec3(6.5,12.,6.5))-1.);
  float warm=smoothstep(.29,.62,gmF(p*.71+8.2));
  vec3 rock=mix(vec3(.081,.079,.073),vec3(.71,.65,.52),smoothstep(.25,.70,.72*erosion+.28*grit));
  float moss=smoothstep(.35,.71,n.y)*smoothstep(.33,.61,gmF(p*.49+9.9));
  rock=mix(rock,vec3(.26,.31,.10),moss*.93);
  rock*=mix(.59,1.30,.29*pits+.23*grit+.48*slabs)*(1.-.30*fissure)*mix(1.,mix(.61,1.41,smoothstep(.26,.70,chips)),grainFade);
  rock*=mix(1.,aggregate,1.-smoothstep(4.5,13.,depth));
  float vent=gmF(vec3(.63*p.x,.37*p.z,8.1));
  float glow=smoothstep(.49,.75,vent)*smoothstep(.34,.71,warm)*(1.-smoothstep(.48,1.,n.y));
  float direct=max(0.,dot(sun,n));
  float shade=1.;
  for(int i=1;i<=6;i++){
    float offset=.14*float(i*i);
    vec3 at=p+sun*offset;
    shade=min(shade,smoothstep(-.06,.23,at.y-gmTerrain(at.xz,true)));
  }
  vec3 color=rock*(vec3(.163,.183,.196)+shade*direct*vec3(1.83,1.56,1.13));
  color+=glow*vec3(1.45,.36,.071);
  float smokeTransmission=1.;
  vec3 smokeLight=vec3(0);
  float pathLength=min(depth,29.);
  for(int i=0;i<7;i++){
    float distance=pathLength*(float(i)+.50)/7.;
    vec3 q=eye+ray*distance;
    float signal=gmF(vec3(.63*q.x,.37*q.z,8.1));
    float above=max(0.,q.y-mix(p.y,eye.y,.28));
    float plume=gmF(q*vec3(1.14,.61,.98)-vec3(time*.12,time*.17,0));
    float density=smoothstep(.55,.72,signal)*smoothstep(.42,.69,plume)*exp(-above*.37);
    float opacity=1.-exp(-density*pathLength*.080);
    vec3 scattered=mix(vec3(.23,.229,.217),vec3(.68,.52,.37),smoothstep(.2,.84,plume));
    smokeLight+=smokeTransmission*scattered*opacity;
    smokeTransmission*=1.-opacity;
  }
  color=smokeLight+color*smokeTransmission;
  color=mix(color,sky,max(1.-exp(-depth*.009),smoothstep(51.,105.,depth)));
  if(uGeoOn<.5){
    vec3 older;
    mat3 previous;
    ashCamera(time-.065,older,previous);
    vec3 oldPos=transpose(previous)*(p-older);
    if(oldPos.z>.15){
      vec2 motion=((1.48*oldPos.xy/oldPos.z)-uv)*vec2(size.y/size.x,1.);
      vec2 code=round(clamp(motion*(.24+.58*smoothstep(4.,12.,time)),-.14,.14)*(32766./.14)+32768.);
      velocity=vec4(floor(code/256.),mod(code,256.))/255.;
    }
  }
  return gmTone(color)*(1.-.16*dot(uv,uv));
}
`;

export const stormStudy={...inhouseStudies.storm,initialWidth:544,library:stormLibrary,
  source:'o=vec4(stormInterior((FC.xy-.5*r)/r.y,t),1.);'};
export const volcanicStudy={...inhouseStudies.volcanic,library:rockLibrary,
  source:'o=vec4(volcanicFlight(FC.xy,r,t,motionField),1.);',
  depthMotionBlur:true,motionFalloff:1.,initialWidth:544};
