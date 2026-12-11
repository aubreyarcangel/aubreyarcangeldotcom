# Slop 3D Modern Edition • Night Shift

Download [the standalone game](../public/slop-modern/index.html) and open it in a current browser, or visit `/slop-modern/index.html` on a local preview. This edition keeps its own saved records and sound preference. The original Windows desktop app stays separate.

Use WASD to move, E to interact, F to check and H for help. M toggles sound. On phones, tap to start and use the thumb pad and buttons. Rotate to landscape for a wider display.

## Night Shift

You are the last human on call. Ship by Monday. The three original floors now tell the story of an increasingly automated organization. Start at the Harness, cross the Software Factory and reach Production. Each floor has a different announcement, score, lighting and set of incident notes. Approach a wall display and press E or USE when prompted. The first memo is two panels left of the opening door.

The original raycast maps support a hardware-accelerated Three.js layer for overhead signs, pipes, framing and lights. A depth mask keeps those details behind walls. The base renderer remains playable without WebGL 2. Illustrated enemies and tools use two-dimensional art with animated diagnostic effects. The gameplay rules and collision maps are unchanged.

The five generated WebP atlases contain the cast, tools, wall textures, pickups and floor views. The three MP3 announcements use the synthetic Flite SLT voice with a filtered echo. Audio and art are embedded for offline play.

## Build and test

From this directory with Node 24, run `npm ci` and `npm test`. Run `npm run build` to regenerate the checked-in HTML after changes.

The build copies the original source into an ignored staging directory, then overlays the files in `modern/slop`. Gameplay and maps come from the original project. Changes to the original game become available after rebuilding, except for overridden modules.

![Opening room](desktopgame.png)
![Landscape touch controls](landscapegame.png)

## Art preview

The following encounters were staged in the opening room for comparison. Normal play uses the original spawn points and tool unlocks.

![Eight problems and four tools](encounters.jpg)
