import {fireflyUniforms,fireflyLight} from './firefly-light.mjs';
import {bindPlantUniforms,plantFar,plantNear,samplePlantSurface} from './plant-surface.mjs';
import {growPlantInstances,plantKinds,plantMeshKinds,plantProfile,shootStride,shootTemplate} from './plant-shoots.mjs';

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
layout(location=10) in float aTier;
uniform int uKind,uIsWet;
uniform vec2 uPlantLayerSpecs[21];
uniform vec4 uPlantVariants[${plantKinds.length}];
uniform vec3 uCameraOrigin,uCameraTarget,iResolution;
uniform float uCameraLens,uInspectZoom;
uniform vec2 uInspectPan;
uniform float uGreen,uGreenFineness,uYellow,uYellowMix,uPlantCoverage;
uniform float uKaopuMossGrowth,uKaopuMossWind,uKaopuFxTime;
out vec3 vWorld,vPigment,vSupport;
out vec4 vLamina;

void main() {
  bool gold=uKind==1, capsule=uKind==2;
  bool greenPlant=uKind==0;
  const int yellowForm = ${plantKinds.length-1};
  int form=yellowForm;
  if (greenPlant) {
    float best=-1.;
    for(int i=0;i<yellowForm;i++){
      float probability=i<3?aSpeciesNear[i]:aSpeciesFar[i-3];
      float fitness=probability*sqrt(uPlantVariants[i].x);
      if(fitness>best){best=fitness;form=i;}
    }
  }
  vec4 variant=uPlantVariants[form];
  if(aTier>=variant.w){
    gl_Position=vec4(2.,2.,2.,1.);
    return;
  }
  bool feather=greenPlant&&form==0, star=greenPlant&&form==1, cushion=greenPlant&&form==2;
  bool pale=greenPlant&&form==3, coral=greenPlant&&form==4, velvet=greenPlant&&form==5;
  bool twig=aPart>2.5;
  if(twig&&!(pale||coral)){
    gl_Position=vec4(2.,2.,2.,1.);
    return;
  }
  float greenCut=mix(.76,.016,pow(uGreen,.70));
  float speciesCoverage=uPlantCoverage*variant.x;
  float speciesCut=mix(.77,.016,pow(speciesCoverage,.70));
  float yellowCut=mix(.54,.029,sqrt(uYellow));
  // "混生" changes eligibility. Every potential shoot keeps the same root.
  float mixing=uYellowMix*smoothstep(0.,.34,uGreen);
  float alongside=aCover.z*smoothstep(greenCut-.06,greenCut+.063,aCover.x);
  float separate=aCover.y*(1.-.95*mixing);
  float mixed=alongside*mixing*1.33;
  float yellowPatch=max(separate,mixed);
  bool greenPlace=speciesCoverage>0. && aCover.x>speciesCut && aCover.w<sqrt(speciesCoverage);
  bool yellowPlace=uYellow>0. && yellowPatch>yellowCut && aCover.w<sqrt(uYellow);
  bool sporePlace=uYellow>0. && uGreen>0. && aCover.x>max(.28,greenCut) && aCover.w<uYellow*.77;
  float age=smoothstep(aLife.z,min(1.,aLife.z+.33),uKaopuMossGrowth);
  if (age<.008 || (capsule?!sporePlace:gold?!yellowPlace:!greenPlace)) {
    gl_Position=vec4(2.,2.,2.,1.);
    vWorld=aRoot;vPigment=vec3(0.);vSupport=aSurface.xyz;vLamina=vec4(0.);
    return;
  }

  vec3 support=aSurface.xyz;
  bool upright=gold||capsule;
  // Rock normal locates the attachment; gravity determines the grass axis.
  vec3 axis=upright?vec3(0.,1.,0.):normalize(support*.90+vec3(0.,.16,0.));
  vec3 lean=aLean.xyz-axis*dot(aLean.xyz,axis);
  if(gold) lean=mix(lean,vec3(aMixedFan.x,0.,aMixedFan.y),mixed/max(.001,separate+mixed));
  vec3 ortho=normalize(cross(axis,abs(axis.y)<.88?vec3(0.,1.,0.):vec3(0.,0.,1.)));
  vec3 tangent=normalize(cross(ortho,axis));
  float clock=uKaopuFxTime;
  float drift=dot(aRoot,vec3(2.75,.9,2.17));
  vec3 gust=vec3(.68,.018,.74);
  gust-=axis*dot(axis,gust);
  float wind=sin(clock*(gold||capsule?2.76:3.05)+drift)
    +.28*sin(clock*4.94+.72*drift+2.*aLean.w);
  vec2 layerScale=mix(vec2(.48),vec2(1.52),uPlantLayerSpecs[form*3+int(aTier)]);
  float stature=(upright?mix(.30,1.61,variant.z):mix(.28,1.59,variant.z))*layerScale.y;
  float clump=sin(dot(aRoot,vec3(39.4,47.2,31.8)))*sin(dot(aRoot,vec3(-28.3,36.1,55.7)));
  float brush=uIsWet==1&&!upright?(.96+.17*clump):1.;
  float formHeight=cushion?.52:star?1.17:coral?.68:pale?.90:velvet?.77:1.;
  float height=aSurface.w*stature*age*brush*formHeight;
  float leafSize=aLife.y*mix(.26,1.78,variant.y)*layerScale.x;
  vec3 driftRatio=lean*(capsule?.24:gold?1.:.54)
    +uKaopuMossWind*wind*gust*(capsule?.46:gold?.29:.28);
  if(gold) driftRatio*=min(1.,.42/max(.42,length(driftRatio)));
  vec3 bend=height*driftRatio;
  float t=star&&aPart>.5 ? .64+.34*aRest.x : aRest.x;
  vec3 centre=aRoot+axis*height*t+bend*t*t;
  vec3 stem=normalize(axis*height+2.*t*bend);
  float angle=aRest.y+(aPart>0.5&&aPart<1.5?aLean.w*6.2831853:0.);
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
  if(aPart<.5){
    float radius=leafSize*(capsule?.076:gold?.070:.056)*mix(1.16,.38,t)*sqrt(age);
    pos+=ray*radius;
  } else if(aPart<1.5) {
    float leafAge=smoothstep(.12+t*.26,.75+t*.22,age);
    float blade=leafSize*mix(.66,1.17,sin(t*3.7+.49))*mix(.52,1.07,aLife.w)*leafAge*(gold?1.:.87);
    float halfWidth=blade*(gold?.159:mix(.292,.096,uGreenFineness));
    halfWidth*=pale||coral?.36:star?.69:feather?.77:1.16;
    if(feather) blade*=mix(1.19,.58,smoothstep(.48,.94,t));
    if(star) blade*=1.21;
    if(cushion) blade*=.78;
    if(velvet) { halfWidth*=.59; blade*=.75; }
    float belly=max(0.,rim)*mix(1.08,.63,along);
    pos+=ray*blade*(along*(gold?.61:1.05)+.18*rim)
         +stem*blade*(along*(gold?1.07:.27)+.24*rim)
         +crossBlade*halfWidth*belly*flank
         -stem*abs(flank)*halfWidth*belly*.44;
    tissue=1.;
  } else if(twig) {
    float signBranch=aPart>3.5?1.:-1.;
    vec3 branch=normalize(ray*.74+crossBlade*signBranch*.54+stem*.42);
    float len=leafSize*(coral?.77:1.19);
    pos+=len*(ray*.39+stem*.21+along*branch)+crossBlade*(.071*len*flank*rim);
    tissue=.36;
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
  if (cushion) green=mix(green,vec3(.17,.23,.101),.40);
  if (pale) green=mix(vec3(.144,.158,.121),vec3(.48,.49,.39),.38*aLife.x+.54*t);
  if (velvet) green*=vec3(.84,1.12,.83);
  if (coral) green=mix(vec3(.092,.129,.045),vec3(.275,.367,.136),.34*aLife.x+.54*t);
  float newTips=smoothstep(.58,.93,.70*aLife.x+.31*aLean.w)*smoothstep(.53,1.,t*.67+along*.43);
  green=mix(green,vec3(.294,.329,.059),newTips*.55);
  if(uIsWet==1) {
    float fresh=smoothstep(.42,1.,t*.68+along*.47);
    float variation=.5+.5*clump;
    green*=mix(vec3(.83,.91,.87),vec3(1.09,1.07,.91),variation);
    green=mix(green,vec3(.22,.279,.086),.24*fresh*variation);
  }
  vec3 tip=mix(vec3(.297,.202,.037),vec3(.612,.442,.124),aLife.x);
  vec3 color=gold?mix(vec3(.093,.081,.017),tip,smoothstep(.03,.78,t*.68+along*.52)):green;
  color*=mix(.54,1.24,t*.64+along*.35)*(.82+.24*aLife.w)*(1.+.17*(1.-age));
  if(aPart<.5) color*=capsule?1.:.64;
  if(capsule) color=aPart<.5?mix(vec3(.090,.040,.012),vec3(.275,.126,.029),smoothstep(.22,.92,t)):
    mix(vec3(.245,.090,.014),vec3(.537,.294,.076),along);
  vWorld=pos;vPigment=color;vSupport=support;
  vLamina=vec4(tissue,along,aPart,t);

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
uniform vec3 uCameraOrigin,iResolution,uKeyTint,uFillTint,uPlantLightScale,uPlantLightCentre;
uniform vec2 uKeyAngles,uFillAngles;
uniform float uKeyPower,uFillPower,uCameraLens,uInspectZoom,uKaopuLeafFilm,uKaopuFilmRoughness,uKaopuGlowAmount;
uniform int uIsWet;
${fireflyUniforms}
out vec4 outColor;
float studioFootprint(vec3 point) {
  return max(.0001,length(point-uCameraOrigin)/(iResolution.y*uCameraLens*max(uInspectZoom,.35)));
}
${fireflyLight}

vec3 spinLight(vec3 p,vec2 a){
  float c=cos(a.x),s=sin(a.x);p.xz=mat2(c,-s,s,c)*p.xz;
  c=cos(a.y);s=sin(a.y);p.yz=mat2(c,-s,s,c)*p.yz;return p;
}

void main(){
  vec3 delta=vWorld-uCameraOrigin;
  vec3 view=-normalize(delta);
  vec3 normal=normalize(cross(dFdx(vWorld),dFdy(vWorld)));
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

function linkPlantProgram(gl) {
  const vertex=compile(gl,gl.VERTEX_SHADER,vertexSource);
  const fragment=compile(gl,gl.FRAGMENT_SHADER,fragmentSource);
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

function makeShootDraw(gl,kind) {
  const {vertices,indices}=shootTemplate(kind);
  const vao=gl.createVertexArray();
  const template=gl.createBuffer(),index=gl.createBuffer(),roots=gl.createBuffer();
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
  attribute(gl,10,1,shootStride,27,true);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,index);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
  return {vao,template,index,roots,triangles:indices.length/3,count:0};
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
  let lighting,draws,requested='',current='',timer,disposed=false,info,beds,preparing=false,error='';
  const state=()=>({ready:requested===current&&Boolean(info),preparing,error,...info});
  const report=()=>{notice(state());dirty();};
  let samplerReady;
  async function prepare(values,key) {
    const valid=()=>!disposed&&key===requested&&!gl.isContextLost();
    try {
      samplerReady??=programs.preload(sampler);
      await samplerReady;
      if (!valid()) return;
      const support=await samplePlantSurface(gl,programs,sampler,values,profile,valid);
      if(!support||!valid()) return;
      if(support.length<100) throw Error('有效岩面附着点不足');
      const plants=growPlantInstances(support,profile);
      if (!plants.info.green||!plants.info.gold) throw Error('种植区域没有形成绿苔与黄草');
      lighting??=linkPlantProgram(gl);
      draws??=plantMeshKinds.map(kind=>makeShootDraw(gl,kind));
      for (const [i,kind] of plantMeshKinds.entries()) {
        const {values,counts}=plants.instances[kind],draw=draws[i];
        gl.bindBuffer(gl.ARRAY_BUFFER,draw.roots);
        gl.bufferData(gl.ARRAY_BUFFER,values,gl.STATIC_DRAW);
        draw.counts=counts;
        draw.count=counts.at(-1);
      }
      gl.bindVertexArray(vao);
      current=key;
      beds=plants.beds;
      info={...plants.info,triangles:draws.reduce((sum,d)=>sum+d.triangles*d.count,0)};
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
      const key=JSON.stringify(fields.map(field=>values[field]));
      if (key===requested) return;
      clearTimeout(timer);
      requested=key;
      preparing=true;
      error='';
      // The first rock frame goes to the screen before the attachment pass.
      timer=setTimeout(()=>prepare(values,key),86);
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
      const uniforms={...values,uIsWet:Number(caseId==='wet'),uPlantLightScale:scale,uPlantLightCentre:centre,
        uGreen:settings.greenMoss,uGreenFineness:settings.greenFineness,uPlantCoverage:settings.plantCoverage,
        'uPlantVariants[0]':settings.variants.flatMap(({amount,size,height,tiers})=>[amount,size,height,tiers]),
        'uPlantLayerSpecs[0]':settings.variants.flatMap(({layerSpecs})=>layerSpecs.flatMap(({size,height})=>[size,height])),
        uYellow:settings.yellowGrass,uYellowMix:settings.yellowMix};
      const greenTiers=Math.max(1,...settings.variants.slice(0,-1).map(kind=>kind.amount>0?kind.tiers:1));
      const tiers=[greenTiers,settings.variants.at(-1).tiers,1];
      gl.useProgram(lighting.program);
      gl.depthFunc(gl.LESS);
      try {
        for (const [i,mesh] of draws.entries()) {
          if (!mesh.count||(i===0?settings.greenMoss<=0:settings.yellowGrass<=0)) continue;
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
      for(const mesh of draws??[]){
        gl.deleteVertexArray(mesh.vao);
        gl.deleteBuffer(mesh.template);
        gl.deleteBuffer(mesh.index);
        gl.deleteBuffer(mesh.roots);
      }
    },
  };
}

