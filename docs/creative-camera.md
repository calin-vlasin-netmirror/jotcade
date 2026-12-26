# Adjust a fixed 3D camera

In **Preview → Art direction**, open **Camera**. This panel appears for programmable 3D projects with a single fixed view. The opening frame updates as you move the sliders.

- **Orbit** turns the camera around its existing target. Positive and negative angles turn in opposite directions.
- **Elevation** raises or lowers the angle relative to the saved view.
- **Zoom** changes distance. At 200% the camera is half as far from the target. The field of view stays the same.
- **Fit opening** chooses a distance for the current angle using the opening game objects. It leaves a small margin in the 16:9 game view. Sky, atmospheric scenery and interface elements are excluded. Models use conservative bounds. The action is hidden for custom artwork, Studio scenery, streamed terrain and scenes that exceed the supported distance range.

Use **Compare** to check the original. **Reset camera** keeps your other art edits. **Reset** undoes all pending art edits. **Preview changes** stages a private preview. Play it to check later positions, occlusion, controls and readability before choosing **Apply changes**. A camera edit alone writes only the draw script and keeps the same gameplay compatibility for saved runs.

## Which projects are eligible

The editor accepts a single top-level camera call in the draw file, with six literal numbers and an optional numeric field of view. Negative values are supported. The call must also produce the same camera in the opening simulation. For example, Cloud Circuit uses `camera(-5,8,8,0,0,0,55)`.

Dynamic, scripted, ambiguous and first-person cameras stay under author control. Some games convert tap coordinates back into world positions. A camera change can break those controls. Northlight Keeper retains its original view for this reason. The existing backdrop and color controls remain available.

## Local checks

Run `node node_modules/vitest/vitest.mjs run src/creative/free/lookCamera.test.ts src/creative/free/look.test.ts src/creative/free/palette.test.ts src/creative/free/lighthouse.test.ts`. The checks project opening corners through a Three.js perspective camera, compare actual game state on each tick and verify the gameplay compatibility source before and after combined art and camera edits.

With Playwright Chromium installed, run `node scripts/creative-camera-local.mjs`. It opens Cloud Circuit in Studio at 1366 px and 320 px, edits the framing, checks the original image, saves an in-memory private draft and runs the saved checks to victory. It then verifies the camera lock and editable sky in Northlight Keeper. All requests stay on the local test server.
