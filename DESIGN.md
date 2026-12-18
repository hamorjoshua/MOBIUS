# MÖBIUS (Negative-Space Origami): design notes

Living brainstorm doc.

## Pitch
A puzzle about folding paper. The 5×5 board is a sheet. Fold neighbouring rows or columns together so the pieces on them collide.

## Core loop
- **Fold** two neighbouring rows or columns into one. Their cells merge pairwise:
  - Anchor + Goal: goal collected.
  - Threat + Threat: both erased.
  - Threat + Anchor, or Threat + Goal: run lost.
  - Two goals: the fold is blocked.
- **Pinch** (limited charges): rotate a 2×2 block clockwise.
- Win by collecting all 3 goals and clearing all 4 threats before the board shrinks to 2×2.

## What's interesting
- A strong, original verb. Folding feels physical, and the paper-crease animation sells it.
- **Tight puzzle space:** the open layout has ~197k reachable states, only 4 winning end positions, and needs at least 9 moves. A real puzzle, not a guessing game.
- Every fold is irreversible and changes the geometry of the whole board. Planning several moves ahead is the skill.
- A small, deterministic engine that is easy to solve exhaustively, so new levels can be checked automatically.

## What isn't working yet
- The board is drawn flat; folds don't read as paper going over paper.
- Folding takes four taps (mode, row, preview, commit).

## Ideas
- **A level pipeline:** generate boards, solve them exhaustively, and keep those with a unique or near-unique solution and an interesting length. Order them by shortest-solution length and branching.
- Introduce mechanics gradually: folds only → threat pairs → pinches → walls → new pieces.
- New pieces to try: a *crease* cell that can't be folded through, a *mirror* goal that needs two anchors, a piece that flips on each fold, multi-layer cells (the paper-joins data already exists).
- Show "folds left until 2×2" as a constant reminder of the budget.
- Daily puzzle mode; par / move-count scoring.

## Open questions
- Should non-square or larger sheets (6×6, 5×7) be in scope?
- Undo is free right now. Keep it free (pure puzzle) or limit it (adds tension)?

## Architecture
Rules, solving and generation are separate from drawing, so a new renderer (for example 3D) only replaces `main.js`, `folds.js` and `shell.js`.

- `src/engine.ts`: the rules. A `Puzzle` is data (grid strings, pinch budget, lock size). `COLLISIONS` is the one table of what two pieces become; new pieces add entries there. `applyToGrid` is the board-only effect of a move, shared by the game and the solver. `simulateAction` adds notes, counters and the paper-layer history (`paper[r][c]` = joins along each axis), which a 3D view can use for sheet thickness.
- `src/solver.ts`: exhaustive breadth-first search. Returns the shortest win, how many shortest lines win, how many winning endings exist, and one winning line.
- `src/generator.ts`: seeded placement plus a `Recipe` per tier (size, pieces, pinches, move range, how forgiving). Keeps candidates the solver accepts and scores their difficulty.
- `scripts/levels.ts`: the ramp. `npm run levels` rewrites `src/levels.json`; the tests replay every level to a win in par.
- `src/puzzles.ts`: hand-made boards (the opening study and the wall study).

## 3D notes (not started)
The full implementation guide is [docs/RENDERER_3D.md](docs/RENDERER_3D.md).
- TypeScript with Three.js fits the current Vite build; no other language is needed.
- A fold is a rigid hinge: group the strip's tiles and rotate them 180° about the crease, then land them with a small thickness offset per layer.
- Drag-to-fold: drag a strip's edge over its neighbour, preview while dragging, release to commit.
