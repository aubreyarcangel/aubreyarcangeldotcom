# Slop 3D Modern Edition

Open [the standalone game](../public/slop-modern/index.html) from disk, or visit `/slop-modern/index.html` on a local site preview. The original desktop app and its saved records stay separate.

Use WASD to move, E to interact, F to check and H for help. On phones, tap to start and use the thumb pad and buttons. Landscape gives the largest view.

## Build and test

From this directory with Node 24, run `npm ci` and `npm test`. This builds the game and runs the gameplay suite. Run `npm run build` to regenerate the checked-in HTML after changes.

The build copies the original source into an ignored staging directory, then overlays the files in `modern/slop`. Gameplay, maps and sprites come from the original project. The standalone shell, graphics, audio preferences and record storage use the overrides.

![Desktop view](desktopgame.png)
![Landscape touch controls](landscapegame.png)
