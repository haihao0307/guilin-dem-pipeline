export function installScreenQuality(select,canvas,invalidate){
  select.prepend(new Option('自动 · 随屏幕','auto'));
  select.value='auto';
  const observer=new ResizeObserver(()=>{if(select.value==='auto')invalidate();});
  observer.observe(canvas);
  return ()=>observer.disconnect();
}
export function screenWidth(select,canvas){
  if(select.value!=='auto')return Number(select.value);
  const px=canvas.getBoundingClientRect().width*Math.min(1.5,window.devicePixelRatio||1);
  return [480,640,960,1280,1920,2560,3840].find(w=>w>=px)??3840;
}

