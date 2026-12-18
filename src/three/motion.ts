import {Group, Mesh, MeshBasicMaterial, PlaneGeometry, RingGeometry} from 'three';
import {collide, foldPairs, type Action} from '../engine.ts';
import {center, hinge, type Fold} from './layout.ts';
import type {Tile} from './paper.ts';

export function pinch(sheet: Group, tiles: Tile[][], action: Extract<Action, {type: 'pinch'}>) {
  const {r, c} = action;
  const {x, z} = center({rows: tiles.length, cols: tiles[0].length}, r + 0.5, c + 0.5);
  const plate = new Group();
  plate.position.set(x, 0, z);
  sheet.add(plate);
  const block = [tiles[r][c], tiles[r][c + 1], tiles[r + 1][c], tiles[r + 1][c + 1]];
  for (const tile of block) plate.attach(tile.root);
  return (t: number) => {
    plate.rotation.y = -t * Math.PI / 2;
    plate.position.y = 0.15 * Math.sin(t * Math.PI);
    for (const {token} of block) token.rotation.z = -plate.rotation.y;
  };
}

export interface FoldMotion {
  flip(progress: number): void;
  impact(progress: number): void;
}

export function effects() {
  const paper = new PlaneGeometry(0.07, 0.045);
  const dust = new MeshBasicMaterial({color: 0xb09265});
  const arc = new RingGeometry(0.19, 0.27, 32, 1, 0, Math.PI - 0.14);
  const red = new MeshBasicMaterial({color: 0xd62612});

  function collision(a: Tile, b: Tile, sheet: Group) {
    const result = collide(a.piece, b.piece);
    const at = b.root.position;
    const top = a.h + b.h + 0.018;
    const first = a.token, second = b.token;
    if (result === 'A') {
      const [anchor, ring] = a.piece === 'A' ? [first, second] : [second, first];
      return (t: number) => {
        anchor.scale.setScalar(1 + 0.24 * Math.sin(t * Math.PI));
        ring.scale.setScalar(1 - t * t);
        ring.position.y = top + 0.045 * (1 - t);
        ring.renderOrder = 2;
      };
    }
    if (result === '.') {
      const flecks = Array.from({length: 9}, () => new Mesh(paper, dust));
      for (const fleck of flecks) fleck.visible = false;
      sheet.add(...flecks);
      return (t: number) => {
        first.scale.setScalar(1 - t);
        second.scale.setScalar(1 - t);
        flecks.forEach((fleck, i) => {
          fleck.visible = true;
          const angle = i * 2.4;
          const radius = t * (0.4 + 0.1 * (i % 3));
          fleck.position.set(at.x + radius * Math.cos(angle), top + 0.25 * Math.sin(t * Math.PI), at.z + radius * Math.sin(angle));
          fleck.rotation.set(-Math.PI * t, angle, 4 * t);
          fleck.scale.setScalar(Math.sin(t * Math.PI));
        });
      };
    }
    const victim = a.piece === 'T' ? second : first;
    if (result === 'lost') {
      const halves = [new Mesh(arc, red), new Mesh(arc, red)];
      for (const half of halves) half.visible = false;
      sheet.add(...halves);
      return (t: number) => {
        victim.visible = false;
        halves.forEach((half, i) => {
          half.visible = true;
          const side = i === 0 ? 1 : -1;
          half.position.set(at.x + side * 0.12 * t, top + 0.06, at.z - side * 0.28 * t);
          half.rotation.set(-Math.PI / 2, 0, i * Math.PI + 0.5 + side * t * 0.3);
          half.scale.setScalar(1 - t ** 3);
        });
      };
    }
    return (t: number) => {
      sheet.position.x = 0.075 * Math.sin(6 * Math.PI * t) * (1 - t);
      b.paper.material.color.setRGB(1, 1 - 0.92 * Math.sin(t * Math.PI), 1 - 0.92 * Math.sin(t * Math.PI));
      victim.scale.setScalar(1 - t * t);
    };
  }

  function fold(sheet: Group, tiles: Tile[][], action: Fold, reverse: boolean): FoldMotion {
    const size = {rows: tiles.length, cols: tiles[0].length};
    const seam = hinge(size, action, reverse);
    const flap = new Group();
    flap.position.set(seam.x, 0, seam.z);
    sheet.add(flap);
    const pairs = foldPairs(tiles, action.axis, action.i).map(pair => {
      const [a, b] = reverse ? [pair[1], pair[0]] : pair;
      // The moving token floats in sheet space so it never turns face down.
      sheet.attach(a.token);
      flap.attach(a.root);
      const contact = a.piece !== '.' && b.piece !== '.';
      if (a.piece !== '.') b.token.visible = b.piece !== '.';
      a.token.visible = a.piece !== '.';
      a.token.renderOrder = 1;
      return {a, b, resolve: contact ? collision(a, b, sheet) : null};
    });
    function flip(t: number) {
      const angle = t * Math.PI;
      flap.rotation[seam.rotation] = angle * seam.direction;
      const landing = (1 - Math.cos(angle)) / 2;
      for (const {a, b, resolve} of pairs) {
        // At 180° the underside faces up. Offset the box by the combined
        // thickness so its old top rests exactly on the receiving tile.
        a.paper.position.y = a.h / 2 - (a.h + b.h) * landing;
        a.token.position.copy(a.root.position).applyQuaternion(flap.quaternion).add(flap.position);
        a.token.position.y += a.h + 0.008 + b.h * landing + 0.26 * Math.sin(angle);
        b.token.position.y = b.h + 0.004 + a.h * landing;
        if (resolve) {
          a.token.position.x -= 0.12 * landing;
          b.token.position.x = 0.12 * landing;
        }
      }
    }
    function impact(t: number) {
      for (const {a, b, resolve} of pairs) {
        if (!resolve) continue;
        a.token.position.x = b.root.position.x - 0.12 * (1 - t);
        b.token.position.x = 0.12 * (1 - t);
        resolve(t);
      }
    }
    return {flip, impact};
  }
  function dispose() {
    paper.dispose();
    dust.dispose();
    arc.dispose();
    red.dispose();
  }
  return {fold, dispose};
}
