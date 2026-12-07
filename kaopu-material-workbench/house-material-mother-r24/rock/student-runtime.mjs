import { replaceOnce } from './source-patch.mjs';

const studyKey = 'KAOPU_MATERIAL_STUDIES_R01';
const studioKey = 'KAOPU_MATERIAL_R16';
const controls = 'window.KAOPU_R13_SURFACE';
const bridge = 'parent.KAOPU_R13_ROCK_SHADER';

const renderDiagnostics = `
const kaopuDiagnostics=window.KAOPU_R13_RENDER_DIAGNOSTICS={phase:'source',status:'starting',resource:'',startedAt:performance.now(),pendingLink:false};
let kaopuDisposed=false;
const kaopuLabels={source:'函数资源',context:'创建 WebGL2 上下文',geometry:'创建顶点数组',vertex:'顶点着色器编译',fragment:'片元着色器编译',program:'创建着色器程序',link:'着色器程序链接',framebuffer:'采样缓冲区',draw:'提交画面',ready:'实时渲染'};
function kaopuStage(phase,resource=kaopuDiagnostics.resource){
  kaopuDiagnostics.phase=phase;
  kaopuDiagnostics.resource=resource;
  kaopuDiagnostics.dimensions=[canvas.width,canvas.height];
}
function kaopuReadFailure(error){
  const detail=typeof error?.message==='string'?error.message.trim():typeof error==='string'?error.trim():'';
  if(kaopuDiagnostics.status!=='failed'){
    kaopuDiagnostics.status='failed';
    kaopuDiagnostics.detail=detail||'驱动未提供错误说明';
    kaopuDiagnostics.elapsedMs=Math.round(performance.now()-kaopuDiagnostics.startedAt);
    if(gl){
      kaopuDiagnostics.contextLost=gl.isContextLost();
      kaopuDiagnostics.glError=gl.getError();
      if(!kaopuDiagnostics.contextLost){
        const debug=gl.getExtension('WEBGL_debug_renderer_info');
        kaopuDiagnostics.renderer=gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL??gl.RENDERER);
      }
    }
  }
  const {phase,resource,glError,contextLost}=kaopuDiagnostics;
  return [kaopuLabels[phase]||phase,resource,kaopuDiagnostics.detail,
    contextLost?'上下文已中断':glError?'WebGL 0x'+glError.toString(16):''].filter(Boolean).join(' · ');
}
function kaopuGpuProblem(driverLog){return Error(typeof driverLog==='string'?driverLog:'');}
function kaopuReadyFrame(){
  if(kaopuDiagnostics.status!=='ready')kaopuDiagnostics.elapsedMs=Math.round(performance.now()-kaopuDiagnostics.startedAt);
  kaopuDiagnostics.status='ready';
  kaopuStage('ready','');
}
function kaopuContextPreference(){
  const preference=${controls}.powerPreference;
  return ['default','low-power','high-performance'].includes(preference)?preference:'high-performance';
}
window.KAOPU_R13_DISPOSE_BOOT=()=>{
  kaopuDisposed=true;
  ready=false;dirty=false;running=false;
  if(gl&&!gl.isContextLost())gl.getExtension('WEBGL_lose_context')?.loseContext();
};
`;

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
    [`const STORAGE_KEY = '${studyKey}';`, `const STORAGE_KEY = '${studyKey}_R13';`],
    ["const VERSION = 'study-r01';", "const VERSION = 'material-mother-rocks-r13';"],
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
    ['    const box = $(\'viewport\').getBoundingClientRect();\n    const ratio = Math.max(1, box.height) / Math.max(1, box.width);\n    const scale = Math.min(1, Math.sqrt((9 / 16) / ratio));\n    const width = Math.max(128, Math.round(quality.width * scale / 8) * 8);\n    const height = Math.max(72, Math.round(width * ratio));', `    const [width,height] = ${bridge}.frameSize(quality.width,${controls}.aspect,${controls}.compatibility);`],
    ['  function use(name) {', `  function use(name) {\n    name = ${bridge}.activeShader(name,sources,${controls});`],
    ['    if (!programs.has(name)) {\n      const program = gl.createProgram();', `    if (!programs.has(name)) {\n      kaopuStage('program',name);\n      const program = gl.createProgram();\n      if(!program)throw kaopuGpuProblem('无法创建程序句柄');`],
    ['    const shader = gl.createShader(type);', `    kaopuStage(type===gl.VERTEX_SHADER?'vertex':'fragment');\n    const shader = gl.createShader(type);\n    if(!shader)throw kaopuGpuProblem('无法创建着色器句柄');`],
    ['    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));', '    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw kaopuGpuProblem(gl.getShaderInfoLog(shader));'],
    ['      gl.linkProgram(program);\n      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));', `      kaopuStage('link');\n      gl.linkProgram(program);\n      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw kaopuGpuProblem(gl.getProgramInfoLog(program));`],
    ['    const postWeight = spatialPass(width, height), error = gl.getError();', `    const postWeight = spatialPass(width, height);\n    kaopuStage('draw','iq-study.frag');\n    const error = gl.getError();`],
    ['      if (dirty && time - lastDraw > 40)', `      if (${bridge}.advance(${controls},dt)) dirty = true;\n      if (dirty && performance.now() - lastDraw > ${bridge}.frameInterval(quality.width) && ${bridge}.animationReady(gl))`],
    ['      bufferW = width; bufferH = height;', "      kaopuStage('framebuffer','');\n      bufferW = 0; bufferH = 0;"],
    ['      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);', `      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      const allocationError = gl.getError();
      if (allocationError !== gl.NO_ERROR) throw Error('岩石采样缓冲区分配失败 · WebGL ' + allocationError);`],
    ["throw Error('采样缓冲区未完成');", "throw Error('采样缓冲区未完成');\n      bufferW = width; bufferH = height;"],
    ['  function fail(error) {\n    $(\'error\').textContent = \'渲染未完成：\' + (error.message || error);', `${renderDiagnostics}\n  function fail(error) {\n    $('error').textContent = '渲染未完成 · ' + kaopuReadFailure(error);\n    if(gl?.isContextLost())return;`],
    ["canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); ready = false; fail(Error('图形上下文中断，请刷新恢复已保存参数')); });", "canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); ready = false; dirty = false; setRunning(false); });"],
    [pushHistory, ''],
    ['new URLSearchParams(location.search)', 'new URL(document.baseURI).searchParams'],
    ["    gl = canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });", "    kaopuStage('context','');\n    gl = canvas.getContext('webgl2',{alpha:false,antialias:false,preserveDrawingBuffer:true,powerPreference:kaopuContextPreference()});"],
    ['    gl.bindVertexArray(gl.createVertexArray());', "    kaopuStage('geometry','');\n    const vertexArray=gl.createVertexArray();\n    if(!vertexArray)throw kaopuGpuProblem('驱动未分配顶点数组');\n    gl.bindVertexArray(vertexArray);"],
    [`      const response = await fetch(new URL(file, baseURL), { cache: 'no-cache' });\n      if (!response.ok) throw Error(file + ' HTTP ' + response.status);\n      sources[file] = await response.text();`, `      sources[file] = ${bridge}.source(await ${bridge}.read(new URL(file,baseURL)),file);`]
  ].reduce((controller, [before, after]) => replaceOnce(controller, before, after, '岩石 05–10'), source);
}

function patchStudio(source) {
  return [
    [`localStorage.getItem('${studioKey}')`, `localStorage.getItem('${studioKey}_R13')`],
    [`localStorage.setItem('${studioKey}',`, `localStorage.setItem('${studioKey}_R13',`],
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
    ['uDetailZoom:c.zoom,uInteractive:0};', `uDetailZoom:c.zoom,uInteractive:0,uKaopuWetIterationScale:1,...${bridge}.uniforms(${controls}, active)};`],
    ['const box=$(\'viewport\').getBoundingClientRect(),ratio=teacher?9/16:box.height/Math.max(1,box.width),scale=teacher?1:Math.min(1,Math.sqrt((9/16)/ratio)),w=Math.max(128,Math.round(quality.width*scale/8)*8),h=Math.max(72,Math.round(w*ratio));',`const [w,h]=${bridge}.frameSize(quality.width,${controls}.aspect,${controls}.compatibility);`],
    ['function use(name){if(!programs.has(name)){', 'function kaopuBeginProgram(name){'],
    ['const p=gl.createProgram(),vs=compile(',"kaopuStage('program',name);const p=gl.createProgram();if(!p)throw kaopuGpuProblem('无法创建程序句柄');const vs=compile("],
    ['const sh=gl.createShader(type);',"kaopuStage(type===gl.VERTEX_SHADER?'vertex':'fragment');const sh=gl.createShader(type);if(!sh)throw kaopuGpuProblem('无法创建着色器句柄');"],
    ['throw Error(gl.getShaderInfoLog(sh));','throw kaopuGpuProblem(gl.getShaderInfoLog(sh));'],
    ['gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));', `kaopuStage('link');gl.linkProgram(p);return {p,vs,fs};}
function kaopuCommitProgram(name,{p,vs,fs}){if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw kaopuGpuProblem(gl.getProgramInfoLog(p));`],
    ['programs.set(name,{p,u});}const q=programs.get(name);gl.useProgram(q.p);return q;}', `programs.set(name,{p,u});}
let kaopuWetExtension=null,kaopuVariantPending=null;
const kaopuRejectedVariants=new Set();
function kaopuProgramName(name){return ${bridge}.activeShader(name,sources,${controls},states.wet);}
function use(name){
  name=kaopuProgramName(name);
  if(!programs.has(name))kaopuCommitProgram(name,kaopuBeginProgram(name));
  const q=programs.get(name);gl.useProgram(q.p);return q;
}
async function kaopuPrelinkWet(name,extension){
  const pending=kaopuBeginProgram(name);
  if(extension){
    const started=performance.now();
    kaopuDiagnostics.pendingLink=true;
    try{
      for(;;){
        if(kaopuDisposed||gl.isContextLost())throw new DOMException('岩石图形上下文已退出','AbortError');
        if(gl.getProgramParameter(pending.p,extension.COMPLETION_STATUS_KHR))break;
        if(performance.now()-started>180000)throw Error('驱动未在等待时间内完成着色器链接');
        await new Promise(resolve=>setTimeout(resolve,32));
      }
    }finally{kaopuDiagnostics.pendingLink=false;}
  }
  kaopuCommitProgram(name,pending);
}
function kaopuWetLinkNotice(pending,error){
  const detail=error ? {pending,error} : {pending};
  window.dispatchEvent(new CustomEvent('kaopu-wet-link',{detail}));
}
function kaopuCanDrawCurrentWet(){
  if(!kaopuWetExtension||!lastPacket||teacher||active!=='wet')return true;
  const name=kaopuProgramName('wet-studio.frag');
  if(programs.has(name))return true;
  if(kaopuVariantPending||kaopuRejectedVariants.has(name))return false;
  const redraw=()=>{
    kaopuVariantPending=null;
    if(!ready||kaopuDisposed)return;
    kaopuWetLinkNotice(false);
    try{draw();}catch(error){fail(error);}
  };
  kaopuWetLinkNotice(true);
  kaopuVariantPending=kaopuPrelinkWet(name,kaopuWetExtension).then(redraw,error=>{
    kaopuVariantPending=null;
    if(kaopuDisposed||error.name==='AbortError')return;
    kaopuRejectedVariants.add(name);
    fail(error);
    kaopuWetLinkNotice(false,kaopuReadFailure(error));
  });
  return false;
}`],
    ['function draw(){if(!ready)return;', 'function draw(){if(!ready)return;if(!kaopuCanDrawCurrentWet())return lastPacket;'],
    ['const postWeight=post?spatialPass(w,h):0;const e=gl.getError();',"const postWeight=post?spatialPass(w,h):0;kaopuStage('draw',name);const e=gl.getError();"],
    ['lastPacket={case:active',`${bridge}.frameQueued(gl,${controls},quality.width);kaopuReadyFrame();lastPacket={case:active`],
    ['if(dirty&&t-lastDraw>40)',`if(${bridge}.advance(${controls},dt))dirty=true;if(dirty&&performance.now()-lastDraw>${bridge}.frameInterval(quality.width)&&${bridge}.animationReady(gl))`],
    ['bufferW=w;bufferH=h;', "kaopuStage('framebuffer','');bufferW=0;bufferH=0;"],
    ['gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);', `gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);const allocationError=gl.getError();if(allocationError!==gl.NO_ERROR)throw Error('岩石采样缓冲区分配失败 · WebGL '+allocationError);`],
    ["throw Error('采样缓冲区未完成');", "throw Error('采样缓冲区未完成');bufferW=w;bufferH=h;"],
    ["function fail(e){$('error').textContent='渲染未完成：'+(e.message||e);", `${renderDiagnostics}\nfunction fail(e){$('error').textContent='渲染未完成 · '+kaopuReadFailure(e);if(gl?.isContextLost())return;`],
    ["canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();ready=false;fail(Error('图形上下文中断，请刷新恢复已保存参数'));});", "canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();ready=false;running=false;dirty=false;$('rotate').textContent='自动旋转';});"],
    ['version:16,ready:true,select,draw,', 'version:16,get ready(){return ready;},select,draw,'],
    ['if(push)history.pushState({},\'\',new URL(\'?case=\'+id+\'&v=r16\',location.href));', ''],
    ["gl=canvas.getContext('webgl2',{alpha:false,antialias:false,preserveDrawingBuffer:true,powerPreference:'high-performance'});", "kaopuStage('context','');gl=canvas.getContext('webgl2',{alpha:false,antialias:false,preserveDrawingBuffer:true,powerPreference:kaopuContextPreference()});"],
    ['gl.bindVertexArray(gl.createVertexArray());',"kaopuStage('geometry','');const vertexArray=gl.createVertexArray();if(!vertexArray)throw kaopuGpuProblem('驱动未分配顶点数组');gl.bindVertexArray(vertexArray);"],
    ['ready=true;select(new URLSearchParams(location.search).get(\'case\')||\'wet\',false);draw();requestAnimationFrame(tick);',`const requestedCase=new URL(document.baseURI).searchParams.get('case')||'wet';
if(requestedCase==='wet'){
  kaopuWetExtension=gl.getExtension('KHR_parallel_shader_compile');
  await kaopuPrelinkWet(kaopuProgramName('wet-studio.frag'),kaopuWetExtension);
  await kaopuPrelinkWet('post.frag',kaopuWetExtension);
}
ready=true;select(requestedCase,false);draw();requestAnimationFrame(tick);`],
    ["const files=['wet-studio.frag','iq-studio.frag','volcanic-studio.frag','analytic-studio.frag','wet-material-baseline.frag','iq-baseline.frag','volcanic-teacher.frag','analytic-teacher.frag','post.frag'];", "const files=[new URL(document.baseURI).searchParams.get('case')+'-studio.frag','post.frag'];"],
    ["const r=await fetch(new URL(f,base),{cache:'no-cache'});if(!r.ok)throw Error(f+' HTTP '+r.status);sources[f]=await r.text();",`sources[f]=${bridge}.source(await ${bridge}.read(new URL(f,base)),f);`]
  ].reduce((controller, [before, after]) => replaceOnce(controller, before, after, '岩石 01–04'), source)
    .replaceAll('new URLSearchParams(location.search)', 'new URL(document.baseURI).searchParams');
}

function removeComparison(source) {
  return source
    .replace(/,teacher:'[^']+'/g,'')
    .replace(/,url:'https:[^']+'/g,'')
    .replace(',teacher=false,',',')
    .replace('running=false;teacher=false;active=id;','running=false;active=id;')
    .replace(',ref=teacher;',';')
    .replace('uSharedRig:ref?0:1','uSharedRig:1')
    .replace('const a=ref?defaults.wet:s;', 'const a=s;')
    .replace('const a=ref?defaults.iq:s;', 'const a=s;')
    .replace('uBaseline:ref?1:0,','')
    .replace('!teacher&&quality.post!==false','quality.post!==false')
    .replace("teacher?meta[active].teacher:active+'-studio.frag'", "active+'-studio.frag'")
    .replace("teacher?'老师原灯光':",'')
    .replace(/\$\('sourceInfo'\)\.textContent=[^;]+;/,'')
    .replace('showTab(tab);updateComparison();','showTab(tab);')
    .replace(/^function updateComparison\(\)[^\n]+\n/m,'')
    .replace(/\$\('teacherCompare'\)\.onclick=\(\)=>\{[^}]+\};/,'')
    .replaceAll('if(teacher)return;','')
    .replace('if(teacher||!pointers.has(e.pointerId))', 'if(!pointers.has(e.pointerId))')
    .replace('if(running&&!teacher)', 'if(running)')
    .replace('||teacher||active', '||active')
    .replace(',running,teacher,frames', ',running,frames')
    .replace("['shapeSeed','形状种子',0,99,1]", "['shapeSeed','切面偏移',0,99,1]")
    .replace('version:16,get ready()', 'version:13,get ready()');
}

export function prepareStudentRuntime(code,study) {
  const source=replaceOnce(code.replaceAll('\r\n','\n'),'document.currentScript.src','document.baseURI','学生岩石工作室');
  const result=study?patchStudy(source):removeComparison(patchStudio(source));
  if(/teacher|baseline\.frag|https?:\/\//i.test(result))throw Error('学生运行时含外部对照入口');
  return result;
}
