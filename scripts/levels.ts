// Builds src/levels.json: a ramp of generated, solver-checked puzzles.
// Run with: npm run levels
import {writeFileSync} from 'node:fs';
import {generate, type Recipe} from '../src/generator.ts';

export const RAMP: [Recipe, number][] = [
  [{tier: 'First folds', rows: 3, cols: 3, goals: 1, threatPairs: 0, walls: 0, pinches: 0, moves: [1, 2], maxLines: 3}, 3],
  [{tier: 'Two rings', rows: 4, cols: 4, goals: 2, threatPairs: 0, walls: 0, pinches: 0, moves: [2, 4], maxLines: 3}, 3],
  [{tier: 'Threats', rows: 4, cols: 4, goals: 1, threatPairs: 1, walls: 0, pinches: 0, moves: [2, 4], maxLines: 3}, 3],
  [{tier: 'Pinches', rows: 4, cols: 4, goals: 2, threatPairs: 1, walls: 0, pinches: 1, moves: [3, 6], maxLines: 3, needsPinch: true}, 3],
  [{tier: 'Full sheet', rows: 5, cols: 5, goals: 2, threatPairs: 1, walls: 0, pinches: 2, moves: [5, 8], maxLines: 6, needsPinch: true}, 3],
  [{tier: 'Walls', rows: 5, cols: 5, goals: 2, threatPairs: 1, walls: 2, pinches: 2, moves: [5, 8], maxLines: 6}, 2],
  [{tier: 'Masterworks', rows: 5, cols: 5, goals: 3, threatPairs: 2, walls: 0, pinches: 4, moves: [8, 11], maxLines: 60}, 3],
];

const levels = [];
for (const [recipe, wanted] of RAMP) {
  const t = Date.now();
  const found = generate(recipe, wanted, 1, recipe.rows * recipe.cols >= 25 ? 400 : 4000);
  console.log(recipe.tier.padEnd(12), found.length + '/' + wanted, found.map(l => l.par + 'm d' + l.difficulty).join(' '), Date.now() - t + 'ms');
  levels.push(...found.map((l, k) => ({...l, name: recipe.tier + ' ' + (k + 1)})));
}
writeFileSync(new URL('../src/levels.json', import.meta.url), JSON.stringify(levels, null, 1) + '\n');
