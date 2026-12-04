const status = document.querySelector('#status');
const startup = new AbortController();
let timer;
try {
  if (!navigator.gpu) throw Error('浏览器未提供 WebGPU');
  const native = import('./main.js').then(({ startExperiment }) => {
    startup.signal.throwIfAborted();
    return startExperiment(startup.signal);
  });
  await Promise.race([native,new Promise((_,reject)=>{
    const timeout = () => reject(Error('WebGPU 场景启动超时'));
    timer=setTimeout(()=>{
      // Keep the early fallback for stalled imports/devices. Shader compilation
      // gets a bounded grace period once the native habitat actually exists.
      if (Number.isFinite(window.mossStartup?.habitatMs)) timer=setTimeout(timeout,7000);
      else timeout();
    },14000);
  })]);
  if (!window.mossStudent) throw Error('WebGPU 场景未完成启动');
} catch (reason) {
  startup.abort();
  status.hidden = false;
  status.textContent = '正在启动兼容三维视窗…';
  try {
    const { startCompatibility } = await import('./compatibility.js');
    startCompatibility(reason.message);
  } catch (error) {
    window.kaopuLabStartupError = error.message;
    status.textContent = error.message;
    console.error(error);
  }
} finally {
  clearTimeout(timer);
}
