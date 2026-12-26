# Creative player controls

The same input mask drives the worker, replay and progress saves on every device. The controls below apply to projects that use the Creative 2D and 3D free player. FPS, arena, co-op and runner players have separate input handling.

| Game input | Touch | Keyboard | Standard gamepad |
| --- | --- | --- | --- |
| Move | Slide across the arrows | Arrow keys or WASD | D-pad or left stick |
| A | A | Space or F | South face button, RB or RT |
| B | B | E | East or west face button |
| C | C | Q | North face button or LB |
| Point | Tap or drag on the game | Mouse click or drag | Requires a pointer |
| Pause | Pause icon | P or Escape | Start |
| Continue | Resume | P | Start |

A game shows only its detected controls when the engine can determine them. Ambiguous code gets the full pad. An isolated action can carry a short creator-authored label, such as Boost or Shield. How to play includes the full labels and a controller reference in English, Romanian, Spanish, French or German.

On a pad with at least three directions, slide through corners to steer diagonally. Move back to the centre to release movement. A second finger can hold an action throughout. A two-direction pad uses the left and right halves of the control for the two visible buttons. A single movement button acts as a hold control.

## Verification

Use the local mock release suite from the workspace root. All API responses are test fixtures.

```powershell
$env:PLAYWRIGHT_BROWSERS_PATH='0'
node scripts/free-controls-local.mjs
node node_modules/vitest/vitest.mjs run src/creative/free/directionPad.test.ts src/creative/free/controlGuide.test.ts src/launch.test.ts src/production.test.ts --maxWorkers=1
```

The script saves screenshots to `local-report/free-controls/`. Optional `--only=pearlbound,input` runs a subset. The browser suite runs the game worker and checks measured controls on screen, pickups with mouse and touch, simultaneous two-finger input, cancellation, directional changes, keyboard focus, controller disconnect and pause handling. Chromium emulates phones and a standard gamepad. Physical controllers, mobile Safari, hardware latency and accessibility software need separate device checks.

| Local fixture | Viewports in CSS pixels | Main checks |
| --- | --- | --- |
| Pearlbound | 320×568, 390×844, 844×390, 1366×820 | Boost label, first pearl worth 50, Resume visible in the expanded guide, Space after mute |
| Northlight Keeper | 320×568, 844×390 | Shield label, first crystal worth 50, focused board after resume |
| Northlight playground | 390×844, 844×390, 1280×800 | Play and collect a crystal directly from `/try`, with space reserved for both thumbs |
| Cloud Circuit and Arhiva zorilor | 390×844, 568×320 respectively | Reduced movement and action-only layouts |
| Input probe | 390×844, 1280×800 | Observed worker masks, pressed states, Start edge, dialog focus and keyboard activation |

The Start button only toggles pause while the player has focus. It is sampled separately from the recorded input mask. Holding Start does not repeat, and opening the controls dialog blocks Start until the dialog closes and the button is released and pressed again.
