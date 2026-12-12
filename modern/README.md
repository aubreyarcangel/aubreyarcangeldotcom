# Slop 3D Modern Edition • The Harness

Download [the standalone game](../public/slop-modern/index.html) and open it in a current browser, or visit `/slop-modern/index.html` on a local preview. Art and audio are embedded for offline play. The original desktop game stays separate.

## First shift

Use WASD to move, E to interact, F to check, 1–4 to select unlocked tools, H for help and M for sound. On phones, use the thumb pad to move, swipe the view to turn and tap the action buttons. Landscape gives you a wider view.

For an optional lead on the hidden Verifier, read Human Oversight two panels left of the first door, then Humans on Call to the right. Follow the clues into the Cold Aisle.

![Landscape touch controls](landscapegame.png)

## The Harness in 3D

The first floor uses Three.js and WebGL 2. Slop crawls out of a printer shell, Hallucination projects citations and Runaway Loop turns on a segmented ring. A gloved hand carries four modeled tools with live displays. Watch the floor reflections and listen for the PA when you find a secret or earn Approval.

Rendering quality adapts to performance. Open Help and select **Use Lite** to switch to the illustrated renderer. The game remembers this setting and falls back to Lite when WebGL 2 is unavailable. Floors two and three retain the Night Shift presentation.

The desktop captures below use staged encounters and early tool unlocks. Normal play uses the original spawn points and progression.

![Opening room](desktopgame.png)
![Three problems and four tools](encounters.jpg)

## Build and test

From this directory with Node 24, run `npm ci` and `npm test`. Run `npm run build` to regenerate the checked-in HTML after changes.

The build copies the original source into an ignored staging directory, then overlays the files in `modern/slop`. Gameplay and maps come from the original project. Changes to the original game become available after rebuilding, except for overridden modules.
