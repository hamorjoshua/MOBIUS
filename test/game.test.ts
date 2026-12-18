import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState, simulateAction, legal, upgrade, type Action} from '../src/engine.ts';
import {OPENING, WALLS} from '../src/puzzles.ts';
import {solve} from '../src/solver.ts';
import {generate, place} from '../src/generator.ts';
import LEVELS from '../src/levels.json' with {type: 'json'};

const fold = (axis: 'row' | 'col', i: number): Action => ({type: 'fold', axis, i});
const pinch = (r: number, c: number): Action => ({type: 'pinch', r, c});

test('the opening can collect three goals and clear four threats before lock', () => {
  let s = initialState(OPENING);
  for (const a of [fold('row', 0), fold('row', 1), fold('col', 0), pinch(0, 1), pinch(1, 1), fold('col', 0), pinch(0, 0), fold('col', 1), pinch(0, 0), fold('row', 1)]) {
    assert.ok(legal(s, a)); const before = structuredClone(s); const n = simulateAction(s, a); assert.deepEqual(s, before); s = n;
  }
  assert.equal(s.status, 'won'); assert.equal(s.goals, 3); assert.equal(s.threats, 0);
});

test('walls block pinches, nonempty wall collisions and double goals block folds', () => {
  const s = initialState(WALLS); assert.equal(legal(s, pinch(0, 0)), false);
  s.grid[0][1] = 'G'; assert.equal(legal(s, fold('row', 0)), false); assert.equal(legal(s, fold('col', 0)), false);
});

test('fatal folds can be previewed without ending the source game', () => {
  const s = initialState(OPENING); s.grid[1][2] = 'A'; const n = simulateAction(s, fold('row', 0));
  assert.equal(n.status, 'lost'); assert.equal(s.status, 'playing');
});

test('paper layers survive folds, rotate with pinches, and serialize with the board', () => {
  const row = simulateAction(initialState(OPENING), fold('row', 0));
  assert.deepEqual(row.paper[0][0], {row: 1, col: 0});
  const rotated = simulateAction(JSON.parse(JSON.stringify(row)), pinch(0, 0));
  assert.deepEqual(rotated.paper[0][1], {row: 0, col: 1});
  const col = simulateAction(rotated, fold('col', 0));
  assert.equal(col.paper.length, col.grid.length); assert.equal(col.paper[0].length, col.grid[0].length);
  assert.equal(col.paper.flat().reduce((n, p) => n + 1 + p.row + p.col, 0), 25);
});

test('saves from the single-board version load as the opening', () => {
  const old: any = {grid: OPENING.grid.map(r => [...r]), charges: 3, goals: 1, threats: 2, moves: 4, layout: 'open', status: 'playing', note: ''};
  const s = upgrade(old);
  assert.equal(s.puzzle, 'opening'); assert.equal(s.goalsTotal, 3); assert.equal(s.pinches, 4);
  assert.equal(s.paper.length, 5); assert.ok(legal(s, fold('row', 0)));
});

test('the solver confirms the opening study and the unsolvable wall study', () => {
  const open = solve(OPENING);
  assert.equal(open.shortest, 9); assert.equal(open.endings, 4);
  let s = initialState(OPENING);
  for (const a of open.line) { assert.ok(legal(s, a)); s = simulateAction(s, a); }
  assert.equal(s.status, 'won');
  assert.equal(solve(WALLS).solvable, false);
});

test('every generated level replays its solver line to a win in par moves', () => {
  assert.ok(LEVELS.length >= 15);
  for (const level of LEVELS) {
    const result = solve(level);
    assert.equal(result.shortest, level.par, level.id);
    let s = initialState(level);
    for (const a of result.line) s = simulateAction(s, a);
    assert.equal(s.status, 'won', level.id);
    assert.equal(s.moves, level.par);
  }
});

test('generation is deterministic for a seed', () => {
  const recipe = {tier: 't', rows: 4, cols: 4, goals: 2, threatPairs: 1, walls: 0, pinches: 0, moves: [2, 4] as [number, number], maxLines: 3};
  assert.deepEqual(place(recipe, 7), place(recipe, 7));
  assert.deepEqual(generate(recipe, 2, 1, 500), generate(recipe, 2, 1, 500));
});
