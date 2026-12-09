import {mountPlayer as mountMeshPlayer} from './geography-player-r30.mjs';
import {mountPlayer as mountResilientPlayer} from './geography-player-r25.mjs';
import {mountPlayer} from './geography-player-r12.mjs';
import {mountPassage} from './geography-passage-r12.mjs';
import {scenes as previousScenes} from './geography-scenes-r04.mjs';
import {crystalFold} from './geography-crystal-fold-r05.mjs';
import {coldStudies as previousColdStudies} from './geography-cold-studies-r06.mjs';
import {microbe} from './geography-microbe-fractal-r07.mjs';
import {newStudies} from './geography-cold-studies-r08.mjs';
import {toyStudies as priorToyStudies} from './geography-shadertoy-studies-r09.mjs';
import {islands} from './geography-islands-r10.mjs';

const toyStudies = {...priorToyStudies, islands};

import {terrainStudies as priorTerrain} from './geography-terrain-studies-r11.mjs';
import {cloudFlight} from './geography-cloud-compare-r12.mjs';
import {mountainPeak} from './geography-mountain-peak-r14.mjs';
import {frozenLake as frozenLakeR18} from './geography-frozen-lake-r18.mjs';
const frozenLake = {...frozenLakeR18, name: '冰湖', english: 'Frozen Lake'};
const terrainStudies = {...priorTerrain, cloudFlight, mountainPeak, frozenLake};
import {mountTerrainPlayer} from './geography-terrain-player-r14.mjs';
import {inhouseStudies} from './geography-inhouse-studies-r15.mjs';
import {alpineFlight} from './geography-alpine-flight-r26.mjs';
import {volcanicStudy} from './geography-weather-rock-r25.mjs';
import {beechFlight} from './geography-beech-flight-r29.mjs';
import {stormCanopy} from './geography-storm-interior-r26.mjs';
import {smartWorldStudy} from './geography-smartworld-r30.mjs';

const coldStudies = {
  ...previousColdStudies,
  microbe,
  ...newStudies,
  ...toyStudies,
  ...terrainStudies,
  ...inhouseStudies,
  elevated: alpineFlight,
  storm: stormCanopy,
  volcanic: volcanicStudy,
  beechFlight,
  smartWorld: smartWorldStudy,
};
const scenes = {...previousScenes, crystal: crystalFold, ...coldStudies};
const home = document.querySelector('#home');
const panel = document.querySelector('#unified-stage');
const template = document.querySelector('#unified-template');
let dispose = null;

function close() {
  dispose?.();
  dispose = null;
  panel.replaceChildren();
  panel.hidden = true;
  home.hidden = false;
  document.body.classList.remove('geo-scene');
  window.scrollTo(0, 0);
}

function open(key, recovery = null) {
  dispose?.();
  dispose = null;
  panel.replaceChildren(template.content.cloneNode(true));
  panel.hidden = false;
  home.hidden = true;
  document.body.classList.add('geo-scene');
  const scene = scenes[key];
  panel.querySelector('[data-name]').textContent = scene.name + ' / ' + scene.english;
  if (key === 'cold' || key === 'crystal' || Object.hasOwn(coldStudies, key)) {
    const picker = panel.querySelector('[data-cold-case]');
    panel.querySelector('[data-cold-family]').hidden = false;
    picker.value = key;
    picker.onchange = () => open(picker.value);
  }
  panel.querySelector('[data-back]').onclick = close;
  panel.querySelector('[data-fullscreen]').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await panel.querySelector('.geo-unified-view').requestFullscreen();
    } catch (error) { panel.querySelector('[data-status]').value = error.message; }
  };
  if (scene.sourceNote) {
    const note = panel.querySelector('[data-source-note]');
    note.hidden = false;
    note.textContent = scene.sourceNote;
  }
  if (scene.sourceHref) {
    const link = panel.querySelector('[data-source-link]');
    link.hidden = false;
    link.href = scene.sourceHref;
    if (scene.sourceLabel) link.textContent = scene.sourceLabel;
  }
  const controls = panel.firstElementChild;
  const canvas = controls.querySelector('canvas');
  if (scene.depthMotionBlur || key === 'storm' || key === 'beechFlight' || key === 'smartWorld') {
    const retry = () => {
      if (!canvas.isConnected) return;
      open(key, {seconds: Number(controls.querySelector('[data-time]').value)});
    };
    if (recovery) {
      const status = controls.querySelector('[data-status]');
      status.value = '图形连接已重启，正在恢复画面…';
    }
    try {
      const mount = scene.createRenderer ? mountMeshPlayer : mountResilientPlayer;
      dispose = mount(controls, scene, {recovery, retry});
    } catch (error) {
      controls.querySelector('[data-status]').value = error.message;
    }
    window.scrollTo(0, 0);
    return;
  }
  try {
    dispose = (Object.hasOwn(terrainStudies, key) || Object.hasOwn(toyStudies, key))
      ? mountTerrainPlayer(controls, scene)
      : key === 'passage'
        ? mountPassage(controls, scene)
        : mountPlayer(controls, scene);
  } catch (error) {
    controls.querySelector('[data-status]').value = error.message;
  }
  window.scrollTo(0, 0);
}

for (const button of home.querySelectorAll('[data-unified]')) button.onclick = () => open(button.dataset.unified);
document.querySelector('#backBtn').addEventListener('click', () => document.body.classList.remove('geo-scene'));
for (const button of home.querySelectorAll('[data-scene]')) button.addEventListener('click', () => document.body.classList.add('geo-scene'));
