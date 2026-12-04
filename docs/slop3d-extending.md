# Slop 3D: adding a problem or a floor

The places a new problem or floor has to reach. The compiler and tests catch some misses, as noted below; the rest is on this list.

## A new problem

Adding the kind to `SpawnType` in `rules.ts` makes the compiler ask for its `PROBLEM_SPECS` entry (every field), `ATTACK`, `RESOLVING`, its sprites in `sprites.ts`, and its attack sound (and alert sound, if its spec `alerts`) in `sound.ts`. It also asks for a new `Actor` field in both places a problem is created, and for a recipe and partner lines once a sound name or partner cue exists. It does not ask for anything else below.

- `rules.ts`: the `SpawnType`, its map character in `SPAWN_CHARS` and the legend (with no character it can never be placed, and nothing says so).
- `actors.ts`: `PROBLEM_SPECS` (stats, alert, packs, reaction, walk cycle, think function, ranged soften, body width), `ATTACK` and `RESOLVING`. A new trait: a field on `Actor` in `rules.ts`, set in `spawnProblems` and `spawnSlop`, plus any setup at floor start (as `startFlickers` does) and any per-tic upkeep in `updateProblem`.
- `presence.ts`: `IGNORES` if some tools do nothing to it, and any trait that changes whether it is there (a disguise, a flicker): a state predicate, then its answer to each question there (blocks the player, holds its tile, occupies its tile, a tool reaches or stops at it, drawn, attacks, senses the player), and a row in `presence.test.ts`.
- `sprites.ts` (check with `slop:sprites`), and `view.ts` `actorFrame` if it has frames beyond walk, attack, pain and resolving (as the Overthinker's ponder frames are).
- `sound.ts`. A new sound: its name in `SFX_GROUPS` and its recipe in `sfx.ts` (recipes change only with the owner's OK).
- If it talks: a cue and lines in `partner.ts`, the event that sends it in `session.ts`, and any floor message in `MSG` in `common.ts`.
- Help: a row in `helpText.ts` (a test counts the rows), the list in `helpText.test.ts`, and the problem list in `README.md`.
- The bots: `worthAiming` in `scripts/slop/floor.ts` (it asks `presence.ts`, so check it still picks the right targets).
- A `<problem>.test.ts`, and its entry in `docs/slop3d-text.md`.

## A new floor

Tests catch a missing room list or wall texture.

- `levelN.ts` (rows plus `parseLevel` with the par), and its entry in `floors.ts`.
- A new wall: an id in `WALL`, its character in `WALL_CHARS` and the legend, and its texture in `art.ts` `walls`, in id order.
- `ROOMS` in `scripts/slop/floor.ts`, views in `scripts/slop/frames.ts`, layout tests in `floor.test.ts`, and the last-floor test in `session.test.ts`.
- Par: from `slop:balance N --floor=N`, the bot's median time scaled as the comment in `level3.ts` does.
- The spec (floor list, par, wall art, tally lines) and the README entry.
