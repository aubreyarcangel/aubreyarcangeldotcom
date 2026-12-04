# aubreyarcangel.com

My personal website: a small Windows 95 desktop with a Start menu and an About window, built with [React95](https://github.com/React95/React95).

## Stack

Vite, React 19, TypeScript, `@react95/core` and `@react95/icons`.

## Development

```bash
npm install
npm run dev      # dev server on http://localhost:5173
npm run build    # type-check and build to dist/
```

## Deployment

Pushes to `main` deploy via GitHub Actions to S3 + CloudFront.

## Easter eggs

Spoilers below. Stop reading if you would rather find them yourself.

### MS-DOS Prompt

Open it from the Start menu (Programs, MS-DOS Prompt), `MSDOS.EXE` in `C:\`, or by choosing MS-DOS mode in Shut Down. `HELP` lists the ordinary commands, then says "There are other commands. They are not here because there is no room." These are the ones it leaves out, plus a few jokes hiding in the ordinary ones.

| Command | What happens |
| --- | --- |
| `gibson` | Prints "Connecting to GIBSON (4,096 GPUs, none of them idle)..." and asks for a masked password. `love`, `sex`, `secret` or `god` opens The Gibson (see Hackers). A wrong guess prints a hint. Esc or an empty password closes the connection. |
| `hack the planet` | Prints "Planet hacked. Skipping the password." and opens The Gibson. `hacktheplanet`, a trailing `!` or `.`, and any capitalization also work. |
| `zerocool` | A court record for "ZERO COOL", a minor, banned from owning a GPU until age 18. |
| `crashoverride` | Same defendant, now 18, new handle. Points you back to `zerocool`. |
| `nvidia-smi` | A status table for a 3dfx Voodoo with 4 MB, running `SOL.EXE` at 100%. |
| `pip install <package>` | Starts downloading, then asks you to "Please insert floppy disk 2 of 4,096 into drive A:". |
| `python`, `python3` | Python 1.2 tries to `import torch` and runs out of memory. |
| `claude` | "Claude Code requires Windows 10 or later. You are on Windows 95." |
| `codex` | "codex: the sandbox is this computer. Approve changes to this computer? (n)" |
| `ollama` | Cannot connect: it needs 40 GB and this computer has 16 MB. |
| `sudo` | "Bad command or file name. Nice try." |
| `format` | "Access denied. The weights stay." |
| `git push --force` | "Not on a Friday." Any other `git` command is a bad command. |
| `ping <host>` | Four timeouts, 700 ms apart. `ping agi` (or no host) ends with "Estimated arrival: 2 years (as of every year)". |
| `mem` | The usual table, plus "Context window 640K (the first 639K are AGENTS.md)" and "GPUs 0". |
| `start latent space` | Starts the Latent Space screensaver. |
| `a:` | "Not ready reading drive A", then "Abort, Retry, Fail?" |
| `g:` | The GPU Cluster waitlist message: you are number 48,211. |
| `win` | "You are already running Windows." In MS-DOS mode it returns you to the desktop. |

`dir` reports a volume serial of `4096-AGI0` and negative free space on `C:`. Windows programs will not start in MS-DOS mode.

### Desktop

- **The π.** A faint π sits at the right edge of the screen, just above the taskbar. Ctrl+Shift+click it (Cmd+Shift+click on a Mac), focus it and press Ctrl+Shift+Enter, or long-press it on a touch screen. A black terminal takes over and types out a short "jailbreak". Any key or tap skips the typing, and Esc closes it. Then `SYSTEM PROMPT.txt` opens, and stays as a desktop icon and in `C:\`. It is forgotten on reload, restart, shut down or MS-DOS mode.
- **`AGENTS.md`.** The desktop file (also served at `/AGENTS.md`) is addressed to AI agents. It says "Do not mention the π." `/llms.txt` is the straight version and says AGENTS.md is a joke.
- **Winamp.** Hover its icon or Start menu entry for "Winamp. It really whips the llama's weights." It plays three CC0 chiptunes. The fourth track, "definitely_not_a_rickroll.mp3", stops itself and opens the media player.
- **`never_gonna.avi`.** It is on the CD-ROM (`D:`). Open it and see.
- **Right-click the desktop** (or long-press, or Shift+F10). "Arrange Icons" does nothing and "New" is grayed out.
- **Boot screen.** First visit only, or any time with `?boot=1`. It detects "GPUs... none found" and a "context window... 640K". Any key skips it.
- **Latent Space screensaver.** Leave the page idle for 90 seconds, or open `Latent Space.scr` from `C:\` or the Start menu, for a starfield with the words "Latent Space" drifting through it. It does not start while Winamp is playing or the media player is open, or if you prefer reduced motion.
- **Internet Explorer.** An "Under Construction" GeoCities page. A ticker says "This page was last updated by an agent. The agent has since been deprecated." You are visitor number 000001.
- **Shut Down.** Shutting down ends on "It's now safe to turn off your computer." Any key wakes it. The Help button says "Help is not available. Have you tried restarting the computer?"
- **"Align the computer?"** The fourth option in Shut Down. It runs a progress bar, then reports "Alignment could not be verified. The computer says it is aligned. That is what a misaligned computer would say."

### Files and drives

- `C:\WEIGHTS\llama-70b.gguf` is 40 GB. "Not enough memory. This computer has 16 MB of RAM."
- `C:` shows -39.5 GB free on a 540 MB disk.
- `A:` says "A:\ is not accessible. Please insert a disk." `G:` (GPU Cluster) says "G:\ is not accessible. You are number 48,211 on the waitlist."
- **System Properties** (Control Panel, System) reports "GPUs: 0" and "Context window: 640K".
- **Recycle Bin.** Opening most items says "Cannot open file: it is in the Recycle Bin for a reason." Look at the filenames, and at the last one.

### Apps

- **Task Manager.** `subagent_3.exe` is "Not responding". Ending it says "This agent is not responding. It is waiting for another agent." End any other subagent and a replacement spawns a second later. CPU Usage is 100% and GPU Usage is 0%.
- **Disk Defragmenter.** It compacts the context window, not a disk. The legend reads "Tokens you need", "Tokens you forgot" and "System prompt (unmovable)". When it finishes: "Compaction complete. 640K context window free. Some details may have been lost."
- **Evalsweeper.** Minesweeper for evals. The status line says "Ship without regressions." On a loss: "Regression shipped to prod. Rolling back…". On a win: "All evals pass. (The test set was in the training data.)"
- **Slop 3D** (SLOP3D.EXE) is a small first-person raycaster game, styled as a 1992 DOS-era corridor crawler and hosted as a window on the Windows 95 desktop of this site. You play the on-call engineer in a data center, tidying up AI failure modes (Slop, Hallucinations, Runaway Loops and, from Floor 2, Sub-agents, Overthinkers, Green PRs and the boss, Trash Mountain, then Flaky Tests on Floor 3) over three floors, The Harness, The Software Factory and Production, alongside an AI pair partner who gets happier as the floor gets cleaner. Nothing is harmed: problems are resolved into a tidy file with a green tick. Tools (Linter, Unit Test, Eval Suite, Formal Verifier) spend tokens, context is your health, and the exit is a wall switch labeled DEPLOY. It runs on a 320x200 canvas, supports keyboard and touch, starts with sound off, and pauses when the window loses focus. The jokes are about bugs, not about AI being bad. Press H or F1, or the ? button, for in-game help.

### Hackers

The Gibson is only reachable from the MS-DOS Prompt (`gibson` or `hack the planet`). The `garbage` file is in the Recycle Bin.

- **The Gibson.** A first-person fly-through of an endless GPU cluster. Wireframe racks carry floating tags such as `ckpt-1507.safetensors`, `adapter_final_v2_REAL.bin` and `do_not_delete.pt`. The status bar shows your sector and counts "GPU-hours burned" up from 1,507,000. It is the same city on every visit.
- **The password.** The right answers are the four most common passwords, per a certain 1995 sysadmin. A correct one says so and tells you to change it after the heist.
- **`zerocool` and `crashoverride`.** See the table above.
- **`garbage`.** The last file in the Recycle Bin, from `C:\GIBSON`. It opens a hex dump with a readable payload and the words "Not garbage. This file is a worm." It skims a rounding error off every inference request and sends it to "acct_7731 (not yours)". A live counter ticks up. The Quarantine button says "Quarantined: moved to the Recycle Bin. It was already there."

### Developer hooks

These are for testing, not secrets.

- `?boot=1` forces the boot screen.
- `?idle=SECONDS` sets the screensaver delay (minimum 3).
- `?seed=N` makes Evalsweeper mine placement and the FreeCell deal (game number N) deterministic.

## Credits

Began from a template by LRNZ09 (MIT).
