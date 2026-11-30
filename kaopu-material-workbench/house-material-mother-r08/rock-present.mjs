import { mossUniforms, patchMossShader } from './moss-layer.mjs';
import { patchRockShadow } from './rock/soft-shadow.mjs';
import { fetchSource } from './rock/source-patch.mjs';
import { prepareStudentRuntime } from './rock/student-runtime.mjs';
import { patchWetShadow } from './rock/wet-shadow.mjs';

const knownCases = new Set(['wet', 'iq', 'volcanic', 'analytic', '05', '06', '07', '08', '09', '10']);
const studyCases = new Set(['05', '06', '07', '08', '09', '10']);
const sizes = Object.freeze({ D0: [640, 360, 2], D1: [960, 540, 2], '2K': [2560, 1440, 1], '4K': [3840, 2160, 1] });
const contexts = new WeakMap();

function qualitySpec(tier) {
  if (!Object.hasOwn(sizes, tier)) throw Error(`未知观察精度 ${tier}`);
  const [width, height, samples] = sizes[tier];
  return { width, height, samples };
}

function transformShader(source, file) {
  if (file === 'post.frag') return source;
  const canonical = source.replaceAll('\r\n', '\n');
  const shader = file === 'wet-studio.frag' ? patchWetShadow(canonical) : patchRockShadow(canonical, file);
  return patchMossShader(shader, file);
}

function presentationUniforms(configuration) {
  return {
    ...mossUniforms(configuration.overlays),
    uKaopuShadowOnly: Number(configuration.shadowOnly)
  };
}

function insetScript(doc, code) {
  const script = doc.createElement('script');
  script.textContent = code.replace(/<\/script/gi, '<\\/script');
  return script;
}

async function studentDocument(pageURL, study, shadowOnly, initialQuality, restoreState) {
  const doc = new DOMParser().parseFromString(await fetchSource(pageURL), 'text/html');
  const base = doc.createElement('base');
  base.href = pageURL.href;
  doc.head.prepend(base);
  doc.documentElement.dataset.kaopuRockR08 = 'student';
  const controllers = Array.from(doc.querySelectorAll('script[src]')).filter(script => {
    return new URL(script.getAttribute('src'), pageURL).pathname.endsWith(study ? '/study.js' : '/studio.js');
  });
  if (controllers.length !== 1) throw Error('找不到现行岩石工作室的运行模块');

  const controller = controllers[0];
  const controllerURL = new URL(controller.getAttribute('src'), pageURL);
  const code = prepareStudentRuntime(await fetchSource(controllerURL), controllerURL, study);
  const { width, samples } = qualitySpec(initialQuality);
  const { uKaopuMossAmount, uKaopuGlowAmount } = mossUniforms(restoreState?.overlays);
  const settings = {
    shadowOnly: restoreState?.shadowOnly ?? shadowOnly,
    overlays: { mossAmount: uKaopuMossAmount, glowAmount: uKaopuGlowAmount },
    initialQuality: { width, samples }, restoreState
  };
  base.after(insetScript(doc, `
    window.KAOPU_R08_SURFACE = ${JSON.stringify(settings)};
    window.addEventListener('webglcontextlost', event => {
      if (event.target.id === 'canvas') window.KAOPU_R08_CONTEXT_LOST = true;
    }, true);
    window.addEventListener('error', event => {
      if (event.target instanceof HTMLScriptElement) {
        window.KAOPU_R08_BOOT_ERROR = '岩石函数依赖未载入 · ' + new URL(event.target.src).pathname;
      } else if (event.message) window.KAOPU_R08_BOOT_ERROR = event.message;
    }, true);
    window.addEventListener('unhandledrejection', event => {
      window.KAOPU_R08_BOOT_ERROR ??= event.reason?.message || String(event.reason);
    });
  `));
  controller.replaceWith(insetScript(doc, code));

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
  doc.querySelectorAll('script[src$="viewer-bridge.js"]').forEach(script => script.remove());
  return `<!doctype html>\n${doc.documentElement.outerHTML}`;
}

function capturePresentation(api, frame, caseId) {
  const state = api?.getState();
  if (!state || state.active !== caseId) return null;
  const configuration = frame.contentWindow.KAOPU_R08_SURFACE;
  return {
    caseId, material: state.states[caseId], camera: state.cameras[caseId], rig: state.rig,
    overlays: { ...configuration.overlays }, shadowOnly: configuration.shadowOnly
  };
}

function attachPresentation(api, frame, canvas, student, detachLoss, caseId) {
  contexts.set(api, canvas);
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

  const configuration = frame.contentWindow.KAOPU_R08_SURFACE;
  api.capturePresentation = () => capturePresentation(api, frame, caseId);
  api.getOverlays = () => ({ ...configuration.overlays });
  api.setOverlays = values => {
    const { uKaopuMossAmount, uKaopuGlowAmount } = mossUniforms({ ...configuration.overlays, ...values });
    configuration.overlays = { mossAmount: uKaopuMossAmount, glowAmount: uKaopuGlowAmount };
    api.draw();
    return api.getOverlays();
  };
  api.setShadowOnly = enabled => {
    configuration.shadowOnly = Boolean(enabled);
    api.draw();
  };
  return api;
}

export async function installRockPresentation(frame, {
  caseId, student = true, onDocument, onLost, restoreState, shadowOnly = true,
  initialQuality = 'D1', sourceRoot = new URL('../', import.meta.url)
} = {}) {
  if (!knownCases.has(caseId)) throw Error(`未知岩石案例 ${caseId}`);
  const study = studyCases.has(caseId);
  const pageURL = new URL(study ? 'study-r01/index.html' : 'anchors-r16.html', sourceRoot);
  pageURL.searchParams.set('case', caseId);
  if (pageURL.origin !== location.origin) throw Error('岩石函数应由工作台同源页面提供');

  const snapshot = restoreState?.caseId === caseId ? restoreState : null;
  if (student) {
    window.KAOPU_R08_ROCK_SHADER ??= Object.freeze({ source: transformShader, uniforms: presentationUniforms });
    const documentSource = await studentDocument(pageURL, study, shadowOnly, initialQuality, snapshot);
    if (!frame.isConnected) throw new DOMException('岩石视窗已切换', 'AbortError');
    frame.srcdoc = documentSource;
  } else {
    frame.src = pageURL.href;
  }

  let watchedCanvas, api, lossReported = false;
  const reportLoss = event => {
    event?.preventDefault();
    if (!frame.isConnected || lossReported) return;
    lossReported = true;
    const saved = student ? capturePresentation(api, frame, caseId) || snapshot : null;
    onLost?.('图形上下文中断', saved);
  };
  const detachLoss = () => watchedCanvas?.removeEventListener('webglcontextlost', reportLoss);
  const deadline = performance.now() + 30000;
  try {
    while (performance.now() < deadline) {
      if (!frame.isConnected) throw new DOMException('岩石视窗已切换', 'AbortError');
      const doc = frame.contentDocument;
      const expected = student ? doc?.documentElement?.dataset.kaopuRockR08 === 'student' : doc?.URL === pageURL.href;
      const canvas = expected && doc.getElementById('canvas');
      if (canvas && doc.readyState !== 'loading') {
        if (!watchedCanvas) {
          watchedCanvas = canvas;
          canvas.addEventListener('webglcontextlost', reportLoss);
          onDocument?.(frame);
        }
        const child = frame.contentWindow;
        api = study ? child.KAOPU_STUDIES : child.KAOPU_STUDIO;
        if (student && child.KAOPU_R08_CONTEXT_LOST) reportLoss();
        if (lossReported) throw new DOMException('岩石图形上下文中断', onLost ? 'AbortError' : 'InvalidStateError');
        const warning = doc.getElementById('error');
        if (warning && !warning.hidden && warning.textContent.trim()) throw Error(warning.textContent.trim());
        if (api?.ready && api.packet()?.case === caseId) return attachPresentation(api, frame, canvas, student, detachLoss, caseId);
        if (student && child.KAOPU_R08_BOOT_ERROR) throw Error(child.KAOPU_R08_BOOT_ERROR);
      }
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw Error('岩石实时画面未能载入');
  } catch (error) {
    detachLoss();
    throw error;
  }
}

export function setRockQuality(api, tier) {
  const { width, height, samples } = qualitySpec(tier);
  const canvas = contexts.get(api);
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
      api.setQuality({ width, samples });
      if (!reached()) throw Error(`岩石未达到 ${width} × ${height}`);
    } catch (error) {
      if (!gl.isContextLost()) {
        try { api.setQuality(before); } catch { /* Preserve the original rendering error. */ }
      }
      throw error;
    }
  }
  canvas.ownerDocument.getElementById('resolution').value = width;
  canvas.ownerDocument.getElementById('samples').value = samples;
  return { width, height, samples: samples * samples };
}
