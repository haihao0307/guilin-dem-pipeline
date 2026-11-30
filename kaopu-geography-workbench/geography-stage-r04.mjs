import {mountPlayer} from './geography-player-r04.mjs';
import {mountPassage} from './geography-passage-r04.mjs';
import {scenes} from './geography-scenes-r04.mjs';
const home=document.querySelector('#home');
const panel=document.querySelector('#unified-stage');
const template=document.querySelector('#unified-template');
let dispose=null;
function close(){
  dispose?.();
  dispose=null;
  panel.replaceChildren();
  panel.hidden=true;
  home.hidden=false;
  document.body.classList.remove('geo-scene');
  window.scrollTo(0,0);
}
function open(key){
  panel.replaceChildren(template.content.cloneNode(true));
  panel.hidden=false;
  home.hidden=true;
  document.body.classList.add('geo-scene');
  const scene=scenes[key];
  panel.querySelector('[data-name]').textContent=scene.name+' / '+scene.english;
  panel.querySelector('[data-back]').onclick=close;
  panel.querySelector('[data-fullscreen]').onclick=async()=>{
    try {
      if(document.fullscreenElement) await document.exitFullscreen();
      else await panel.querySelector('.geo-unified-view').requestFullscreen();
    } catch(error) { panel.querySelector('[data-status]').value=error.message; }
  };
  const controls=panel.firstElementChild;
  try { dispose=key==='passage'?mountPassage(controls,scene):mountPlayer(controls,scene); }
  catch(error){ controls.querySelector('[data-status]').value=error.message; }
  window.scrollTo(0,0);
}
for (const button of home.querySelectorAll('[data-unified]')) button.onclick=()=>open(button.dataset.unified);
document.querySelector('#backBtn').addEventListener('click',()=>document.body.classList.remove('geo-scene'));
for(const button of home.querySelectorAll('[data-scene]')) button.addEventListener('click',()=>document.body.classList.add('geo-scene'));

