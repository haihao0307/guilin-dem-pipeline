import {add,scale,dot,cross,unit,createForestGeometry,createMotes} from './geography-nest-geometry-r29.mjs';
import * as shaders from './geography-nest-light-r29.mjs';

const sun=unit([-.094,.850,.523]);
const identity=new Float32Array([1,0,0,0,1,0,0,0,1]);
const zero=[0,0,0];
const near=.10, far=69;
function times(a,b) {
  const out=new Float32Array(16);
  for(let col=0;col<4;col++) for(let row=0;row<4;row++){
    for(let i=0;i<4;i++) out[col*4+row]+=a[i*4+row]*b[col*4+i];
  }
  return out;
}
function viewOf(eye,right,up,forward) {
  return new Float32Array([
    right[0],up[0],-forward[0],0,
    right[1],up[1],-forward[1],0,
    right[2],up[2],-forward[2],0,
    -dot(eye,right),-dot(eye,up),dot(eye,forward),1
  ]);
}
function perspective(lens) {
  const z=(far+near)/(near-far), w=2*near*far/(near-far);
  return new Float32Array([1/lens[0],0,0,0,0,1/lens[1],0,0,0,0,z,-1,0,0,w,0]);
}
function lightingProjection() {
  const eye=add([0,7,19],scale(sun,39));
  const direction=scale(sun,-1);
  const right=unit(cross(direction,[0,1,0]));
  const up=cross(right,direction);
  const projection=new Float32Array([1/23,0,0,0,0,1/31,0,0,0,0,-2/70,0,0,0,-(73+3)/70,1]);
  return times(projection,viewOf(eye,right,up,direction));
}
function smooth(lower,upper,x) {
  const t=Math.max(0,Math.min(1,(x-lower)/(upper-lower)));
  return t*t*(3-2*t);
}
function flightCamera(seconds,pose,aspect) {
  const z=-3.5+seconds*.533;
  const center=[.56*Math.sin(seconds*.24),2.10+.21*Math.sin(seconds*.41),z];
  const forward=unit([.06*Math.cos(seconds*.33)-.035,.727+.046*Math.sin(seconds*.33),.667]);
  const right=unit(cross(forward,[0,1,0]));
  const up=cross(right,forward);
  const [yaw,pitch,zoom,x,y,d]=pose;
  const origin=add(center,add(scale(right,x),add(scale(up,y),scale(forward,d))));
  origin[1]=Math.max(.45,origin[1]);
  const pan=add(scale(forward,Math.cos(yaw)),scale(right,-Math.sin(yaw)));
  const aim=unit(add(scale(pan,Math.cos(pitch)),scale(up,-Math.sin(pitch))));
  const axis=unit(cross(aim,up));
  const vertical=cross(axis,aim);
  const roll=.045*Math.sin(seconds*.48+.72);
  const r=add(scale(axis,Math.cos(roll)),scale(vertical,Math.sin(roll)));
  const u=add(scale(vertical,Math.cos(roll)),scale(axis,-Math.sin(roll)));
  const halfAngle=.479/zoom;
  const lens=[halfAngle*aspect,halfAngle];
  return {eye:origin,right:r,up:u,forward:aim,lens,projection:times(perspective(lens),viewOf(origin,r,u,aim))};
}
function birdAt(t) {
  const lead=1-smooth(3,12,t);
  const sway=.41*Math.sin(t*.70)+.28*Math.sin(t*.29)+.77*lead;
  const z=2.25+t*.533+.59*Math.sin(t*.27)+.67*smooth(5,15,t)-1.63*lead;
  const y=8.70+.23*Math.cos(t*.79)+.37*Math.sin(t*.23)+.94*smooth(5,15,t)-1.29*lead;
  const roll=.29*Math.sin(t*.81+.7)-.11;
  const yaw=.19*Math.cos(t*.63)+.13*Math.sin(t*.22);
  const front=unit([Math.sin(yaw),.035*Math.sin(t),Math.cos(yaw)]);
  const right=unit(cross([0,1,0],front));
  const side=add(scale(right,Math.cos(roll)),scale(cross(front,right),Math.sin(roll)));
  const up=unit(cross(front,side));
  const gate=smooth(.21,.58,.5+.5*Math.sin(t*.72+.3));
  const phase=t*7.4+4.87;
  const beat=[-.16+.46*gate*Math.sin(phase),-.19+.61*gate*Math.sin(phase-.13),
    -.20+.71*gate*Math.sin(phase-.32),-.16+.79*gate*Math.sin(phase-.52)];
  return {position:[sway,y,z],axes:new Float32Array([...scale(side,.74+.26*(1-lead)),...scale(up,.81+.19*(1-lead)),...scale(front,.77+.23*(1-lead))]),beat};
}
function link(gl,vertexSource,fragmentSource) {
  const program=gl.createProgram();
  for(const [type,source] of [[gl.VERTEX_SHADER,vertexSource],[gl.FRAGMENT_SHADER,fragmentSource]]){
    const shader=gl.createShader(type);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  const locations=new Map();
  const u=name=>{
    if(!locations.has(name)) locations.set(name,gl.getUniformLocation(program,name));
    return locations.get(name);
  };
  return {program,u};
}
function createTexture(gl) {
  const texture=gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D,texture);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  return texture;
}
function makeTarget(gl, hasColor, hasDepth, hdr=false) {
  const framebuffer=gl.createFramebuffer();
  const color=hasColor?createTexture(gl):null;
  const depth=hasDepth?createTexture(gl):null;
  let width=0,height=0;
  let floating=hdr;
  function allocateColor(w,h) {
    gl.bindTexture(gl.TEXTURE_2D,color);
    gl.texImage2D(gl.TEXTURE_2D,0,floating?gl.RGBA16F:gl.RGBA8,w,h,0,gl.RGBA,
      floating?gl.HALF_FLOAT:gl.UNSIGNED_BYTE,null);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,color,0);
  }
  function resize(w,h) {
    if(w===width&&h===height) return;
    width=w;height=h;
    gl.bindFramebuffer(gl.FRAMEBUFFER,framebuffer);
    if(color) {
      gl.bindTexture(gl.TEXTURE_2D,color);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      allocateColor(w,h);
    } else {
      gl.drawBuffers([gl.NONE]);
      gl.readBuffer(gl.NONE);
    }
    if(depth) {
      gl.bindTexture(gl.TEXTURE_2D,depth);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.DEPTH_COMPONENT24,w,h,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,depth,0);
    }
    let ready=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE;
    if(!ready&&floating&&color){
      floating=false;
      allocateColor(w,h);
      ready=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE;
    }
    if(!ready) throw new Error('林冠帧缓冲初始化失败');
  }
  return {framebuffer,color,depth,resize,
    dispose(){
      if(color) gl.deleteTexture(color);
      if(depth) gl.deleteTexture(depth);
      gl.deleteFramebuffer(framebuffer);
    }};
}
function makeMesh(gl,data,attributes,extra) {
  const vao=gl.createVertexArray(), buffers=[];
  gl.bindVertexArray(vao);
  function upload(values,layout,divisor) {
    const buffer=gl.createBuffer();
    buffers.push(buffer);
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.bufferData(gl.ARRAY_BUFFER,values,gl.STATIC_DRAW);
    const stride=layout.reduce((n,[,size])=>n+size,0);
    let offset=0;
    for(const [slot,size] of layout){
      gl.enableVertexAttribArray(slot);
      gl.vertexAttribPointer(slot,size,gl.FLOAT,false,4*stride,4*offset);
      if(divisor) gl.vertexAttribDivisor(slot,divisor);
      offset+=size;
    }
    return values.length/stride;
  }
  const count=upload(data,attributes,0);
  const instances=extra?upload(extra.data,extra.attributes,1):0;
  gl.bindVertexArray(null);
  return {vao,count,instances,
    dispose(){gl.deleteVertexArray(vao);for(const b of buffers) gl.deleteBuffer(b);}};
}
function leafTriangles() {
  const points=[];
  for(let j=0;j<4;j++) for(let i=-1;i<1;i++){
    points.push(i,j/4,i+1,j/4,i,(j+1)/4,i+1,j/4,i+1,(j+1)/4,i,(j+1)/4);
  }
  return new Float32Array(points);
}
function cameraPose(canvas) {
  const result=canvas.dataset.cameraPose?.split(',').map(Number);
  return result?.length===6&&result.every(Number.isFinite)?result:[0,0,1,0,0,0];
}

function createCanopyRenderer(gl) {
  const geometry=createForestGeometry();
  const layout=[[0,3],[1,3],[2,2],[3,2]];
  const wood=makeMesh(gl,geometry.wood,layout);
  const bird=makeMesh(gl,geometry.bird,layout);
  const leaves=makeMesh(gl,leafTriangles(),[[0,2]],{data:geometry.leaves,attributes:[[1,3],[2,3],[3,3],[4,3]]});
  const motes=makeMesh(gl,createMotes(),[[0,3],[1,2]]);
  const plain=gl.createVertexArray();
  const solid=link(gl,shaders.forestSolidVertex,shaders.forestSolidFragment);
  const foliage=link(gl,shaders.forestLeafVertex,shaders.forestLeafFragment);
  const solidShadow=link(gl,shaders.forestSolidVertex,shaders.depthOnly);
  const leafShadow=link(gl,shaders.forestLeafVertex,shaders.leafExtinction);
  const sky=link(gl,shaders.fullVertex,shaders.forestSky);
  const mist=link(gl,shaders.fullVertex,shaders.forestMist);
  const resolve=link(gl,shaders.fullVertex,shaders.forestResolve);
  const dust=link(gl,shaders.forestMoteVertex,shaders.forestMoteFragment);
  const shadow=makeTarget(gl,false,true), opacity=makeTarget(gl,true,false);
  const hdr=Boolean(gl.getExtension('EXT_color_buffer_float'));
  const image=makeTarget(gl,true,true,hdr), fog=makeTarget(gl,true,false,hdr);
  const shadowSize=2048;
  const sunMatrix=lightingProjection();
  let shadowSeason=-1;

  function use(p,c,t,autumn,winter) {
    gl.useProgram(p.program);
    gl.uniform1f(p.u('worldTime'),t);
    gl.uniform1f(p.u('autumn'),autumn);
    gl.uniform1f(p.u('winter'),winter);
    gl.uniform3fv(p.u('sunDirection'),sun);
    gl.uniformMatrix4fv(p.u('sunProjection'),false,sunMatrix);
    gl.uniform1f(p.u('shadowTexel'),1/shadowSize);
    gl.uniformMatrix4fv(p.u('viewProjection'),false,c.projection);
    if(c.eye) {
      gl.uniform3fv(p.u('cameraEye'),c.eye);
      gl.uniform3fv(p.u('cameraRight'),c.right);
      gl.uniform3fv(p.u('cameraUp'),c.up);
      gl.uniform3fv(p.u('cameraForward'),c.forward);
      gl.uniform2fv(p.u('lens'),c.lens);
    }
  }
  function texture(p,name,value,unitIndex) {
    gl.activeTexture(gl.TEXTURE0+unitIndex);
    gl.bindTexture(gl.TEXTURE_2D,value);
    gl.uniform1i(p.u(name),unitIndex);
  }
  function draw(mesh,primitive=gl.TRIANGLES) {
    gl.bindVertexArray(mesh.vao);
    if(mesh.instances) gl.drawArraysInstanced(primitive,0,mesh.count,mesh.instances);
    else gl.drawArrays(primitive,0,mesh.count);
  }
  function full() {
    gl.bindVertexArray(plain);
    gl.drawArrays(gl.TRIANGLES,0,3);
  }
  function model(p,axes,position,wingBeat,isBird) {
    gl.uniformMatrix3fv(p.u('modelAxes'),false,axes);
    gl.uniform3fv(p.u('birdPosition'),position);
    gl.uniform1i(p.u('bird'),isBird);
    gl.uniform4fv(p.u('wingBeat'),wingBeat);
  }
  function makeShadow(step) {
    shadow.resize(shadowSize,shadowSize);
    gl.bindFramebuffer(gl.FRAMEBUFFER,shadow.framebuffer);
    gl.viewport(0,0,shadowSize,shadowSize);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.clearDepth(1);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    const camera={projection:sunMatrix};
    use(solidShadow,camera,0,0,step/5);
    model(solidShadow,identity,zero,[0,0,0,0],0);
    draw(wood);
    opacity.resize(shadowSize,shadowSize);
    gl.bindFramebuffer(gl.FRAMEBUFFER,opacity.framebuffer);
    gl.disable(gl.DEPTH_TEST);
    gl.clearColor(0,0,0,0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE,gl.ONE);
    use(leafShadow,camera,0,0,step/5);
    draw(leaves);
    gl.disable(gl.BLEND);
    shadowSeason=step;
  }
  function paint(frame,seconds,canvas,season) {
    const {framebuffer,width,height}=frame;
    const c=flightCamera(seconds,cameraPose(canvas),width/height);
    const shape=birdAt(seconds);
    const autumn=season==='auto'?smooth(17,23,seconds):Number(season!=='summer');
    const winter=season==='auto'?smooth(37,44,seconds):Number(season==='winter');
    const step=Math.round(winter*5);
    if(shadowSeason!==step) makeShadow(step);
    image.resize(width,height);
    const fw=Math.max(2,width>>1),fh=Math.max(2,height>>1);
    fog.resize(fw,fh);
    gl.bindFramebuffer(gl.FRAMEBUFFER,image.framebuffer);
    gl.viewport(0,0,width,height);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.clearDepth(1);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    use(sky,c,seconds,autumn,winter);
    full();
    gl.enable(gl.DEPTH_TEST);
    use(solid,c,seconds,autumn,winter);
    texture(solid,'shadowMap',shadow.depth,0);
    texture(solid,'leafMap',opacity.color,3);
    model(solid,identity,zero,[0,0,0,0],0);
    draw(wood);
    use(foliage,c,seconds,autumn,winter);
    texture(foliage,'shadowMap',shadow.depth,0);
    texture(foliage,'leafMap',opacity.color,3);
    draw(leaves);
    use(solid,c,seconds,autumn,winter);
    model(solid,shape.axes,shape.position,shape.beat,1);
    draw(bird);
    gl.bindFramebuffer(gl.FRAMEBUFFER,fog.framebuffer);
    gl.viewport(0,0,fw,fh);
    gl.disable(gl.DEPTH_TEST);
    use(mist,c,seconds,autumn,winter);
    texture(mist,'shadowMap',shadow.depth,0);
    texture(mist,'leafMap',opacity.color,3);
    texture(mist,'depthMap',image.depth,1);
    gl.uniform2f(mist.u('clipping'),near,far);
    full();

    gl.bindFramebuffer(gl.FRAMEBUFFER,framebuffer);
    gl.viewport(0,0,width,height);
    use(resolve,c,seconds,autumn,winter);
    texture(resolve,'radianceMap',image.color,0);
    texture(resolve,'fogMap',fog.color,1);
    texture(resolve,'depthMap',image.depth,2);
    gl.uniform2f(resolve.u('clipping'),near,far);
    full();
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE,gl.ONE);
    use(dust,c,seconds,autumn,winter);
    texture(dust,'depthMap',image.depth,0);
    texture(dust,'shadowMap',shadow.depth,1);
    texture(dust,'leafMap',opacity.color,3);
    gl.uniform2f(dust.u('frameSize'),width,height);
    gl.uniform1f(dust.u('screenHeight'),height);
    draw(motes,gl.POINTS);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }
  return {paint,
    dispose(){
      for(const item of [wood,bird,leaves,motes,shadow,opacity,image,fog]) item.dispose();
      for(const p of [solid,foliage,solidShadow,leafShadow,sky,mist,resolve,dust]) gl.deleteProgram(p.program);
      gl.deleteVertexArray(plain);
    }};
}

export const beechFlight={
  name:'林冠寻巢',english:'Canopy Nest Flight',high:true,initialWidth:800,travel:[11,10,20],stride:.45,
  sourceNote:'独立生成的林冠与飞鸟 · 视觉学习自 Yuri Artiukh 的 Nest',
  createRenderer:createCanopyRenderer
};
