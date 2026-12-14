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
