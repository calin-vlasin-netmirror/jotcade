# Browser playtests for cloud builds

A [cloud checkpoint](creative-cloud-builds.md) requires both gameplay evidence and a successful visual review. A deterministic simulation checks rules, routes and any required victory. A separate, short Chromium session checks the actual Jotcade player. Its screenshots cover a few moments on one viewport. They cannot establish that every level works, a match is fair, audio plays correctly or a particular device will run smoothly.

## What the browser checks

1. After simulation passes, the private AI Worker opens a fresh Cloudflare Browser Run session. The bundled test page mounts the shared `Player` with the candidate configuration and the revision's artwork. MOBA uses the 3D solo match. Imported Studio scenes remain outside this workflow.
2. The player must start, provide a visible gameplay canvas and advance while the browser sends keyboard input. Runner and Creative 2D require Canvas 2D. MOBA, FPS and Creative 3D require WebGL 2. A missing renderer, asset error or stalled player blocks the checkpoint.
3. The browser captures two or three JPEGs of the game area at strictly increasing ticks. The page is 960 × 720. The crop must be at least 240 × 135 and each image must fit within 512 KiB. The 55-second browser timeout sits inside an 85-second review window.
4. OpenAI receives sequential frames, renderer, input, ticks and up to 2,400 characters of design intent. It assesses lighting, textures, framing, missing graphics, occlusion and legibility. Its structured response is capped at 420 tokens and three issues. For Creative projects, an optional suggested input sequence runs separately in the simulator. Actor movement evidence can also come from a simulated winning route.
5. A pass requires valid browser evidence matching the candidate. A concrete defect can trigger one repair followed by fresh simulation and review. For Creative games the drawing file alone can change during a visual fix. A runtime fault confirmed by the simulator can also trigger a gameplay repair. An inconclusive interpretation of usable frames permits one more sample. Repeated defects, missing evidence or provider errors stop the step and preserve the last tested draft. Rechecks and repairs can incur additional costs.

| Engine | Browser input | Evidence to look for |
| --- | --- | --- |
| Runner | Up | Jump counter changes. |
| FPS maze | W and F | Player position, key count or ammunition changes. |
| MOBA | A | Hero position changes in the live solo view. Paired bot balance trials run separately. |
| Creative 2D and 3D | Right and Space, then E if play continues. The alternate probe uses Left and Q. | A nonzero input mask and advancing gameplay in the expected renderer. The simulation checks the requested controls and outcomes. |

Open **My builds** and expand a saved step to inspect **Browser playtest**. Capture time measures the page session, excluding browser launch and model analysis. **Compare results** shows [MOBA bot results](creative-cloud-builds.md#automatic-moba-balance) when a sample completed. Capture time and bot counts measure different work.

## Privacy and usage

- The page receives the game title, description, configuration and appearance. The site checks ownership and loads only the referenced artwork, up to 12 MiB combined. A fresh browser uses a synthetic origin. One transient launch failure can trigger a second acquisition within the same timeout, before any game or screenshots are sent. Explicit quota and permission errors are not retried. Requests are intercepted and limited to bundled resources and the supplied artwork. Creator URLs, sign-in cookies and API keys are outside the page.
- Browser recording is disabled. Screenshot bytes are transient and excluded from job history and the client report. Visible artwork and in-game text can appear in the images sent to OpenAI. The request disables response storage. The private report keeps bounded observations and measurements.
- OpenAI usage goes through the existing meter. A provider timeout may leave the cost unknown. Browser Run usage is separate from the OpenAI estimate.

## Staging deployment

Build with `npm run build:staging`. The private AI Worker requires `OPENAI_API_KEY`, a `BROWSER` binding with WebGL-capable sessions and the `QA_ASSETS` binding to `dist-qa` in `wrangler.ai.jsonc`. The player has its own Vite entry, `qa-player.html`. The site contacts the AI Worker through its service binding.

Deploy the AI Worker first with `npm run staging:deploy:ai`, then the site with `npm run staging:deploy`. The AI deploy script rebuilds the private player and the older diagnostic renderer. A site-only deployment cannot update the player used by cloud reviews.

## Offline checks

Run from the project root with Chromium available to Playwright.

```sh
node scripts/qa-player-build.mjs
node scripts/qa-player-local.mjs
node scripts/qa-player-local.mjs --integration
node node_modules/vitest/vitest.mjs run server/vision server/director/autoBalance.test.ts server/staging/cloudBuilds.test.ts src/director/CloudStudio.test.ts
```

The local player test uses six fixtures, including Frostveil, keyboard input and software WebGL via SwiftShader. The integration run also connects the Cloudflare Puppeteer client to local Chromium and exercises the Worker capture code with private artwork. It checks for runtime and asset errors and writes screenshots and timings to `local-report/qa-player/`. It makes no paid model calls. These timings describe local rendering, with no cloud latency or hardware GPU measurements.

### Earlier layout diagnostics

`npm run test:vision` rebuilds the legacy renderer and exercises its Creative fixtures with simulated OpenAI responses. It can render stacked 640 × 360 frames from draw commands, including a software projection when WebGL is unavailable. Outputs go to `local-report/vision/`. Earlier dedicated reviews used schematic maps, labeled **Layout review only** in Studio. Neither projection nor map evidence can satisfy the current cloud player check.
