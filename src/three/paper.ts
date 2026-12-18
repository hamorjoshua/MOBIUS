import {
  BoxGeometry, CanvasTexture, Float32BufferAttribute, Group, Mesh,
  MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry, SRGBColorSpace, TextureLoader,
} from 'three';
import type {Piece, State} from '../engine.ts';
import {center, height, type Size} from './layout.ts';

function print(draw?: (pen: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 192;
  draw?.(canvas.getContext('2d')!);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

function tileGeometry() {
  const box = new BoxGeometry(0.98, 1, 0.98);
  const colors = [];
  for (let i = 0; i < box.attributes.normal.count; i++) {
    const y = box.attributes.normal.getY(i);
    // The reverse of the sheet is unbleached and its cut edges are darker.
    if (y === 1) colors.push(1, 1, 1);
    else if (y === -1) colors.push(0.94, 0.87, 0.72);
    else colors.push(0.56, 0.48, 0.38);
  }
  box.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return box;
}

export type Tile = {
  root: Group;
  paper: Mesh<BoxGeometry, MeshLambertMaterial>;
  token: Mesh<PlaneGeometry, MeshBasicMaterial>;
  h: number;
  piece: Piece;
  r: number;
  c: number;
};

export function materials(redraw: () => void) {
  const box = tileGeometry();
  const plane = new PlaneGeometry(0.62, 0.62);
  const loader = new TextureLoader();
  function ink(url: string) {
    const map = loader.load(url, redraw);
    map.colorSpace = SRGBColorSpace;
    return map;
  }
  const maps = {
    A: ink(new URL('../art/anchor.webp', import.meta.url).href),
    T: ink(new URL('../art/threat.webp', import.meta.url).href),
    G: ink(new URL('../art/goal.webp', import.meta.url).href),
    W: print(pen => {
      pen.strokeStyle = '#343329';
      pen.lineWidth = 9;
      pen.strokeRect(4, 4, 184, 184);
      for (let i = -192; i < 192; i += 27) {
        pen.beginPath();
        pen.moveTo(i, 192);
        pen.lineTo(i + 192, 0);
        pen.stroke();
      }
    }),
    '.': print(pen => {
      pen.fillStyle = '#ad9c7e';
      pen.fillRect(79, 94, 34, 4);
      pen.fillRect(94, 79, 4, 34);
    }),
  };
  const tokens = new Map<Piece, MeshBasicMaterial>();
  for (const piece of Object.keys(maps) as Piece[]) {
    // Tokens float above the folding paper, including when a flap is edge-on.
    tokens.set(piece, new MeshBasicMaterial({
      map: maps[piece], transparent: true, depthWrite: false, depthTest: piece === '.',
    }));
  }

  // Crop the single crease print across the grid, so a tile carries its part
  // of the pattern as it lifts. Reuse the prints until the dimensions change.
  const sheet = new Image(512, 512);
  let faces: MeshLambertMaterial[][] = [];
  function clearFaces() {
    for (const face of faces.flat()) {
      face.map!.dispose();
      face.dispose();
    }
    faces = [];
  }
  function paint(face: MeshLambertMaterial, r: number, c: number, {rows, cols}: Size) {
    const canvas = face.map!.image as HTMLCanvasElement;
    const pen = canvas.getContext('2d')!;
    pen.fillStyle = '#fbf5e6';
    pen.fillRect(0, 0, 192, 192);
    if (sheet.naturalWidth) pen.drawImage(sheet, -192 * c, -192 * r, 192 * cols, 192 * rows);
    pen.strokeStyle = '#8c795c';
    pen.lineWidth = 2.5;
    pen.strokeRect(0, 0, 192, 192);
    face.map!.needsUpdate = true;
  }
  sheet.onload = () => {
    const size = {rows: faces.length, cols: faces[0]?.length};
    faces.forEach((row, r) => row.forEach((face, c) => paint(face, r, c, size)));
    redraw();
  };
  sheet.src = new URL('../art/creases.svg', import.meta.url).href;

  function tiles(state: State, group: Group) {
    const size = {rows: state.grid.length, cols: state.grid[0].length};
    if (faces.length !== size.rows || faces[0].length !== size.cols) {
      clearFaces();
      faces = state.grid.map((row, r) => row.map((_, c) => {
        const face = new MeshLambertMaterial({map: print(), vertexColors: true});
        paint(face, r, c, size);
        return face;
      }));
    }
    return state.grid.map((row, r) => row.map((piece, c) => {
      const root = new Group();
      const {x, z} = center(size, r, c);
      root.position.set(x, 0, z);
      const h = height(state.paper[r][c]);
      const paper = new Mesh(box, faces[r][c]);
      paper.scale.y = h;
      paper.position.y = h / 2;
      const token = new Mesh(plane, tokens.get(piece)!);
      token.rotation.x = -Math.PI / 2;
      token.position.y = h + 0.004;
      root.add(paper, token);
      group.add(root);
      return {root, paper, token, h, piece, r, c};
    }));
  }

  function dispose() {
    sheet.onload = null;
    clearFaces();
    for (const material of tokens.values()) {
      material.map!.dispose();
      material.dispose();
    }
    box.dispose();
    plane.dispose();
  }
  return {tiles, dispose};
}
