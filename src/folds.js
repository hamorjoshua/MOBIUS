// A visual copy folds over the real board. Only the real board accepts input.
const motionAllowed=()=>!matchMedia('(prefers-reduced-motion: reduce)').matches;
const rowFold=a=>a.type==='fold' && a.axis==='row';
const angle=(a,value)=>a.type==='pinch'?'rotate('+value+'deg)':
  'perspective(780px) rotate'+(rowFold(a)?'X('+(-value):'Y('+value)+'deg)';

export function paperMarks(layer) {
  if (!layer || !layer.row && !layer.col) return '';
  const lines=(n,axis)=>Array.from({length:Math.min(4,n)},(_,i)=>
    '<i class="ply '+axis+'" style="--inset:'+(1+i*2)+'px"></i>').join('');
  return '<span class="paper-edges" aria-hidden="true">'+lines(layer.row,'horizontal')+lines(layer.col,'vertical')+'</span>';
}

function stripCells(grid,a,rows,cols) {
  const all=Array.from(grid.children).filter(el=>el.classList.contains('cell'));
  if (a.type==='pinch') return [0,1].flatMap(dy=>[0,1].map(dx=>all[(a.r+dy)*cols+a.c+dx]));
  return rowFold(a)?all.slice(a.i*cols,(a.i+1)*cols):all.filter((_,i)=>i%cols===a.i);
}
function flap(grid,a,rows,cols) {
  const pin=a.type==='pinch', row=rowFold(a), w=pin?2:row?cols:1,h=pin?2:row?1:rows;
  const x=pin?a.c:row?0:a.i,y=pin?a.r:row?a.i:0;
  const leaf=document.createElement('div');
  leaf.className='paper-flap '+(pin?'turn':row?'across':'down');
  leaf.setAttribute('aria-hidden','true');
  Object.assign(leaf.style,{
    left:(100*x/cols)+'%',top:(100*y/rows)+'%',width:(100*w/cols)+'%',height:(100*h/rows)+'%',
  });
  leaf.style.setProperty('--leaf-cols',w);
  leaf.style.setProperty('--leaf-rows',h);
  leaf.style.setProperty('--paper-size',(100*cols/w)+'% '+(100*rows/h)+'%');
  leaf.style.setProperty('--paper-pos',(cols===w?0:100*x/(cols-w))+'% '+(rows===h?0:100*y/(rows-h))+'%');
  const sources=stripCells(grid,a,rows,cols);
  const faces=pin?['front']:['front','verso'];
  for (const side of faces) {
    const face=document.createElement('div');
    face.className='flap-face '+side;
    for (const cell of sources) {
      const print=document.createElement('span');
      print.className='flap-print';print.innerHTML=cell.innerHTML;
      face.append(print);
    }
    leaf.append(face);
  }
  sources.forEach(cell=>cell.classList.add('lifted'));
  grid.append(leaf);
  return leaf;
}
export function liftSelection(grid,a,rows,cols) {
  if (!a || a.type!=='fold') return;
  const leaf=flap(grid,a,rows,cols);
  leaf.style.transform=angle(a,53);
  if (motionAllowed()) leaf.animate([{transform:angle(a,0)},{transform:angle(a,53)}],{duration:240,easing:'ease-out'});
}

export function takeSheet(a,rows,cols) {
  if (!motionAllowed()) return null;
  const board=document.querySelector('.fold-sheet');
  const box=board.getBoundingClientRect();
  const original=Array.from(board.children).filter(el=>el.classList.contains('cell'));
  const initialAngle=board.querySelector('.paper-flap')?53:0;
  const ghost=document.createElement('div');
  ghost.className='grid fold-sheet folding-copy';
  ghost.setAttribute('aria-hidden','true');
  ghost.inert=true;
  ghost.style.cssText=board.style.cssText;
  Object.assign(ghost.style,{width:box.width+'px',height:box.height+'px'});
  for (const cell of original){
    const printed=document.createElement('div');
    printed.className=cell.className;printed.classList.remove('lifted','selected');
    printed.innerHTML=cell.innerHTML;ghost.append(printed);
  }
  return {a,rows,cols,box,ghost,initialAngle,rects:original.map(el=>el.getBoundingClientRect())};
}
let cancelActive=()=>{};
export function stopFold() {cancelActive();}
export function playSheet(scene) {
  if (!scene) return;
  const {a,rows,cols,box,ghost,initialAngle,rects}=scene;
  const surface=document.querySelector('.surface'),result=surface.querySelector('.fold-sheet');
  const bounds=surface.getBoundingClientRect();
  Object.assign(ghost.style,{left:(box.left-bounds.left)+'px',top:(box.top-bounds.top)+'px'});
  surface.append(ghost);
  result.classList.add('awaiting-fold');
  const leaf=flap(ghost,a,rows,cols),pin=a.type==='pinch';
  const animations=[];
  let stopped=false;
  function cleanup(){
    stopped=true;animations.forEach(anim=>anim.cancel());ghost.remove();
    result.classList.remove('awaiting-fold','settling');cancelActive=()=>{};
  }
  cancelActive=cleanup;
  const turn=leaf.animate([
    {transform:angle(a,initialAngle)}, {transform:angle(a,pin?90:179.7),offset:.85},
    {transform:angle(a,pin?90:179.7)},
  ],{duration:pin?650:920,easing:'cubic-bezier(.34,.02,.18,1)',fill:'forwards'});
  animations.push(turn);
  turn.finished.then(()=>{
    if(stopped)return;
    ghost.remove();result.classList.remove('awaiting-fold');
    result.classList.add('settling');
    const count=cols-Number(a.type==='fold' && a.axis==='col');
    const cells=Array.from(result.children).filter(el=>el.classList.contains('cell'));
    cells.forEach((cell,i)=>{
      const r=Math.floor(i/count),c=i%count;
      const fromR=r+Number(rowFold(a) && r>=a.i);
      const fromC=c+Number(a.type==='fold' && !rowFold(a) && c>=a.i);
      const start=rects[fromR*cols+fromC],end=cell.getBoundingClientRect();
      const tx=start.left-end.left,ty=start.top-end.top;
      animations.push(cell.animate([
        {transform:'translate('+tx+'px,'+ty+'px) scale('+start.width/end.width+','+start.height/end.height+')'},
        {transform:'none'},
      ],{duration:240,easing:'ease-out'}));
    });
    Promise.all(animations.slice(1).map(anim=>anim.finished)).then(()=>{if(!stopped)cleanup();}).catch(()=>{});
  }).catch(()=>{});
}
