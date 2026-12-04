# Slop 3D: scope and player-facing text

The owner-approved spec for Slop 3D (`src/apps/slop/`). Every section above "Approved, not built yet" describes the game as shipped; a difference between this file and the code there is a bug in one of them. In-canvas lines are capitals in the bitmap font, at most 28 characters. No emoji, no violence words, nothing about real people, companies or products.

## Scope

- Names: `Slop 3D`; file `SLOP3D.EXE`; MS-DOS Prompt command `slop3d`, alias `slop`; app id `slop`.
- A 320x200 canvas. Three floors (Floor 1, The Harness; Floor 2, The Software Factory; Floor 3, Production) and one difficulty level.
- Health is CONTEXT, 0 to 100; at 0 the floor restarts. Ammo is TOKENS: start 8, max 99. Treasure is GPUs. COST is a cosmetic running counter (cents per token: Linter 0, Unit Test 2, Eval Suite 3, Formal Verifier 5).
- Four tools in slots 1 to 4: Linter (close range, no tokens), Unit Test, Eval Suite, Formal Verifier (one token per use each). The player starts with the Linter and the Unit Test. The Eval Suite works on every problem in its aim cone at once, each at full effect; the other tools work on the nearest one.
- Problems are "resolved" into a tidy file with a green tick:
  - Slop, Hallucination, Runaway Loop.
  - Green PR (map character `w`): 40 HP, 300 points, drops tokens. It stands disguised as a resolved file whose tick is drawn backwards (mirrored), the one tell, the same on every Green PR. Disguised, it does not move, attack, see or hear, and the player walks over it, but it counts toward Resolved like any problem. It shows itself when the player comes within 2 tiles with a clear line, or when the Eval Suite or Formal Verifier lands on it (double effect while disguised, as for any problem that has not noticed the player); from then on it chases at a moderate speed (between Slop and Hallucination), opens plain doors and attacks from range like Slop. The Linter and the Unit Test do nothing to it, disguised or not, though the use still costs its token; the first time either lands on a given Green PR, the message `CHECKS PASS. STILL WRONG`. To those two tools a disguised Green PR is a resolved file: with another problem behind it in the aim, the use goes past it to that problem. Sounds: the Slop alert and attack sounds. Its help icon shows it found out, not in its disguise.
  - Overthinker (map character `o`): a big hunched mainframe. 150 HP, 500 points, drops tokens (+4). Moves at half Slop's pace. Every four walk cycles (168 tics, 2.4 s) it stops for 72 tics (about 1 s) while a thought bubble above it fills with one, two, three dots (drawn in the sprite; no text), then walks on. Its attack is a 100-tic wind-up (about 1.4 s) with a stack of printout raised overhead and its lights all red, then one hit of 25 context (12 in a Sandbox) as it slams the printout down. The hit lands at any range if it has a clear line to the player at that moment and misses otherwise, so stepping out of its sight during the wind-up avoids it. Tools never interrupt it (no pain stagger), and a fresh wind-up can follow straight after the 40-tic follow-through. Sounds: the Slop alert and attack sounds.
  - Sub-agent (map character `n`): 15 hit points, 100 points, quicker than Slop, with a light ranged attack (at most 15 context within 2 tiles, 7 within 4, 3 beyond). Sub-agents come in packs: those within 3 tiles of a pack mate in the same room form one. When one notices the player or is hit, its whole pack notices. Only the last of a pack to be resolved drops tokens. Sounds: the Runaway Loop's alert and attack sounds.
  - Flaky Test (map character `u`), placed on Floor 3: 40 HP, 250 points, drops tokens. It moves at Slop's pace, notices and chases like Slop, opens plain doors and attacks from range like Slop. It flickers in and out: there for 105 tics (1.5 s), then gone for 70 (1 s), round and round. Each Flaky Test starts at its own point in that cycle, from the seeded generator when the floor starts, so a group of them is out of step. The tell: over the last 21 tics (0.3 s) before it goes, it is drawn only on alternate 4-tic steps. While gone it is not drawn and no tool reaches it: a use aimed at it goes past it to whatever is behind, as tools pass a disguised Green PR, and the Eval Suite's cone leaves it out. Gone, it starts no attack, and an attack under way when it goes does not land; the player and other problems walk through it; it still notices, chases and moves, so it can come back close by. A problem that comes back, or is found out, where the player stands does not hold them: they can walk out of it, though not further in or through it. A gone Flaky Test still holds a door open, so a door never closes on it. Sounds: the Slop alert and attack sounds.
  - Trash Mountain (map character `x`), the boss: 600 hit points, 5000 points, drops tokens (+4). It never moves, is drawn 1.75 tiles tall and wide (a tool aimed anywhere on it lands), and turns to face the player once it has noticed them. From then on it spawns a Slop on a free floor tile next to itself every 6 s, with at most 4 of its own alive at once. Below half (under 300) it spawns every 4 s and also throws files: a ranged attack of 6 to 13 context. Its Slop drop tokens when resolved but give no points and do not count toward Resolved; resolving Trash Mountain resolves every Slop it spawned and shows `BACKLOG CLEARED`. It never blocks DEPLOY. Sounds: the Slop alert and attack sounds, and the problem pain sound as it drops below half.
- Pickups:
  - Tokens +8; tokens dropped by some resolved problems +4; never past 99.
  - Context +20%, up to 100. Compaction restores context to 100. Both stay on the floor at full context.
  - SKILL.md: 1.3x speed for 30 s. Sandbox: half damage for 30 s.
  - GPU: +100 points. Floppy disk: +500 points.
  - Eval Suite and Formal Verifier: the tool plus 6 tokens. A tool already owned while tokens are at 99 stays on the floor.
  - Approval key and API key open their doors.
- The exit is the DEPLOY wall switch; it always works. Flipping it opens the tally: time against the floor's par (Floor 1 180 s, Floor 2 140 s, Floor 3 110 s), Resolved (the problems placed on the floor), GPUs and Secrets ratios (+10000 each at 100%), +500 per whole second under par, score and best. "Next Floor" goes on to the next floor; on the last floor it is disabled.
- Floors:
  - Next Floor carries over the score (with the tally's bonuses), tokens, tools and the tool chosen. Context carries over too, raised to at least 50. Keys and power-ups stay behind; GPUs and COST count per floor.
  - When the context window is exceeded, and on Retry Floor, the floor starts over with what it began with.
  - Records keep a best score per floor (the run total at the end of that floor).
  - Floor 2 is a build pipeline: intake, assembly lines, parts store, build hall, QA lab, API-key office, staging and the release room with DEPLOY. Its Eval Suite is by the assembly lines' door; its two secrets hold a floppy disk and SKILL.md. Besides Floor 1's three kinds of problem it has a pack of Sub-agents in the assembly lines and another in the build hall, an Overthinker among the QA lab's benches, Green PRs in the parts store and the API-key office (both past the Eval Suite), and Trash Mountain alone in the release room, in view from the API-key door; DEPLOY works whether or not it is resolved.
  - Floor 3, Production, is the live system and the last floor: the on-call bridge (start), the production hall (a loop around a central bank of racks), the change board with the Approval, the canary cages, the secrets vault with the API key, the incident room, the release booth and the rollout ramp, which ends at DEPLOY. Its Eval Suite is in the production hall; its two secrets hold a floppy disk and SKILL.md. It has every kind of problem: Flaky Tests across the floor, Green PRs in the change board, the canary cages and the vault, an Overthinker in the canary cages and another in the incident room, a pack of Sub-agents in the vault and another in the incident room, and Trash Mountain back in the incident room, in view from both doors in; DEPLOY works whether or not it is resolved.
- An AI pair partner: a face in the status bar that gets more cheerful as more of the floor is resolved (a third, two thirds, counting the problems placed on the floor), winces when hurt, looks worried at low context, smiles after a resolve and at the end; and one-liners for the cues below.
- Phone controls: a left pad (move and turn, push to the edge to run), CHECK, USE, TOOL, SOUND and `?` buttons. A new touch on the pad or CHECK always takes it over, so a lift the phone never reports cannot leave either stuck; when that touch lifts, a finger still on the control takes it back as it moves.
- Every game input follows the same rules: while help or the tally is up the game ignores it; on the title and the context-exceeded screen it starts the floor and does nothing else; while paused by Esc it resumes and does nothing else (the next input acts). Game inputs are a key (any letter, digit, arrow, Space or Enter), a tap or left click on the view, the movement, tool and Use keys, a new touch on the pad, CHECK, USE and TOOL. A thumb already down on the pad moves in play but never starts, retries or resumes, so holding the pad as the context runs out does not retry by itself. Other mouse buttons resume but do not start the floor. Sound and help (M, H, F1, SOUND, `?`) work on every screen and never start or resume the floor; they too are ignored while a dialog is up.
- The game pauses on window blur, a hidden tab, minimize, open help and Esc.
- Secret push walls: Use on a suspicious wall slides it two tiles.
- Synthesized sound (Web Audio, no audio files), off by default. On iPhone (iOS 16.4 and later) it plays in silent mode, as a video does; turning it on pauses music from other apps. With sound saved as on, the first tap or key that starts the game also starts audio and plays the start sound.
- Help opens on H or F1 on a keyboard, or the `?` button on a phone.

## Title screen

- Title: `SLOP 3D`
- Subtitle: `TIDY THE DATA CENTER. SHIP.`
- Start: `PRESS ANY KEY TO START`; touch: `TAP TO START`
- Controls, desktop:
  ```
  ARROWS / WASD  MOVE
  SHIFT          RUN
  SPACE OR E     USE / OPEN
  F OR CLICK     USE TOOL
  1 2 3 4        PICK TOOL
  M              SOUND ON/OFF
  ```
- Controls, phone:
  ```
  LEFT PAD       MOVE + LOOK
  CHECK          USE TOOL
  USE            OPEN / DEPLOY
  ```
- Footer: `SOUND OFF - PRESS M` / `SOUND ON - PRESS M`; on phones `SOUND OFF` / `SOUND ON`.
- Phone buttons: `CHECK` (use tool), `USE`, `TOOL`, `SOUND OFF` / `SOUND ON`, `?`.

## Status bar and messages

Status-bar labels: `FLOOR` `SCORE` `TOKENS` `CONTEXT` `GPUS` `COST` (shown as `$4.12`) and the tool well, which names the tool in hand: `LINTER`, `UNIT TEST`, `EVALS`, `VERIFIER` (`TOOL` when a name does not fit). Power-up timers: `SKILL`, `SANDBOX`.

Transient messages (`MSG` in `common.ts`):

| Event | Message |
|---|---|
| Tokens | `+8 TOKENS` (the amount actually added: `+4` for dropped tokens, less near 99) |
| Context | `CONTEXT +20%` (the amount actually added) |
| Compaction | `COMPACTED. CONTEXT RESTORED` |
| Context or compaction at full context | `CONTEXT ALREADY FULL` |
| SKILL.md | `SKILL.MD LOADED: FASTER` |
| Sandbox | `SANDBOX ON: PROTECTED` |
| GPU | `GPU ACQUIRED` |
| Floppy disk | `BACKUP FOUND +500` |
| Eval Suite | `EVAL SUITE INSTALLED` |
| Formal Verifier | `FORMAL VERIFIER INSTALLED` |
| Approval key | `APPROVAL OBTAINED` |
| API key | `API KEY OBTAINED` |
| Approval door, locked | `NEEDS APPROVAL` |
| API-key door, locked | `NEEDS AN API KEY` |
| Approval door opens | `LOOKS GOOD TO ME` |
| API-key door opens | `APPROVED` |
| Secret found | `UNDOCUMENTED FEATURE FOUND` |
| Trash Mountain resolved | `BACKLOG CLEARED` |
| Tool out of tokens | `OUT OF TOKENS` |
| Linter or Unit Test lands on a Green PR (once per Green PR) | `CHECKS PASS. STILL WRONG` |
| Context drops below 25 | `LOW CONTEXT` |
| Sound toggled in play | `SOUND ON` / `SOUND OFF` |

Wall art: the approval door reads `APPROVE? (Y/N)`; the exit switch reads `DEPLOY`; Floor 2's pipeline panels read `BLD` `TST` `SHP`; Floor 3's hall walls read `PROD`.

Paused (Esc, blur, hidden tab, minimize): `PAUSED`.

## Pair-partner one-liners

Each cue picks one line at random, never the same twice in a row.

- Floor start: `LET'S TIDY THIS UP`, `LOGS LOOK WORSE THAN USUAL`, `I READ THE RUNBOOK. MOSTLY`, `READY WHEN YOU ARE`, `ON CALL, AS ALWAYS`, `STANDUP CAN WAIT`
- Resolved: `RESOLVED. TIDY.`, `NICE. ANOTHER GREEN TICK`, `FILED UNDER FIXED`, `THAT ONE HAD A PATTERN`, `LOGGED, CLOSED, FILED`, `ROOT CAUSE: NOW A FILE`
- Hurt: `CONTEXT LEAK. KEEP GOING`, `STILL WITHIN TOLERANCE`, `WE CAN COMPACT LATER`, `RE-READING THE LAST BIT`
- Low context: `I'M LOSING THE THREAD`, `CONTEXT IS GETTING TIGHT`, `FIND A COMPACTION?`, `SUMMARIZING MYSELF SOON`
- Secret found: `UNDOCUMENTED. LOVE IT`, `THAT WAS NOT IN THE SPEC`, `A HIDDEN FEATURE. OR BUG`, `I'LL ADD IT TO THE DOCS`, `YOU READ THE SOURCE`
- Idle 20 s: `STILL THERE?`, `THE FLOOR WON'T TIDY ITSELF`, `I HAVE OPINIONS ON THIS WALL`, `WAITING FOR INPUT...`, `I'M NOT TIMING OUT. YOU?`, `SHALL I SUMMARIZE?`
- Floor complete: `FLOOR CLEAN. SHIP IT`, `ZERO OPEN TICKETS`, `TESTS PASS. REALLY PASS.`, `DEPLOY AND LOG OFF`, `GOOD WORK. GO TO BED`, `I'D GIVE THAT FIVE STARS`
- Restart after context exceeded: `WHERE WERE WE?`
- Trash Mountain notices the player: `NOBODY REVIEWED ANY OF IT`
- Trash Mountain drops below half: `THAT IS A LOT OF FILES`

## Context-exceeded screen

A Win95 error dialog with the partner's blank face as its icon.

- Title bar: `SLOP 3D`
- Headline: `CONTEXT WINDOW EXCEEDED.`
- Body:
  ```
  THE FLOOR HAS BEEN RESET.
  YOUR PARTNER REMEMBERS
  NONE OF IT.
  ```
- Button: `PRESS ANY KEY TO RETRY`; touch: `TAP TO RETRY`

## Floor-complete tally

A Win95 dialog in mixed case, outside the bitmap font.

- Title bar: `Floor 1 Complete - The Harness` (`Floor N Complete - <Floor Name>`); `Floor 2 Complete - The Software Factory`, `Floor 3 Complete - Production`
- Heading: `Deployment successful.`, then the floor's model line: Floor 1 `MODEL: NUMBER ONE THIS WEEK`, Floor 2 `MODEL: NEW, IMPROVED, BETA`, Floor 3 `MODEL: STILL NUMBER ONE`
- Rows: `Time (par 3:00)` `2:41`; `Resolved` `100%`; `GPUs` `4/5  80%`; `Secrets` `1/2  50%`; `Under budget bonus` `+1000`; `Score`; `Best` (the best score at the end of this floor), with ` New best!` after a new best. A ratio at 100% shows its `+10000` beside it.
- Rating:
  - Everything resolved, all GPUs, all secrets, at or under par: `Perfect. Nothing left to review.`
  - Time shows exactly par: `On par. Exactly as estimated.`
  - Under par: `Under par. Standup will be short.`
  - Over par: `Over par. The estimate was optimistic.`
- Buttons: `Next Floor` (has focus; disabled on the last floor), `Retry Floor` (has focus on the last floor). On the last floor, under them: `That's every floor. Production is stable. For now.`

## Help panel

Mixed case (`helpText.ts`). Opened by H, F1 or the `?` button.

**Controls, Keyboard and mouse**: Arrows / WASD: Move. Shift: Run. Space or E: Use / open. F or click: Use tool. 1 2 3 4: Pick tool. H or F1: This help. M: Sound on or off. Sound is off by default.

**Controls, Phone** (listed first on a touch screen): Left pad: Moves and turns. Push it to the edge to run. CHECK: Uses the tool in hand. USE: Opens doors and flips the DEPLOY switch. TOOL: Switches tools. SOUND: Sound on or off. ?: This help.

**Problems**

| Name | Description |
|---|---|
| Slop | Shambling generated filler. Plenty of it, none of it urgent. |
| Hallucination | Appears from nowhere without a sound. Entirely confident, entirely wrong. Needs a source. |
| Runaway Loop | Fast, low to the ground, and keeps coming back for another turn. |
| Green PR | Looks fine. Passes the checks it was shown. Is not fine. Needs better evals. |
| Overthinker | Slow, and takes a lot of tool calls to resolve. Considering its options. |
| Sub-agent | Never works alone. Arrives in packs, each one sure it was delegated. |
| Flaky Test | Passes. Fails. Passes. Only there some of the time, so catch it while it is. |
| Trash Mountain | The boss. A backlog of unreviewed generated files, folded into one very large pile. |

Note: Resolved problems turn into a tidy file with a green tick.

**Tools**

| Slot | Name | Description |
|---|---|---|
| 1 | Linter | Cheap, quick, and picky about style. Good against Slop. |
| 2 | Unit Test | Checks one thing properly. Reliable against Runaway Loops. |
| 3 | Eval Suite | Costs more tokens, covers more ground. Handles packs and Hallucinations. |
| 4 | Formal Verifier | Proves it. Slow and expensive. For the problems that will not move. |

Note: The Linter needs no tokens.

**Pickups**, in two groups.

*Pickups*

| Name | Description |
|---|---|
| Tokens | What your tools consume. Run out and the tool just sits there. |
| Context | Your health, shown as a percentage. Keep it above zero. |
| Compaction | A large context restore. Summarizes the past and makes room. |
| SKILL.md | A power-up. A page of instructions that makes you faster for a while. |
| Sandbox | Protection. Anything that goes wrong in here stays in here. |
| GPU | Collectible treasure. The hardware that makes all of this possible. |
| Floppy disk | Old backup. Bonus points. Nobody knows what is on it. |

*Keys and the exit*

| Name | Description |
|---|---|
| Approval key | Opens doors that ask "Approve? (Y/N)". |
| API key | Opens doors that need credentials. Do not commit it. |
| DEPLOY switch | Wall switch at the end of each floor. Flip it to finish. |

Note: Some walls hide secret rooms. Press Use on a suspicious wall.

**About**: "Slop 3D v0.1. A small first-person tidy-up game for an on-call engineer and a very helpful AI pair partner, built with a raycaster and a lot of Windows 95 affection. Every problem is a real failure mode, nobody is hurt, and everything gets resolved into a tidy file. Best played with sound off and the pager on."

No-canvas message: `Slop 3D needs canvas support. Try a newer browser.`

## README entry

In `README.md`:

**Slop 3D** (SLOP3D.EXE) is a small first-person raycaster game, styled as a 1992 DOS-era corridor crawler and hosted as a window on the Windows 95 desktop of this site. You play the on-call engineer in a data center, tidying up AI failure modes (Slop, Hallucinations, Runaway Loops and, from Floor 2, Sub-agents, Overthinkers, Green PRs and the boss, Trash Mountain, then Flaky Tests on Floor 3) over three floors, The Harness, The Software Factory and Production, alongside an AI pair partner who gets happier as the floor gets cleaner. Nothing is harmed: problems are resolved into a tidy file with a green tick. Tools (Linter, Unit Test, Eval Suite, Formal Verifier) spend tokens, context is your health, and the exit is a wall switch labeled DEPLOY. It runs on a 320x200 canvas, supports keyboard and touch, starts with sound off, and pauses when the window loses focus. The jokes are about bugs, not about AI being bad. Press H or F1, or the ? button, for in-game help.

## Approved, not built yet

Owner-approved content for later work. Its absence from the game is expected, not a bug.

- Nothing at the moment.

