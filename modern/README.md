# Slop 3D Modern Edition

Download [the standalone game](../public/slop-modern/index.html) and open it in a current browser, or visit `/slop-modern/index.html` on a local preview. This edition keeps its own saved records and sound preference. The original Windows desktop app stays separate.

Use WASD to move, E to interact, F to check and H for help. M toggles sound. On phones, tap to start and use the thumb pad and buttons. Rotate to landscape for a wider display.

## Presentation

The renderer casts the existing maps at a higher resolution, including sliding doors, hidden walls and reflected light on floor panels. It combines these surfaces with illustrated billboards, warning arcs, foreground tools and a responsive HUD. The four generated WebP atlases in `assets/` hold problems, tools, environment textures and collectibles. The build embeds them in the standalone HTML. The Web Audio score reacts to nearby action and remaining context.

## Build and test

From this directory with Node 24, run `npm ci` and `npm test`. Run `npm run build` to regenerate the checked-in HTML after changes.

The build copies the original source into an ignored staging directory, then overlays the files in `modern/slop`. Gameplay and maps come from the original project. Changes to the original game become available after rebuilding, except for overridden modules.

![Opening room](desktopgame.png)
![Landscape touch controls](landscapegame.png)

## Art preview

The following encounters were staged in the opening room for comparison. Normal play uses the original spawn points and tool unlocks.

![Eight problems and four tools](encounters.jpg)
