# Coding standards

Judgment calls for reviewing a change; `npm run check` enforces the mechanical rules.

## Originality

- All art is original and procedural: drawn in code with canvas, CSS or SVG.
- Everything is made for this site. Genre conventions (a raycaster, a status bar, keys and doors, a floor tally) are fine; maps, textures, sprites, sounds, HUD art and names come from no existing game.

## Tone

- Pro-AI and affectionate. The jokes are about bugs and failure modes, told by someone who wants AI to get better.
- Problems are "resolved"; the player uses tools on them.

## Game code

- Game rules stay deterministic and DOM-free: chance only through the seeded generator, time only in tics, and tests that run under Node type-stripping.
- A bug fix comes with a test that fails without the fix.
- The sound recipes were approved by ear: their values change only with the owner's OK.
- A sound that answers a tap or key plays even when that input is the one that starts audio (`Sound.playWhenReady`), including after a phone's touchend.
- Anything cached about what the canvas shows is forgotten on `visibilitychange` and `contextrestored`, so a dropped canvas repaints.

## Spec

- `docs/slop3d-text.md` is the spec for game text and behavior (pickup amounts, par time, controls). A change to either updates that file in the same change.
- New or changed player-facing text is listed in the PR; the owner reviews it after it ships.

## Everywhere

- Match the surrounding code's style, naming and comment density.
- New dependencies need the owner's OK.
- UI changes are verified at desktop size and at phone width (375 to 393 px), in portrait and landscape.
