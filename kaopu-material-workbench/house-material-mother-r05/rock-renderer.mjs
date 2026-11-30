const VERTEX_SOURCE = `#version 300 es
void main() {
  vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

export const ROCK_QUALITY = Object.freeze({
  D0: Object.freeze({still: 640, moving: 640, samples: 1}),
  D1: Object.freeze({still: 960, moving: 640, samples: 2}),
  D2: Object.freeze({still: 1280, moving: 768, samples: 2}),
  thumbnail: Object.freeze({still: 320, moving: 320, samples: 1}),
});

const clamp = (value, minimum, maximum) => Math.min(maximum, Math.max(minimum, value));
const finite = (value, label) => {
  if (!Number.isFinite(value)) throw new TypeError(`Invalid rock value: ${label}`);
  return value;
};

function vector(input, length, label) {
  if (!Array.isArray(input) || input.length !== length) {
    throw new TypeError(`Invalid rock vector: ${label}`);
  }
  return input.map(value => finite(value, label));
}

function checkedRecipe(recipe) {
  if (!recipe || typeof recipe.id !== 'string' || !Number.isInteger(recipe.index) ||
      recipe.index < 1 || recipe.index > 10 || recipe.layers?.length !== 4) {
    throw new TypeError('Invalid rock recipe');
  }
  const {yaw, pitch, distance, lens, target} = recipe.camera;
  if (!(distance > 0) || !(lens > 0)) throw new RangeError('Invalid perspective camera');
  return {
    id: recipe.id, index: recipe.index, seed: finite(recipe.seed, 'seed'),
    shape: vector(recipe.shape, 4, 'shape'), scale: vector(recipe.scale, 3, 'scale'),
    baseColor: vector(recipe.baseColor, 3, 'baseColor'),
    material: vector(recipe.material, 4, 'material'),
    layerStrength: recipe.layers.map(layer => finite(layer.strength, 'layer strength')),
    layerFrequency: recipe.layers.map(layer => finite(layer.frequency, 'layer frequency')),
    layerCover: recipe.layers.map(layer => finite(layer.cover, 'layer cover')),
    layerSeed: recipe.layers.map(layer => finite(layer.seed, 'layer seed')),
    camera: {
      yaw: finite(yaw, 'yaw'), pitch: clamp(finite(pitch, 'pitch'), -1.4, 1.4),
      distance: finite(distance, 'distance'), lens: finite(lens, 'lens'),
      target: vector(target, 3, 'camera target'),
    },
  };
}

function buildProgram(gl, fragmentSource) {
  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const diagnostic = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(`Rock shader compilation failed: ${diagnostic}`);
    }
    return shader;
  }

  const vertex = compile(gl.VERTEX_SHADER, VERTEX_SOURCE);
  const program = gl.createProgram();
  let fragment;
  try {
    fragment = compile(gl.FRAGMENT_SHADER, fragmentSource);
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(`Rock shader link failed: ${gl.getProgramInfoLog(program)}`);
    }
  } catch (error) {
    gl.deleteProgram(program);
    throw error;
  } finally {
    gl.deleteShader(vertex);
    if (fragment) gl.deleteShader(fragment);
  }

  const uniformNames = [
    'uResolution', 'uEye', 'uTarget', 'uLens', 'uCase', 'uSeed', 'uShape',
    'uScale', 'uBaseColor', 'uLayerStrength', 'uLayerFrequency', 'uLayerCover',
    'uLayerSeed', 'uMaterial', 'uFilter', 'uSamples', 'uView',
  ];
  return {
    program,
    attributes: gl.createVertexArray(),
    uniforms: Object.fromEntries(uniformNames.map(name => [name, gl.getUniformLocation(program, name)])),
  };
}

export async function createRockRenderer(canvas, {
  onStats, onError, preserveDrawingBuffer = false, signal,
} = {}) {
  const response = await fetch(new URL('./rock-student.frag', import.meta.url), {signal});
  if (!response.ok) throw new Error(`学生函数加载失败，HTTP ${response.status}`);
  const fragmentSource = await response.text();
  signal?.throwIfAborted();
  const gl = canvas.getContext('webgl2', {
    alpha: false, antialias: false, depth: false, stencil: false,
    preserveDrawingBuffer, powerPreference: 'high-performance',
  });
  if (!gl) throw new Error('当前浏览器无法启动 WebGL2 学生视窗。');

  const doc = canvas.ownerDocument ?? document;
  const viewWindow = doc.defaultView;
  const intrinsicAspect = canvas.width && canvas.height ? canvas.width / canvas.height : 16 / 9;
  const maxDimensions = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
  let resources = buildProgram(gl, fragmentSource);
  let recipe, camera;
  let quality = 'D1', filtered = true, channel = 0;
  let disposed = false, playing = false, dirty = false, lost = false;
  let request = null, pendingFrame = null;
  let lastMotionTime = null, lastSubmitTime = null, measuredFps = null, frameCount = 0;
  let motionScale = 1, frameMs = null;
  let lastSamples = ROCK_QUALITY.D1.samples, renderScale = 1;
  const pointers = new Map();
  const listeners = new AbortController();
  const options = {signal: listeners.signal};

  function moving() {
    return playing || pointers.size > 0;
  }

  function snapshot() {
    return {
      width: canvas.width, height: canvas.height, quality, samples: lastSamples,
      filter: filtered, view: channel, playing, moving: moving(),
      fps: moving() && measuredFps !== null ? Math.round(measuredFps * 10) / 10 : null,
      frameCount, frameMs, renderScale,
      recipeId: recipe?.id ?? null, ready: Boolean(resources && !disposed && !lost),
      camera: camera ? {...camera, target: [...camera.target]} : null,
    };
  }

  function forgetFence() {
    if (pendingFrame && !lost) gl.deleteSync(pendingFrame);
    pendingFrame = null;
  }

  function targetSize(activeMotion) {
    const preset = ROCK_QUALITY[quality];
    const bounds = canvas.getBoundingClientRect?.();
    const aspect = bounds && bounds.width > 0 && bounds.height > 0 ?
      bounds.width / bounds.height : intrinsicAspect;
    const desired = activeMotion ? preset.moving : preset.still;
    const budget = activeMotion && quality !== 'thumbnail' ? Math.max(320, desired * motionScale) : desired;
    const widthFactor = Math.min(1, aspect);
    const heightFactor = Math.min(1, 1 / aspect);
    const edge = Math.min(budget, maxDimensions[0] / widthFactor, maxDimensions[1] / heightFactor);
    return {
      width: Math.max(1, Math.round(edge * widthFactor)),
      height: Math.max(1, Math.round(edge * heightFactor)),
      samples: activeMotion ? 1 : preset.samples,
      scale: edge / desired,
    };
  }

  function render(time = viewWindow.performance.now()) {
    if (disposed || lost || !recipe) return snapshot();
    const before = viewWindow.performance.now();
    const activeMotion = moving();
    const size = targetSize(activeMotion);
    if (canvas.width !== size.width) canvas.width = size.width;
    if (canvas.height !== size.height) canvas.height = size.height;
    const {program, attributes, uniforms: u} = resources;
    const [tx, ty, tz] = camera.target;
    const radial = camera.distance * Math.cos(camera.pitch);

    gl.viewport(0, 0, size.width, size.height);
    gl.useProgram(program);
    gl.bindVertexArray(attributes);
    gl.uniform2f(u.uResolution, size.width, size.height);
    gl.uniform3f(u.uEye, tx + radial * Math.sin(camera.yaw),
      ty + camera.distance * Math.sin(camera.pitch), tz + radial * Math.cos(camera.yaw));
    gl.uniform3f(u.uTarget, tx, ty, tz);
    gl.uniform1f(u.uLens, camera.lens);
    gl.uniform1i(u.uCase, recipe.index);
    gl.uniform1f(u.uSeed, recipe.seed);
    gl.uniform4fv(u.uShape, recipe.shape);
    gl.uniform3fv(u.uScale, recipe.scale);
    gl.uniform3fv(u.uBaseColor, recipe.baseColor);
    gl.uniform4fv(u.uLayerStrength, recipe.layerStrength);
    gl.uniform4fv(u.uLayerFrequency, recipe.layerFrequency);
    gl.uniform4fv(u.uLayerCover, recipe.layerCover);
    gl.uniform4fv(u.uLayerSeed, recipe.layerSeed);
    gl.uniform4fv(u.uMaterial, recipe.material);
    gl.uniform1f(u.uFilter, Number(filtered));
    gl.uniform1i(u.uSamples, size.samples);
    gl.uniform1i(u.uView, channel);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    forgetFence();
    if (activeMotion) {
      pendingFrame = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
    }
    if (activeMotion && lastSubmitTime !== null) {
      const sample = 1000 / Math.max(1, time - lastSubmitTime);
      measuredFps = measuredFps === null ? sample : measuredFps * .82 + sample * .18;
    }
    lastSubmitTime = activeMotion ? time : null;
    frameMs = Math.round((viewWindow.performance.now() - before) * 100) / 100;
    lastSamples = size.samples;
    renderScale = size.scale;
    frameCount++;
    dirty = false;
    const current = snapshot();
    onStats?.(current);
    return current;
  }

  function resetMotion() {
    lastMotionTime = null;
    lastSubmitTime = null;
    measuredFps = null;
    motionScale = 1;
  }

  function schedule() {
    if (request === null && !lost && !disposed && !doc.hidden && recipe && (playing || dirty)) {
      request = viewWindow.requestAnimationFrame(advance);
    }
  }

  function invalidate() {
    dirty = true;
    schedule();
  }

  function advance(time) {
    request = null;
    if (disposed || lost || doc.hidden) return;
    try {
      if (pendingFrame) {
        const completion = gl.clientWaitSync(pendingFrame, 0, 0);
        if (completion === gl.TIMEOUT_EXPIRED) {
          schedule();
          return;
        }
        forgetFence();
        if (completion === gl.WAIT_FAILED) throw new Error('学生视窗的帧同步中断。');
      }
      if (playing) {
        const delta = lastMotionTime === null ? 0 : clamp((time - lastMotionTime) / 1000, 0, .35);
        camera.yaw = (camera.yaw + delta * .42) % (Math.PI * 2);
        lastMotionTime = time;
      }
      if (moving() && measuredFps !== null && quality !== 'thumbnail') {
        if (measuredFps < 22) motionScale = Math.max(.55, motionScale - .08);
        if (measuredFps > 40) motionScale = Math.min(1, motionScale + .035);
      }
      if (playing || dirty) render(time);
      schedule();
    } catch (error) {
      playing = false;
      dirty = false;
      pointers.clear();
      resetMotion();
      onError?.(error);
    }
  }

  function resetCamera() {
    if (!recipe) return;
    camera = {...recipe.camera, target: [...recipe.camera.target]};
    invalidate();
  }

  function updateDistance(factor) {
    if (!camera || !Number.isFinite(factor) || factor <= 0) return;
    camera.distance = clamp(camera.distance / factor, recipe.camera.distance * .18, recipe.camera.distance * 5);
  }

  function zoom(factor) {
    updateDistance(factor);
    invalidate();
  }

  function pan(dx, dy) {
    const height = Math.max(1, canvas.getBoundingClientRect().height);
    const scale = 2 * camera.distance / (height * camera.lens);
    const sinYaw = Math.sin(camera.yaw), cosYaw = Math.cos(camera.yaw);
    const sinPitch = Math.sin(camera.pitch), cosPitch = Math.cos(camera.pitch);
    camera.target[0] += (-dx * cosYaw - dy * sinYaw * sinPitch) * scale;
    camera.target[1] += dy * cosPitch * scale;
    camera.target[2] += (dx * sinYaw - dy * cosYaw * sinPitch) * scale;
  }

  canvas.addEventListener('pointerdown', event => {
    if (!camera || (event.pointerType === 'mouse' && ![0, 2].includes(event.button))) return;
    if (!pointers.size && !playing) resetMotion();
    pointers.set(event.pointerId, {x: event.clientX, y: event.clientY, pan: event.button === 2});
    canvas.setPointerCapture(event.pointerId);
    invalidate();
  }, options);
  canvas.addEventListener('pointermove', event => {
    const before = pointers.get(event.pointerId);
    if (!camera || !before) return;
    const dx = event.clientX - before.x, dy = event.clientY - before.y;
    if (pointers.size === 2) {
      const other = [...pointers.entries()].find(([id]) => id !== event.pointerId)[1];
      const previousSpan = Math.hypot(before.x - other.x, before.y - other.y);
      const span = Math.hypot(event.clientX - other.x, event.clientY - other.y);
      if (previousSpan > 1 && span > 1) updateDistance(span / previousSpan);
      pan(dx / 2, dy / 2);
    } else if (pointers.size === 1) {
      if (before.pan || event.shiftKey) pan(dx, dy);
      else {
        camera.yaw = (camera.yaw + dx * .006) % (Math.PI * 2);
        camera.pitch = clamp(camera.pitch + dy * .005, -1.4, 1.4);
      }
    }
    pointers.set(event.pointerId, {...before, x: event.clientX, y: event.clientY});
    invalidate();
  }, options);
  for (const eventType of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(eventType, event => {
      if (pointers.delete(event.pointerId)) invalidate();
    }, options);
  }
  canvas.addEventListener('wheel', event => {
    if (!camera) return;
    event.preventDefault();
    const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientHeight : 1;
    zoom(Math.exp(-event.deltaY * units * .001));
  }, {...options, passive: false});
  canvas.addEventListener('contextmenu', event => event.preventDefault(), options);
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    lost = true;
    pendingFrame = null;
    resetMotion();
    onError?.(new Error('学生视窗的 WebGL2 上下文中断。'));
  }, options);
  canvas.addEventListener('webglcontextrestored', () => {
    try {
      resources = buildProgram(gl, fragmentSource);
      lost = false;
      invalidate();
    } catch (error) {
      onError?.(error);
    }
  }, options);
  doc.addEventListener('visibilitychange', () => {
    resetMotion();
    if (doc.hidden && request !== null) {
      viewWindow.cancelAnimationFrame(request);
      request = null;
    } else schedule();
  }, options);
  const observer = new viewWindow.ResizeObserver(invalidate);
  if (canvas.getBoundingClientRect) observer.observe(canvas);

  return {
    setCase(value) {
      recipe = checkedRecipe(value);
      resetCamera();
    },
    setRecipe(value) {
      recipe = checkedRecipe(value);
      if (!camera) resetCamera();
      else invalidate();
    },
    setQuality(presetId) {
      if (!Object.hasOwn(ROCK_QUALITY, presetId)) throw new RangeError('Unknown rock quality preset');
      if (presetId === quality) return;
      quality = presetId;
      resetMotion();
      invalidate();
    },
    setFilter(flag) {
      filtered = Boolean(flag);
      invalidate();
    },
    setView(index) {
      if (!Number.isInteger(index) || index < 0 || index > 2147483647) throw new RangeError('Invalid rock channel');
      channel = index;
      invalidate();
    },
    setPlaying(flag) {
      const value = Boolean(flag);
      if (value === playing) return;
      playing = value;
      resetMotion();
      invalidate();
    },
    resetCamera,
    zoom,
    draw: () => render(),
    getState: snapshot,
    dispose() {
      if (disposed) return;
      disposed = true;
      playing = false;
      pointers.clear();
      observer.disconnect();
      listeners.abort();
      if (request !== null) viewWindow.cancelAnimationFrame(request);
      forgetFence();
      if (!lost) {
        gl.deleteProgram(resources.program);
        gl.deleteVertexArray(resources.attributes);
      }
      resources = null;
    },
  };
}
