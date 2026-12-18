import type {Puzzle} from './engine.ts';

// The original 5 × 5 study, and its two-wall variant (unsolvable by design).
export const OPENING: Puzzle = {id: 'opening', name: 'Opening', pinches: 4,
  grid: ['G.T.G', '.....', 'T.A.T', '.....', '..T.G']};
export const WALLS: Puzzle = {id: 'walls', name: 'Wall study', pinches: 4,
  grid: ['G.T.G', '.W...', 'T.A.T', '...W.', '..T.G']};
