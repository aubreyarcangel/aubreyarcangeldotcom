# Slop 3D: adding a problem or a floor

The places a new problem or floor has to reach. Tests catch a missing room list, wall texture, help row or problem spec; the rest is on this list.

## A new problem

- `rules.ts`: the `SpawnType`, its map character in `SPAWN_CHARS` and the legend.
- `actors.ts`: `PROBLEM_SPECS`, `ATTACK` and `RESOLVING`.
- `presence.ts`: `IGNORES` if some tools do nothing to it, and any trait that changes whether it is there (a disguise, a flicker): a state predicate, then its answer to each question there (blocks the player, holds its tile, occupies its tile, a tool reaches or stops at it, drawn, attacks, senses the player), and a row in `presence.test.ts`.
- `sprites.ts` (check with `slop:sprites`), `sound.ts`, and a row in `helpText.ts`.
- The bots: `worthAiming` in `scripts/slop/floor.ts` (it asks `presence.ts`, so check it still picks the right targets), and `browser.ts` if the problem can hide or disguise itself.
- A `<problem>.test.ts`, and its entry in `docs/slop3d-text.md`.

## A new floor

- `levelN.ts` (rows plus `parseLevel` with the par), and its entry in `floors.ts`.
- A new wall: an id in `WALL`, its character in `WALL_CHARS` and the legend, and its texture in `art.ts` `walls`, in id order.
- `ROOMS` in `scripts/slop/floor.ts`, views in `scripts/slop/frames.ts`, layout tests in `floor.test.ts`, and the last-floor test in `session.test.ts`.
- Par: from `slop:balance N --floor=N`, the bot's median time scaled as the comment in `level3.ts` does.
- The spec (floor list, par, wall art, tally lines) and the README entry.
