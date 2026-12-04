export const beechFlight={
  name:'林冠寻巢',english:'Canopy Nest Flight',high:true,initialWidth:544,travel:[11,10,20],stride:.45,
  source:'o=vec4(beechScene((FC.xy-.5*r)/r.y,t),1.);',
  sourceNote:'林冠、飞鸟和季相为独立实现 · 视觉学习自 Yuri Artiukh 的 Nest',
  library:String.raw`
float woodHash(vec3 p) {
  p=fract(p*vec3(.1381,.1169,.1373));
  p+=dot(p,p.yzx+21.72);
  return fract((p.x+p.y)*p.z);
}
float woodNoise(vec3 p) {
  vec3 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  vec4 a=vec4(woodHash(i),woodHash(i+vec3(1,0,0)),woodHash(i+vec3(0,1,0)),woodHash(i+vec3(1,1,0)));
  vec4 b=vec4(woodHash(i+vec3(0,0,1)),woodHash(i+vec3(1,0,1)),woodHash(i+vec3(0,1,1)),woodHash(i+1.));
  vec4 h=mix(a,b,f.z);
  return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y);
}
float woodEllipsoid(vec2 p,vec2 radius) {
  return length(p/radius);
}
vec3 foliageSeason(float time,float light) {
  float autumn=smoothstep(17.,23.,time);
  float winter=smoothstep(37.,43.,time);
  vec3 leaf=mix(vec3(.019,.050,.022),vec3(.245,.34,.061),light);
  vec3 copper=mix(vec3(.061,.037,.017),vec3(.47,.245,.060),light);
  return mix(mix(leaf,copper,autumn),vec3(.108,.133,.111)*(.60+light),winter);
}
void traceLimb(vec3 eye,vec3 ray,vec3 a,vec3 b,float thick,float taper,
               inout float best,inout vec3 color) {
  vec3 axis=b-a;
  float len=length(axis);
  axis/=len;
  vec3 diff=eye-a;
  vec3 dv=ray-axis*dot(ray,axis);
  vec3 ov=diff-axis*dot(diff,axis);
  float k=dot(dv,dv);
  if(k<.0001) return;
  float mid=-dot(dv,ov)/k;
  float along=dot(diff+ray*mid,axis);
  float radius=thick*mix(1.,taper,clamp(along/len,0.,1.));
  float residue=radius*radius-dot(ov+mid*dv,ov+mid*dv);
  if(residue<=0.) return;
  float s=mid-sqrt(residue/k);
  along=dot(diff+ray*s,axis);
  if(s<=.02||s>=best||along<0.||along>len) return;
  vec3 world=eye+s*ray;
  vec3 n=normalize(world-a-axis*along);
  float lit=max(0.,dot(n,normalize(vec3(.31,.86,.40))));
  float bark=woodNoise(vec3(world.x*12.,world.y*1.4,world.z*12.));
  color=vec3(.042,.067,.063)*mix(.60,1.35,bark)*(.52+1.25*lit);
  best=s;
}
void traceCrown(vec3 eye,vec3 ray,vec3 center,vec3 radius,float time,
                inout float best,inout vec3 color) {
  vec3 offset=(eye-center)/radius,dir=ray/radius;
  float mid=-dot(dir,offset)/dot(dir,dir);
  float d=1.-dot(offset+mid*dir,offset+mid*dir);
  if(d<0.||mid<0.) return;
  float arc=sqrt(d/dot(dir,dir));
  float entry=max(.02,mid-arc);
  if(entry>=best) return;
  for(int i=0;i<4;i++){
    float span=entry+(float(i)+.26)*arc*.45;
    if(span>=best) break;
    vec3 p=eye+ray*span;
    vec3 leaf=p+vec3(.12*sin(time*.9+p.y),0.,.11*cos(time*.66+p.x));
    float branch=woodNoise(leaf*1.58+5.0);
    float detail=woodNoise(leaf*5.7)*.65+woodNoise(leaf*12.9)*.35;
    float keep=.465+.25*smoothstep(37.,43.,time);
    float edge=dot((p-center)/radius,(p-center)/radius);
    if(branch*.60+detail*.40>keep+.13*edge){
      float n=woodNoise(leaf*3.4+vec3(0,.48,0));
      float transmission=smoothstep(.25,.85,n*.69+.29*detail);
      color=foliageSeason(time,transmission)*(.49+.89*detail);
      best=span;
      break;
    }
  }
}
float birdWing(vec2 p,float beat) {
  float x=abs(p.x);
  float z=p.y;
  float sweep=.28*x+.08*x*x;
  float flex=beat*(.21*x+.17*x*x);
  float arm=woodEllipsoid(vec2(x-.48,z-sweep-flex),vec2(.61,.21));
  float profile=1.-smoothstep(.96,1.05,arm);
  for(int j=0;j<6;j++){
    float f=float(j);
    float feather=woodEllipsoid(vec2(x-(.70+.106*f),z-(.27+.061*f)-flex),vec2(.29-.017*f,.096-.005*f));
    profile=max(profile,1.-smoothstep(.89,1.07,feather));
  }
  return profile;
}
vec3 beechScene(vec2 uv,float time) {
  vec3 eye=vec3(.21*sin(time*.4),1.25,time*.58);
  vec3 forward=normalize(vec3(.09*sin(time*.33),.72,1.));
  vec3 right=normalize(cross(vec3(0,1,0),forward));
  vec3 up=cross(forward,right);
  vec3 view=vec3(uv,1.08);
  if(uGeoOn>.5){
    view=geoLens(view);
    eye+=right*uGeoOffset.x+up*uGeoOffset.y+forward*uGeoOffset.z;
    eye.y=max(.65,eye.y);
  }
  vec3 ray=normalize(right*view.x+up*view.y+forward*view.z);
  vec3 sun=normalize(vec3(.035,.81,.58));
  float facing=max(0.,dot(ray,sun));
  vec3 sky=mix(vec3(.12,.24,.24),vec3(.86,.89,.70),pow(facing,6.));
  sky+=vec3(.57,.44,.25)*pow(facing,46.);
  float best=65.;
  vec3 color=sky;
  if(ray.y<-.006){
    best=min(best,-eye.y/ray.y);
    vec3 floorPoint=eye+ray*best;
    color=vec3(.037,.054,.029)*(.5+woodNoise(floorPoint*2.3));
  }
  float row=floor(eye.z/4.5);
  for(int i=-1;i<5;i++){
    for(int side=0;side<2;side++){
      float signX=float(side)*2.-1.;
      float band=row+float(i);
      vec3 rnd=vec3(woodHash(vec3(band,side,1)),woodHash(vec3(band,side,2)),woodHash(vec3(band,side,3)));
      vec3 root=vec3(signX*(2.55+rnd.x*3.25),-.3,band*4.5+rnd.y*2.4);
      float height=8.35+4.65*rnd.z;
      vec3 fork=root+vec3(signX*(-.8+1.2*rnd.z),height*.50,-.46);
      vec3 crown=root+vec3(signX*.96,height,1.52*(rnd.y-.52));
      vec3 arm=fork+vec3(-signX*(1.7+1.5*rnd.x),3.4,1.4*(rnd.z-.44));
      traceLimb(eye,ray,root,fork,.25+.31*rnd.y,.68,best,color);
      traceLimb(eye,ray,fork,crown,.18+.20*rnd.y,.18,best,color);
      traceLimb(eye,ray,fork,arm,.15+.14*rnd.y,.14,best,color);
      traceLimb(eye,ray,arm,arm+vec3(-signX*1.1,2.,1.3),.09,.15,best,color);
      vec3 crossLimb=mix(fork,crown,.37);
      traceLimb(eye,ray,crossLimb,crossLimb+vec3(-signX*1.9,1.7,-1.46),.072,.13,best,color);
      traceCrown(eye,ray,crown+vec3(-signX*.89,-.72,0),vec3(3.00,2.33,2.94),time,best,color);
      traceCrown(eye,ray,arm+vec3(-signX*.24,.87,.60),vec3(2.15,1.62,2.19),time,best,color);
    }
  }
  // A wingbeat changes the silhouette as the bird crosses the opening.
  if(ray.y>.055) {
    float distance=(6.85-eye.y)/ray.y;
    if(distance>.05&&distance<best){
      vec3 p=eye+ray*distance;
      vec2 center=vec2(.64*sin(time*.76),time*.58+4.62+.26*cos(time*.77));
      vec2 local=(p.xz-center)*mat2(.985,-.172,.172,.985);
      float body=1.-smoothstep(.95,1.07,woodEllipsoid(local,vec2(.173,.41)));
      float head=1.-smoothstep(.93,1.08,woodEllipsoid(local-vec2(0,.37),vec2(.105,.142)));
      float tail=1.-smoothstep(.94,1.07,woodEllipsoid(local+vec2(0,.40),vec2(.19,.23)));
      float outline=max(max(body,tail),max(head,birdWing(local,sin(time*3.3)*.78)));
      if(outline>.12){
        vec3 plumage=vec3(.032,.045,.039)*mix(.67,1.32,woodNoise(vec3(local*19.,.82)));
        color=mix(color,plumage,outline);
        best=mix(best,distance,outline);
      }
    }
  }
  if(best<65.){
    float haze=1.-exp(-best*.038);
    vec3 air=mix(vec3(.095,.22,.20),vec3(.39,.48,.38),pow(facing,6.));
    color=mix(color,air,.76*haze);
  }
  float lightVolume=0.;
  float path=min(best,22.);
  for(int i=0;i<10;i++){
    float d=path*(float(i)+.52)/10.;
    vec3 p=eye+ray*d;
    if(p.y>=13.) break;
    vec3 lit=p+sun*(13.-p.y)/sun.y;
    vec2 screen=vec2(lit.x+.21*lit.z,lit.z);
    float gap=woodNoise(vec3(screen*vec2(1.60,.87),.73));
    float opening=smoothstep(.52,.76,gap)*exp(-.097*abs(lit.x));
    lightVolume+=opening*exp(-d*.048)*path*.077;
  }
  color+=vec3(.10,.165,.156)*lightVolume*(.21+.79*pow(facing,6.));
  return pow(max(color,0.)/(.84+max(color,0.)*.23),vec3(.84))*(1.-.28*dot(uv,uv));
}
`
};
