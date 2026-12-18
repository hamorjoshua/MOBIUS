import {initialState,legal,simulateAction,upgrade} from './engine.ts';
import {OPENING,WALLS} from './puzzles.ts';
import LEVELS from './levels.json';
import {shell,button,stat,tile,key,coord,guide,modal,onCommand,confirmRestart,close,save,load,endCopy} from './shell.js';
import {liftSelection,paperMarks,playSheet,stopFold,takeSheet} from './folds.js';
const saveKey='mobius.run';
// The generated ramp, then the original study and its unsolvable wall variant.
const PUZZLES=[...LEVELS,{...OPENING,name:'The opening study',tier:'Study'},{...WALLS,tier:'Study'}];
const puzzleOf=id=>PUZZLES.find(p=>p.id===id)??PUZZLES[0];
const symbols={A:'anchor',G:'goal',T:'threat',W:'wall','.':'empty'};
let state=upgrade(load(saveKey,()=>initialState(PUZZLES[0]))), mode='row', selection=null, showAfter=false, notice='';
let lastContacts=new Map();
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
function foldName(a) {
  if (a.type==='pinch') return 'Turn '+coord(a.r,a.c)+' clockwise';
  if (a.axis==='row') return 'Fold row '+(a.i+1)+' onto '+(a.i+2);
  return 'Fold '+String.fromCharCode(65+a.i)+' onto '+String.fromCharCode(66+a.i);
}
function availableSeams(rows,cols) {
  if (mode==='pinch' || state.status!=='playing') return '';
  const row=mode==='row',count=row?rows:cols;
  const marks=[];
  for(let i=0;i<count-1;i++) {
    if(!legal(state,{type:'fold',axis:mode,i})) continue;
    const at=(i+1)*100/count;
    marks.push('<span class="seam-tab '+(row?'row':'col')+'" style="--at:'+at+'%" aria-hidden="true">'+(row?'↷':'↴')+'</span>');
  }
  return marks.join('');
}
function contacts(before,a,after) {
  const marks=new Map();
  if (a.type!=='fold') return marks;
  const row=a.axis==='row';
  const count=row?before.grid[0].length:before.grid.length;
  for (let k=0;k<count;k++) {
    const r=row?a.i:k,c=row?k:a.i;
    const first=before.grid[r][c],second=before.grid[r+Number(row)][c+Number(!row)];
    if (first==='.' || second==='.') continue;
    const result=after.grid[r][c];
    const text=result==='A'?'+1 goal':result==='.'?'−2 threats':[first,second].includes('A')?'Anchor lost':'Goal lost';
    marks.set(coord(r,c),text);
  }
  return marks;
}
function puzzleTitle() {
  const p=puzzleOf(state.puzzle);
  return p.name+(p.par?' · par '+p.par:'');
}
function nextPuzzle() {
  const i=PUZZLES.findIndex(p=>p.id===state.puzzle);
  const next=PUZZLES[i+1];
  return next&&next.tier!=='Study'?next:null;
}
function start(puzzle) {
  state=initialState(puzzle);save(saveKey,state);
  mode='row';selection=null;showAfter=false;notice='';lastContacts=new Map();draw();
}
function pickPuzzle() {
  const tiers=[...new Set(PUZZLES.map(p=>p.tier))];
  modal('Puzzles',tiers.map(t=>'<h3>'+t+'</h3><div class="puzzle-list">'+PUZZLES.filter(p=>p.tier===t).map(p=>
    button('play-'+p.id,p.name.replace(t+' ','')+(p.par?' · par '+p.par:''),{pressed:p.id===state.puzzle})).join('')+'</div>').join(''));
}
function draw() {
  const after=selection?simulateAction(state,selection):null;
  const g=(showAfter && after?after:state).grid, h=g.length,w=g[0].length;
  const paper=(showAfter && after?after:state).paper;
  const marks=showAfter && after?contacts(state,selection,after):selection?new Map():lastContacts;
  const cells=g.map((row,r)=>row.map((x,c)=>{
    const layer=paper?.[r]?.[c];
    const layers=1+(layer?.row||0)+(layer?.col||0);
    const contact=marks.get(coord(r,c));
    const badge=contact?'<small class="contact-mark">'+contact+'</small>':'';
    const canPick=!showAfter && legal(state,actionFor(r,c));
    return '<button class="cell '+symbols[x]+(!showAfter && selected(r,c)?' selected':'')+'" data-do="cell-'+r+'-'+c+'" aria-label="'+coord(r,c)+' '+symbols[x]+(layers>1?', '+layers+' paper layers':'')+(contact?', '+contact:'')+'" '+(!canPick?'disabled':'')+'>'+paperMarks(layer)+(x==='.'?'':tile(symbols[x]))+badge+'</button>';
  }).join('')).join('');
  const idle={row:'Tap the upper row of two neighbors to preview their fold.',col:'Tap the left column of two neighbors to preview their fold.',pinch:'Tap the upper-left cell of a 2 × 2 block to preview a clockwise turn.'};
  const preview=after ? (after.status==='lost'?'<strong>Defeat if committed.</strong> ':after.status==='won'?'<strong>Winning move.</strong> ':'<strong>Preview.</strong> ')+after.note : '';
  shell({title:'Negative Space',section:'<span>'+(showAfter?'Result preview':selection?foldName(selection):puzzleTitle())+'</span><strong>'+h+' × '+w+'</strong>',
    stats:stat('Goals',state.goals+'<small> / '+state.goalsTotal+'</small>')+stat('Threats',state.threats)+stat('Pinches',state.charges+'<small> / '+state.pinches+'</small>'),
    board:'<div class="grid fold-sheet" style="--cols:'+w+';--rows:'+h+';--ratio:'+w/h+'">'+cells+(!selection?availableSeams(h,w):'')+seamOverlay(selection,h,w,showAfter)+'</div>',
    legend:key('anchor','Anchor')+key('goal','Goal')+key('threat','Threat')+(state.grid.some(row=>row.includes('W'))?key('wall','Wall'):''),
    tools:'<div class="tools">'+[['row','Fold rows'],['col','Fold cols'],['pinch','Pinch ↻']].map(([id,label])=>button(id,label,{pressed:mode===id,disabled:state.status!=='playing'})).join('')+'</div>',
    message:state.status!=='playing'?endCopy(state):preview||notice||idle[mode],
    actions:state.status==='won'&&nextPuzzle()?button('again','Replay')+button('next','Next puzzle',{cls:'primary'}):state.status!=='playing'?button('again','Play again',{cls:'primary'}):button('clear','Undo',{disabled:!after})+button('flip',showAfter?'Show source':mode==='pinch'?'Preview turn':'Preview fold',{disabled:!after})+button('commit','Commit',{cls:'primary',disabled:!after})});
  if (!showAfter) liftSelection(document.querySelector('.fold-sheet'),selection,h,w);
}
onCommand(id=>{
  stopFold();
  let scene=null;
  if (id==='help') return guide('Negative Space','<p>Fold neighboring rows or columns together. Bring the square anchor onto every ring, and collide triangles in pairs to erase them.</p><p>A triangle touching a ring or the anchor loses the run. Two rings block a fold. A 2 × 2 pinch rotates clockwise and costs one charge. Win before the board locks at 2 × 2.</p><p>Select a seam and the first strip lifts off the page: on commit it flips over the seam and lands on its neighbor, and the pieces that meet resolve. <strong>Preview fold</strong> shows the result. The lines at the edges of the landing cells show the layers left behind. You can change the selection until you commit.</p>',button('pick','Puzzles…'));
  if (id==='new') return confirmRestart();
  if (id==='pick') return pickPuzzle();
  if (id==='again') {state=initialState(puzzleOf(state.puzzle));save(saveKey,state);mode='row';selection=null;showAfter=false;notice='';return draw();}
  if (id==='next') return start(nextPuzzle());
  if (id.startsWith('play-')) {close();return start(puzzleOf(id.slice(5)));}
  lastContacts=new Map();
  if (id.startsWith('reset')) {state=initialState(puzzleOf(state.puzzle));close();save(saveKey,state);mode='row';}
  else if (id==='flip') {if (!showAfter && selection) scene=takeSheet(selection,state.grid.length,state.grid[0].length);showAfter=!showAfter;draw();playSheet(scene);return;}
  else if (id==='commit' && selection) {if (!showAfter) scene=takeSheet(selection,state.grid.length,state.grid[0].length);const next=simulateAction(state,selection);lastContacts=contacts(state,selection,next);state=next;save(saveKey,state);notice=state.note;}
  else if (id.startsWith('cell-')) {
    const [,r,c]=id.split('-').map(Number),a=actionFor(r,c);
    if (legal(state,a)) {selection=a;showAfter=false;notice='';} return draw();
  } else if (['row','col','pinch'].includes(id)) {mode=id;notice='';}
  else notice='';
  selection=null;showAfter=false;draw();playSheet(scene);
});
draw();
