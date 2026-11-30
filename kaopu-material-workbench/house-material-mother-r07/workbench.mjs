import {installRockPresentation, setRockQuality} from './rock-present.mjs';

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
const fixedControls = ['precision','resetView','zoomIn','zoomOut'];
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
  $('cards').append(card);
}

function addFrame(panel, title, source) {
  const iframe = document.createElement('iframe');
  iframe.title = title;
  if (source) iframe.src = source;
  panel.replaceChildren(iframe);
  return iframe;
}

function presentShader(frame, id, teacher) {
  const doc = frame.contentDocument;
  if (!doc?.head) return;
  const frameBackground = teacher ? referenceColor[id] : id === 'wet' ? '#494d50' : '#282d2e';
  frame.style.background = frameBackground || '#282d2e';
  const style = doc.createElement('style');
  style.dataset.motherPresentation = 'r07';
  style.textContent = `
    html,body{width:100%!important;height:100%!important;overflow:hidden!important;margin:0!important;background:${frame.style.background}!important}
    main{margin:0!important;padding:0!important;width:100%!important;max-width:none!important;height:100%!important}
    header,nav,.sceneBar,.sceneFoot,#renderInfo,#controlRoom,#sources,#referenceNote,#teacherCompare,#comparisonBadge,#legacyParameterNotice{display:none!important}
    #viewport{display:block!important;position:absolute!important;left:50%!important;top:50%!important;transform:translate(-50%,-50%)!important;
      width:var(--r07-film,100%)!important;height:auto!important;aspect-ratio:16/9!important;border:0!important;border-radius:0!important;margin:0!important;overflow:hidden!important}
    #viewport canvas{display:block!important;width:100%!important;height:100%!important;max-width:none!important}
  `;
  doc.head.querySelector('[data-mother-presentation]')?.remove();
  doc.head.append(style);
  frame.dataset.rock = id;
  sizeFilm(frame);
}

function sizeFilm(frame) {
  if (!frame?.dataset.rock || !frame.isConnected) return;
  const {clientWidth:w,clientHeight:h} = frame;
  if (!w || !h) return;
  const safe = faceRatio[frame.dataset.rock] || 1.23;
  const coverWidth = Math.max(w, h * 16 / 9);
  const safeWidth = w / safe * 16 / 9;
  frame.contentDocument.documentElement.style.setProperty('--r07-film', `${Math.round(Math.min(coverWidth,safeWidth))}px`);
}

let pixelRefresh;
const resizeObserver = new ResizeObserver(() => {
  sizeFilm(current?.frame);
  sizeFilm(current?.teacherFrame);
  clearTimeout(pixelRefresh);
  pixelRefresh = setTimeout(() => {if (current) describe(current);},180);
});
resizeObserver.observe($('stage'));
resizeObserver.observe($('student'));

function showStatus(message) {
  $('status').textContent = message;
}

function nativeClick(frame, id) {
  frame?.contentDocument.getElementById(id)?.click();
}

function resetRock(scene) {
  nativeClick(scene.frame,'cameraReset');
  const {clientWidth,clientHeight} = scene.frame;
  const stageAspect = clientWidth / Math.max(1,clientHeight);
  const fit = Math.min(1,Math.max(.72,1.84 / stageAspect));
  const zoom = (scene.id === 'analytic' ? .87 : 1) * fit;
  if (zoom < 1) scene.api.setCamera({zoom});
}

function actualPixels(scene) {
  const uniform = isShader(scene.id) && scene.api?.packet()?.uniforms?.iResolution;
  if (uniform) return Array.from(uniform).slice(0,2);
  const canvas = scene.frame?.contentDocument.querySelector('canvas');
  return canvas ? [canvas.width,canvas.height] : [];
}

function describe(scene) {
  if (scene !== current || !scene.api) return;
  const [w,h] = actualPixels(scene);
  const pixels = w && h ? `${w} × ${h} 实绘` : '函数场景已加载';
  const interaction = scene.id === 'chain' ? '拖动绕看 · 滚轮推拉 · 可切换拉链' : '拖动绕看 · 滚轮推拉';
  const stack = matchMedia('(max-width:670px)').matches;
  const compareLabel = stack ? '上方老师原作 · 下方学生函数' : '左侧老师原作 · 右侧学生函数';
  const source = scene.compare ? `${compareLabel} · ` : '学生函数 · ';
  showStatus(`${source}${pixels} · ${interaction}`);
}

function precisionMode(width) {
  return width === 3840 ? '4K' : width === 2560 ? '2K' : 'D1';
}

function changePrecision(scene, width) {
  scene.width = width;
  if (isShader(scene.id)) {
    setRockQuality(scene.api, precisionMode(width));
  } else if (scene.id === 'moss') {
    if (width === 960) scene.api.setOutputResolution();
    else scene.api.setOutputResolution(width,width * 9 / 16);
  } else {
    scene.api.setPrecision(width === 960 ? 'native' : precisionMode(width));
  }
  requestAnimationFrame(() => describe(scene));
}

function clearScene() {
  if (current?.cameraSync) clearInterval(current.cameraSync);
  current = undefined;
  $('student').replaceChildren();
  $('teacher').replaceChildren();
  $('teacher').hidden = true;
  $('stage').dataset.compare = 'false';
  $('quick').replaceChildren();
  $('fine').replaceChildren();
  $('more').open = false;
  for (const id of fixedControls) $(id).disabled = true;
}

function routeTo(id) {
  const url = new URL(location.href);
  url.searchParams.delete('lab');
  if (id) url.searchParams.set('case',id);
  else url.searchParams.delete('case');
  history.pushState({},'',url);
}

function waitForLab(scene, apiName) {
  return new Promise((resolve,reject) => {
    const deadline = performance.now() + 25000;
    const timer = setInterval(() => {
      if (scene !== current) {clearInterval(timer);resolve(null);return;}
      const window = scene.frame.contentWindow;
      const api = window?.[apiName];
      if (api) {clearInterval(timer);resolve(api);return;}
      if (performance.now() < deadline) return;
      clearInterval(timer);
      reject(Error('三维场景加载超时。请确认浏览器启用了硬件加速和 WebGPU。'));
    },75);
  });
}

async function open(id, push = false) {
  if (!rocks.has(id) && id !== 'chain') id = null;
  clearScene();
  if (push) routeTo(id);
  $('mast').hidden = Boolean(id);
  $('home').hidden = Boolean(id);
  $('inspect').hidden = !id;
  if (!id) return;
  scrollTo(0,0);
  const scene = current = {id,width:960,compare:false,mossAmount:0,glowAmount:0};
  const title = rocks.get(id) || '张力铁链 · TENSION';
  $('caseTitle').textContent = title;
  $('comparison').hidden = id === 'moss';
  $('comparison').textContent = '老师对照';
  pressed($('comparison'), false);
  $('precision').value = '960';
  $('precision').options[0].textContent = isShader(id) ? 'D1 · 960' : '原始精度';
  $('notes').textContent = '';
  $('source').hidden = true;
  showStatus('学生函数加载中…');
  try {
    if (isShader(id)) {
      scene.frame = addFrame($('student'), `${title} · 学生函数`);
      scene.api = await installRockPresentation(scene.frame,{caseId:id,student:true,onDocument:frame => presentShader(frame || scene.frame,id,false)});
    } else {
      const path = id === 'moss' ? 'moss-student' : 'chain-student';
      scene.frame = addFrame($('student'), `${title} · 学生函数`, `./${path}/index.html?embedded=1`);
      scene.api = await waitForLab(scene, id === 'moss' ? 'mossStudent' : 'kaopuTension');
    }
    if (scene !== current) return;
    if (isShader(id)) {
      presentShader(scene.frame,id,false);
      resetRock(scene);
      shaderControls(scene);
    } else if (id === 'moss') mossControls(scene);
    else chainControls(scene);
    for (const name of fixedControls) $(name).disabled = false;
    describe(scene);
  } catch (error) {
    if (scene === current) showStatus(error.message);
    if (error.name !== 'AbortError') console.error(error);
  }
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
  const overlay = (key, value) => {
    scene[key] = value;
    scene.api.setOverlays({mossAmount:scene.mossAmount,glowAmount:scene.glowAmount});
  };
  $('quick').append(
    slider('苔层',0,1,0,value => overlay('mossAmount',value)),
    slider('萤光补光',0,1,0,value => overlay('glowAmount',value)),
  );
  $('notes').textContent = `苔层按石面朝向及凹凸分布。萤光补光可单独调节。原函数来源 ${rockCredit[scene.id] || rockCredit.iq}`;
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
  addRotation(scene, running => {
    api.setAutoOrbit(running);
    if (running) garden.pause(false);
  },garden.settings.autoOrbit);
  const spot = document.createElement('select');
  spot.setAttribute('aria-label','覆苔岩观察位置');
  spot.add(new Option('全部覆苔岩',''));
  for (let index = 0; index < api.rockCount; index++) {
    spot.add(new Option(index ? `伴生覆苔岩 ${index}` : '主覆苔岩',String(index)));
  }
  spot.onchange = () => api.focusRock(spot.value === '' ? null : Number(spot.value));
  $('quick').append(
    slider('苔层密度',0,1,garden.settings.density,value => api.setDensity(value)),
    slider('萤光补光',0,3,startingLight,value => api.setLighting({fireflyBrightness:value,fireflyLighting:value > 0})),
    spot,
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
  const select = document.createElement('select');
  select.setAttribute('aria-label','岩石组');
  api.getScenes().forEach((entry,index) => {
    const name = entry.title || entry.label || entry.name || `第 ${index + 1} 组`;
    select.add(new Option(name,String(index)));
  });
  select.onchange = () => api.selectScene(Number(select.value));
  const orbit = button('绕看', () => setInteraction('orbit'));
  const pull = button('拉链', () => setInteraction('pull'));
  const setInteraction = mode => {
    api.setInteraction(mode);
    pressed(orbit,mode === 'orbit');
    pressed(pull,mode === 'pull');
  };
  setInteraction('orbit');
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
  $('quick').append(select,button('下一组',() => {
    select.selectedIndex = (select.selectedIndex + 1) % select.options.length;
    select.onchange();
  }),orbit,pull,hold);
  addRotation(scene, running => api.setRotate(running));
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
  scene.teacherApi.draw();
}

function protectReferencePreferences(frame) {
  const storage = frame.contentWindow.Storage.prototype;
  const set = storage.setItem;
  storage.setItem = function(key,value) {
    if (key !== 'KAOPU_MATERIAL_R16') return set.call(this,key,value);
  };
}

async function toggleComparison() {
  const scene = current;
  if (!scene || scene.id === 'moss') return;
  const active = scene.compare = !scene.compare;
  pressed($('comparison'),active);
  $('comparison').textContent = active ? '只看学生' : '老师对照';
  $('stage').dataset.compare = String(active);
  $('teacher').hidden = !active;
  describe(scene);
  if (!active) {
    clearInterval(scene.cameraSync);
    scene.teacherFrame = scene.teacherApi = scene.referenceCamera = undefined;
    $('teacher').replaceChildren();
    return;
  }
  if (scene.id === 'chain') {
    scene.teacherFrame = addFrame($('teacher'),'张力铁链 · 老师原作', originalChain);
    return;
  }
  const id = /^\d/.test(scene.id) ? 'iq' : scene.id;
  const frame = scene.teacherFrame = addFrame($('teacher'),'老师原作');
  try {
    const api = await installRockPresentation(frame,{caseId:id,student:false,onDocument:docFrame => {
      protectReferencePreferences(docFrame);
      presentShader(docFrame,id,true);
    }});
    if (scene !== current || frame !== scene.teacherFrame) return;
    presentShader(frame,id,true);
    if (!api.getState().teacher) nativeClick(frame,'teacherCompare');
    api.draw();
    scene.teacherApi = api;
    syncTeacher(scene);
    scene.cameraSync = setInterval(() => syncTeacher(scene),120);
  } catch (error) {
    if (scene === current && frame === scene.teacherFrame) showStatus(error.message);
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
    const garden = scene.frame.contentWindow.moss;
    if (action === 'reset') garden.resetView();
    else {
      const {camera,controls} = garden;
      const factor = action === 'zoomIn' ? 1/1.16 : 1.16;
      camera.position.sub(controls.target).multiplyScalar(factor).add(controls.target);
      controls.update();
    }
    garden.render();
  }
}

$('back').onclick = () => open(null,true);
$('tension').onclick = () => open('chain',true);
$('comparison').onclick = toggleComparison;
$('resetView').onclick = () => cameraAction('reset');
for (const action of ['zoomIn','zoomOut']) $(action).onclick = () => cameraAction(action);
$('more').ontoggle = () => copyMaterialControls(current);
$('precision').onchange = event => {
  if (!current?.api) return;
  try {changePrecision(current,Number(event.target.value));}
  catch (error) {showStatus(error.message);}
};

function fromLocation() {
  const query = new URLSearchParams(location.search);
  open(query.get('case') || query.get('lab'));
}
addEventListener('popstate',fromLocation);
fromLocation();

window.KAOPU_MATERIAL_MOTHER_R07 = {
  getState() {
    return current && {
      case:current.id, ready:Boolean(current.api), compare:current.compare,
      dimensions:actualPixels(current), moss:current.mossAmount, glow:current.glowAmount,
    };
  },
};
