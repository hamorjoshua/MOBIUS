import test from 'node:test';
import assert from 'node:assert/strict';
import {BoxGeometry, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry, Vector3} from 'three';
import {center, type Fold} from '../src/three/layout.ts';
import {effects} from '../src/three/motion.ts';
import type {Tile} from '../src/three/paper.ts';

const size = {rows: 4, cols: 5};
const up = new Vector3(0, 1, 0);

// Build the actual scene graph without a canvas, image loader or WebGL context.
function board(sheet: Group): Tile[][] {
  const box = new BoxGeometry(0.98, 1, 0.98);
  const plane = new PlaneGeometry();
  const ink = new MeshBasicMaterial();
  return Array.from({length: size.rows}, (_, r) => Array.from({length: size.cols}, (_, c) => {
    const root = new Group();
    const {x, z} = center(size, r, c);
    root.position.set(x, 0, z);
    const paper = new Mesh(box, new MeshLambertMaterial());
    const token = new Mesh(plane, ink);
    token.rotation.x = -Math.PI / 2;
    token.position.y = 0.024;
    root.add(paper, token);
    sheet.add(root);
    return {root, paper, token, h: 0.02, piece: 'T', r, c};
  }));
}

function near(actual: Vector3, expected: Vector3) {
  assert.ok(actual.distanceTo(expected) < 1e-9, `${actual.toArray()} != ${expected.toArray()}`);
}

test('folding and unwinding keep both joints connected, the outside edge grounded and tokens face up', () => {
  const fx = effects();
  for (const axis of ['row', 'col'] as const) {
    const count = axis === 'row' ? size.rows : size.cols;
    for (let i = 0; i < count - 1; i++) for (const reverse of [false, true]) {
      const sheet = new Group();
      const tiles = board(sheet);
      const line = (k: number) => axis === 'row' ? tiles[k][1] : tiles[1][k];
      const g = i + Number(reverse);
      const sign = reverse ? 1 : -1;
      const grabbed = line(g);
      const neighbour = line(g - sign);
      const outer = line(reverse ? count - 1 : 0);
      const along = axis === 'row' ? 'z' : 'x';
      const distance = (d: number) => new Vector3().setComponent(axis === 'row' ? 2 : 0, sign * d);
      const start = grabbed.root.position.clone();
      const end = neighbour.root.position.clone();
      const hinge = start.clone().lerp(end, 0.5);
      const action: Fold = {type: 'fold', axis, i};
      const motion = fx.fold(sheet, tiles, action, reverse);
      const halves: Tile['paper'][] = [];
      sheet.traverse(mesh => {
        if (mesh instanceof Mesh && mesh.material === grabbed.paper.material) halves.push(mesh);
      });
      assert.equal(halves.length, grabbed === outer ? 1 : 2);
      const far = halves.find(mesh => mesh !== grabbed.paper);
      if (far) {
        for (const mesh of halves) {
          mesh.geometry.computeBoundingBox();
          const box = mesh.geometry.boundingBox!;
          assert.ok(Math.abs(box.getSize(new Vector3())[along] - 0.49) < 1e-6);
          assert.equal(box.getCenter(new Vector3())[along] * sign > 0, mesh === far);
        }
      }
      for (const t of [0, 0.25, 0.5, 0.75, 1, 0.6, 0.1, 0]) {
        motion.flip(t);
        const crease = grabbed.root.getWorldPosition(new Vector3());
        near(grabbed.root.localToWorld(distance(-0.5)), hinge);
        near(neighbour.root.getWorldPosition(new Vector3()), end);
        const token = grabbed.token.getWorldPosition(new Vector3());
        assert.ok(token.y > crease.y);
        near(token.setY(crease.y), crease);
        if (t === 0 || t === 1) near(crease, t === 0 ? start : end);
        if (t === 0.5) near(crease, hinge.clone().setY(0.5));
        if (far) {
          near(far.localToWorld(new Vector3(0, -0.5, 0)), crease);
          // The first following tile's centre is one full cell beyond B.
          near(line(g + sign).root.localToWorld(distance(-1)), crease);
          const edge = outer.root.localToWorld(distance(0.5));
          assert.ok(Math.abs(edge.y) < 1e-9);
          if (t === 1) assert.equal(edge[along], sign * (count / 2 - 1));
        }
        for (const {token} of tiles.flat()) {
          assert.ok(token.visible);
          near(token.getWorldDirection(new Vector3()), up);
        }
      }
    }
  }
  fx.dispose();
});
