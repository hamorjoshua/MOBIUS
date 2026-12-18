import {initialState,legal,simulateAction,upgrade} from './engine.ts';
import {OPENING,WALLS} from './puzzles.ts';
import LEVELS from './levels.json';
import {shell,button,stat,tile,key,coord,guide,modal,onCommand,confirmRestart,close,save,load,endCopy} from './shell.js';
import {liftSelection,paperMarks,playSheet,stopFold,takeSheet} from './folds.js';
import {createBoard} from './three/view.ts';
const saveKey='mobius.run';
// The generated ramp, then the original study and its unsolvable wall variant.
const PUZZLES=[...LEVELS,{...OPENING,name:'The opening study',tier:'Study'},{...WALLS,tier:'Study'}];
const puzzleOf=id=>PUZZLES.find(p=>p.id===id)??PUZZLES[0];
const symbols={A:'anchor',G:'goal',T:'threat',W:'wall','.':'empty'};
let state=upgrade(load(saveKey,()=>initialState(PUZZLES[0]))), mode='row', selection=null, showAfter=false, notice='';
let lastContacts=new Map();
let view=null, origin=null;
const dragHelp='Drag a tile onto its neighbor to fold the row or column.';

function message(text) {
  document.querySelector('.message').textContent=text || instructions();
}

function fallback() {
  view?.dispose();
  view=null;
  origin=selection=null;
  mode='row';
  draw();
}

try {
  view=createBoard({tap, message, contacts, fallback, restore:renderBoard});
} catch (error) {
  console.warn('Could not start the 3D board. Using the paper grid.',error);
}

view?.onAction(async action=>{
  if (!legal(state,action)) return;
  const active=view;
  const before=state;
  // Save on release so a reload or a lost context during the flip keeps the move.
  commit(action);
  origin=selection=null;
  mode='row';
  message(state.note);
  await active.play(before,action,state);
  if (active===view) draw();
});

function commit(action) {
  const next=simulateAction(state,action);
  lastContacts=contacts(state,action,next);
  state=next;
  save(saveKey,state);
  notice=state.note;
}

// A button activation and a tap use the same alternative to dragging.
function tap({r,c}) {
  if (state.status!=='playing' || view.busy) return;
  if (mode==='pinch') {
    const action={type:'pinch',r,c};
    if (selection?.r===r && selection.c===c) return view.choose(action);
    if (!legal(state,action)) {
      selection=null;
      draw();
      return view.choose(action);
    }
    selection=action;
  } else if (origin && Math.abs(origin.r-r)+Math.abs(origin.c-c)===1) {
    const row=origin.c===c;
    const i=row?Math.min(r,origin.r):Math.min(c,origin.c);
    const reverse=row?r<origin.r:c<origin.c;
    origin=null;
    draw();
    view.choose({type:'fold',axis:row?'row':'col',i},reverse);
    return;
  } else {
    origin=origin?.r===r && origin.c===c ? null : {r,c};
  }
  lastContacts=new Map();
  notice='';
  draw();
}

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
    marks.set(r*after.grid[0].length+c,text);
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
  origin=null;
  state=initialState(puzzle);save(saveKey,state);
  mode='row';selection=null;showAfter=false;notice='';lastContacts=new Map();draw();
}
function pickPuzzle() {
  const tiers=[...new Set(PUZZLES.map(p=>p.tier))];
  modal('Puzzles',tiers.map(t=>'<h3>'+t+'</h3><div class="puzzle-list">'+PUZZLES.filter(p=>p.tier===t).map(p=>
    button('play-'+p.id,p.name.replace(t+' ','')+(p.par?' · par '+p.par:''),{pressed:p.id===state.puzzle})).join('')+'</div>').join(''));
}
function boardControls() {
  if (state.status!=='playing') {
    return button('again','Replay')+button('pick','Puzzles')+
      (state.status==='won' && nextPuzzle()?button('next','Next puzzle',{cls:'primary'}):'');
  }
  if (mode==='pinch') {
    return button('clear','Cancel')+button('commit','Turn ↻',{cls:'primary',disabled:!selection});
  }
  return button('pick','Puzzles')+button('pinch','Pinch ↻',{disabled:!state.charges})+
    (origin?button('clear','Cancel'):button('new','Restart…'));
}

function flatControls(after) {
  if (state.status==='won' && nextPuzzle()) {
    return button('again','Replay')+button('next','Next puzzle',{cls:'primary'});
  }
  if (state.status!=='playing') return button('again','Play again',{cls:'primary'});
  const preview=mode==='pinch'?'Preview turn':'Preview fold';
  return button('clear','Undo',{disabled:!after})+
    button('flip',showAfter?'Show source':preview,{disabled:!after})+
    button('commit','Commit',{cls:'primary',disabled:!after});
}

function instructions() {
  if (state.status!=='playing') return endCopy(state);
  if (origin) return 'Choose a neighbor to fold from '+coord(origin.r,origin.c)+'.';
  if (mode==='pinch') {
    if (selection) return 'Tap '+coord(selection.r,selection.c)+' again or press Turn.';
    return 'Tap the upper-left tile of a 2 × 2 block to turn it clockwise.';
  }
  return notice || dragHelp;
}

function renderBoard() {
  view.pinching=mode==='pinch';
  view.preview(state,selection);
  if (origin) view.select(origin);
  view.showContacts(lastContacts);
}

function draw() {
  const after=!view && selection?simulateAction(state,selection):null;
  const g=(showAfter && after?after:state).grid, h=g.length,w=g[0].length;
  const paper=(showAfter && after?after:state).paper;
  const marks=showAfter && after?contacts(state,selection,after):selection?new Map():lastContacts;
  const cells=g.map((row,r)=>row.map((x,c)=>{
    const layer=paper?.[r]?.[c];
    const layers=1+(layer?.row||0)+(layer?.col||0);
    const contact=marks.get(r*w+c);
    const badge=contact?'<small class="contact-mark">'+contact+'</small>':'';
    const canPick=view ? state.status==='playing' : !showAfter && legal(state,actionFor(r,c));
    return '<button class="cell '+symbols[x]+(!showAfter && selected(r,c)?' selected':'')+'" data-do="cell-'+r+'-'+c+'" aria-label="'+coord(r,c)+' '+symbols[x]+(layers>1?', '+layers+' paper layers':'')+(contact?', '+contact:'')+'" '+(!canPick?'disabled':'')+'>'+paperMarks(layer)+(x==='.'?'':tile(symbols[x]))+badge+'</button>';
  }).join('')).join('');
  const idle={row:'Tap the upper row of two neighbors to preview their fold.',col:'Tap the left column of two neighbors to preview their fold.',pinch:'Tap the upper-left cell of a 2 × 2 block to preview a clockwise turn.'};
  const preview=after ? (after.status==='lost'?'<strong>Defeat if committed.</strong> ':after.status==='won'?'<strong>Winning move.</strong> ':'<strong>Preview.</strong> ')+after.note : '';
  shell({title:'Negative Space',section:'<span>'+(showAfter?'Result preview':selection?foldName(selection):puzzleTitle())+'</span><strong>'+h+' × '+w+'</strong>',
    stats:stat('Goals',state.goals+'<small> / '+state.goalsTotal+'</small>')+stat('Threats',state.threats)+stat('Pinches',state.charges+'<small> / '+state.pinches+'</small>'),
    board:view?'<div class="grid board-keys" role="group" aria-label="Paper sheet">'+cells+'</div>':
      '<div class="grid fold-sheet" style="--cols:'+w+';--rows:'+h+';--ratio:'+w/h+'">'+cells+(!selection?availableSeams(h,w):'')+seamOverlay(selection,h,w,showAfter)+'</div>',
    legend:key('anchor','Anchor')+key('goal','Goal')+key('threat','Threat')+(state.grid.some(row=>row.includes('W'))?key('wall','Wall'):''),
    tools:view?'':'<div class="tools">'+[['row','Fold rows'],['col','Fold cols'],['pinch','Pinch ↻']].map(([id,label])=>button(id,label,{pressed:mode===id,disabled:state.status!=='playing'})).join('')+'</div>',
    message:view?instructions():state.status!=='playing'?endCopy(state):preview||notice||idle[mode],
    actions:view?boardControls():flatControls(after)});
  if (view) {
    document.querySelector('.surface').prepend(view.element);
    renderBoard();
  } else if (!showAfter) liftSelection(document.querySelector('.fold-sheet'),selection,h,w);
}
onCommand(id=>{
  if (view?.busy) return;
  stopFold();
  let scene=null;
  if (view && id==='help') {
    return guide('Negative Space',
      '<p>Drag one row or column over its neighbor. Release halfway across to fold, or drag back to cancel. You can also tap or use the keyboard to select two neighboring tiles.</p>'+
      '<p>Bring the square anchor onto every ring and collide triangles in pairs. A triangle touching a ring or the anchor loses the run. Two rings block a fold. Win before the board locks at 2 × 2.</p>'+
      '<p>Choose Pinch and tap the upper-left tile of a 2 × 2 block twice to turn it clockwise. A turn costs one pinch and needs an empty space. Walls block turns and cannot land on a piece.</p>',
      button('pick','Puzzles…'));
  }
  if (id==='help') return guide('Negative Space','<p>Fold neighboring rows or columns together. Bring the square anchor onto every ring, and collide triangles in pairs to erase them.</p><p>A triangle touching a ring or the anchor loses the run. Two rings block a fold. A 2 × 2 pinch rotates clockwise and costs one charge. Win before the board locks at 2 × 2.</p><p>Select a seam and the first strip lifts off the page: on commit it flips over the seam and lands on its neighbor, and the pieces that meet resolve. <strong>Preview fold</strong> shows the result. The lines at the edges of the landing cells show the layers left behind. You can change the selection until you commit.</p>',button('pick','Puzzles…'));
  if (id==='new') return confirmRestart();
  if (id==='pick') return pickPuzzle();
  if (id==='again') return start(puzzleOf(state.puzzle));
  if (id==='next') return start(nextPuzzle());
  if (id.startsWith('play-')) {close();return start(puzzleOf(id.slice(5)));}
  if (view) {
    if (id.startsWith('cell-')) {
      const [,r,c]=id.split('-').map(Number);
      return tap({r,c});
    }
    if (id==='commit' && selection) return view.choose(selection);
    if (id==='reset') {close();return start(puzzleOf(state.puzzle));}
    origin=selection=null;
    mode=id==='pinch'?'pinch':'row';
    notice='';
    lastContacts=new Map();
    return draw();
  }
  lastContacts=new Map();
  if (id.startsWith('reset')) {state=initialState(puzzleOf(state.puzzle));close();save(saveKey,state);mode='row';}
  else if (id==='flip') {if (!showAfter && selection) scene=takeSheet(selection,state.grid.length,state.grid[0].length);showAfter=!showAfter;draw();playSheet(scene);return;}
  else if (id==='commit' && selection) {if (!showAfter) scene=takeSheet(selection,state.grid.length,state.grid[0].length);commit(selection);}
  else if (id.startsWith('cell-')) {
    const [,r,c]=id.split('-').map(Number),a=actionFor(r,c);
    if (legal(state,a)) {selection=a;showAfter=false;notice='';} return draw();
  } else if (['row','col','pinch'].includes(id)) {mode=id;notice='';}
  else notice='';
  selection=null;showAfter=false;draw();playSheet(scene);
});
draw();
