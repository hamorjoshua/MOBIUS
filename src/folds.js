// A visual copy folds over the real board. Only the real board accepts input.
//
// A seam fold plays in three beats so the rule is legible:
//   1. Flip    - the first strip hinges over the seam and lands on its neighbour.
//                Its pieces ride the flap and arc onto the pieces below.
//   2. Collide - each stacked pair resolves in place (goal absorbed, threats
//                annihilate, a fatal contact flashes red).
//   3. Close   - the strip's old place is gone; the rest of the sheet slides in.
// The real board then settles from where the folded copy left each cell.
const motionAllowed=()=>!matchMedia('(prefers-reduced-motion: reduce)').matches;
const FLIP=560, COLLIDE=440, CLOSE=320, SETTLE=220;
const LIFT='-20deg';

export function paperMarks(layer) {
  if (!layer || !layer.row && !layer.col) return '';
  const lines=(n,axis)=>Array.from({length:Math.min(4,n)},(_,i)=>
    '<i class="ply '+axis+'" style="--inset:'+(1+i*2)+'px"></i>').join('');
  return '<span class="paper-edges" aria-hidden="true">'+lines(layer.row,'horizontal')+lines(layer.col,'vertical')+'</span>';
}

// Paint the crease texture per cell so cells can move independently.
function paintCells(grid,rows,cols) {
  grid.classList.add('paper-cells');
  Array.from(grid.children).filter(el=>el.classList.contains('cell')).forEach((cell,index)=>{
    const r=Math.floor(index/cols),c=index%cols;
    cell.style.backgroundSize=(100*cols)+'% '+(100*rows)+'%';
    cell.style.backgroundPosition=(cols===1?0:100*c/(cols-1))+'% '+(rows===1?0:100*r/(rows-1))+'%';
  });
}

// Selection preview: the strip that will move tilts up off the page toward its target.
export function liftSelection(grid,a,rows,cols) {
  if (!a || a.type!=='fold') return;
  const row=a.axis==='row';
  grid.classList.add('lifting',row?'row':'col');
  grid.querySelectorAll('.cell').forEach((cell,index)=>{
    const r=Math.floor(index/cols),c=index%cols, line=row?r:c;
    if (line===a.i) cell.classList.add('flap-src');
    if (line===a.i+1) cell.classList.add('flap-dst');
  });
  if (motionAllowed()) grid.querySelectorAll('.flap-src').forEach(cell=>cell.animate(
    [{transform:'none'},{transform:getComputedStyle(cell).transform}],{duration:220,easing:'ease-out'}));
}

export function takeSheet(a,rows,cols) {
  if (!motionAllowed()) return null;
  const board=document.querySelector('.fold-sheet');
  const box=board.getBoundingClientRect();
  const original=Array.from(board.children).filter(el=>el.classList.contains('cell'));
  const ghost=document.createElement('div');
  ghost.className='grid fold-sheet folding-copy';
  ghost.setAttribute('aria-hidden','true');
  ghost.inert=true;
  ghost.style.cssText=board.style.cssText;
  Object.assign(ghost.style,{width:box.width+'px',height:box.height+'px'});
  for (const cell of original){
    const printed=document.createElement('div');
    printed.className=cell.className;
    printed.classList.remove('lifted','selected','flap-src','flap-dst');
    printed.innerHTML=cell.innerHTML;
    printed.querySelector('.contact-mark')?.remove();
    ghost.append(printed);
  }
  return {a,rows,cols,box,ghost};
}

let cancelActive=()=>{};
export function stopFold() {cancelActive();}

const kind=cell=>['anchor','goal','threat'].find(k=>cell.classList.contains(k))||null;

function float(layer,cell,origin) {
  const piece=cell.querySelector('.piece');
  if (!piece) return null;
  const r=cell.getBoundingClientRect();
  const el=document.createElement('div');
  el.className='float-piece';
  Object.assign(el.style,{left:(r.left-origin.left)+'px',top:(r.top-origin.top)+'px',width:r.width+'px',height:r.height+'px'});
  el.append(piece.cloneNode(true));
  piece.style.visibility='hidden';
  layer.append(el);
  return el;
}

function burst(layer,el,tone) {
  const b=document.createElement('div');
  b.className='burst '+tone;
  Object.assign(b.style,{left:el.style.left,top:el.style.top,width:el.style.width,height:el.style.height});
  layer.append(b);
  return b.animate([{transform:'scale(.3)',opacity:.95},{transform:'scale(1.25)',opacity:0}],{duration:COLLIDE,easing:'ease-out',fill:'forwards'});
}

// Resolve one stacked pair. Mirrors engine collision(): AG -> A, TT -> clear, AT/GT -> loss.
function collide(layer,top,bottom,topKind,bottomKind,run) {
  if (!top || !bottom) return;
  const pair=[topKind,bottomKind].sort().join('');
  const vanish=[{transform:'scale(1)',opacity:1},{transform:'scale(1.35)',opacity:.9,offset:.35},{transform:'scale(0)',opacity:0}];
  const pulse=[{transform:'scale(1)'},{transform:'scale(1.22)',offset:.45},{transform:'scale(1)'}];
  const shake=dir=>[{transform:'translateX(0)'},{transform:'translateX('+(-4*dir)+'px)',offset:.15},{transform:'translateX('+(4*dir)+'px)',offset:.3},{transform:'translateX('+(-3*dir)+'px)',offset:.45},{transform:'scale(1.5)',opacity:0}];
  const opts={duration:COLLIDE,easing:'ease-in-out',fill:'forwards'};
  if (pair==='anchorgoal') {
    const [anchor,goal]=topKind==='anchor'?[top,bottom]:[bottom,top];
    run(goal.animate(vanish,opts)); run(anchor.animate(pulse,opts)); run(burst(layer,anchor,'gain'));
  } else if (pair==='threatthreat') {
    run(top.animate(shake(1),opts)); run(bottom.animate(shake(-1),opts)); run(burst(layer,top,'clear'));
  } else {
    // A threat meeting the anchor or a goal: the threat survives, the other piece is lost.
    const victim=topKind==='threat'?bottom:top;
    run(victim.animate([{opacity:1,filter:'none'},{opacity:1,filter:'drop-shadow(0 0 6px #d11)',offset:.3},{opacity:0,filter:'drop-shadow(0 0 6px #d11)'}],opts));
    run(burst(layer,victim,'bad'));
  }
}

function foldScene(scene,surface,result,animations,stopped) {
  const {a,rows,cols,ghost}=scene;
  const row=a.axis==='row';
  paintCells(ghost,rows,cols);
  ghost.style.perspective='900px';
  const cells=Array.from(ghost.children).filter(el=>el.classList.contains('cell'));
  const at=(line,k)=>row?cells[line*cols+k]:cells[k*cols+line];
  const span=row?cols:rows;
  const box=ghost.getBoundingClientRect();
  const W=box.width/cols, H=box.height/rows;
  const rects=cells.map(cell=>cell.getBoundingClientRect());

  // Pieces lift into a float layer above the paper so both halves of every collision stay visible.
  const layer=document.createElement('div');
  layer.className='float-layer';
  ghost.append(layer);
  const pairs=[];
  for (let k=0;k<span;k++) {
    const src=at(a.i,k), dst=at(a.i+1,k);
    pairs.push({src,dst,srcKind:kind(src),dstKind:kind(dst),mover:float(layer,src,box),stayer:float(layer,dst,box)});
  }

  // The flap: a strip of paper hinged on the seam. Front is the printed side, back is the reverse.
  const flap=document.createElement('div');
  flap.className='flip-flap';
  Object.assign(flap.style,row?{left:0,top:(a.i*H)+'px',width:box.width+'px',height:H+'px',transformOrigin:'50% 100%'}
                              :{left:(a.i*W)+'px',top:0,width:W+'px',height:box.height+'px',transformOrigin:'100% 50%'});
  const front=document.createElement('div'), back=document.createElement('div');
  front.className='flap-side front'; back.className='flap-side back '+(row?'row':'col');
  front.style.backgroundSize=box.width+'px '+box.height+'px';
  front.style.backgroundPosition=row?('0 '+(-a.i*H)+'px'):((-a.i*W)+'px 0');
  flap.append(front,back);
  ghost.insertBefore(flap,layer);
  pairs.forEach(p=>p.src.classList.add('hole'));

  const axis=row?'rotateX':'rotateY', end=row?'-180deg':'180deg', start=row?LIFT:LIFT.replace('-','');
  const flip=flap.animate([{transform:axis+'('+start+')'},{transform:axis+'('+end+')'}],{duration:FLIP,easing:'cubic-bezier(.45,.05,.3,1)',fill:'forwards'});
  animations.push(flip);
  // Each piece rides the flap: it rises toward the viewer over the seam, then lands on the neighbour.
  const dx=row?0:W, dy=row?H:0;
  for (const p of pairs) if (p.mover) animations.push(p.mover.animate([
    {transform:'translate(0,0) scale(1)',filter:'drop-shadow(0 0 0 #0000)'},
    {transform:'translate('+dx/2+'px,'+dy/2+'px) scale(1.38)',filter:'drop-shadow(0 8px 6px #3b2a1660)',offset:.5},
    {transform:'translate('+dx+'px,'+dy+'px) scale(1)',filter:'drop-shadow(0 0 0 #0000)'},
  ],{duration:FLIP,easing:'cubic-bezier(.45,.05,.3,1)',fill:'forwards'}));

  const wait=ms=>new Promise(done=>setTimeout(done,ms));
  return flip.finished.then(()=>{
    if (stopped()) return;
    // Beat 2: collisions, now that the pieces are stacked.
    const beat=[];
    const run=anim=>{beat.push(anim);animations.push(anim);};
    let any=false;
    for (const p of pairs) {
      if (p.mover && p.stayer) {any=true;collide(layer,p.mover,p.stayer,p.srcKind,p.dstKind,run);}
    }
    return any?Promise.all(beat.map(x=>x.finished)):wait(80);
  }).then(()=>{
    if (stopped()) return;
    // Beat 3: the gap closes. Everything before the seam slides one strip toward it.
    const shift=row?'translateY('+H+'px)':'translateX('+W+'px)';
    const slide={duration:CLOSE,easing:'cubic-bezier(.3,.7,.2,1)',fill:'forwards'};
    const moving=cells.filter((cell,index)=>{
      const line=row?Math.floor(index/cols):index%cols;
      return line<a.i;
    });
    // The vacated strip fades while the sheet slides over it, so no bare gap ever shows.
    moving.forEach(cell=>{cell.style.position='relative';cell.style.zIndex=2;});
    const edge=document.createElement('div');
    edge.className='sheet-edge';
    ghost.append(edge);
    const closing=[
      ...moving.map(cell=>cell.animate([{transform:'none'},{transform:shift}],slide)),
      edge.animate([{inset:'0'},{inset:row?H+'px 0 0 0':'0 0 0 '+W+'px'}],slide),
      ...pairs.map(p=>p.src.animate([{opacity:1},{opacity:0}],slide)),
    ];
    animations.push(...closing);
    return Promise.all(closing.map(x=>x.finished));
  }).then(()=>{
    if (stopped()) return;
    // Hand over to the real board: each new cell starts where its folded copy ended.
    const count=row?cols:cols-1;
    const next=Array.from(result.children).filter(el=>el.classList.contains('cell'));
    ghost.remove();
    result.classList.remove('awaiting-fold');
    result.classList.add('settling');
    paintCells(result,next.length/count,count);
    const settle=next.map((cell,i)=>{
      const r=Math.floor(i/count),c=i%count;
      const from=rects[row?(r+1)*cols+c:r*cols+c+1], to=cell.getBoundingClientRect();
      return cell.animate([
        {transform:'translate('+(from.left-to.left)+'px,'+(from.top-to.top)+'px) scale('+from.width/to.width+','+from.height/to.height+')'},
        {transform:'none'},
      ],{duration:SETTLE,easing:'ease-out'});
    });
    animations.push(...settle);
    return Promise.all(settle.map(x=>x.finished));
  });
}

function pinchScene(scene,animations) {
  const {a,rows,cols,ghost}=scene;
  const x=a.c,y=a.r;
  const plate=document.createElement('div');
  plate.className='paper-flap turn';
  Object.assign(plate.style,{left:(100*x/cols)+'%',top:(100*y/rows)+'%',width:(200/cols)+'%',height:(200/rows)+'%'});
  plate.style.setProperty('--paper-size',(100*cols/2)+'% '+(100*rows/2)+'%');
  plate.style.setProperty('--paper-pos',(cols===2?0:100*x/(cols-2))+'% '+(rows===2?0:100*y/(rows-2))+'%');
  const cells=ghost.querySelectorAll('.cell');
  const sources=[0,1].flatMap(dy=>[0,1].map(dx=>cells[(y+dy)*cols+x+dx]));
  const face=document.createElement('div');
  face.className='flap-face front';
  for (const cell of sources) {
    const print=document.createElement('span');
    print.className='flap-print';print.innerHTML=cell.innerHTML;
    face.append(print);
  }
  plate.append(face);
  sources.forEach(cell=>cell.classList.add('lifted'));
  ghost.append(plate);
  const timing={duration:700,easing:'cubic-bezier(.34,.02,.18,1)',fill:'forwards'};
  const turn=plate.animate([
    {transform:'rotate(0deg) scale(1)',boxShadow:'0 0 0 #0000'},
    {transform:'rotate(45deg) scale(1.08)',boxShadow:'0 10px 14px #3b2a1650',offset:.5},
    {transform:'rotate(90deg) scale(1)',boxShadow:'0 0 0 #0000'},
  ],timing);
  animations.push(turn);
  // Pieces stay upright while the plate turns, so they visibly travel around the block.
  face.querySelectorAll('.piece').forEach(piece=>animations.push(piece.animate([
    {transform:'rotate(0deg)'},{transform:'rotate(-45deg)',offset:.5},{transform:'rotate(-90deg)'},
  ],timing)));
  return turn.finished;
}

export function playSheet(scene) {
  if (!scene) return;
  const surface=document.querySelector('.surface'),result=surface.querySelector('.fold-sheet');
  const bounds=surface.getBoundingClientRect();
  const {ghost,box}=scene;
  Object.assign(ghost.style,{left:(box.left-bounds.left)+'px',top:(box.top-bounds.top)+'px'});
  surface.append(ghost);
  result.classList.add('awaiting-fold');
  const animations=[];
  let stopped=false;
  function cleanup(){
    stopped=true;animations.forEach(anim=>anim.cancel());ghost.remove();
    result.classList.remove('awaiting-fold','settling','paper-cells');
    result.querySelectorAll('.cell').forEach(cell=>cell.style.removeProperty('background-size')||cell.style.removeProperty('background-position'));
    cancelActive=()=>{};
  }
  cancelActive=cleanup;
  const done=scene.a.type==='pinch'?pinchScene(scene,animations):foldScene(scene,surface,result,animations,()=>stopped);
  done.then(()=>{if(!stopped)cleanup();}).catch(()=>{});
}
