# aubreyarcangel.com

- Done means `npm run check` passes. Beyond types, lint and tests it guards game names, tone words, American spelling and message length (`src/textGuards.test.ts`).
- Before a PR that changes code is opened, review the change with `/code-review` against a freshly fetched `origin/main`, split by area when the diff is large. Reviewers judge against `CODING_STANDARDS.md`.
- The PR check also runs `npm run slop:smoke`, which builds, serves and checks in headless Chrome: run it before pushing a change that affects browser behavior.
- Merging to `main` deploys the live site. Once `npm run check`, `slop:smoke` and `/code-review` pass and the PR's CI is green, merge without asking, then check that `https://aubreyarcangel.com/version.txt` shows the merge commit. Ask first for anything hard to undo: deleting things, changing saved player data, new dependencies or outside services.
- `HANDOFF.md` holds local notes and stays out of git.

## Slop 3D (`src/apps/slop/`)

- Adding or changing game text or behavior: `docs/slop3d-text.md` is the spec; update it in the same change.
- Adding a problem or a floor: `docs/slop3d-extending.md` lists every place it has to reach.
- Parts: rules (`rules.ts`, `actors.ts`, `presence.ts`, `tools.ts`, `level1.ts`); art and sprites (`art.ts`, `sprites.ts`); drawing (`render.ts`, `view.ts`); screens and partner text (`screens.ts`, `partner.ts`); sound (`sfx.ts`, `sound.ts`); key routing (`keys.ts`); help (`HelpPanel.tsx`, `helpText.ts`); the session, input gate and frame loop (`session.ts`); the React shell (`Slop.tsx`, `TouchControls.tsx`); shared Win95 styles (`win95.css`).
- To see your change, run a `slop:*` script (usage at the top of each file in `scripts/slop/`). Output lands in `.artifacts/slop/`; open the PNGs with Read.
  - `slop:frames`: render, HUD or screen changes, painted headlessly.
  - `slop:sprites`: sprite changes, as contact sheets.
  - `slop:balance`: difficulty changes, played by a bot over many seeds.
  - `slop:browser`: input, focus, touch or anything that moves, in headless Chrome against a served build. The in-app browser pane animates at about 1 frame per second, so judge motion here; a screenshot in the pane fires `visibilitychange` and pauses the game. `--page --open="<icon label>"` screenshots any app.
- Owner play-tests: the `site-production` preview config in `.claude/launch.json`; `site-production-lan` for phones on the same network.
