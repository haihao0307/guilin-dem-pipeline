// Case 02: a cover/thickness field on the carrier, with whole rooted rosettes.
// These dimensions are expressed in the carrier's world scale.
export const anchoredCoat = `
uniform vec3 uKaopuCoatBudget;

vec4 kaopuMatProfile(vec3 point, vec3 normal, float unitSize) {
  vec3 field=kaopuMossFields(point);
  float margin=kaopuMossCoverage(field,normal);
  float colony=smoothstep(.04,.67,margin);
  float bank=smoothstep(.19,.79,.52*field.y+.30*field.z+.18*field.x);
  float relief=mix(.35,1.56,bank);
  float height=unitSize*uKaopuFiberLength*.016*colony*relief;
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
  for (int probe=0;probe<int(uKaopuCoatBudget.y);probe++) {
    vec3 offset=probe==1 ? axis*step : vec3(0.);
    float signedDistance=kaopuMossRootField(root+offset);
    if (probe==0) {
      base=signedDistance;
      if (abs(base)>.019*unitSize) return false;
    } else if (probe==1) {
      gradient=(signedDistance-base)/step;
      if (gradient*normalAlong<.07) return false;
      float correction=base/gradient;
      if (abs(correction)>.016*unitSize) return false;
      root-=axis*correction;
    } else {
      if (abs(signedDistance)/max(abs(gradient),.20)>.0018*unitSize) return false;
      root-=axis*clamp(signedDistance/gradient,-.0009*unitSize,.0009*unitSize);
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
  vec3 base=mix(vec3(.069,.098,.032),vec3(.127,.159,.055),maturity);
  vec3 pigment=mix(vec3(.047,.044,.015),base,smoothstep(.04,.60,age+.53*u));
  vec3 color=pigment*(.60+.42*max(facing,0.)+transmission)*(1.-.14*abs(acrossT));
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
  for (int shoot=0;shoot<int(uKaopuCoatBudget.y);shoot++) {
    float index=float(shoot);
    vec3 outward=flow*fan.x+across*fan.y;
    vec3 stemBase=root+outward*height*index*.12;
    float stemHeight=height*(1.-.14*index+.13*seed);
    vec3 stemTip=stemBase+stemHeight*(up+outward*(.32+.24*seed));
    vec2 turn=fan;
    for (int leaf=0;leaf<int(uKaopuCoatBudget.z);leaf++) {
      float age=.20+.19*float(leaf);
      vec3 radial=flow*turn.x+across*turn.y;
      vec3 bladeBase=mix(stemBase,stemTip,age);
      vec3 bladeTip=bladeBase+stemHeight*(radial*(.67-.19*age)+up*(.24+.38*age));
      vec3 bladeAcross=normalize(cross(bladeTip-bladeBase,up));
      kaopuMatBlade(ro,rd,bladeBase,bladeTip,bladeAcross,stemHeight*(.243-.068*age),
                    pixel,mix(seed,maturity,age),age,appearance,nearest);
      turn=stagger*turn;
    }
    vec4 filament=vec4(0.);
    float filamentDepth=nearest;
    kaopuMossStem(ro,rd,stemBase,stemTip,stemHeight*.046,pixel,filament,filamentDepth);
    if (filament.a>.48) {
      float coverage=filament.a+appearance.a*(1.-filament.a);
      appearance=vec4((filament.rgb*filament.a+appearance.rgb*appearance.a*(1.-filament.a))/coverage,coverage);
      nearest=filamentDepth;
    }
    fan=stagger*fan;
  }
}

vec4 kaopuAnchoredCoat(vec3 ro, vec3 rd, vec3 point, vec3 normal,
                       float rockDepth, float unitSize, inout float layerDepth) {
  vec3 n=normalize(normal);
  float pixel=studioFootprint(point);
  vec4 profile=kaopuMatProfile(point,n,unitSize);
  if (profile.y<=.006) return vec4(0.);
  float incidence=max(.25,-dot(n,rd));
  // Reevaluate the height at the tangent-plane contact under the new top
  // intersection. The mat tapers into its own carrier over the colony edge.
  vec3 lifted=point-rd*min(.038*unitSize, profile.x/incidence);
  vec3 underneath=lifted-n*dot(n,lifted-point);
  vec4 colonySample=kaopuMatProfile(underneath,n,unitSize);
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
  vec4 bed=vec4(pigment,profile.y*.96);
  if (!kaopuGrowing()) return bed;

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
  float pitch=.0142*unitSize;
  float height=unitSize*mix(.0034,.0245,uKaopuFiberLength);
  vec3 tangent=normalize(xAxis-n*dot(n,xAxis));
  vec3 side=normalize(cross(n,tangent));
  vec2 previous=vec2(-1.e4);
  vec4 leaves=vec4(0.);
  float nearest=bedDepth;
  for (int entry=0;entry<int(uKaopuCoatBudget.x);entry++) {
    float scan=float(min(entry,3));
    float t=bedDepth-(height/incidence)*(.10+.29*scan);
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
    if(seed>uKaopuFiberAmount*min(1.,.22+profile.y)) continue;
    vec2 jitter=vec2(kaopuMossHash(cellSeed+6.6),kaopuMossHash(cellSeed+17.));
    vec2 offset=(cell+.18+.64*jitter)*pitch-anchor;
    vec3 planar=offset.x*xAxis+offset.y*yAxis;
    vec3 guess=point+planar-up*dot(n,planar)/alongUp;
    float stemHeight=height*mix(.63,1.38,jitter.x);
    vec3 origin=guess+n*(raised+.52*stemHeight)-ro;
    vec3 disk=origin-rd*dot(rd,origin);
    float width=stemHeight*1.38+pitch*.29;
    if(dot(disk,disk)>width*width) continue;
    vec3 root;
    if(!kaopuContactRoot(guess,up,alongUp,unitSize,root)) continue;
    vec4 cluster=kaopuMatProfile(root,n,unitSize);
    if(cluster.y<.09 || seed>uKaopuFiberAmount*cluster.y) continue;
    root+=n*cluster.x*.87;
    float swing=(jitter.y+cluster.z*.57+cluster.w*.19)*6.2831853;
    vec3 flow=tangent*cos(swing)+side*sin(swing);
    kaopuMatTuft(ro,rd,root,n,flow,stemHeight*(.58+.42*cluster.y),seed,cluster.w,pixel,leaves,nearest);
  }
  if(leaves.a>.13) layerDepth=min(layerDepth,nearest);
  else if(bed.a>.13) layerDepth=min(layerDepth,bedDepth);
  float coverage=leaves.a+bed.a*(1.-leaves.a);
  if(coverage<.004) return vec4(0.);
  return vec4((leaves.rgb*leaves.a+bed.rgb*bed.a*(1.-leaves.a))/coverage,coverage);
}
`;
