# Studio sign-in performance

The guest workspace loads identity controls without fetching the game player, store, or private editor. On a shared game the player starts downloading alongside the release lookup. The store loads only for an eligible release.

The username and password stay usable while sign-in options load. Google and email controls occupy reserved space in the centered dialog. A failed options request gives the user an inline retry that preserves the form.

## Offline browser check

From the repository root, build an isolated hosted bundle and run the Chromium check.

```powershell
$env:PLAYWRIGHT_BROWSERS_PATH='0'
node node_modules/vite/bin/vite.js build --mode staging --outDir .tmp/login-journey-dist
node scripts/login-journey-local.mjs .tmp/login-journey-dist
```

The script also accepts an existing staging build directory. It intercepts every request, serves local assets and mocks session, release and provider responses. It neither submits credentials nor sends email.

The test holds the options response until the fields are visible. It checks focus, horizontal overflow, vertical drift (at most 1 px), sign-up and reset navigation, fallback and retry, and the allowed return destinations for guest players, Playground, templates and remixes. The guest Studio budget is 150,000 bytes of gzip JavaScript and a layout shift sum below 0.02 before interaction.

On a local 390 × 844 Chromium run, delaying the Google and email options moved the username input by 22 px before the fix. The shift sum fell from 0.1433 to 0.00024 and the field stayed fixed. Initial scripts fell from 294,468 to 113,091 bytes gzip. These are local regression measurements. Real devices, network conditions and future bundles will vary.
