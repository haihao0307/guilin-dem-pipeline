// Marks are kept in the rock's coordinate system. We retain only the gesture and
// its brush parameters across case switches, never the pixels or a display mesh.
const books = new Map();
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const normalise=a=>{const m=Math.hypot(...a)||1;return a.map(x=>x/m);};
const cross=([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x];

// Inverse of the perspective projection shared by the field, mantle and shoots.
// The returned centre always lies on the original carrier. Pick the displaced
// surface too, so a thick shoulder is still erasable after turning the rock.
export function pickSurface(surface,view,canvas,x,y){
  if(!surface||!view)return null;
  const rect=canvas.getBoundingClientRect(),o=view.uCameraOrigin;
  const f=normalise(view.uCameraTarget.map((c,i)=>c-o[i]));
  const right=normalise(cross(f,[0,1,0])),up=cross(right,f);
  const zoom=view.uCameraLens*view.uInspectZoom,pan=view.uInspectPan;
  const a=((2*(x-rect.left)/rect.width-1)*view.iResolution[0]/view.iResolution[1]+pan[0])/zoom;
  const b=((1-2*(y-rect.top)/rect.height)+pan[1])/zoom;
  const dx=f[0]+a*right[0]+b*up[0],dy=f[1]+a*right[1]+b*up[1],dz=f[2]+a*right[2]+b*up[2];
  const {points,normals,indices}=surface.skin;
  const raised=surface.raised;
  let best=Infinity,i0=-1,i1=-1,i2=-1,w1=0,w2=0;
  for(let t=0;t<indices.length;t+=3){
    const i=indices[t],j=indices[t+1],k=indices[t+2];
    const A=raised[i],B=raised[j],C=raised[k];
    const ex=B[0]-A[0],ey=B[1]-A[1],ez=B[2]-A[2];
    const hx=C[0]-A[0],hy=C[1]-A[1],hz=C[2]-A[2];
    const px=dy*hz-dz*hy,py=dz*hx-dx*hz,pz=dx*hy-dy*hx;
    const det=ex*px+ey*py+ez*pz;
    if(Math.abs(det)<1e-11)continue;
    const ox=o[0]-A[0],oy=o[1]-A[1],oz=o[2]-A[2];
    const u=(ox*px+oy*py+oz*pz)/det;
    if(u<0||u>1)continue;
    const qx=oy*ez-oz*ey,qy=oz*ex-ox*ez,qz=ox*ey-oy*ex;
    const v=(dx*qx+dy*qy+dz*qz)/det;
    if(v<0||u+v>1)continue;
    const z=(hx*qx+hy*qy+hz*qz)/det;
    if(z<=0||z>=best)continue;
    best=z;i0=i;i1=j;i2=k;w1=u;w2=v;
  }
  if(i0<0)return null;
  const mix=data=>[0,1,2].map(i=>(1-w1-w2)*data[i0][i]+w1*data[i1][i]+w2*data[i2][i]);
  return {point:mix(points),normal:normalise(mix(normals)),px:zoom*rect.height/(2*best)};
}

export function createPlantBrush(canvas,caseId,dirty) {
  const doc=canvas.ownerDocument,win=doc.defaultView;
  const controller=new AbortController();
  const listen=(node,name,fn)=>node.addEventListener(name,fn,{capture:true,signal:controller.signal});
  let surface,view,book=[],key='',tool='view',kind=0,radius=24,space=false,gesture,change;
  const saved=[...books.keys()].some(name=>name.startsWith(caseId+'/'));
  const cursor=doc.createElement('div');
  cursor.hidden=true;
  cursor.style.cssText='pointer-events:none;position:fixed;left:0;top:0;border:1px solid #f8fff5b8;box-shadow:0 0 0 1px #13161191;border-radius:50%;z-index:9999;box-sizing:border-box;transform:translate(-50%,-50%)';
  doc.body.append(cursor);
  function appearance(){
    canvas.style.cursor=tool==='view'?'':space?'grab':'crosshair';
    if(tool==='view'||space)cursor.hidden=true;
  }
  const touch=new Set();
  const info=()=>({tool,kind,radius,stamps:book.length,strokes:book.length?book.at(-1).stroke:0,
    painted:!!surface?.hasPaint,ready:!!surface});
  function configure(next){
    if(['view','paint','erase'].includes(next.tool))tool=next.tool;
    if(Number.isInteger(next.kind))kind=next.kind;
    if(Number.isFinite(next.radius))radius=clamp(Math.round(next.radius),6,50);
    appearance();
    change?.(info());
    dirty();
  }
  const pick=e=>pickSurface(surface,view,canvas,e.clientX,e.clientY);
  const scraping=e=>tool==='erase'||e.button===2||e.shiftKey;
  function preview(e,hit,erase){
    if(!hit||!surface||space||touch.size>1||e.pointerType==='touch'){cursor.hidden=true;return;}
    const diameter=2*(erase?1.35:1)*radius*.01*surface.unit*hit.px;
    Object.assign(cursor.style,{width:diameter+'px',height:diameter+'px',borderStyle:erase?'dashed':'solid',
      left:e.clientX+'px',top:e.clientY+'px'});
    cursor.hidden=false;
  }
  function stamp(hit,e) {
    if(!hit||!surface||!gesture)return;
    const r=radius*.01*surface.unit*(gesture.erase?1.35:1);
    const last=gesture.previous;
    const d=last?Math.hypot(...hit.point.map((x,i)=>x-last.point[i])):0;
    if(last&&d<r*.032)return;
    const now=performance.now();
    const velocity=last?Math.min(1,d*hit.px/(1.4*Math.max(4,now-gesture.time))):0;
    const steps=last&&d<3*r&&hit.normal.reduce((s,k,i)=>s+k*last.normal[i],0)>.35?
      clamp(Math.ceil(d/(.24*r)),1,24):1;
    for(let j=1;j<=steps;j++){
      const point=j===steps?hit.point:hit.point.map((x,i)=>last.point[i]+(x-last.point[i])*j/steps);
      const mark={point,normal:hit.normal,radius:r,kind:gesture.erase?-2:gesture.kind,
        velocity,seed:gesture.seed,stroke:gesture.stroke};
      if(!book.length)books.set(key,book);
      book.push(mark);surface.mark(mark,false);
    }
    gesture.previous=hit;gesture.time=now;
    dirty();
  }
  // Pass touch contacts through for the camera's pinch handling. In paint mode
  // a sweep may start in a hole in the carrier. Only Space or View turns it.
  listen(canvas,'pointerdown',e=>{
    if(tool==='view'||space||e.button===1)return;
    if(!surface||!view){
      e.stopImmediatePropagation();
      if(e.pointerType!=='touch')e.preventDefault();
      return;
    }
    if(e.pointerType==='touch')touch.add(e.pointerId);
    if(touch.size>1){gesture=null;cursor.hidden=true;return;}
    const hit=pick(e),sizing=e.ctrlKey||e.metaKey;
    if(e.pointerType!=='touch'){
      e.stopImmediatePropagation();e.preventDefault();
      try{canvas.setPointerCapture(e.pointerId);}catch{}
    }
    gesture={id:e.pointerId,seed:Math.floor(Math.random()*1e6),kind,erase:scraping(e),
      x:e.clientX,y:e.clientY,start:radius,sizing,origin:hit,stroke:(book.at(-1)?.stroke??0)+1};
    if(!sizing&&e.pointerType!=='touch')stamp(hit,e);
    preview(e,hit,gesture.erase);
  });
  let lastHover=0;
  listen(canvas,'pointermove',e=>{
    if(tool==='view'||space||!surface||touch.size>1)return;
    if(!gesture||gesture.id!==e.pointerId){
      if(e.buttons||e.pointerType==='touch'){cursor.hidden=true;return;}
      const at=performance.now();if(at-lastHover<18)return;
      lastHover=at;preview(e,pick(e),scraping(e));return;
    }
    e.stopImmediatePropagation();
    if(gesture.sizing){
      configure({radius:gesture.start*Math.exp((e.clientX-gesture.x)*.009)});
      preview({clientX:gesture.x,clientY:gesture.y},gesture.origin,gesture.erase);
      return;
    }
    const hit=pick(e);
    if(!gesture.previous&&gesture.origin&&e.pointerType==='touch')stamp(gesture.origin,e);
    gesture.origin=null;
    if(hit)stamp(hit,e);else gesture.previous=null;
    preview(e,hit,gesture.erase);
  });
  for(const name of ['pointerup','pointercancel','lostpointercapture'])listen(canvas,name,e=>{
    touch.delete(e.pointerId);
    if(gesture?.id!==e.pointerId)return;
    if(name==='pointerup'&&!gesture.sizing&&!gesture.previous&&e.pointerType==='touch'&&gesture.origin)stamp(gesture.origin,e);
    gesture=null;
    if(e.pointerType==='touch')cursor.hidden=true;
  });
  listen(canvas,'contextmenu',e=>{if(tool!=='view')e.preventDefault();});
  listen(canvas,'pointerleave',()=>{cursor.hidden=true;});
  const keyDown=e=>{
    if(tool==='view'||e.ctrlKey||e.metaKey||e.altKey||(e.target?.tagName==='INPUT'&&e.target.type!=='range')||e.target?.tagName==='SELECT')return;
    if(e.code==='Space'){e.preventDefault();space=true;gesture=null;appearance();}
    if(e.code==='KeyX'&&!e.repeat){e.preventDefault();configure({tool:tool==='erase'?'paint':'erase'});}
  };
  const keyUp=e=>{if(e.code==='Space'){space=false;appearance();}};
  for(const host of [win,window]){
    listen(host,'keydown',keyDown);listen(host,'keyup',keyUp);
  }
  listen(win,'blur',e=>{
    if(e.target!==win)return;
    space=false;gesture=null;touch.clear();cursor.hidden=true;appearance();
  });
  return {
    configure,observe(fn){change=fn;fn(info());},info,
    get active(){return tool!=='view'||book.length>0||saved;},
    get painted(){return book.length>0&&surface?.hasPaint;},
    project(uniforms,allowed){view=allowed?uniforms:null;if(!view)cursor.hidden=true;},
    bind(geometry,next){
      key=caseId+'/'+geometry;book=books.get(key)??[];surface=next;gesture=null;
      for(const mark of book)surface.mark(mark,true);
      change?.(info());
    },
    dispose(){controller.abort();cursor.remove();change=surface=view=gesture=null;},
  };
}

