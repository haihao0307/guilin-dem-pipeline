import {installScreenQuality,screenWidth} from './geography-screen-r12.mjs';
import {cameraGLSL,bindCamera} from './geography-camera-r04.mjs';
import {createSampling} from './geography-sampling-r03.mjs';
export function mountTerrainPlayer(panel, scene) {
  const controller=new AbortController();
  let dispose=()=>{};
  start(panel,scene,controller.signal).then(cleanup=>{
    if(controller.signal.aborted)cleanup();
    else dispose=cleanup;
  }).catch(error=>{
    if(!controller.signal.aborted)panel.querySelector('[data-status]').value=error.message;
  });
  return ()=>{controller.abort();dispose();};
}
async function start(panel,scene,signal) {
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
  const defaultWidth=640;
  size.innerHTML = [[320,180],[480,270],[640,360],[960,540],[1280,720],[1920,1080], ...(
    [[2560,1440,'2K'],[3840,2160,'4K']]
  )].map(([w,h,label])=>`<option value="${w}" ${w===defaultWidth?'selected':''}>${label?label+' · ':''}${w} × ${h}</option>`).join('');
  const gl = canvas.getContext('webgl2', {alpha:false, antialias:false, preserveDrawingBuffer:true, powerPreference:'high-performance'});
  if (!gl) throw new Error('当前浏览器无法启动 WebGL2');
  const vert = `#version 300 es
void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); gl_Position=vec4(p*2.-1.,0.,1.); }`;
  const frag = `#version 300 es
precision highp float;
uniform vec3 iResolution;
uniform float iTime;
uniform float iTimeDelta;
uniform int uGeoNoiseCompare;
uniform vec4 iMouse;
uniform vec3 iChannelResolution[4];
uniform sampler2D iChannel0, iChannel1, iChannel2, iChannel3;
out vec4 o;
${cameraGLSL}
#line 1
${scene.shader}
void main(){mainImage(o,gl_FragCoord.xy);}`;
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
  gl.useProgram(program);
  const deltaTime=gl.getUniformLocation(program,'iTimeDelta');
  gl.uniform1f(deltaTime,1/60);
  const resolution=gl.getUniformLocation(program,'iResolution'), elapsed=gl.getUniformLocation(program,'iTime');
  const bindInputs=await bindToyTextures(gl,program,canvas,scene,signal,invalidate);
  if(signal.aborted){gl.getExtension('WEBGL_lose_context')?.loseContext();return ()=>{};}
  const sampling=createSampling(gl,canvas,fps,{
    initial:scene.english==='Floating Islands'?640:960, min:320
  });
  let seconds=0, previous=null, playing=true, dirty=true, request=0;
  const camera=bindCamera(panel,canvas,scene,invalidate);
  const cameraUniforms=camera.locate(gl,program);
  const removeScreenObserver=installScreenQuality(size,canvas,invalidate);
  const compare=panel.querySelector('[data-compare-mode]');
  const labels=panel.querySelector('[data-compare-labels]');
  const compareUniform=gl.getUniformLocation(program,'uGeoNoiseCompare');
  if(scene.compareNoise){
    panel.querySelector('[data-noise-compare]').hidden=false;
    compare.onchange=()=>{labels.hidden=compare.value!=='2';invalidate();};
  }

  function stopPlaying() {
    playing=false;
    previous=null;
    play.textContent='继续';
  }
  function frame(now) {
    request=0;
    if (!sampling.ready(now,playing)){schedule();return;}
    if (dirty || playing) {
      if (playing) {
        if(previous!==null) seconds=Math.min(60,seconds+(now-previous)*.001*Number(rate.value));
        previous=now;
        if(seconds>=60) stopPlaying();
      }
      sampling.resize(screenWidth(size,canvas),performance.value==='native');
      const target=sampling.begin();
      bindInputs();
      gl.viewport(0,0,target.width,target.height);
      gl.uniform3f(resolution,target.width,target.height,1);
      gl.uniform1f(elapsed,seconds);
      camera.apply(gl,cameraUniforms);
      gl.uniform1i(compareUniform,Number(compare.value));
      gl.drawArrays(gl.TRIANGLES,0,3);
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
  return ()=>{removeScreenObserver();camera.dispose();cancelAnimationFrame(request);sampling.dispose();gl.getExtension('WEBGL_lose_context')?.loseContext();};
}

async function bindToyTextures(gl,program,canvas,scene,signal,invalidate) {
  const dimensions=new Float32Array(12);
  const textures=[];
  for (const [unit,asset] of Object.entries(scene.channels)) {
    const response=await fetch(asset.url,{signal});
    if(!response.ok)throw new Error('纹理通道 '+unit+' 加载失败');
    const bytes=await response.arrayBuffer();
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),
      value=>value.toString(16).padStart(2,'0')).join('');
    if(digest!==asset.sha256)throw new Error('纹理通道 '+unit+' 校验失败');
    const bitmap=await createImageBitmap(new Blob([bytes]),{
      premultiplyAlpha:'none',colorSpaceConversion:'none',imageOrientation:asset.flipY?'flipY':'from-image'
    });
    try{
      signal.throwIfAborted();
      gl.activeTexture(gl.TEXTURE0+Number(unit));
      const tex=gl.createTexture();
      textures.push([Number(unit),tex]);
      gl.bindTexture(gl.TEXTURE_2D,tex);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE,bitmap);
      gl.generateMipmap(gl.TEXTURE_2D);
      if(asset.anisotropy){
        const ext=gl.getExtension('EXT_texture_filter_anisotropic');
        if(ext)gl.texParameterf(gl.TEXTURE_2D,ext.TEXTURE_MAX_ANISOTROPY_EXT,
          Math.min(asset.anisotropy,gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      }
      dimensions.set([bitmap.width,bitmap.height,1], Number(unit)*3);
      gl.uniform1i(gl.getUniformLocation(program,'iChannel'+unit),Number(unit));
    }finally{bitmap.close();}
  }
  if(scene.keyboard){
    const keys=new Uint8Array(256*3);
    const texture=gl.createTexture();
    textures.push([3,texture]);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,256,3,0,gl.RED,gl.UNSIGNED_BYTE,keys);
    function upload(){
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D,texture);
      gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,256,3,gl.RED,gl.UNSIGNED_BYTE,keys);
      gl.activeTexture(gl.TEXTURE0);
      invalidate();
    }
    canvas.addEventListener('keydown',event=>{
      const k=event.key.toUpperCase();
      if(canvas.dataset.cameraMode==='free'||!['L','Q','W','A','S'].includes(k))return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if(event.repeat)return;
      const i=k.charCodeAt(0);
      keys[i]=255;
      keys[512+i]=255-keys[512+i];
      upload();
    },{signal,capture:true});
    canvas.addEventListener('keyup',event=>{
      const i=event.key.toUpperCase().charCodeAt(0);
      if(i>=0&&i<256&&keys[i]){keys[i]=0;upload();}
    },{signal});
    canvas.addEventListener('blur',()=>{
      keys.fill(0,0,256);
      upload();
    },{signal});
    dimensions.set([256,3,1],9);
    gl.uniform1i(gl.getUniformLocation(program,'iChannel3'),3);
  }
  gl.activeTexture(gl.TEXTURE0);
  for(let i=0;i<4;i++)gl.uniform3fv(gl.getUniformLocation(program,'iChannelResolution['+i+']'),dimensions.subarray(i*3,i*3+3));
  return ()=>{
    for(const [unit,tex] of textures){gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,tex);}
    gl.activeTexture(gl.TEXTURE0);
  };
}

