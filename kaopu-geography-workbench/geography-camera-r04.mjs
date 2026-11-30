export const cameraGLSL=`
uniform float uGeoOn;
uniform vec3 uGeoLook;
uniform vec3 uGeoOffset;
uniform vec3 uGeoMaterial;

vec3 geoRotate(vec3 ray){
  float cy=cos(uGeoLook.x), sy=sin(uGeoLook.x);
  float cp=cos(uGeoLook.y), sp=sin(uGeoLook.y);
  ray.yz=mat2(cp,sp,-sp,cp)*ray.yz;
  ray.xz=mat2(cy,-sy,sy,cy)*ray.xz;
  return ray;
}
vec3 geoLens(vec3 ray){
  return geoRotate(vec3(ray.xy/uGeoLook.z,ray.z));
}
`;

export function bindCamera(panel,canvas,scene,invalidate){
  const controller=new AbortController();
  const options={signal:controller.signal};
  const toggle=panel.querySelector('[data-camera]');
  const home=panel.querySelector('[data-camera-home]');
  const move=panel.querySelector('[data-camera-move]');
  const view=panel.querySelector('[data-camera-zoom]');
  const meters=panel.querySelector('[data-camera-position]');
  const materials=panel.querySelector('[data-material-controls]');
  const inputs=Array.from(materials.querySelectorAll('input'));
  const extent=scene.travel??[3,2,8];
  const stride=scene.stride??.32;
  let active=false,yaw=0,pitch=0,zoom=1,drag=null;
  const offset=[0,0,0], material=inputs.map(input=>Number(input.value));

  function update(){
    toggle.textContent=active?'返回原镜头':'自由观察';
    toggle.setAttribute('aria-pressed',String(active));
    home.disabled=!active;
    view.disabled=!active;
    view.value=zoom;
    move.hidden=!active;
    if(meters){
      meters.value='位置 '+offset.map(x=>x.toFixed(1)).join(' / ');
    }
    canvas.classList.toggle('geo-free-camera',active);
    canvas.dataset.cameraMode=active?'free':'original';
    canvas.dataset.cameraPose=[yaw,pitch,zoom,...offset].map(x=>x.toFixed(4)).join(',');
    invalidate();
  }
  function clear(){
    yaw=pitch=0;
    zoom=1;
    offset.fill(0);
  }
  function step(x,y,z){
    active=true;
    const cy=Math.cos(yaw),sy=Math.sin(yaw);
    const delta=[(x*cy+z*sy)*stride,y*stride,(-x*sy+z*cy)*stride];
    if(scene.pathCamera){delta[0]=x*stride;delta[2]=z*stride;}
    for(let i=0;i<3;i++)offset[i]=Math.max(-extent[i],Math.min(extent[i],offset[i]+delta[i]));
    update();
  }
  canvas.tabIndex=0;
  canvas.setAttribute('aria-label','实时画面。拖动转向，滚轮或 W A S D 移动，Q E 升降');
  canvas.addEventListener('pointerdown',event=>{
    if(event.button!==0)return;
    canvas.focus({preventScroll:true});
    canvas.setPointerCapture(event.pointerId);
    drag={id:event.pointerId,x:event.clientX,y:event.clientY};
  },options);
  canvas.addEventListener('pointermove',event=>{
    if(drag?.id!==event.pointerId)return;
    const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
    if(!dx&&!dy)return;
    active=true;
    yaw+=dx*.004;
    yaw=Math.atan2(Math.sin(yaw),Math.cos(yaw));
    pitch=Math.max(-1.42,Math.min(1.42,pitch+dy*.004));
    drag={id:event.pointerId,x:event.clientX,y:event.clientY};
    update();
  },options);
  canvas.addEventListener('lostpointercapture',()=>{drag=null;},options);
  canvas.addEventListener('wheel',event=>{
    event.preventDefault();
    step(0,0,event.deltaY<0?1:-1);
  },{...options,passive:false});
  const keys={w:[0,0,1],s:[0,0,-1],a:[-1,0,0],d:[1,0,0],q:[0,-1,0],e:[0,1,0],
    arrowup:[0,0,1],arrowdown:[0,0,-1],arrowleft:[-1,0,0],arrowright:[1,0,0]};
  canvas.addEventListener('keydown',event=>{
    const delta=keys[event.key.toLowerCase()];
    if(!delta)return;
    event.preventDefault();
    step(...delta);
  },options);
  toggle.addEventListener('click',()=>{active=!active;if(!active)clear();update();canvas.focus({preventScroll:true});},options);
  home.addEventListener('click',()=>{clear();update();},options);
  view.addEventListener('input',()=>{zoom=Number(view.value);update();},options);
  for(const button of move.querySelectorAll('button')){
    button.addEventListener('click',()=>step(0,0,Number(button.dataset.step)),options);
  }
  materials.hidden=scene.english!=='Wet Concrete';
  for(const [i,input] of inputs.entries())input.addEventListener('input',()=>{material[i]=Number(input.value);invalidate();},options);
  update();
  return {
    dispose:()=>controller.abort(),
    locate:(gl,program)=>['uGeoOn','uGeoLook','uGeoOffset','uGeoMaterial'].map(name=>gl.getUniformLocation(program,name)),
    apply:(gl,[enabled,look,position,surface])=>{
      gl.uniform1f(enabled,active?1:0);
      gl.uniform3f(look,yaw,pitch,zoom);
      gl.uniform3fv(position,offset);
      gl.uniform3fv(surface,material);
    }
  };
}

