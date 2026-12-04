const cameraControls = `
  <div class="sceneBar" hidden>
    <h2 id="caseTitle"></h2><button id="rotate">自动旋转</button>
    <button id="cameraReset">镜头复位</button><button id="zoomOut">−</button>
    <output id="zoomLabel"></output><button id="zoomIn">＋</button>
    <button id="fullscreen">全屏</button><button id="toggleControls">控制</button>
  </div>`;

const lighting = `
  <div class="controlPage" id="light" hidden>
    <button id="rigReset">恢复灯光</button><button id="keyOnly">主光</button>
    <button id="fillOnly">辅光</button><button id="bothLights">双灯</button>
    <div id="lightControls"></div>
  </div>`;

const observation = `
  <div class="controlPage" id="quality" hidden>
    <label>实绘<select id="resolution"><option value="480">480</option><option value="640">640</option><option value="960">960</option><option value="2560">2K</option><option value="3840">4K</option></select></label>
    <label>空间采样<select id="samples"><option value="1">1 次</option><option value="2">4 次</option></select></label>
    <label>观察通道<select id="channel"><option value="0">完整材质</option><option value="1">底色</option><option value="2">表面法线</option></select></label>
  </div>`;

function tabs(entries) {
  return `<div class="tabs">${entries.map(([id,title])=>`<button type="button" data-tab="${id}">${title}</button>`).join('')}</div>`;
}

function materialControls(study) {
  const sharedTabs = [['light','灯光'],['quality','观察精度']];
  if (study) return `${tabs([['study','材质样板'],...sharedTabs])}
    <div class="controlPage" id="study"><p id="studyDescription"></p><p id="studyFormula"></p><div id="studyControls"></div></div>
    ${lighting}${observation}<p id="storageStatus"></p>`;
  return `${tabs([['surface','颜色与表面'],['shape','形状'],['layers','斑纹层'],...sharedTabs])}
    <div class="controlPage" id="surface"><div id="palettes"></div><div id="presets"></div><div id="surfaceControls"></div></div>
    <div class="controlPage" id="shape" hidden><div id="shapeControls"></div></div>
    <div class="controlPage" id="layers" hidden><div id="layerControls"></div></div>
    ${lighting}${observation}`;
}

export function studentShell(study) {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>学生岩石函数</title>
    <style>html,body,main,#sceneSection,#viewport{width:100%;height:100%;margin:0}body{overflow:hidden;background:#292f31}canvas{display:block;width:100%;height:100%;touch-action:none}#renderInfo,#error{display:none}</style>
    </head><body><main>
      <section id="sceneSection">${cameraControls}<div id="viewport"><canvas id="canvas" width="640" height="360" aria-label="实时函数岩石"></canvas><span id="renderInfo"></span><div id="error" role="alert" hidden></div></div></section>
      <section id="controlRoom" style="display:none"><button id="resetMaterial">恢复材质默认</button>${materialControls(study)}</section>
    </main></body></html>`;
}
