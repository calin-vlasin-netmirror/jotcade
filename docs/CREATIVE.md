# Creative Studio

For team battles, see [Creative MOBA and Riftbound](ARENA.md). This mode uses the Arena simulation with offline practice and online rooms on published releases.

Open [Creative Studio](https://staging.jotcade.com/studio?mode=creative) with a creator account. Choose **Creative** and leave **Format** on **Auto**, or choose [2D](https://staging.jotcade.com/studio?mode=creative&format=2d), [3D](https://staging.jotcade.com/studio?mode=creative&format=3d) or [FPS](https://staging.jotcade.com/studio?mode=creative&format=fps). Auto can choose the FPS engine for first-person shooters. Choose 3D explicitly for a custom camera or different rules. Existing projects keep their format when edited.

**Orbit** is a 2D space arcade game. **Rally** is a 3D driving game. **Blackout** is a two-deck FPS mission. Each saves a private, editable example without calling OpenAI. Try [Resonance Forge](examples/resonance-forge.json) with **Import project** for another FPS example. Existing Classic games retain their engine.

## Research and suggestions

In any Studio mode, describe an idea in your own language and choose **Send** or **Discuss**. Select a suggestion to add its prompt to the editor. You can combine it with your own notes, change the wording or ask for a different direction. Selecting a suggestion makes no API call.

For example, try “Fă un research pe net despre cum se învață săriturile într-un platformer clasic. Propune-mi un nivel 2D original pentru Gianni, cu o rută secretă.” Explicit web requests in Romanian or English enable **Search web** automatically. You can switch it on or off before sending. The search takes its topic from this message, so include the mechanic to investigate and leave out private details. Saved project files and earlier turns stay out of the lookup.

Read the inline sources and choose an idea yourself, or use **Search & generate** (**Search & build** in Creative) to try the first suggestion. If the search returns no usable citations or suggestion, the combined action stops before generation. Chat history and links stay private. Sharing a game does not share the research.

The combined action bills the research discussion and generation separately. Testing on staging tracks usage with limits disabled. With budgets enabled, a web discussion reserves $0.15, which exceeds the default $0.10 daily budget. The final cost depends on actual usage.

## Creative 2D and 3D

Two more projects are available via **Import project**. Both started as OpenAI builds tested on staging.

- [Crystal Switchboard](examples/crystal-switchboard.json) is a 3 × 3 light puzzle. Tap the top-left and bottom-right crystals to win. Space resets the puzzle. A chat edit fixed the covered board. The import also corrects the neighbor check at each edge.
- [Alpine Drift](examples/alpine-drift.json) is a four-gate 3D slalom. Hold Up to start, then steer with Left and Right. Two gates are enough to finish. The import aligns the gate bars, adjusts the HUD and waits for player input before starting.

Offline tests replay the original and adjusted files. The first puzzle draft had an opaque panel drawn over the pieces. The generator now looks for this pattern during startup and can request a repair. This heuristic does not replace visual review.

Describe the goal, movement, obstacles, camera and what should trigger a win or loss. For example, “Make a 3D delivery game with an overhead camera. Use WASD to steer a van. Pick up three crates in any order, deliver them to the yellow depot and beat a 90-second clock. Each crate makes the van accelerate more slowly.” Choose **Build** to create a private draft. Test it in the preview. Use a follow-up such as “Keep the roads and controls. Give me a five-second speed boost after every delivery.” Check the proposed files before applying an edit.

Try **Pulse Relay** from Auto or 2D. Hold Up and A to accelerate and blast the barriers, or hold the road to steer by touch. Either driver can advance the team through the three districts. Open **Project files → Reusable modules** to inspect the source budget, add a module from a template or remove an unused module. Use **Edit source** to change an individual file and preview the result.

These games use a small JavaScript subset interpreted as data. The core files and their optional modules share the object `s`. Local variables are scoped to a single call.

| File | Purpose |
| --- | --- |
| `scripts/init.js` | Initialize the board, actors, timers and other state once. |
| `scripts/update.js` | Run movement, physics, turn rules, scoring and objectives 30 times per second. |
| `scripts/draw.js` | Describe the image for the current state. Game state is read-only here. |
| `scripts/<module>.js` | Define named helpers for movement, stage transitions, scenery or other reusable systems. |

Use ordinary variables, expressions, records, dense arrays, bounded loops, conditional statements and math. You can also write non-recursive functions. A top-level helper in `init.js` can be used by the other files when it depends only on its arguments, shared state and built-ins available in that phase. Use `if (i.pressA) { reset(); return; }` to reset the board and score from the original initializer. The run clock and input recording continue. Random decoration in draw uses an independent sequence that restarts each frame.

The built-in functions and signatures are in [the program guide](../src/creative/free/guide.ts) and [drawing API](../src/creative/free/api.ts). See [Orbit and Rally](../src/creative/free/examples.ts), [Pulse Relay](../src/creative/free/relay.ts) and [modules and components](../src/creative/free/README.md). Scripts cannot import external code, access the DOM or network, or run arbitrary browser functions. The host supplies paired controls through `i.partner` when `i.paired` is true.

Use arrows or WASD, Space or F for A, E for B, Q for C, P to pause, and mouse or touch for pointer interaction. The input object `i` includes held directions, actions, press edges, tap and virtual coordinates. The game field is 960 × 540, with a WebGL 2 camera in 3D and a 2D overlay. Projects can contain three core scripts and 32 modules totaling 120,000 script characters within 136,000 UTF-8 bytes. The interpreter limits work per call, draw commands to 600 per frame, arrays to 1,024 elements and saved data to 8,000 entries. Sessions last up to 30 minutes, subject to the interpreter’s cumulative replay budget. Large designs benefit from testing one playable loop first, then editing it.

Validation runs startup, sampled controls and drawing. It cannot guarantee balance, artistic quality or reachability of every objective. Saved runs replay the recorded inputs and seeded random sequence. A change to the simulation starts a new compatibility group. A drawing-only edit keeps saves compatible. For Creative projects, signed-in players can choose **Check & copy save** for the latest paused cloud run from another version. The server replays it from the start and copies it only if the score, state and tick match exactly. The original remains available if the creator restores that version.

## Combining mechanics

In **Auto**, describe how one action affects the next. For direct control over the runtime, pick [Creative 2D](https://staging.jotcade.com/studio?mode=creative&format=2d) or [Creative 3D](https://staging.jotcade.com/studio?mode=creative&format=3d). Both accept custom logic. The dedicated FPS, MOBA and Classic modes have their own rules. Opening a saved game keeps its current engine.

> Make a floating garden. Press A to catch one drop. Spend two drops with B to grow a vine. Let C climb the vine to win. If I press B too early I should keep my drops. Show how many I have.

Open **Playtest** to compare **Planned mechanics** with **Simulated interactions**. Each check starts from a fresh game. An input like `a 1; wait 1; a 1; b 1` means two separate presses of A, then B. The game runs at 30 ticks per second. A passing check describes that sequence and its measured result. Try different inputs, including the failure path, before publishing.

These are the unedited projects generated on staging with **Auto → Generate game**. Import them with **Creative → Import project**.

- [Arhiva zorilor](examples/arhiva-zorilor.json) is a 2D puzzle. Press Space twice, E, then Q. A single long press gives just one spark.
- [Cloud Circuit](examples/cloud-circuit.json) is a 3D puzzle. Press Space twice, E, then hold Up for one second. If you wait until the ice melts, you need to charge again.

The browser tests in `scripts/composition-staging.mjs` take `--2d` or `--3d`. Each option makes one metered OpenAI build on staging in a temporary account and deletes that account after the test. For local replay without a paid request, run `npx vitest run server/generatedCombinations.test.ts`.

For follow-up changes you can say “Spend three drops instead of two. Keep the controls and drawing.” Test both thresholds before applying the new version.

### Editing connected rules

- Each generated system is a named module. Dependencies determine execution order within a tick. Systems share state via `s` and same-tick signals via `emitEvent` and `eventValue`. To build a feedback loop, keep a value for the following tick.
- For timed actions, say what starts the action, how long it needs to stay active and what interrupts it. For example, “Hold Right while powered for 1.5 seconds to scan. Releasing the button restarts the scan.” The generator can use a trigger with an input, a condition and a duration. A 45-tick trigger counts consecutive active frames and fires once until interrupted. Its progress is ordinary saved game state. You can edit the compiled code directly.
- Initialize resource counters, flags and timers on `s`. Use `exchange(s.stock,{water:2},{vine:1})` for an all-or-nothing trade, `cooldown(s.timers,'boost',30)` for a one-second cooldown and `once(s.flags,'bonus')` for a one-time reward. Render availability with the read-only helpers `canExchange`, `resource` and `ready`.
- A composition supports up to 12 systems within the existing module budget. Its wiring and input checks live at the start of the update file. Keep the generated dispatch intact for system-level edits. The interpreter still reads ordinary project scripts after a manual change.
- A build can run up to four state checks of up to 600 ticks each. Two adjacent single-tick presses of A, B or C include a release tick. Hold a button with a duration, for example `a 5`. The checks share a simulation budget. Exhaustion leaves a partial report. The builder cannot remove a failed target during a repair. An independent review looks for missing gameplay links and can propose a new sequence for a mistaken input prediction. The simulator must reach the original numerical target before accepting a correction. This cannot establish that every possible path is playable.

Run `npx vitest run server/creativeComposition.test.ts server/creativeInteractions.test.ts` for local coverage. The separate commands `node scripts/composition-staging.mjs --2d` and `node scripts/composition-staging.mjs --3d` each use one metered build on a disposable staging account and attempt cleanup on exit.

## FPS projects

### Edit a scene

Open **Scene editor** in a saved Creative FPS project. Select a scene, then drag a marker or select an object by ID. Use the inspector for exact coordinates, size, color and gameplay properties. A quarter turn adjusts the facing of actors and swaps the width and depth of rectangular objects. Place walls, floors and the spawn on the map. The editor keeps the outer border closed.

Try **Sentry post** on two adjacent floor tiles. It adds breakable cover, a guard and a pulsing light. **Switch gate** links a switch to its own door. **Recovery station** creates a pickup with a light. Placing the same group twice creates independent objects. If you delete an object with custom rules, review the references in the project files before applying the change.

Under **Scene appearance**, choose **Neon downpour** to see rain striking the floor and nearby lights reflecting in the wet surface. **Bunker lockdown** intensifies the red warning lights when a guard is alerted. **Sunset ruins** adds vines and fireflies, while **Glacier pass** adds ice and snowfall. Customize the weather, lighting and accent in each scene. **Base colors** clears its environment. These visual changes keep existing player saves compatible.

**Playtest** runs a temporary copy, starting on the selected scene with fresh state. Objectives that depend on earlier scenes may need a full run. **Preview changes** sends the project back to Studio for review. Apply the preview to keep the edits. To ask for an AI edit, select an object in the saved version, expand **Ask AI about this selection** and use **Use in chat**. You can edit the resulting prompt before you send it.

These optional lines in a Jot script belong to the project and survive export and import. Substitute the IDs from your scene. The intro uses the first scene ID.

```text
// @scene intro power
// @scene pulse light1
// @scene embers light1
// @scene push crate1
on shoot crate1 -> damage crate1 1
```

The briefing shows the objective and sweeps the camera before the mission timer starts. Reduced motion skips the sweep. A pushable crate moves when the player walks into it. The last rule makes shots reduce its hit points until it breaks.

During solo play, press **P** or tap pause to adjust volume, aim sensitivity, vertical inversion, contrast or touch controls. Preferences stay in the current browser and do not change other players’ controls.

## Build a project

Two ready-to-import projects created by the staging generator are available here. [Aurora Relay](examples/aurora-relay.json) has a battery, a powered door and a console that gives a hint before you collect the battery. [Iron Bunker with jump bonus](examples/iron-bunker-bonus.json) keeps the original maze and adds a once-per-run ability. Both can be opened with **Import project**. Their input-based regression tests are in `src/creative/live-examples.test.ts`.

1. Describe gameplay in up to 2,400 characters. **Discuss** answers a question. **Plan** creates a proposal. **Build** creates or changes files and starts a playtest. OpenAI usage is metered even when a build fails.
2. Try a new prompt such as “Design an ice laboratory. Find two coolant cells and use a console to power an elevator. If the console is used too early, show a hint. In the next room, free a technician before the 45-second alarm ends. Use cyan for safe paths and amber for danger.”
3. For an existing Iron Bunker Maze, switch to **Creative** in the game's chat. Try “Keep the map. Give the player a one-time ammunition bonus of seven rounds on the first jump, with a sound and an on-screen message.” Conversion imports the map, access cards, doors, guards, supply pickups and exit. Combat, scoring, initial ammo, timing and AI use Creative rules. The previous version stays available.
4. Play the preview and inspect the changed project files. **Apply changes** saves a revision. Publishing remains a separate action with public or unlisted visibility. Guests can play without accounts. Cloud saves, ratings and challenges use player accounts.
5. Use the file editor to change rules or the scene JSON. Export includes private design notes. Share the play link to keep those notes private. Public clients receive scene data and gameplay scripts. Never store credentials or other secrets in game files.

## Automatic playtests

In **Project files → Creator brief**, pin up to 2,400 characters describing the story, visual style and mechanics that should survive later AI edits. Save the brief as a new private version. The AI updates its own notes separately. A JSON export includes both sections, while public releases and marketplace forks exclude this memory. For projects that exceed the model input budget, name the file to change in your request, such as “Adjust the acceleration in motion.js.” The builder prioritizes named files and protects omitted files from replacement.

Each **Creative → Build** checks the new 2D, 3D or FPS project before returning a preview. The same checks run on edits and Creative maze conversions. Discuss, Plan, manual imports, examples and Classic builds do not start these paid checks.

1. The server validates the files, starts the game and compares short runs with and without input. It records changes to the game state, score, drawing commands and result.
2. A separate OpenAI request compares the candidate and observed behavior with the creator's instructions, recent discussion and previous project when available. The reviewer can propose two sequences of up to 3,600 ticks (120 seconds) each, sharing a bounded simulation budget. Stage transitions are included in the outcome when an input path advances through a program’s stages. The game engine checks their outcomes from fresh starts.
3. A concrete failure can trigger one correction. A different failure category can trigger a second correction when measured usage and time allow it. The builder gets the original request, available rejected files and diagnostics. The server checks the revised game again and repeats failed input tests. An unchanged rejected project or a persistent failure stops the build. The saved draft stays intact.
4. Expand **Playtest** above the preview to see which requirements matched, whether a simulated player won and what still needs checking. The full report is temporary. A short summary stays in the private chat. The report is excluded from exported and published game files.

For a useful test, specify controls and expected results. Try “Give 25 points for each of three lights. Win with 75 points within 5 seconds holding only Right.” Creative checks clear short single-direction victory deadlines in English and Romanian directly at 30 ticks per second. Other requests go through review and suggested input sequences. A short simulation can miss an alternate path, a long puzzle or a late bug. Lack of a recorded victory leaves completion unverified. The reviewer may misunderstand a requirement. Try the visuals, sound, controls and full level before publishing.

For simple FPS maps, explicitly requesting two rooms separated by a door also starts a geometry check. New builds can use a tested 11 × 11 starting floor with one doorway or supply their own floor. Creative compares how far a player can walk with the door closed and open. If a player can just walk around the door in a new project, the engine tries to fit a divider while preserving access to the switch and pickups. If that fails, the normal model correction can try a different layout. Existing maps skip the starting floor and local reconstruction. This check skips complex layouts, multiple scenes and requests for alternate routes.

Builds, corrections and reviews share one usage record. The combined requests have a 320 KiB input budget, a 13,000-token output budget and a 115-second deadline. Large games may get a reduced review, marked in the report. A provider error or timeout stops the operation. No additional OpenAI call is needed for local corrections.

For a new FPS project with malformed optional model instructions, Creative can substitute the built-in shapes and run the checks again. Look for a warning in the report. Edits and explicit requests for custom models keep the normal repair and rejection path.

The FPS checks also look for a hidden exit that cannot receive the only winning interaction. If a single event sets the exact flag needed for victory, the engine can reveal the exit in that event. Ambiguous cases go back to the builder. The regression test plays the original and corrected lab with the same movement and interaction inputs.

## FPS project structure and limits

A versioned project contains a manifest, design notes, scenes and Jot scripts. The SQLite-backed StudioStore keeps the whole project atomically inside a revision. There is no external file service to provision. Initial limits are 60,000 UTF-8 bytes per project, 1–8 scenes of 5–64 cells per side, 100 entities per scene and 200 overall, 1–16 scripts of up to 8,000 characters each. The first scene is the starting scene. Each grid cell covers one metre. A dot is walkable floor, # is a solid wall. Angles are degrees, zero points north. The vertical axis is Y. Use half-unit X and Z coordinates to place entities at cell centers.

The renderer uses Three.js, procedural surface tiles, dynamic light sources and generated meshes. See [custom object models, rigged imports and the 3D editor](CREATIVE-MODELS.md). The engine supports first-person movement, jumping, a blaster, line of sight, breakable glass, elevators via scene transitions and guard navigation. Simulation runs at 30 ticks per second with a 30-minute run limit. The FPS engine has no general rigid-body solver, vehicle controller or arbitrary camera scripting.

## Jot script reference

Every rule has one trigger, optional comparisons and an ordered action list. Identifiers start with a letter. All entity IDs are unique across the project. Scripts execute in file and line order. Counters begin at zero and persist between scenes. Reading and writing a variable during one event follows that same order. Object changes are committed after that event's predicates run.

```text
on touch fuse -> hide fuse; set power 1; sound coin
on use panel if power == 0 -> message Find the fuse first.
on use panel if power == 1 -> set power 2; open gate; color indicator #95FF65; sound power
on touch lift if power == 2 -> goto lowerDeck
on enter lowerDeck -> set remaining 45
on second if remaining > 0 -> sub remaining 1
on touch escape if remaining > 0 -> win
```

Use a separate flag when a countdown should cause a loss at zero. Events include start, second, enter, touch, use, shoot, kill, see, hurt, jump and reload. Actions can read seconds, health, ammo and kills in predicates. Arithmetic operations are set, add, sub and mul. Object operations include show, hide, spawn, destroy, open, close, color, move, speed, damage, alert and teleport. Spawn reveals a declared object. Other actions include goto, sound, message, heal, ammo, win and lose.

No script is evaluated as browser JavaScript. The interpreter compiles a closed set of instructions with bounded integers, predicates, actions and cascading events. A dedicated Worker processes gameplay with a watchdog and restrictive content policy. It receives the project and input recording. The server validates names, types, sizes, positions, connectivity to exits, script references, the win instruction and startup. These checks cannot establish that every puzzle is solvable. Test the critical path and failure conditions before publishing.

## Hosting and challenges

In FPS projects, players move with WASD, aim with the mouse, fire with click or F, use objects with E, jump with Space, reload with R and pause with P. Touch controls are available on mobile. Cloud verification replays inputs against the release. Server-only snapshots speed up verification of matching prefixes. The save key excludes private notes, title and decorative model directives.

On a released Creative game, sign in, open **Challenge friends**, create a code and share both the game URL and the code. Up to four players can race on that same release for 30 minutes. Start a fresh run after joining. The best verified completion time for each slot is shown in the room. Games run independently. Shared-world movement, cooperative combat, prizes and cash competitions are outside this feature.

## Creator support

**My Games → Creator support** accepts a Ko-fi or Buy Me a Coffee handle. Saving makes the link visible across that creator's released games, including unlisted games. **Remove link** disables it. The creator manages the external page. Jotcade does not process payments, infer revenue from play counts, or calculate creator payouts. Ad revenue, paid subscriptions, commissions and payouts require separate provider integrations and commercial terms.

## Tests

The first live Lantern Courier draft won with the right score at tick 154, four ticks late. The offline regression in `server/creative.test.ts` checks this exact file and verifies correction against the original 150-tick limit. To run one paid edit of the faulty draft, use `node scripts/playtest-staging.mjs --2d --regression`. It creates and deletes a private copy.

Run `node scripts/playtest-staging.mjs --2d --3d --preflight` to verify the late 3D fault offline. Remove `--preflight` for two **paid** Studio builds on staging. The 2D case creates a three-lantern game. The 3D case imports a private test copy of Alpine Drift with a late update error and requests a color edit. Both check the playtest report, independently replay the required inputs and play to victory in Chromium. The script checks that the edited version advances only on acceptance, then removes its temporary creator. Use either format flag alone for a single case.

Use `node scripts/free-staging.mjs --imports` for a staging check without OpenAI calls. It imports both adjusted examples, plays them to completion, checks scores and removes the disposable creator and private drafts.

Run `npm test` and `npm run staging:test` before `npm run test:free` and `npm run test:creative`. The browser suites use two local Workers and simulated provider replies. They check format selection, plan, build, repairs, edits, versioning, transferable projects, mobile guest play, progress, 2D and 3D wins and a maze conversion. Run `npm run test:free:performance` and `npm run test:creative:performance` for deterministic simulation timings and replays. These benchmarks exclude GPU frame rate.

To run a paid test on staging, use `node scripts/free-staging.mjs --2d --3d` with local staging credentials. Each flag allows one private Studio Build including eligible repairs. The script checks the saved draft, renderer, controls and simulation, writes private test artifacts in `.tmp` and deletes the temporary account. No generation runs in CI. The separate `--2d --fix` run imports the Crystal Switchboard draft from `.tmp/free-live-2d.json` and requests one paid edit. Its input coordinates and expected score are specific to the captured board in `server/fixtures/covered-board.json`.

The optional `node scripts/creative-staging.mjs` creates and deletes an isolated private creator and tests the free sample. Each optional flag, `--build` or `--edit`, authorizes a separate billable staging build. No release is published by the script.
