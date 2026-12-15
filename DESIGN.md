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
- Only one real puzzle. (The wall study has no solution by design.)
- No difficulty ramp: the one puzzle is fairly hard for a first encounter.

## Ideas
- **A level pipeline:** generate boards, solve them exhaustively, and keep those with a unique or near-unique solution and an interesting length. Order them by shortest-solution length and branching.
- Introduce mechanics gradually: folds only → threat pairs → pinches → walls → new pieces.
- New pieces to try: a *crease* cell that can't be folded through, a *mirror* goal that needs two anchors, a piece that flips on each fold, multi-layer cells (the paper-joins data already exists).
- Show "folds left until 2×2" as a constant reminder of the budget.
- Daily puzzle mode; par / move-count scoring.

## Open questions
- Should non-square or larger sheets (6×6, 5×7) be in scope?
- Undo is free right now. Keep it free (pure puzzle) or limit it (adds tension)?
