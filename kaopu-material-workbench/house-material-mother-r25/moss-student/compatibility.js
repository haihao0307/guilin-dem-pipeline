import { MOSS_OBJECTS, MOSS_SHAPES, ROCK_LAYOUT } from './moss-shape-data.js';
import { MOSS_PARAMETERS, resolveMossMaterial, validateMossMaterial } from './student-material.js';
import { frameForPrecision } from '../lab-resolution.mjs';
import { normalizeWaterFilm } from '../water-film.mjs';
import { colonyThreshold, normalizeMossCoat } from './moss-coat.js';
import {lichenGLSL,lichenUniform,normalizeLichen} from '../lichen-layer.mjs';

const vertex = `#version 300 es
in vec3 aRock;
in vec3 aCoat;
in float aCoverage;
in vec3 aNormal;
uniform vec3 uEye, uTarget, uCenter;
uniform float uAspect, uScale, uTurn, uDensity, uCoatHeight, uColonyThreshold;
out vec3 rock, world, smoothNormal;
out float coverage;
void main() {
  float strength=.38*aCoverage+.62*min(1.,length(aCoat)/.26);
  float colony=uColonyThreshold<=0. ? 1. : smoothstep(uColonyThreshold,uColonyThreshold+.08,strength);
  vec3 position = aRock + aCoat*(uCoatHeight*colony);
  rock = position;
  coverage = aCoverage*colony;
  float c=cos(uTurn), s=sin(uTurn);
  world = uCenter + uScale*vec3(c*position.x+s*position.z,position.y,-s*position.x+c*position.z);
  vec3 normal=aNormal;
  smoothNormal=vec3(c*normal.x+s*normal.z,normal.y,-s*normal.x+c*normal.z);
  vec3 forward=normalize(uTarget-uEye), right=normalize(cross(forward,vec3(0.,1.,0.))), up=cross(right,forward);
  vec3 offset=world-uEye;
  float depth=dot(offset,forward);
  float lens=2.9042;
  gl_Position=vec4(lens*dot(offset,right)/uAspect,lens*dot(offset,up),1.003*depth-.040,depth);
}`;

const fragment = `#version 300 es
precision highp float;
in vec3 rock, world, smoothNormal;
in float coverage;
uniform vec3 uEye,uKaopuLichen;
uniform vec4 uMaterial, uLights;
uniform vec4 uFilm;
uniform float uFilmScale;
uniform float uDensity, uCoat, uTime, uPaleAmount;
out vec4 color;
float grain(vec3 p) {
  vec3 cell=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  vec4 a=dot(cell,vec3(27.1,113.7,74.7))+vec4(0.,27.1,113.7,140.8);
  vec4 lo=fract(sin(a)*43758.54), hi=fract(sin(a+74.7)*43758.54);
  vec4 t=mix(lo,hi,f.z);
  return mix(mix(t.x,t.y,f.x),mix(t.z,t.w,f.x),f.y);
}
${lichenGLSL}
void main() {
  vec3 geometryNormal=normalize(cross(dFdx(world),dFdy(world)));
  vec3 view=normalize(uEye-world);
  geometryNormal *= dot(geometryNormal,view)<0. ? -1. : 1.;
  vec3 normal=normalize(mix(smoothNormal,geometryNormal,.23));
  float p=grain(rock*8.5), q=grain(rock*28.), fine=grain(rock*125.);
  float moss=smoothstep(.25,.95,coverage*uDensity+(q-.5)*.15);
  float strata=sin(dot(rock,vec3(13.,17.,10.))+p*2.8);
  float bed=.49*p+.35*q+.12*fine+.04*strata;
  vec3 mineral=mix(vec3(.111,.095,.069),vec3(.42,.47,.43),bed)*(1.-.42*uMaterial.y);
  mineral *= 1.-.22*(1.-uPaleAmount)*smoothstep(.51,.77,bed);
  vec4 crust=kaopuLichen(rock,uKaopuLichen,max(length(dFdx(rock)),length(dFdy(rock))));
  mineral=mix(mineral,kaopuLichenPigment(crust),.86*crust.x);
  vec3 leaf=mix(vec3(.024,.059,.004),vec3(.29,.46,.071),.48*p+.37*fine+.15*q);
  leaf*=uMaterial.z*(1.-.31*uMaterial.x);
  vec3 albedo=mix(mineral,leaf,moss);
  vec3 sun=normalize(vec3(-.66,.74,.35));
  float diffuse=max(dot(normal,sun),0.);
  float coat=mix(uMaterial.y,uMaterial.x,moss)*uCoat;
  vec3 halfVector=normalize(view+sun);
  float nh=max(dot(normal,halfVector),0.);
  float reflectance=.06+.22*coat;
  float waterReflection=0.;
  if (uFilm.x > 0. || uFilm.y > 0.) {
    float frequency=9.*uFilmScale;
    float pool=mix(grain(rock*frequency),grain(rock*frequency*3.3+7.9),.34);
    float patches=.16+.84*smoothstep(.22+.17*uFilm.w,.60+.20*uFilm.w,pool);
    vec2 film=uFilm.xy*mix(1.,patches,uFilm.w);
    albedo=mix(mineral*mix(1.,.81,film.x),leaf*mix(1.,.84,film.y),moss);
    float water=mix(film.x,film.y,moss);
    float roughness=clamp(uFilm.z+.045,.085,.76);
    float alpha2=pow(roughness,4.);
    float nv=max(dot(normal,view),.001);
    float hv=clamp(dot(halfVector,view),0.,1.);
    float denominator=nh*nh*(alpha2-1.)+1.;
    float distribution=alpha2/max(3.14159265*denominator*denominator,1.e-6);
    float smith=.5/max(diffuse*sqrt(nv*nv*(1.-alpha2)+alpha2)
      +nv*sqrt(diffuse*diffuse*(1.-alpha2)+alpha2),1.e-5);
    float fresnel=.0204+.9796*pow(1.-hv,5.);
    waterReflection=water*diffuse*distribution*smith*fresnel;
  }
  float spec=pow(nh,34./uMaterial.w);
  vec3 light=vec3(.23,.28,.31)*uLights.z+diffuse*vec3(.84,.73,.53)+max(normal.y,0.)*.16;
  vec3 firefly=vec3(sin(uTime*.7)*2.,2.7+sin(uTime),cos(uTime*.6)*1.5);
  vec3 delta=firefly-world;
  float glow=uLights.x*uLights.y*max(dot(normal,normalize(delta)),0.)/(.4+dot(delta,delta));
  vec3 result=albedo*light+spec*reflectance+waterReflection*vec3(.84,.73,.53)+glow*vec3(.25,.23,.07);
  color=vec4(pow(max(result,vec3(0.)),vec3(.48)),1.);
}`;

const skyVertex = `#version 300 es
out vec2 vUV;
void main() {
  vec2 uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  vUV=uv; gl_Position=vec4(uv*2.-1.,.999,1.);
}`;
const skyFragment = `#version 300 es
precision highp float;
in vec2 vUV;
out vec4 color;
void main() {
  vec2 v=vUV-vec2(.52,.53);
  float vignette=exp(-3.3*dot(v,v));
  float light=exp(-6.*dot(v-vec2(-.22,.25),v-vec2(-.22,.25)));
  color=vec4(vec3(.057,.07,.052)+vignette*vec3(.112,.112,.072)+light*vec3(.072,.073,.039),1.);
}`;

const clamp = (value,min,max) => Math.max(min,Math.min(max,value));
const normalize = (x,y,z) => {
  const length=Math.hypot(x,y,z);
  return [x/length,y/length,z/length];
};
function buildRock(shape) {
  const segments=120, bands=78, values=[], indices=[];
  const [sx,sy,sz]=shape.definition.axes;
  for (let row=0; row<=bands; row++) for (let col=0; col<=segments; col++) {
    const polar=Math.PI*row/bands, azimuth=2*Math.PI*col/segments;
    const x=Math.cos(azimuth)*Math.sin(polar), y=Math.cos(polar), z=Math.sin(azimuth)*Math.sin(polar);
    const point=shape.rockPoint(x,y,z), {height,coverage}=shape.colonyAt(x,y,z);
    const coat=normalize(x/sx,y/sy,z/sz).map(value=>value*height);
    values.push(...point,...coat,coverage,0,0,0);
    if (row===bands || col===segments) continue;
    const a=row*(segments+1)+col, b=a+segments+1;
    indices.push(a,b,a+1,b,b+1,a+1);
  }
  const offset=(row,col)=>10*(row*(segments+1)+col);
  for (let row=0; row<=bands; row++) for (let col=0; col<=segments; col++) {
    const i=offset(row,col);
    if (row===0 || row===bands) {values[i+8]=row===0 ? 1 : -1;continue;}
    const a=offset(row,(col+segments-1)%segments), b=offset(row,(col+1)%segments);
    const c=offset(row-1,col), d=offset(row+1,col);
    const x=values[b]-values[a], y=values[b+1]-values[a+1], z=values[b+2]-values[a+2];
    const u=values[d]-values[c], v=values[d+1]-values[c+1], w=values[d+2]-values[c+2];
    const n=normalize(y*w-z*v,z*u-x*w,x*v-y*u);
    values[i+7]=n[0]; values[i+8]=n[1]; values[i+9]=n[2];
  }
  return { vertices:new Float32Array(values), indices:new Uint16Array(indices) };
}

function makeProgram(gl, vertexSource, fragmentSource) {
  const program=gl.createProgram();
  const shaders=[[gl.VERTEX_SHADER,vertexSource],[gl.FRAGMENT_SHADER,fragmentSource]].map(([type,source])=>{
    const shader=gl.createShader(type);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);
    return shader;
  });
  gl.linkProgram(program);
  for (const shader of shaders) gl.deleteShader(shader);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  return program;
}

export function startCompatibility(reason) {
  const original=document.querySelector('canvas');
  const canvas=original.cloneNode(false);
  original.replaceWith(canvas);
  const gl=canvas.getContext('webgl2',{antialias:true,alpha:false});
  if (!gl) throw Error('这个浏览器暂时无法启动 WebGPU 或 WebGL2 三维渲染。');
  const program=makeProgram(gl,vertex,fragment), sky=makeProgram(gl,skyVertex,skyFragment);
  const assets=MOSS_SHAPES.map(shape=>{
    const {vertices,indices}=buildRock(shape);
    const vao=gl.createVertexArray(), vbo=gl.createBuffer(), ebo=gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER,vbo);
    gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
    for (const [name,size,offset] of [['aRock',3,0],['aCoat',3,12],['aCoverage',1,24],['aNormal',3,28]]) {
      const location=gl.getAttribLocation(program,name);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location,size,gl.FLOAT,false,40,offset);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ebo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
    return {vao,vbo,ebo,count:indices.length};
  });
  const locations=Object.fromEntries(['uEye','uTarget','uCenter','uAspect','uScale','uTurn','uDensity','uMaterial','uLights','uCoat','uTime','uFilm','uFilmScale','uCoatHeight','uColonyThreshold','uPaleAmount','uKaopuLichen']
    .map(name=>[name,gl.getUniformLocation(program,name)]));
  const control=new AbortController(), events={signal:control.signal};
  const settings={autoOrbit:false,pause:matchMedia('(prefers-reduced-motion: reduce)').matches};
  let material=resolveMossMaterial(.3,{});
  let waterFilm=normalizeWaterFilm();
  let mossCoat=normalizeMossCoat();
  let lichen=normalizeLichen();
  const lighting={fireflyBrightness:1,fireflyLighting:true,fireflies:true,backgroundLight:true,backgroundLightBrightness:1};
  let target=[0,2.17,0], yaw=.23, pitch=.19, distance=6.35;
  let time=8, focusIndex=null, preset='native', manualSize=null, dirty=true, previous=null, frame=0, pointer=null;
  const eye=()=>[target[0]+distance*Math.sin(yaw)*Math.cos(pitch),target[1]+distance*Math.sin(pitch),target[2]+distance*Math.cos(yaw)*Math.cos(pitch)];
  function resolution() {
    return frameForPrecision(preset,innerWidth,innerHeight) || manualSize;
  }
  function output() {
    const width=gl.drawingBufferWidth, height=gl.drawingBufferHeight, spec=resolution();
    return {width,height,preset,fixed:Boolean(spec),exact:!spec || (width===spec.width&&height===spec.height)};
  }
  function resize() {
    const spec=resolution() || {width:innerWidth,height:innerHeight};
    canvas.width=spec.width;
    canvas.height=spec.height;
    gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight);
    dirty=true;
  }
  function setPrecision(next) {
    const spec=frameForPrecision(next,innerWidth,innerHeight);
    if (spec && Math.max(spec.width,spec.height)>gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)) throw RangeError('当前 WebGL2 设备无法渲染该精度。');
    preset=next;
    manualSize=null;
    resize();
    return output();
  }
  function setOutputResolution(width,height) {
    if (width===undefined&&height===undefined) return setPrecision('native');
    const limit=gl.getParameter(gl.MAX_RENDERBUFFER_SIZE);
    if (![width,height].every(value=>Number.isInteger(value)&&value>0&&value<=limit)) throw RangeError('当前 WebGL2 设备无法渲染该精度。');
    preset='native'; manualSize={width,height};
    resize();
    return output();
  }
  function resetView() {
    target=[0,2.17,0];
    yaw=.23; pitch=.19; distance=6.35; focusIndex=null;
    dirty=true;
  }
  function focusRock(index) {
    if (index===null) {resetView(); return null;}
    const rock=ROCK_LAYOUT[index];
    if (!rock) throw RangeError('Unknown Moss rock index.');
    focusIndex=index;
    target=[...rock.center];
    distance=rock.scale*8.4;
    dirty=true;
    return index;
  }
  function zoom(factor) { distance=clamp(distance*factor,.52,15); dirty=true; }
  function pause(value) { settings.pause=Boolean(value); previous=null; }
  function render() {
    if (gl.isContextLost()) return;
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(sky);
    gl.drawArrays(gl.TRIANGLES,0,3);
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(program);
    const loc=locations;
    gl.uniform3fv(loc.uEye,eye());
    gl.uniform3fv(loc.uTarget,target);
    gl.uniform1f(loc.uAspect,canvas.width/canvas.height);
    const active=mossCoat.coverage>0 && mossCoat.height>0;
    gl.uniform1f(loc.uDensity,active ? mossCoat.coverage : 0);
    gl.uniform1f(loc.uCoatHeight,active ? mossCoat.height : 0);
    gl.uniform1f(loc.uColonyThreshold,colonyThreshold(mossCoat.coverage));
    gl.uniform1f(loc.uPaleAmount,mossCoat.paleAmount);
    gl.uniform3fv(loc.uKaopuLichen,lichenUniform(lichen));
    gl.uniform1f(loc.uTime,time);
    gl.uniform1f(loc.uCoat,material.coatGain);
    gl.uniform4f(loc.uMaterial,material.mossWetness,material.stoneWetness,material.pigmentGain,material.roughnessGain);
    gl.uniform4f(loc.uFilm,waterFilm.rockFilm,waterFilm.leafFilm,waterFilm.filmRoughness,waterFilm.filmBreakup);
    gl.uniform1f(loc.uFilmScale,waterFilm.filmScale);
    gl.uniform4f(loc.uLights,lighting.fireflyBrightness,Number(lighting.fireflyLighting&&lighting.fireflies),lighting.backgroundLight ? lighting.backgroundLightBrightness : 0,0);
    for (const [index,rock] of ROCK_LAYOUT.entries()) {
      const {vao,count}=assets[index];
      const [x,y,z]=rock.center;
      gl.uniform3f(loc.uCenter,x,y+.065*Math.sin(time*.45+rock.phase),z);
      gl.uniform1f(loc.uScale,rock.scale);
      gl.uniform1f(loc.uTurn,rock.rotation[1]+.045*Math.sin(time*.19+rock.phase));
      gl.bindVertexArray(vao);
      gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_SHORT,0);
    }
    dirty=false;
  }
  function tick(now) {
    const dt=previous===null ? 0 : Math.min(.04,(now-previous)/1000);
    previous=now;
    if (!settings.pause) {time+=dt; dirty=true;}
    if (settings.autoOrbit && !pointer) {yaw+=dt*.23; dirty=true;}
    if (dirty) render();
    frame=requestAnimationFrame(tick);
  }
  function snapshot() {
    return {material:{...material}, waterFilm:{...waterFilm}, mossCoat:{...mossCoat},lichen:{...lichen}, density:mossCoat.coverage,
      lighting:{...lighting}, focusIndex, paused:settings.pause, time,
      camera:{position:eye(),target:[...target],focus:[...target],scale:1}};
  }
  function restorePresentation(saved) {
    material=validateMossMaterial(saved.material);
    if (saved.waterFilm) waterFilm=normalizeWaterFilm(saved.waterFilm);
    mossCoat=normalizeMossCoat(saved.mossCoat ?? {coverage:saved.density});
    lichen=normalizeLichen(saved.lichen??lichen);
    settings.autoOrbit=false;
    pause(saved.paused);
    Object.assign(lighting,saved.lighting);
    focusIndex=saved.focusIndex; time=saved.time;
    target=[...saved.camera.target];
    const [dx,dy,dz]=saved.camera.position.map((value,index)=>value-target[index]);
    distance=Math.hypot(dx,dy,dz);
    yaw=Math.atan2(dx,dz); pitch=Math.asin(dy/distance);
    dirty=true;
  }
  function dispose() {
    control.abort();
    cancelAnimationFrame(frame);
    for (const {vao,vbo,ebo} of assets) {
      gl.deleteBuffer(vbo);gl.deleteBuffer(ebo);gl.deleteVertexArray(vao);
    }
    gl.deleteProgram(program);gl.deleteProgram(sky);
    delete window.mossStudent;
  }
  canvas.addEventListener('pointerdown',event=>{
    if (event.button!==0||pointer) return;
    canvas.setPointerCapture(event.pointerId);
    pointer={id:event.pointerId,x:event.clientX,y:event.clientY};
  },events);
  canvas.addEventListener('pointermove',event=>{
    if (pointer?.id!==event.pointerId) return;
    yaw-=(event.clientX-pointer.x)*.008;
    pitch=clamp(pitch+(event.clientY-pointer.y)*.007,-1.4,1.4);
    pointer.x=event.clientX;pointer.y=event.clientY;dirty=true;
  },events);
  canvas.addEventListener('lostpointercapture',()=>{pointer=null;},events);
  canvas.addEventListener('wheel',event=>{event.preventDefault();zoom(Math.exp(clamp(event.deltaY*.0015,-1,1)));},{...events,passive:false});
  canvas.addEventListener('webglcontextlost',event=>{
    event.preventDefault();
    const detail=window.kaopuRenderLoss={reason:'webgl-context-lost',snapshot:snapshot()};
    window.dispatchEvent(new CustomEvent('kaopu-render-lost',{detail}));
    dispose();
  },events);
  window.addEventListener('resize',resize,events);
  window.addEventListener('pagehide',dispose,events);
  window.moss={settings,pause,resetView,render,dispose};
  window.mossStudent={
    backend:'WebGL2', fallbackReason:reason, parameters:MOSS_PARAMETERS, rockCount:ROCK_LAYOUT.length,
    getObjectDefinitions:()=>MOSS_OBJECTS,
    focusRock, getFocusRock:()=>focusIndex, zoom, resetView, setPrecision, setOutputResolution, getOutputResolution:output,
    capturePresentation:snapshot,restorePresentation,
    setAutoOrbit(value) {settings.autoOrbit=Boolean(value);return settings.autoOrbit;},
    getMossCoat:()=>({...mossCoat}),
    setMossCoat,
    getLichen:()=>({...lichen}),
    setLichen(patch) {
      lichen=normalizeLichen({...lichen,...patch});
      render();
      return {...lichen};
    },
    setDensity(value) {
      if (!Number.isFinite(value)) throw TypeError('Moss density must be finite.');
      return setMossCoat({coverage:value}).coverage;
    },
    getLighting:()=>({...lighting}),
    setLighting(partial) {Object.assign(lighting,partial);dirty=true;return {...lighting};},
    getMaterial:()=>({...material}),
    getWaterFilm:()=>({...waterFilm}),
    setWaterFilm(patch) {waterFilm=normalizeWaterFilm({...waterFilm,...patch});dirty=true;return {...waterFilm};},
    setMaterial(patch) {Object.assign(material,validateMossMaterial(patch));dirty=true;return {...material};},
    resetMaterial() {material=resolveMossMaterial(.3,{});dirty=true;return {...material};},
  };
  resize();render();
  document.querySelector('#status').hidden=true;
  frame=requestAnimationFrame(tick);

  function setMossCoat(patch) {
    mossCoat=normalizeMossCoat({...mossCoat,...patch});
    dirty=true;
    return {...mossCoat};
  }
}
