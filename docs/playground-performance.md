# Playground startup

`/try` opens the editor before it needs a 3D context. The first view needs the selected world's WebP and one shared sky swatch sheet. Each world image packs the first 960 × 540 frame rendered by the actual game, four alternate ship paints and three alternate clock readings. The shield recharge affects play after the first frame. These six small files cover all 360 option combinations.

The editor draws these layers into a 2D canvas. It caches each requested image for the page and ignores a late result if the player has already changed worlds. A missing, unreadable or outdated capture falls back to rendering the actual project through the engine’s transient thumbnail renderer. A preview error leaves editing, saving and export available.

**Play your version** starts the real 3D player, input guide and simulation worker. **Stop & edit** returns to the existing settings. After playback ends, the game releases its resources and the Playground requests context release where supported. The normal player reports context loss or unavailable WebGL. Saved copies and downloads use the full editable project.

## Capture and verify

Run these checks against a local build. The browser scripts use temporary fixtures and a loopback server. No staging credentials are needed.

```powershell
$env:PLAYWRIGHT_BROWSERS_PATH='0'
node scripts/try-atlas-local.mjs --hardware
node node_modules/vite/bin/vite.js build --mode staging --outDir .tmp/try-journey-dist
node scripts/try-speed-local.mjs .tmp/try-journey-dist --hardware
node scripts/try-speed-local.mjs .tmp/try-journey-dist
node scripts/playground-local.mjs
```

The hardware check uses installed Chrome and checks the WebGL renderer name. Without `--hardware` the speed check uses Chromium with SwiftShader. It measures JavaScript gzip size, image bytes, the first preview marker, task durations and created contexts. It also runs the game with pointer and touch controls and checks scoring, context disposal, context loss, image failure and WebGL denial.

Local cold-browser samples on Windows showed initial JavaScript falling from 495,856 to 118,663 bytes gzip. The first world's capture added 99,502 bytes. Combined WebP traffic including the sky swatches was 132,396 bytes. Startup WebGL contexts fell from one to zero.

| Local renderer and viewport | First preview before → after | Longest task before → after |
| --- | --- | --- |
| RTX 3060 Laptop, 1440 px | 1425 → 476 ms | 1011 → 77 ms |
| RTX 3060 Laptop, 390 px | 567 → 479 ms | 171 → 58 ms |
| SwiftShader, 1440 px | 4676 → 836 ms | 4179 → 365 ms |
| SwiftShader, 390 px | 1817 → 426 ms | 1446 ms → none observed |

These are individual desktop lab runs using different viewport and touch settings. Timing varies with machine load. The marker measures the completed preview draw. The first game launch still incurs WebGL startup and shader compilation when the user chooses Play.

After intentional changes to Northlight Keeper, run `node scripts/try-atlas-local.mjs --hardware --write`, inspect the six captures, then repeat the checks. The verifier compares the actual game with the stored scene in 48 × 20 pixel regions, checks that no ship or timer changes escape their patch, and verifies the project revision. Changes to the scene composition or camera may require updating the crop positions in the capture script and `src/tryPreview.ts`.
