// Seeded puzzle generator. It places pieces at random, solves each candidate exhaustively,
// and keeps the ones that fit a tier's rules. Different tiers are different recipes, so
// new pieces or sheet sizes are a new recipe, not a new engine.
import type {Puzzle} from './engine.ts';
import {solve, type Solution} from './solver.ts';

export interface Recipe {
  tier: string;
  rows: number;
  cols: number;
  goals: number;
  threatPairs: number;
  walls: number;
  pinches: number;
  // Accept only puzzles whose shortest win is in this range.
  moves: [number, number];
  // Reject puzzles with more than this many shortest winning lines (too forgiving).
  maxLines: number;
  // Keep only puzzles that cannot be won without pinches.
  needsPinch?: boolean;
}

export interface Level extends Puzzle {
  tier: string;
  seed: number;
  par: number;
  difficulty: number;
}

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function place(recipe: Recipe, seed: number): Puzzle {
  const random = rng(seed);
  const cells = Array.from({length: recipe.rows * recipe.cols}, (_, i) => i);
  for (let i = cells.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [cells[i], cells[j]] = [cells[j], cells[i]];
  }
  const pieces = ['A', ...'G'.repeat(recipe.goals), ...'T'.repeat(2 * recipe.threatPairs), ...'W'.repeat(recipe.walls)];
  const flat = Array(recipe.rows * recipe.cols).fill('.');
  pieces.forEach((p, k) => { flat[cells[k]] = p; });
  const grid = Array.from({length: recipe.rows}, (_, r) => flat.slice(r * recipe.cols, (r + 1) * recipe.cols).join(''));
  return {id: recipe.tier + '-' + seed, name: '', grid, pinches: recipe.pinches};
}

// More moves and fewer winning lines among more positions make a harder puzzle.
export function difficulty(s: Solution) {
  return Math.round(10 * ((s.shortest ?? 0) + Math.log2(s.states / Math.max(1, s.shortestLines)))) / 10;
}

export function generate(recipe: Recipe, wanted: number, firstSeed = 1, tries = 2000): Level[] {
  const found: Level[] = [];
  const boards = new Set<string>();
  for (let seed = firstSeed; seed < firstSeed + tries && found.length < wanted; seed++) {
    const puzzle = place(recipe, seed);
    const board = puzzle.grid.join('/');
    if (boards.has(board)) continue;
    boards.add(board);
    const s = solve(puzzle);
    if (!s.solvable || s.truncated) continue;
    if (s.shortest! < recipe.moves[0] || s.shortest! > recipe.moves[1] || s.shortestLines > recipe.maxLines) continue;
    if (recipe.needsPinch && solve({...puzzle, pinches: 0}).solvable) continue;
    found.push({...puzzle, tier: recipe.tier, seed, par: s.shortest!, difficulty: difficulty(s)});
  }
  return found.sort((a, b) => a.difficulty - b.difficulty);
}
