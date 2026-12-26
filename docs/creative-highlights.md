# Export a silent gameplay clip

In a programmable 2D or 3D Studio draft, open **Play preview**, play for up to 20 seconds and stop the preview. Choose **Test game → Last run → Export clip**. Recorded runs kept in **Pinned** also offer this action when replay still matches the result of the recorded game. Automatic checks, typed input tests and failed replays keep the single-frame PNG action.

The browser downloads the video directly. Keep the tab visible during export, which takes about as long as the run. If automatic downloading is blocked, use **Save again** while the panel is open. **Cancel** or switching checks discards an in-progress video. The existing recording and saved draft survive cancellation.

## What goes in the video

- A new 960 × 540 game canvas renders the actual replay. Game text and any loaded artwork visible in the play area will be visible in the video. Review your clip before sharing anything private.
- There is no microphone, desktop, tab or audio capture. The feature sends no inputs, footage or project data to a server. It does not publish a game or charge any credits.
- Every input runs in order at the same 30 simulation ticks per second, including taps, simultaneous keys and release events. Each rendered frame comes from the game interpreter. Presentation may drop frames on a slow device. Compact poster rendering can differ slightly from high-quality play mode, particularly in 3D lighting and shadows.
- A browser must support [canvas video capture](https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/captureStream) and a [supported MediaRecorder format](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/isTypeSupported_static). The first choice is WebM with VP8. WebM with the default codec and then MP4 are alternatives. Unsupported browsers retain **Save frame**.
- Encoding stops on an interrupted or mismatched replay, a browser stall longer than one second, timeout, encoding failure or more than 16 MiB of video. A local download link is revoked when its view closes.

## Verify locally

Run `node node_modules/vitest/vitest.mjs run src/creative/highlight.test.ts src/creative/captureHighlight.test.ts src/creative/recording.test.ts`, then `node scripts/clip-local.mjs` with Playwright Chromium installed. The browser check uses a loopback server with test accounts and rejects external requests. It plays Orbit Patrol and Sunset Rally, exercises cancellation, switches checks mid-export, pins the recording, downloads the video and decodes it in a separate player. It checks for changing video frames, dimensions, duration, track cleanup, a 320 px viewport and browsers without MediaRecorder. Local screenshots and WebM examples are stored in `local-report/highlights/`. Use `node scripts/clip-local.mjs --hardware` with installed Chrome to check a physical GPU and save separate results in `local-report/highlights-native/`.
