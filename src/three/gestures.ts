import type {Cell, Fold} from './layout.ts';

type Point = {x: number; y: number};
type Projection = (r: number, c: number) => Point;

interface GestureTarget {
  hit(x: number, y: number): Cell | null;
  project: Projection;
  tap(cell: Cell): void;
  start(action: Fold, reverse: boolean): void;
  move(progress: number): void;
  release(commit: boolean): void;
}

// Pick a direction once. Measure progress using the projected distance to
// that particular neighbour, which varies along the perspective grid.
export function direction(cell: Cell, dx: number, dy: number, project: Projection) {
  const {r, c} = cell;
  const origin = project(r, c);
  function along(axis: Fold['axis']) {
    const row = axis === 'row';
    const unit = project(r + Number(row), c + Number(!row));
    const reverse = dx * (unit.x - origin.x) + dy * (unit.y - origin.y) < 0;
    const step = reverse ? -1 : 1;
    const to = project(row ? r + step : r, row ? c : c + step);
    const x = to.x - origin.x, y = to.y - origin.y;
    const length = Math.hypot(x, y);
    const i = (row ? r : c) - Number(reverse);
    const action: Fold = {type: 'fold', axis, i};
    return {
      action, reverse, score: (dx * x + dy * y) / length,
      progress: (mx: number, my: number) => Math.min(1, Math.max(0, (mx * x + my * y) / (length * length))),
    };
  }
  const row = along('row'), col = along('col');
  return row.score > col.score ? row : col;
}

type Press = {
  id: number; x: number; y: number; cell: Cell;
  drag?: ReturnType<typeof direction>;
};

export function gestures(canvas: HTMLCanvasElement, target: GestureTarget) {
  const events = new AbortController();
  const options = {signal: events.signal};
  let press: Press | null = null;

  function clear() {
    const current = press;
    press = null;
    if (current && canvas.hasPointerCapture(current.id)) canvas.releasePointerCapture(current.id);
    return current;
  }

  function cancel() {
    if (clear()?.drag) target.release(false);
  }

  window.addEventListener('pointerdown', event => {
    if (press) {
      cancel();
      return;
    }
    if (event.target !== canvas || event.button !== 0 || !event.isPrimary) return;
    const cell = target.hit(event.clientX, event.clientY);
    if (!cell) return;
    press = {id: event.pointerId, cell, x: event.clientX, y: event.clientY};
    canvas.setPointerCapture(event.pointerId);
  }, options);

  function update(event: PointerEvent) {
    if (!press || press.id !== event.pointerId) return 0;
    const dx = event.clientX - press.x, dy = event.clientY - press.y;
    if (!press.drag) {
      if (Math.hypot(dx, dy) < 12) return 0;
      press.drag = direction(press.cell, dx, dy, target.project);
      target.start(press.drag.action, press.drag.reverse);
    }
    const progress = press.drag.progress(dx, dy);
    target.move(progress);
    return progress;
  }

  canvas.addEventListener('pointermove', update, options);
  canvas.addEventListener('pointerup', event => {
    if (press?.id !== event.pointerId) return;
    const progress = update(event);
    const current = clear()!;
    if (current.drag) target.release(progress >= 0.5);
    else target.tap(current.cell);
  }, options);
  for (const name of ['lostpointercapture', 'pointercancel'] as const) {
    canvas.addEventListener(name, event => {
      if (press?.id === event.pointerId) cancel();
    }, options);
  }
  window.addEventListener('blur', cancel, options);
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape') cancel();
  }, options);
  return {clear, dispose() { clear(); events.abort(); }};
}
