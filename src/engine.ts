// Rules for MÖBIUS. A puzzle is data; the rules below work on any rectangular sheet.
// The board helpers (foldGrid, pinchGrid, collide) are shared with the solver, so the
// game and the level generator can never disagree about what a move does.

export type Piece = '.' | 'A' | 'G' | 'T' | 'W';
export type Action =
  | {type: 'fold'; axis: 'row' | 'col'; i: number}
  | {type: 'pinch'; r: number; c: number};
export type Status = 'playing' | 'won' | 'lost';
export interface Layer {row: number; col: number}

export interface Puzzle {
  id: string;
  name: string;
  // One string per row: A anchor, G goal, T threat, W wall, . empty paper.
  grid: string[];
  pinches: number;
  // The sheet locks when it shrinks to this size. Defaults to 2 × 2.
  floor?: [number, number];
}

export interface State {
  puzzle: string;
  grid: Piece[][];
  paper: Layer[][];
  charges: number;
  pinches: number;
  goals: number;
  goalsTotal: number;
  threats: number;
  moves: number;
  floor: [number, number];
  status: Status;
  note: string;
}

// What two pieces become when a fold lands one on the other. Pairs are sorted.
// 'lost' and 'fatal' end the run; any pair not listed blocks the fold.
type Outcome = Piece | 'lost' | 'fatal' | 'blocked';
export const COLLISIONS: Record<string, Outcome> = {
  AG: 'A',      // the anchor collects a goal
  TT: '.',      // two threats erase each other
  AT: 'fatal',  // a threat reaches the anchor
  GT: 'lost',   // a threat consumes a goal
};

export function collide(a: Piece, b: Piece): Outcome {
  if (a === '.') return b;
  if (b === '.') return a;
  return COLLISIONS[[a, b].sort().join('')] ?? 'blocked';
}

export function foldPairs<T>(grid: T[][], axis: 'row' | 'col', i: number): [T, T][] {
  if (axis === 'row') return grid[i].map((a, c) => [a, grid[i + 1][c]]);
  return grid.map(row => [row[i], row[i + 1]]);
}

const count = (grid: Piece[][], piece: Piece) => grid.reduce((n, row) => n + row.filter(x => x === piece).length, 0);

export function initialState(puzzle: Puzzle): State {
  const grid = puzzle.grid.map(row => [...row] as Piece[]);
  return {
    puzzle: puzzle.id, grid, paper: grid.map(row => row.map(() => ({row: 0, col: 0}))),
    charges: puzzle.pinches, pinches: puzzle.pinches,
    goals: 0, goalsTotal: count(grid, 'G'), threats: count(grid, 'T'), moves: 0,
    floor: puzzle.floor ?? [2, 2], status: 'playing', note: '',
  };
}

// Saves made before puzzles were data describe the opening 5 × 5 board.
export function upgrade(saved: any): State {
  const s = {...saved};
  s.puzzle ??= saved.layout === 'walls' ? 'walls' : 'opening';
  s.goalsTotal ??= 3;
  s.pinches ??= 4;
  s.floor ??= [2, 2];
  s.paper ??= s.grid.map((row: Piece[]) => row.map(() => ({row: 0, col: 0})));
  delete s.layout;
  return s;
}

export function legal(s: Pick<State, 'grid' | 'charges' | 'status'>, a: Action): boolean {
  if (s.status !== 'playing') return false;
  const g = s.grid;
  if (a.type === 'pinch') {
    const {r, c} = a;
    if (!s.charges || !Number.isInteger(r) || !Number.isInteger(c) || r < 0 || c < 0 || r + 1 >= g.length || c + 1 >= g[0].length) return false;
    const cells = [g[r][c], g[r][c + 1], g[r + 1][c], g[r + 1][c + 1]];
    return cells.includes('.') && !cells.includes('W');
  }
  if (a.type !== 'fold' || !['row', 'col'].includes(a.axis)) return false;
  const length = a.axis === 'row' ? g.length : g[0].length;
  return length > 2 && Number.isInteger(a.i) && a.i >= 0 && a.i + 1 < length &&
    foldPairs(g, a.axis, a.i).every(([x, y]) => collide(x, y) !== 'blocked');
}

export function actions(s: Pick<State, 'grid'>): Action[] {
  const list: Action[] = [];
  const rows = s.grid.length, cols = s.grid[0].length;
  for (let i = 0; i + 1 < rows; i++) list.push({type: 'fold', axis: 'row', i});
  for (let i = 0; i + 1 < cols; i++) list.push({type: 'fold', axis: 'col', i});
  for (let r = 0; r + 1 < rows; r++) for (let c = 0; c + 1 < cols; c++) list.push({type: 'pinch', r, c});
  return list;
}

// Board-only effect of a legal move: the new grid plus what collided.
export function applyToGrid(grid: Piece[][], a: Action) {
  const g = grid.map(row => row.slice());
  if (a.type === 'pinch') {
    const {r, c} = a;
    [g[r][c], g[r][c + 1], g[r + 1][c + 1], g[r + 1][c]] = [g[r + 1][c], g[r][c], g[r][c + 1], g[r + 1][c + 1]];
    return {grid: g, collected: 0, cleared: 0, fatal: false, lost: false};
  }
  const pairs = foldPairs(g, a.axis, a.i);
  const merged = pairs.map(([x, y]) => collide(x, y));
  const cells = merged.map(x => (x === 'fatal' || x === 'lost' ? 'T' : x) as Piece);
  if (a.axis === 'row') g.splice(a.i, 2, cells);
  else g.forEach((row, r) => row.splice(a.i, 2, cells[r]));
  return {
    grid: g,
    collected: pairs.filter(p => p.includes('A') && p.includes('G')).length,
    cleared: 2 * pairs.filter(([x, y]) => x === 'T' && y === 'T').length,
    fatal: merged.includes('fatal'), lost: merged.includes('lost'),
  };
}

function trackPaper(paper: Layer[][], a: Action) {
  if (a.type === 'pinch') {
    const {r, c} = a;
    const cycle = [[r, c], [r, c + 1], [r + 1, c + 1], [r + 1, c]];
    const turned = cycle.map(([y, x]) => ({row: paper[y][x].col, col: paper[y][x].row}));
    cycle.forEach(([y, x], i) => { paper[y][x] = turned[(i + 3) % 4]; });
    return;
  }
  const merged = foldPairs(paper, a.axis, a.i).map(([src, dst]) => ({
    row: src.row + dst.row + Number(a.axis === 'row'),
    col: src.col + dst.col + Number(a.axis === 'col'),
  }));
  if (a.axis === 'row') paper.splice(a.i, 2, merged);
  else paper.forEach((line, r) => line.splice(a.i, 2, merged[r]));
}

export function locked(grid: Piece[][], floor: [number, number]) {
  return grid.length <= floor[0] && grid[0].length <= floor[1];
}

export function simulateAction(s: State, a: Action): State {
  if (!legal(s, a)) return s;
  const next: State = structuredClone(s);
  next.moves++;
  trackPaper(next.paper, a);
  const result = applyToGrid(s.grid, a);
  next.grid = result.grid;
  if (a.type === 'pinch') {
    next.charges--;
    next.note = 'Quarter-turn clockwise. One pinch spent.';
  } else {
    next.goals += result.collected;
    next.threats -= result.cleared;
    const changes = [];
    if (result.collected) changes.push(result.collected > 1 ? result.collected + ' goals collected' : 'Goal collected');
    if (result.cleared) changes.push(result.cleared + ' threats cleared');
    next.note = changes.join(' · ') || 'Seam closes. All pieces survive.';
    if (result.fatal || result.lost) {
      next.status = 'lost';
      next.note = result.fatal ? 'The anchor meets a threat.' : 'A threat consumes a goal.';
    }
  }
  if (next.status === 'playing') {
    if (next.goals === next.goalsTotal && next.threats === 0) {
      next.status = 'won'; next.note = 'All goals collected and all threats cleared.';
    } else if (locked(next.grid, next.floor) || !actions(next).some(x => legal(next, x))) {
      next.status = 'lost'; next.note = 'The board has run out of room.';
    }
  }
  return next;
}
