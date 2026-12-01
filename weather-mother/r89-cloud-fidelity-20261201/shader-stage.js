const canvas = document.querySelector('canvas');
const message = document.querySelector('#message');
const stats = document.querySelector('#stats');
const play = document.querySelector('#play');
const orbitEnabled = canvas.hasAttribute('data-orbit');
const cloud = canvas.hasAttribute('data-cloud');
const seedInput = document.querySelector('#seed');
const speedInput = document.querySelector('#speed');
const viewInput = document.querySelector('#view');
const qualityInput = document.querySelector('#quality');
const gl = canvas.getContext('webgl2', {alpha:false, antialias:false, depth:false, stencil:false});
let program, vao, uniforms, noiseTexture;
let seedOffset = [0,0,0];
const fixedSizes = { '2k':[2560,1440], '4k':[3840,2160] };

function setSeed(value) {
    const seed = Math.max(0, Math.min(999999999, Math.trunc(Number(value) || 0)));
    seedInput.value = seed;
    seedOffset = seed === 1 ? [0,0,0] : [17,37,71].map(salt => {
        let bits = Math.imul(seed ^ salt, 0x85ebca6b);
        bits = Math.imul(bits ^ (bits >>> 13), 0xc2b2ae35);
        return ((bits ^ (bits >>> 16)) >>> 0) * (32 / 4294967296);
    });
    requestFrame();
}

function makeNoiseTexture() {
    const size = 64;
    const voxels = new Uint8Array(size ** 3);
    let state = 0xe3bc172d;
    for (let i = 0; i < voxels.length; i++) {
        state ^= state << 13;
        state ^= state >>> 17;
        state ^= state << 5;
        voxels[i] = state >>> 24;
    }
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_3D, texture);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) {
        gl.texParameteri(gl.TEXTURE_3D, axis, gl.REPEAT);
    }
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, size, size, size, 0, gl.RED, gl.UNSIGNED_BYTE, voxels);
    return texture;
}
let yaw, pitch, distance;
let time = 0, frameId = 0, previous = 0, sampleTime = 0, samples = 0;
let tier = 1, slow = 0, fast = 0, pointer = null, lastX, lastY;
let playing = !matchMedia('(prefers-reduced-motion: reduce)').matches;
const tiers = [150000, 340000, 720000];

function resetCamera() {
    yaw = cloud ? 0 : .20;
    pitch = cloud ? 0 : .31;
    distance = cloud ? 3.3 : 6.0;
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
        uniforms = Object.fromEntries(['uSize','uEye','uCamera','uTime','uNoise','uSeed','uView'].map(
            name => [name, gl.getUniformLocation(program, name)]
        ));
        noiseTexture = makeNoiseTexture();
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
    const fixed = fixedSizes[qualityInput?.value];
    const [w, h] = fixed ?? [Math.max(1, Math.floor(width * scale)), Math.max(1, Math.floor(height * scale))];
    canvas.style.objectFit = fixed ? 'contain' : 'fill';
    if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
    }
    const sy = Math.sin(yaw), cy = Math.cos(yaw);
    const sp = Math.sin(pitch), cp = Math.cos(pitch);
    const x = sy * cp, y = sp, z = -cy * cp;
    const actualWidth = gl.drawingBufferWidth;
    const actualHeight = gl.drawingBufferHeight;
    const resolution = actualWidth + ' × ' + actualHeight;
    gl.viewport(0, 0, actualWidth, actualHeight);
    gl.useProgram(program);
    gl.bindVertexArray(vao);
    gl.uniform2f(uniforms.uSize, actualWidth, actualHeight);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_3D, noiseTexture);
    gl.uniform1i(uniforms.uNoise, 0);
    gl.uniform3fv(uniforms.uSeed, seedOffset);
    gl.uniform1i(uniforms.uView, Number(viewInput?.value ?? 0));
    gl.uniform3f(uniforms.uEye, x * distance, y * distance, z * distance);
    gl.uniformMatrix3fv(uniforms.uCamera, false, [cy,0,sy, -sy*sp,cp,cy*sp, -x,-y,-z]);
    gl.uniform1f(uniforms.uTime, time);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!playing) {
        stats.textContent = resolution + ' · 已暂停';
        return;
    }
    if (previous) time += Math.min(0.12, (now - previous) / 1000) * Number(speedInput?.value ?? 1);
    previous = now;
    if (!sampleTime) sampleTime = now;
    samples++;
    if (now - sampleTime >= 1000) {
        const fps = samples * 1000 / (now - sampleTime);
        stats.textContent = resolution + ' · ' + Math.round(fps) + ' FPS';
        slow = fps < 48 ? slow + 1 : 0;
        fast = fps >= 58 ? fast + 1 : 0;
        if (!fixed && slow >= 2 && tier > 0) { tier--; slow = fast = 0; }
        if (!fixed && fast >= 5 && tier < 2) { tier++; slow = fast = 0; }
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
    distance = Math.max(cloud ? .72 : 2.7, Math.min(cloud ? 11 : 12, distance * factor));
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
if (cloud) {
    setSeed(seedInput.value);
    if (new URLSearchParams(location.search).get('view') === 'compare') viewInput.value = '2';
    const applyView = () => {
        document.querySelector('#compareLegend').hidden = viewInput.value !== '2';
        requestFrame();
    };
    viewInput.addEventListener('change', applyView);
    applyView();
    seedInput.addEventListener('change', () => setSeed(seedInput.value));
    document.querySelector('#random').onclick = () => setSeed(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000000);
    speedInput.addEventListener('input', () => {
        document.querySelector('#speedValue').value = Number(speedInput.value).toFixed(2) + '×';
    });
    qualityInput.addEventListener('change', () => {
        stats.textContent = '测量中';
        resetTiming();
        requestFrame();
    });
}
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
