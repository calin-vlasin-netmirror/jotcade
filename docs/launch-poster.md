# QR posters in Studio

Open **Share → QR code & poster** on a published game. Choose Aurora, Ember or Nova and select **Download poster** to save a 1080 × 1350 PNG. Use **Scan QR** for a larger code on a second device. The text link and original copy action stay available even if the browser cannot export PNGs.

The poster opens the same live game as **View game**. A later release at that address will open from the same code. An unlisted poster is an invitation to anyone who receives it. Replacing an unlisted link invalidates earlier posters. Download a new image after replacing the link.

The browser draws the image locally. The tool uses only the active link, visibility and, when the saved version is also live, the game title. Newer draft titles, prompts and artwork stay out of the image. When the live version is older, the heading reads “Join the game”. The filename contains no token. Closing the tool releases its temporary image URL.

## Local checks

The browser test uses temporary in-memory Studio fixtures and intercepts all requests. It checks desktop and mobile rendering, delayed module loading, current and older releases, URL rotation, palette selection, download dimensions and PNG failure recovery. The optional independent decoding check requires Python with OpenCV and NumPy.

```powershell
$env:PLAYWRIGHT_BROWSERS_PATH='0'
node node_modules/vitest/vitest.mjs run src/launchPosterArt.test.ts
node node_modules/vite/bin/vite.js build --mode staging --outDir .tmp/launch-kit-dist
node scripts/launch-poster-local.mjs .tmp/launch-kit-dist --decode
```

The browser script also accepts an existing staging build directory. Omit `--decode` for the browser checks alone. The sample posters written under `.tmp/launch-poster-check` encode isolated test addresses.
