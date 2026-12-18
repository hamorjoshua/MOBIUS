// Exhaustive breadth-first solver. A position is the board plus the pinches left:
// collected goals and cleared threats are gone from the board, so nothing else matters.
import {actions, applyToGrid, legal, locked, type Action, type Piece, type Puzzle} from './engine.ts';

export interface Solution {
  solvable: boolean;
  // Fewest moves to win, and how many distinct move sequences of that length win.
  shortest: number | null;
  shortestLines: number;
  // How many different winning end positions exist, at any length.
  endings: number;
  states: number;
  // True when the search hit its state limit before finishing.
  truncated: boolean;
  line: Action[];
}

interface Node {grid: Piece[][]; charges: number; depth: number; ways: number; parent: string | null; via: Action | null}

const keyOf = (grid: Piece[][], charges: number) => grid.map(row => row.join('')).join('/') + '|' + charges;
const has = (grid: Piece[][], piece: Piece) => grid.some(row => row.includes(piece));

export function solve(puzzle: Puzzle, limit = 400_000): Solution {
  const floor = puzzle.floor ?? [2, 2];
  const start = puzzle.grid.map(row => [...row] as Piece[]);
  const seen = new Map<string, Node>();
  const startKey = keyOf(start, puzzle.pinches);
  seen.set(startKey, {grid: start, charges: puzzle.pinches, depth: 0, ways: 1, parent: null, via: null});
  let frontier = [startKey];
  let shortest: number | null = null, shortestLines = 0, firstWin: string | null = null;
  const endings = new Set<string>();
  let truncated = false;

  for (let depth = 0; frontier.length; depth++) {
    const next: string[] = [];
    for (const key of frontier) {
      const node = seen.get(key)!;
      const s = {grid: node.grid, charges: node.charges, status: 'playing' as const};
      for (const a of actions(s)) {
        if (!legal(s, a)) continue;
        const r = applyToGrid(node.grid, a);
        if (r.fatal || r.lost) continue;
        const charges = node.charges - Number(a.type === 'pinch');
        const k = keyOf(r.grid, charges);
        const won = !has(r.grid, 'G') && !has(r.grid, 'T');
        const known = seen.get(k);
        if (known) {
          if (known.depth === depth + 1) known.ways += node.ways;
          if (won && known.depth === depth + 1 && shortest === depth + 1) shortestLines += node.ways;
          continue;
        }
        if (seen.size >= limit) { truncated = true; continue; }
        seen.set(k, {grid: r.grid, charges, depth: depth + 1, ways: node.ways, parent: key, via: a});
        if (won) {
          endings.add(r.grid.map(row => row.join('')).join('/'));
          if (shortest === null) { shortest = depth + 1; firstWin = k; }
          if (shortest === depth + 1) shortestLines += node.ways;
          continue;
        }
        // A locked sheet, or one with no legal move, is a dead end; it adds no frontier.
        if (!locked(r.grid, floor)) next.push(k);
      }
    }
    frontier = next;
  }

  const line: Action[] = [];
  for (let k = firstWin; k && seen.get(k)!.via; k = seen.get(k)!.parent) line.unshift(seen.get(k)!.via!);
  return {solvable: shortest !== null, shortest, shortestLines, endings: endings.size, states: seen.size, truncated, line};
}
