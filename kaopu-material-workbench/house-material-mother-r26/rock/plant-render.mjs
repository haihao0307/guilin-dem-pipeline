import {fireflyUniforms,fireflyLight} from './firefly-light.mjs';
import {referenceFronds,referenceGrade,referencePalette} from './codevember-moss.mjs';
import {createCoat,coatSkin} from './plant-coat.mjs';
import {bindPlantUniforms,plantFar,plantNear,samplePlantSurface} from './plant-surface.mjs';
import {greenKinds,growPlantInstances,plantKinds,plantLayers,plantMeshKinds,plantProfile,shootStride,shootTemplate} from './plant-shoots.mjs';

const vertexSource = `#version 300 es
precision highp float;
layout(location=0) in vec4 aRest;
layout(location=1) in float aPart;
layout(location=2) in vec3 aRoot;
layout(location=3) in vec4 aSurface;
layout(location=4) in vec4 aLean;
layout(location=5) in vec4 aCover;
layout(location=6) in vec4 aLife;
layout(location=7) in vec2 aMixedFan;
layout(location=8) in vec3 aSpeciesNear;
layout(location=9) in vec3 aSpeciesFar;
layout(location=10) in vec2 aLayer;
layout(location=11) in vec4 aSpeciesNew;
layout(location=12) in vec4 aCoatFrame;
uniform int uKind,uIsWet,uSoloKind;
uniform vec2 uPlantLayerSpecs[${plantKinds.length*plantLayers.length}];
uniform vec3 uPlantTraits[${plantKinds.length}];
uniform vec4 uPlantVariants[${plantKinds.length}];
uniform vec3 uCameraOrigin,uCameraTarget,iResolution;
uniform float uCameraLens,uInspectZoom;
uniform float uPlantUnit;
uniform vec2 uInspectPan;
uniform float uGreen,uGreenFineness,uYellow,uYellowMix;
uniform float uKaopuMossGrowth,uKaopuMossWind,uKaopuFxTime;
out vec3 vWorld,vPigment,vSupport;
out vec4 vLamina;
out vec3 vPileNormal,vPileCoord;
out vec4 vRefTraits;
out vec3 vRefBed;
${referenceFronds}

void main() {
  bool gold=uKind==1, capsule=uKind==2;
  bool pileMesh=uKind==3;
  bool refMesh=uKind==4;
  bool greenPlant=uKind==0||pileMesh||refMesh;
  const int greenCount = ${greenKinds};
  const int speciesCount = ${plantKinds.length};
  float aTier=aLayer.x;
  int start=greenPlant?0:greenCount, stop=greenPlant?greenCount:speciesCount;
  int form=start;
  if (uSoloKind>=start && uSoloKind<stop) {
    form=uSoloKind;
  } else {
    float sum=0.;
    float weights[speciesCount];
    for(int i=start;i<stop;i++){
      float profile=greenPlant?(i<3?aSpeciesNear[i]:i<6?aSpeciesFar[i-3]:aSpeciesNew[i-6]):fract(aLean.w+float(i-greenCount+6)*.618);
      weights[i]=uPlantTraits[i].z*(greenPlant?profile:(.66+.88*profile));
      sum+=weights[i];
    }
    float draw=fract(aCover.w*19.01+aLean.w*.713)*sum;
    for(int i=start;i<stop;i++){
      draw-=weights[i];
      if(draw<0.){form=i;break;}
    }
  }
  vec4 variant=uPlantVariants[form];
  if(aTier>=variant.w || variant.x<=0.){
    gl_Position=vec4(2.,2.,2.,1.);
    return;
  }
  bool feather=greenPlant&&form==0, star=greenPlant&&form==1, cushion=greenPlant&&form==2;
  bool pale=greenPlant&&form==3, coral=greenPlant&&form==4, velvet=greenPlant&&form==5;
  bool antler=greenPlant&&form==6, plume=greenPlant&&form==7;
  bool pile=cushion||(greenPlant&&(form==8||form==9));
  bool original=feather||star||pale||coral;
  bool whisker=aPart>8.5;
  bool twig=aPart>2.5 && !pileMesh && !whisker;
  vec3 bedPoint=aRoot/max(.002,uPlantUnit);
  float pocket=.5+.5*sin(dot(bedPoint,vec3(4.1,2.2,3.7)))*cos(dot(bedPoint,vec3(-2.6,3.7,1.8)));
  float whiskerRate=(.017+.118*smoothstep(.55,.86,pocket))*smoothstep(-.48,.68,aSurface.y);
  if(pileMesh!=pile || refMesh!=original || (pileMesh&&!whisker&&aPart!=6.&&aTier<.5) || (twig&&!(pale||coral||antler||plume)) || (whisker&&(aLean.w>whiskerRate||aTier>.5))){
    gl_Position=vec4(2.,2.,2.,1.);
    return;
  }
  bool straw=gold&&form==greenCount+1, amber=gold&&form==greenCount+2, bronze=gold&&form==greenCount+3;
  float mixing=uYellowMix*smoothstep(0.,.34,uGreen);
  float separate=aCover.y*(1.-.95*mixing);
  float mixed=aCover.z*mixing*1.33;
  float grassRank=clamp(aLayer.y+.34*(.55-aCover.z)*mixing,0.,1.);
  bool greenPlace=aLayer.y<=uGreen;
  bool yellowPlace=grassRank<=uYellow;
  bool sporePlace=uYellow>0. && uGreen>0. && aCover.x>.28 && aCover.w<uYellow*.77;
  float age=smoothstep(aLife.z,min(1.,aLife.z+.33),uKaopuMossGrowth);
  if (age<.008 || (capsule?!sporePlace:gold?!yellowPlace:!greenPlace)) {
    gl_Position=vec4(2.,2.,2.,1.);
    vWorld=aRoot;vPigment=vec3(0.);vSupport=aSurface.xyz;vLamina=vec4(0.);
    return;
  }

  vec3 support=(pile||original)?aCoatFrame.xyz:aSurface.xyz;
  bool upright=gold||capsule;
  // Rock normal locates the attachment; gravity determines the grass axis.
  vec3 axis=upright?vec3(0.,1.,0.):normalize(support*.90+vec3(0.,.16,0.));
  vec3 lean=aLean.xyz-axis*dot(aLean.xyz,axis);
  if(gold) {
    vec3 fan=mix(lean,vec3(aMixedFan.x,0.,aMixedFan.y),mixed/max(.001,separate+mixed));
    float angle=6.2831853*aLean.w;
    vec3 outward=normalize(fan*4.2+vec3(cos(angle),0.,sin(angle))*.82);
    float tilt=uPlantTraits[form].x;
    axis=normalize(vec3(0.,1.27,0.)+outward*2.65*tilt);
    lean=fan*(.16+.84*tilt);
    lean-=axis*dot(axis,lean);
  }
  vec3 ortho=normalize(cross(axis,abs(axis.y)<.88?vec3(0.,1.,0.):vec3(0.,0.,1.)));
  vec3 tangent=normalize(cross(ortho,axis));
  float clock=uKaopuFxTime;
  float drift=dot(aRoot,vec3(2.75,.9,2.17));
  vec3 gust=vec3(.68,.018,.74);
  gust-=axis*dot(axis,gust);
  float wind=sin(clock*(gold||capsule?2.76:3.05)+drift)
    +.28*sin(clock*4.94+.72*drift+2.*aLean.w);
  vec2 layerScale=mix(vec2(.48),vec2(1.52),uPlantLayerSpecs[form*${plantLayers.length}+int(aTier)]);
  float stature=(upright?mix(.24,1.68,variant.z):mix(cushion?.095:.24,1.65,variant.z))*layerScale.y;
  if(straw) stature*=1.14;
  if(amber) stature*=.78;
  if(bronze) stature*=.92;
  float clump=sin(dot(aRoot,vec3(39.4,47.2,31.8)))*sin(dot(aRoot,vec3(-28.3,36.1,55.7)));
  float brush=uIsWet==1&&!upright?(.96+.17*clump):1.;
  float formHeight=pile?(form==8?.95:1.10):antler?1.03:plume?1.22:cushion?.69:star?1.12:coral?.81:pale?1.06:velvet?.77:1.;
  float height=aSurface.w*stature*age*brush*formHeight;
  float leafSize=aLife.y*mix(cushion||pile?.055:.19,1.82,variant.y)*layerScale.x;
  leafSize*=straw?1.24:amber?.94:bronze?1.27:1.;
  vec3 driftRatio=lean*(capsule?.24:gold?1.:.54)
    +uKaopuMossWind*wind*gust*(capsule?.46:gold?.29:.28);
  if(gold) driftRatio*=min(1.,.42/max(.42,length(driftRatio)));
  vec3 bend=height*driftRatio;
  float t=star&&aPart>.5 ? .64+.34*aRest.x : aRest.x;
  if(gold&&aPart>.5) t=straw?.68*t:amber?.43+.55*t:bronze?.83*t:t;
  vec3 centre=aRoot+axis*height*t+bend*t*t;
  vec3 stem=normalize(axis*height+2.*t*bend);
  float angle=aRest.y+(aPart>0.5&&aPart<1.5?aLean.w*6.2831853:0.);
  if(antler||plume||pale||coral||pile) angle=aRest.y+aLean.w*6.2831853;
  if(plume && aPart>.5) {
    float rank=floor(aRest.y/2.39996323+.5);
    angle=aLean.w*6.2831853+mod(rank,2.)*3.14159265+.21*t;
  }
  if(feather&&aPart>.5) {
    float leafIndex=floor(aRest.y/2.39996323+.5);
    angle=aLean.w*6.2831853+mod(leafIndex,2.)*3.14159265+.26*sin(leafIndex*1.3);
  }
  vec3 ray=cos(angle)*ortho+sin(angle)*tangent;
  ray=normalize(ray-stem*dot(ray,stem));
  vec3 crossBlade=normalize(cross(stem,ray));
  float along=aRest.z;
  float flank=aRest.w;
  float rim=sin(3.14159265*clamp(along,0.,1.));
  float tissue=0.;
  vec3 pos=centre;

  if(whisker) {
    float coin=fract(aCover.w*69.7+aLife.x*18.3);
    vec3 sweep=normalize(vec3(cos(28.*aLife.x),0.,sin(28.*aLife.x))+.42*aLean.xyz);
    vec3 lift=normalize(vec3(0.,1.,0.)+.38*support);
    float lengthOfStem=uPlantUnit*(.085+.22*coin+.16*pocket)*stature*age;
    float elevation=pile?.050+.10*aCover.x:.033+.075*aCover.x;
    vec3 base=aRoot+support*(elevation*uPlantUnit*stature*age+(pile?aCoatFrame.w:0.));
    vec3 curve=lift*along+sweep*(.16*along+(.21+.65*coin)*along*along)
      +gust*.09*uKaopuMossWind*wind*along*along;
    vec3 side=cross(normalize(uCameraOrigin-base),lift+.8*along*sweep);
    side/=max(.001,length(side));
    float pixel=2.*length(uCameraOrigin-base)/(uCameraLens*uInspectZoom*iResolution.y);
    float width=max(pixel*.32,uPlantUnit*.00095)*mix(1.,.08,pow(along,1.6));
    pos=base+lengthOfStem*curve+side*flank*width;
    tissue=.8;
  } else if(refMesh) {
    float species=feather?0.:star?1.:pale?2.:4.;
    float branch=aRest.z,copy=aRest.y;
    vec4 seed=fract(vec4(aLean.w,aLife.x,aCover.w,aLife.w)+copy*vec4(.417,.754,.393,.819));
    if((feather&&branch>1.5)||(star&&(branch==1.||seed.w<.25))){
      gl_Position=vec4(2.,2.,2.,1.);return;
    }
    vec3 n=normalize(support);
    float yaw=seed.x*6.2831853;
    vec3 tangentDir=normalize(ortho*cos(yaw)+tangent*sin(yaw));
    vec3 bitangent=normalize(cross(n,tangentDir));
    float len=uPlantUnit*stature*mix(.76,1.52,variant.y)*layerScale.x;
    float width=uPlantUnit*mix(.14,1.92,variant.y)*layerScale.x;
    float pillow=clamp(.37+.72*aCover.x,0.,1.);
    vec3 local=referenceFrond(species,branch,aRest.x,aRest.w,n,tangentDir,bitangent,seed,age,pillow,len,width);
    float mantle=.068*uPlantUnit*stature*(pale?.5:star?.6:coral?.9:1.)*mix(.3,1.,pillow)*age*age;
    pos=aRoot+n*(aCoatFrame.w+mantle*.93)+local+bend*.28*aRest.x*aRest.x;
    if(copy>.5)pos+=(tangentDir+bitangent*.38)*uPlantUnit*.012*copy;
    float dry=step(.9,hash(seed.w*17.3+seed.x*4.1))*(.6+.4*seed.z);
    vRefTraits=vec4(species,branch,seed.x,dry);
    vRefBed=vec3(age,clamp(.65*support.y+.35*bedPoint.y,-1.,1.),uPlantTraits[form].y);
    tissue=pale?.37:.85;
  } else if(pile && aTier<.5) {
    float mass=smoothstep(-.05,.26,uGreen-aLayer.y)*age;
    float profile=1.-(1.-mass)*(1.-mass);
    float bulge=.068*uPlantUnit*stature*1.7*profile*mix(.5,1.,aCover.y);
    float stemLength=uPlantUnit*(.004+.010*fract(aRest.y*7.61))*sqrt(age);
    vec3 radial=cos(angle)*ortho+sin(angle)*tangent;
    float r=sqrt(max(0.,1.-t))*min(leafSize*.31,.017*uPlantUnit);
    vec3 tuft=normalize(support+radial*.30);
    float pixel=2.*length(uCameraOrigin-aRoot)/(uCameraLens*uInspectZoom*iResolution.y);
    float width=max(pixel*.23,stemLength*.055)*(1.-along);
    pos=aRoot+radial*r+support*(aCoatFrame.w+bulge-.003*uPlantUnit)+tuft*(along*stemLength)+crossBlade*flank*width;
    tissue=.82;
  } else if(pile) {
    float theta=t*1.5707963;
    float radius=leafSize*(cushion?1.66:form==8?1.62:1.76)*sqrt(age);
    float valley=.86+.14*sin(dot(bedPoint,vec3(13.1,-8.2,10.7)))*sin(dot(bedPoint,vec3(-7.1,12.7,9.3)));
    float crown=uPlantUnit*(.022+.124*smoothstep(.035,.82,aCover.x))*valley*age*stature;
    crown*=cushion?1.04:form==8?1.26:.94;
    crown*=mix(1.,clamp(aSurface.w/max(.014*uPlantUnit,uPlantUnit*(.04+.12*aCover.x)),.35,1.7),min(1.,aTier));
    float lobe=1.+.065*sin(3.*aRest.y+.6)+.033*sin(5.*aRest.y);
    float breadth=cushion?.98:form==8?.92:.79;
    vec3 radial=cos(angle)*ortho+breadth*sin(angle)*tangent;
    float shoulder=sin(theta)*(1.44-.44*sin(theta));
    pos=aRoot+axis*(aCoatFrame.w*shoulder+crown*shoulder)+radius*lobe*radial*cos(theta);
    float slope=cos(theta)*(1.44-.88*sin(theta));
    vPileNormal=normalize((cos(angle)*ortho+sin(angle)/breadth*tangent)*slope*crown+axis*radius*sin(theta));
    vPileCoord=pos/max(.002,uPlantUnit);
    pos+=bend*(.045*sin(theta));
    float napHeight=uPlantUnit*(cushion?.0095:.014)*age*min(1.,stature);
    if(aPart>6.5) pos+=vPileNormal*napHeight*(aPart-6.)*.5;
    if(aPart>5.5&&aPart<6.5) {
      float strand=napHeight*(.60+1.21*fract(aRest.y*3.017));
      vec3 bristle=normalize(vPileNormal+.31*ray+.13*tangent);
      pos+=strand*(bristle*along+crossBlade*flank*.123*(1.-along));
      tissue=.72;
    }
  } else if((pale||coral||antler||plume) && aPart>.5) {
    // Both fork tips meet the parent at its actual branching station.
    float limb=leafSize*(antler?1.32:plume?1.55:coral?.96:1.37)*mix(1.13,.55,t)*smoothstep(.08,.84,age);
    vec3 outward=ray*(coral?.85:antler?.77:.91), upward=stem*(coral?.80:pale?.68:antler?.52:.36);
    float station=twig?.57:along;
    pos+=limb*(outward*station+upward*(station*station)+crossBlade*(.19*sin(aLean.w*29.+aRest.y)*station*station));
    if(twig) {
      float side=aPart>3.5?1.:-1.;
      vec3 fork=normalize(ray*(antler?.32:.57)+stem*(antler?.83:.48)+side*crossBlade*(antler?.74:.42));
      pos+=limb*along*fork*(antler?.67:.46);
    }
    float width=limb*(antler?.147:plume?.047:coral?.114:.084)*(twig?.72:1.)*mix(1.,.06,pow(along,1.5));
    pos+=crossBlade*flank*width;
    tissue=plume?.63:.22;
  } else if(aPart<.5){
    float radius=leafSize*(capsule?.076:gold?.070:.056)*mix(1.16,.38,t)*sqrt(age);
    pos+=ray*radius;
  } else if(aPart<1.5) {
    float leafAge=smoothstep(.12+t*.26,.75+t*.22,age);
    float blade=leafSize*mix(.66,1.17,sin(t*3.7+.49))*mix(.52,1.07,aLife.w)*leafAge*(gold?1.:.87);
    float halfWidth=blade*(gold?.159:mix(.292,.096,uGreenFineness));
    halfWidth*=pale||coral?.36:star?.69:feather?.77:1.16;
    if(gold) halfWidth*=straw?.61:amber?1.45:bronze?.77:1.;
    if(feather) blade*=mix(1.31,.62,smoothstep(.48,.94,t));
    if(star) blade*=1.21;
    if(cushion) blade*=.78;
    if(velvet) { halfWidth*=.59; blade*=.75; }
    float belly=max(0.,rim)*mix(1.08,.63,along);
    float flare=straw?.87:amber?.43:bronze?.95:.61;
    float rise=straw?1.29:amber?.82:bronze?.92:1.07;
    pos+=ray*blade*(along*(gold?flare:1.05)+.18*rim)
         +stem*blade*(along*(gold?rise:.27)+.24*rim)
         +crossBlade*halfWidth*belly*flank
         -stem*abs(flank)*halfWidth*belly*.44;
    if(feather) pos+=stem*blade*(.40*rim-.22*along*along)+crossBlade*blade*.15*along*along*sin(7.*aLean.w+t);
    if(star) pos+=stem*blade*(.61*along+.08*rim);
    tissue=1.;
  } else {
    float cap=leafSize*sqrt(age);
    float theta=along*3.14159265;
    vec3 head=normalize(stem*.85+lean*.50);
    vec3 ring=normalize(ray-head*dot(ray,head));
    pos=centre+head*cap*(.30+.31*(1.-cos(theta)))+ring*cap*.23*sin(theta);
    // Join the round capsule to the stalk with a narrow curved neck.
    pos-=head*cap*.31;
  }

  vec3 forest=vec3(.024,.087,.017);
  vec3 emerald=vec3(.086,.191,.036);
  vec3 lime=vec3(.197,.295,.074);
  vec3 green=mix(mix(forest,emerald,smoothstep(0.,.63,aLife.x)),lime,smoothstep(.57,1.,aLife.x));
  if (feather) green*=vec3(.9,1.09,.89);
  if (star) green*=vec3(.87,1.,.74);
  if (cushion) green=mix(green,vec3(.196,.35,.041),.60);
  bool ashFamily=pale||antler||plume;
  if (ashFamily) {
    float zone=.5+.5*sin(dot(aRoot,vec3(8.1,12.3,-9.9))+.84*aLean.w);
    float tone=uPlantTraits[form].y;
    vec3 ash=mix(vec3(.115,.127,.135),vec3(.31,.30,.28),aLife.x);
    vec3 silver=mix(vec3(.47,.54,.54),vec3(.66,.57,.41),smoothstep(.18,.89,zone));
    vec3 neutral=mix(vec3(.215,.225,.204),vec3(.53,.54,.47),.38*aLife.x+.56*t);
    green=mix(neutral,mix(ash,silver,smoothstep(.13,.95,t+.30*aLife.x)),tone);
    if(antler) green*=mix(vec3(.85,.79,.68),vec3(1.17,1.11,.94),t*.65+along*.35);
    if(plume) green*=mix(vec3(.67,.84,.91),vec3(.95,1.08,1.16),t*.70+along*.30);
  }
  if (velvet) green*=vec3(.84,1.12,.83);
  if (coral) green=mix(vec3(.092,.129,.045),vec3(.275,.367,.136),.34*aLife.x+.54*t);
  float newTips=smoothstep(.58,.93,.70*aLife.x+.31*aLean.w)*smoothstep(.53,1.,t*.67+along*.43);
  if(!ashFamily) green=mix(green,vec3(.294,.329,.059),newTips*.55);
  if(uIsWet==1) {
    float fresh=smoothstep(.42,1.,t*.68+along*.47);
    float variation=.5+.5*clump;
    green*=mix(vec3(.83,.91,.87),vec3(1.09,1.07,.91),variation);
    if(!ashFamily) green=mix(green,vec3(.22,.279,.086),.24*fresh*variation);
  }
  // Separate the fixed pigment of each shoot from the illumination.
  float upper=smoothstep(-.73,.85,support.y*.72+bedPoint.y*.28);
  float grove=clamp(.43*pocket+.29*upper+.28*aLife.x,0.,1.);
  float tipAge=smoothstep(.28,.97,.46*t+.59*along);
  float individual=fract(aLean.w*37.31+aCover.w*9.273);
  if(greenPlant && !pile && !ashFamily) {
    vec3 rootTone=mix(vec3(.007,.025,.009),vec3(.026,.085,.010),grove);
    vec3 leafTone=mix(vec3(.013,.13,.021),vec3(.16,.38,.022),smoothstep(.20,.88,grove));
    if(star||velvet) leafTone*=vec3(.25,.69,.31);
    if(coral) leafTone=mix(vec3(.011,.084,.018),vec3(.13,.33,.026),grove);
    if(feather) leafTone=mix(leafTone,vec3(.21,.43,.035),.36*upper);
    green=mix(rootTone,leafTone,.29+.71*smoothstep(.10,.88,t*.62+along*.55));
    green*=.76+.24*individual+.16*max(flank,0.);
    float ochre=smoothstep(.906,.987,individual)*tipAge;
    green=mix(green,mix(vec3(.20,.096,.014),vec3(.57,.38,.047),upper),ochre*.97);
  }
  if(ashFamily) {
    float warm=1.-smoothstep(.19,.76,upper*.61+.39*pocket);
    vec3 cool=mix(vec3(.16,.215,.198),vec3(.59,.77,.76),.23+.70*tipAge);
    vec3 buff=mix(vec3(.113,.083,.029),vec3(.53,.45,.22),.26+.62*tipAge+.12*individual);
    float variation=uPlantTraits[form].y;
    green=mix(green,mix(cool,buff,warm),variation*(antler?.60:.87));
    green*=mix(.48,1.13,smoothstep(.02,.91,.61*t+.47*along))*(.89+.21*individual);
  }
  if(pile) {
    float capLight=.20+.29*upper+.29*sin(1.5707963*t)+.22*pocket;
    vec3 shade=cushion?vec3(.047,.178,.005):form==8?vec3(.027,.106,.008):vec3(.005,.031,.013);
    vec3 tip=cushion?vec3(.36,.89,.013):form==8?vec3(.26,.57,.044):vec3(.105,.286,.044);
    green=mix(shade,tip,capLight*capLight);
    if(cushion) green*=vec3(2.13,2.75,.21)*mix(vec3(.39,.56,.52),vec3(1.,1.06,1.),upper);
    if(aPart>5.5&&aPart<8.5) green*=vec3(1.07,1.12,.94);
  }
  vec3 base=vec3(.093,.081,.017), tip=mix(vec3(.297,.202,.037),vec3(.612,.442,.124),aLife.x);
  if(straw){base=vec3(.165,.157,.071); tip=mix(vec3(.46,.371,.13),vec3(.78,.69,.39),aLife.x);}
  if(amber){base=vec3(.14,.053,.011); tip=mix(vec3(.46,.17,.022),vec3(.84,.35,.048),aLife.x);}
  if(bronze){base=vec3(.101,.034,.019); tip=mix(vec3(.39,.112,.041),vec3(.62,.209,.106),aLife.x);}
  vec3 color=gold?mix(base,tip,smoothstep(.03,.78,t*.68+along*.52)):green;
  color*=mix(.54,1.24,t*.64+along*.35)*(.82+.24*aLife.w)*(1.+.17*(1.-age));
  if(aPart<.5) color*=capsule?1.:.64;
  if(capsule) color=aPart<.5?mix(vec3(.090,.040,.012),vec3(.275,.126,.029),smoothstep(.22,.92,t)):
    mix(vec3(.245,.090,.014),vec3(.537,.294,.076),along);
  if(whisker) color=mix(mix(vec3(.055,.096,.012),vec3(.12,.20,.018),pocket),
    mix(vec3(.22,.35,.054),vec3(.58,.53,.12),individual),smoothstep(.12,.94,along));

  vWorld=pos;vPigment=color;vSupport=support;
  vLamina=refMesh&&!whisker?vec4(tissue,aRest.x,10.,aRest.x):vec4(tissue,along,aPart,t);

  vec3 forward=normalize(uCameraTarget-uCameraOrigin);
  vec3 right=normalize(cross(forward,vec3(0.,1.,0.)));
  vec3 up=cross(right,forward);
  vec3 delta=pos-uCameraOrigin;
  float z=dot(forward,delta), lens=uCameraLens*uInspectZoom;
  vec2 ndc=vec2(dot(right,delta),dot(up,delta))*lens-uInspectPan*z;
  ndc.x*=iResolution.y/iResolution.x;
  float a=(${plantFar}.0+${plantNear})/(${plantFar}.0-${plantNear});
  float b=2.*${plantFar}.0*${plantNear}/(${plantFar}.0-${plantNear});
  gl_Position=vec4(ndc,z*a-b,z);
}`;

const fragmentSource = `#version 300 es
precision highp float;
precision highp int;
in vec3 vWorld,vPigment,vSupport;
in vec4 vLamina;
in vec3 vPileNormal,vPileCoord;
in vec4 vRefTraits;
in vec3 vRefBed;
uniform vec3 uCameraOrigin,iResolution,uKeyTint,uFillTint,uPlantLightScale,uPlantLightCentre;
uniform vec2 uKeyAngles,uFillAngles;
uniform float uKeyPower,uFillPower,uCameraLens,uInspectZoom,uPlantUnit,uKaopuLeafFilm,uKaopuFilmRoughness,uKaopuGlowAmount;
uniform int uIsWet;
${fireflyUniforms}
out vec4 outColor;
float studioFootprint(vec3 point) {
  return max(.0001,length(point-uCameraOrigin)/(iResolution.y*uCameraLens*max(uInspectZoom,.35)));
}
${fireflyLight}
${referenceGrade}
${referencePalette}

vec3 spinLight(vec3 p,vec2 a){
  float c=cos(a.x),s=sin(a.x);p.xz=mat2(c,-s,s,c)*p.xz;
  c=cos(a.y);s=sin(a.y);p.yz=mat2(c,-s,s,c)*p.yz;return p;
}
float napHash(vec3 cell) {
  vec3 p=fract(cell*vec3(.1031,.11369,.13787));
  p+=dot(p,p.yxz+19.19);
  return fract((p.x+p.y)*p.z);
}
float napField(vec3 p) {
  vec3 c=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  vec2 slice=vec2(0.);
  for(int z=0;z<2;z++) {
    vec3 o=c+vec3(0.,0.,float(z));
    slice[z]=mix(mix(napHash(o),napHash(o+vec3(1,0,0)),f.x),
      mix(napHash(o+vec3(0,1,0)),napHash(o+vec3(1,1,0)),f.x),f.y);
  }
  float footprint=max(length(dFdx(p)),length(dFdy(p)));
  return mix(mix(slice.x,slice.y,f.z),.5,smoothstep(.6,1.7,footprint));
}
void main(){
  vec3 delta=vWorld-uCameraOrigin;
  vec3 view=-normalize(delta);
  vec3 normal=normalize(cross(dFdx(vWorld),dFdy(vWorld)));
  bool shell=vLamina.z>6.5&&vLamina.z<8.5;
  bool pad=(vLamina.z>4.5&&vLamina.z<5.5)||shell;
  float nap=.5,tips=.5,tuft=.5;
  if(pad) {
    normal=normalize(vPileNormal);
    // Two oblique fields share a gently curling direction around the whole
    // cushion, including the fold between its crown and shaded shoulder.
    vec3 p=vPileCoord;
    vec3 q=vec3(dot(p,vec3(.81,.37,-.45)),dot(p,vec3(-.53,.77,-.34)),dot(p,vec3(.22,.52,.82)));
    vec3 w=vec3(dot(p,vec3(.41,-.80,.43)),dot(p,vec3(.89,.45,.05)),dot(p,vec3(-.24,.36,.90)));
    tuft=napField(q*27.);
    vec3 curl=sin(w.yzx*15.+sin(q.zxy*12.))*.71;
    nap=napField(q*vec3(152.,114.,171.)+curl);
    tips=napField(w*vec3(346.,238.,291.)-1.7*curl);
    float envelope=.58*nap+.28*tips+.14*tuft;
    vec3 dx=dFdx(vWorld),dy=dFdy(vWorld);
    vec3 rx=cross(dy,normal),ry=cross(normal,dx);
    float det=dot(dx,rx);
    vec3 slope=(dFdx(nap)*rx+dFdy(nap)*ry)*sign(det)/max(abs(det),1.e-10);
    if(shell && envelope<(vLamina.z<7.5?.55:.66)) discard;
    normal=normalize(normal-uPlantUnit*.0021*slope);
  }
  if(dot(normal,view)<0.) normal=-normal;
  vec3 up=vSupport;
  vec3 sun=normalize(spinLight(4.*normalize(vec3(1.,.6,.1)),uKeyAngles)-vWorld);
  vec3 fill=normalize(spinLight(4.*normalize(vec3(-1.,.3,-.3)),uFillAngles)-vWorld);
  float slope=dot(normal,sun);
  float lamina=vLamina.x;
  float spread=mix(1.,.52,lamina);
  float lit=spread*max(0.,slope)+(1.-spread)*pow(abs(slope),.66);
  float canopy=mix(.48,1.03,smoothstep(.04,.83,vLamina.w+.20*vLamina.y));
  float transmission=max(0.,-slope)*lamina*mix(.06,.25,vLamina.y);
  vec3 light=vec3(.34,.39,.29)*mix(.83,1.11,max(0.,up.y))+
    uKeyTint*vec3(1.,.96,.82)*(lit+transmission)*uKeyPower*1.04+
    uFillTint*vec3(.63,.77,.99)*(.10+.30*max(dot(normal,fill),0.))*uFillPower;
  if(uIsWet==1&&lamina>.5) {
    // A small wax lobe reveals the curvature of individual fine leaves.
    float facing=max(slope,0.);
    float glint=pow(max(0.,dot(normal,normalize(sun+view))),48.);
    light+=uKeyTint*(.15*facing*glint*uKeyPower*smoothstep(.14,.75,vLamina.w));
    canopy*=mix(.82,1.08,smoothstep(.07,.92,vLamina.w+.12*vLamina.y));
  }
  vec3 pigment=vPigment*light*canopy;
  if(vLamina.z>9.5) {
    float species=vRefTraits.x,station=vLamina.w;
    vec3 leaf=referencePigment(species,station,vRefTraits.y,vRefTraits.z,vRefBed.x,vRefTraits.w);
    float top=smoothstep(-.52,.82,vRefBed.y);
    bool ash=species>1.5&&species<3.5;
    if(ash)leaf*=mix(vec3(1.),mix(vec3(1.29,1.04,.64),vec3(.87,1.05,1.49),top),vRefBed.z);
    float occlusion=mix(.30,1.,station)*mix(.73,1.,top);
    float wrap=pow(max(0.,dot(normal,sun)*.65+.35),1.4);
    float back=max(0.,-dot(normal,sun))*.35;
    float gain=ash?.90:species>3.5?.80:species>.5?.75:1.;
    vec3 illumination=vec3(ash?.51:.28)+uKeyTint*uKeyPower*((ash?.45:.75)*wrap+back);
    illumination+=uFillTint*uFillPower*vec3(.064,.081,.105)*max(0.,dot(normal,fill));
    pigment=specimenGrade(leaf*occlusion*illumination*gain*mix(.74,1.16,top));
  }
  if(pad) {
    float fuzz=.39*pow(1.-max(dot(normal,view),0.),1.8);
    pigment*=.38+.39*tuft+.72*nap+.40*tips;
    pigment+=vPigment*vec3(1.19,1.08,.79)*(.18*tips+fuzz+(shell?.14:0.))*(.52+.48*max(dot(normal,sun),0.));
  }
  if(uKaopuLeafFilm>0. && lamina>.5){
    float spec=pow(max(0.,dot(normal,normalize(sun+view))),mix(104.,16.,uKaopuFilmRoughness));
    pigment=pigment*(1.-.18*uKaopuLeafFilm)+uKeyTint*spec*.30*uKaopuLeafFilm*uKeyPower*max(slope,0.);
  }
  vec3 glow=vec3(0.);
  if(uKaopuGlowAmount>0.){
    pigment+=kaopuLanterns(vWorld,normal,view,vPigment,.73,uPlantLightScale,uPlantLightCentre);
    glow=kaopuFireflies(uCameraOrigin,-view,length(delta),uPlantLightScale,uPlantLightCentre);
  }
  if(uIsWet==0) pigment+=glow;
  vec3 color=pow(max(pigment*1.17/(1.+pigment),vec3(0.)),vec3(.4545));
  if(uIsWet==1) color+=pow(glow/(1.+glow),vec3(.4545))*.84;
  outColor=vec4(clamp(color,0.,1.),1.);
}`;

const compile = (gl,type,source) => {
  const shader=gl.createShader(type);
  gl.shaderSource(shader,source);
  gl.compileShader(shader);
  return shader;
};

function linkPlantProgram(gl,vertexText=vertexSource,fragmentText=fragmentSource) {
  const vertex=compile(gl,gl.VERTEX_SHADER,vertexText);
  const fragment=compile(gl,gl.FRAGMENT_SHADER,fragmentText);
  const program=gl.createProgram();
  try {
    gl.attachShader(program,vertex);
    gl.attachShader(program,fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) {
      throw Error([gl.getProgramInfoLog(program),gl.getShaderInfoLog(vertex),gl.getShaderInfoLog(fragment)].filter(Boolean).join('\n'));
    }
    const fields=Array.from({length:gl.getProgramParameter(program,gl.ACTIVE_UNIFORMS)},(_,index)=>{
      const {name,type}=gl.getActiveUniform(program,index);
      return [name,type,gl.getUniformLocation(program,name)];
    });
    return {program,fields};
  } catch(error) {
    gl.deleteProgram(program);
    throw error;
  } finally {
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
  }
}

function attribute(gl,location,size,stride,offset,instance=false) {
  gl.enableVertexAttribArray(location);
  gl.vertexAttribPointer(location,size,gl.FLOAT,false,4*stride,4*offset);
  if(instance) gl.vertexAttribDivisor(location,1);
}

function makeShootDraw(gl,kind,sharedRoots) {
  const {vertices,indices}=shootTemplate(kind);
  const vao=gl.createVertexArray();
  const template=gl.createBuffer(),index=gl.createBuffer(),roots=sharedRoots??gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER,template);
  gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
  attribute(gl,0,4,5,0);
  attribute(gl,1,1,5,4);
  gl.bindBuffer(gl.ARRAY_BUFFER,roots);
  attribute(gl,2,3,shootStride,0,true);
  for(let i=0;i<4;i++) attribute(gl,i+3,4,shootStride,3+i*4,true);
  attribute(gl,7,2,shootStride,19,true);
  attribute(gl,8,3,shootStride,21,true);
  attribute(gl,9,3,shootStride,24,true);
  attribute(gl,11,4,shootStride,27,true);
  attribute(gl,12,4,shootStride,21+greenKinds,true);
  attribute(gl,10,2,shootStride,25+greenKinds,true);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,index);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
  return {vao,template,index,roots,ownsRoots:!sharedRoots,triangles:indices.length/3,count:0};
}

const shapeFields = {
  wet:['uKaopuShapeVariant','uKaopuShadowOnly','uMoss','uRelief','uCrack','uCrackWidth','uCrackScale','uSeed'],
  iq:['uKaopuShapeVariant','uYaw','uPitch','uIQK','uDisp','uPlanes','uMethod','uShapeScale','uCutStrength','uShapeSeed','uNoiseSeed','uMicro'],
  volcanic:['uKaopuShapeVariant'],analytic:['uKaopuShapeVariant'],
};
const lightFrames={
  wet:values=>[[1.01,.85,1.01],[.01,-.05,0]],
  iq:values=>[values.uShapeScale.map(n=>n*.76),[0,0,0]],
  volcanic:values=>[[1.07,1.02,1.07],[0,0,0]],
  analytic:values=>[[1.55,1.53,1.55],[0,0,0]],
};

export function createPlantLayer(gl,caseId,programs,sampler,vao,{dirty,notice}) {
  const profile=plantProfile(caseId);
  if (!profile) return null;
  let lighting,draws,coat,requested='',current='',timer,disposed=false,info,beds,preparing=false,error='';
  const state=()=>({ready:requested===current&&Boolean(info),preparing,error,...info});
  const report=()=>{notice(state());dirty();};
  let samplerReady,sampled;
  async function prepare(values,key,geometry) {
    const valid=()=>!disposed&&key===requested&&!gl.isContextLost();
    try {
      samplerReady??=programs.preload(sampler);
      await samplerReady;
      if (!valid()) return;
      const support=sampled?.geometry===geometry ? sampled.support
        : await samplePlantSurface(gl,programs,sampler,values,profile,valid);
      if(!support||!valid()) return;
      if(support.length<100) throw Error('有效岩面附着点不足');
      const known=sampled?.geometry===geometry?sampled.skin:null;
      let skin=known;
      if(!skin) {
        const volume=await samplePlantSurface(gl,programs,sampler,values,profile,valid,true);
        if(!volume||!valid())return;
        skin=coatSkin(volume);
      }
      sampled={geometry,support,skin};
      const plants=growPlantInstances(support,profile,values.uKaopuPlantSeed);
      if (!plants.info.green||!plants.info.gold) throw Error('种植区域没有形成绿苔与黄草');
      lighting??=linkPlantProgram(gl);
      const meshes=[...plantMeshKinds,'pile','reference'];
      if(!draws) {
        draws=plantMeshKinds.map(kind=>makeShootDraw(gl,kind));
        draws.push(makeShootDraw(gl,'pile',draws[0].roots));
        draws.push(makeShootDraw(gl,'reference',draws[0].roots));
      }
      for (const [i,mesh] of meshes.entries()) {
        const kind=mesh==='pile'||mesh==='reference'?'green':mesh;
        const {values,counts}=plants.instances[kind],draw=draws[i];
        if(draw.ownsRoots) {
          gl.bindBuffer(gl.ARRAY_BUFFER,draw.roots);
          gl.bufferData(gl.ARRAY_BUFFER,values,gl.STATIC_DRAW);
        }
        draw.counts=counts;
        draw.count=counts.at(-1);
      }
      coat??=createCoat(gl,linkPlantProgram);
      const green=plants.instances.green;
      coat.set(green.values,green.counts[0],plants.info.unit,skin);
      gl.bindVertexArray(vao);
      current=key;
      beds=plants.beds;
      info={...plants.info,coatVertices:skin.points.length,coatFaces:skin.indices.length/3,coatShells:16,
        distributionSeed:values.uKaopuPlantSeed,triangles:skin.indices.length/3*16+draws.reduce((sum,d)=>sum+d.triangles*d.count,0)};
      preparing=false;
      error='';
      report();
    } catch(failure) {
      if(!valid()) return;
      preparing=false;
      error=failure.message||String(failure);
      report();
    }
  }

  return {
    state,
    wake(values,needed) {
      if (!needed||disposed) return;
      const fields=shapeFields[caseId]??shapeFields.iq;
      const geometry=JSON.stringify(fields.map(field=>values[field]));
      const key=geometry+":"+values.uKaopuPlantSeed;
      if (key===requested) return;
      clearTimeout(timer);
      requested=key;
      preparing=true;
      error='';
      // The first rock frame goes to the screen before the attachment pass.
      timer=setTimeout(()=>prepare(values,key,geometry),86);
      report();
    },
    groundContact(settings) {
      const growth=settings.mossGrowth;
      const rising=Math.min(1,Math.max(0,(growth-.16)/.58));
      const maturity=rising*rising*(3-2*rising);
      const mixed=settings.yellowMix*Math.min(1,settings.greenMoss*3);
      return {'uPlantGreenBases[0]':beds[0],'uPlantGoldBases[0]':beds[1],
        uPlantContact:[settings.greenMoss*maturity,settings.yellowGrass*maturity*(1-.82*mixed)]};
    },
    paint(values,settings) {
      if(requested!==current||!info||!(settings.greenMoss>0||settings.yellowGrass>0)||settings.mossGrowth<=0) return;
      const [scale,centre]=(lightFrames[caseId]??lightFrames.iq)(values);
      const uniforms={...values,uIsWet:Number(caseId==='wet'),uPlantUnit:info.unit,uPlantLightScale:scale,uPlantLightCentre:centre,
        uGreen:settings.greenMoss,uGreenFineness:settings.greenFineness,
        uSoloKind:settings.soloKind,
        'uPlantVariants[0]':settings.variants.flatMap(({size,height,tiers},i)=>[settings.amounts[i],size,height,tiers]),
        'uPlantTraits[0]':settings.variants.flatMap(({direction,tone},i)=>{
          const amount=settings.amounts[i];
          return [direction,tone,amount/(1.02-amount*amount)];
        }),
        'uPlantLayerSpecs[0]':settings.variants.flatMap(({layerSpecs})=>layerSpecs.flatMap(({size,height})=>[size,height])),
        uYellow:settings.yellowGrass,uYellowMix:settings.yellowMix};
      const activeTiers=settings.variants.map((kind,i)=>settings.amounts[i]>0?kind.tiers:1);
      const layerCount=pile=>Math.max(0,...activeTiers.filter((n,i)=>i<greenKinds&&!!plantKinds[i].pile===pile&&settings.amounts[i]>0));
      const tiers=[layerCount(false),Math.max(...activeTiers.slice(greenKinds)),1,layerCount(true)];
      tiers.push(tiers[0]);
      const enabled=[[5,6,7].some(i=>settings.amounts[i]>0),settings.yellowGrass>0,settings.yellowGrass>0&&settings.greenMoss>0,tiers[3]>0,[0,1,3,4].some(i=>settings.amounts[i]>0)];
      gl.depthFunc(gl.LESS);
      try {
        coat.draw(uniforms);
        gl.useProgram(lighting.program);
        for (const [i,mesh] of draws.entries()) {
          if (!mesh.count||!enabled[i]) continue;
          gl.bindVertexArray(mesh.vao);
          bindPlantUniforms(gl,lighting.fields,{...uniforms,uKind:i});
          gl.drawElementsInstanced(gl.TRIANGLES,mesh.triangles*3,gl.UNSIGNED_SHORT,0,mesh.counts[tiers[i]-1]);
        }
      } finally {
        gl.bindVertexArray(vao);
      }
    },
    dispose() {
      disposed=true;
      clearTimeout(timer);
      if(lighting) gl.deleteProgram(lighting.program);
      coat?.dispose();
      for(const mesh of draws??[]){
        gl.deleteVertexArray(mesh.vao);
        gl.deleteBuffer(mesh.template);
        gl.deleteBuffer(mesh.index);
        if(mesh.ownsRoots) gl.deleteBuffer(mesh.roots);
      }
    },
  };
}

