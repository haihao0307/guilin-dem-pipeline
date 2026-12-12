// Material Mother R15 student runtime. Source and license boundaries are in ../ROCK_FUNCTIONS.md.
'use strict';
(async()=>{
const $=id=>document.getElementById(id),copy=x=>JSON.parse(JSON.stringify(x)),clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const base=new URL('./',document.baseURI),canvas=$('canvas');let sceneTexture=null,sceneBuffer=null,sceneDepth=null,bufferW=0,bufferH=0;let plantLayer=null,plantSamples=null,gl=null,shaderPrograms,sources={},active='wet',tab='surface',ready=false,running=false,dirty=true,frames=0,lastTick=0,lastDraw=0,fps=0,lastPacket=null;
const palette=[['暖褐','#73513b','#bf9e78'],['砂米','#a49578','#e3d4b6'],['冷灰','#636d75','#bdc6cf'],['炭黑','#22272c','#626b72'],['铁锈红','#7f3324','#cf8660'],['赭黄','#8b601c','#d8b661'],['青绿','#285f52','#8fba98'],['蓝灰','#334c72','#96b1ce'],['灰紫','#65455f','#b7a0b8'],['象牙白','#b1ac9c','#ece5d5']];
const iqColors=['#b4b4b4','#b8aa98','#909ba8','#4f565c','#b87c62','#b3a170','#729587','#7a90ad','#958092','#d1cbc0'];
const raw=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255),linear=h=>raw(h).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4),hex=v=>'#'+v.map(x=>Math.round(clamp(x,0,1)*255).toString(16).padStart(2,'0')).join('');
const cameraDefault={wet:{yaw:-1.155,pitch:.2,distance:2.8,lens:2,target:[0,0,0],zoom:1,pan:[0,0]},iq:{yaw:0,pitch:Math.atan2(.3,1.5),distance:Math.hypot(.3,1.5),lens:1.7,target:[0,0,0],zoom:1,pan:[0,0]},volcanic:{yaw:Math.PI/2,pitch:Math.atan2(1.95,4),distance:Math.hypot(1.95,4),lens:2.7,target:[0,-.35,0],zoom:1,pan:[0,0]},analytic:{yaw:Math.PI/2,pitch:Math.atan2(2.4,3),distance:Math.hypot(2.4,3),lens:1.7,target:[0,0,0],zoom:1,pan:[0,0]}};
const surfaceDefault={base:'#b7b0a0',grain:'#ded8c9',roughness:.78,wet:0,moss:0,lichen:0,crack:0,crackScale:1.35,seed:11,exposure:1,specular:1,cavity:.65,view:0,palette:-1};
const defaults={...copy(window.KAOPU_DEFAULTS),volcanic:{...surfaceDefault},analytic:{...surfaceDefault,base:'#c1c2bd',grain:'#e0dfd5',roughness:.85,cavity:.45}};
const rigDefault={keyTint:'#ffffff',fillTint:'#ffffff',keyPower:1,fillPower:1,keyAngles:[0,0],fillAngles:[0,0],background:'#44484d'};
let states=copy(defaults),cameras=copy(cameraDefault),rig=copy(rigDefault),quality={width:640,samples:2,filter:1,post:true};
function like(v,r){if(Array.isArray(r))return Array.isArray(v)&&v.length===r.length&&r.every((x,i)=>like(v[i],x));if(r&&typeof r==='object')return v&&typeof v==='object'&&Object.keys(r).every(k=>like(v[k],r[k]));return typeof v===typeof r&&(typeof v!=='number'||Number.isFinite(v)&&Math.abs(v)<10000);}
const studioStorage='KAOPU_MATERIAL_STUDIO_R20';
try{const saved=JSON.parse(localStorage.getItem(studioStorage)??localStorage.getItem('KAOPU_MATERIAL_STUDIO_R19')??localStorage.getItem('KAOPU_MATERIAL_STUDIO_R18')??localStorage.getItem('KAOPU_MATERIAL_R16_R13')??'null');if(saved?.version===16&&like(saved.states,defaults)&&like(saved.cameras,cameraDefault)&&like(saved.rig,rigDefault)&&[0,480,640,960,2560,3840].includes(saved.quality?.width)&&[1,2].includes(saved.quality?.samples)){states=copy(saved.states);cameras=copy(saved.cameras);rig=copy(saved.rig);quality={width:saved.quality.width,samples:saved.quality.samples,filter:1,post:true};for(const c of Object.values(cameras)){c.pitch=clamp(c.pitch,-1.35,1.35);c.zoom=clamp(c.zoom,.35,5);}}}catch{}
// Wet Stone includes the original ground plane at y=-0.9. A saved eye below
// that plane intersects it at t=0 and produces only the backdrop. Recover only
// that impossible observation state; preserve every material, light and quality.
Object.assign(quality, window.KAOPU_R13_SURFACE.initialQuality);
const wetEyeY=c=>Math.sin(c.pitch)*c.distance+c.target[1];
const wetPitchMin=c=>Math.asin(clamp((-.85-c.target[1])/c.distance,-.975,.975));
let wetCameraRecovered=false;
if(wetEyeY(cameras.wet)<=-.89){cameras.wet=copy(cameraDefault.wet);wetCameraRecovered=true;}
const snapshot = window.KAOPU_R13_SURFACE.restoreState;
if (snapshot && Object.hasOwn(defaults, snapshot.caseId)) {
  const id = snapshot.caseId;
  if (like(snapshot.material, defaults[id])) states[id] = copy(snapshot.material);
  if (like(snapshot.camera, cameraDefault[id])) cameras[id] = copy(snapshot.camera);
  if (like(snapshot.rig, rigDefault)) rig = copy(snapshot.rig);
  if (id === 'wet') wetCameraRecovered = false;
}
function clampCameraPitch(c,p){return clamp(p,active==='wet' && !window.KAOPU_R13_SURFACE.shadowOnly ? wetPitchMin(c) : -1.35,1.35);}
const meta={wet:{title:'01 / Wet Stone',source:'Alexander Alekseev（TDM）· Wet stone · 2014 · CC BY-NC-SA 3.0'},iq:{title:'02 / IQ 岩石',source:'Inigo Quilez（iq）· 岩石与平滑裁切研究 · CC BY-NC-SA 3.0'},volcanic:{title:'03 / 火山岩',source:'Inigo Quilez（iq）· Sphere FBM · 2019 · MIT'},analytic:{title:'04 / 三维解析石头',source:'Inigo Quilez（iq）· Analytic Normals 3D · 2016 · MIT'}};
const get=(o,p)=>p.split('.').reduce((a,k)=>a[k],o),set=(o,p,v)=>{let a=p.split('.'),k=a.pop();a.reduce((x,y)=>x[y],o)[k]=v;};
function mark(){dirty=true;save();}let saveTimer;function flushSave(){clearTimeout(saveTimer);try{localStorage.setItem(studioStorage,JSON.stringify({version:16,states,cameras,rig,quality}));}catch{}}function save(){clearTimeout(saveTimer);saveTimer=setTimeout(flushSave,400);}window.addEventListener('pagehide',flushSave);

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
function kaopuReadyFrame(){
  if(kaopuDiagnostics.status!=='ready')kaopuDiagnostics.elapsedMs=Math.round(performance.now()-kaopuDiagnostics.startedAt);
  kaopuDiagnostics.status='ready';
  kaopuStage('ready','');
}
function kaopuContextPreference(){
  const preference=window.KAOPU_R13_SURFACE.powerPreference;
  return ['default','low-power','high-performance'].includes(preference)?preference:'high-performance';
}
window.KAOPU_R13_DISPOSE_BOOT=()=>{
  kaopuDisposed=true;
  ready=false;dirty=false;running=false;
  plantLayer?.dispose();
  if(gl&&!gl.isContextLost())gl.getExtension('WEBGL_lose_context')?.loseContext();
};

function fail(e){$('error').textContent='渲染未完成 · '+kaopuReadFailure(e);if(gl?.isContextLost())return;$('error').hidden=false;console.error(e);running=false;dirty=false;}
function cameraUniform(c){const cp=Math.cos(c.pitch),pos=[Math.sin(c.yaw)*cp,Math.sin(c.pitch),Math.cos(c.yaw)*cp].map((v,i)=>v*c.distance+c.target[i]);return {uCameraOrigin:pos,uCameraTarget:c.target,uCameraLens:c.lens*Math.min(1,(canvas.width/canvas.height)/1.3),uInspectZoom:c.zoom,uInspectPan:c.pan,uFilterStrength:quality.filter};}
function uniforms(){const s=states[active],c=cameras[active];const v={iResolution:[canvas.width,canvas.height,1],iTime:active==='wet'?3.85:0,iFrame:0,...cameraUniform(c),uSharedRig:1,uRigLook:0,uKeyTint:raw(rig.keyTint),uFillTint:raw(rig.fillTint),uKeyPower:rig.keyPower,uFillPower:rig.fillPower,uKeyAngles:rig.keyAngles,uFillAngles:rig.fillAngles,uBackground:linear(rig.background),uHD:1,uAASamples:quality.samples,uDetailZoom:c.zoom,uInteractive:0,uKaopuWetIterationScale:1,...parent.KAOPU_R13_ROCK_SHADER.uniforms(window.KAOPU_R13_SURFACE, active)};
if(active==='wet'){const a=s;Object.assign(v,{iMouse:[a.yaw*100,(2-a.pitch)*100,1,0],uRoughness:a.roughness,uWet:a.wet,uCrack:a.crack,uCrackWidth:a.crackWidth,uCrackScale:a.crackScale,uMoss:a.moss,uRelief:a.relief,uLichen:a.lichen,uSeed:a.seed,uExposure:a.exposure,uLight:a.light,uZoom:1,uPBR:1,uView:[0,1,3,2,6][a.view]||0,uBase:linear(palette[a.palette][1]),uGrain:linear(palette[a.palette][2])});}
else if(active==='iq'){const a=s;Object.assign(v,{uYaw:a.yaw,uPitch:a.pitch,uIQK:a.k,uDisp:a.displacement,uTone:a.tone,uPlanes:a.planes,uChannel:a.view===2?2:0,uMethod:a.method,uLook:a.look,uShapeSeed:a.shapeSeed,uNoiseSeed:a.noiseSeed,uShapeScale:a.scale,uCutStrength:a.cut,uBaseRaw:a.base,uMineralLow:a.low,uMineralHigh:a.high,uPatinaColor:a.patina,uMicaTint:a.mica,uGrainColor:a.grain,uSurfaceView:a.view===1?1:a.view>=4?a.view-2:0,uSpecularScale:a.specular,uMicro:a.micro,uSurfaceRough:a.surfaceRough,uSurfaceWet:a.surfaceWet,uMicaDark:a.micaDark,uMicaReflect:a.micaReflect});for(const[u,k]of[['uLayerOn','on'],['uLayerStrength','strength'],['uLayerScale','scale'],['uLayerCover','cover'],['uLayerSeed','seed']])v[u]=a.layers.map(x=>k==='on'?(x[k]?1:0):x[k]);}
else Object.assign(v,{uBase:linear(s.base),uGrain:linear(s.grain),uRoughness:s.roughness,uWet:s.wet,uMoss:s.moss,uLichen:s.lichen,uCrack:s.crack,uCrackScale:s.crackScale,uSeed:s.seed,uExposure:s.exposure,uSpecular:s.specular,uCavity:s.cavity,uView:s.view});return v;}
function shaderName(file,bare=false) {
  return parent.KAOPU_R13_ROCK_SHADER.activeShader(file,sources,window.KAOPU_R13_SURFACE,{wetState:states.wet,bare});
}
function reportEffects(detail) {
  window.dispatchEvent(new CustomEvent('kaopu-effects-link',{detail}));
  if (active==='wet') window.dispatchEvent(new CustomEvent('kaopu-wet-link',{detail}));
}
function targetBuffer(w,h){if(!sceneTexture){sceneTexture=gl.createTexture();sceneBuffer=gl.createFramebuffer();}if(bufferW!==w||bufferH!==h){kaopuStage('framebuffer','');bufferW=0;bufferH=0;gl.bindTexture(gl.TEXTURE_2D,sceneTexture);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);const allocationError=gl.getError();if(allocationError!==gl.NO_ERROR)throw Error('岩石采样缓冲区分配失败 · WebGL '+allocationError);gl.bindFramebuffer(gl.FRAMEBUFFER,sceneBuffer);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,sceneTexture,0);if(plantLayer){sceneDepth??=gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D,sceneDepth);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.DEPTH_COMPONENT24,w,h,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null);
        gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,sceneDepth,0);}if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('采样缓冲区未完成');bufferW=w;bufferH=h;}gl.bindFramebuffer(gl.FRAMEBUFFER,sceneBuffer);}
function beginPlantSamples(w,h) {
  if(w*h>1_850_000) return false;
  if(!plantSamples){
    const color=Array.from(gl.getInternalformatParameter(gl.RENDERBUFFER,gl.RGBA8,gl.SAMPLES));
    const depth=Array.from(gl.getInternalformatParameter(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,gl.SAMPLES));
    const samples=[4,2].find(n=>color.includes(n)&&depth.includes(n));
    plantSamples=samples?{samples,fbo:gl.createFramebuffer(),color:gl.createRenderbuffer(),depth:gl.createRenderbuffer()}:null;
    if(!plantSamples) plantSamples={samples:0};
  }
  const target=plantSamples;
  if(!target.samples) return false;
  gl.bindFramebuffer(gl.FRAMEBUFFER,target.fbo);
  if(target.w!==w||target.h!==h){
    for (const [buffer,format,slot] of [
      [target.color,gl.RGBA8,gl.COLOR_ATTACHMENT0],
      [target.depth,gl.DEPTH_COMPONENT24,gl.DEPTH_ATTACHMENT],
    ]) {
      gl.bindRenderbuffer(gl.RENDERBUFFER,buffer);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER,target.samples,format,w,h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER,slot,gl.RENDERBUFFER,buffer);
    }
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE||gl.getError()!==gl.NO_ERROR){
      target.samples=0;
      gl.bindFramebuffer(gl.FRAMEBUFFER,sceneBuffer);
      return false;
    }
    target.w=w;target.h=h;
  }
  return true;
}

function resolvePlantSamples(w,h) {
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER,plantSamples.fbo);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,sceneBuffer);
  gl.blitFramebuffer(0,0,w,h,0,0,w,h,gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT,gl.NEAREST);
}

function spatialPass(w,h,lens,unit){gl.bindFramebuffer(gl.FRAMEBUFFER,null);const fields=shaderPrograms.use('post.frag');gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,sceneTexture);gl.activeTexture(gl.TEXTURE5);gl.bindTexture(gl.TEXTURE_2D,sceneDepth);gl.activeTexture(gl.TEXTURE0);const weight=.2; /* Same modest spatial filter in all four cases; no temporal blending. */for(const[k,type,l]of fields){if(k==='uScene')gl.uniform1i(l,0);if(k==='uReliefDepth')gl.uniform1i(l,5);if(k==='uPlantLens')gl.uniform2f(l,lens,unit);if(k==='uTexel')gl.uniform2f(l,1/w,1/h);if(k==='uSpatialWeight')gl.uniform1f(l,weight);}gl.drawArrays(gl.TRIANGLES,0,3);return weight;}
function draw(){
  if(!ready) return;
  const runtime=parent.KAOPU_R13_ROCK_SHADER;
  const settings=window.KAOPU_R13_SURFACE;
  const file=active+'-studio.frag';
  const name=shaderPrograms.choose(shaderName(file),shaderName(file,true),!lastPacket);
  if(!name) return lastPacket;
  const [w,h]=runtime.frameSize(quality.width,settings.aspect,settings.compatibility,settings.displaySize);
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
  const post=quality.post!==false;
  if(post) targetBuffer(w,h);
  else gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  const fields=shaderPrograms.use(name),values=uniforms();
  const allowed=Boolean(plantLayer) && !values.uView && !values.uSurfaceView && !values.uChannel;
  const automatic=settings.overlays.greenMoss>0||settings.overlays.yellowGrass>0;
  plantLayer?.wake(values,automatic,allowed);
  settings.painted=!!plantLayer?.brush.painted;
  const paintPlants=allowed && (automatic||settings.painted) && plantLayer.state().ready && settings.overlays.mossGrowth>0;
  const multisample=paintPlants&&post&&beginPlantSamples(w,h);
  gl.viewport(0,0,w,h);
  const contact=paintPlants?plantLayer.groundContact(settings.overlays):{uPlantContact:[0,0]};
  runtime.bindPlantUniforms(gl,fields,{...values,...contact});
  if(paintPlants){gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.ALWAYS);}
  gl.drawArrays(gl.TRIANGLES,0,3);
  if(paintPlants){
    try {plantLayer.paint(values,settings.overlays);}
    finally {gl.disable(gl.DEPTH_TEST);}
  }
  if(multisample) resolvePlantSamples(w,h);
  const postWeight=post?spatialPass(w,h,values.uCameraLens*values.uInspectZoom,paintPlants?plantLayer.state().unit:0):0;
  kaopuStage('draw',name);
  const e=gl.getError();
  if(e) throw Error('WebGL '+e);
  runtime.frameQueued(gl,settings,quality.width,paintPlants);
  kaopuReadyFrame();
  lastPacket={case:active,program:name,uniforms:copy(values),running,postWeight,plantSamples:multisample?plantSamples.samples:1};
  shaderPrograms.drawn(name);frames++;dirty=false;
  const now=performance.now();fps=lastDraw?1000/(now-lastDraw):0;lastDraw=now;
  $('renderInfo').textContent=`${w} × ${h} · ${quality.samples*quality.samples}次空间采样 · ${running?Math.round(fps)+' FPS · 动静同路径':'动静同路径'}`;
  $('zoomLabel').textContent=Math.round(cameras[active].zoom*100)+'%';
}
function showTab(t){if((t==='shape'||t==='layers')&&active!=='iq')t='surface';tab=t;document.querySelectorAll('.controlPage').forEach(e=>e.hidden=e.id!==t);document.querySelectorAll('[data-tab]').forEach(b=>{b.classList.toggle('on',b.dataset.tab===t);b.hidden=['shape','layers'].includes(b.dataset.tab)&&active!=='iq';});}
function slider(target,path,label,min,max,step,scope='state'){const l=document.createElement('label');l.className='control';const obj=scope==='rig'?rig:states[active];l.innerHTML=`<span>${label}</span><input type="range" min="${min}" max="${max}" step="${step}" data-path="${path}" data-scope="${scope}" aria-label="${label}"><output></output>`;const input=l.querySelector('input'),output=l.querySelector('output');input.value=get(obj,path);output.textContent=Number(input.value).toFixed(step<.01?3:2);input.oninput=()=>{set(obj,path,+input.value);output.textContent=Number(input.value).toFixed(step<.01?3:2);mark();};$(target).append(l);}
function color(target,path,label,scope='state',array=false,isLinear=false){const obj=scope==='rig'?rig:states[active],l=document.createElement('label');l.className='control';l.innerHTML=`<span>${label}</span><input type="color" aria-label="${label}" data-color="${path}"><output></output>`;const input=l.querySelector('input');input.value=array?hex(isLinear?get(obj,path).map(v=>v<=.0031308?12.92*v:1.055*v**(1/2.4)-.055):get(obj,path)):get(obj,path);input.oninput=()=>{set(obj,path,array?(isLinear?linear(input.value):raw(input.value)):input.value);mark();};$(target).append(l);}
function paletteApply(i){const s=states[active];if(active==='wet')s.palette=i;else if(active==='iq'){s.base=raw(iqColors[i]);const ratio=s.base.map(x=>(x/(180/255))**3);for(const k of['low','high','patina'])s[k]=defaults.iq[k].map((x,j)=>Math.min(1,x*ratio[j]));}else{s.base=palette[i][1];s.grain=palette[i][2];s.palette=i;}build();mark();}
function preset(mode){const s=states[active];if(active==='iq'){s.surfaceWet=mode==='wet'?.8:0;s.surfaceRough=mode==='dry'?1.7:1;if(mode==='weather'){s.layers[1].on=true;s.layers[1].strength=.5;}else if(mode==='original')states.iq=copy(defaults.iq);}else{const value={dry:{wet:0,roughness:.9,moss:0,lichen:0},wet:{wet:.85,roughness:.62,moss:0,lichen:0},cracked:{wet:.12,roughness:.86,crack:.04,moss:0,lichen:0},forest:{wet:.78,roughness:.72,crack:.045,moss:.63,lichen:.6},moss:{wet:.25,roughness:.86,moss:.75,lichen:0},lichen:{wet:.05,roughness:.9,moss:0,lichen:.85},original:defaults[active]}[mode];Object.assign(s,copy(value));}build();mark();}
function build(){for(const id of ['palettes','presets','surfaceControls','shapeControls','layerControls','lightControls'])$(id).replaceChildren();$('caseTitle').textContent=meta[active].title;document.querySelectorAll('[data-case]').forEach(b=>b.classList.toggle('on',b.dataset.case===active));palette.forEach((p,i)=>{const b=document.createElement('button');b.type='button';b.innerHTML=`<i style="background:linear-gradient(90deg,${p[1]},${p[2]})"></i>${p[0]}`;b.onclick=()=>paletteApply(i);$('palettes').append(b);});
const presets=active==='wet'?[['original','默认表面'],['dry','干燥粗石'],['wet','雨后湿石'],['cracked','开裂石'],['moss','青苔覆盖'],['lichen','地衣风化'],['forest','潮湿苔裂叠层']]:active==='iq'?[['original','原云母'],['dry','干燥'],['wet','湿润'],['weather','风化斑']]:[['original','默认表面'],['dry','干燥'],['wet','湿润'],['moss','青苔'],['lichen','地衣']];for(const[k,label]of presets){const b=document.createElement('button');b.type='button';b.textContent=label;b.dataset.preset=k;b.onclick=()=>preset(k);$('presets').append(b);}
if(active==='wet')for(const x of [['roughness','粗糙度',.1,.95,.01],['wet','湿润 / 水膜',0,1,.01],['crack','裂纹深度',0,.075,.001],['crackWidth','裂纹宽度',.004,.04,.001],['crackScale','裂纹密度',.65,3,.01],['moss','青苔覆盖',0,1,.01],['relief','苔层厚度',0,.035,.001],['lichen','地衣覆盖',0,1,.01],['exposure','材质曝光',.4,2.5,.01],['seed','表面分布种子',1,99,1]])slider('surfaceControls',...x);
else if(active==='iq'){color('surfaceControls','base','底色','state',true);for(const x of [['tone','底色亮度',.4,2,.02],['specular','高光强度',0,4,.05],['surfaceRough','粗糙 / 反光宽窄',.35,2.5,.01],['surfaceWet','湿润响应',0,1,.01],['micaDark','云母暗斑',0,1,.01],['micaReflect','云母反光',0,2.5,.01]])slider('surfaceControls',...x);for(const x of [['shapeSeed','切面偏移',0,99,1],['planes','裁切面数量',1,28,1],['cut','裁切距离',.7,1.2,.01],['k','裁切平滑',0,.075,.0025],['displacement','原噪声位移',0,1,.02],['noiseSeed','噪声种子',0,99,1],['scale.0','尺度 X',.7,1.3,.01],['scale.1','尺度 Y',.7,1.3,.01],['scale.2','尺度 Z',.7,1.3,.01],['micro','额外微起伏',0,1,.01]])slider('shapeControls',...x);const names=['矿物底色斑','棕色风化斑','云母暗斑 / 反光','细颗粒'];for(let i=0;i<4;i++){const box=document.createElement('div');box.id='layer'+i;box.className='layer';box.innerHTML=`<h4><label><input type="checkbox" aria-label="${names[i]}开关"> ${names[i]}</label></h4>`;const ck=box.querySelector('input');ck.checked=states.iq.layers[i].on;ck.onchange=()=>{states.iq.layers[i].on=ck.checked;mark();};$('layerControls').append(box);for(const x of [['strength','强度',0,1,.01],['scale','频率',.5,160,.1],['cover','覆盖',0,1,.01],['seed','种子',0,99,1]])slider(box.id,`layers.${i}.${x[0]}`,...x.slice(1));if(i===0){color(box.id,'low','矿物暗色','state',true,true);color(box.id,'high','矿物亮色','state',true,true);}else color(box.id,['','patina','mica','grain'][i],['','风化斑色','云母乘色','颗粒色'][i],'state',true,i!==2);}}
else{color('surfaceControls','base','基底色');color('surfaceControls','grain','颗粒色');for(const x of [['roughness','粗糙度',.16,.98,.01],['wet','湿润 / 水膜',0,1,.01],['specular','高光强度',0,2,.02],['cavity','孔洞遮蔽',0,1,.01],['moss','青苔显色',0,1,.01],['lichen','地衣显色',0,1,.01],['crack','裂纹显色',0,1,.01],['crackScale','裂纹尺度',.65,3,.01],['exposure','材质曝光',.4,2.5,.01],['seed','表面分布种子',1,99,1]])slider('surfaceControls',...x);}
for(const x of [['keyTint','主光乘色'],['fillTint','次光乘色'],['background','背景色']])color('lightControls',...x,'rig');for(const x of [['keyPower','主光强度',0,2,.01],['fillPower','次光强度',0,2,.01],['keyAngles.0','主光水平',-2,2,.01],['keyAngles.1','主光俯仰',-1,1,.01],['fillAngles.0','次光水平',-2,2,.01],['fillAngles.1','次光俯仰',-1,1,.01]])slider('lightControls',...x,'rig');
const channels=active==='iq'?[[0,'完整材质'],[1,'底色'],[2,'表面法线'],[4,'矿物层'],[5,'风化层'],[6,'云母层'],[7,'颗粒层']]:[[0,'完整材质'],[1,'底色'],[2,'表面法线'],[3,'粗糙度'],[4,'孔洞遮蔽 / AO']];$('channel').replaceChildren();for(const[v,label]of channels)$('channel').add(new Option(label,v));$('channel').value=states[active].view;$('resolution').value=quality.width;$('samples').value=quality.samples;showTab(tab);}
function select(id,push=true){if(!meta[id])id='wet';running=false;active=id;$('rotate').textContent='自动旋转';build();dirty=true;}
function zoom(f){cameras[active].zoom=clamp(cameras[active].zoom*f,.35,5);mark();}
for(const b of document.querySelectorAll('[data-case]'))b.onclick=()=>select(b.dataset.case);for(const b of document.querySelectorAll('[data-tab]'))b.onclick=()=>showTab(b.dataset.tab);window.addEventListener('popstate',()=>select(new URL(document.baseURI).searchParams.get('case')||'wet',false));
$('rotate').onclick=()=>{running=!running;$('rotate').textContent=running?'暂停旋转':'自动旋转';dirty=true;};$('cameraReset').onclick=()=>{cameras[active]=copy(cameraDefault[active]);running=false;$('rotate').textContent='自动旋转';mark();};$('zoomIn').onclick=()=>zoom(1.2);$('zoomOut').onclick=()=>zoom(1/1.2);$('resetMaterial').onclick=()=>{states[active]=copy(defaults[active]);build();mark();};$('toggleControls').onclick=()=>{document.body.classList.toggle('controlsHidden');$('toggleControls').textContent=document.body.classList.contains('controlsHidden')?'显示控制室':'收起控制室';dirty=true;};$('fullscreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch(e){fail(e);}};document.addEventListener('fullscreenchange',()=>{$('fullscreen').textContent=document.fullscreenElement?'退出全屏':'全屏观察';dirty=true;});
$('resolution').onchange=e=>{quality.width=+e.target.value;mark();};$('samples').onchange=e=>{quality.samples=+e.target.value;mark();};$('channel').onchange=e=>{states[active].view=+e.target.value;mark();};$('rigReset').onclick=()=>{rig=copy(rigDefault);build();mark();};$('keyOnly').onclick=()=>{rig.keyPower=1;rig.fillPower=0;build();mark();};$('fillOnly').onclick=()=>{rig.keyPower=0;rig.fillPower=1;build();mark();};$('bothLights').onclick=()=>{rig.keyPower=1;rig.fillPower=1;build();mark();};
const pointers=new Map();let drag=null,pinch=0;canvas.addEventListener('pointerdown',e=>{canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,[e.clientX,e.clientY]);const c=cameras[active];drag={x:e.clientX,y:e.clientY,yaw:c.yaw,pitch:c.pitch,pan:c.pan.slice(),shift:e.shiftKey};if(pointers.size===2){const[a,b]=[...pointers.values()];pinch=Math.hypot(a[0]-b[0],a[1]-b[1]);drag=null;}running=false;$('rotate').textContent='自动旋转';});canvas.addEventListener('pointermove',e=>{if(!pointers.has(e.pointerId))return;pointers.set(e.pointerId,[e.clientX,e.clientY]);const c=cameras[active];if(pointers.size===2){const[a,b]=[...pointers.values()],d=Math.hypot(a[0]-b[0],a[1]-b[1]);if(pinch)zoom(d/pinch);pinch=d;return;}if(!drag)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(drag.shift)c.pan=[drag.pan[0]-2*dx/canvas.clientHeight,drag.pan[1]+2*dy/canvas.clientHeight];else{c.yaw=drag.yaw+dx*.006;c.pitch=clampCameraPitch(c,drag.pitch+dy*.005);}mark();});for(const name of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(name,e=>{pointers.delete(e.pointerId);drag=null;pinch=0;});canvas.addEventListener('wheel',e=>{e.preventDefault();zoom(Math.exp(-e.deltaY*.001));},{passive:false});window.addEventListener('resize',()=>dirty=true);canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();ready=false;running=false;dirty=false;$('rotate').textContent='自动旋转';});
function tick(t){if(kaopuDisposed)return;const dt=Math.min((t-lastTick)/1000,.05);lastTick=t;if(ready&&!document.hidden){if(running){cameras[active].yaw+=dt*.16;dirty=true;}if((plantLayer?.state().ready||shaderPrograms.status().active)&&parent.KAOPU_R13_ROCK_SHADER.advance(window.KAOPU_R13_SURFACE,dt))dirty=true;if(dirty&&performance.now()-lastDraw>parent.KAOPU_R13_ROCK_SHADER.frameInterval(quality.width||window.KAOPU_R13_SURFACE.displaySize.width)&&parent.KAOPU_R13_ROCK_SHADER.animationReady(gl)){try{draw();}catch(e){fail(e);}}}requestAnimationFrame(tick);}
try{const files=[new URL(document.baseURI).searchParams.get('case')+'-studio.frag','post.frag'];await Promise.all(files.map(async f=>{sources[f]=parent.KAOPU_R13_ROCK_SHADER.source(await parent.KAOPU_R13_ROCK_SHADER.read(new URL(f,base)),f);}));kaopuStage('context','');gl=canvas.getContext('webgl2',{alpha:false,antialias:false,preserveDrawingBuffer:true,powerPreference:kaopuContextPreference()});if(!gl)throw Error('WebGL2 未启动');kaopuStage('geometry','');const vertexArray=gl.createVertexArray();if(!vertexArray)throw Error('驱动未分配顶点数组');gl.bindVertexArray(vertexArray);const requestedCase=new URL(document.baseURI).searchParams.get('case')||'wet';
shaderPrograms=parent.KAOPU_R13_ROCK_SHADER.createRockPrograms(gl,sources,{
  stage:kaopuStage,disposed:()=>kaopuDisposed,redraw:()=>{dirty=true;},notice:reportEffects,
});
select(requestedCase,false);
const plantRuntime=parent.KAOPU_R13_ROCK_SHADER;
if(plantRuntime.plantProfile(active)){
  const file=active+'-studio.frag',sampler=file+'?plant-roots';
  sources[sampler]=()=>plantRuntime.plantSamplerSource(sources[file],file);
  plantLayer=plantRuntime.createPlantLayer(gl,active,shaderPrograms,sampler,vertexArray,{
    dirty:()=>{dirty=true;},
    notice:detail=>window.dispatchEvent(new CustomEvent('kaopu-plant-state',{detail})),
  });
}
kaopuDiagnostics.pendingLink=shaderPrograms.parallel;
try {
  await shaderPrograms.preload(shaderName(active+'-studio.frag',true),true);
  await shaderPrograms.preload('post.frag',true);
} finally {kaopuDiagnostics.pendingLink=false;}
ready=true;draw();requestAnimationFrame(tick);
if(wetCameraRecovered){const note=document.createElement('p');note.id='cameraRecoveryNotice';note.setAttribute('role','status');note.textContent='01 的旧镜头位于地面下，已恢复可见镜头；石头、表面参数和灯光均保留。';$('sceneSection').prepend(note);flushSave();}
window.KAOPU_STUDIO={version:13,get ready(){return ready;},select,draw,flushSave,wetCameraRecovered,getState:()=>copy({active,states,cameras,rig,quality,running,frames,fps}),packet:()=>copy(lastPacket),getEffectsStatus:()=>shaderPrograms.status(),getPlantStatus:()=>plantLayer?.state(),getPlantBrush:()=>plantLayer?.brush,stop:()=>{running=false;$('rotate').textContent='自动旋转';dirty=true;},setRunning:b=>{running=b;dirty=true;},setCamera:c=>{Object.assign(cameras[active],c);if(active==='wet')cameras.wet.pitch=clampCameraPitch(cameras.wet,cameras.wet.pitch);dirty=true;draw();},setQuality:q=>{Object.assign(quality,q);dirty=true;draw();},setRig:r=>{Object.assign(rig,r);build();dirty=true;draw();},setValues:v=>{Object.assign(states[active],v);build();dirty=true;draw();},renderSamePose:motion=>{running=motion;draw();return copy(lastPacket);},pixels:()=>{const a=new Uint8Array(canvas.width*canvas.height*4);gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,a);return Array.from(a);},glError:()=>gl.getError(),sources};
}catch(e){fail(e);}
})();
