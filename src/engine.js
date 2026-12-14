export function initialState(layout = 'open') {
  const grid = ['G.T.G','.....','T.A.T','.....','..T.G'].map(row => [...row]);
  if (layout === 'walls') grid[1][1] = grid[3][3] = 'W';
  return {grid, paper: blankPaper(grid), charges: 4, goals: 0, threats: 4, moves: 0, layout, status: 'playing', note: ''};
}

// Each value counts internal paper joins along its two local axes.
function blankPaper(grid) {
  return grid.map(row => row.map(() => ({row:0, col:0})));
}
function trackPaper(previous, next, a) {
  // Older saves have no crease history. Start tracking from their saved board.
  const paper = next.paper ?? blankPaper(previous.grid);
  next.paper = paper;
  if (a.type === 'pinch') {
    const {r,c} = a;
    const cycle = [[r,c],[r,c+1],[r+1,c+1],[r+1,c]];
    const turned = cycle.map(([y,x]) => ({row:paper[y][x].col,col:paper[y][x].row}));
    cycle.forEach(([y,x],i) => { paper[y][x] = turned[(i+3)%4]; });
    return;
  }
  const merged = foldPairs(paper,a.axis,a.i).map(([src,dst]) => ({
    row:src.row+dst.row+Number(a.axis==='row'),
    col:src.col+dst.col+Number(a.axis==='col'),
  }));
  if (a.axis==='row') paper.splice(a.i,2,merged);
  else paper.forEach((line,r) => line.splice(a.i,2,merged[r]));
}

function collision(a, b) {
  if (a === '.') return b;
  if (b === '.') return a;
  const pair = [a,b].sort().join('');
  return {TT: '.', AG: 'A', AT: 'fatal', GT: 'lost'}[pair] ?? 'blocked';
}

function foldPairs(grid, axis, i) {
  if (axis === 'row') return grid[i].map((a,c) => [a, grid[i+1][c]]);
  return grid.map(row => [row[i],row[i+1]]);
}

export function legal(s, a) {
  if (s.status !== 'playing') return false;
  const g = s.grid;
  if (a.type === 'pinch') {
    const {r,c} = a;
    if (!s.charges || !Number.isInteger(r) || !Number.isInteger(c) || r < 0 || c < 0 || r+1 >= g.length || c+1 >= g[0].length) return false;
    const cells = [g[r][c],g[r][c+1],g[r+1][c],g[r+1][c+1]];
    return cells.includes('.') && !cells.includes('W');
  }
  if (a.type !== 'fold' || !['row','col'].includes(a.axis)) return false;
  const length = a.axis === 'row' ? g.length : g[0].length;
  return length > 2 && Number.isInteger(a.i) && a.i >= 0 && a.i+1 < length &&
    foldPairs(g,a.axis,a.i).every(([x,y]) => collision(x,y) !== 'blocked');
}

function anyMove(s) {
  return s.grid.some((row,r) => legal(s,{type:'fold',axis:'row',i:r}) ||
    row.some((_,c) => legal(s,{type:'fold',axis:'col',i:c}) || legal(s,{type:'pinch',r,c})));
}

export function simulateAction(s,a) {
  if (!legal(s,a)) return s;
  const next = structuredClone(s);
  const g = next.grid;
  next.moves++;
  trackPaper(s,next,a);
  if (a.type === 'pinch') {
    const {r,c} = a;
    [g[r][c],g[r][c+1],g[r+1][c+1],g[r+1][c]] = [g[r+1][c],g[r][c],g[r][c+1],g[r+1][c+1]];
    next.charges--;
    next.note = 'Quarter-turn clockwise. One pinch spent.';
  } else {
    const pairs = foldPairs(g,a.axis,a.i);
    const merged = pairs.map(([x,y]) => collision(x,y));
    const fatal = merged.includes('fatal'), lost = merged.includes('lost');
    next.goals += pairs.filter(pair => pair.includes('A') && pair.includes('G')).length;
    next.threats -= 2*pairs.filter(([x,y]) => x === 'T' && y === 'T').length;
    const cells = merged.map(x => x === 'fatal' || x === 'lost' ? 'T' : x);
    if (a.axis === 'row') g.splice(a.i,2,cells);
    else g.forEach((row,r) => row.splice(a.i,2,cells[r]));
    const changes = [];
    if (next.goals > s.goals) changes.push('Goal collected');
    if (next.threats < s.threats) changes.push((s.threats-next.threats) + ' threats cleared');
    next.note = changes.join(' · ') || 'Seam closes. All pieces survive.';
    if (fatal || lost) {
      next.status = 'lost';
      next.note = fatal ? 'The anchor meets a threat.' : 'A threat consumes a goal.';
    }
  }
  if (next.status === 'playing') {
    if (next.goals === 3 && next.threats === 0) {
      next.status = 'won'; next.note = 'All goals collected and all threats cleared.';
    } else if ((g.length === 2 && g[0].length === 2) || !anyMove(next)) {
      next.status = 'lost'; next.note = 'The board has run out of room.';
    }
  }
  return next;
}
