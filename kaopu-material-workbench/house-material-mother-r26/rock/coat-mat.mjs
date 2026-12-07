// A continuous moss bed, rooted hummocks, and whole rooted leaf crowns.
// These dimensions are expressed in the carrier's world scale.
export const anchoredCoat = `
uniform vec3 uKaopuCoatBudget;
uniform int uKaopuCrownCount;
vec3 kaopuMossSupportDirection(vec3 point, vec3 visibleNormal, float unitSize);

vec4 kaopuMatProfile(vec3 field, vec3 normal, float unitSize) {
  float margin=kaopuMossCoverage(field,normal);
  float colony=smoothstep(.04,.67,margin);
  float bank=smoothstep(.19,.79,.52*field.y+.30*field.z+.18*field.x);
  float relief=mix(.31,1.42,bank);
  float height=unitSize*uKaopuFiberLength*.018*colony*relief*smoothstep(0.,.53,uKaopuMossGrowth);
  return vec4(height,colony,field.x,field.z);
}

vec3 kaopuMatPigment(vec3 p, vec4 colonySample, float pixel, float unitSize) {
  float field=kaopuMossNoise(p*(65./unitSize));
  float visible=1.-smoothstep(.0012,.0042,pixel/unitSize);
  float nap=mix(.5,kaopuMossNoise(p*(211./unitSize)+6.67),visible);
  vec3 dryOld=vec3(.042,.041,.019);
  vec3 grown=mix(vec3(.023,.042,.013),vec3(.081,.098,.029),.44*field+.56*colonySample.w);
  vec3 base=mix(dryOld,grown,smoothstep(.04,.65,colonySample.y));
  return base*mix(.83,1.19,nap)*mix(.80,1.16,colonySample.z);
}

// The root's two chart coordinates stay fixed. Project along the third, then
// verify the residual before permitting any of its blades into the frame.
bool kaopuContactRoot(vec3 guess, vec3 axis, float normalAlong, float unitSize, out vec3 root) {
  float base=0.;
  float gradient=normalAlong;
  float step=.0032*unitSize;
  root=guess;
  for (int probe=0;probe<=int(uKaopuCoatBudget.y);probe++) {
    vec3 offset=probe==1 ? axis*step : vec3(0.);
    float signedDistance=kaopuMossRootField(root+offset);
    if (probe==0) {
      base=signedDistance;
      if (abs(base)>.037*unitSize) return false;
    } else if (probe==1) {
      gradient=(signedDistance-base)/step;
      if (gradient*normalAlong<.07) return false;
      float correction=base/gradient;
      if (abs(correction)>.031*unitSize) return false;
      root-=axis*correction;
    } else if (probe==2) {
      root-=axis*clamp(signedDistance/gradient,-.011*unitSize,.011*unitSize);
    } else {
      if (abs(signedDistance)/max(abs(gradient),.20)>.0018*unitSize) return false;
    }
  }
  return true;
}

// Single sided geometric intersection works on either side of the blade. The
// blade's width collapses to zero at both ends and the normal follows its curl.
void kaopuMatBlade(vec3 ro, vec3 rd, vec3 start, vec3 end, vec3 across,
                  float width, float pixel, float maturity, float age,
                  inout vec4 appearance, inout float nearest) {
  vec3 axis=end-start;
  vec3 lamina=normalize(cross(across,axis));
  float toward=dot(lamina,rd);
  if (abs(toward)<.055) return;
  float depth=dot(start-ro,lamina)/toward;
  if (depth<=0. || depth>=nearest) return;
  vec3 point=ro+rd*depth;
  vec3 local=point-start;
  float u=dot(local,axis)/dot(axis,axis);
  if (u<=0. || u>=1.) return;
  float v=dot(local,across);
  float breadth=width*4.*u*(1.-u)*(1.27-.61*u);
  float edge=max(.00008,min(pixel*.36,width*.37));
  if (abs(v)>breadth+edge) return;
  float coverage=(1.-smoothstep(max(0.,breadth-edge),breadth+edge,abs(v)));
  coverage*=min(1.,breadth/max(.00009,pixel*.39));
  if (coverage<=.027) return;
  float acrossT=clamp(v/max(.00008,breadth),-1.,1.);
  vec3 leafNormal=normalize(lamina+across*(.31*acrossT)+normalize(axis)*(.37- .71*u));
  if (dot(leafNormal,rd)>0.) leafNormal=-leafNormal;
  const vec3 diffuseKey=vec3(-.423,.846,.325);
  float facing=dot(leafNormal,diffuseKey);
  float transmission=max(-facing,0.)*(.13+.14*u);
  vec3 base=mix(vec3(.076,.099,.029),vec3(.173,.187,.069),maturity);
  vec3 pigment=mix(vec3(.047,.044,.015),base,smoothstep(.03,.82,age+.53*u));
  vec3 color=pigment*(.48+.53*max(facing,0.)+transmission)*(1.-.16*abs(acrossT));
  color=kaopuWetMossSurface(color,point,leafNormal,-rd,pixel,1.);
  if (appearance.a>0. && coverage<.95) {
    float mixCoverage=coverage+appearance.a*(1.-coverage);
    color=(color*coverage+appearance.rgb*appearance.a*(1.-coverage))/mixCoverage;
    coverage=mixCoverage;
  }
  appearance=vec4(color,coverage);
  nearest=depth;
}

void kaopuMatTuft(vec3 ro, vec3 rd, vec3 root, vec3 up, vec3 flow, float height,
                  float seed, float maturity, float pixel,
                  inout vec4 appearance,inout float nearest) {
  vec3 across=normalize(cross(up,flow));
  vec2 fan=vec2(1.,0.);
  const mat2 stagger=mat2(-.73737,.67549,-.67549,-.73737);
  float legacyWidth=kaopuLegacyWidth();
  for (int shoot=0;shoot<int(uKaopuCoatBudget.y);shoot++) {
    float index=float(shoot);
    vec3 outward=flow*fan.x+across*fan.y;
    vec3 stemBase=root+outward*height*index*.12;
    float stemHeight=height*(1.-.14*index+.13*seed);
    vec3 stemAxis=stemHeight*(up+outward*(.32+.24*seed));
    vec3 bend=kaopuCanopyBend(stemBase,up,outward,stemHeight);
    vec3 stemMid=stemBase+.5*stemAxis+.25*bend;
    vec3 stemTip=stemBase+stemAxis+bend;
    vec2 turn=fan;
    for (int leaf=0;leaf<int(uKaopuCoatBudget.z);leaf++) {
      float age=.20+.19*float(leaf);
      vec3 radial=flow*turn.x+across*turn.y;
      vec3 bladeBase=age<.5 ? mix(stemBase,stemMid,2.*age) : mix(stemMid,stemTip,2.*age-1.);
      vec3 bladeTip=bladeBase+stemHeight*(radial*(.75-.21*age)+up*(.22+.36*age))+.29*age*bend;
      vec3 bladeAcross=normalize(cross(bladeTip-bladeBase,up));
      kaopuMatBlade(ro,rd,bladeBase,bladeTip,bladeAcross,stemHeight*(.285-.069*age)*legacyWidth,
                    pixel,mix(seed,maturity,age),age,appearance,nearest);
      turn=stagger*turn;
    }
    vec4 filament=vec4(0.);
    float filamentDepth=nearest;
#if KAOPU_MOSS_STUDY
    kaopuMossStem(ro,rd,stemBase,stemMid,stemHeight*.046*legacyWidth,pixel,filament,filamentDepth);
    kaopuMossStem(ro,rd,stemMid,stemTip,stemHeight*.037*legacyWidth,pixel,filament,filamentDepth);
#else
    kaopuMossStem(ro,rd,stemBase,stemTip,stemHeight*.046*legacyWidth,pixel,filament,filamentDepth);
#endif
    if (filament.a>.48) {
      float coverage=filament.a+appearance.a*(1.-filament.a);
      appearance=vec4((filament.rgb*filament.a+appearance.rgb*appearance.a*(1.-filament.a))/coverage,coverage);
      nearest=filamentDepth;
    }
    fan=stagger*fan;
  }
#if KAOPU_MOSS_STUDY
  kaopuCapsuleShoot(ro,rd,root,up,flow,height,seed,pixel,appearance,nearest);
#endif
}

void kaopuMatMound(vec3 ro, vec3 rd, vec3 root, vec3 normal, vec3 run,
                   vec2 radius, float height, float seed, float tone, float pixel,
                   inout vec4 body, inout float nearest) {
  vec3 side=normalize(cross(normal,run));
  for(int lobe=0;lobe<uKaopuCrownCount;lobe++) {
    float add=float(lobe);
    vec3 center=root+add*(run*radius.x*.56+side*radius.y*(seed-.44))
                     -normal*height*(.26+.11*add);
    vec3 lengths=vec3(radius*mix(1.,.66,add),height*mix(1.,.75,add));
    vec3 origin=ro-center;
    vec3 o=vec3(dot(origin,run),dot(origin,side),dot(origin,normal))/lengths;
    vec3 d=vec3(dot(rd,run),dot(rd,side),dot(rd,normal))/lengths;
    float aa=dot(d,d), bb=dot(o,d);
    float det=bb*bb-aa*(dot(o,o)-1.);
    if(det<=0.) continue;
    float depth=(-bb-sqrt(det))/aa;
    if(depth<=0.||depth>=nearest) continue;
    vec3 local=o+d*depth;
    if(local.z<.15+.08*add) continue;
    vec3 world=ro+rd*depth;
    vec3 axis=local/lengths;
    vec3 face=normalize(run*axis.x+side*axis.y+normal*axis.z);
    vec2 stipple=vec2(dot(world,run),dot(world,side))*vec2(420.,337.);
    float detail=1.-smoothstep(.0016,.0031,pixel);
    vec3 bump=run*sin(stipple.x)*cos(stipple.y)+side*cos(stipple.x+1.3)*sin(stipple.y);
    face=normalize(face+.24*detail*bump);
    vec3 foliage=mix(vec3(.044,.056,.021),vec3(.126,.145,.049),tone);
    const vec3 sky=vec3(-.423,.846,.325);
    float shade=(.27+.73*max(0.,dot(face,sky)))*mix(.36,1.28,smoothstep(.21,.91,local.z));
    float nap=kaopuMossNoise(world*168.+seed*7.);
    float carpet=.5+.5*sin(stipple.x*.33+stipple.y*.21+nap*2.1)*sin(stipple.y*.68-stipple.x*.15);
    vec3 pigment=foliage*shade*mix(.63,1.28,mix(.5,.66*nap+.34*carpet,detail));
    pigment=kaopuWetMossSurface(pigment,world,face,-rd,pixel,.55);
    float edge=smoothstep(0.,clamp(pixel*sqrt(aa)*.5,.022,.32),sqrt(det/aa));
    edge*=smoothstep(.16+.08*add,.30+.08*add,local.z+.105*(nap-.5));
    if(edge>.045) {
      body=vec4(pigment,edge*.99);
      nearest=depth;
    }
  }
}

vec4 kaopuAnchoredCoat(vec3 ro, vec3 rd, vec3 point, vec3 normal,
                       float rockDepth, float unitSize, inout float layerDepth) {
  vec3 n=normalize(normal);
  float pixel=studioFootprint(point);
  vec3 fields=kaopuMossFields(point);
  float broadMargin=kaopuMossPotential(fields,vec3(0.,max(n.y,normalize(point).y-.13),0.));
  if (broadMargin<mix(.83,.35,uKaopuMossAmount)-.16) return vec4(0.);
  vec4 profile=kaopuMatProfile(fields,n,unitSize);
  float incidence=max(.25,-dot(n,rd));
  // Reevaluate the height at the tangent-plane contact under the new top
  // intersection. The mat tapers into its own carrier over the colony edge.
  vec3 lifted=point-rd*min(.038*unitSize, profile.x/incidence);
  vec3 underneath=lifted-n*dot(n,lifted-point);
  vec4 colonySample=kaopuMatProfile(kaopuMossFields(underneath),n,unitSize);
  float raised=mix(profile.x,colonySample.x,.62);
  float bedDepth=rockDepth-min(.038*unitSize,raised/incidence);
  vec3 surface=ro+rd*bedDepth;
  float ridge=dot(surface,vec3(197.1,151.1,137.5))/unitSize;
  float soft=1.-smoothstep(.0019,.0043,pixel/unitSize);
  vec3 wrinkles=sin(ridge)*vec3(.310,-.158,.357)+sin(ridge*.47+colonySample.z*2.8)*vec3(-.24,.19,.31);
  vec3 wrinkled=normalize(n+.139*soft*wrinkles);
  vec3 pigment=kaopuMatPigment(surface,colonySample,pixel,unitSize);
  pigment*=.62+.37*max(dot(wrinkled,vec3(-.423,.846,.325)),0.);
  pigment=kaopuWetMossSurface(pigment,surface,wrinkled,-rd,pixel,.65);
  vec4 bed=vec4(pigment,profile.y*.40);
  if (uKaopuFiberLength<=0.) return bed;

  // The root chart comes from the load-bearing carrier, so its cells do not
  // jump across the tiny mineral ridges represented by the visible normal.
  n=kaopuMossSupportDirection(point,n,unitSize);
  incidence=max(.25,-dot(n,rd));
  vec3 axes=abs(n);
  vec3 xAxis=vec3(1,0,0),yAxis=vec3(0,0,1),up=vec3(0,1,0);
  if (axes.y<max(axes.x,axes.z) && axes.x>=axes.z) {
    xAxis=vec3(0,1,0); up=vec3(1,0,0);
  } else if (axes.y<axes.z) {
    yAxis=vec3(0,1,0); up=vec3(0,0,1);
  }
  float alongUp=dot(n,up);
  vec2 anchor=vec2(dot(point,xAxis),dot(point,yAxis));
  float chart=dot(up,vec3(43.31,27.57,63.3))+sign(alongUp)*7.;
  float pitch=.086*unitSize;
  float height=unitSize*uKaopuFiberLength*.106;
  vec3 tangent=normalize(xAxis-n*dot(n,xAxis));
  vec3 side=normalize(cross(n,tangent));
  vec2 previous=vec2(-1.e4);
  vec4 body=vec4(0.), leaves=vec4(0.);
  float bodyDepth=bedDepth, leafDepth=bedDepth;
  for (int entry=0;entry<int(uKaopuCoatBudget.x);entry++) {
    float scan=float(min(entry,3));
    float t=bedDepth-(height/incidence)*(.02+.26*scan);
    vec3 samplePoint=ro+t*rd;
    vec2 candidate=vec2(dot(samplePoint,xAxis),dot(samplePoint,yAxis))/pitch;
    vec2 toward=sign(fract(candidate)-.5);
    if(entry==4) candidate+=vec2(toward.x,0.);
    if(entry==5) candidate+=vec2(0.,toward.y);
    if(entry==6) candidate+=toward;
    vec2 cell=floor(candidate);
    if(all(equal(previous,cell))) continue;
    previous=cell;
    vec3 cellSeed=vec3(cell,chart);
    float seed=kaopuMossHash(cellSeed);
    vec2 jitter=vec2(kaopuMossHash(cellSeed+6.6),kaopuMossHash(cellSeed+17.));
    vec2 offset=(cell+.18+.64*jitter)*pitch-anchor;
    vec3 planar=offset.x*xAxis+offset.y*yAxis;
    vec3 guess=point+planar-up*dot(n,planar)/alongUp;
    float moundHeight=height*mix(.67,1.26,jitter.x);
    vec3 origin=guess+n*(raised+.53*moundHeight)-ro;
    vec3 disk=origin-rd*dot(rd,origin);
    float width=max(moundHeight*1.2,pitch*.94);
    if(dot(disk,disk)>width*width) continue;
    vec3 root;
    if(!kaopuContactRoot(guess,up,alongUp,unitSize,root)) continue;
    vec4 cluster=kaopuMatProfile(kaopuMossFields(root),n,unitSize);
    if(cluster.y<.10 || seed>.21+.79*cluster.y) continue;
    float age=kaopuShootAge(jitter.y);
    moundHeight*=smoothstep(.09,.69,cluster.y)*age;
    if(moundHeight<.0012*unitSize) continue;
    root+=n*cluster.x*.46;
    float swing=(jitter.y+cluster.z*.57+cluster.w*.19)*6.2831853;
    vec3 flow=tangent*cos(swing)+side*sin(swing);
    vec3 across=normalize(cross(n,flow));
    vec2 radius=pitch*vec2(mix(.44,.66,jitter.x),mix(.34,.59,jitter.y))*sqrt(age);
    float tone=clamp(cluster.w*.48+cluster.z*.28+jitter.x*.24,0.,1.);
    kaopuMatMound(ro,rd,root,n,flow,radius,moundHeight,seed,tone,pixel,body,bodyDepth);
    if(uKaopuFiberAmount<=0.) continue;
    for(int crown=0;crown<uKaopuCrownCount+1;crown++) {
      float ordinal=float(crown);
      float plant=kaopuMossHash(cellSeed+31.3+ordinal*9.7);
      if (plant>uKaopuFiberAmount*min(1.,.68+.58*cluster.y)) continue;
      vec2 offsetOnBed=vec2(.42*sin(ordinal*2.399+seed),.52*cos(ordinal*2.399+seed));
      float dome=sqrt(1.-dot(offsetOnBed,offsetOnBed))-.31;
      vec3 foot=root+flow*(offsetOnBed.x*radius.x)+across*(offsetOnBed.y*radius.y)+n*moundHeight*dome;
      float stemHeight=moundHeight*mix(.42,.71,plant);
      vec3 s=foot+n*stemHeight*.60-ro;
      vec3 delta=s-rd*dot(rd,s);
#if KAOPU_MOSS_STUDY
      float envelope = plant >= .88 ? 2.05 : 1.41;
      if(dot(delta,delta)>stemHeight*stemHeight*envelope*envelope) continue;
#else
      if(dot(delta,delta)>stemHeight*stemHeight*1.36) continue;
#endif
      vec3 growth=normalize(n+.19*(flow*offsetOnBed.x+across*offsetOnBed.y));
      vec3 bend=normalize(flow*cos(ordinal*2.399)+across*sin(ordinal*2.399));
      bend=normalize(bend-growth*dot(bend,growth));
      kaopuMatTuft(ro,rd,foot,growth,bend,stemHeight,plant,clamp(tone+.11,0.,1.),pixel,leaves,leafDepth);
    }
  }
  if(leafDepth>=bodyDepth) leaves=vec4(0.);
  if(leaves.a>.13) layerDepth=min(layerDepth,leafDepth);
  else if(body.a>.13) layerDepth=min(layerDepth,bodyDepth);
  else if(bed.a>.13) layerDepth=min(layerDepth,bedDepth);
  float total=body.a+bed.a*(1.-body.a);
  vec3 below=body.rgb*body.a+bed.rgb*bed.a*(1.-body.a);
  float coverage=leaves.a+total*(1.-leaves.a);
  if(coverage<.004) return vec4(0.);
  return vec4((leaves.rgb*leaves.a+below*(1.-leaves.a))/coverage,coverage);
}
`;
