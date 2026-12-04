const vertexSource = `#version 300 es
precision highp float;void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}`;

const yieldTask = (delay = 0) => new Promise(resolve => setTimeout(resolve, delay));

export function resolveRockSource(sources, name) {
  const source = sources[name];
  if (typeof source === 'function') return sources[name] = source();
  if (typeof source !== 'string') throw Error('缺少着色器 ' + name);
  return source;
}

export function createRockPrograms(gl, sources, {stage, disposed, redraw, notice}) {
  const extension = gl.getExtension('KHR_parallel_shader_compile');
  const programs = new Map(), pending = new Map(), failures = new Map();
  let selected, displayed, background = Promise.resolve();
  let reported = {};

  function currentStatus() {
    return {
      pending: pending.has(selected),
      active: Boolean(displayed?.includes('?effects')),
      error: failures.get(selected)?.message || '',
    };
  }

  function report() {
    const state = currentStatus();
    if (state.pending === reported.pending && state.active === reported.active && state.error === reported.error) return;
    reported = state;
    notice(state);
  }

  function assertContext() {
    if (disposed() || gl.isContextLost()) throw new DOMException('岩石图形上下文已退出','AbortError');
  }

  function shader(type, source) {
    const handle = gl.createShader(type);
    if (!handle) throw Error('无法创建着色器句柄');
    gl.shaderSource(handle, source);
    gl.compileShader(handle);
    return handle;
  }

  function begin(name, foreground) {
    assertContext();
    if (foreground) stage('program', name);
    const source = resolveRockSource(sources,name);
    const program = gl.createProgram();
    if (!program) throw Error('无法创建程序句柄');
    const shaders = [];
    try {
      if (foreground) stage('vertex');
      shaders.push(shader(gl.VERTEX_SHADER, vertexSource));
      if (foreground) stage('fragment');
      shaders.push(shader(gl.FRAGMENT_SHADER, source));
      for (const handle of shaders) gl.attachShader(program, handle);
      if (foreground) stage('link');
      gl.linkProgram(program);
      return {program,shaders};
    } catch (error) {
      for (const handle of shaders) gl.deleteShader(handle);
      gl.deleteProgram(program);
      throw error;
    }
  }

  function commit(name, {program, shaders}) {
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = [gl.getProgramInfoLog(program), ...shaders.map(handle => gl.getShaderInfoLog(handle))].filter(Boolean).join('\n');
      throw Error(log || '驱动未提供着色器链接说明');
    }
    const fields = [];
    for (let index=0; index<gl.getProgramParameter(program,gl.ACTIVE_UNIFORMS); index++) {
      const {name:key,type} = gl.getActiveUniform(program,index);
      fields.push([key,type,gl.getUniformLocation(program,key)]);
    }
    programs.set(name,{program,fields});
  }

  function clean(name, {program, shaders}) {
    for (const handle of shaders) gl.deleteShader(handle);
    if (!programs.has(name)) gl.deleteProgram(program);
  }

  async function preload(name, foreground = false) {
    if (programs.has(name)) return;
    const linked = begin(name,foreground);
    try {
      if (extension) {
        const started = performance.now();
        for (;;) {
          assertContext();
          if (gl.getProgramParameter(linked.program,extension.COMPLETION_STATUS_KHR)) break;
          if (performance.now()-started > 180000) throw Error('图形驱动未完成材质着色器链接');
          await yieldTask(24);
        }
      }
      assertContext();
      commit(name,linked);
    } finally {
      clean(name,linked);
    }
  }

  function use(name) {
    if (!programs.has(name)) {
      const linked = begin(name,true);
      try { commit(name,linked); } finally { clean(name,linked); }
    }
    const result = programs.get(name);
    gl.useProgram(result.program);
    return result.fields;
  }

  function queue(name) {
    if (pending.has(name) || failures.has(name)) return;
    const job = background.then(async () => {
      // Give an already drawn base frame time to become visible before compiling its material.
      await yieldTask(64);
      if (selected !== name || disposed()) return;
      await preload(name);
    }).catch(error => {
      if (error?.name !== 'AbortError') failures.set(name,error);
    }).finally(() => {
      pending.delete(name);
      if (disposed() || selected !== name) return;
      report();
      redraw();
    });
    pending.set(name,job);
    background = job;
  }

  function choose(wanted, base, firstFrame) {
    selected = wanted;
    if (firstFrame) {
      if (wanted !== base) queue(wanted);
      return base;
    }
    if (programs.has(wanted)) return wanted;
    queue(wanted);
    if (programs.has(base)) return base;
    // Wet Stone can also change its core material variant. Keep its last live
    // canvas intact until a program for the new core is ready.
    report();
    return null;
  }

  function drawn(name) {
    displayed = name;
    report();
  }

  return {preload,use,choose,drawn,status:currentStatus,parallel:Boolean(extension)};
}
