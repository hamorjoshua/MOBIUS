import {
  DirectionalLight, Group, HemisphereLight, PerspectiveCamera, Raycaster, Scene,
  Vector2, Vector3, WebGLRenderer,
} from 'three';
import {collide, foldPairs, legal, simulateAction, type Action, type State} from '../engine.ts';
import {center, closeOffset, fieldOfView, framing, tilt, type Cell, type Fold, type Size} from './layout.ts';
import {gestures} from './gestures.ts';
import {materials, type Tile} from './paper.ts';
import {effects, pinch, type FoldMotion} from './motion.ts';

interface BoardView {
  render(state: State): void;
  preview(state: State, action: Action | null): void;
  play(before: State, action: Action, after: State): Promise<void>;
  onAction(handler: (action: Action) => void): void;
  dispose(): void;
}

interface Controls {
  tap(cell: Cell): void;
  message(text: string | null): void;
  restore(): void;
  contacts(before: State, action: Action, after: State): Map<number, string>;
  fallback(): void;
}

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = (t: number) => 1 - (1 - t) ** 3;
const smooth = (t: number) => t * t * (3 - 2 * t);
const dimensions = (state: State) => ({rows: state.grid.length, cols: state.grid[0].length});

function blockedReason(state: State, action: Action) {
  const {rows, cols} = dimensions(state);
  if (action.type === 'pinch') {
    const {r, c} = action;
    if (!state.charges) return 'No pinches left.';
    if (r + 1 >= rows || c + 1 >= cols) return 'Choose the upper-left tile of a 2 × 2 block.';
    const wall = state.grid.slice(r, r + 2).some(row => row.slice(c, c + 2).includes('W'));
    return wall ? 'A wall blocks this turn.' : 'A pinch needs an empty tile.';
  }
  const count = action.axis === 'row' ? rows : cols;
  if (action.i < 0 || action.i + 1 >= count) return 'Fold toward a neighboring tile.';
  if (count <= 2) return 'The last two ' + (action.axis === 'row' ? 'rows' : 'columns') + ' cannot fold.';
  const wall = foldPairs(state.grid, action.axis, action.i).some(([a, b]) =>
    (a === 'W' || b === 'W') && collide(a, b) === 'blocked');
  return wall ? 'A wall blocks this fold.' : 'Two rings block this fold.';
}

export function createBoard(controls: Controls) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2', {alpha: true, antialias: true});
  if (!context) return null;
  const renderer = new WebGLRenderer({canvas, context, alpha: true, antialias: true});
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  return new Board(renderer, controls);
}

class Board implements BoardView {
  readonly element = document.createElement('div');
  private renderer: WebGLRenderer;
  private controls: Controls;
  private scene = new Scene();
  private sheet = new Group();
  private camera = new PerspectiveCamera(fieldOfView, 1, 0.05, 100);
  private observer: ResizeObserver;
  private input: ReturnType<typeof gestures>;
  private art = materials(() => this.draw());
  private fx = effects();
  private tiles: Tile[][] = [];
  private state!: State;
  private size!: Size;
  private labels: {element: HTMLElement; tile: Tile}[] = [];
  private width = 0;
  private height = 0;
  private action!: (action: Action) => void;
  private stop?: () => void;
  private disposed = false;
  private drag?: {
    action: Fold; reverse: boolean; progress: number; after?: State;
    motion?: FoldMotion;
  };
  pinching = false;

  constructor(renderer: WebGLRenderer, controls: Controls) {
    this.renderer = renderer;
    this.controls = controls;
    const canvas = renderer.domElement;
    this.element.className = 'board-3d';
    this.element.setAttribute('aria-hidden', 'true');
    this.element.append(canvas);
    const key = new DirectionalLight(0xfff8ed, 1.85);
    key.position.set(-4, 7, -3);
    this.scene.add(this.sheet, key, new HemisphereLight(0xfffcf6, 0xffebc9, 1.73));
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(this.element);
    canvas.addEventListener('webglcontextlost', controls.fallback);
    this.input = gestures(canvas, {
      hit: (x, y) => this.hit(x, y),
      project: (r, c) => {
        const {x, z} = center(this.size, r, c);
        return this.project(x, 0.02, z);
      },
      tap: controls.tap,
      start: (action, reverse) => {
        if (!this.pinching) this.startFold(action, reverse);
      },
      move: progress => this.move(progress),
      release: commit => this.release(commit),
    });
  }

  get busy() { return !!this.stop; }

  onAction(handler: (action: Action) => void) {
    this.action = handler;
  }

  private fit(size: Size) {
    const {width, height} = this;
    const {distance, shift} = framing(size, width / height);
    this.camera.position.set(0, distance * Math.cos(tilt), distance * Math.sin(tilt));
    this.camera.lookAt(0, 0, 0);
    this.camera.setViewOffset(width, height, 0, height * shift, width, height);
    this.camera.updateMatrixWorld();
  }

  private project(x: number, y: number, z: number) {
    const point = new Vector3(x, y, z).project(this.camera);
    return {x: (1 + point.x) * this.width / 2, y: (1 - point.y) * this.height / 2};
  }

  private hit(x: number, y: number) {
    if (this.busy || this.state.status !== 'playing') return null;
    const rect = this.element.getBoundingClientRect();
    const mouse = new Vector2((x - rect.left) / rect.width * 2 - 1, 1 - (y - rect.top) / rect.height * 2);
    const ray = new Raycaster();
    ray.setFromCamera(mouse, this.camera);
    const tiles = this.tiles.flat();
    const [hit] = ray.intersectObjects(tiles.map(tile => tile.paper), false);
    return tiles.find(tile => tile.paper === hit?.object) ?? null;
  }

  private resize() {
    const {clientWidth: w, clientHeight: h} = this.element;
    if (!w || !h || !this.size) return;
    if (this.width !== w || this.height !== h) {
      this.width = w;
      this.height = h;
      this.renderer.setSize(w, h, false);
    }
    this.fit(this.size);
    // Keep keyboard focus outlines aligned with the projected tile centres.
    const cells = this.element.parentElement!.querySelectorAll<HTMLElement>('.cell');
    cells.forEach((button, index) => {
      const r = Math.floor(index / this.size.cols), c = index % this.size.cols;
      const tile = this.tiles[r]?.[c];
      if (!tile) return;
      const {x, z} = center(this.size, r, c);
      const point = this.project(x, tile.h, z);
      const width = this.project(x + 1, tile.h, z).x - point.x;
      const height = this.project(x, tile.h, z + 0.5).y - this.project(x, tile.h, z - 0.5).y;
      Object.assign(button.style, {left: point.x+'px', top: point.y+'px', width: width+'px', height: height+'px'});
    });
    this.draw();
  }

  private draw() {
    if (this.disposed || !this.element.isConnected) return;
    this.renderer.render(this.scene, this.camera);
    this.positionLabels();
  }

  private positionLabels() {
    for (const {element, tile} of this.labels) {
      const {x, z} = tile.root.position;
      const point = this.project(x, tile.h, z + 0.32);
      element.style.left = point.x + 'px';
      element.style.top = point.y + 'px';
    }
  }

  showContacts(marks: Map<number, string>, fold?: Fold, reverse = false) {
    this.labels.forEach(label => label.element.remove());
    this.labels = [];
    const cols = this.size.cols - Number(fold?.axis === 'col');
    for (const [index, text] of marks) {
      let r = Math.floor(index / cols), c = index % cols;
      if (fold && !reverse) {
        if (fold.axis === 'row') r++;
        else c++;
      }
      const element = document.createElement('small');
      element.className = 'contact-mark';
      element.textContent = text;
      this.element.append(element);
      this.labels.push({element, tile: this.tiles[r][c]});
    }
    this.positionLabels();
  }

  private build(state: State) {
    this.sheet.clear();
    this.sheet.position.set(0, 0, 0);
    this.size = dimensions(state);
    this.tiles = this.art.tiles(state, this.sheet);
    this.highlight(null);
  }

  render(state: State) {
    this.input.clear();
    this.stop?.();
    this.drag = undefined;
    this.state = state;
    this.build(state);
    this.showContacts(new Map());
    this.resize();
  }

  select(cell: Cell) {
    this.highlight(cell);
    this.draw();
  }

  private highlight(cell: Cell | null, span = 1, blocked = false) {
    for (const {paper, r, c} of this.tiles.flat()) {
      const selected = cell && r >= cell.r && r < cell.r + span && c >= cell.c && c < cell.c + span;
      paper.material.color.set(selected ? (blocked ? 0xff9680 : 0xffc783) : 0xffffff);
    }
  }

  preview(state: State, action: Action | null) {
    this.render(state);
    if (!action) return;
    if (action.type === 'pinch') {
      this.highlight(action, 2, !legal(state, action));
      this.draw();
    } else {
      this.startFold(action, false);
      this.move(0.5);
    }
  }

  private startFold(action: Fold, reverse: boolean) {
    this.highlight(null);
    this.showContacts(new Map());
    const count = action.axis === 'row' ? this.size.rows : this.size.cols;
    const within = action.i >= 0 && action.i + 1 < count;
    const after = legal(this.state, action) ? simulateAction(this.state, action) : undefined;
    const motion = within && !reduced() ? this.fx.fold(this.sheet, this.tiles, action, reverse) : undefined;
    this.drag = {action, reverse, progress: 0, after, motion};
    if (!after) this.controls.message(blockedReason(this.state, action));
    if (within) {
      for (const {paper, r, c} of this.tiles.flat()) {
        const line = action.axis === 'row' ? r : c;
        if (line === action.i || line === action.i + 1) {
          paper.material.color.set(after ? 0xffe0ac : 0xff9988);
        }
      }
    }
  }

  private move(progress: number) {
    const drag = this.drag;
    if (!drag) return;
    const {action, reverse, after, motion} = drag;
    if (after && (progress >= 0.5) !== (drag.progress >= 0.5)) {
      const preview = progress >= 0.5;
      this.showContacts(preview ? this.controls.contacts(this.state, action, after) : new Map(), action, reverse);
      const warning = after.status === 'lost' ? 'Defeat if committed. ' : 'Preview. ';
      this.controls.message(preview ? warning + after.note : null);
    }
    drag.progress = progress;
    motion?.flip(after ? progress : progress * 25 / 180);
    this.draw();
  }

  private release(commit: boolean) {
    const drag = this.drag;
    if (!drag) return;
    if (commit && drag.after) {
      this.action(drag.action);
      return;
    }
    this.drag = undefined;
    if (drag.after) this.controls.message(null);
    this.showContacts(new Map());
    const start = drag.progress * (drag.after ? 1 : 25 / 180);
    this.animate(drag.motion ? 200 : 0, t => {
      const angle = commit && !start ? Math.sin(t * Math.PI) * 25 / 180 : start * (1 - ease(t));
      drag.motion?.flip(angle);
    }).then(finished => { if (finished) this.controls.restore(); });
  }

  choose(action: Action, reverse = false) {
    if (this.busy || this.drag) return;
    if (action.type === 'fold') {
      this.startFold(action, reverse);
      this.release(true);
    } else if (legal(this.state, action)) {
      this.action(action);
    } else {
      this.controls.message(blockedReason(this.state, action));
      this.highlight(action, 2, true);
      const inside = action.r + 1 < this.size.rows && action.c + 1 < this.size.cols;
      const turn = inside && !reduced() ? pinch(this.sheet, this.tiles, action) : null;
      this.animate(turn ? 300 : 0, t => turn?.(0.15 * Math.sin(t * Math.PI)))
        .then(finished => { if (finished) this.controls.restore(); });
    }
  }

  // Only schedule frames for the lifetime of a beat. Cancelling settles the
  // promise, so context loss or a new board cannot resume a stale animation.
  private animate(ms: number, frame: (progress: number) => void) {
    return new Promise<boolean>(resolve => {
      const start = performance.now();
      const surface = this.element.parentElement!;
      surface.ariaBusy = 'true';
      let request: number;
      const finish = (completed: boolean) => {
        surface.ariaBusy = 'false';
        this.stop = undefined;
        resolve(completed);
      };
      const step = (now: number) => {
        const t = ms ? Math.max(0, Math.min(1, (now - start) / ms)) : 1;
        frame(t);
        this.draw();
        if (t < 1) request = requestAnimationFrame(step);
        else finish(true);
      };
      this.stop = () => {
        cancelAnimationFrame(request);
        finish(false);
      };
      step(start);
    });
  }

  async play(before: State, action: Action, after: State) {
    const drag = this.drag;
    this.drag = undefined;
    const marks = this.controls.contacts(before, action, after);
    if (reduced()) {
      this.render(after);
      this.showContacts(marks);
      await this.animate(150, t => { this.renderer.domElement.style.opacity = String(t); });
      return;
    }
    if (action.type === 'pinch') {
      this.highlight(null);
      const turn = pinch(this.sheet, this.tiles, action);
      if (!await this.animate(700, t => turn(smooth(t)))) return;
    } else {
      const reverse = drag?.reverse ?? false;
      const start = drag?.progress ?? 0;
      const motion = drag?.motion ?? this.fx.fold(this.sheet, this.tiles, action, reverse);
      this.highlight(null);
      this.showContacts(marks, action, reverse);
      if (!await this.animate(560 * (1 - start), t => motion.flip(start + (1 - start) * ease(t)))) return;
      if (!await this.animate(440, motion.impact)) return;
      const old = dimensions(before);
      this.build(after);
      this.showContacts(marks);
      const slides = this.tiles.flat().map(({root, r, c}) => ({
        root, end: root.position.clone(), offset: closeOffset(action, reverse, r, c),
      }));
      if (!await this.animate(320, t => {
        for (const {root, end, offset} of slides) {
          root.position.set(end.x + offset.x * (1 - smooth(t)), 0, end.z + offset.z * (1 - smooth(t)));
        }
      })) return;
      if (!await this.animate(220, t => this.fit({
        rows: old.rows + (this.size.rows - old.rows) * smooth(t),
        cols: old.cols + (this.size.cols - old.cols) * smooth(t),
      }))) return;
    }
    this.render(after);
    this.showContacts(marks);
    this.draw();
  }

  dispose() {
    this.disposed = true;
    this.stop?.();
    this.input.dispose();
    this.observer.disconnect();
    this.renderer.domElement.removeEventListener('webglcontextlost', this.controls.fallback);
    this.art.dispose();
    this.fx.dispose();
    this.renderer.dispose();
    this.element.remove();
  }
}
