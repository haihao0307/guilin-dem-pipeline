const canvas = document.querySelector('canvas');
const message = document.querySelector('#message');
const stats = document.querySelector('#stats');
const play = document.querySelector('#play');
const orbitEnabled = canvas.hasAttribute('data-orbit');
const gl = canvas.getContext('webgl2', {alpha:false, antialias:false, depth:false, stencil:false});
let program, vao, uniforms;
let yaw, pitch, distance;
let time = 0, frameId = 0, previous = 0, sampleTime = 0, samples = 0;
let tier = 1, slow = 0, fast = 0, pointer = null, lastX, lastY;
let playing = !matchMedia('(prefers-reduced-motion: reduce)').matches;
const tiers = [150000, 340000, 720000];

function resetCamera() {
    yaw = 0;
    pitch = 0;
    distance = 1.4;
    requestFrame();
}

function shader(type, source) {
    const compiled = gl.createShader(type);
    gl.shaderSource(compiled, source);
    gl.compileShader(compiled);
    if (!gl.getShaderParameter(compiled, gl.COMPILE_STATUS)) {
        const error = gl.getShaderInfoLog(compiled);
        gl.deleteShader(compiled);
        throw Error(error);
    }
    return compiled;
}

function init() {
    program = undefined;
    if (!gl) {
        message.textContent = '当前设备无法启用 WebGL 2。';
        message.hidden = false;
        stats.textContent = 'WebGL 2 不可用';
        return;
    }
    try {
        const vertex = shader(gl.VERTEX_SHADER, `#version 300 es
void main() {
    vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
    gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`);
        const fragment = shader(gl.FRAGMENT_SHADER, document.querySelector('#frag').textContent);
        const linked = gl.createProgram();
        gl.attachShader(linked, vertex);
        gl.attachShader(linked, fragment);
        gl.linkProgram(linked);
        gl.deleteShader(vertex);
        gl.deleteShader(fragment);
        if (!gl.getProgramParameter(linked, gl.LINK_STATUS)) {
            const error = gl.getProgramInfoLog(linked);
            gl.deleteProgram(linked);
            throw Error(error);
        }
        program = linked;
        vao = gl.createVertexArray();
        uniforms = Object.fromEntries(['uSize','uEye','uCamera','uTime'].map(
            name => [name, gl.getUniformLocation(program, name)]
        ));
        message.hidden = true;
        requestFrame();
    } catch (error) {
        console.error(error);
        message.textContent = '着色器启动失败。';
        message.hidden = false;
        stats.textContent = '渲染不可用';
    }
}

function requestFrame() {
    if (program && !frameId && !document.hidden) frameId = requestAnimationFrame(draw);
}

function draw(now) {
    frameId = 0;
    const quality = tiers[tier];
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    const scale = Math.min(devicePixelRatio || 1, Math.sqrt(quality / (width * height)));
    const w = Math.max(1, Math.floor(width * scale));
    const h = Math.max(1, Math.floor(height * scale));
    if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
    }
    const sy = Math.sin(yaw), cy = Math.cos(yaw);
    const sp = Math.sin(pitch), cp = Math.cos(pitch);
    const x = sy * cp, y = sp, z = -cy * cp;
    gl.viewport(0, 0, w, h);
    gl.useProgram(program);
    gl.bindVertexArray(vao);
    gl.uniform2f(uniforms.uSize, w, h);
    gl.uniform3f(uniforms.uEye, x * distance, -1 + y * distance, -1 + (1.4 + z * distance));
    gl.uniformMatrix3fv(uniforms.uCamera, false, [cy,0,sy, -sy*sp,cp,cy*sp, -x,-y,-z]);
    gl.uniform1f(uniforms.uTime, time);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!playing) {
        stats.textContent = w + ' × ' + h;
        return;
    }
    if (previous) time += Math.min(0.05, (now - previous) / 1000);
    previous = now;
    if (!sampleTime) sampleTime = now;
    samples++;
    if (now - sampleTime >= 1000) {
        const fps = samples * 1000 / (now - sampleTime);
        stats.textContent = w + ' × ' + h + ' · ' + Math.round(fps) + ' FPS';
        slow = fps < 48 ? slow + 1 : 0;
        fast = fps >= 58 ? fast + 1 : 0;
        if (slow >= 2 && tier > 0) { tier--; slow = fast = 0; }
        if (fast >= 5 && tier < 2) { tier++; slow = fast = 0; }
        sampleTime = now;
        samples = 0;
    }
    requestFrame();
}

function orbit(dx, dy) {
    yaw += dx;
    pitch = Math.max(-1.49, Math.min(1.49, pitch + dy));
    requestFrame();
}
function zoom(factor) {
    distance = Math.max(0.65, Math.min(3.2, distance * factor));
    requestFrame();
}
function resetTiming() {
    previous = sampleTime = samples = slow = fast = 0;
}
play.textContent = playing ? '暂停' : '播放';
play.onclick = () => {
    playing = !playing;
    play.textContent = playing ? '暂停' : '播放';
    resetTiming();
    requestFrame();
};
if (orbitEnabled) {
document.querySelector('#reset').onclick = resetCamera;
canvas.addEventListener('pointerdown', event => {
    if (pointer !== null || event.button !== 0) return;
    pointer = event.pointerId;
    lastX = event.clientX;
    lastY = event.clientY;
    canvas.focus({preventScroll:true});
    canvas.setPointerCapture(pointer);
});
canvas.addEventListener('pointermove', event => {
    if (event.pointerId !== pointer) return;
    orbit((lastX - event.clientX) * 0.005, (event.clientY - lastY) * 0.005);
    lastX = event.clientX;
    lastY = event.clientY;
});
canvas.addEventListener('lostpointercapture', () => { pointer = null; });
canvas.addEventListener('wheel', event => {
    event.preventDefault();
    zoom(Math.exp(Math.sign(event.deltaY) * 0.10));
}, {passive:false});
canvas.addEventListener('keydown', event => {
    switch (event.key) {
        case 'ArrowLeft': orbit(0.13, 0); break;
        case 'ArrowRight': orbit(-0.13, 0); break;
        case 'ArrowUp': orbit(0, 0.13); break;
        case 'ArrowDown': orbit(0, -0.13); break;
        case '+': case '=': zoom(0.9); break;
        case '-': zoom(1.1); break;
        default: return;
    }
    event.preventDefault();
});
}
new ResizeObserver(requestFrame).observe(canvas);
document.addEventListener('visibilitychange', () => {
    resetTiming();
    if (document.hidden) {
        cancelAnimationFrame(frameId);
        frameId = 0;
    } else {
        requestFrame();
    }
});
canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    cancelAnimationFrame(frameId);
    frameId = 0;
    program = undefined;
    message.textContent = '图形上下文已断开，正在等待恢复。';
    message.hidden = false;
});
canvas.addEventListener('webglcontextrestored', init);
resetCamera();
init();
