import {installScreenQuality,screenWidth} from './geography-screen-r12.mjs';
import {cameraGLSL,bindCamera} from './geography-camera-r04.mjs';
import {createSampling} from './geography-sampling-r03.mjs';
export function mountPlayer(panel, scene) {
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
  const frag = `#version 300 es
precision highp float;
uniform vec2 r;
uniform float t;
out vec4 o;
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
  gl.useProgram(program);
  const resolution=gl.getUniformLocation(program,'r'), elapsed=gl.getUniformLocation(program,'t');
  const sampling=createSampling(gl,canvas,fps,{
    initial:scene.english==='Cloud Surge'?544:scene.high?960:1120,
    min:scene.english==='Cloud Surge'?240:320
  });
  let seconds=0, previous=null, playing=true, dirty=true, request=0;
  const camera=bindCamera(panel,canvas,scene,invalidate);
  const cameraUniforms=camera.locate(gl,program);
  const removeScreenObserver=installScreenQuality(size,canvas,invalidate);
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
      gl.viewport(0,0,target.width,target.height);
      gl.uniform2f(resolution,target.width,target.height);
      gl.uniform1f(elapsed,seconds);
      camera.apply(gl,cameraUniforms);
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

