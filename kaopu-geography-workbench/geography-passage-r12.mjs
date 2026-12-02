import {installScreenQuality,screenWidth} from './geography-screen-r12.mjs';
import {cameraGLSL,bindCamera} from './geography-camera-r04.mjs';
import {createSampling} from './geography-sampling-r03.mjs';
export function mountPassage(panel, scene) {
const canvas = panel.querySelector('canvas');
const status = panel.querySelector('[data-status]');
const pause = panel.querySelector('[data-play]');
const restart = panel.querySelector('[data-reset]');
const size = panel.querySelector('[data-quality]');
const bufferSize = panel.querySelector('[data-buffer]');
const time = panel.querySelector('[data-time]');
const clock = panel.querySelector('[data-clock]');
const fps = panel.querySelector('[data-fps]');
const rate = panel.querySelector('[data-speed]');
const mode = panel.querySelector('[data-mode]');
let disposed = false;
let dispose = () => {};
const textureUrl = 'https://raw.githubusercontent.com/brisingre/shadertoy-media/b18a7804be115128b3ec858d8397f875c5424530/media/a/79520a3d3a0f4d3caa440802ef4362e99d54e12b1392973e4ea321840970a88a.jpg';
const textureHash = 'f25103e7028fa98cbc3054e53576ff17f277fd2409b9e45912316641dbfd5d1f';

async function fetchOriginal(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`加载资源失败 (${response.status})`);
  return response;
}

async function loadTexture() {
  const response = await fetchOriginal(textureUrl);
  const bytes = await response.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const hex = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('');
  if (hex !== textureHash) throw new Error('原岩石纹理校验失败');
  return createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }), {
    imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none'
  });
}

async function start() {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
  if (!gl || !gl.getExtension('EXT_color_buffer_float') || !gl.getExtension('OES_texture_float_linear')) {
    throw new Error('此设备缺少原 Buffer A 所需的 WebGL2 浮点渲染支持');
  }
  const rock = await loadTexture();
  if(disposed){rock.close();return;}
  const imageCode = scene.image
    .replace('vec3(0, 0, iTime*4.);','vec3(0, 0, iTime*4.+(uGeoOn>.5?uGeoOffset.z:0.));')
    .replace('    // Subtle up and down tilt',`
    if(uGeoOn>.5){
      vec3 direction=geoLens(vec3(FOV*u.x,FOV*u.y,1.));
      rd=normalize(right*direction.x+up*direction.y+forward*direction.z);
      rd.xy=rot2(path(lookAt.z).x/96.)*rd.xy;
      ro+=right*uGeoOffset.x+up*uGeoOffset.y;
    }
    // Subtle up and down tilt`);
  if (imageCode === scene.image) throw new Error('地道相机接口未命中原作');
  const bufferCode = scene.buffer;

  const vertexSource = `#version 300 es
  void main() {
    vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
  }`;
  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  }
  const vertex = compile(gl.VERTEX_SHADER, vertexSource);
  function createPass(source, withCamera=false) {
    const fragment = compile(gl.FRAGMENT_SHADER, `#version 300 es
precision highp float;
precision highp int;
uniform vec3 iResolution;
uniform float iTime;
uniform int iFrame;
uniform sampler2D iChannel0;
uniform sampler2D iChannel1;
out vec4 outputColor;
${withCamera ? cameraGLSL : ''}
#line 1
${source}
void main() { mainImage(outputColor, gl_FragCoord.xy); }`);
    const program = gl.createProgram();
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.deleteShader(fragment);
    const uniforms = Object.fromEntries(['iResolution','iTime','iFrame','iChannel0','iChannel1']
      .map(name => [name, gl.getUniformLocation(program, name)]));
    return { program, uniforms };
  }
  const bufferPass = createPass(bufferCode);
  const imagePass = createPass(imageCode,true);
  gl.deleteShader(vertex);

  function createTexture(minFilter) {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, minFilter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    return texture;
  }
  const rockTexture = createTexture(gl.LINEAR_MIPMAP_LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, rock);
  gl.generateMipmap(gl.TEXTURE_2D);
  rock.close();

  const sampling=createSampling(gl,canvas,fps,{initial:1120,min:384});
  let targets = [], bufferWidth = 0, bufferHeight = 0;
  let baked = false, frame=0, elapsed=0, previousTime=null, paused=false;
  let request=null, dirty=true;
  const camera=bindCamera(panel,canvas,scene,invalidate);
  const cameraUniforms=camera.locate(gl,imagePass.program);
  const removeScreenObserver=installScreenQuality(size,canvas,invalidate);
  function createTarget() {
    const texture = createTexture(gl.LINEAR);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, bufferWidth, bufferHeight);
    const framebuffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error('无法初始化 Buffer A 浮点通道');
    }
    gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
    return { texture, framebuffer };
  }
  function drawPass(pass, framebuffer, width, height, channel0, channel1) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.viewport(0, 0, width, height);
    gl.useProgram(pass.program);
    gl.uniform3f(pass.uniforms.iResolution, width, height, 1);
    gl.uniform1f(pass.uniforms.iTime, elapsed);
    gl.uniform1i(pass.uniforms.iFrame, frame);
    if(pass===imagePass)camera.apply(gl,cameraUniforms);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, channel0);
    gl.uniform1i(pass.uniforms.iChannel0, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, channel1);
    gl.uniform1i(pass.uniforms.iChannel1, 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function schedule() {
    if (request === null) request = requestAnimationFrame(render);
  }
  function ensureBuffer(width) {
    if (bufferWidth===width) return;
    bufferWidth=width;
    bufferHeight=width*9/16;
    for (const target of targets) {
      gl.deleteFramebuffer(target.framebuffer);
      gl.deleteTexture(target.texture);
    }
    targets=[createTarget(),createTarget()];
    baked=false;
    frame=0;
  }
  function render(now) {
    request=null;
    if(!sampling.ready(now,!paused)){schedule();return;}
    if(!paused||dirty){
      if(previousTime!==null&&!paused) elapsed=Math.min(60,elapsed+(now-previousTime)*.001*Number(rate.value));
      if(elapsed>=60){paused=true;pause.textContent='继续';}
      previousTime=now;
      const output=screenWidth(size,canvas), native=mode.value==='native';
      sampling.resize(output,native);
      const target=sampling.begin();
      const width=bufferSize.value==='follow'?(native?output:Math.min(output,960)):Number(bufferSize.value);
      ensureBuffer(width);
      // The original RIGID branch produces the same height field at every warm-up frame.
      if(!baked){
        drawPass(bufferPass,targets[1].framebuffer,bufferWidth,bufferHeight,targets[0].texture,null);
        baked=true;
      }
      drawPass(imagePass,target.framebuffer,target.width,target.height,targets[1].texture,rockTexture);
      frame++;
      sampling.finish(target.framebuffer,now,paused);
      time.value=elapsed;
      clock.value=elapsed.toFixed(2)+' / 60 s';
      status.value=sampling.describe()+' · Buffer A '+bufferWidth+' × '+bufferHeight;
      dirty=false;
    }
    if(!paused||dirty||sampling.pending) schedule();
    else fps.value='— fps · 已暂停';
  }
  function invalidate(){dirty=true;schedule();}
  pause.onclick=()=>{
    paused=!paused;
    if(!paused){
      if(elapsed>=60)elapsed=0;
      sampling.resume();
    }
    previousTime=null;
    pause.textContent=paused?'继续':'暂停';
    invalidate();
  };
  restart.onclick=()=>{elapsed=0;previousTime=null;invalidate();};
  size.onchange=invalidate;
  bufferSize.onchange=invalidate;
  mode.onchange=invalidate;
  rate.onchange=()=>{previousTime=null;};
  time.oninput=()=>{
    elapsed=Number(time.value);
    paused=true;
    previousTime=null;
    pause.textContent='继续';
    invalidate();
  };
  dispose=()=>{
    if(request!==null)cancelAnimationFrame(request);
    removeScreenObserver();camera.dispose();
    sampling.dispose();
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  };
  canvas.addEventListener('webglcontextlost', () => {
    if (request !== null) cancelAnimationFrame(request);
    request = null;
    for (const control of [pause, restart, size, bufferSize, time, rate, mode]) control.disabled = true;
    status.textContent = 'WebGL 上下文已中断。请刷新页面重新加载。';
  });
  invalidate();
  for (const control of [pause, restart, size, bufferSize, time, rate, mode]) control.disabled = false;
}

start().catch(error => {
  console.error(error);
  if(!disposed)status.textContent = `加载失败 · ${error.message}`;
});
return ()=>{disposed=true;dispose();};
}

