# Editable HD templates

Open any Jotcade demo on Explore, choose **Make your own version**, then sign in to Studio if needed. Select a color grade and atmosphere, play the preview and choose **Create private draft**. Visiting the link alone creates no project. Studio also offers one-click copies under **Start from a game**. Both paths use the original artwork and rules without making a generation request.

Open **Game settings → Assets** to change the look later. Switch between Standard and HD, try the four color grades and choose the original atmosphere, rain, snow or reduced motion. The player's reduced-motion preference takes precedence. The five rooftop scenes share a kit and can change scenery independently of game rules. Pulse Patrol and Petal Post each have their own kit.

HD settings are saved on each revision, carried through compatible chat edits, duplication and template purchases, and included in public and unlisted releases. Changing only these settings preserves player progress. Art Studio assets take priority while attached. Removing all custom assets reactivates a saved compatible kit.

An HD scene draws a defined set of objects on a fixed board. If a chat edit introduces an incompatible object, scrolling map or different engine, the review explains the switch to standard rendering. Discard to keep the previous look, or restore an earlier version later. A title or public URL alone can never activate a kit. The private prompt, developer memory and creator-owned asset files are excluded from purchased templates.

## Import your own hero animation

In a game with a Hero slot, open **Art Studio → Hero → Import a hero sprite sheet**. Choose a PNG or WebP up to 4 MB containing a single horizontal row of 2–32 equal frames. Enter the frame count, confirm the reported frame size and choose **Play strip** to preview at eight frames per second. Assign one source frame each to Idle, Run, Jump and Attack. A short strip can reuse frames.

**Save poses to library** stores a new private four-pose atlas. The full strip stays on your device. No OpenAI request is made. Choose **Preview changes** and play before applying. The game selects supported poses according to gameplay. For instance, the rooftop runner alternates the first two frames and uses the third in midair. The library remains available across projects. Previous artwork and published releases keep their existing files.

## Checks

Run `node node_modules/vitest/vitest.mjs run src/game2d/showcase/renderer.test.ts server/staging/games.test.ts` for kit validation, all seven templates, revision history, save compatibility and marketplace transfer.

After building the staging frontend and both local Worker bundles, run `node scripts/studio-kits.mjs` for headless browser coverage. It exercises three viewport widths, guest demo links, private drafts, playable previews, settings changes, reload and unlisted guest play against ephemeral local Workers. Use `--screens` for optional screenshots in `.tmp`.
