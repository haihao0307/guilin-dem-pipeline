import {createRockRenderer} from './rock-renderer.mjs';
import {ROCK_CASES, LAYERS, SHAPE_CONTROLS, MATERIAL_CONTROLS, QUALITY_PRESETS, normalizeRecipe, nextSeed} from './rock-library.mjs';

const $ = id=>document.getElementById(id);
const storageKey = 'KAOPU_MATERIAL_MOTHER_R05';
const controls = ['rotate','resetView','zoomIn','zoomOut','quality','filter','channel'];
const caseById = new Map(ROCK_CASES.map(c=>[c.id,c]));
const thumbnails = new Map();
const pause = ()=>new Promise(resolve=>setTimeout(resolve,0));
let saved = {};
try { saved = JSON.parse(localStorage.getItem(storageKey)||'{}') || {}; } catch {}
const recipes = new Map(ROCK_CASES.map(c=>[c.id,normalizeRecipe(c,saved.recipes?.[c.id])]));
const prefs = {
  quality: QUALITY_PRESETS.some(p=>p.id===saved.quality)?saved.quality:'D1',
  filter: saved.filter!==false,
  playing:false,
  view:0
};
let active=null, render=null, initializing=null, teacher=null, teacherEpoch=0;
let busyGallery=false, galleryEpoch=0, studentOnly=false;
let spriteLoad=null;
let labActive=null;
const sourceRevision='1734037193f4383c0478cf0f5d84955de599e9b1';
const labCases={
  moss:{title:'覆苔岩 · MOSS',day:'05',entry:'./moss/index.html',
    note:'原样移植用来读岩石表面、坡向筛选、补丁覆盖和苔层簇状厚度。运行原作的函数和渲染设定。依赖 WebGPU。'},
  chain:{title:'张力铁链 · TENSION',day:'14',entry:'./chain/index.html',
    note:'观察相邻链节如何接触和传力、哪里先断，以及断裂后的回弹。原场景包含扫描岩石，独立复刻待验。'}
};

function save() {
  try {
    localStorage.setItem(storageKey,JSON.stringify({
      quality:prefs.quality,filter:prefs.filter,recipes:Object.fromEntries(recipes)
    }));
  } catch {}
}

for (const preset of QUALITY_PRESETS) $('quality').append(new Option(preset.label,preset.id));

for (const [index,item] of ROCK_CASES.entries()) {
  const button=document.createElement('button');
  button.className='card';
  button.type='button';
  button.dataset.case=item.id;
  const poster=document.createElement('div');
  poster.className='poster';
  poster.style.backgroundPosition=`${index%5*25}% ${Math.floor(index/5)*100}%`;
  const message=document.createElement('span');
  message.textContent='正在生成';
  poster.append(message);
  const name=document.createElement('span');
  name.className='card-name';
  name.textContent=item.title;
  button.append(poster,name);
  button.onclick=()=>navigate(item.id,true);
  thumbnails.set(item.id,poster);
  $('gallery').append(button);
}

function loadDefaultPreviews() {
  if (!spriteLoad) {
    spriteLoad=new Promise(resolve=>{
      const sprite=new Image();
      sprite.onload=()=>resolve(true);
      sprite.onerror=()=>resolve(false);
      sprite.src=new URL('./rock-gallery.webp',import.meta.url);
    });
  }
  return spriteLoad.then(available=>{
    if (!available) return;
    for (const item of ROCK_CASES) {
      const poster=thumbnails.get(item.id);
      if (poster.dataset.ready==='true') continue;
      if (JSON.stringify(recipes.get(item.id))!==JSON.stringify(normalizeRecipe(item))) continue;
      poster.replaceChildren();
      poster.classList.add('sprite');
      poster.dataset.ready='true';
    }
  });
}

async function renderGallery() {
  if (busyGallery || active || labActive || [...thumbnails.values()].every(p=>p.dataset.ready==='true')) return;
  const epoch=++galleryEpoch;
  busyGallery=true;
  const canvas=document.createElement('canvas');
  canvas.width=320;
  canvas.height=180;
  let gallery;
  try {
    await loadDefaultPreviews();
    if (active || labActive || epoch!==galleryEpoch) return;
    if ([...thumbnails.values()].every(p=>p.dataset.ready==='true')) {
      $('galleryState').textContent='十个画面均由当前学生函数生成。点开可看形状、斑纹与老师对照。';
      return;
    }
    gallery=await createRockRenderer(canvas,{preserveDrawingBuffer:true});
    gallery.setQuality('thumbnail');
    gallery.setFilter(true);
    for (const [id,poster] of thumbnails) {
      if (active || labActive || epoch!==galleryEpoch) return;
      if (poster.dataset.ready==='true') continue;
      await pause();
      if (active || labActive || epoch!==galleryEpoch) return;
      gallery.setCase(recipes.get(id));
      gallery.draw();
      const image=new Image();
      image.alt='';
      image.src=canvas.toDataURL('image/webp',.89);
      poster.replaceChildren(image);
      poster.classList.remove('sprite');
      poster.dataset.ready='true';
    }
    $('galleryState').textContent='十个画面均由当前学生函数生成。点开可看形状、斑纹与老师对照。';
  } catch (error) {
    $('galleryState').textContent='学生预览生成失败：'+error.message;
  } finally {
    gallery?.dispose();
    busyGallery=false;
    if (!active && !labActive && epoch!==galleryEpoch) void renderGallery();
  }
}

function applyStats(data) {
  if (!active) return;
  const rate=typeof data.fps==='number'?data.fps.toFixed(1)+' FPS':'静止按需重绘';
  $('stats').textContent=`${data.quality} · ${data.width} × ${data.height} · ${data.samples*data.samples} 样本 / 像素 · ${rate} · 滤波 ${data.filter?'开':'关'}`;
}

function renderer() {
  if (!initializing) initializing=createRockRenderer($('student'),{
    onStats:applyStats,
    onError:error=>{
      $('studentStatus').hidden=false;
      $('studentStatus').textContent='学生渲染中断：'+(error?.message||error);
    }
  }).catch(error=>{initializing=null;throw error;});
  return initializing;
}

function teacherNote(message) {
  const note=document.createElement('p');
  note.className='view-message';
  note.role='status';
  note.textContent=message;
  return note;
}

function closeTeacher() {
  teacherEpoch++;
  teacher=null;
  $('teacherView').replaceChildren();
}

async function showTeacher(recipe) {
  closeTeacher();
  if (studentOnly || !recipe) return;
  const epoch=teacherEpoch;
  const frame=document.createElement('iframe');
  const note=teacherNote('正在载入老师原画…');
  frame.title='老师原画参考';
  const source=new URL('../anchors-r16.html',location.href);
  source.searchParams.set('case',recipe.left.case);
  const loaded=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
  frame.src=source;
  teacher=frame;
  $('teacherView').replaceChildren(frame,note);
  try {
    await loaded;
    if (epoch!==teacherEpoch) return;
    const doc=frame.contentDocument;
    if (!doc?.head) throw Error('来源页无法读取');
    const style=doc.createElement('style');
    style.textContent=`html,body,main{margin:0!important;padding:0!important;overflow:hidden!important}
      header,nav,.sceneBar,.sceneFoot,#controlRoom,#sources,#renderInfo,#comparisonBadge{display:none!important}
      #sceneSection{margin:0!important}
      #viewport{width:100%!important;height:100vh!important;min-height:0!important;border:0!important;border-radius:0!important}`;
    doc.head.append(style);
    const win=frame.contentWindow;
    const write=win.Storage.prototype.setItem;
    Object.defineProperty(win.Storage.prototype,'setItem',{configurable:true,writable:true,value(key,value){
      if (key!=='KAOPU_MATERIAL_R16') return write.call(this,key,value);
    }});
    for (let tries=0;tries<180;tries++) {
      if (epoch!==teacherEpoch) return;
      const teacherAPI=win.KAOPU_STUDIO;
      if (teacherAPI?.ready) {
        teacherAPI.stop();
        doc.getElementById('teacherCompare').click();
        teacherAPI.setQuality({width:640,samples:2});
        if (!teacherAPI.getState().teacher) throw Error('原画通道未启动');
        frame.dataset.ready=recipe.left.case;
        note.remove();
        return;
      }
      const error=doc.querySelector('#error:not([hidden])');
      if (error?.textContent.trim()) throw Error(error.textContent.trim());
      await new Promise(resolve=>setTimeout(resolve,150));
    }
    throw Error('来源页载入超时');
  } catch (error) {
    if (epoch===teacherEpoch) note.textContent='老师画面未载入：'+error.message;
  }
}

function paintMode() {
  $('teacherSide').hidden=studentOnly;
  $('pair').dataset.single=String(studentOnly);
  $('compareMode').textContent=studentOnly?'显示老师对照':'只看学生';
}

function field(path,label,minimum,maximum,step,value,type='range') {
  const name=(label+' '+path).replaceAll('"','');
  return `<label class="field"><span>${label}</span><output>${value}</output>
    <input aria-label="${name}" type="${type}" min="${minimum}" max="${maximum}" step="${step}" data-field="${path}" value="${value}"></label>`;
}

function paintControls() {
  const recipe=recipes.get(active.id);
  const shape=SHAPE_CONTROLS.map((d,i)=>field('shape.'+i,d.name,d.min,d.max,d.step,recipe.shape[i]));
  for (const [i,axis] of ['横向','纵向','进深'].entries()) shape.push(field('scale.'+i,axis+'尺度',.7,1.3,.01,recipe.scale[i]));
  const layers=LAYERS.map(({name},i)=>{
    const layer=recipe.layers[i];
    return `<fieldset class="layer"><legend>${name}</legend>
      <label><input type="checkbox" data-layer="${i}" ${layer.strength>0?'checked':''}>显示</label>
      ${field('layers.'+i+'.strength','强度',0,1,.01,layer.strength)}
      ${field('layers.'+i+'.frequency','频率',1,100,1,layer.frequency)}
      ${field('layers.'+i+'.cover','覆盖',0,1,.01,layer.cover)}
      ${field('layers.'+i+'.seed','层种子',0,99999,1,layer.seed,'number')}</fieldset>`;
  });
  const material=MATERIAL_CONTROLS.map((d,i)=>field('material.'+i,d.name,d.min,d.max,d.step,recipe.material[i]));
  const hex='#'+recipe.baseColor.map(v=>Math.round(v*255).toString(16).padStart(2,'0')).join('');
  $('controls').innerHTML=`
    <details open><summary>形状</summary><div class="seed">
      <label>岩石种子 <input type="number" min="0" max="99999" step="1" inputmode="numeric" data-field="seed" value="${recipe.seed}"></label>
      <button class="action" id="seedNext" type="button">下一颗种子</button>
      <button class="action" id="restore" type="button">恢复样本</button>
    </div><div class="rows">${shape.join('')}</div></details>
    <details open><summary>斑纹层</summary><div class="layer-grid">${layers.join('')}</div></details>
    <details class="material-panel"><summary>材质响应</summary><div class="rows">${material.join('')}
      <label class="field"><span>底色</span><input type="color" id="baseColor" value="${hex}"></label></div></details>`;
  $('seedNext').onclick=()=>{
    const current=recipes.get(active.id);
    current.seed=nextSeed(current.seed);
    $('controls').querySelector('[data-field="seed"]').value=current.seed;
    edit(current);
  };
  $('restore').onclick=()=>{
    recipes.set(active.id,normalizeRecipe(active));
    paintControls();
    edit(recipes.get(active.id));
  };
}

function edit(recipe) {
  const normalized=normalizeRecipe(active,recipe);
  recipes.set(active.id,normalized);
  const poster=thumbnails.get(active.id);
  poster.dataset.ready='false';
  render?.setRecipe(normalized);
  save();
}

$('controls').addEventListener('input',event=>{
  if (!active) return;
  const input=event.target;
  const recipe=recipes.get(active.id);
  if (input.id==='baseColor') {
    recipe.baseColor=input.value.slice(1).match(/../g).map(value=>parseInt(value,16)/255);
    edit(recipe);
  } else if (input.dataset.layer!==undefined) {
    const index=Number(input.dataset.layer);
    const strength=input.checked?(active.layers[index].strength||.5):0;
    recipe.layers[index].strength=strength;
    const slider=$('controls').querySelector(`[data-field="layers.${index}.strength"]`);
    slider.value=strength;
    slider.closest('.field').querySelector('output').textContent=strength;
    edit(recipe);
  } else if (input.dataset.field && input.value!=='') {
    const parts=input.dataset.field.split('.');
    const target=parts.slice(0,-1).reduce((value,key)=>value[key],recipe);
    const value=Math.min(Number(input.max),Math.max(Number(input.min),Number(input.value)));
    const key=parts.at(-1);
    target[key]=value;
    const output=input.closest('label')?.querySelector('output');
    if (output) output.textContent=Number(value.toFixed(2));
    if (parts[0]==='layers' && key==='strength') {
      $('controls').querySelector(`[data-layer="${parts[1]}"]`).checked=value>0;
    }
    edit(recipe);
  }
});
$('controls').addEventListener('change',event=>{
  const name=event.target.dataset.field;
  if (event.target.type==='number' && name && active) {
    event.target.value=name.split('.').reduce((value,key)=>value[key],recipes.get(active.id));
  }
});

function applyPrefs() {
  $('quality').value=prefs.quality;
  $('filter').checked=prefs.filter;
  $('channel').value=prefs.view;
  $('rotate').setAttribute('aria-pressed',String(prefs.playing));
  $('rotate').textContent=prefs.playing?'暂停旋转':'播放旋转';
  if (!render || !active) return;
  render.setQuality(prefs.quality);
  render.setFilter(prefs.filter);
  render.setView(prefs.view);
  render.setPlaying(prefs.playing);
}

async function navigate(id,push) {
  const item=caseById.get(id)||null;
  if (item===active) return;
  active=item;
  if (push) {
    const url=new URL(location.href);
    url.searchParams.delete('lab');
    if (item) url.searchParams.set('case',item.id);
    else url.searchParams.delete('case');
    history.pushState(null,'',url);
  }
  $('overview').hidden=Boolean(item);
  $('caseView').hidden=!item;
  window.scrollTo(0,0);
  if (!item) {
    closeTeacher();
    render?.setPlaying(false);
    void renderGallery();
    return;
  }
  galleryEpoch++;
  $('title').textContent=item.title;
  $('caseNote').textContent=item.note;
  $('teacherLabel').textContent=item.index>4?'左 · IQ 老师原画':'左 · 老师原画';
  $('studentStatus').hidden=false;
  $('studentStatus').textContent='正在载入学生函数…';
  for (const key of controls) $(key).disabled=true;
  prefs.view=0;
  paintMode();
  paintControls();
  void showTeacher(item);
  try {
    const ready=await renderer();
    if (active!==item) return;
    render=ready;
    render.setCase(recipes.get(item.id));
    applyPrefs();
    render.draw();
    for (const key of controls) $(key).disabled=false;
    $('studentStatus').hidden=true;
  } catch (error) {
    if (active===item) $('studentStatus').textContent='学生函数加载失败：'+error.message;
  }
}

$('back').onclick=()=>navigate(null,true);
$('quality').onchange=()=>{prefs.quality=$('quality').value;applyPrefs();save();};
$('filter').onchange=()=>{prefs.filter=$('filter').checked;applyPrefs();save();};
$('channel').onchange=()=>{prefs.view=Number($('channel').value);applyPrefs();};
$('rotate').onclick=()=>{prefs.playing=!prefs.playing;applyPrefs();};
$('resetView').onclick=()=>render?.resetCamera();
$('zoomIn').onclick=()=>render?.zoom(1.17);
$('zoomOut').onclick=()=>render?.zoom(1/1.17);
$('compareMode').onclick=()=>{
  studentOnly=!studentOnly;
  const url=new URL(location.href);
  if (studentOnly) url.searchParams.set('student','1');
  else url.searchParams.delete('student');
  history.replaceState(null,'',url);
  paintMode();
  void showTeacher(active);
};

function openLab(key,push) {
  const item=labCases[key];
  if (labActive===key || !item) return;
  labActive=key;
  active=null;
  galleryEpoch++;
  render?.setPlaying(false);
  closeTeacher();
  $('overview').hidden=true;
  $('caseView').hidden=true;
  $('labView').hidden=false;
  $('labTitle').textContent=item.title;
  window.scrollTo(0,0);
  if (push) {
    const url=new URL(location.href);
    url.searchParams.delete('case');
    url.searchParams.set('lab',key);
    history.pushState(null,'',url);
  }
  const original='https://mrdoob.github.io/codevember-2026/'+item.day+'/';
  const localHost=['localhost','127.0.0.1','[::1]'].includes(location.hostname);
  const canReplay=key==='moss'||localHost;
  const stage=$('labStage');
  stage.replaceChildren();
  stage.hidden=!canReplay;
  $('labNote').textContent=item.note+(key==='chain'&&!canReplay?' 公网从作者原作查看完整场景。':'');
  $('labPrimary').href=canReplay?item.entry:original;
  $('labPrimary').textContent=canReplay?'单独打开原样移植':'打开完整老师场景';
  $('labOriginal').href=original;
  $('labOriginal').hidden=!canReplay;
  $('labSource').href='https://github.com/mrdoob/codevember-2026/tree/'+sourceRevision+'/'+item.day;
  if (canReplay) {
    const frame=document.createElement('iframe');
    frame.title=item.title+' · 原样移植';
    frame.src=item.entry;
    frame.setAttribute('allow','fullscreen');
    stage.append(frame);
  }
}

$('fromLab').onclick=()=>{
  const url=new URL(location.href);
  url.searchParams.delete('lab');
  history.pushState(null,'',url);
  fromAddress();
};
for (const button of document.querySelectorAll('[data-lab]')) button.onclick=()=>openLab(button.dataset.lab,true);

function fromAddress() {
  const url=new URL(location.href);
  const nextMode=url.searchParams.get('student')==='1';
  const changed=studentOnly!==nextMode;
  studentOnly=nextMode;
  const lab=url.searchParams.get('lab');
  if (Object.hasOwn(labCases,lab)) {
    openLab(lab,false);
    return;
  }
  if (labActive) {
    labActive=null;
    $('labView').hidden=true;
    $('labStage').replaceChildren();
    $('overview').hidden=false;
  }
  const target=url.searchParams.get('case');
  if (changed && active?.id===target) {
    paintMode();
    void showTeacher(active);
  } else if (caseById.has(target) || active) {
    void navigate(target,false);
  } else {
    void renderGallery();
  }
}
window.KAOPU_MATERIAL_MOTHER = {
  version:'R05',
  getState:()=>({
    case:active?.id??null,
    lab:labActive,
    recipe:active?structuredClone(recipes.get(active.id)):null,
    renderer:render?.getState()??null,
    teacher:teacher?.dataset.ready??null
  })
};
window.addEventListener('popstate',fromAddress);
fromAddress();
