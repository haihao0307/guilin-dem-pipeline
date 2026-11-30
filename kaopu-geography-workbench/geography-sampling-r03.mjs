export function createSampling(gl, canvas, report, {initial=960,min=320,adaptive=true}={}) {
  const scales=[.125,.167,.208,.25,.30,.375,.45,.5,.60,.70,.8,.9,1];
  let selected=640, native=false, level=scales.length-1, budget=initial;
  let completed=0, last=0, windowStart=0, timings=[], faster=0;
  let target=null, targetWidth=0, targetHeight=0, width=640, height=360;
  let slot=null;

  function resize(output, forceNative) {
    if(output===selected&&forceNative===native&&last) return;
    selected=output;
    native=forceNative;
    const seed=adaptive&&!native?Math.min(1,budget/output):1;
    level=Math.max(0,scales.findLastIndex(s=>s<=seed));
    faster=0;
    timings=[];
    windowStart=0;
    completed=0;
    last=performance.now();
    report.value='测量中…';
  }
  function begin() {
    const actual=adaptive&&!native?Math.min(selected,Math.max(min,Math.round(selected*scales[level]/16)*16)):selected;
    width=actual;
    height=width*9/16;
    const outHeight=selected*9/16;
    if(canvas.width!==selected||canvas.height!==outHeight){
      canvas.width=selected;
      canvas.height=outHeight;
    }
    if(width===selected){
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
      return {width,height,framebuffer:null};
    }
    if(!target){
      const framebuffer=gl.createFramebuffer();
      const texture=gl.createTexture();
      target={framebuffer,texture};
    }
    if(width!==targetWidth||height!==targetHeight){
      gl.bindTexture(gl.TEXTURE_2D,target.texture);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,width,height,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
      gl.bindFramebuffer(gl.FRAMEBUFFER,target.framebuffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,target.texture,0);
      if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE){
        throw new Error('动态采样缓冲未完成');
      }
      targetWidth=width;
      targetHeight=height;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER,target.framebuffer);
    return {width,height,framebuffer:target.framebuffer};
  }
  function finish(framebuffer, now, idle) {
    if(framebuffer){
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER,framebuffer);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,null);
      gl.blitFramebuffer(0,0,width,height,0,0,canvas.width,canvas.height,gl.COLOR_BUFFER_BIT,gl.LINEAR);
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    }
    const fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
    if(!fence) throw new Error('无法测量 GPU 帧率');
    slot={fence,now,idle};
    canvas.dataset.renderWidth=String(width);
    canvas.dataset.renderHeight=String(height);
    gl.flush();
  }
  function ready(now,playing) {
    if(slot) {
      const result=gl.clientWaitSync(slot.fence,0,0);
      if(result===gl.TIMEOUT_EXPIRED)return false;
      gl.deleteSync(slot.fence);
      if(result!==gl.WAIT_FAILED){
        canvas.dataset.frame=String(Number(canvas.dataset.frame||0)+1);
        if(!slot.idle){
          timings.push(now-slot.now);
          completed++;
        }
      }
      slot=null;
    }
    if(!windowStart) windowStart=now;
    if(playing&&now-windowStart>=1000){
      const elapsed=now-windowStart;
      report.value=(completed*1000/elapsed).toFixed(1)+' fps';
      if(adaptive&&!native&&timings.length){
        const sorted=timings.sort((a,b)=>a-b);
        const middle=sorted[Math.floor(sorted.length/2)];
        if(middle>47&&width>min&&level>0){
          level=Math.max(0,level-(middle>100?2:1));
          budget=Math.max(min,selected*scales[level]);
          faster=0;
        }else if(middle<23&&level<scales.length-1&&width<selected){
          if(++faster>=2){level++;budget=selected*scales[level];faster=0;}
        }else faster=0;
      }
      windowStart=now;
      completed=0;
      timings=[];
    }
    return true;
  }
  function resume(){
    completed=0;
    windowStart=0;
    timings=[];
    report.value='测量中…';
  }
  function dispose(){
    if(slot)gl.deleteSync(slot.fence);
    if(target){
      gl.deleteTexture(target.texture);
      gl.deleteFramebuffer(target.framebuffer);
    }
  }
  function describe() {
    const out=canvas.width+' × '+canvas.height;
    return width===canvas.width?out:out+' · 实采 '+width+' × '+height;
  }
  return {resize,begin,finish,ready,resume,dispose,describe,get pending(){return slot!==null;}};
}

