// KAOPU procedural scenes. Original terrain, density, shading and camera functions.
const common=`float gmHash(vec3 p) {
  p=fract(p*.1031+vec3(.17,.31,.57));
  p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
float gmN(vec3 p) {
  vec3 i=floor(p),f=fract(p),u=f*f*(3.-2.*f);
  vec4 a=vec4(gmHash(i),gmHash(i+vec3(1,0,0)),gmHash(i+vec3(0,1,0)),gmHash(i+vec3(1,1,0)));
  vec4 b=vec4(gmHash(i+vec3(0,0,1)),gmHash(i+vec3(1,0,1)),gmHash(i+vec3(0,1,1)),gmHash(i+1.));
  vec4 h=mix(a,b,u.z);
  return mix(mix(h.x,h.y,u.x),mix(h.z,h.w,u.x),u.y);
}
float gmF(vec3 p) {
  float a=.54,f=0.;
  for(int i=0;i<4;i++){f+=a*gmN(p);p=p*2.03+vec3(8.7,3.4,5.8);a*=.46;}
  return f;
}
vec3 gmRay(vec2 uv,vec3 eye,vec3 target,float lens){
  vec3 f=normalize(target-eye),right=normalize(cross(f,vec3(0,1,0))),up=cross(right,f);
  vec3 local=vec3(uv,lens);
  if(uGeoOn>.5)local=geoLens(local);
  return normalize(right*local.x+up*local.y+f*local.z);
}
vec3 gmEye(vec3 eye,vec3 target){
  vec3 f=normalize(target-eye),r=normalize(cross(f,vec3(0,1,0))),u=cross(r,f);
  if(uGeoOn>.5)eye+=r*uGeoOffset.x+u*uGeoOffset.y+f*uGeoOffset.z;
  return eye;
}
vec3 gmTone(vec3 c){
  c=max(c,0.);
  return pow(c/(.86+c),vec3(.4545));
}
`;
const weather=common+`float gmWeatherDensity(vec3 p,float t,bool ember){
  vec3 drift=vec3(t*.119,0.,-t*.086);
  vec3 q=p*vec3(.39,.58,.37)+drift;
  float offset=gmN(q*.49+vec3(2.8,-1.3,5.));
  float swell=gmF(q+vec3(offset*.78));
  float shell=smoothstep(-.32,.57,p.y)*(1.-smoothstep(1.34,3.55,p.y));
  float cluster=gmN(vec3(p.xz*.15,.67));
  float width=ember?.57:.59;
  return clamp((swell+.31*cluster-width)*4.2,0.,1.)*shell;
}
vec3 gmWeather(vec2 uv,float t,bool ember){
  vec3 eye=ember?vec3(.66+sin(t*.094)*1.3,-.44,-5.4+t*.115):vec3(-1.9+1.26*sin(t*.067),-.61,-7.1+t*.11);
  vec3 target=eye+vec3(ember?.20:-.12,ember?1.00:1.14,4.);
  vec3 rd=gmRay(uv,eye,target,1.39);
  eye=gmEye(eye,target);
  vec3 sun=normalize(ember?vec3(-.32,.20,.68):vec3(-.39,.55,.73));
  float horizon=pow(1.-abs(rd.y),2.);
  float disk=pow(max(dot(rd,sun),0.),36.);
  vec3 sky=ember?mix(vec3(.035,.010,.012),vec3(.25,.051,.025),horizon)
                :mix(vec3(.045,.088,.179),vec3(.33,.47,.60),horizon);
  sky+=disk*(ember?vec3(1.06,.19,.040):vec3(.54,.57,.48));
  vec3 sum=vec3(0);
  float transmission=1.,s=.21+.12*gmHash(vec3(gl_FragCoord.xy,9.));
  for(int i=0;i<72;i++){
    if(transmission<.023||s>32.)break;
    float stepSize=.20+s*.030;
    vec3 point=eye+rd*s;
    float density=gmWeatherDensity(point,t,ember);
    if(density>.005){
      float shadow=gmWeatherDensity(point+sun*.58,t,ember)+gmWeatherDensity(point+sun*1.44,t,ember)*.58;
      float lightFade=exp(-shadow*(ember?3.8:2.95));
      float edge=clamp(1.6*(density-gmWeatherDensity(point+sun*.90,t,ember)),0.,1.);
      vec3 deep=ember?vec3(.065,.012,.014):vec3(.067,.105,.169);
      vec3 lit=ember?vec3(1.92,.31,.061):vec3(1.00,1.20,1.42);
      vec3 col=deep+lit*(lightFade*.34+edge*.89);
      if(ember){
        float heat=gmN(point*.32+vec3(7.,1.,t*.037));
        col+=vec3(1.38,.17,.035)*smoothstep(.47,.78,heat)*exp(-max(point.y,0.)*.62)*.45;
      }else{
        float pulse=pow(max(0.,sin(t*1.1+1.1)),32.)*smoothstep(.48,.8,gmN(point*.42+3.4));
        col+=vec3(.35,.55,1.)*pulse*.72;
      }
      float a=1.-exp(-density*stepSize*(ember?2.55:2.10));
      col=mix(col,sky,1.-exp(-s*.034));
      sum+=transmission*a*col;
      transmission*=1.-a;
    }
    s+=stepSize;
  }
  vec3 color=sum+sky*transmission;
  return gmTone(color*(1.-.16*dot(uv,uv)));
}
`;
const terrain=common+`float gmTerrain(vec2 p,bool volcano){
  if(volcano){
    vec2 q=p-vec2(1.5,1.7);
    float radius=length(q);
    float cone=6.2*exp(-radius*.097);
    float cavity=4.1*(1.-smoothstep(2.4,7.2,radius));
    float ridge=1.-abs(2.*gmN(vec3(p*.31,2.))-1.);
    return -1.1+cone-cavity+1.05*ridge*ridge+.97*gmF(vec3(p*.70,8.));
  }
  float ridge=(1.-abs(2.*gmN(vec3(p*.068,3.))-1.));
  float peaks=(1.-abs(2.*gmF(vec3(p*.118,6.))-1.));
  float valley=abs(p.x-4.3*sin(p.y*.069));
  float wall=smoothstep(1.2,19.,valley);
  return -1.8+wall*(2.4+6.*pow(ridge,2.8)+4.6*pow(peaks,3.))+1.45*gmF(vec3(p*.32,5.));
}
float gmTrace(vec3 eye,vec3 rd,bool fire){
  float s=.12,prev=s;
  for(int i=0;i<94;i++){
    vec3 p=eye+s*rd;
    float h=p.y-gmTerrain(p.xz,fire);
    if(h<.008){
      float a=prev,b=s;
      for(int j=0;j<5;j++){float m=(a+b)*.5;vec3 q=eye+rd*m;if(q.y>gmTerrain(q.xz,fire))a=m;else b=m;}
      return .5*(a+b);
    }
    prev=s;s+=clamp(h*(fire?.45:.30),.035,2.85);
    if(s>145.)break;
  }
  return -1.;
}
vec3 gmLand(vec2 uv,float t,bool fire){
  vec3 eye=fire?vec3(10.9-.63*sin(t*.13),7.2,10.8+.75*cos(t*.12))
               :vec3(1.3+4.3*sin(t*.12),8.2+.58*sin(t*.095),-13.+t*.72);
  vec3 target=fire?vec3(1.6,3.3,1.8):eye+vec3(.58*sin(t*.09),-2.85,11.);
  vec3 rd=gmRay(uv,eye,target,1.41);
  eye=gmEye(eye,target);
  vec3 sun=normalize(fire?vec3(-.64,.57,-.35):vec3(-.63,.66,.44));
  float halo=pow(max(0.,dot(rd,sun)),14.);
  float up=pow(max(rd.y,0.),.36);
  vec3 sky=fire?mix(vec3(.36,.20,.14),vec3(.095,.10,.13),up):mix(vec3(.53,.69,.795),vec3(.09,.28,.54),up);
  sky+=halo*(fire?vec3(.83,.36,.10):vec3(1.,.83,.57))*.62;
  float clouds=smoothstep(.47,.71,gmF(vec3(rd.xz*vec2(7.,5.)/max(.25,rd.y+.34)+t*.028,2.)));
  sky=mix(sky,sky*.67+vec3(.28,.28,.29),clouds*smoothstep(.015,.29,rd.y)*.46);
  float s=gmTrace(eye,rd,fire);
  if(s<0.)return gmTone(sky);
  vec3 p=eye+s*rd;
  float f=max(.028,s*.0019);
  float h=gmTerrain(p.xz,fire);
  vec3 n=normalize(vec3(h-gmTerrain(p.xz+vec2(f,0),fire),f,h-gmTerrain(p.xz+vec2(0,f),fire)));
  float slope=n.y;
  float macro=gmF(vec3(p.xz*.27,5.4));
  float fine=(gmN(p*3.3)-.5)*(.27/(1.+s*.03));
  vec3 surface;
  float glow=0.;
  if(fire){
    float radius=length(p.xz-vec2(1.5,1.7));
    float ash=smoothstep(.27,.65,macro+fine);
    surface=mix(vec3(.047,.039,.040),vec3(.38,.31,.245),ash*.84);
    float fracture=1.-smoothstep(.035,.18,abs(gmN(p*2.7)*2.-1.));
    float lake=1.-smoothstep(2.3,4.25,radius+.52*(macro-.5));
    float channel=exp(-abs(p.x-1.5-sin(p.z*.51)*1.14)*4.)*smoothstep(2.1,4.2,p.z)*(1.-smoothstep(11.,15.,p.z));
    glow=max(lake*.78,channel*.45)*mix(.31,1.2,fracture)*(.78+.19*sin(t*.85+macro*12.));
  }else{
    float heightSnow=smoothstep(4.1,6.9,p.y+macro*.85);
    float snow=heightSnow*smoothstep(.45,.86,slope+fine*.64);
    vec3 stone=mix(vec3(.105,.118,.135),vec3(.34,.33,.28),clamp(macro+fine,0.,1.));
    vec3 moss=mix(vec3(.075,.14,.101),vec3(.23,.29,.15),macro);
    surface=mix(mix(stone,moss,(1.-heightSnow)*smoothstep(.52,.91,slope)),vec3(.77,.85,.93),snow);
  }
  float shade=1.;
  for(int i=1;i<=8;i++){
    float k=float(i),span=.30*k*k;
    vec3 q=p+n*.07+sun*span;
    shade=min(shade,smoothstep(-.08,.31,(q.y-gmTerrain(q.xz,fire))/max(.7,span*.23)));
  }
  float lam=max(0.,dot(n,sun));
  vec3 color=surface*(vec3(.30,.40,.55)+max(.19,shade)*lam*vec3(1.21,1.03,.79));
  color+=vec3(3.5,.37,.018)*glow+vec3(1.8,.105,.005)*pow(glow,2.);
  float haze=1.-exp(-s*(fire?.012:.008));
  color=mix(color,sky,haze*.88);
  return gmTone(color*(1.-.14*dot(uv,uv)));
}
`;
const uv='(FC.xy-.5*r)/r.y';
export const inhouseStudies={
  hell:{name:'地狱云层',english:'Infernal Cloudscape',high:true,travel:[7,3,14],stride:.27,
    source:'o=vec4(gmWeather('+uv+',t,true),1.);',library:weather},
  volcanic:{name:'火山地貌',english:'Volcanic Terrain',high:true,travel:[12,6,26],stride:.55,
    source:'o=vec4(gmLand('+uv+',t,true),1.);',library:terrain},
  storm:{name:'风暴云层',english:'Storm Clouds',high:true,travel:[7,3,14],stride:.27,
    source:'o=vec4(gmWeather('+uv+',t,false),1.);',library:weather},
  elevated:{name:'高山飞越',english:'Alpine Flyover',high:true,travel:[20,9,35],stride:.8,
    source:'o=vec4(gmLand('+uv+',t,false),1.);',library:terrain}
};

