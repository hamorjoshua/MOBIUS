import type {Action, Layer} from '../engine.ts';

export type Fold = Extract<Action, {type: 'fold'}>;
export type Cell = {r: number; c: number};
export type Size = {rows: number; cols: number};

export function center({rows, cols}: Size, r: number, c: number) {
  return {x: c - (cols - 1) / 2, z: r - (rows - 1) / 2};
}

export function height({row, col}: Layer) {
  return 0.02 * (1 + row + col);
}

export function hinge(size: Size, {axis, i}: Fold, reverse: boolean) {
  const direction = reverse ? -1 : 1;
  const seam = center(size, i + 0.5, i + 0.5);
  return axis === 'row'
    ? {x: 0, z: seam.z, rotation: 'x' as const, direction}
    : {x: seam.x, z: 0, rotation: 'z' as const, direction: -direction};
}

// A merged cell starts at the position of the strip that stayed on the table.
// All old centres are half a cell away from their new, re-centred position.
export function closeOffset(fold: Fold, reverse: boolean, r: number, c: number) {
  const row = fold.axis === 'row';
  const removed = fold.i + Number(reverse);
  const offset = (row ? r : c) < removed ? -0.5 : 0.5;
  return {x: row ? 0 : offset, z: row ? offset : 0};
}

export const fieldOfView = 35;
export const tilt = 35 * Math.PI / 180;

export function framing({rows, cols}: Size, aspect: number) {
  const halfDepth = rows / 2 * Math.sin(tilt);
  const halfHeight = rows / 2 * Math.cos(tilt);
  const slope = Math.tan(fieldOfView * Math.PI / 360);
  // Fit the widest (near) edge and the full projected height with a small margin.
  const widthFit = halfDepth + cols / (2 * aspect * slope * 0.93);
  const vertical = halfHeight / (slope * 0.88);
  const heightFit = (vertical + Math.hypot(vertical, 2 * halfDepth)) / 2;
  const distance = Math.max(widthFit, heightFit);
  const near = halfHeight / (distance - halfDepth);
  const far = halfHeight / (distance + halfDepth);
  return {distance, shift: (near - far) / (4 * slope)};
}
