import test from 'node:test';
import assert from 'node:assert/strict';
import {center, closeOffset, foldPose, framing, height, hinge, tilt, fieldOfView, type Fold} from '../src/three/layout.ts';
import {direction} from '../src/three/gestures.ts';

const size = {rows: 4, cols: 5};

test('rectangular sheets are centered and join counts determine thickness', () => {
  assert.deepEqual(center(size, 0, 0), {x: -2, z: -1.5});
  assert.deepEqual(center(size, 3, 4), {x: 2, z: 1.5});
  assert.equal(height({row: 0, col: 0}), 0.02);
  assert.equal(height({row: 2, col: 3}), 0.12);
});

test('edge turns and interior pleats land on the same neighbour and close without a gap', () => {
  for (const axis of ['row', 'col'] as const) {
    const row = axis === 'row';
    const count = row ? size.rows : size.cols;
    const key = row ? 'z' : 'x';
    for (let i = 0; i < count - 1; i++) {
      const fold: Fold = {type: 'fold', axis, i};
      for (const reverse of [false, true]) {
        const seam = hinge(size, fold, reverse);
        const removed = i + Number(reverse);
        const start = center(size, removed, removed)[key];
        const end = center(size, reverse ? i : i + 1, reverse ? i : i + 1)[key];
        assert.equal(seam[key], (start + end) / 2);
        assert.equal(seam.rotation, row ? 'x' : 'z');
        assert.ok((start - seam[key]) * seam.direction * (row ? -1 : 1) > 0);
        assert.equal(seam.tailLength === 0, removed === 0 || removed === count - 1);
        assert.equal(foldPose(seam, 0).crease, start);
        assert.equal(foldPose(seam, 1).crease, end);
        for (let step = 0; step <= 20; step++) {
          const {crease, rise, tilt} = foldPose(seam, step / 20);
          assert.ok(rise >= 0);
          assert.ok(Math.abs(Math.hypot(crease - seam[key], rise) - 0.5) < 1e-12);
          if (seam.tailLength) {
            const outerHeight = rise + seam.direction * seam.tailLength * Math.sin(tilt);
            assert.ok(Math.abs(outerHeight) < 1e-12);
          }
        }
        const next = {rows: size.rows - Number(row), cols: size.cols - Number(!row)};
        const offset = closeOffset(fold, reverse);
        for (let line = 0; line < count - 1; line++) {
          const old = line < removed ? line : line + 1;
          const following = (old - removed) * seam.outward > 0;
          const landed = center(size, old, old)[key] - (following ? seam.outward : 0);
          assert.equal(center(next, line, line)[key] + offset[key], landed);
        }
      }
    }
  }
});

test('camera fits and centres wide, tall and square sheets on a phone', () => {
  for (const rows of [2, 3, 5]) for (const cols of [2, 3, 5]) {
    for (const aspect of [0.72, 1, 1.5]) {
      const {distance, shift} = framing({rows, cols}, aspect);
      const slope = Math.tan(fieldOfView * Math.PI / 360);
      const edges = [-rows / 2, rows / 2].map(z => {
        const span = (distance - z * Math.sin(tilt)) * slope;
        assert.ok(cols / 2 < span * aspect);
        const y = -z * Math.cos(tilt) / span + 2 * shift;
        assert.ok(Math.abs(y) < 1);
        return y;
      });
      assert.ok(Math.abs(edges[0] + edges[1]) < 1e-10);
    }
  }
});

test('a drag follows projected axes and measures progress toward the chosen neighbor', () => {
  const project = (r: number, c: number) => ({x: r * 90, y: -c * 52 + r * 11});
  const cell = {r: 2, c: 1};
  const row = direction(cell, -45, -5, project);
  assert.deepEqual(row.action, {type: 'fold', axis: 'row', i: 1});
  assert.equal(row.reverse, true);
  assert.equal(row.progress(-45, -5.5), 0.5);
  assert.equal(row.progress(-180, -22), 1);
  assert.equal(row.progress(5, 1), 0);
  const col = direction(cell, 0, -20, project);
  assert.deepEqual(col.action, {type: 'fold', axis: 'col', i: 1});
  assert.equal(col.reverse, false);
  assert.equal(col.progress(0, -26), 0.5);
});
