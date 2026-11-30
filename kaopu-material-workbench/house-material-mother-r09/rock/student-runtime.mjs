import { replaceOnce } from './source-patch.mjs';

const studyKey = 'KAOPU_MATERIAL_STUDIES_R01';
const studioKey = 'KAOPU_MATERIAL_R16';
const controls = 'window.KAOPU_R09_SURFACE';
const bridge = 'parent.KAOPU_R09_ROCK_SHADER';

function qualityInitialization() {
  return `Object.assign(quality, ${controls}.initialQuality);\n`;
}

function patchStudy(source) {
  const pushHistory = `    if (push) {
      const url = new URL(location.href);
      url.searchParams.set('case', active);
      url.searchParams.delete('study');
      history.pushState({}, '', url);
    }
`;
  return [
    [`const STORAGE_KEY = '${studyKey}';`, `const STORAGE_KEY = '${studyKey}_R09';`],
    [`localStorage.getItem(STORAGE_KEY) || 'null'`, `localStorage.getItem(STORAGE_KEY) || localStorage.getItem('${studyKey}_R08') || localStorage.getItem('${studyKey}_R07') || localStorage.getItem('${studyKey}') || 'null'`],
    ['[480, 640, 960].includes(value.width)', '[480, 640, 960, 2560, 3840].includes(value.width)'],
    ['  function save() {', `  ${qualityInitialization()}
  const snapshot = ${controls}.restoreState;
  if (snapshot && ids.includes(snapshot.caseId)) {
    if (snapshot.material) states[snapshot.caseId] = normalizedState(snapshot.material);
    if (snapshot.camera) cameras[snapshot.caseId] = normalizedCamera(snapshot.camera);
    if (snapshot.rig) rig = normalizedRig(snapshot.rig);
  }
  function save() {`],
    ['uLessonSeed: state.lessonSeed', `uLessonSeed: state.lessonSeed,\n      ...${bridge}.uniforms(${controls}, active)`],
    ['    const box = $(\'viewport\').getBoundingClientRect();\n    const ratio = Math.max(1, box.height) / Math.max(1, box.width);\n    const scale = Math.min(1, Math.sqrt((9 / 16) / ratio));\n    const width = Math.max(128, Math.round(quality.width * scale / 8) * 8);\n    const height = Math.max(72, Math.round(width * ratio));', `    const [width,height] = ${bridge}.frameSize(quality.width,${controls}.aspect);`],
    ['  function use(name) {', `  function use(name) {\n    name = ${bridge}.activeShader(name,sources,${controls});`],
    ['    lastPacket = { case: active', `    ${bridge}.frameQueued(gl,${controls},quality.width);\n    lastPacket = { case: active`],
    ['      if (dirty && time - lastDraw > 40)', `      if (${bridge}.advance(${controls},dt)) dirty = true;\n      if (dirty && performance.now() - lastDraw > ${bridge}.frameInterval(quality.width) && ${bridge}.animationReady(gl))`],
    ['      bufferW = width; bufferH = height;', '      bufferW = 0; bufferH = 0;'],
    ['      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);', `      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      const allocationError = gl.getError();
      if (allocationError !== gl.NO_ERROR) throw Error('岩石采样缓冲区分配失败 · WebGL ' + allocationError);`],
    ["throw Error('采样缓冲区未完成');", "throw Error('采样缓冲区未完成');\n      bufferW = width; bufferH = height;"],
    ['  function fail(error) {', '  function fail(error) {\n    if (gl?.isContextLost()) return;'],
    ["canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); ready = false; fail(Error('图形上下文中断，请刷新恢复已保存参数')); });", "canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); ready = false; dirty = false; setRunning(false); });"],
    [pushHistory, ''],
    ['new URLSearchParams(location.search)', 'new URL(document.baseURI).searchParams'],
    [`      const response = await fetch(new URL(file, baseURL), { cache: 'no-cache' });\n      if (!response.ok) throw Error(file + ' HTTP ' + response.status);\n      sources[file] = await response.text();`, `      sources[file] = ${bridge}.source(await ${bridge}.read(new URL(file,baseURL)),file);`]
  ].reduce((controller, [before, after]) => replaceOnce(controller, before, after, '岩石 05–10'), source);
}

function patchStudio(source) {
  return [
    [`localStorage.getItem('${studioKey}')`, `localStorage.getItem('${studioKey}_R09') || localStorage.getItem('${studioKey}_R08') || localStorage.getItem('${studioKey}_R07') || localStorage.getItem('${studioKey}')`],
    [`localStorage.setItem('${studioKey}',`, `localStorage.setItem('${studioKey}_R09',`],
    ['[480,640,960].includes(saved.quality?.width)', '[480,640,960,2560,3840].includes(saved.quality?.width)'],
    ['const wetEyeY=', `${qualityInitialization()}const wetEyeY=`],
    ['function clampCameraPitch(', `const snapshot = ${controls}.restoreState;
if (snapshot && Object.hasOwn(defaults, snapshot.caseId)) {
  const id = snapshot.caseId;
  if (like(snapshot.material, defaults[id])) states[id] = copy(snapshot.material);
  if (like(snapshot.camera, cameraDefault[id])) cameras[id] = copy(snapshot.camera);
  if (like(snapshot.rig, rigDefault)) rig = copy(snapshot.rig);
  if (id === 'wet') wetCameraRecovered = false;
}
function clampCameraPitch(`],
    ['active===\'wet\'?wetPitchMin(c):-1.35', `active==='wet' && !${controls}.shadowOnly ? wetPitchMin(c) : -1.35`],
    ['uDetailZoom:c.zoom,uInteractive:0};', `uDetailZoom:c.zoom,uInteractive:0,...${bridge}.uniforms(${controls}, active)};`],
    ['const box=$(\'viewport\').getBoundingClientRect(),ratio=teacher?9/16:box.height/Math.max(1,box.width),scale=teacher?1:Math.min(1,Math.sqrt((9/16)/ratio)),w=Math.max(128,Math.round(quality.width*scale/8)*8),h=Math.max(72,Math.round(w*ratio));',`const [w,h]=${bridge}.frameSize(quality.width,${controls}.aspect);`],
    ['function use(name){',`function use(name){name=${bridge}.activeShader(name,sources,${controls});`],
    ['lastPacket={case:active',`${bridge}.frameQueued(gl,${controls},quality.width);lastPacket={case:active`],
    ['if(dirty&&t-lastDraw>40)',`if(${bridge}.advance(${controls},dt))dirty=true;if(dirty&&performance.now()-lastDraw>${bridge}.frameInterval(quality.width)&&${bridge}.animationReady(gl))`],
    ['bufferW=w;bufferH=h;', 'bufferW=0;bufferH=0;'],
    ['gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);', `gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);const allocationError=gl.getError();if(allocationError!==gl.NO_ERROR)throw Error('岩石采样缓冲区分配失败 · WebGL '+allocationError);`],
    ["throw Error('采样缓冲区未完成');", "throw Error('采样缓冲区未完成');bufferW=w;bufferH=h;"],
    ['function fail(e){', 'function fail(e){if(gl?.isContextLost())return;'],
    ["canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();ready=false;fail(Error('图形上下文中断，请刷新恢复已保存参数'));});", "canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();ready=false;running=false;dirty=false;$('rotate').textContent='自动旋转';});"],
    ['version:16,ready:true,select,draw,', 'version:16,get ready(){return ready;},select,draw,'],
    ['if(push)history.pushState({},\'\',new URL(\'?case=\'+id+\'&v=r16\',location.href));', ''],
    ["const files=['wet-studio.frag','iq-studio.frag','volcanic-studio.frag','analytic-studio.frag','wet-material-baseline.frag','iq-baseline.frag','volcanic-teacher.frag','analytic-teacher.frag','post.frag'];", "const files=[new URL(document.baseURI).searchParams.get('case')+'-studio.frag','post.frag'];"],
    ["const r=await fetch(new URL(f,base),{cache:'no-cache'});if(!r.ok)throw Error(f+' HTTP '+r.status);sources[f]=await r.text();",`sources[f]=${bridge}.source(await ${bridge}.read(new URL(f,base)),f);`]
  ].reduce((controller, [before, after]) => replaceOnce(controller, before, after, '岩石 01–04'), source)
    .replaceAll('new URLSearchParams(location.search)', 'new URL(document.baseURI).searchParams');
}

export function prepareStudentRuntime(code, scriptURL, study) {
  const source = replaceOnce(code.replaceAll('\r\n', '\n'), 'document.currentScript.src', JSON.stringify(scriptURL.href), '岩石工作室');
  return study ? patchStudy(source) : patchStudio(source);
}
