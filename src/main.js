import {initialState,legal,simulateAction} from './engine.js';
import {shell,button,stat,tile,key,coord,guide,onCommand,confirmRestart,close,save,load,endCopy} from './shell.js';
const saveKey='mobius.run';
const symbols={A:'anchor',G:'goal',T:'threat',W:'wall','.':'empty'};
let state=load(saveKey,initialState), mode='row', selection=null, showAfter=false, notice='';
function actionFor(r,c) {
  if (mode==='pinch') return {type:'pinch',r,c};
  return {type:'fold',axis:mode,i:mode==='row'?r:c};
}
function selected(r,c) {
  if (!selection) return false;
  if (mode==='pinch') return [selection.r,selection.r+1].includes(r) && [selection.c,selection.c+1].includes(c);
  return [selection.i,selection.i+1].includes(mode==='row'?r:c);
}
function seamOverlay(a,rows,cols,after) {
  if (!a || after) return '';
  let geometry;
  if (a.type==='pinch') {
    const x=a.c*100/cols,y=a.r*100/rows;
    geometry='<rect x="'+x+'%" y="'+y+'%" width="'+200/cols+'%" height="'+200/rows+'%" />';
  } else {
    const row=a.axis==='row', pos=(a.i+1)*100/(row?rows:cols)+'%';
    geometry=row?'<line x1="0" x2="100%" y1="'+pos+'" y2="'+pos+'"/>':'<line y1="0" y2="100%" x1="'+pos+'" x2="'+pos+'"/>';
  }
  return '<svg class="crease" aria-hidden="true">'+geometry+'</svg>';
}
function draw() {
  const after=selection?simulateAction(state,selection):null;
  const g=(showAfter && after?after:state).grid, h=g.length,w=g[0].length;
  const cells=g.map((row,r)=>row.map((x,c)=>{
    const canPick=!showAfter && legal(state,actionFor(r,c));
    return '<button class="cell '+symbols[x]+(!showAfter && selected(r,c)?' selected':'')+'" data-do="cell-'+r+'-'+c+'" aria-label="'+coord(r,c)+' '+symbols[x]+'" '+(!canPick?'disabled':'')+'>'+(x==='.'?'':tile(symbols[x]))+'</button>';
  }).join('')).join('');
  const idle={row:'Tap the upper row of two neighbors to preview their fold.',col:'Tap the left column of two neighbors to preview their fold.',pinch:'Tap the upper-left cell of a 2 × 2 block to preview a clockwise turn.'};
  const preview=after ? (after.status==='lost'?'<strong>Defeat if committed.</strong> ':after.status==='won'?'<strong>Winning move.</strong> ':'<strong>Preview.</strong> ')+after.note : '';
  shell({title:'Negative Space',section:'<span>'+(showAfter?'Result preview':'Fold field')+'</span><strong>'+h+' × '+w+'</strong>',
    stats:stat('Goals',state.goals+'<small> / 3</small>')+stat('Threats',state.threats)+stat('Pinches',state.charges+'<small> / 4</small>'),
    board:'<div class="grid fold-sheet" style="--cols:'+w+';--rows:'+h+';--ratio:'+w/h+'">'+cells+seamOverlay(selection,h,w,showAfter)+'</div>',
    legend:key('anchor','Anchor')+key('goal','Goal')+key('threat','Threat')+(state.layout==='walls'?key('wall','Wall'):''),
    tools:'<div class="tools">'+[['row','Fold rows'],['col','Fold cols'],['pinch','Pinch ↻']].map(([id,label])=>button(id,label,{pressed:mode===id,disabled:state.status!=='playing'})).join('')+'</div>',
    message:state.status!=='playing'?endCopy(state):preview||notice||idle[mode],
    actions:state.status!=='playing'?button('new','Play again',{cls:'primary'}):button('clear','Undo',{disabled:!after})+button('flip',showAfter?'Show source':'Show result',{disabled:!after})+button('commit','Commit',{cls:'primary',disabled:!after})});
}
onCommand(id=>{
  if (id==='help') return guide('Negative Space','<p>Fold neighboring rows or columns together. Bring the square anchor onto all three rings, and collide triangles in pairs to erase them.</p><p>A triangle touching a ring or the anchor loses the run. Two rings block a fold. A 2 × 2 pinch rotates clockwise and costs one charge. Win before the board locks at 2 × 2.</p><p>Tap a cell to select its seam, then <strong>Show result</strong> to inspect the smaller board. You can change the selection until you commit.</p><p>The opening uses no walls. The original two-wall study is available for comparison and has no winning line under these rules.</p>',button('other',state.layout==='walls'?'Open board…':'Wall study…'));
  if (id==='new') return confirmRestart();
  if (id==='other') return confirmRestart('-other');
  if (id.startsWith('reset')) {state=initialState(id==='reset-other'?(state.layout==='open'?'walls':'open'):state.layout);close();save(saveKey,state);mode='row';}
  else if (id==='flip') {showAfter=!showAfter;return draw();}
  else if (id==='commit' && selection) {state=simulateAction(state,selection);save(saveKey,state);notice=state.note;}
  else if (id.startsWith('cell-')) {
    const [,r,c]=id.split('-').map(Number),a=actionFor(r,c);
    if (legal(state,a)) {selection=a;showAfter=false;notice='';} return draw();
  } else if (['row','col','pinch'].includes(id)) {mode=id;notice='';}
  else notice='';
  selection=null;showAfter=false;draw();
});
draw();
