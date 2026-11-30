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
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false });
  if (!gl || !gl.getExtension('EXT_color_buffer_float') || !gl.getExtension('OES_texture_float_linear')) {
    throw new Error('此设备缺少原 Buffer A 所需的 WebGL2 浮点渲染支持');
  }
  const rock = await loadTexture();
  if(disposed){rock.close();return;}
  const imageCode = scene.image;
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
  function createPass(source) {
    const fragment = compile(gl.FRAGMENT_SHADER, `#version 300 es
precision highp float;
precision highp int;
uniform vec3 iResolution;
uniform float iTime;
uniform int iFrame;
uniform sampler2D iChannel0;
uniform sampler2D iChannel1;
out vec4 outputColor;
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
  const imagePass = createPass(imageCode);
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

  let targets = [];
  let bufferWidth = 0;
  let bufferHeight = 0;
  let frame = 0;
  let elapsed = 0;
  let previousTime = null;
  let paused = false;
  let request = null;
  let pending = null, measured = 0;
  let measuredSince = performance.now(), completed = 0;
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
  function render(now) {
    request = null;
    if(pending) {
      const state=gl.clientWaitSync(pending,0,0);
      if(state===gl.TIMEOUT_EXPIRED){schedule();return;}
      gl.deleteSync(pending);
      pending=null;
      if(state!==gl.WAIT_FAILED){measured++;canvas.dataset.frame=String(++completed);}
    }
    if(now-measuredSince>=1000){
      fps.value=(measured*1000/(now-measuredSince)).toFixed(1)+' fps';
      measuredSince=now;
      measured=0;
    }
    if (previousTime !== null && !paused) elapsed = Math.min(60,elapsed+(now-previousTime)/1000);
    if(elapsed>=60){paused=true;pause.textContent='继续';}
    previousTime = now;
    time.value=elapsed;
    clock.value=elapsed.toFixed(2)+' / 60 s';
    const previous = targets[frame % 2];
    const next = targets[(frame + 1) % 2];
    drawPass(bufferPass, next.framebuffer, bufferWidth, bufferHeight, previous.texture, null);
    drawPass(imagePass, null, canvas.width, canvas.height, next.texture, rockTexture);
    frame++;
    if(!paused){
      pending=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
      gl.flush();
    } else {fps.value='— fps · 已暂停';}
    if (frame === 1) {
      status.textContent = `画面 ${canvas.width} × ${canvas.height} · Buffer A ${bufferWidth} × ${bufferHeight}`;
    }
    if (!paused) schedule();
  }
  function reset() {
    frame = 0;
    elapsed = 0;
    previousTime = null;
    canvas.width = Number(size.value);
    canvas.height = canvas.width * 9 / 16;
    bufferWidth = bufferSize.value === 'follow' ? canvas.width : Number(bufferSize.value);
    bufferHeight = bufferWidth * 9 / 16;
    for (const target of targets) {
      gl.deleteFramebuffer(target.framebuffer);
      gl.deleteTexture(target.texture);
    }
    targets = [createTarget(), createTarget()];
    schedule();
  }
  pause.addEventListener('click', () => {
    paused = !paused;
    if(!paused&&elapsed>=60) elapsed=0;
    previousTime = null;
    pause.textContent = paused ? '继续' : '暂停';
    if (paused && request !== null) {
      cancelAnimationFrame(request);
      request = null;
    }
    if (paused) fps.value='— fps · 已暂停';
    else schedule();
  });
  restart.addEventListener('click', reset);
  size.addEventListener('change', reset);
  bufferSize.addEventListener('change', reset);
  time.oninput=()=>{
    elapsed=Number(time.value);
    paused=true;
    previousTime=null;
    pause.textContent='继续';
    schedule();
  };
  dispose=()=>{
    if(request!==null)cancelAnimationFrame(request);
    if(pending)gl.deleteSync(pending);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  };
  canvas.addEventListener('webglcontextlost', () => {
    if (request !== null) cancelAnimationFrame(request);
    request = null;
    for (const control of [pause, restart, size, bufferSize, time]) control.disabled = true;
    status.textContent = 'WebGL 上下文已中断。请刷新页面重新加载。';
  });
  reset();
  for (const control of [pause, restart, size, bufferSize, time]) control.disabled = false;
}

start().catch(error => {
  console.error(error);
  if(!disposed)status.textContent = `加载失败 · ${error.message}`;
});
return ()=>{disposed=true;dispose();};
}

