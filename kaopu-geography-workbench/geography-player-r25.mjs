import {installScreenQuality,screenWidth} from './geography-screen-r12.mjs';
import {cameraGLSL,bindCamera} from './geography-camera-r04.mjs';
import {createSampling} from './geography-sampling-r03.mjs';
export function mountPlayer(panel, scene, {recovery, retry}={}) {
  const canvas = panel.querySelector('canvas');
  const play = panel.querySelector('[data-play]');
  const reset = panel.querySelector('[data-reset]');
  const time = panel.querySelector('[data-time]');
  const timeLabel = panel.querySelector('[data-clock]');
  const size = panel.querySelector('[data-quality]');
  const fps = panel.querySelector('[data-fps]');
  const rate = panel.querySelector('[data-speed]');
  const performance = panel.querySelector('[data-mode]');
  const status = panel.querySelector('[data-status]');
  panel.querySelector('[data-buffer-label]').hidden = true;
  const defaultWidth=scene.high?640:960;
  size.innerHTML = [[320,180],[480,270],[640,360],[960,540],[1280,720],[1920,1080], ...(
    scene.high ? [[2560,1440,'2K'],[3840,2160,'4K']] : []
  )].map(([w,h,label])=>`<option value="${w}" ${w===defaultWidth?'selected':''}>${label?label+' · ':''}${w} × ${h}</option>`).join('');
  const gl = canvas.getContext('webgl2', {alpha:false, antialias:false, preserveDrawingBuffer:true, powerPreference:'high-performance'});
  if (!gl) throw new Error('当前浏览器无法启动 WebGL2');
  const body = (scene.cameraSource ?? scene.source).trim()
    .replace('for(float i,g,e,s;', 'for(float i=0.,g=0.,e=0.,s=0.;')
    .replace('for(int i;', 'for(int i=0;')
    .replace('float i,e,v,E=', 'float i=0.,e=0.,v=0.,E=')
    .replace('vec3 q,p,d=', 'vec3 q=vec3(0.),p=vec3(0.),d=');
  const vert = `#version 300 es
void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); gl_Position=vec4(p*2.-1.,0.,1.); }`;
  const blur = scene.depthMotionBlur ? createMotionPass(gl, vert, scene.motionFalloff ?? 0) : null;
  const frag = `#version 300 es
precision highp float;
uniform vec2 r;
uniform float t;
layout(location=0) out vec4 o;
${blur ? "layout(location=1) out vec4 motionField;" : ""}
#define FC gl_FragCoord
mat2 rotate2D(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
vec3 hsv(float h,float s,float v){
  vec3 p=abs(fract(vec3(h)+vec3(1.,2./3.,1./3.))*6.-3.);
  return v*mix(vec3(1.),clamp(p-1.,0.,1.),s);
}
${cameraGLSL}
${scene.library ?? ''}
void main(){ o=vec4(0.,0.,0.,1.); ${body} }`;
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER,vert],[gl.FRAGMENT_SHADER,frag]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  const resolution=gl.getUniformLocation(program,'r'), elapsed=gl.getUniformLocation(program,'t');
  const sampling=createSampling(gl,canvas,fps,{
    initial:recovery?320:scene.initialWidth??(scene.english==='Cloud Surge'?544:scene.high?960:1120),
    min:scene.english==='Cloud Surge'?240:320
  });
  let seconds=recovery?.seconds ?? 0, previous=null, playing=!recovery, dirty=true, request=0;
  let disposed=false, failed=false;
  function interrupted(event) {
    event.preventDefault();
    if(disposed||failed) return;
    failed=true;
    cancelAnimationFrame(request);
    status.value='图形连接中断，正在恢复…';
    if(!recovery) queueMicrotask(retry);
    else {
      status.value='图形连接仍不可用 · 点击重置重试';
      reset.onclick=retry;
    }
  }
  canvas.addEventListener('webglcontextlost',interrupted);
  if(recovery) {
    play.textContent='继续';
    performance.value='adaptive';
  }
  const camera=bindCamera(panel,canvas,scene,invalidate);
  const cameraUniforms=camera.locate(gl,program);
  const removeScreenObserver=installScreenQuality(size,canvas,invalidate);
  function stopPlaying() {
    playing=false;
    previous=null;
    play.textContent='继续';
  }
  function frame(now) {
    try { drawFrame(now); }
    catch(error) {
      failed=true;
      status.value=error.message+' · 点击重置重试';
      reset.onclick=retry;
    }
  }
  function drawFrame(now) {
    request=0;
    if(disposed||failed||gl.isContextLost()) return;
    if (!sampling.ready(now,playing)){schedule();return;}
    if (dirty || playing) {
      if (playing) {
        if(previous!==null) seconds=Math.min(60,seconds+(now-previous)*.001*Number(rate.value));
        previous=now;
        if(seconds>=60) stopPlaying();
      }
      sampling.resize(screenWidth(size,canvas),performance.value==='native');
      const target=sampling.begin();
      gl.viewport(0,0,target.width,target.height);
      if(blur) blur.begin(target.width,target.height);
      gl.useProgram(program);
      gl.uniform2f(resolution,target.width,target.height);
      gl.uniform1f(elapsed,seconds);
      camera.apply(gl,cameraUniforms);
      gl.drawArrays(gl.TRIANGLES,0,3);
      if(blur) blur.draw(target.framebuffer);
      sampling.finish(target.framebuffer,now,!playing);
      dirty=false;
      time.value=seconds;
      timeLabel.value=seconds.toFixed(2)+' / 60 s';
      status.value=sampling.describe();
    }
    if (playing||dirty||sampling.pending) schedule();
    else fps.value='— fps · 已暂停';
  }
  function schedule(){if(!request) request=requestAnimationFrame(frame);}
  function invalidate(){dirty=true;schedule();}
  play.onclick=()=>{
    if (playing) stopPlaying();
    else {
      if(seconds>=60) seconds=0;
      playing=true;
      previous=null;
      sampling.resume();
      play.textContent='暂停';
    }
    invalidate();
  };
  reset.onclick=()=>{seconds=0;previous=null;invalidate();};
  time.oninput=()=>{seconds=Number(time.value);stopPlaying();invalidate();};
  size.onchange=invalidate;
  performance.onchange=invalidate;
  rate.onchange=()=>{previous=null;};
  for (const control of [play,reset,size,time,rate,performance]) control.disabled=false;
  schedule();
  return ()=>{disposed=true;canvas.removeEventListener('webglcontextlost',interrupted);removeScreenObserver();camera.dispose();cancelAnimationFrame(request);sampling.dispose();blur?.dispose();gl.deleteProgram(program);gl.getExtension('WEBGL_lose_context')?.loseContext();};
}

function createMotionPass(gl, vertexSource, falloff) {
  const framebuffer=gl.createFramebuffer();
  const textures=[gl.createTexture(),gl.createTexture()];
  const program=gl.createProgram();
  const fragmentSource=`#version 300 es
precision highp float;
uniform sampler2D picture;
uniform sampler2D displacement;
out vec4 outputColor;
void main() {
  ivec2 position=ivec2(gl_FragCoord.xy);
  vec2 size=vec2(textureSize(picture,0));
  vec2 uv=gl_FragCoord.xy/size;
  vec4 code=round(texelFetch(displacement,position,0)*255.);
  vec3 original=texelFetch(picture,position,0).rgb;
  if(dot(code,vec4(1.))==0.) {
    outputColor=vec4(original,1.);
    return;
  }
  vec2 motion=(code.xy*256.+code.zw-32768.)*(.14/32766.);
  float pixels=length(motion*size);
  int count=int(clamp(ceil(pixels*.67),1.,24.));
  vec3 total=original;
  float accepted=1.;
  for(int i=1;i<24;i++) {
    if(i>=count) break;
    vec2 sampleAt=clamp(uv+motion*(float(i)/float(count-1)),.5/size,1.-.5/size);
    vec4 sampleCode=texelFetch(displacement,ivec2(sampleAt*size),0);
    if(dot(sampleCode,vec4(1.))==0.) continue;
    float weight=1.-${falloff.toFixed(2)}*float(i)/float(count-1);
    total+=weight*texture(picture,sampleAt).rgb;
    accepted+=weight;
  }
  outputColor=vec4(total/accepted,1.);
}`;
  for(const [type,source] of [[gl.VERTEX_SHADER,vertexSource],[gl.FRAGMENT_SHADER,fragmentSource]]) {
    const shader=gl.createShader(type);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  gl.uniform1i(gl.getUniformLocation(program,'picture'),0);
  gl.uniform1i(gl.getUniformLocation(program,'displacement'),1);
  gl.disable(gl.DITHER);
  let width=0,height=0;
  return {
    begin(nextWidth,nextHeight) {
      gl.bindFramebuffer(gl.FRAMEBUFFER,framebuffer);
      if(width===nextWidth && height===nextHeight) return;
      width=nextWidth;
      height=nextHeight;
      textures.forEach((texture,index)=>{
        gl.activeTexture(gl.TEXTURE0+index);
        gl.bindTexture(gl.TEXTURE_2D,texture);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,width,height,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
        const filter=index===0?gl.LINEAR:gl.NEAREST;
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,filter);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,filter);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
        gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0+index,gl.TEXTURE_2D,texture,0);
      });
      gl.drawBuffers([gl.COLOR_ATTACHMENT0,gl.COLOR_ATTACHMENT1]);
      if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE) {
        throw new Error('运动模糊缓冲初始化失败');
      }
    },
    draw(target) {
      gl.bindFramebuffer(gl.FRAMEBUFFER,target);
      gl.useProgram(program);
      textures.forEach((texture,index)=>{
        gl.activeTexture(gl.TEXTURE0+index);
        gl.bindTexture(gl.TEXTURE_2D,texture);
      });
      gl.drawArrays(gl.TRIANGLES,0,3);
    },
    dispose() {
      textures.forEach(texture=>gl.deleteTexture(texture));
      gl.deleteFramebuffer(framebuffer);
      gl.deleteProgram(program);
    }
  };
}
