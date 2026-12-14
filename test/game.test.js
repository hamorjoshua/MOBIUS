import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,simulateAction,legal} from '../src/engine.js';
const fold=(axis,i)=>({type:'fold',axis,i}),pinch=(r,c)=>({type:'pinch',r,c});
test('the opening can collect three goals and clear four threats before lock',()=>{
  let s=initialState();
  for (const a of [fold('row',0),fold('row',1),fold('col',0),pinch(0,1),pinch(1,1),fold('col',0),pinch(0,0),fold('col',1),pinch(0,0),fold('row',1)]) {
    assert.ok(legal(s,a));const before=structuredClone(s);const n=simulateAction(s,a);assert.deepEqual(s,before);s=n;
  }
  assert.equal(s.status,'won');assert.equal(s.goals,3);assert.equal(s.threats,0);
});
test('walls block pinches, nonempty wall collisions and double goals block folds',()=>{
  const s=initialState('walls');assert.equal(legal(s,pinch(0,0)),false);
  s.grid[0][1]='G';assert.equal(legal(s,fold('row',0)),false);assert.equal(legal(s,fold('col',0)),false);
});
test('fatal folds can be previewed without ending the source game',()=>{
  const s=initialState(); s.grid[1][2]='A';const n=simulateAction(s,fold('row',0));
  assert.equal(n.status,'lost');assert.equal(s.status,'playing');
});
test('paper layers survive folds, rotate with pinches, and serialize with the board',()=>{
  const old=initialState();delete old.paper;
  const row=simulateAction(old,fold('row',0));
  assert.deepEqual(row.paper[0][0],{row:1,col:0});assert.equal(old.paper,undefined);
  const rotated=simulateAction(JSON.parse(JSON.stringify(row)),pinch(0,0));
  assert.deepEqual(rotated.paper[0][1],{row:0,col:1});
  const col=simulateAction(rotated,fold('col',0));
  assert.equal(col.paper.length,col.grid.length);assert.equal(col.paper[0].length,col.grid[0].length);
  assert.equal(col.paper.flat().reduce((n,p)=>n+1+p.row+p.col,0),25);
});
