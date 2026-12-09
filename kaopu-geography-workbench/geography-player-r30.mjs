import {installScreenQuality,screenWidth} from './geography-screen-r12.mjs';
import {bindCamera} from './geography-camera-r04.mjs';
import {createSampling} from './geography-sampling-r03.mjs';

export function mountPlayer(panel, scene, {recovery, retry}={}) {
  const canvas = panel.querySelector('canvas');
  const play = panel.querySelector('[data-play]');
  const reset = panel.querySelector('[data-reset]');
  const time = panel.querySelector('[data-time]');
  const timeLabel = panel.querySelector('[data-clock]');
  const size = panel.querySelector('[data-quality]');
  const fps = panel.querySelector('[data-fps]');
  const rate = panel.querySelector('[data-speed]');
  const performance = panel.querySelector('[data-mode]');
  const status = panel.querySelector('[data-status]');

  const season = panel.querySelector('[data-forest-season]');
  const swWrap = panel.querySelector('[data-smartworld-controls]');
  const swSeed = panel.querySelector('[data-sw-seed]');
  const swWeather = panel.querySelector('[data-sw-weather]');
  const swView = panel.querySelector('[data-sw-view]');

  if (scene.smartWorldControls && swWrap) {
    if (season) season.closest('label').hidden = true;
    swWrap.hidden = false;
    swSeed.onchange = invalidate;
    swWeather.onchange = invalidate;
    swView.onchange = invalidate;
  } else {
    if (swWrap) swWrap.hidden = true;
    if (season) {
      season.closest('label').hidden = false;
      season.onchange = invalidate;
    }
  }

  panel.querySelector('[data-buffer-label]').hidden = true;
  const defaultWidth = scene.high ? 640 : 960;
  size.innerHTML = [[320,180],[480,270],[640,360],[960,540],[1280,720],[1920,1080], ...(
    scene.high ? [[2560,1440,'2K'],[3840,2160,'4K']] : []
  )].map(([w,h,label])=>`<option value="${w}" ${w===defaultWidth?'selected':''}>${label?label+' · ':''}${w} × ${h}</option>`).join('');

  const gl = canvas.getContext('webgl2', {alpha:false, antialias:false, preserveDrawingBuffer:true, powerPreference:'high-performance'});
  if (!gl) throw new Error('当前浏览器无法启动 WebGL2');
  const renderer = scene.createRenderer(gl);
  const sampling = createSampling(gl, canvas, fps, {
    initial: recovery ? 320 : scene.initialWidth ?? (scene.english === 'Cloud Surge' ? 544 : scene.high ? 960 : 1120),
    min: scene.english === 'Cloud Surge' ? 240 : 320,
  });

  let seconds = recovery?.seconds ?? 0, previous = null, playing = !recovery, dirty = true, request = 0;
  let disposed = false, failed = false;

  function interrupted(event) {
    event.preventDefault();
    if (disposed || failed) return;
    failed = true;
    cancelAnimationFrame(request);
    status.value = '图形连接中断，正在恢复…';
    if (!recovery) queueMicrotask(retry);
    else {
      status.value = '图形连接仍不可用 · 点击重置重试';
      reset.onclick = retry;
    }
  }

  canvas.addEventListener('webglcontextlost', interrupted);
  if (recovery) {
    play.textContent = '继续';
    performance.value = 'adaptive';
  }
  const camera = bindCamera(panel, canvas, scene, invalidate);
  const removeScreenObserver = installScreenQuality(size, canvas, invalidate);

  function stopPlaying() {
    playing = false;
    previous = null;
    play.textContent = '继续';
  }

  function frame(now) {
    try { drawFrame(now); }
    catch (error) {
      failed = true;
      status.value = error.message + ' · 点击重置重试';
      reset.onclick = retry;
    }
  }

  function drawFrame(now) {
    request = 0;
    if (disposed || failed || gl.isContextLost()) return;
    if (!sampling.ready(now, playing)) { schedule(); return; }
    if (dirty || playing) {
      if (playing) {
        if (previous !== null) seconds = Math.min(60, seconds + (now - previous) * 0.001 * Number(rate.value));
        previous = now;
        if (seconds >= 60) stopPlaying();
      }
      sampling.resize(screenWidth(size, canvas), performance.value === 'native');
      const target = sampling.begin();
      const extra = scene.smartWorldControls && swWrap
        ? { seed: swSeed.value, weather: swWeather.value, view: swView.value }
        : season?.value;
      renderer.paint(target, seconds, canvas, extra);
      sampling.finish(target.framebuffer, now, !playing);
      dirty = false;
      time.value = seconds;
      timeLabel.value = seconds.toFixed(2) + ' / 60 s';
      const info = renderer.telemetry ? renderer.telemetry() : '';
      status.value = info ? `${sampling.describe()} · ${info}` : sampling.describe();
    }
    if (playing || dirty || sampling.pending) schedule();
    else fps.value = '— fps · 已暂停';
  }

  function schedule() { if (!request) request = requestAnimationFrame(frame); }
  function invalidate() { dirty = true; schedule(); }

  play.onclick = () => {
    if (playing) stopPlaying();
    else {
      if (seconds >= 60) seconds = 0;
      playing = true;
      previous = null;
      sampling.resume();
      play.textContent = '暂停';
    }
    invalidate();
  };
  reset.onclick = () => { seconds = 0; previous = null; invalidate(); };
  time.oninput = () => { seconds = Number(time.value); stopPlaying(); invalidate(); };
  size.onchange = invalidate;
  performance.onchange = invalidate;
  rate.onchange = () => { previous = null; };
  for (const control of [play, reset, size, time, rate, performance]) control.disabled = false;
  schedule();

  return () => {
    disposed = true;
    canvas.removeEventListener('webglcontextlost', interrupted);
    removeScreenObserver();
    camera.dispose();
    cancelAnimationFrame(request);
    sampling.dispose();
    renderer.dispose();
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  };
}
