import './style.css';
import loopArt from './art/mobius.webp';
const app=document.querySelector('#app'), dialog=document.querySelector('#dialog');
export const button=(id,label,opts={}) => '<button type="button" data-do="'+id+'" class="'+(opts.cls||'')+'" '+(opts.disabled?'disabled ':'')+(opts.pressed==null?'':'aria-pressed="'+opts.pressed+'"')+'>'+label+'</button>';
export const stat=(label,value) => '<div><dt>'+label+'</dt><dd>'+value+'</dd></div>';
export const coord=(r,c) => String.fromCharCode(65+c)+(r+1);
export const tile=(type,label='') => '<i aria-hidden="true" class="piece '+type+'">'+label+'</i>';
export const key=(type,name) => '<span>'+tile(type)+name+'</span>';
export function shell({id,title,section,stats,board,legend,tools,message,actions}) {
  const focus=app.contains(document.activeElement)?document.activeElement.dataset.do:null;
  app.innerHTML='<header class="fold-cover"><div class="cover-type"><h1>MÖBIUS</h1><p>'+title+'</p>'+button('help','Guide',{cls:'guide'})+'</div><img class="cover-art" src="'+loopArt+'" alt=""></header>'+
    '<dl class="stats">'+stats+'</dl><section class="arena"><div class="boardbar">'+section+'</div><div class="surface">'+board+'</div><div class="legend">'+legend+'</div></section>'+
    '<section class="control">'+tools+'<div class="message" role="status">'+message+'</div><div class="actions">'+actions+'</div></section>';
  if (focus) app.querySelector('[data-do="'+CSS.escape(focus)+'"]:not(:disabled)')?.focus({preventScroll:true});
}
export function modal(title,html,footer=button('close','Back to game',{cls:'primary'})) {
  dialog.innerHTML=(title==='Negative Space'?'<img class="guide-art" src="'+loopArt+'" alt="Folded Möbius strip">':'')+'<h2>'+title+'</h2>'+html+'<div class="dialog-actions">'+footer+'</div>';
  if (!dialog.open) dialog.showModal();
}
export function close(){dialog.close();}
export function onCommand(fn) {
  document.addEventListener('click',e=>{
    const b=e.target.closest('button[data-do]');
    if (!b || b.disabled) return;
    if (b.dataset.do==='close') close();
    else fn(b.dataset.do);
  });
}
export function load(key,initial) {
  try {
    const saved=JSON.parse(localStorage.getItem(key));
    if (saved?.version===1 && saved.state) return saved.state;
  } catch {}
  return initial();
}
export function save(key,state) {
  try {localStorage.setItem(key,JSON.stringify({version:1,state}));} catch {modal('Save unavailable','<p>Your browser could not store this run. You can keep playing in this window.</p>');}
}
export function guide(title,body,more='') {
  modal(title,body,button('new','Restart…')+more+button('close','Play',{cls:'primary'}));
}
export function confirmRestart(extra='') {
  modal('Restart this run?','<p>Your current board and progress will be replaced.</p>',button('close','Keep playing')+button('reset'+extra,'Restart',{cls:'primary'}));
}
export const endCopy=s=>'<strong>'+(s.status==='won'?'Victory':'Defeat')+'</strong> '+s.note;

// Keep iOS edge drags on the board from scrolling the page; guides may scroll.
document.addEventListener('touchmove', event => {
  if (!dialog.open && event.touches.length === 1 && event.cancelable) event.preventDefault();
}, {passive:false});
