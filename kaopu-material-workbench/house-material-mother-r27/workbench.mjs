import {installRockPresentation, setRockAspect, setRockQuality} from './rock-present.mjs';
import {normalizeWaterFilm, WATER_FILM_PARAMETERS} from './water-film.mjs';
import {plantControls,plantKinds,plantLayers,plantProfile} from './rock/plant-shoots.mjs';
import {lichenDefaults} from './lichen-layer.mjs';
import {frameForPrecision} from './lab-resolution.mjs';

const rocks = new Map([
  ['wet','01 湿石'], ['iq','02 IQ 岩石'], ['volcanic','03 火山岩'], ['analytic','04 解析石头'],
  ['05','05 云状石灰'], ['06','06 脏污混合'], ['07','07 晶格矿物'], ['08','08 层理岩'],
  ['09','09 磨损高光练习'], ['10','10 方向风化'], ['moss','11 覆苔岩 · MOSS'],
]);
const $ = id => document.getElementById(id);
const faceRatio = {wet:.93,iq:1.23,volcanic:1.22,analytic:1.51};
const MOSS_REFERENCE = 'moss-reference';
const COVER_KEYS = ['plantCoverage','variants','soloKind','distributionSeed','yellowMix','mossGrowth','mossWind'];
const isShader = id => id && id !== 'moss' && id !== 'chain' && id !== MOSS_REFERENCE;
const fixedControls = ['precision','resetView','zoomIn','zoomOut','openMore'];
const recoveryCooldown = 30000;
const graphicsStartupPhases = new Set(['context','geometry','program','vertex','fragment','link','framebuffer','draw']);
const startingOverlays = {
  wet:{...plantControls,mossWind:.43,legacyFine:.4},
  iq:{...plantControls,mossWind:.48,yellowMix:.28,legacyFine:.4},
  volcanic:{...plantControls,mossWind:.40,legacyFine:.4},
  '06':{fiberAmount:.91,fiberLength:.73,glowCount:5},
};
let current, lastPlantCover, lastPlantKind=0;

function button(text, action) {
  const node = document.createElement('button');
  node.type = 'button';
  node.className = 'action';
  node.textContent = text;
  node.onclick = action;
  return node;
}

function pressed(node, value) {
  node.setAttribute('aria-pressed', String(value));
}

function slider(name, min, max, value, change, step = .01) {
  const label = document.createElement('label');
  const input = document.createElement('input');
  const output = document.createElement('output');
  input.type = 'range';
  Object.assign(input,{min,max,step,value});
  const decimals = String(step).split('.')[1]?.length ?? 0;
  output.value = Number(value).toFixed(decimals);
  input.oninput = () => {
    const selected = Number(input.value);
    output.value = selected.toFixed(decimals);
    change(selected);
  };
  label.append(name, input, output);
  return label;
}

for (const [id, name] of rocks) {
  if (id !== 'moss') $('case-picker').add(new Option(name,id));
}

function populateGallery() {
  const gallery = $('cards');
  if (gallery.childElementCount) return;
  for (const [id, name] of rocks) {
    const source = id === 'moss' ? './moss-preview.webp' : `../thumbnails/${id}.png`;
    gallery.append(caseCard(id,name,source));
  }
  $('lab-cards').append(
    caseCard('chain','张力铁链 · TENSION','./chain-preview.webp'),
    caseCard(MOSS_REFERENCE,'石上苔草 · MOSS 原作','./moss-reference-preview.webp','R17 试做取景'),
    caseCard('moss-paint','苔藓手绘 · 05 Moss','./paint-study.webp'),
    caseCard('moss-study','岩面苔草 · 多种混植','./plant-study-preview.webp',undefined,'wet'),
  );
}

function caseCard(id, name, source, imageNote, destination=id) {
  const card = button('', () => {
    if(destination==='moss-paint') location.assign('./moss-paint/index.html');
    else open(destination,true);
  });
  card.className = 'card';
  card.dataset.case = id;
  const img = new Image(552,423);
  img.src = source;
  img.alt = '';
  img.decoding = 'async';
  const caption = document.createElement('span');
  caption.textContent = name;
  card.append(img,caption);
  if (imageNote) {
    const note = document.createElement('small');
    note.className = 'image-note';
    note.textContent = imageNote;
    card.append(note);
  }
  return card;
}

function addFrame(panel, title, source) {
  const iframe = document.createElement('iframe');
  iframe.title = title;
  if (source) iframe.src = source;
  panel.querySelector('iframe')?.remove();
  panel.append(iframe);
  return iframe;
}

function presentShader(frame, id) {
  const doc = frame.contentDocument;
  if (!doc?.head) return;
  const frameBackground = id === 'wet' ? '#494d50' : '#282d2e';
  frame.style.background = frameBackground || '#282d2e';
  const style = doc.createElement('style');
  style.dataset.motherPresentation = 'r13';
  style.textContent = `
    html,body{width:100%!important;height:100%!important;overflow:hidden!important;margin:0!important;background:${frame.style.background}!important}
    main{margin:0!important;padding:0!important;width:100%!important;max-width:none!important;height:100%!important}
    header,nav,.sceneBar,.sceneFoot,#renderInfo,#controlRoom,#sources,#error{display:none!important}
    #viewport{display:block!important;position:absolute!important;inset:0!important;width:100%!important;height:100%!important;aspect-ratio:auto!important;transform:none!important;border:0!important;border-radius:0!important;margin:0!important;overflow:hidden!important}
    #viewport canvas{display:block!important;width:100%!important;height:100%!important;max-width:none!important}
  `;
  doc.head.querySelector('[data-mother-presentation]')?.remove();
  doc.head.append(style);
}

let pixelRefresh;
function queueDisplayRefresh() {
  clearTimeout(pixelRefresh);
  pixelRefresh = setTimeout(() => {
    const scene = current;
    if (scene?.phase !== 'ready') return;
    if (isShader(scene.id) && scene.frame.clientHeight) {
      try {setRockAspect(scene.api, scene.frame.clientWidth / scene.frame.clientHeight,displayTarget(scene.frame));}
      catch (error) {scene.notice = error.message;}
    } else if(scene.width===0) {
      try {scene.api.setPrecision('display');}
      catch(error) {scene.notice=error.message;}
    }
    describe(scene);
  },160);
}
function displayTarget(frame) {
  return frameForPrecision('display',frame.clientWidth,frame.clientHeight);
}
// A monitor change can leave the CSS box at exactly the same size.
let lastPixelRatio=devicePixelRatio;
function detectPixelRatio() {
  if(document.hidden||devicePixelRatio===lastPixelRatio) return;
  lastPixelRatio=devicePixelRatio;
  queueDisplayRefresh();
}
addEventListener('resize',detectPixelRatio);
document.addEventListener('visibilitychange',detectPixelRatio);
setInterval(detectPixelRatio,400);
const resizeObserver=new ResizeObserver(queueDisplayRefresh);
resizeObserver.observe($('stage'));
resizeObserver.observe($('student'));

function showStatus(message) {
  $('status').textContent = message;
  $('status').title = message;
}

function nativeClick(frame, id) {
  frame?.contentDocument.getElementById(id)?.click();
}

function resetRock(scene) {
  nativeClick(scene.frame,'cameraReset');
  const {clientWidth,clientHeight} = scene.frame;
  const stageAspect = clientWidth / Math.max(1,clientHeight);
  const fit = Math.min(1,stageAspect / (faceRatio[scene.id] || 1.23));
  const initial = {wet:.91,analytic:.87,volcanic:.68}[scene.id] ?? 1;
  const zoom = initial * Math.max(.35,fit);
  if (zoom !== 1) scene.api.setCamera({zoom});
}

function actualPixels(scene) {
  if (scene.phase !== 'ready') return [];
  const uniform = isShader(scene.id) && scene.api?.packet()?.uniforms?.iResolution;
  if (uniform) return Array.from(uniform).slice(0,2);
  const canvas = scene.frame?.contentDocument.querySelector('canvas');
  return canvas ? [canvas.width,canvas.height] : [];
}

function describe(scene) {
  if (scene !== current || scene.phase !== 'ready') return;
  const [w,h] = actualPixels(scene);
  const pixels = w && h ? `${w} × ${h} 实绘` : '函数场景已加载';
  const backend = scene.api.backend === 'WebGL2' ? ' · WebGL 兼容' : '';
  const effects = scene.api.getEffectsStatus?.();
  const vegetation = scene.api.getPlantStatus?.();
  const message = vegetation?.error || (vegetation?.preparing ? '正在计算岩面植株的落点' : '') ||
    effects?.error || (effects?.pending ? '岩石已就绪，正在准备表面效果' : '') ||
    (scene.materialPending ? '正在编译湿石的新材质设置' : scene.notice);
  const notice = message ? `${message} · ` : '';
  showStatus(`${notice}${pixels}${backend}`);
}

function precisionMode(width) {
  return width===0 ? 'display' : width === 3840 ? '4K' : width === 2560 ? '2K' : 'D1';
}

function changePrecision(scene, width) {
  if (isShader(scene.id)) {
    setRockQuality(scene.api, precisionMode(width));
  } else {
    const output = scene.api.setPrecision(width === 960 ? 'native' : precisionMode(width));
    if (width !== 960 && !output.exact) {
      scene.api.setPrecision(scene.width === 960 ? 'native' : precisionMode(scene.width));
      throw Error('当前图形设备未达到所选精度');
    }
  }
  scene.width = width;
  scene.notice = '';
  requestAnimationFrame(() => describe(scene));
}

function setInteractive(ready) {
  for (const id of fixedControls) $(id).disabled = !ready;
}

function detachStudent(scene, lost = false) {
  const {frame,api} = scene;
  clearInterval(scene.lichenTimer);
  scene.lichenTimer=undefined;
  scene.frame = scene.api = undefined;
  scene.materialPending = false;
  if (!lost) {
    api?.disposePresentation?.();
    if (!api && isShader(scene.id)) frame?.contentWindow?.KAOPU_R13_DISPOSE_BOOT?.();
    if (scene.id === 'moss') frame?.contentWindow.moss?.dispose?.();
    if (scene.id === 'chain') frame?.contentWindow.tension?.dispose?.();
  }
  frame?.remove();
}

function clearControls() {
  $('quick').replaceChildren();
  $('plantDock').replaceChildren();
  $('plantDock').hidden = true;
  $('surfaceDock').replaceChildren();
  $('surfaceDock').hidden=true;
  $('lichenAdvanced').replaceChildren();
  $('lichenOptions').hidden=true;
  $('filmAdvanced').replaceChildren();
  $('filmOptions').hidden = true;
  $('fxAdvanced').replaceChildren();
  $('fine').replaceChildren();
  if ($('more').open) $('more').close();
  setInteractive(false);
}

function clearScene() {
  if (current) {
    clearTimeout(current.recoveryTimer);
    detachStudent(current);
  }
  current = undefined;
  $('retry').hidden = true;
  clearControls();
}

function routeTo(id) {
  const url = new URL(location.href);
  url.searchParams.delete('lab');
  if (id) url.searchParams.set('case',id);
  else url.searchParams.delete('case');
  url.searchParams.delete('compare');
  history.pushState({},'',url);
}

function waitForLab(scene, frame, apiName) {
  return new Promise((resolve,reject) => {
    const deadline = performance.now() + 50000;
    const timer = setInterval(() => {
      if (scene !== current || frame !== scene.frame) {clearInterval(timer);resolve(null);return;}
      const window = frame.contentWindow;
      const api = window?.[apiName];
      if (api) {clearInterval(timer);resolve(api);return;}
      const failure = window?.kaopuLabStartupError;
      if (failure) {clearInterval(timer);reject(Error(String(failure)));return;}
      if (performance.now() < deadline) return;
      clearInterval(timer);
      reject(Error('三维场景加载超时。请确认浏览器启用了硬件加速和 WebGPU。'));
    },75);
  });
}

function open(id, push = false) {
  lastPlantCover = currentCover() ?? lastPlantCover;
  if (id === '11') id = 'moss';
  if (!rocks.has(id) && id !== 'chain' && id !== MOSS_REFERENCE) id = null;
  clearScene();
  if (push) routeTo(id);
  document.body.dataset.view = id ? 'inspect' : 'home';
  $('mast').hidden = Boolean(id);
  $('home').hidden = Boolean(id);
  $('inspect').hidden = !id;
  $('moss-source').hidden = id !== MOSS_REFERENCE;
  $('precision').hidden = id === MOSS_REFERENCE;
  for (const key of ['resetView','zoomIn','zoomOut','openMore']) $(key).hidden = id === MOSS_REFERENCE;
  if (!id) {populateGallery();return;}
  scrollTo(0,0);
  if (id === MOSS_REFERENCE) {
    const title = '石上苔草 · MOSS 原作';
    const frame = addFrame($('student'), title, $('moss-source').href);
    frame.allow = 'fullscreen';
    current = {id, title, frame, phase:'reference'};
    $('caseTitle').textContent = title;
    $('caseTitle').hidden = false;
    $('case-picker').hidden = true;
    showStatus('Yuri Artiukh · Codevember 2026');
    return;
  }
  const title = rocks.get(id) || '张力铁链 · TENSION';
  const scene = current = {id,title,cover:plantProfile(id) ? lastPlantCover : undefined,width:0,mossAmount:0,glowAmount:0,attempt:0,retryAfter:0,phase:'loading',compatibility:false};
  $('caseTitle').textContent = title;
  $('caseTitle').hidden = isShader(id);
  $('case-picker').hidden = !isShader(id);
  if (isShader(id)) $('case-picker').value = id;
  $('precision').value = '0';
  $('precision').options[1].textContent = isShader(id) ? 'D1 · 960' : '旧默认精度';
  $('notes').textContent = '';
  showStatus('函数场景加载中…');
  loadStudent(scene);
}

async function loadStudent(scene) {
  const {id,title,snapshot} = scene;
  const recovering = scene.phase === 'recovering';
  const attempt = ++scene.attempt;
  const isCurrent = () => scene === current && attempt === scene.attempt;
  let frame;
  try {
    if (isShader(id)) {
      frame = scene.frame = addFrame($('student'), `${title} · 函数场景`);
      frame.style.visibility = 'hidden';
      const api = await installRockPresentation(frame,{
        caseId:id, aspect:frame.clientWidth / Math.max(1,frame.clientHeight), restoreState:snapshot,
        initialQuality:precisionMode(scene.width),displaySize:displayTarget(frame),
        overlays:{...startingOverlays[id],...scene.cover},
        compatibility:scene.compatibility,
        onDocument:documentFrame => presentShader(documentFrame,id),
        onLost:(reason,saved) => handleLoss(scene,frame,saved),
        onProgress:phase => {
          if (!isCurrent() || recovering || !graphicsStartupPhases.has(phase)) return;
          showStatus(phase === 'link' ? '正在编译实时着色器…' : '正在准备实时首帧…');
        },
      });
      if (!isCurrent()) {api.disposePresentation?.();return;}
      scene.api = api;
      for (const event of ['kaopu-effects-link','kaopu-plant-state']) {
        frame.contentWindow.addEventListener(event, () => {
          if (scene === current && scene.frame === frame) describe(scene);
        });
      }
      if (id === 'wet') frame.contentWindow.addEventListener('kaopu-wet-link', event => {
        if (scene !== current || scene.frame !== frame) return;
        scene.materialPending = event.detail.pending;
        if (event.detail.error) scene.notice = event.detail.error;
        else if (!scene.materialPending) scene.notice = '';
        describe(scene);
      });
      presentShader(frame,id);
      if (!snapshot) resetRock(scene);
      shaderControls(scene);
    } else {
      const path = id === 'moss' ? 'moss-student' : 'chain-student';
      frame = scene.frame = addFrame($('student'), `${title} · 函数场景`, `./${path}/index.html?embedded=1`);
      frame.style.visibility = 'hidden';
      frame.addEventListener('load', () => {
        if (!isCurrent()) return;
        frame.contentWindow.addEventListener('kaopu-render-lost', event => {
          handleLoss(scene,frame,event.detail.snapshot);
        },{once:true});
        const loss = frame.contentWindow.kaopuRenderLoss;
        if (loss) handleLoss(scene,frame,loss.snapshot);
      }, {once:true});
      const api = await waitForLab(scene,frame,id === 'moss' ? 'mossStudent' : 'kaopuTension');
      if (!isCurrent() || !api) return;
      scene.api = api;
      if (snapshot) api.restorePresentation(snapshot);
      try {api.setPrecision(scene.width===0?'display':'native');}
      catch(error) {scene.notice=error.message;scene.width=960;$('precision').value='960';}
      if (id === 'moss') {
        api.setAutoOrbit(false);
        mossControls(scene);
      } else chainControls(scene);
    }
    scene.phase = 'ready';
    frame.style.visibility = '';
    scene.snapshot = undefined;
    if (recovering) scene.retryAfter = performance.now() + recoveryCooldown;
    scene.notice = scene.notice || (scene.compatibility ? '实时画面已恢复 · 兼容渲染' : recovering ? `画面已恢复到${isShader(id) ? ' D1' : '原始精度'}` : '');
    setInteractive(true);
    queueDisplayRefresh();
    copyMaterialControls(scene);
    describe(scene);
  } catch (error) {
    if (!isCurrent() || error.name === 'AbortError') return;
    const graphics = isShader(id) && (error.graphics ?? frame?.contentWindow?.KAOPU_R13_RENDER_DIAGNOSTICS);
    if (graphicsStartupPhases.has(graphics?.phase) && !scene.compatibility) {
      scene.snapshot = scene.api?.capturePresentation?.() ?? scene.snapshot;
      scene.compatibility = true;
      detachStudent(scene);
      clearControls();
      restartStudent(scene,'首帧图形处理失败，正在自动切换兼容渲染…');
      return;
    }
    showFallback(scene,`${recovering ? '三维恢复失败' : '三维加载失败'} · ${error.message}`);
  }
}

function showFallback(scene, message) {
  detachStudent(scene);
  scene.phase = 'fallback';
  clearControls();
  $('retry').hidden = false;
  showStatus(`${message} · 可重试三维`);
}

function restartStudent(scene, message = '图形上下文中断，正在恢复当前案例…') {
  scene.phase = 'recovering';
  scene.retryAfter = performance.now() + recoveryCooldown;
  scene.width = 960;
  $('precision').value = '960';
  $('retry').hidden = true;
  showStatus(message);
  scene.recoveryTimer = setTimeout(() => {
    if (scene === current) loadStudent(scene);
  },250);
}

function handleLoss(scene, frame, snapshot) {
  if (scene !== current || frame !== scene.frame) return;
  const retryAvailable = scene.phase !== 'recovering' && performance.now() >= scene.retryAfter;
  if (isShader(scene.id) && scene.phase === 'loading') scene.compatibility = true;
  scene.snapshot = snapshot ?? scene.api?.capturePresentation?.() ?? scene.snapshot;
  scene.attempt++;
  detachStudent(scene,true);
  clearControls();
  if (!retryAvailable) {
    showFallback(scene,'图形上下文再次中断');
    return;
  }
  restartStudent(scene);
}

function addRotation(scene, toggle, initial = false) {
  scene.rotating = initial;
  const rotate = button('', () => {
    toggle(!scene.rotating);
    update(!scene.rotating);
  });
  const update = running => {
    scene.rotating = running;
    rotate.textContent = scene.rotating ? '暂停旋转' : '播放旋转';
    pressed(rotate, scene.rotating);
  };
  update(initial);
  $('quick').append(rotate);
  return update;
}

function addWaterFilmControls(scene, read, write) {
  const hasLeaves = scene.id !== 'chain';
  let values = normalizeWaterFilm(read());
  const saved = {rockFilm: .55, leafFilm: hasLeaves ? .36 : 0};
  const active = () => values.rockFilm > 0 || (hasLeaves && values.leafFilm > 0);
  const toggle = button('水膜', () => {
    if (active()) {
      saved.rockFilm = values.rockFilm;
      saved.leafFilm = values.leafFilm;
      apply({rockFilm:0,leafFilm:0});
    } else apply({...saved});
    build();
  });
  const apply = patch => {
    write(patch);
    values = normalizeWaterFilm(read());
    scene.film = values;
    pressed(toggle,active());
  };
  const build = () => {
    const controls = [];
    for (const [key,{label,min,max,step}] of Object.entries(WATER_FILM_PARAMETERS)) {
      if (key === 'leafFilm' && !hasLeaves) continue;
      controls.push(slider(label,min,max,values[key],value => apply({[key]:value}),step));
    }
    $('filmAdvanced').replaceChildren(...controls);
  };
  build();
  scene.film = values;
  pressed(toggle,active());
  $('filmOptions').hidden = false;
  $('quick').append(toggle);
}

function shaderControls(scene) {
  const updateRotation = addRotation(scene, running => scene.api.setRunning(running),scene.api.getState().running);
  scene.frame.contentDocument.querySelector('canvas').addEventListener('pointerdown', () => {
    updateRotation(scene.api.getState().running);
  });
  const shapes = document.createElement('select');
  shapes.setAttribute('aria-label','岩石形状');
  for (const [index,name] of ['种子基形','斜肩岩','扁脊岩'].entries()) shapes.add(new Option(name,String(index)));
  shapes.value = String(scene.api.getShapeVariant());
  shapes.onchange = () => scene.api.setShapeVariant(Number(shapes.value));
  $('quick').append(shapes);

  const values = {fiberAmount:.78,fiberLength:.52,paleAmount:0,glowCount:7,glowSpeed:.5,glowRange:.5,...scene.api.getOverlays()};
  const levels = {mossAmount:values.mossAmount || .67,glowAmount:values.glowAmount || (scene.id === '06' ? .48 : .62)};
  const changed = (key,value) => {
    values[key] = value;
    scene.api.setOverlays({[key]:value});
    scene.mossAmount = values.mossAmount;
    scene.glowAmount = values.glowAmount;
    scene.paleAmount = values.paleAmount;
    pressed(moss,values.mossAmount > 0);
    pressed(glow,values.glowAmount > 0);
  };
  const toggle = key => {
    if (values[key] > 0) {levels[key] = values[key];changed(key,0);}
    else changed(key,levels[key]);
    buildOptions();
  };
  const moss = button('苔毛', () => toggle('mossAmount'));
  moss.dataset.mossToggle = '';
  const glow = button('荧光', () => toggle('glowAmount'));
  glow.dataset.glowControl = '';
  const buildOptions = () => {
    $('fxAdvanced').replaceChildren(...[
      ['mossAmount',plantProfile(scene.id)?'旧苔毛覆盖':'苔层覆盖'],['fiberAmount','苔毛密度'],['fiberLength','苔毛高度'],['legacyFine','旧苔毛细度'],['paleAmount','浅色附着层'],
      ['glowCount','荧光数量',7,1],['glowAmount','荧光亮度'],['glowSpeed','绕行速度'],['glowRange','近处补光范围'],
    ].map(([key,label,max=1,step=.01]) => slider(label,0,max,values[key],value => changed(key,value),step)));
    if (plantProfile(scene.id)) {
      const settings = scene.api.getOverlays();
      const adjust = key => value => scene.api.setOverlays({[key]:value});
      $('fxAdvanced').prepend(
        slider('绿苔叶细度',0,1,settings.greenFineness,adjust('greenFineness')),
        slider('生长速度',.25,2,settings.growthRate,adjust('growthRate'),.05),
      );
    }
  };
  scene.mossAmount = values.mossAmount;
  scene.glowAmount = values.glowAmount;
  scene.paleAmount = values.paleAmount;
  pressed(moss,values.mossAmount > 0);
  pressed(glow,values.glowAmount > 0);
  if (!plantProfile(scene.id)) $('quick').append(moss);
  $('quick').append(glow);
  addWaterFilmControls(scene,() => scene.api.getOverlays(),patch => scene.api.setOverlays(patch));
  buildOptions();
  $('notes').textContent = `岩形种子 ${scene.api.getGeometrySeed()}。荧光点只给附近岩面补光。`;
  if (plantProfile(scene.id)) {
    addMossGrowthControls(scene);
    attachLichenControls(scene,()=>scene.api.getOverlays().lichen,patch=>scene.api.setOverlays({lichen:patch}).lichen);
    $('notes').textContent = '覆盖量管自动铺种，拉到 0 可从空白岩面开始手绘。点小图选种，切到手绘后拖动，重复上色会加厚。按 X 切换橡皮擦，按住空格拖动转动，Ctrl 拖动改半径。手绘随当前石形保留到离开页面，大小、高度、用量和生长进度同样有效。四种草在向上的露岩处落根，株叶可从朝上调到向两边散开。灰白分枝是植株，贴石地衣有独立的蔓延和厚度。';
  }
}

function addMossGrowthControls(scene) {
  const api = scene.api;
  const growthState = api.getOverlays();
  const progress = slider('生长进度',0,100,Math.round(growthState.mossGrowth * 100),value => {
    renderProgress(api.setOverlays({mossGrowth:value / 100,growthPlaying:false}));
  },1);
  const progressInput = progress.querySelector('input');
  const progressOutput = progress.querySelector('output');
  const wind = slider('风摆强度',0,100,Math.round(growthState.mossWind * 100),
    value => api.setOverlays({mossWind:value / 100}),1);
  const play = button('', () => {
    const {mossGrowth,growthPlaying} = api.getOverlays();
    const patch = {growthPlaying:!growthPlaying};
    if (mossGrowth >= 1) patch.mossGrowth = 0;
    renderProgress(api.setOverlays(patch));
  });

  function renderProgress({mossGrowth,growthPlaying}) {
    const percent = String(Math.round(mossGrowth * 100));
    progressInput.value = progressOutput.value = percent;
    play.textContent = growthPlaying ? '暂停生长' : mossGrowth >= 1 ? '从头生长' : '播放生长';
    pressed(play,growthPlaying);
  }

  renderProgress(growthState);
  api.observeGrowth(renderProgress);
  const percent = (label,key) => slider(label,0,100,Math.round(growthState[key]*100),
    value => api.setOverlays({[key]:value/100}),1);
  $('surfaceDock').append(percent('覆盖量','plantCoverage'),percent('黄草混生','yellowMix'),play,progress,wind);
  addPlantKinds(scene);
}

function addPlantKinds(scene) {
  const dock = $('plantDock');
  const kinds = document.createElement('div');
  kinds.id = 'plantKinds';
  const controls = document.createElement('div');
  controls.id = 'plantKindControls';
  const detail = document.createElement('div');
  detail.id = 'plantLayerControls';
  const api = scene.api;
  let selected = lastPlantKind, editLayer=-1, mixedBrush=false;
  const brush=api.getPlantBrush();
  const tools = document.createElement('div');
  tools.className='brush-tools';
  tools.setAttribute('role','group');
  tools.setAttribute('aria-label','岩面笔刷');
  const rotation=button('转动',()=>brush.configure({tool:'view'}));
  rotation.title='拖动旋转，滚轮推拉';
  const paint=button('手绘',()=>brush.configure({tool:'paint',kind:mixedBrush?-1:selected}));
  paint.title='拖动上苔，重复涂抹加厚。按住空格拖动可转动岩石';
  const eraser=button('橡皮擦',()=>brush.configure({tool:brush.info().tool==='erase'?'paint':'erase'}));
  const eraserImage=document.createElement('span');
  eraserImage.className='eraser-image';
  eraserImage.setAttribute('aria-hidden','true');
  eraser.prepend(eraserImage);
  eraser.title='拖动擦去手绘和自动铺种的部分。按 X 切换，或手绘时按住 Shift 临时擦除';
  const radius=slider('笔刷半径',6,50,brush.info().radius,value=>brush.configure({radius:value}),1);
  radius.title='以石头平均半径的百分比计，也可按住 Ctrl 左右拖动';
  const reference=document.createElement('a');
  reference.textContent='05 Moss 手绘';
  reference.className='brush-link';
  reference.href='./moss-paint/index.html';
  reference.title='进入原场景，点左上角返回工作台';
  tools.append(rotation,paint,eraser,radius);
  let settings = api.getOverlays();
  let variants = settings.variants;
  const apply = patch => {
    settings = api.setOverlays(patch);
    variants = settings.variants;
    indicate();
  };
  const write = variants => apply({variants});
  function kindCard(name,index,action) {
    const card=button('',action);
    card.classList.add('kind');
    const preview=document.createElement('span');
    preview.className='kind-photo';
    preview.setAttribute('aria-hidden','true');
    if(index<=5) {
      preview.classList.add('swatch');
      preview.style.backgroundPositionX=((index===0?5:index-1)*100/6)+'%';
    } else {
      const magnification=index<11?1.50:index===14?1.34:1.42;
      const total=(plantKinds.length+1)*magnification;
      preview.style.backgroundSize=(100*total)+'% '+(62.5*magnification)+'%';
      preview.style.backgroundPositionX=(100*((index+.5)*magnification-.5)/(total-1))+'%';
    }
    const label=document.createElement('span');
    label.className='kind-name';
    label.textContent=name;
    card.append(preview,label);
    return card;
  }
  function brushKind() {
    const next=mixedBrush?-1:selected;
    brush.configure({kind:next,tool:brush.info().tool==='erase'?'paint':brush.info().tool});
  }
  const mix = kindCard('混种',0,() => {
    mixedBrush=true;
    if(settings.soloKind>=0) apply({soloKind:-1});
    else if(brush.info().tool==='view') write(variants.map((kind,index) => ({...kind,amount:plantKinds[index].amount})));
    brushKind();
    editKind();indicate();
  });
  mix.title = '手绘时使用五种混合笔刷。转动模式下返回混种，再点可恢复默认用量';
  const options = plantKinds.map(({name},index) => kindCard(name,index+1,() => {
    selected=lastPlantKind=index;
    mixedBrush=false;brushKind();
    editLayer=-1;
    if(settings.soloKind>=0) apply({soloKind:selected});
    editKind();
    indicate();
  }));
  function indicate() {
    options.forEach((option,index) => {
      const active = settings.amounts[index] > 0;
      option.dataset.active = String(active);
      option.title = active ? '已参与覆盖' : '用量为 0';
      pressed(option,index === selected && !mixedBrush);
    });
    pressed(mix,mixedBrush && settings.soloKind<0);
    const mode=brush.info().tool;
    pressed(paint,mode==='paint');pressed(eraser,mode==='erase');pressed(rotation,mode==='view');
    mix.title=mode==='view'?'返回混种，再点恢复原始用量':'五种笔刷按岩面朝向和落笔速度混合';
  }
  function editKind() {
    const name = plantKinds[selected].name;
    const current = variants[selected];
    const layerNames = plantLayers;
    if (editLayer >= current.tiers) editLayer=-1;
    const sliders = [['用量','amount'],['大小','size'],['高度','height']].map(([title,key]) => {
      const layer = key === 'amount' ? -1 : editLayer;
      const source = layer < 0 ? current : current.layerSpecs[layer];
      const label = name+(layer < 0 ? '' : layerNames[layer])+title;
      return slider(label,0,100,Math.round(source[key]*100),value => {
        write(variants.map((kind,index) => {
          if (index !== selected) return kind;
          if (layer < 0) return {...kind,[key]:value/100};
          const layerSpecs=kind.layerSpecs.map((spec,i)=>i===layer ? {...spec,[key]:value/100} : spec);
          return {...kind,layerSpecs};
        }));
      },1);
    });
    const update = patch => write(variants.map((kind,index) => index===selected ? {...kind,...patch} : kind));
    const tiers = slider(name+'层数',1,plantLayers.length,current.tiers,value=>update({tiers:value}),1);
    tiers.querySelector('input').addEventListener('change',editKind);
    const target = document.createElement('select');
    target.setAttribute('aria-label',name+'调整范围');
    target.add(new Option('调整体',-1));
    layerNames.slice(0,current.tiers).forEach((label,index)=>target.add(new Option('调'+label,index)));
    target.value = editLayer;
    target.hidden = current.tiers < 2;
    target.onchange = () => {editLayer=Number(target.value);editKind();};
    const solo = button(settings.soloKind>=0?'返回混种':'只看此种',() => {
      mixedBrush=false;
      brushKind();
      apply({soloKind:settings.soloKind>=0?-1:selected});
      editKind();
    });
    pressed(solo,settings.soloKind>=0);
    solo.classList.add('button-text');
    const extra = [];
    if(plantKinds[selected].grass) {
      const direction=slider(name+'生长方向',0,100,Math.round(current.direction*100),
        value=>update({direction:value/100}),1);
      direction.title='左端朝上，右端向两边散开';
      extra.push(direction);
    }
    if(plantKinds[selected].ash) {
      extra.push(slider(name+'色差',0,100,Math.round(current.tone*100),value=>update({tone:value/100}),1));
    }
    const scatter = button('重新随机分布',() => {
      const offset=crypto.getRandomValues(new Uint32Array(1))[0]%524287+1;
      apply({distributionSeed:(settings.distributionSeed+offset)>>>0});
    });
    controls.replaceChildren(...sliders,solo);
    detail.replaceChildren(tools,tiers,target,...extra,scatter,reference);
  }
  kinds.append(...options.slice(0,5),mix,...options.slice(5));
  brush.observe(state=>{
    radius.querySelector('input').value=radius.querySelector('output').value=state.radius;
    if(state.tool!=='view' && api.getState().running)api.setRunning(false);
    indicate();
  });
  dock.append(kinds,controls,detail);
  editKind();
  indicate();
  dock.hidden = false;
}

function attachLichenControls(scene,read,write) {
  let state=read();
  let last=state.progress||lichenDefaults.progress;
  const percentage=(label,key)=>slider(label,0,100,Math.round(state[key]*100),value=>{
    if(key==='progress') stop();
    apply({[key]:value/100});
  },1);
  const progress=percentage('地衣蔓延','progress');
  const toggle=button('地衣',()=>{
    stop();
    if(state.progress>0) {
      last=state.progress;
      apply({progress:0});
    } else apply({progress:last});
  });
  const play=button('地衣从头长',()=>{
    if(scene.lichenTimer) {stop();return;}
    apply({progress:0});
    const start=performance.now();
    scene.lichenTimer=setInterval(()=>{
      if(scene!==current||!scene.api) {stop();return;}
      apply({progress:Math.min(1,(performance.now()-start)/43000)});
      if(state.progress>=1) stop();
    },110);
    sync();
  });
  function sync() {
    const value=String(Math.round(state.progress*100));
    progress.querySelector('input').value=progress.querySelector('output').value=value;
    pressed(toggle,state.progress>0);
    play.textContent=scene.lichenTimer?'暂停地衣':'地衣从头长';
    pressed(play,Boolean(scene.lichenTimer));
  }
  function apply(patch) {state=write({...state,...patch});sync();}
  function stop() {
    clearInterval(scene.lichenTimer);
    scene.lichenTimer=undefined;
    sync();
  }
  sync();
  $('surfaceDock').hidden=false;
  $('surfaceDock').append(toggle,progress,play);
  $('lichenOptions').hidden=false;
  $('lichenAdvanced').append(percentage('地衣嫩黄','warmth'),percentage('地衣细度','fineness'));
  if (isShader(scene.id)) $('surfaceDock').append(percentage('地衣厚度','thickness'));
}

function copyMaterialControls(scene) {
  if (!isShader(scene?.id) || !scene.api || !$('more').open) return;
  const doc = scene.frame.contentDocument;
  const room = doc.getElementById('controlRoom');
  if (!room) return;
  $('fine').replaceChildren();
  const reset = doc.getElementById('resetMaterial');
  if (reset) $('fine').append(button('恢复材质默认',() => {reset.click();copyMaterialControls(scene);}));
  for (const native of room.querySelectorAll('button[data-tab],button[data-page]')) {
    const tab = button(native.textContent.trim(), () => {
      native.click();
      copyMaterialControls(scene);
    });
    pressed(tab,native.getAttribute('aria-selected') === 'true' || native.getAttribute('aria-pressed') === 'true');
    $('fine').append(tab);
  }
  for (const native of room.querySelectorAll('input[type=range],input[type=color],input[type=checkbox],select')) {
    if (native.closest('[hidden]') || ['resolution','samples'].includes(native.id) || native.disabled) continue;
    const label = document.createElement('label');
    const nativeLabel = native.closest('label');
    const name = nativeLabel?.querySelector('span')?.textContent || nativeLabel?.firstChild?.textContent || native.getAttribute('aria-label') || native.name || native.id;
    if (!name.trim()) continue;
    const input = native.cloneNode(true);
    input.removeAttribute('id');
    input.value = native.value;
    if (native.type === 'checkbox') input.checked = native.checked;
    const update = event => {
      native.value = input.value;
      if (native.type === 'checkbox') native.checked = input.checked;
      native.dispatchEvent(new scene.frame.contentWindow.Event(event.type,{bubbles:true}));
      scene.api.draw();
    };
    input.addEventListener('input',update);
    input.addEventListener('change',update);
    label.append(name.trim(),input);
    $('fine').append(label);
  }
}

function mossControls(scene) {
  const api = scene.api;
  const garden = scene.frame.contentWindow.moss;
  const lighting = api.getLighting();
  const startingLight = Number(lighting.fireflyBrightness);
  const state = api.capturePresentation();
  addRotation(scene, running => {
    api.setAutoOrbit(running);
    if (running) garden?.pause?.(false);
  },api.getAutoOrbit?.() ?? garden?.settings?.autoOrbit ?? false);
  const spot = document.createElement('select');
  spot.setAttribute('aria-label','覆苔岩观察位置');
  spot.add(new Option('全部覆苔岩',''));
  for (let index = 0; index < api.rockCount; index++) {
    spot.add(new Option(index ? `伴生覆苔岩 ${index}` : '主覆苔岩',String(index)));
  }
  spot.value = String(api.getFocusRock?.() ?? '');
  spot.onchange = () => api.focusRock(spot.value === '' ? null : Number(spot.value));
  $('quick').append(spot);
  if (api.setBreeze) {
    $('quick').append(slider('苔草风摆',0,1.5,api.getBreeze(),value => api.setBreeze(value)));
  }
  addWaterFilmControls(scene,() => api.getWaterFilm(),patch => api.setWaterFilm(patch));
  $('fxAdvanced').append(
    slider('苔层密度',0,1,state.density,value => api.setDensity(value)),
    slider('荧光补光',0,3,startingLight,value => api.setLighting({fireflyBrightness:value,fireflyLighting:value > 0})),
  );
  if (api.getMossCoat) {
    const coat = api.getMossCoat();
    for (const [key,label] of [['coverage','苔层覆盖'],['height','苔毛高度'],['paleAmount','浅色附着层']]) {
      $('fxAdvanced').append(slider(label,0,1,coat[key],value => {
        api.setMossCoat({[key]:value});
        scene.coat = api.getMossCoat();
      }));
    }
    scene.coat = coat;
  }
  if (api.getLightCapacity) {
    $('fxAdvanced').append(slider('荧光数量',0,api.getLightCapacity(),api.getLightCount(),value => api.setLightCount(value),1));
  }
  const material = api.getMaterial();
  for (const [key,label,min,max] of [
    ['mossWetness','苔面湿润',0,1],['stoneWetness','石面湿润',0,1],['pigmentGain','色素',.55,1.45],
    ['roughnessGain','粗糙度',.45,1.45],['coatGain','叶片原生反射',0,2],
  ]) $('fine').append(slider(label,min,max,material[key],value => api.setMaterial({[key]:value})));
  if(api.getLichen) attachLichenControls(scene,api.getLichen,api.setLichen);
  $('notes').textContent = '地衣、绿色苔绒和萤光补光可独立观察。';
}

function chainControls(scene) {
  const api = scene.api;
  const state = api.inspect();
  const select = document.createElement('select');
  select.setAttribute('aria-label','岩石组');
  api.getScenes().forEach((entry,index) => {
    const name = entry.title || entry.label || entry.name || `第 ${index + 1} 组`;
    select.add(new Option(name,String(index)));
  });
  select.value = String(state.scene.index);
  select.onchange = () => api.selectScene(Number(select.value));
  const orbit = button('绕看', () => setInteraction('orbit'));
  const pull = button('拉链', () => setInteraction('pull'));
  const setInteraction = mode => {
    api.setInteraction(mode);
    pressed(orbit,mode === 'orbit');
    pressed(pull,mode === 'pull');
  };
  setInteraction(state.interaction);
  const hold = button('按住拉链');
  hold.onpointerdown = event => {
    event.preventDefault();
    hold.setPointerCapture(event.pointerId);
    api.setPull(true);
  };
  for (const event of ['pointerup','pointercancel','lostpointercapture']) hold.addEventListener(event,() => api.setPull(false));
  hold.onkeydown = event => {if (event.code === 'Space' || event.code === 'Enter') api.setPull(true);};
  hold.onkeyup = () => api.setPull(false);
  hold.onblur = () => api.setPull(false);
  addRotation(scene, running => api.setRotate(running),state.rotating);
  $('quick').append(select,orbit,pull,hold);
  addWaterFilmControls(scene,() => api.getWaterFilm(),patch => api.setWaterFilm(patch));
  const material = api.materialState();
  for (const [key,label,min,max] of [
    ['rust','锈蚀',0,1],['relief','链面起伏',0,2],['steelRoughness','钢面粗糙度',.14,.76],
    ['rustTone','锈色',0,1],['mountAge','固定件做旧',-.25,.50],
  ]) $('fine').append(slider(label,min,max,material[key],value => api.setMaterial({[key]:value})));
  $('notes').textContent = '绕看模式拖动画面。拉链模式下拖动链节，松手后观察回弹。';
}

function cameraAction(action) {
  const scene = current;
  if (!scene?.api) return;
  if (isShader(scene.id)) {
    if (action === 'reset') resetRock(scene);
    else nativeClick(scene.frame,action);
    scene.api.draw();
  } else if (scene.id === 'chain') {
    if (action === 'reset') scene.api.resetView();
    else scene.api.zoom(action === 'zoomIn' ? 1/1.16 : 1.16);
  } else {
    if (action === 'reset') scene.api.resetView();
    else scene.api.zoom(action === 'zoomIn' ? 1/1.16 : 1.16);
  }
}

$('back').onclick = () => open(null,true);
function currentCover() {
  const overlay = current?.api?.getOverlays?.();
  return overlay && Object.fromEntries(COVER_KEYS.map(key => [key,overlay[key]]));
}
$('case-picker').onchange = event => open(event.target.value,true);
$('retry').onclick = () => {if (current?.phase === 'fallback') restartStudent(current,'正在重新启动三维…');};
$('resetView').onclick = () => cameraAction('reset');
for (const action of ['zoomIn','zoomOut']) $(action).onclick = () => cameraAction(action);
$('openMore').onclick = () => {
  if ($('more').open) $('more').close();
  else {
    $('more').show();
    $('openMore').setAttribute('aria-expanded','true');
    copyMaterialControls(current);
  }
};
$('closeMore').onclick = () => $('more').close();
$('more').onclose = () => $('openMore').setAttribute('aria-expanded','false');
addEventListener('keydown',event => {if (event.key === 'Escape' && $('more').open) $('more').close();});
$('precision').onchange = event => {
  if (!current?.api) return;
  const scene = current;
  try {changePrecision(scene,Number(event.target.value));}
  catch (error) {
    if (scene.phase !== 'ready') return;
    event.target.value = scene.width;
    scene.notice = error.message;
    describe(scene);
  }
};

function fromLocation() {
  const query = new URLSearchParams(location.search);
  open(query.get('case') || query.get('lab'));
}
fetch(new URL('./edition-size.json',import.meta.url))
  .then(response => {
    if (!response.ok) throw Error('文件体积 unavailable');
    return response.json();
  })
  .then(({entryBytes,totalBytes,fileCount}) => {
    const label = '入口 '+(entryBytes/1000).toFixed(1)+' KB · 本版 '+(totalBytes/1000).toFixed(1)+' KB';
    for (const id of ['bundle-size','home-size']) {
      $(id).textContent=label;
      $(id).title='本版 '+fileCount+' 个发布文件的原始字节。共享资源和网络压缩另计。';
      $(id).hidden=false;
    }
  })
  .catch(() => {});
addEventListener('popstate',fromLocation);
fromLocation();

window.KAOPU_MATERIAL_MOTHER_R27 = {
  getState() {
    return current && {
      case:current.id, plantCover:currentCover(), ready:current.phase === 'ready',
      recovering:current.phase === 'recovering', fallback:current.phase === 'fallback',
      compatibility:current.compatibility, geometrySeed:current.api?.getGeometrySeed?.(),
      dimensions:actualPixels(current), moss:current.mossAmount, pale:current.paleAmount, glow:current.glowAmount,
      film:current.film, coat:current.coat, effects:current.api?.getEffectsStatus?.(),
      mossGrowth:current.api?.getOverlays?.().mossGrowth, mossWind:current.api?.getOverlays?.().mossWind,
      plants:current.api?.getPlantStatus?.(),
      lichen:current.api?.getLichen?.()??current.api?.getOverlays?.()?.lichen,
    };
  },
};
