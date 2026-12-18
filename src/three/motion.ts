import {DoubleSide, Group, Mesh, MeshBasicMaterial, PlaneGeometry, RingGeometry} from 'three';
import {collide, foldPairs, type Action} from '../engine.ts';
import {center, foldPose, hinge, type Fold} from './layout.ts';
import {halfTile, type Tile} from './paper.ts';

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
  const halfTiles = {
    row: [halfTile('row', -1), halfTile('row', 1)],
    col: [halfTile('col', -1), halfTile('col', 1)],
  };
  const backing = new PlaneGeometry(1, 1);
  const creaseInk = new MeshBasicMaterial({color: 0xb6a68c, side: DoubleSide});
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
        ring.position.y += 0.045 * Math.sin(t * Math.PI);
        ring.renderOrder = 2;
      };
    }
    if (result === '.') {
      const flecks = Array.from({length: 9}, () => new Mesh(paper, dust));
      for (const fleck of flecks) fleck.visible = false;
      sheet.add(...flecks);
      return (t: number) => {
        const spread = 0.12 * Math.sin(t * Math.PI);
        first.position.x = at.x - spread;
        second.position.x = spread;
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
    const {along, rotation, outward, tailLength} = seam;
    const row = action.axis === 'row';
    const flap = new Group();
    flap.position.set(seam.x, 0, seam.z);
    sheet.add(flap);

    // The boxes leave 0.02-unit lines between cells. Back those lines with
    // joined paper panels so even an edge-on fold has a continuous surface.
    function panel(parent: Group, start: number, length: number) {
      const mesh = new Mesh(backing, creaseInk);
      mesh.rotation.x = -Math.PI / 2;
      mesh.scale.set(row ? size.cols : length, row ? length : size.rows, 1);
      mesh.position[along] = start + length / 2;
      parent.add(mesh);
    }
    const stationaryLength = (row ? size.rows : size.cols) - seam.beyond - 1;
    panel(sheet, seam[along] - (reverse ? stationaryLength : 0), stationaryLength);
    const flapLength = tailLength ? 0.5 : 1;
    panel(flap, reverse ? 0 : -flapLength, flapLength);

    // This group starts at the grabbed centre. Its origin will ride B.
    const tail = new Group();
    const following: Tile[] = [];
    if (tailLength) {
      tail.position[along] = seam[along] + outward * 0.5;
      sheet.add(tail);
      panel(tail, reverse ? 0 : -tailLength, tailLength);
      for (const tile of tiles.flat()) {
        const line = row ? tile.r : tile.c;
        if ((line - seam.grabbed) * outward <= 0) continue;
        tail.attach(tile.root);
        following.push(tile);
      }
    }

    const pairs = foldPairs(tiles, action.axis, action.i).map(pair => {
      const [a, b] = reverse ? [pair[1], pair[0]] : pair;
      sheet.attach(a.token);
      flap.attach(a.root);
      let far;
      if (tailLength) {
        const halves = halfTiles[action.axis];
        a.paper.geometry = halves[Number(!reverse)];
        far = new Mesh(halves[Number(reverse)], a.paper.material);
        far.position[rotation] = a.root.position[rotation];
        tail.add(far);
      }
      const contact = a.piece !== '.' && b.piece !== '.';
      if (a.piece !== '.') b.token.visible = b.piece !== '.';
      a.token.visible = a.piece !== '.';
      a.token.renderOrder = 1;
      return {a, b, far, resolve: contact ? collision(a, b, sheet) : null};
    });
    function flip(t: number) {
      const pose = foldPose(seam, t);
      flap.rotation[rotation] = pose.rotation;
      if (tailLength) {
        tail.position[along] = pose.crease;
        tail.position.y = pose.rise;
        tail.rotation[rotation] = pose.tilt;
        for (const {token} of following) {
          token.rotation.set(-Math.PI / 2, 0, 0, 'ZXY');
          token.rotation[rotation] -= pose.tilt;
        }
      }
      const landing = (1 - Math.cos(pose.rotation)) / 2;
      for (const {a, b, far} of pairs) {
        // Keep the rotating box around its hinge plane. The upper surface
        // takes on the combined thickness as it lands over the neighbour.
        const stack = a.h + b.h * landing;
        a.paper.scale.y = far ? a.h : stack;
        a.paper.position.y = a.paper.scale.y * (0.5 - landing);
        if (far) {
          far.scale.y = stack;
          far.position.y = stack / 2;
        }
        a.token.position[along] = pose.crease;
        a.token.position.y = pose.rise + stack + 0.004;
      }
    }
    function impact(t: number) {
      for (const {a, b, resolve} of pairs) {
        a.token.position.y = a.h + b.h + 0.004;
        b.token.position.y = b.h + 0.004 + a.h * t;
        resolve?.(t);
      }
    }
    return {flip, impact};
  }
  function dispose() {
    for (const half of [...halfTiles.row, ...halfTiles.col]) half.dispose();
    backing.dispose();
    creaseInk.dispose();
    paper.dispose();
    dust.dispose();
    arc.dispose();
    red.dispose();
  }
  return {fold, dispose};
}
