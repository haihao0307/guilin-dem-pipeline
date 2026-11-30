import {installRockPresentation, setRockAspect, setRockQuality} from './rock-present.mjs';

const rocks = new Map([
  ['wet','01 湿石'], ['iq','02 IQ 岩石'], ['volcanic','03 火山岩'], ['analytic','04 解析石头'],
  ['05','05 云状石灰'], ['06','06 脏污混合'], ['07','07 晶格矿物'], ['08','08 层理岩'],
  ['09','09 磨损高光练习'], ['10','10 方向风化'], ['moss','11 覆苔岩 · MOSS'],
]);
const originalChain = 'https://mrdoob.github.io/codevember-2026/14/';
const rockCredit = {
  wet:'Alexander Alekseev（TDM） · Wet Stone · CC BY-NC-SA 3.0',
  iq:'Inigo Quilez · CC BY-NC-SA 3.0',
  volcanic:'Inigo Quilez · Sphere FBM · MIT',
  analytic:'Inigo Quilez · Analytic Normals 3D · MIT',
};
const $ = id => document.getElementById(id);
const faceRatio = {wet:.93,iq:1.23,volcanic:1.22,analytic:1.51};
const referenceColor = {wet:'#e9e9e9',iq:'#151618',volcanic:'#191815',analytic:'#000'};
const isShader = id => id && id !== 'moss' && id !== 'chain';
const fixedControls = ['precision','resetView','zoomIn','zoomOut','openMore'];
const recoveryCooldown = 30000;
const graphicsStartupPhases = new Set(['context','geometry','program','vertex','fragment','link','framebuffer','draw']);
let current;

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
  output.value = Number(value).toFixed(2);
  input.oninput = () => {
    const selected = Number(input.value);
    output.value = selected.toFixed(2);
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
    const card = button('', () => open(id, true));
    card.className = 'card';
    card.dataset.case = id;
    const img = new Image(552, 423);
    img.src = id === 'moss' ? './moss-preview.webp' : `../thumbnails/${id}.png`;
    img.alt = '';
    img.decoding = 'async';
    const caption = document.createElement('span');
    caption.textContent = name;
    card.append(img, caption);
    gallery.append(card);
  }
}

function addFrame(panel, title, source) {
  const iframe = document.createElement('iframe');
  iframe.title = title;
  if (source) iframe.src = source;
  panel.querySelector('iframe')?.remove();
  panel.append(iframe);
  return iframe;
}

function presentShader(frame, id, teacher) {
  const doc = frame.contentDocument;
  if (!doc?.head) return;
  const frameBackground = teacher ? referenceColor[id] : id === 'wet' ? '#494d50' : '#282d2e';
  frame.style.background = frameBackground || '#282d2e';
  const style = doc.createElement('style');
  style.dataset.motherPresentation = 'r12';
  const fit = teacher
    ? 'left:50%!important;top:50%!important;width:var(--r12-film,100%)!important;height:auto!important;aspect-ratio:16/9!important;transform:translate(-50%,-50%)!important'
    : 'inset:0!important;width:100%!important;height:100%!important;aspect-ratio:auto!important;transform:none!important';
  style.textContent = `
    html,body{width:100%!important;height:100%!important;overflow:hidden!important;margin:0!important;background:${frame.style.background}!important}
    main{margin:0!important;padding:0!important;width:100%!important;max-width:none!important;height:100%!important}
    header,nav,.sceneBar,.sceneFoot,#renderInfo,#controlRoom,#sources,#referenceNote,#teacherCompare,#comparisonBadge,#legacyParameterNotice,#error{display:none!important}
    #viewport{display:block!important;position:absolute!important;${fit};border:0!important;border-radius:0!important;margin:0!important;overflow:hidden!important}
    #viewport canvas{display:block!important;width:100%!important;height:100%!important;max-width:none!important}
  `;
  doc.head.querySelector('[data-mother-presentation]')?.remove();
  doc.head.append(style);
  if (teacher) {
    frame.dataset.rock = id;
    sizeFilm(frame);
  }
}

function sizeFilm(frame) {
  if (!frame?.dataset.rock || !frame.isConnected) return;
  const {clientWidth:w,clientHeight:h} = frame;
  if (!w || !h) return;
  const safe = faceRatio[frame.dataset.rock] || 1.23;
  const coverWidth = Math.max(w, h * 16 / 9);
  const safeWidth = w / safe * 16 / 9;
  frame.contentDocument.documentElement.style.setProperty('--r12-film', `${Math.round(Math.min(coverWidth,safeWidth))}px`);
}

let pixelRefresh;
const resizeObserver = new ResizeObserver(() => {
  sizeFilm(current?.teacherFrame);
  clearTimeout(pixelRefresh);
  pixelRefresh = setTimeout(() => {
    const scene = current;
    if (scene?.phase !== 'ready') return;
    if (isShader(scene.id) && scene.frame.clientHeight) {
      try {setRockAspect(scene.api, scene.frame.clientWidth / scene.frame.clientHeight);}
      catch (error) {scene.notice = error.message;}
    }
    describe(scene);
  },160);
});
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
  const zoom = (scene.id === 'analytic' ? .87 : 1) * Math.max(.35,fit);
  if (zoom < 1) scene.api.setCamera({zoom});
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
  const stack = matchMedia('(max-width:670px)').matches;
  const compareLabel = stack ? '上方老师原作 · 下方学生函数' : '左侧老师原作 · 右侧学生函数';
  const source = scene.compare ? `${compareLabel} · ` : '';
  const backend = scene.api.backend === 'WebGL2' ? ' · WebGL 兼容' : '';
  const message = scene.materialPending ? '正在编译湿石的新材质设置' : scene.notice;
  const notice = message ? `${message} · ` : '';
  showStatus(`${notice}${source}${pixels}${backend}`);
}

function precisionMode(width) {
  return width === 3840 ? '4K' : width === 2560 ? '2K' : 'D1';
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
  for (const id of [...fixedControls,'comparison']) $(id).disabled = !ready;
}

function detachStudent(scene, lost = false) {
  const {frame,api} = scene;
  scene.frame = scene.api = undefined;
  scene.materialPending = false;
  if (!lost) {
    api?.disposePresentation?.();
    if (!api && isShader(scene.id)) frame?.contentWindow?.KAOPU_R12_DISPOSE_BOOT?.();
    if (scene.id === 'moss') frame?.contentWindow.moss?.dispose?.();
    if (scene.id === 'chain') frame?.contentWindow.tension?.dispose?.();
  }
  frame?.remove();
}

function clearControls() {
  $('quick').replaceChildren();
  $('fxAdvanced').replaceChildren();
  $('fine').replaceChildren();
  if ($('more').open) $('more').close();
  setInteractive(false);
}

function clearScene() {
  if (current) {
    clearTimeout(current.recoveryTimer);
    closeComparison(current);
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
  if (id === '11') id = 'moss';
  if (!rocks.has(id) && id !== 'chain') id = null;
  clearScene();
  if (push) routeTo(id);
  document.body.dataset.view = id ? 'inspect' : 'home';
  $('mast').hidden = Boolean(id);
  $('home').hidden = Boolean(id);
  $('inspect').hidden = !id;
  if (!id) {populateGallery();return;}
  scrollTo(0,0);
  const title = rocks.get(id) || '张力铁链 · TENSION';
  const scene = current = {id,title,width:960,compare:false,mossAmount:0,glowAmount:0,attempt:0,retryAfter:0,phase:'loading',compatibility:false};
  $('caseTitle').textContent = title;
  $('caseTitle').hidden = isShader(id);
  $('case-picker').hidden = !isShader(id);
  if (isShader(id)) $('case-picker').value = id;
  $('comparison').hidden = id === 'moss';
  $('comparison').textContent = '老师对照';
  pressed($('comparison'), false);
  $('precision').value = '960';
  $('precision').options[0].textContent = isShader(id) ? 'D1 · 960' : '原始精度';
  $('notes').textContent = '';
  $('source').hidden = true;
  showStatus('学生函数加载中…');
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
      frame = scene.frame = addFrame($('student'), `${title} · 学生函数`);
      frame.style.visibility = 'hidden';
      const api = await installRockPresentation(frame,{
        caseId:id, aspect:frame.clientWidth / Math.max(1,frame.clientHeight), restoreState:snapshot,
        compatibility:scene.compatibility,
        onDocument:documentFrame => presentShader(documentFrame,id,false),
        onLost:(reason,saved) => handleLoss(scene,frame,saved),
        onProgress:phase => {
          if (!isCurrent() || recovering || !graphicsStartupPhases.has(phase)) return;
          showStatus(phase === 'link' ? '正在编译实时着色器…' : '正在准备实时首帧…');
        },
      });
      if (!isCurrent()) {api.disposePresentation?.();return;}
      scene.api = api;
      if (id === 'wet') frame.contentWindow.addEventListener('kaopu-wet-link', event => {
        if (scene !== current || scene.frame !== frame) return;
        scene.materialPending = event.detail.pending;
        if (event.detail.error) scene.notice = event.detail.error;
        else if (!scene.materialPending) scene.notice = '';
        describe(scene);
      });
      presentShader(frame,id,false);
      if (!snapshot) resetRock(scene);
      if (!snapshot && ['iq','volcanic'].includes(id)) {
        frame.style.visibility = '';
        showStatus('正在生成苔毛和荧光…');
        await new Promise(resolve => setTimeout(resolve,40));
        if (!isCurrent()) return;
        api.setOverlays({mossAmount:.67,glowAmount:.62});
      }
      shaderControls(scene);
    } else {
      const path = id === 'moss' ? 'moss-student' : 'chain-student';
      frame = scene.frame = addFrame($('student'), `${title} · 学生函数`, `./${path}/index.html?embedded=1`);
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
      if (id === 'moss') {
        api.setAutoOrbit(false);
        mossControls(scene);
      } else chainControls(scene);
    }
    scene.phase = 'ready';
    frame.style.visibility = '';
    scene.snapshot = undefined;
    if (recovering) scene.retryAfter = performance.now() + recoveryCooldown;
    scene.notice = scene.compatibility ? '实时画面已恢复 · 兼容渲染' : recovering ? `画面已恢复到${isShader(id) ? ' D1' : '原始精度'}` : '';
    setInteractive(true);
    copyMaterialControls(scene);
    describe(scene);
  } catch (error) {
    if (!isCurrent() || error.name === 'AbortError') return;
    const graphics = isShader(id) && (error.graphics ?? frame?.contentWindow?.KAOPU_R12_RENDER_DIAGNOSTICS);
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
  closeComparison(scene);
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

function shaderControls(scene) {
  const updateRotation = addRotation(scene, running => scene.api.setRunning(running),scene.api.getState().running);
  scene.frame.contentDocument.querySelector('canvas').addEventListener('pointerdown', () => {
    updateRotation(scene.api.getState().running);
  });
  const shapes = document.createElement('select');
  shapes.setAttribute('aria-label','岩石形状');
  for (const [index,name] of ['原始石形','斜肩岩','扁脊岩'].entries()) shapes.add(new Option(name,String(index)));
  shapes.value = String(scene.api.getShapeVariant());
  shapes.onchange = () => scene.api.setShapeVariant(Number(shapes.value));
  $('quick').append(shapes);

  const values = {fiberAmount:.78,fiberLength:.52,glowSpeed:.5,glowRange:.5,...scene.api.getOverlays()};
  const levels = {mossAmount:values.mossAmount || .67,glowAmount:values.glowAmount || .62};
  const changed = (key,value) => {
    values[key] = value;
    scene.api.setOverlays({[key]:value});
    scene.mossAmount = values.mossAmount;
    scene.glowAmount = values.glowAmount;
    pressed(moss,values.mossAmount > 0);
    pressed(glow,values.glowAmount > 0);
  };
  const toggle = key => {
    if (values[key] > 0) {levels[key] = values[key];changed(key,0);}
    else changed(key,levels[key]);
    buildOptions();
  };
  const moss = button('苔毛', () => toggle('mossAmount'));
  const glow = button('荧光', () => toggle('glowAmount'));
  const buildOptions = () => {
    $('fxAdvanced').replaceChildren(...[
      ['mossAmount','苔底覆盖'],['fiberAmount','苔毛密度'],['fiberLength','苔毛长度'],
      ['glowAmount','荧光亮度'],['glowSpeed','绕行速度'],['glowRange','近处补光范围'],
    ].map(([key,label]) => slider(label,0,1,values[key],value => changed(key,value))));
  };
  scene.mossAmount = values.mossAmount;
  scene.glowAmount = values.glowAmount;
  pressed(moss,values.mossAmount > 0);
  pressed(glow,values.glowAmount > 0);
  $('quick').append(moss,glow);
  buildOptions();
  $('notes').textContent = `苔毛随石面生长，移动的荧光点仅补亮靠近的岩面。原函数来源 ${rockCredit[scene.id] || rockCredit.iq}`;
  $('source').href = /^\d/.test(scene.id) ? '../study-r01/#sources' : `../anchors-r16.html?case=${scene.id}#sources`;
  $('source').hidden = false;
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
  $('fxAdvanced').append(
    slider('苔层密度',0,1,state.density,value => api.setDensity(value)),
    slider('荧光补光',0,3,startingLight,value => api.setLighting({fireflyBrightness:value,fireflyLighting:value > 0})),
  );
  const material = api.getMaterial();
  for (const [key,label,min,max] of [
    ['mossWetness','苔面湿润',0,1],['stoneWetness','石面湿润',0,1],['pigmentGain','色素',.55,1.45],
    ['roughnessGain','粗糙度',.45,1.45],['coatGain','湿膜',0,2],
  ]) $('fine').append(slider(label,min,max,material[key],value => api.setMaterial({[key]:value})));
  $('notes').textContent = '裸岩、苔面和萤光照明可在同一函数场景内分别观察。';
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
  const material = api.materialState();
  for (const [key,label,min,max] of [
    ['rust','锈蚀',0,1],['relief','链面起伏',0,2],['steelRoughness','钢面粗糙度',.14,.76],
    ['rustTone','锈色',0,1],['mountAge','固定件做旧',-.25,.50],
  ]) $('fine').append(slider(label,min,max,material[key],value => api.setMaterial({[key]:value})));
  $('notes').textContent = '绕看模式拖动画面。拉链模式下拖动链节，松手后观察回弹。';
  $('source').href = originalChain;
  $('source').hidden = false;
}

function syncTeacher(scene) {
  if (!scene.api || !scene.teacherApi || !scene.compare) return;
  const camera = scene.api.getState().cameras[scene.id];
  const serialized = JSON.stringify(camera);
  if (serialized === scene.referenceCamera) return;
  scene.referenceCamera = serialized;
  scene.teacherApi.setCamera(camera);
}

function protectReferencePreferences(frame) {
  const storage = frame.contentWindow.Storage.prototype;
  const set = storage.setItem;
  storage.setItem = function(key,value) {
    if (key !== 'KAOPU_MATERIAL_R16') return set.call(this,key,value);
  };
}

function closeComparison(scene) {
  clearInterval(scene.cameraSync);
  const teacherApi = scene.teacherApi;
  scene.teacherFrame = scene.teacherApi = scene.referenceCamera = undefined;
  scene.compare = false;
  teacherApi?.disposePresentation?.();
  $('teacher').replaceChildren();
  $('teacher').hidden = true;
  $('stage').dataset.compare = 'false';
  $('comparison').textContent = '老师对照';
  pressed($('comparison'),false);
}

async function toggleComparison() {
  const scene = current;
  if (!scene || scene.phase !== 'ready' || scene.id === 'moss') return;
  if (scene.compare) {
    closeComparison(scene);
    describe(scene);
    return;
  }
  scene.compare = true;
  pressed($('comparison'),true);
  $('comparison').textContent = '只看学生';
  $('stage').dataset.compare = 'true';
  $('teacher').hidden = false;
  describe(scene);
  if (scene.id === 'chain') {
    scene.teacherFrame = addFrame($('teacher'),'张力铁链 · 老师原作', originalChain);
    return;
  }
  const id = /^\d/.test(scene.id) ? 'iq' : scene.id;
  const frame = scene.teacherFrame = addFrame($('teacher'),'老师原作');
  try {
    const api = await installRockPresentation(frame,{
      caseId:id,student:false,
      onDocument:docFrame => {
        protectReferencePreferences(docFrame);
        presentShader(docFrame,id,true);
      },
      onLost:() => {
        if (scene !== current || frame !== scene.teacherFrame) return;
        closeComparison(scene);
        scene.notice = '老师对照的图形上下文中断，已回到学生画面';
        describe(scene);
      },
    });
    if (scene !== current || frame !== scene.teacherFrame) {api.disposePresentation?.();return;}
    presentShader(frame,id,true);
    if (!api.getState().teacher) nativeClick(frame,'teacherCompare');
    api.draw();
    scene.teacherApi = api;
    syncTeacher(scene);
    scene.cameraSync = setInterval(() => syncTeacher(scene),120);
  } catch (error) {
    if (scene !== current || frame !== scene.teacherFrame) return;
    closeComparison(scene);
    scene.notice = `老师对照未能打开 · ${error.message}`;
    describe(scene);
  }
}

function cameraAction(action) {
  const scene = current;
  if (!scene?.api) return;
  if (isShader(scene.id)) {
    if (action === 'reset') resetRock(scene);
    else nativeClick(scene.frame,action);
    scene.api.draw();
    syncTeacher(scene);
  } else if (scene.id === 'chain') {
    if (action === 'reset') scene.api.resetView();
    else scene.api.zoom(action === 'zoomIn' ? 1/1.16 : 1.16);
  } else {
    if (action === 'reset') scene.api.resetView();
    else scene.api.zoom(action === 'zoomIn' ? 1/1.16 : 1.16);
  }
}

$('back').onclick = () => open(null,true);
$('tension').onclick = () => open('chain',true);
$('case-picker').onchange = event => open(event.target.value,true);
$('comparison').onclick = toggleComparison;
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
addEventListener('popstate',fromLocation);
fromLocation();

window.KAOPU_MATERIAL_MOTHER_R12 = {
  getState() {
    return current && {
      case:current.id, ready:current.phase === 'ready', compare:current.compare,
      recovering:current.phase === 'recovering', fallback:current.phase === 'fallback',
      compatibility:current.compatibility,
      dimensions:actualPixels(current), moss:current.mossAmount, glow:current.glowAmount,
    };
  },
};
