const canvas = document.querySelector('#scene');
const status = document.querySelector('#status');
const play = document.querySelector('#play');
const reset = document.querySelector('#reset');
const size = document.querySelector('#size');
const time = document.querySelector('#time');
const timeLabel = document.querySelector('#time-label');
const original = document.querySelector('#original').textContent.trim();
const library = document.querySelector('#library')?.textContent ?? '';
const body = original
  .replace('for(float i,g,e,s;', 'for(float i=0.,g=0.,e=0.,s=0.;')
  .replace('for(int i;', 'for(int i=0;')
  .replace('float i,e,v,E=', 'float i=0.,e=0.,v=0.,E=')
  .replace('vec3 q,p,d=', 'vec3 q=vec3(0.),p=vec3(0.),d=');

function setup() {
  const gl = canvas.getContext('webgl2', { alpha: false });
  if (!gl) throw new Error('当前浏览器无法启动 WebGL2');
  const program = gl.createProgram();
  const sources = [
    [gl.VERTEX_SHADER, `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`],
    [gl.FRAGMENT_SHADER, `#version 300 es
precision highp float;
uniform vec2 r;
uniform float t;
out vec4 o;
#define FC gl_FragCoord
mat2 rotate2D(float a) {
  return mat2(cos(a), sin(a), -sin(a), cos(a));
}
vec3 hsv(float h, float s, float v) {
  vec3 p = abs(fract(vec3(h) + vec3(1., 2./3., 1./3.)) * 6. - 3.);
  return v * mix(vec3(1.), clamp(p - 1., 0., 1.), s);
}
${library}
void main() {
  o = vec4(0., 0., 0., 1.);
  ${body}
}`]
  ];
  for (const [type, source] of sources) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const resolution = gl.getUniformLocation(program, 'r');
  const elapsed = gl.getUniformLocation(program, 't');
  let seconds = 0;
  let started = null;
  let scheduled = 0;
  let playing = true;
  let frames = 0;

  function draw() {
    gl.uniform2f(resolution, canvas.width, canvas.height);
    gl.uniform1f(elapsed, seconds);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    canvas.dataset.frame = String(++frames);
    time.value = Math.min(seconds, Number(time.max));
    timeLabel.value = seconds.toFixed(2) + ' s';
    status.value = canvas.width + ' × ' + canvas.height;
  }
  function tick(now) {
    if (started === null) started = now - seconds * 1000;
    seconds = (now - started) / 1000;
    draw();
    scheduled = requestAnimationFrame(tick);
  }
  function resize() {
    canvas.width = Number(size.value);
    canvas.height = canvas.width * 9 / 16;
    gl.viewport(0, 0, canvas.width, canvas.height);
    draw();
  }
  play.onclick = () => {
    playing = !playing;
    play.textContent = playing ? '暂停' : '继续';
    cancelAnimationFrame(scheduled);
    started = null;
    if (playing) scheduled = requestAnimationFrame(tick);
  };
  time.oninput = () => {
    seconds = Number(time.value);
    started = null;
    draw();
  };
  reset.onclick = () => {
    seconds = 0;
    started = null;
    draw();
  };
  size.onchange = resize;
  for (const control of [play, reset, size, time]) control.disabled = false;
  resize();
  scheduled = requestAnimationFrame(tick);
}
try { setup(); } catch (error) { status.value = error.message; }

