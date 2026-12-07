import { mossUniforms, patchMossShader } from './moss-layer.mjs';
import { patchShapeVariant } from './rock/shape-variant.mjs';
import { specializeRockShape } from './rock/shader-specialization.mjs';
import { caseSeed,geometryUniforms,rockCases } from './rock/rock-cases.mjs';
import { studentShell } from './rock/student-shell.mjs';
import { specializeWetDefault } from './rock/wet-shadow.mjs';
import { patchWaterFilm } from './rock/water-film-glsl.mjs';
import { normalizeWaterFilm, waterFilmUniforms } from './water-film.mjs';
import { createRockPrograms, resolveRockSource } from './rock/runtime/programs.mjs';
import { replaceOnce } from './rock/source-patch.mjs';
import {plantSamplerSource,patchPlantDepth,bindPlantUniforms} from './rock/plant-surface.mjs';
import {normalizePlants,plantProfile} from './rock/plant-shoots.mjs';
import {createPlantLayer} from './rock/plant-render.mjs';
import {normalizeLichen,lichenUniform} from './lichen-layer.mjs';

export {caseSeed};
const runtimeRoot=new URL('./rock/runtime/',import.meta.url);
const runtimeFiles=new Set(['studio.js','study.js','studio-defaults.js','study-defaults.js','post.frag',...Object.values(rockCases).map(record=>record.kernel)]);
const sizes = Object.freeze({ display: [0,0,1], D0: [640, 360, 2], D1: [960, 540, 2], '2K': [2560, 1440, 1], '4K': [3840, 2160, 1] });
const contexts = new WeakMap();
const fetched = new Map();
const rawShaders = new Map();
const effectsShaders = new Map();
const pendingFrames = new WeakMap();
const overlayDefaults = {mossAmount:0,paleAmount:0,fiberAmount:.78,fiberLength:.52,glowAmount:0,glowSpeed:.5,glowRange:.5,glowCount:7,fxTime:0,mossGrowth:1,mossWind:0,legacyFine:0};

function qualitySpec(tier) {
  if (!Object.hasOwn(sizes, tier)) throw Error(`未知观察精度 ${tier}`);
  const [width, height, samples] = sizes[tier];
  return { width, height, samples };
}

function normalizeAspect(aspect) {
  return Number.isFinite(aspect) && aspect > 0 ? aspect : 16 / 9;
}

function frameSize(nominalWidth, aspect, compatibility = false, displaySize) {
  if (nominalWidth===0&&displaySize) return [displaySize.width,displaySize.height];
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
  if(!url.href.startsWith(runtimeRoot.href)||!runtimeFiles.has(url.pathname.slice(runtimeRoot.pathname.length)))throw Error('岩石工作台只读取本版本函数文件');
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
  const surface = patchWaterFilm(source,file);
  rawShaders.set(file,surface);
  return patchPlantDepth(patchShapeVariant(surface,file),file);
}

function activeShader(file, sources, configuration, {wetState, bare=false, lessonMode} = {}) {
  if (file === 'post.frag') return file;
  let name = file;
  if (!bare && effectsActive(configuration.overlays)) {
    const glowOnly=configuration.overlays.mossAmount<=0 && configuration.overlays.paleAmount<=0;
    name = `${file}?effects${glowOnly?':glow':''}`;
    const key=name;
    sources[key] ??= () => {
      if (!effectsShaders.has(key)) {
        let source=patchMossShader(rawShaders.get(file),file);
        if (glowOnly) {
          source=source.replace('uniform float uKaopuMossAmount;','const float uKaopuMossAmount=0.;')
            .replace('uniform float uKaopuPaleAmount;','const float uKaopuPaleAmount=0.;');
        }
        effectsShaders.set(key,patchPlantDepth(patchShapeVariant(source,file),file));
      }
      return effectsShaders.get(key);
    };
  }
  if (file === 'wet-studio.frag' && configuration.shadowOnly
      && wetState?.crack === 0 && wetState.moss === 0 && wetState.lichen === 0 && wetState.view === 0) {
    const input = name, profile = `${name}:wet-default`;
    sources[profile] ??= () => specializeWetDefault(resolveRockSource(sources,input));
    name = profile;
  }
  if (file === 'iq-study.frag' && lessonMode === 2) {
    // 06's recipe is fixed by its case identity. Keep its first frame free
    // from driver compilation of five unrelated material formulas.
    const input = name, profile = `${name}:recipe-2`;
    sources[profile] ??= () => replaceOnce(resolveRockSource(sources,input),'uniform int uLessonMode;',
      'const int uLessonMode=2;', '06 岩石材质');
    name = profile;
  }
  if (!configuration.compatibility) return name;
  const preset = configuration.shapeVariant;
  const specializedName = `${name}:${preset}`;
  sources[specializedName] ??= () => specializeRockShape(resolveRockSource(sources,name),preset);
  return specializedName;
}

function normalizedOverlays(values) {
  const merged = {...overlayDefaults,...values};
  const uniforms = mossUniforms(merged);
  return {
    ...Object.fromEntries(Object.entries(overlayDefaults).map(([key,value]) => {
      const uniform = `uKaopu${key[0].toUpperCase()}${key.slice(1)}`;
      return [key,uniforms[uniform] ?? value];
    })),
    ...normalizeWaterFilm(merged),
    ...normalizePlants(merged),
    lichen:normalizeLichen(merged.lichen),
    growthRate: Number.isFinite(merged.growthRate) ? Math.min(2,Math.max(.25,merged.growthRate)) : 1,
    growthPlaying: merged.growthPlaying === true,
  };
}

function glowActive(overlays) {
  return overlays.glowAmount > 0 && overlays.glowCount > 0;
}

function effectsActive(overlays) {
  return overlays.mossAmount > 0 || overlays.paleAmount > 0 || glowActive(overlays);
}

function advance(configuration, seconds) {
  const overlays = configuration.overlays;
  const dt = Math.max(0,Math.min(seconds,.14));
  const vegetation=(plantProfile(configuration.caseId)&&(overlays.greenMoss>0||overlays.yellowGrass>0))||overlays.mossAmount>0;
  const moving = glowActive(overlays) || (vegetation && overlays.mossGrowth > 0 && overlays.mossWind > 0);
  if (moving) overlays.fxTime += dt;
  if (!overlays.growthPlaying) return moving;
  const previous = Math.round(overlays.mossGrowth * 100);
  overlays.mossGrowth = Math.min(1,overlays.mossGrowth + dt * overlays.growthRate / 32);
  if (overlays.mossGrowth === 1) overlays.growthPlaying = false;
  if (!overlays.growthPlaying || Math.round(overlays.mossGrowth * 100) !== previous) configuration.onGrowth?.(overlays);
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

function frameQueued(gl,configuration,nominalWidth,plants=false) {
  if (nominalWidth > 0 && nominalWidth < 2560 && !effectsActive(configuration.overlays) && !plants) return;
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
    ...waterFilmUniforms(configuration.overlays),
    uKaopuLichen:lichenUniform(configuration.overlays.lichen),
    uKaopuLichenThickness:configuration.overlays.lichen.thickness,
    uKaopuPlantSeed:configuration.overlays.distributionSeed,
    uKaopuLessonCellRange: 1,
    ...geometryUniforms(rockCases[configuration.caseId],configuration.shapeVariant),
    uKaopuShadowOnly: Number(configuration.shadowOnly),
    uKaopuShapeVariant: configuration.shapeVariant,
  };
}

function insetScript(doc, code) {
  const script = doc.createElement('script');
  script.textContent = code.replace(/<\/script/gi, '<\\/script');
  return script;
}

async function studentDocument(pageURL, record, {shadowOnly,initialQuality,restoreState,aspect,shapeVariant,compatibility,overlays,displaySize}) {
  const prefix=record.study?'study':'studio';
  const assets=[prefix+'.js',prefix+'-defaults.js',record.kernel,'post.frag'];
  const [code,defaults]=await Promise.all(assets.map(file=>cachedText(new URL(file,runtimeRoot))));
  const doc=new DOMParser().parseFromString(studentShell(record.study),'text/html');
  const base=doc.createElement('base');
  base.href=pageURL.href;
  doc.head.prepend(base);
  doc.documentElement.dataset.kaopuRockR13='student';
  const {width,samples}=qualitySpec(initialQuality);
  const settings={
    caseId:record.id,shadowOnly:restoreState?.shadowOnly??shadowOnly,
    overlays:normalizedOverlays({...overlays,...restoreState?.overlays}),
    initialQuality:{width,samples},restoreState,aspect:normalizeAspect(aspect),displaySize,
    shapeVariant:restoreState?.shapeVariant??shapeVariant,compatibility,
    powerPreference:compatibility?'low-power':'high-performance',
  };
  const boot='window.KAOPU_R13_SURFACE='+JSON.stringify(settings)+';\n'+
    "window.addEventListener('webglcontextlost',event=>{if(event.target.id==='canvas')window.KAOPU_R13_CONTEXT_LOST=true;},true);\n"+
    "window.addEventListener('error',event=>{if(event.message)window.KAOPU_R13_BOOT_ERROR=event.message;},true);\n"+
    "window.addEventListener('unhandledrejection',event=>{window.KAOPU_R13_BOOT_ERROR??=event.reason?.message||String(event.reason);});";
  base.after(insetScript(doc,boot));
  doc.body.append(insetScript(doc,defaults),insetScript(doc,code));
  return '<!doctype html>\n'+doc.documentElement.outerHTML;
}

function capturePresentation(api, frame, caseId) {
  const state = api?.getState();
  if (!state || state.active !== caseId) return null;
  const configuration = frame.contentWindow.KAOPU_R13_SURFACE;
  return {
    caseId, geometrySeed:caseSeed(caseId), material: state.states[caseId], camera: state.cameras[caseId], rig: state.rig,
    overlays: { ...configuration.overlays }, shadowOnly: configuration.shadowOnly,shapeVariant:configuration.shapeVariant,
  };
}

function attachPresentation(api, frame, canvas, detachLoss, caseId) {
  const configuration = frame.contentWindow.KAOPU_R13_SURFACE;
  contexts.set(api,{canvas,configuration});
  api.disposePresentation = () => {
    if (!contexts.delete(api)) return;
    detachLoss();
    frame.contentWindow?.KAOPU_R13_DISPOSE_BOOT?.();
  };
  if (!api.setRunning) {
    api.setRunning = playing => {
      if (Boolean(playing) !== api.getState().running) frame.contentDocument.getElementById('rotate').click();
    };
  }

  api.getGeometrySeed = () => caseSeed(caseId);
  api.capturePresentation = () => capturePresentation(api, frame, caseId);
  api.getOverlays = () => ({ ...configuration.overlays });
  api.observeGrowth = observer => { configuration.onGrowth = observer; };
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

export async function installRockPresentation(frame,{
  caseId,onDocument,onLost,onProgress,restoreState,shadowOnly=true,compatibility=false,
  initialQuality='display',aspect=16/9,shapeVariant=1,overlays,displaySize,
}={}){
  const record=rockCases[caseId];
  displaySize??={width:Math.max(1,Math.round(frame.clientWidth*devicePixelRatio)),height:Math.max(1,Math.round(frame.clientHeight*devicePixelRatio))};
  if(!record)throw Error('未知岩石案例 '+caseId);
  const pageURL=new URL(record.study?'study.js':'studio.js',runtimeRoot);
  pageURL.searchParams.set('case',caseId);
  const snapshot=restoreState?.caseId===caseId?restoreState:null;
  window.KAOPU_R13_ROCK_SHADER??=Object.freeze({
    source:transformShader,read:cachedText,uniforms:presentationUniforms,
    activeShader,createRockPrograms,frameSize,advance,animationReady,frameQueued,
    plantProfile,plantSamplerSource,createPlantLayer,bindPlantUniforms,
    frameInterval:nominal=>nominal>=3840?110:nominal>=2560?72:40,
  });
  const documentSource=await studentDocument(pageURL,record,{shadowOnly,initialQuality,restoreState:snapshot,aspect,shapeVariant,compatibility,overlays,displaySize});
  if(!frame.isConnected)throw new DOMException('岩石视窗已切换','AbortError');
  frame.srcdoc=documentSource;

  let watchedCanvas, api, diagnostics, progressPhase, lossReported = false;
  const reportLoss = event => {
    event?.preventDefault();
    if (!frame.isConnected || lossReported) return;
    lossReported = true;
    const saved = capturePresentation(api, frame, caseId) || snapshot;
    onLost?.('图形上下文中断', saved);
  };
  const detachLoss = () => watchedCanvas?.removeEventListener('webglcontextlost', reportLoss);
  const readyStarted = performance.now();
  try {
    for (;;) {
      if (!frame.isConnected) throw new DOMException('岩石视窗已切换', 'AbortError');
      const doc = frame.contentDocument;
      const expected = doc?.documentElement?.dataset.kaopuRockR13 === 'student';
      const canvas = expected && doc.getElementById('canvas');
      if (canvas) {
        if (!watchedCanvas) {
          watchedCanvas = canvas;
          canvas.addEventListener('webglcontextlost', reportLoss);
          onDocument?.(frame);
        }
        const child = frame.contentWindow;
        api = record.study ? child.KAOPU_STUDIES : child.KAOPU_STUDIO;
        diagnostics = child.KAOPU_R13_RENDER_DIAGNOSTICS;
        if (child.KAOPU_R13_CONTEXT_LOST) reportLoss();
        if (lossReported) throw new DOMException('岩石图形上下文中断', onLost ? 'AbortError' : 'InvalidStateError');
        const warning = doc.getElementById('error');
        if (warning && !warning.hidden && warning.textContent.trim()) {
          throw Object.assign(Error(warning.textContent.trim()),{graphics:diagnostics});
        }
        if (api?.ready && api.packet()?.case === caseId) return attachPresentation(api, frame, canvas, detachLoss, caseId);
        if (child.KAOPU_R13_BOOT_ERROR) throw Error(child.KAOPU_R13_BOOT_ERROR);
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
  const [width,height] = frameSize(nominalWidth,session?.configuration?.aspect,session?.configuration?.compatibility,session?.configuration?.displaySize);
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

export function setRockAspect(api,aspect,displaySize) {
  const configuration = contexts.get(api)?.configuration;
  if (!configuration) return;
  const before = configuration.aspect;
  const previousSize=configuration.displaySize;
  configuration.aspect = normalizeAspect(aspect);
  configuration.displaySize=displaySize??previousSize;
  const {width,samples} = api.getState().quality;
  try {return applyFrameSize(api,width,samples);}
  catch (error) {
    configuration.aspect = before;
    configuration.displaySize=previousSize;
    const gl = contexts.get(api)?.canvas.getContext('webgl2');
    if (gl && !gl.isContextLost()) {
      try {applyFrameSize(api,width,samples);} catch { /* Keep the original resize error. */ }
    }
    throw error;
  }
}
