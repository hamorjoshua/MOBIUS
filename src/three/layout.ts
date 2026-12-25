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
  const row = axis === 'row';
  const grabbed = i + Number(reverse);
  const count = row ? size.rows : size.cols;
  // Positive distances from A point out through the grabbed strip.
  const outward = reverse ? 1 : -1;
  const beyond = reverse ? count - 1 - grabbed : grabbed;
  const seam = center(size, i + 0.5, i + 0.5);
  return {
    x: row ? 0 : seam.x, z: row ? seam.z : 0,
    along: row ? 'z' as const : 'x' as const,
    rotation: row ? 'x' as const : 'z' as const,
    direction: row ? -outward : outward,
    grabbed, outward, beyond,
    tailLength: beyond ? beyond + 0.5 : 0,
  };
}

export function foldPose(seam: ReturnType<typeof hinge>, progress: number) {
  const angle = progress * Math.PI;
  const rise = 0.5 * Math.sin(angle);
  // B travels a half-circle about A. The rest of the sheet pivots at B,
  // with its full length preserved and its outside edge touching the table.
  const crease = seam[seam.along] + seam.outward * 0.5 * Math.cos(angle);
  const tilt = seam.tailLength ? -Math.asin(rise / seam.tailLength) : 0;
  return {crease, rise, rotation: seam.direction * angle, tilt: seam.direction * tilt};
}

// By the time the pieces meet, the sheet has already shortened by one
// cell. Both sides now need exactly the same translation to re-centre.
export function closeOffset(fold: Fold, reverse: boolean) {
  const offset = reverse ? -0.5 : 0.5;
  return fold.axis === 'row' ? {x: 0, z: offset} : {x: offset, z: 0};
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
