import { replaceOnce } from './source-patch.mjs';

const studyKey = 'KAOPU_MATERIAL_STUDIES_R01';
const studioKey = 'KAOPU_MATERIAL_R16';
const controls = 'window.KAOPU_R07_SURFACE';
const bridge = 'parent.KAOPU_R07_ROCK_SHADER';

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
    [`const STORAGE_KEY = '${studyKey}';`, `const STORAGE_KEY = '${studyKey}_R07';`],
    [`localStorage.getItem(STORAGE_KEY) || 'null'`, `localStorage.getItem(STORAGE_KEY) || localStorage.getItem('${studyKey}') || 'null'`],
    ['[480, 640, 960].includes(value.width)', '[480, 640, 960, 2560, 3840].includes(value.width)'],
    ['  function save() {', `  ${qualityInitialization()}  function save() {`],
    ['uLessonSeed: state.lessonSeed', `uLessonSeed: state.lessonSeed,\n      ...${bridge}.uniforms(${controls}, active)`],
    ['    const box = $(\'viewport\').getBoundingClientRect();\n    const ratio = Math.max(1, box.height) / Math.max(1, box.width);', '    const ratio = 9 / 16;'],
    [pushHistory, ''],
    ['new URLSearchParams(location.search)', 'new URL(document.baseURI).searchParams'],
    ['sources[file] = await response.text();', `sources[file] = ${bridge}.source(await response.text(), file);`]
  ].reduce((controller, [before, after]) => replaceOnce(controller, before, after, '岩石 05–10'), source);
}

function patchStudio(source) {
  return [
    [`localStorage.getItem('${studioKey}')`, `localStorage.getItem('${studioKey}_R07') || localStorage.getItem('${studioKey}')`],
    [`localStorage.setItem('${studioKey}',`, `localStorage.setItem('${studioKey}_R07',`],
    ['[480,640,960].includes(saved.quality?.width)', '[480,640,960,2560,3840].includes(saved.quality?.width)'],
    ['const wetEyeY=', `${qualityInitialization()}const wetEyeY=`],
    ['active===\'wet\'?wetPitchMin(c):-1.35', `active==='wet' && !${controls}.shadowOnly ? wetPitchMin(c) : -1.35`],
    ['uDetailZoom:c.zoom,uInteractive:0};', `uDetailZoom:c.zoom,uInteractive:0,...${bridge}.uniforms(${controls}, active)};`],
    ['const box=$(\'viewport\').getBoundingClientRect(),ratio=teacher?9/16:box.height/Math.max(1,box.width),scale=teacher?1:Math.min(1,Math.sqrt((9/16)/ratio)),w=Math.max(128,Math.round(quality.width*scale/8)*8),h=Math.max(72,Math.round(w*ratio));','const w=quality.width,h=Math.round(w*9/16);'],
    ['if(push)history.pushState({},\'\',new URL(\'?case=\'+id+\'&v=r16\',location.href));', ''],
    ["const files=['wet-studio.frag','iq-studio.frag','volcanic-studio.frag','analytic-studio.frag','wet-material-baseline.frag','iq-baseline.frag','volcanic-teacher.frag','analytic-teacher.frag','post.frag'];", "const files=[new URL(document.baseURI).searchParams.get('case')+'-studio.frag','post.frag'];"],
    ["sources[f]=await r.text();", `sources[f]=${bridge}.source(await r.text(), f);`]
  ].reduce((controller, [before, after]) => replaceOnce(controller, before, after, '岩石 01–04'), source)
    .replaceAll('new URLSearchParams(location.search)', 'new URL(document.baseURI).searchParams');
}

export function prepareStudentRuntime(code, scriptURL, study) {
  const source = replaceOnce(code.replaceAll('\r\n', '\n'), 'document.currentScript.src', JSON.stringify(scriptURL.href), '岩石工作室');
  return study ? patchStudy(source) : patchStudio(source);
}
