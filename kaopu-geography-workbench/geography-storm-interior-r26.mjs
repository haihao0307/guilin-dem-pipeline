import {inhouseStudies} from './geography-inhouse-studies-r15.mjs';

const stormLibrary=inhouseStudies.storm.library+String.raw`
float cloudInterior(vec3 p,float time,float stormPhase) {
  vec3 wind=vec3(.16,-.026,.28)*time;
  vec3 domain=p*vec3(1.22,1.62,.78)+wind;
  vec3 warp=vec3(gmN(domain*.66+vec3(4,9,1)),gmN(domain*.52+vec3(2,4,8)),gmN(domain*.55-vec3(6,2,3)))-.5;
  vec3 curl=domain+warp*1.47;
  curl.y+=.47*sin(.79*curl.z+.46*curl.x);
  float bank=gmN(curl*.68+4.0);
  float shoulder=gmN(curl*1.83-8.6);
  float wisps=gmN(curl*vec3(3.4,4.2,3.3)+9.2);
  float seam=gmN(p*vec3(.81,1.61,.64)+wind*.70);
  float mass=.47*bank+.29*shoulder+.16*wisps+.08*gmN(curl*6.5+2.7);
  float slab=.13-p.y*.109+.07*stormPhase;
  float pocket=smoothstep(.25,.61,seam+.20*shoulder);
  return smoothstep(.46,.70,mass+slab)*mix(.24,1.,pocket);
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
  float depth=.255+.075*gmHash(vec3(gl_FragCoord.xy,6.2));
  float remaining=1.;
  vec3 color=vec3(0.);
  vec3 base=mix(vec3(.17,.24,.21),vec3(.09,.17,.20),stormPhase);
  for(int i=0;i<72;i++){
    vec3 p=eye+depth*ray;
    float amount=cloudInterior(p,time,stormPhase);
    float stepLength=.094+depth*.036;
    if(amount>.006){
      float upper=cloudInterior(p+light*.29,time,stormPhase);
      float broadShade=cloudInterior(p+light*1.18,time,stormPhase);
      float edge=clamp((amount-upper)*4.1,-.41,.58);
      float lighting=clamp(.62+edge-.40*broadShade,.12,1.18);
      float exposed=smoothstep(-1.28,.63,p.y+1.75*(gmN(p*.86+8.)-.40)+.35*(gmN(p*2.3+19.)-.5));
      vec3 shade=mix(vec3(.20,.35,.25),vec3(.94,.87,.60),exposed);
      shade=mix(shade,mix(vec3(.082,.17,.22),vec3(.63,.69,.59),exposed),stormPhase*.52);
      float pulse=pow(max(0.,sin(time*.89+cut*2.12)),30.);
      shade=shade*(.50+.75*lighting)
        +stormPhase*pulse*vec3(.59,.44,.23)*smoothstep(.47,.69,gmN(p*.61+3.8));
      float opacity=1.-exp(-amount*stepLength*1.62);
      color+=remaining*opacity*mix(shade,base,1.-exp(-depth*.061));
      remaining*=1.-opacity;
      if(remaining<.012) break;
    }
    depth+=stepLength;
  }
  vec3 lit=max(color+remaining*base,vec3(0));
  vec3 graded=pow(lit/(.87+.25*lit),vec3(.61));
  float cutFade=1.-.39*(1.-stormPhase)*smoothstep(.432,.50,abs(chapter-.5));
  return graded*cutFade*(1.-.17*dot(uv,uv));
}
`;

export const stormCanopy={...inhouseStudies.storm,initialWidth:544,library:stormLibrary,
  source:'o=vec4(stormInterior((FC.xy-.5*r)/r.y,t),1.);'};
