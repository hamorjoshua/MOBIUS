# MÖBIUS: 3D renderer implementation guide

This guide specifies a 3D board for MÖBIUS: the paper sheet drawn in Three.js, folds that swing over a hinge, and drag-to-fold. It replaces only the drawing layer. The rules, solver, generator and levels stay as they are.

Read `DESIGN.md` first for the rules and the architecture section.

## 1. Scope

**In scope**

- A Three.js view of the sheet, its pieces and its paper layers.
- Fold, collision, close and pinch animations.
- Drag-to-fold, tap-to-pinch and a live preview.
- A fallback to the current 2D board when WebGL is unavailable.

**Out of scope**

- Any change to `src/engine.ts`, `src/solver.ts`, `src/generator.ts`, `src/puzzles.ts` or `src/levels.json`. If the renderer seems to need a rules change, stop and raise it: the solver and the tests depend on the engine as it is.
- Curved, cloth-like paper. Folds are rigid hinges.

## 2. Files

| File | Role |
| --- | --- |
| `src/three/view.ts` | New. Builds the scene and implements `BoardView` (section 3). |
| `src/three/layout.ts` | New. Pure functions: cell positions, hinge lines, layer heights. Unit-testable without WebGL. |
| `src/three/gestures.ts` | New. Turns pointer input into drag progress and actions. |
| `src/main.js` | Keeps game state, saving, messages and buttons. Swaps the board area for the view. |
| `src/folds.js`, cell markup in `main.js` | Kept as the 2D fallback and as the accessible layer (section 9). |

Add `three` to `dependencies` and `@types/three` to `devDependencies`. Vite bundles it, and the existing service-worker plugin precaches the bundle, so the game still works offline.

## 3. The contract with the engine

The view never decides what a move does. It asks the engine.

```ts
import {legal, simulateAction, type Action, type State} from '../engine.ts';

interface BoardView {
  // Draw a settled board. Called on load, after every committed move, on restart.
  render(state: State): void;
  // Show what an action would do, or clear the preview with null.
  preview(state: State, action: Action | null): void;
  // Animate a committed move. Resolves when the board has settled on `after`.
  play(before: State, action: Action, after: State): Promise<void>;
  // The view reports actions the player chose. main.js commits them.
  onAction(handler: (action: Action) => void): void;
  dispose(): void;
}
```

What to read from `State`:

| Field | Use |
| --- | --- |
| `grid[r][c]` | The piece on each cell: `A` anchor, `G` goal, `T` threat, `W` wall, `.` empty. |
| `paper[r][c]` | `{row, col}`: paper joins at that cell along each axis. Layers at the cell = `1 + row + col`. Drives thickness. |
| `status`, `note` | Win or loss, and the line to show after a move. |
| `charges` | Pinches left. With 0 left, the pinch tool is disabled. |

To preview, call `simulateAction(state, action)`. It returns a new state and never changes the one passed in, so it is safe to call on every drag frame. To check a move before animating it, call `legal(state, action)`.

The collisions are in one table, `COLLISIONS` in `engine.ts`. For each fold, the pairs that land on each other are `foldPairs(before.grid, axis, i)`, and what each pair becomes is `collide(a, b)`: a piece, `'lost'`, `'fatal'` or `'blocked'`. Use these to choose each collision's effect. Don't recompute the rules.

## 4. Coordinates and layout

Put these in `layout.ts` as pure functions.

- One cell is 1 world unit. The sheet lies in the x–z plane, with y up.
- Column `c` is centred at `x = c − (cols − 1) / 2`. Row `r` is centred at `z = r − (rows − 1) / 2`. Row 0 is the far edge.
- Each cell is its own tile: a box 0.98 × `h` × 0.98, with a 0.02 gap so creases show. Its height is `h = 0.02 × layers`. It sits on y = 0.
- Pieces are flat tokens just above their tile's top face. They use the existing art in `src/art/` as textures on planes, or as low-poly meshes later.
- Fit the camera when the board size changes (a fold takes 5 × 5 to 4 × 5). Animate the zoom over the settle beat, so the sheet stays the same size on screen.

**Camera.** Use a perspective camera, field of view about 35°, tilted about 35° from straight down and facing the far edge. The tilt has to show thickness without hiding the far rows. Every row must stay tappable on a 375 px wide phone.

**Light.** Use one soft directional key light from upper left and a hemisphere fill. Shadows are optional: if enabled, use one shadow-casting light with a small map (512 px).

## 5. Folds

**Direction.** The engine move `{type: 'fold', axis: 'row', i}` merges rows `i` and `i + 1` into one row at index `i`. Because `collide` is symmetric, the result is the same whichever strip moves. The player can drag either strip toward the other; both map to the same action. The strip under the finger is the **grabbed strip**, and the other is its **neighbour**.

Real paper decides how the fold looks. The sheet must stay in one piece at every frame: no strip detaches, and no gap opens anywhere in the sheet. That gives two kinds of fold, chosen by the grabbed strip.

**Edge fold (the grabbed strip is on the edge of the sheet).** Nothing lies beyond it, so it turns over like a page. The hinge is the grid line between the two strips.

| Move | Hinge line | Rotation |
| --- | --- | --- |
| `axis: 'row', i` | Parallel to x, at `z = (i + 0.5) − (rows − 1) / 2`, `y = 0` | 180° about that line; the moving strip passes over the top (y > 0) |
| `axis: 'col', i` | Parallel to z, at `x = (i + 0.5) − (cols − 1) / 2`, `y = 0` | 180° about that line, over the top |

To rotate about the hinge, put the strip's tiles and pieces in a `Group` whose origin is on the hinge line, then rotate the group. The grabbed strip's centre lands on the neighbour's centre.

**Pleat (the grabbed strip is inside the sheet).** It is still joined to the paper beyond it, so it cannot turn over. Instead the sheet makes a half-cell Z-pleat, and the crease runs through the centre of the grabbed cell, not along a grid line. Only the grabbed strip and its neighbour take part.

Side view, grabbing row `g` and pulling it toward its neighbour `n` (one cell = 1 unit):

```
before:   ───── n ─────┬───── g ─────┬── rest of sheet
                ●      A      B
             n centre      g centre (crease B)

after:            B═══════════════════ rest of sheet   top: far half of g
                 B─────A                               middle: near half of g, reversed
          ── n ──●─────A                               bottom: n (far half under the pleat)
                 ↑ crease B now sits on n's centre: the pieces meet here
```

- Crease **A** is the grid line between `n` and `g`. Crease **B** is the centre line of `g`. The segment A–B is half a cell long.
- Pleat depth is half a cell, so the sheet takes up exactly one cell less, as the rule says.
- Crease B travels from `g`'s centre to `n`'s centre, so the two pieces meet there and collide.
- The merged cell shows the near half of `n` and the far half of `g`, with the pleat's folded edge across its middle. Under that edge are three layers; the engine counts two. The view may show a slight ridge along the pleat edge. Thickness elsewhere follows `paper` as usual.

Motion. With fold angle `θ = progress × 180°`, measured along the drag axis from A toward `g`:

| Part | Where it is at angle θ |
| --- | --- |
| Paper before A (all of `n` and everything beyond it) | Does not move |
| Segment A–B | Turns about A, up and over: B is at `A + 0.5·(cos θ, sin θ)` |
| Paper after B (far half of `g` and the rest of the sheet) | Moves rigidly toward `n` by `0.5·(1 − cos θ)`. Its near edge rides on B. It tilts so that its far edge stays on the table, and it settles flat on top of the pleat at θ = 180° |

The grabbed piece rides crease B on the folded edge. The neighbour's piece stays put. They meet at θ = 180°.

**Both kinds.** During the motion, keep each piece's token facing up: counter-rotate it, or lift it into a float layer, as `folds.js` does in 2D. The player must see both pieces meet.

**Known gap.** The first Three.js version (`src/three/motion.ts`) turns every strip over a grid-line hinge. For an interior strip this pulls the strip away from the paper beyond it and leaves a gap. Interior folds must use the pleat above.

**Beats.** Keep the timing of the current 2D version (`folds.js`). Players already know it.

| Beat | Time | What happens |
| --- | --- | --- |
| Flip | 560 ms | Edge fold: the strip lifts, swings 180° over the hinge and lands on its neighbour, one layer higher. Pleat: crease B rolls over to the neighbour's centre and the rest of the sheet follows. Ease out. |
| Collide | 440 ms | Each stacked pair resolves in place (section 6). |
| Close | 320 ms | The merged line takes its place, and every tile slides to its position in the new layout. |
| Settle | 220 ms | Camera refit. Thickness updates from `after.paper`. |

After the settle beat, call `render(after)` so the scene matches the engine state exactly. Animation state must never be the source of truth.

## 6. Collisions

| Pair | `collide` result | Effect |
| --- | --- | --- |
| Anchor + goal | `'A'` | The goal ring sinks into the anchor and the anchor pulses once. |
| Threat + threat | `'.'` | Both triangles shrink into each other and vanish, with a small paper-dust puff. |
| Anchor + threat | `'fatal'` | Red flash and a short shake of the sheet. The run is lost. |
| Goal + threat | `'lost'` | The ring cracks and turns red. The run is lost. |
| Piece + empty | that piece | No effect. The piece just lands. |
| Anything else | `'blocked'` | Never animated: the fold is illegal (section 7). |

Use the existing contact labels ('+1 goal', '−2 threats', 'Anchor lost', 'Goal lost'). They come from `contacts()` in `main.js` and appear as small labels over the cells.

## 7. Drag-to-fold

This replaces the four-step flow: Fold rows or Fold cols, tap a row, Preview, Commit.

1. **Start.** On pointer down on a tile, record the tile and the screen point. Don't choose an axis yet.
2. **Pick the axis.** After 12 px of movement, take the main direction of the drag on screen and map it onto the board. Do this by projecting the sheet's x and z directions to the screen, not by assuming the screen's axes. If the strip under the finger has a legal fold toward that neighbour, start the fold. If not, see "illegal folds" below.
3. **Progress.** Progress = distance dragged along the axis ÷ the on-screen length of one cell, clamped to 0–1. The fold angle is `progress × 180°`. Compute `simulateAction` once, when the fold starts, and show its contact labels once progress passes 0.5.
4. **Release.** If progress is 0.5 or more, commit: finish the flip from the current angle, then run collide, close and settle, and send the action through `onAction`. Below 0.5, spring back over 200 ms and change nothing.
5. **Cancel.** A second finger, `pointercancel`, or Escape springs back.

**Illegal folds.** If the fold would be blocked (two goals, or a wall meeting a piece), the strip lifts at most 25°, resists the finger, and springs back on release. The message line says why: 'Two rings block this fold' or 'A wall blocks this fold'. A fold that is legal but loses the run (fatal or lost) proceeds as normal. The preview labels have already warned the player.

**Pinches.** Keep the Pinch tool button. With it on, tapping a tile selects the 2 × 2 block whose upper-left cell is that tile. A second tap, or a Turn button, commits. The engine moves the pieces clockwise as seen from above: `[r][c] → [r][c+1] → [r+1][c+1] → [r+1][c] → [r][c]`. Animate the four tiles as one plate turning 90° about its centre in the same direction, over 700 ms. It rises 0.15 units at the midpoint and comes back down. The pieces stay upright as the plate turns. A blocked pinch (a wall, or no empty cell in the block) gets the same resist-and-return as an illegal fold.

## 8. Rendering budget and phones

- Render on demand: draw a frame only while an animation or a drag is running, plus once after `render()`. Don't run a constant loop. It drains phone batteries.
- `renderer.setPixelRatio(Math.min(devicePixelRatio, 2))`, antialias on.
- Share one `BoxGeometry` across all tiles, and one material per piece type. 25 tiles plus pieces is a tiny scene, so no instancing is needed.
- Textures: the existing WebP art, at most 512 px, with `colorSpace = SRGBColorSpace`.
- Keep the existing iOS edge-drag guard in `shell.js`, so page scrolling never steals a fold.
- Watch for WebGL context loss (`webglcontextlost`). On loss, switch to the 2D board without losing the game.

## 9. Fallbacks and accessibility

- **No WebGL:** if `canvas.getContext('webgl2')` fails, use the current 2D board unchanged.
- **Reduced motion:** with `prefers-reduced-motion: reduce`, there are no flips or turns. Fade in the new board over 150 ms, and still show the contact labels. `folds.js` already does this through `motionAllowed()`.
- **Screen readers and keyboard:** a canvas is invisible to both. Keep the current grid of cell buttons, visually hidden but focusable, on top of the canvas. Keep their accessible names ('B3 goal, 2 paper layers'). A keyboard user selects a fold or pinch there, and the 3D view animates it.

## 10. Testing

- **Unit (`node --test`):** test `layout.ts` without WebGL. Cell centres must be symmetric, hinge lines must lie between their two strips, and layer heights must follow `paper`.
- **Engine:** the existing tests must pass unchanged.
- **Browser (Playwright, iPhone viewport):**
  - load the first level and check the canvas draws without page errors;
  - drag across a seam with `page.mouse` and check the move commits;
  - a short drag springs back with nothing committed;
  - a blocked fold commits nothing and shows the reason;
  - play level 1 to a win;
  - run once with `page.emulateMedia({reducedMotion: 'reduce'})`.

  Assert on the hidden cell grid and the message line, not on pixels. Use screenshots only for review.

## 11. Acceptance checklist

- [ ] Every level in `levels.json` and both studies can be played to the end in 3D.
- [ ] A fold reads as paper going over paper: lift, swing, land, collide, close.
- [ ] Edge strips turn over on the grid line. Interior strips pleat, with the crease through the centre of the grabbed cell.
- [ ] The sheet stays in one piece in every frame of every fold: no strip detaches and no gap opens.
- [ ] Paper thickness matches `paper` layers after every move.
- [ ] One drag commits a fold, with no extra buttons. A short drag does nothing.
- [ ] Illegal folds and pinches resist and explain why.
- [ ] Pinches turn the block clockwise as seen from above, matching the engine.
- [ ] The game is still playable with WebGL unavailable, with reduced motion on, and from the keyboard.
- [ ] Frames are drawn only during motion. No constant render loop.
- [ ] The tests pass, and the build works offline after the first load.
