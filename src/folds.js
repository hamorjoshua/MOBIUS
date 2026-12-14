// A visual copy folds over the real board. Only the real board accepts input.
const motionAllowed=()=>!matchMedia('(prefers-reduced-motion: reduce)').matches;
const rowFold=a=>a.type==='fold' && a.axis==='row';
export function paperMarks(layer) {
  if (!layer || !layer.row && !layer.col) return '';
  const lines=(n,axis)=>Array.from({length:Math.min(4,n)},(_,i)=>
    '<i class="ply '+axis+'" style="--inset:'+(1+i*2)+'px"></i>').join('');
  return '<span class="paper-edges" aria-hidden="true">'+lines(layer.row,'horizontal')+lines(layer.col,'vertical')+'</span>';
}

function turnBlock(grid,a,rows,cols) {
  const w=2,h=2,x=a.c,y=a.r;
  const leaf=document.createElement('div');
  leaf.className='paper-flap turn';
  leaf.setAttribute('aria-hidden','true');
  Object.assign(leaf.style,{
    left:(100*x/cols)+'%',top:(100*y/rows)+'%',width:(100*w/cols)+'%',height:(100*h/rows)+'%',
  });
  leaf.style.setProperty('--leaf-cols',w);
  leaf.style.setProperty('--leaf-rows',h);
  leaf.style.setProperty('--paper-size',(100*cols/w)+'% '+(100*rows/h)+'%');
  leaf.style.setProperty('--paper-pos',(cols===w?0:100*x/(cols-w))+'% '+(rows===h?0:100*y/(rows-h))+'%');
  const cells=grid.querySelectorAll('.cell');
  const sources=[0,1].flatMap(dy=>[0,1].map(dx=>cells[(y+dy)*cols+x+dx]));
  const face=document.createElement('div');
  face.className='flap-face front';
  for (const cell of sources) {
    const print=document.createElement('span');
    print.className='flap-print';print.innerHTML=cell.innerHTML;
    face.append(print);
  }
  leaf.append(face);
  sources.forEach(cell=>cell.classList.add('lifted'));
  grid.append(leaf);
  return leaf;
}
function bellows(grid,a,rows,cols) {
  const row=rowFold(a);
  grid.classList.add('bellows',row?'row':'col');
  grid.querySelectorAll('.cell').forEach((cell,index)=>{
    const r=Math.floor(index/cols),c=index%cols;
    const offset=(row?r:c)-a.i;
    if (offset>=0) cell.classList.add(offset===0?'ridge-first':offset===1?'ridge-second':'sliding');
    cell.style.backgroundPosition=(cols===1?0:100*c/(cols-1))+'% '+(rows===1?0:100*r/(rows-1))+'%';
  });
}
function bend(grid,from,to,duration) {
  grid.style.setProperty('--bend',to);
  return grid.animate([{'--bend':from},{'--bend':to}],{duration,easing:'ease-in-out'});
}
export function liftSelection(grid,a,rows,cols) {
  if (!a || a.type!=='fold') return;
  bellows(grid,a,rows,cols);
  if (motionAllowed()) bend(grid,'0deg','28deg',240);
  else grid.style.setProperty('--bend','28deg');
}

export function takeSheet(a,rows,cols) {
  if (!motionAllowed()) return null;
  const board=document.querySelector('.fold-sheet');
  const box=board.getBoundingClientRect();
  const original=Array.from(board.children).filter(el=>el.classList.contains('cell'));
  const initialAngle=getComputedStyle(board).getPropertyValue('--bend') || '0deg';
  const ghost=document.createElement('div');
  ghost.className='grid fold-sheet folding-copy';
  ghost.setAttribute('aria-hidden','true');
  ghost.inert=true;
  ghost.style.cssText=board.style.cssText;
  Object.assign(ghost.style,{width:box.width+'px',height:box.height+'px'});
  ghost.style.removeProperty('--bend');
  for (const cell of original){
    const printed=document.createElement('div');
    printed.className=cell.className;printed.classList.remove('lifted','selected','ridge-first','ridge-second','sliding');
    printed.innerHTML=cell.innerHTML;ghost.append(printed);
  }
  return {a,rows,cols,box,ghost,initialAngle};
}
let cancelActive=()=>{};
export function stopFold() {cancelActive();}
export function playSheet(scene) {
  if (!scene) return;
  const {a,rows,cols,box,ghost,initialAngle}=scene;
  const surface=document.querySelector('.surface'),result=surface.querySelector('.fold-sheet');
  const bounds=surface.getBoundingClientRect();
  Object.assign(ghost.style,{left:(box.left-bounds.left)+'px',top:(box.top-bounds.top)+'px'});
  surface.append(ghost);
  result.classList.add('awaiting-fold');
  const rects=Array.from(ghost.children,cell=>cell.getBoundingClientRect());
  const animations=[];
  let stopped=false;
  function cleanup(){
    stopped=true;animations.forEach(anim=>anim.cancel());ghost.remove();
    result.classList.remove('awaiting-fold','settling');cancelActive=()=>{};
  }
  cancelActive=cleanup;
  let turn;
  if (a.type==='pinch') {
    turn=turnBlock(ghost,a,rows,cols).animate([
      {transform:'rotate(0deg)'},{transform:'rotate(90deg)',offset:.85},{transform:'rotate(90deg)'},
    ],{duration:650,easing:'cubic-bezier(.34,.02,.18,1)',fill:'forwards'});
  } else {
    bellows(ghost,a,rows,cols);
    turn=bend(ghost,initialAngle,'60deg',680);
  }
  animations.push(turn);
  turn.finished.then(()=>{
    if(stopped)return;
    ghost.remove();result.classList.remove('awaiting-fold');
    result.classList.add('settling');
    const count=cols-Number(a.type==='fold' && a.axis==='col');
    const cells=Array.from(result.children).filter(el=>el.classList.contains('cell'));
    cells.forEach((cell,i)=>{
      const r=Math.floor(i/count),c=i%count;
      // At 60 degrees the two ridge faces occupy one original cell pitch.
      const start=rects[r*cols+c],end=cell.getBoundingClientRect();
      const tx=start.left-end.left,ty=start.top-end.top;
      animations.push(cell.animate([
        {transform:'translate('+tx+'px,'+ty+'px) scale('+start.width/end.width+','+start.height/end.height+')'},
        {transform:'none'},
      ],{duration:240,easing:'ease-out'}));
    });
    Promise.all(animations.slice(1).map(anim=>anim.finished)).then(()=>{if(!stopped)cleanup();}).catch(()=>{});
  }).catch(()=>{});
}
