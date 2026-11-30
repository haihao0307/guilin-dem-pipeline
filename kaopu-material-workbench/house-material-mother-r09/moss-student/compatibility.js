import { FRACTURE_PLANES, MOSS_COLONIES, ROCK_LAYOUT } from './moss-shape-data.js';
import { fbm, noise, smoothstep } from './random.js';
import { MOSS_PARAMETERS, resolveMossMaterial, validateMossMaterial } from './student-material.js';
import { frameForPrecision } from '../lab-resolution.mjs';

const vertex = `#version 300 es
in vec3 aRock;
in vec3 aDirection;
in vec2 aColony;
in vec3 aNormal;
uniform vec3 uEye, uTarget, uCenter;
uniform float uAspect, uScale, uWidth, uTurn, uDensity;
out vec3 rock, world, smoothNormal;
out float coverage;
void main() {
  vec3 position = aRock + normalize(aDirection/vec3(1.95,.96,1.38))*aColony.x*uDensity;
  rock = position;
  coverage = aColony.y;
  position.x *= uWidth;
  float c=cos(uTurn), s=sin(uTurn);
  world = uCenter + uScale*vec3(c*position.x+s*position.z,position.y,-s*position.x+c*position.z);
  vec3 normal=normalize(aNormal/vec3(uWidth,1.,1.));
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
uniform vec3 uEye;
uniform vec4 uMaterial, uLights;
uniform float uDensity, uCoat, uTime;
out vec4 color;
float grain(vec3 p) {
  vec3 cell=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  vec4 a=dot(cell,vec3(27.1,113.7,74.7))+vec4(0.,27.1,113.7,140.8);
  vec4 lo=fract(sin(a)*43758.54), hi=fract(sin(a+74.7)*43758.54);
  vec4 t=mix(lo,hi,f.z);
  return mix(mix(t.x,t.y,f.x),mix(t.z,t.w,f.x),f.y);
}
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
  vec3 leaf=mix(vec3(.024,.059,.004),vec3(.29,.46,.071),.48*p+.37*fine+.15*q);
  leaf*=uMaterial.z*(1.-.31*uMaterial.x);
  vec3 albedo=mix(mineral,leaf,moss);
  vec3 sun=normalize(vec3(-.66,.74,.35));
  float diffuse=max(dot(normal,sun),0.);
  float coat=mix(uMaterial.y,uMaterial.x,moss)*uCoat;
  float spec=pow(max(dot(normal,normalize(view+sun)),0.),34./uMaterial.w);
  vec3 light=vec3(.23,.28,.31)*uLights.z+diffuse*vec3(.84,.73,.53)+max(normal.y,0.)*.16;
  vec3 firefly=vec3(sin(uTime*.7)*2.,2.7+sin(uTime),cos(uTime*.6)*1.5);
  vec3 delta=firefly-world;
  float glow=uLights.x*uLights.y*max(dot(normal,normalize(delta)),0.)/(.4+dot(delta,delta));
  vec3 result=albedo*light+spec*(.06+.22*coat)+glow*vec3(.25,.23,.07);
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
const planes=FRACTURE_PLANES.map(([x,y,z,offset])=>[normalize(x,y,z),offset]);
const colonies=MOSS_COLONIES.map(([x,y,z,radius,height])=>[normalize(x,y,z),radius,height]);

function buildRock() {
  const segments=120, bands=78, values=[], indices=[];
  for (let row=0; row<=bands; row++) for (let col=0; col<=segments; col++) {
    const polar=Math.PI*row/bands, azimuth=2*Math.PI*col/segments;
    const x=Math.cos(azimuth)*Math.sin(polar), y=Math.cos(polar), z=Math.sin(azimuth)*Math.sin(polar);
    let radius=3;
    for (const [[a,b,c],offset] of planes) {
      const facing=x*a+y*b+z*c;
      if (facing<=0) continue;
      const limit=offset/facing, bevel=Math.max(.055-Math.abs(radius-limit),0)/.055;
      radius=Math.min(radius,limit)-bevel*bevel*.055*.25;
    }
    const ax=x*radius*1.95, ay=y*radius*.96, az=z*radius*1.38;
    const erosion=(fbm(ax*3.1+12,ay*3.1,az*3.1)-.45)*.065+(fbm(ax*15,ay*15+7,az*15,3)-.43)*.017;
    const warp=(noise(ax*5+8,ay*5,az*5)-.5)*.045;
    const seamA=ax*.43+ay*.77+az*.31-.11+warp, seamB=ax*-.58+ay*.23+az*.71+.48+warp*.65;
    const fissure=Math.exp(-Math.pow(seamA/.018,2))*.033+Math.exp(-Math.pow(seamB/.012,2))*.022;
    radius+=erosion-fissure;
    const edge=(fbm(x*10+2,y*10,z*10)-.45)*.14;
    let height=0, coverage=0;
    for (const [[a,b,c],width,peak] of colonies) {
      const distance=Math.hypot(x-a,y-b,z-c)+edge;
      const t=Math.max(0,1-distance*distance/(width*width));
      height=Math.max(height,Math.pow(t,.68)*peak);
      coverage=Math.max(coverage,smoothstep(0,.16,t));
    }
    values.push(x*radius*1.95,y*radius*.96,z*radius*1.38,x,y,z,height,coverage,0,0,0);
    if (row===bands || col===segments) continue;
    const a=row*(segments+1)+col, b=a+segments+1;
    indices.push(a,b,a+1,b,b+1,a+1);
  }
  const offset=(row,col)=>11*(row*(segments+1)+col);
  for (let row=0; row<=bands; row++) for (let col=0; col<=segments; col++) {
    const i=offset(row,col);
    if (row===0 || row===bands) {values[i+9]=row===0 ? 1 : -1;continue;}
    const a=offset(row,(col+segments-1)%segments), b=offset(row,(col+1)%segments);
    const c=offset(row-1,col), d=offset(row+1,col);
    const x=values[b]-values[a], y=values[b+1]-values[a+1], z=values[b+2]-values[a+2];
    const u=values[d]-values[c], v=values[d+1]-values[c+1], w=values[d+2]-values[c+2];
    const n=normalize(y*w-z*v,z*u-x*w,x*v-y*u);
    values[i+8]=n[0]; values[i+9]=n[1]; values[i+10]=n[2];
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
  const { vertices,indices }=buildRock();
  const vao=gl.createVertexArray(), vbo=gl.createBuffer(), ebo=gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER,vbo);
  gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
  for (const [name,size,offset] of [['aRock',3,0],['aDirection',3,12],['aColony',2,24],['aNormal',3,32]]) {
    const location=gl.getAttribLocation(program,name);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location,size,gl.FLOAT,false,44,offset);
  }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ebo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
  const locations=Object.fromEntries(['uEye','uTarget','uCenter','uAspect','uScale','uWidth','uTurn','uDensity','uMaterial','uLights','uCoat','uTime']
    .map(name=>[name,gl.getUniformLocation(program,name)]));
  const control=new AbortController(), events={signal:control.signal};
  const settings={autoOrbit:false,density:1,pause:matchMedia('(prefers-reduced-motion: reduce)').matches};
  let material=resolveMossMaterial(.3,{});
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
    gl.bindVertexArray(vao);
    const loc=locations;
    gl.uniform3fv(loc.uEye,eye());
    gl.uniform3fv(loc.uTarget,target);
    gl.uniform1f(loc.uAspect,canvas.width/canvas.height);
    gl.uniform1f(loc.uDensity,settings.density);
    gl.uniform1f(loc.uTime,time);
    gl.uniform1f(loc.uCoat,material.coatGain);
    gl.uniform4f(loc.uMaterial,material.mossWetness,material.stoneWetness,material.pigmentGain,material.roughnessGain);
    gl.uniform4f(loc.uLights,lighting.fireflyBrightness,Number(lighting.fireflyLighting&&lighting.fireflies),lighting.backgroundLight ? lighting.backgroundLightBrightness : 0,0);
    for (const rock of ROCK_LAYOUT) {
      const [x,y,z]=rock.center;
      gl.uniform3f(loc.uCenter,x,y+.065*Math.sin(time*.45+rock.phase),z);
      gl.uniform1f(loc.uScale,rock.scale);
      gl.uniform1f(loc.uWidth,rock.width||1);
      gl.uniform1f(loc.uTurn,rock.rotation[1]+.045*Math.sin(time*.19+rock.phase));
      gl.drawElements(gl.TRIANGLES,indices.length,gl.UNSIGNED_SHORT,0);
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
    return {material:{...material}, density:settings.density, lighting:{...lighting}, focusIndex, paused:settings.pause, time,
      camera:{position:eye(),target:[...target],focus:[...target],scale:1}};
  }
  function restorePresentation(saved) {
    material=validateMossMaterial(saved.material);
    settings.density=saved.density;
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
    gl.deleteBuffer(vbo);gl.deleteBuffer(ebo);gl.deleteVertexArray(vao);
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
    focusRock, getFocusRock:()=>focusIndex, zoom, resetView, setPrecision, setOutputResolution, getOutputResolution:output,
    capturePresentation:snapshot,restorePresentation,
    setAutoOrbit(value) {settings.autoOrbit=Boolean(value);return settings.autoOrbit;},
    setDensity(value) {settings.density=clamp(value,0,1);dirty=true;return settings.density;},
    getLighting:()=>({...lighting}),
    setLighting(partial) {Object.assign(lighting,partial);dirty=true;return {...lighting};},
    getMaterial:()=>({...material}),
    setMaterial(patch) {Object.assign(material,validateMossMaterial(patch));dirty=true;return {...material};},
    resetMaterial() {material=resolveMossMaterial(.3,{});dirty=true;return {...material};},
  };
  resize();render();
  document.querySelector('#status').hidden=true;
  frame=requestAnimationFrame(tick);
}
