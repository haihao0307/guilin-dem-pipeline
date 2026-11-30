import { mossUniforms, patchMossShader } from './moss-layer.mjs';
import { patchRockShadow } from './rock/soft-shadow.mjs';
import { patchShapeVariant } from './rock/shape-variant.mjs';
import { specializeRockShape } from './rock/shader-specialization.mjs';
import { prepareStudentRuntime } from './rock/student-runtime.mjs';
import { patchWetShadow, specializeWetDefault } from './rock/wet-shadow.mjs';

const knownCases = new Set(['wet', 'iq', 'volcanic', 'analytic', '05', '06', '07', '08', '09', '10']);
const studyCases = new Set(['05', '06', '07', '08', '09', '10']);
const sizes = Object.freeze({ D0: [640, 360, 2], D1: [960, 540, 2], '2K': [2560, 1440, 1], '4K': [3840, 2160, 1] });
const contexts = new WeakMap();
const fetched = new Map();
const rawShaders = new Map();
const effectsShaders = new Map();
const pendingFrames = new WeakMap();
const overlayDefaults = {mossAmount:0,fiberAmount:.78,fiberLength:.52,glowAmount:0,glowSpeed:.5,glowRange:.5,fxTime:0};

function qualitySpec(tier) {
  if (!Object.hasOwn(sizes, tier)) throw Error(`未知观察精度 ${tier}`);
  const [width, height, samples] = sizes[tier];
  return { width, height, samples };
}

function normalizeAspect(aspect) {
  return Number.isFinite(aspect) && aspect > 0 ? aspect : 16 / 9;
}

function frameSize(nominalWidth, aspect, compatibility = false) {
  const baseHeight = nominalWidth * 9 / 16;
  const ratio = normalizeAspect(aspect);
  let width, height;
  if (ratio >= 16 / 9) {
    height = baseHeight;
    width = height * ratio;
  } else if (ratio >= 1) {
    width = nominalWidth;
    height = width / ratio;
  } else {
    height = nominalWidth;
    width = height * ratio;
  }
  const budget = nominalWidth * baseHeight * (nominalWidth >= 2560 ? 1.35 : compatibility ? 1 : 1.5);
  const fit = Math.min(1, Math.sqrt(budget / (width * height)));
  const round = compatibility && nominalWidth < 2560 && fit < 1 ? Math.floor : Math.round;
  return [Math.max(1,round(width * fit)),Math.max(1,round(height * fit))];
}

function cachedText(url) {
  const key = url.href;
  if (!fetched.has(key)) {
    const pending = fetch(url,{signal:AbortSignal.timeout(22000)}).then(response => {
      if (!response.ok) throw Error(`${url.pathname} · HTTP ${response.status}`);
      return response.text();
    }).catch(error => {
      fetched.delete(key);
      if (error.name === 'TimeoutError') throw Error(`${url.pathname} · 函数文件加载超时`);
      throw error;
    });
    fetched.set(key,pending);
  }
  return fetched.get(key);
}

function transformShader(source, file) {
  if (file === 'post.frag') return source;
  const canonical = source.replaceAll('\r\n','\n');
  const shadow = file === 'wet-studio.frag' ? patchWetShadow(canonical) : patchRockShadow(canonical,file);
  rawShaders.set(file,shadow);
  return patchShapeVariant(shadow,file);
}

function activeShader(file, sources, configuration, wetState) {
  if (file === 'post.frag') return file;
  const {mossAmount,glowAmount} = configuration.overlays;
  let name = file;
  if (mossAmount > 0 || glowAmount > 0) {
    name = `${file}?effects`;
    if (!effectsShaders.has(file)) {
      effectsShaders.set(file,patchShapeVariant(patchMossShader(rawShaders.get(file),file),file));
    }
    sources[name] ??= effectsShaders.get(file);
  }
  if (file === 'wet-studio.frag' && configuration.shadowOnly
      && wetState?.crack === 0 && wetState.moss === 0 && wetState.lichen === 0 && wetState.view === 0) {
    const profile = `${name}:wet-default`;
    sources[profile] ??= specializeWetDefault(sources[name]);
    name = profile;
  }
  if (!configuration.compatibility) return name;
  const preset = configuration.shapeVariant;
  const specializedName = `${name}:${preset}`;
  sources[specializedName] ??= specializeRockShape(sources[name],preset);
  return specializedName;
}

function normalizedOverlays(values) {
  const merged = {...overlayDefaults,...values};
  const uniforms = mossUniforms(merged);
  return Object.fromEntries(Object.entries(overlayDefaults).map(([key,value]) => {
    const uniform = `uKaopu${key[0].toUpperCase()}${key.slice(1)}`;
    return [key,uniforms[uniform] ?? value];
  }));
}

function advance(configuration, seconds) {
  if (configuration.overlays.glowAmount <= 0) return false;
  configuration.overlays.fxTime += Math.max(0,Math.min(seconds,.14));
  return true;
}

// A browser may submit redraws much faster than a software renderer completes
// them. Let the submitted frame finish before an automatic redraw queues more.
function animationReady(gl) {
  const pending = pendingFrames.get(gl);
  if (!pending) return true;
  if (gl.clientWaitSync(pending,0,0) === gl.TIMEOUT_EXPIRED) return false;
  gl.deleteSync(pending);
  pendingFrames.delete(gl);
  return true;
}

function frameQueued(gl,configuration,nominalWidth) {
  if (nominalWidth < 2560 && !configuration.overlays.mossAmount && !configuration.overlays.glowAmount) return;
  const old = pendingFrames.get(gl);
  if (old) gl.deleteSync(old);
  const pending = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
  if (pending) {
    pendingFrames.set(gl,pending);
    gl.flush();
  } else pendingFrames.delete(gl);
}

function presentationUniforms(configuration) {
  return {
    ...mossUniforms(configuration.overlays),
    uKaopuShadowOnly: Number(configuration.shadowOnly),
    uKaopuShapeVariant: configuration.shapeVariant,
  };
}

function insetScript(doc, code) {
  const script = doc.createElement('script');
  script.textContent = code.replace(/<\/script/gi, '<\\/script');
  return script;
}

async function studentDocument(pageURL, study, {shadowOnly,initialQuality,restoreState,aspect,shapeVariant,compatibility}) {
  const entry = new URL(pageURL.href);
  entry.search = '';
  const sourceFiles = study ? ['study.js','defaults.js','iq-study.frag','post.frag'] : [
    'lab-r16/studio.js?v=20261007-r18','lab-r16/defaults.js',
    `lab-r16/${pageURL.searchParams.get('case')}-studio.frag`,'lab-r16/post.frag',
  ];
  const [html] = await Promise.all([cachedText(entry),...sourceFiles.map(file => cachedText(new URL(file,entry)))]);
  const doc = new DOMParser().parseFromString(html,'text/html');
  const base = doc.createElement('base');
  base.href = pageURL.href;
  doc.head.prepend(base);
  doc.documentElement.dataset.kaopuRockR12 = 'student';
  const controllers = Array.from(doc.querySelectorAll('script[src]')).filter(script => {
    return new URL(script.getAttribute('src'), pageURL).pathname.endsWith(study ? '/study.js' : '/studio.js');
  });
  if (controllers.length !== 1) throw Error('找不到现行岩石工作室的运行模块');

  const controller = controllers[0];
  const controllerURL = new URL(controller.getAttribute('src'), pageURL);
  const code = prepareStudentRuntime(await cachedText(controllerURL),controllerURL,study);
  const { width, samples } = qualitySpec(initialQuality);
  const settings = {
    shadowOnly: restoreState?.shadowOnly ?? shadowOnly,
    overlays: normalizedOverlays(restoreState?.overlays),
    initialQuality: { width, samples },restoreState,
    aspect: normalizeAspect(aspect),shapeVariant:restoreState?.shapeVariant ?? shapeVariant,
    compatibility,powerPreference:compatibility ? 'low-power' : 'high-performance',
  };
  base.after(insetScript(doc, `
    window.KAOPU_R12_SURFACE = ${JSON.stringify(settings)};
    window.addEventListener('webglcontextlost', event => {
      if (event.target.id === 'canvas') window.KAOPU_R12_CONTEXT_LOST = true;
    }, true);
    window.addEventListener('error', event => {
      if (event.target instanceof HTMLScriptElement) {
        window.KAOPU_R12_BOOT_ERROR = '岩石函数依赖未载入 · ' + new URL(event.target.src).pathname;
      } else if (event.message) window.KAOPU_R12_BOOT_ERROR = event.message;
    }, true);
    window.addEventListener('unhandledrejection', event => {
      window.KAOPU_R12_BOOT_ERROR ??= event.reason?.message || String(event.reason);
    });
  `));
  controller.replaceWith(insetScript(doc, code));
  doc.querySelectorAll('link[rel="stylesheet"]').forEach(tag => tag.remove());
  await Promise.all(Array.from(doc.querySelectorAll('script[src]')).map(async tag => {
    const url = new URL(tag.getAttribute('src'),pageURL);
    if (!url.pathname.endsWith('/defaults.js')) {tag.remove();return;}
    tag.replaceWith(insetScript(doc,await cachedText(url)));
  }));

  for (const tier of ['2K', '4K']) {
    const size = qualitySpec(tier);
    const option = doc.createElement('option');
    option.value = size.width;
    option.textContent = `${tier} · ${size.width} × ${size.height}`;
    doc.getElementById('resolution').append(option);
  }

  // Sources on this iframe are limited to the selected function rock.
  for (const link of doc.querySelectorAll('[data-case], #teacherCompare, #referenceNote')) {
    link.hidden = true;
    if (link instanceof HTMLButtonElement) link.disabled = true;
  }
  return `<!doctype html>\n${doc.documentElement.outerHTML}`;
}

function capturePresentation(api, frame, caseId) {
  const state = api?.getState();
  if (!state || state.active !== caseId) return null;
  const configuration = frame.contentWindow.KAOPU_R12_SURFACE;
  return {
    caseId, material: state.states[caseId], camera: state.cameras[caseId], rig: state.rig,
    overlays: { ...configuration.overlays }, shadowOnly: configuration.shadowOnly,shapeVariant:configuration.shapeVariant,
  };
}

function attachPresentation(api, frame, canvas, student, detachLoss, caseId) {
  const configuration = student ? frame.contentWindow.KAOPU_R12_SURFACE : null;
  contexts.set(api,{canvas,configuration});
  api.disposePresentation = () => {
    if (!contexts.delete(api)) return;
    detachLoss();
    const gl = canvas.getContext('webgl2');
    if (gl && !gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext();
  };
  if (!api.setRunning) {
    api.setRunning = playing => {
      if (Boolean(playing) !== api.getState().running) frame.contentDocument.getElementById('rotate').click();
    };
  }
  if (!student) return api;

  api.capturePresentation = () => capturePresentation(api, frame, caseId);
  api.getOverlays = () => ({ ...configuration.overlays });
  api.setOverlays = values => {
    configuration.overlays = normalizedOverlays({...configuration.overlays,...values});
    api.draw();
    return api.getOverlays();
  };
  api.getShapeVariant = () => configuration.shapeVariant;
  api.setShapeVariant = value => {
    if (![0,1,2].includes(value)) throw Error('未知石形');
    if (configuration.shapeVariant !== value) {
      configuration.shapeVariant = value;
      api.draw();
    }
    return configuration.shapeVariant;
  };
  api.setShadowOnly = enabled => {
    configuration.shadowOnly = Boolean(enabled);
    api.draw();
  };
  return api;
}

export async function installRockPresentation(frame, {
  caseId, student = true, onDocument, onLost, onProgress, restoreState, shadowOnly = true, compatibility = false,
  initialQuality = 'D1', aspect = 16 / 9, shapeVariant = 1, sourceRoot = new URL('../', import.meta.url)
} = {}) {
  if (!knownCases.has(caseId)) throw Error(`未知岩石案例 ${caseId}`);
  const study = studyCases.has(caseId);
  const pageURL = new URL(study ? 'study-r01/index.html' : 'anchors-r16.html', sourceRoot);
  pageURL.searchParams.set('case', caseId);
  if (pageURL.origin !== location.origin) throw Error('岩石函数应由工作台同源页面提供');

  const snapshot = restoreState?.caseId === caseId ? restoreState : null;
  if (student) {
    window.KAOPU_R12_ROCK_SHADER ??= Object.freeze({ source: transformShader,read:cachedText,uniforms:presentationUniforms,
      activeShader,frameSize,advance,animationReady,frameQueued,
      frameInterval:nominal => nominal >= 3840 ? 110 : nominal >= 2560 ? 72 : 40 });
    const documentSource = await studentDocument(pageURL,study,{shadowOnly,initialQuality,restoreState:snapshot,aspect,shapeVariant,compatibility});
    if (!frame.isConnected) throw new DOMException('岩石视窗已切换', 'AbortError');
    frame.srcdoc = documentSource;
  } else {
    frame.src = pageURL.href;
  }

  let watchedCanvas, api, diagnostics, progressPhase, lossReported = false;
  const reportLoss = event => {
    event?.preventDefault();
    if (!frame.isConnected || lossReported) return;
    lossReported = true;
    const saved = student ? capturePresentation(api, frame, caseId) || snapshot : null;
    onLost?.('图形上下文中断', saved);
  };
  const detachLoss = () => watchedCanvas?.removeEventListener('webglcontextlost', reportLoss);
  const readyStarted = performance.now();
  try {
    for (;;) {
      if (!frame.isConnected) throw new DOMException('岩石视窗已切换', 'AbortError');
      const doc = frame.contentDocument;
      const expected = student ? doc?.documentElement?.dataset.kaopuRockR12 === 'student' : doc?.URL === pageURL.href;
      const canvas = expected && doc.getElementById('canvas');
      if (canvas) {
        if (!watchedCanvas) {
          watchedCanvas = canvas;
          canvas.addEventListener('webglcontextlost', reportLoss);
          onDocument?.(frame);
        }
        const child = frame.contentWindow;
        api = study ? child.KAOPU_STUDIES : child.KAOPU_STUDIO;
        diagnostics = student ? child.KAOPU_R12_RENDER_DIAGNOSTICS : undefined;
        if (student && child.KAOPU_R12_CONTEXT_LOST) reportLoss();
        if (lossReported) throw new DOMException('岩石图形上下文中断', onLost ? 'AbortError' : 'InvalidStateError');
        const warning = doc.getElementById('error');
        if (warning && !warning.hidden && warning.textContent.trim()) {
          throw Object.assign(Error(warning.textContent.trim()),{graphics:diagnostics});
        }
        if (api?.ready && api.packet()?.case === caseId) return attachPresentation(api, frame, canvas, student, detachLoss, caseId);
        if (student && child.KAOPU_R12_BOOT_ERROR) throw Error(child.KAOPU_R12_BOOT_ERROR);
        if (diagnostics?.phase && diagnostics.phase !== progressPhase) {
          progressPhase = diagnostics.phase;
          onProgress?.(progressPhase);
        }
      }
      const elapsedLimit = diagnostics?.pendingLink ? 185000 : 45000;
      if (performance.now() - readyStarted >= elapsedLimit) break;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw Object.assign(Error('岩石首帧未能在等待时间内完成'),{graphics:diagnostics});
  } catch (error) {
    detachLoss();
    throw error;
  }
}

function applyFrameSize(api,nominalWidth,samples) {
  const session = contexts.get(api);
  const canvas = session?.canvas;
  const [width,height] = frameSize(nominalWidth,session?.configuration?.aspect,session?.configuration?.compatibility);
  const gl = canvas?.getContext('webgl2');
  if (!gl || gl.isContextLost()) throw Error('岩石图形上下文未启动');
  const [maxWidth, maxHeight] = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
  const maxTexture = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  if (width > Math.min(maxWidth, maxTexture) || height > Math.min(maxHeight, maxTexture)) {
    throw Error(`当前图形设备无法绘制 ${width} × ${height}`);
  }
  const before = api.getState().quality;
  const reached = () => {
    const actual = api.packet()?.uniforms.iResolution;
    return actual?.[0] === width && actual?.[1] === height && gl.drawingBufferWidth === width && gl.drawingBufferHeight === height;
  };
  if (!reached() || before.samples !== samples) {
    try {
      api.setQuality({width:nominalWidth,samples});
      if (!reached()) throw Error(`岩石未达到 ${width} × ${height}`);
    } catch (error) {
      if (!gl.isContextLost()) {
        try { api.setQuality(before); } catch { /* Preserve the original rendering error. */ }
      }
      throw error;
    }
  }
  canvas.ownerDocument.getElementById('resolution').value = nominalWidth;
  canvas.ownerDocument.getElementById('samples').value = samples;
  return { width, height, samples: samples * samples };
}

export function setRockQuality(api,tier) {
  const {width,samples} = qualitySpec(tier);
  return applyFrameSize(api,width,samples);
}

export function setRockAspect(api,aspect) {
  const configuration = contexts.get(api)?.configuration;
  if (!configuration) return;
  const before = configuration.aspect;
  configuration.aspect = normalizeAspect(aspect);
  const {width,samples} = api.getState().quality;
  try {return applyFrameSize(api,width,samples);}
  catch (error) {
    configuration.aspect = before;
    const gl = contexts.get(api)?.canvas.getContext('webgl2');
    if (gl && !gl.isContextLost()) {
      try {applyFrameSize(api,width,samples);} catch { /* Keep the original resize error. */ }
    }
    throw error;
  }
}
