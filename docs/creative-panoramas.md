# Creative 3D panoramas

Use one `backdrop(theme)` inside the draw script. Keep the camera, player, pickups and objective in the ordinary scene.

```js
backdrop('aurora');
camera(0, 5, 11, 0, 1, 0, 55);
surface('ice', 0, -0.5, 0, 9, 1, 5, '#4e9ab1');
model('robot', 0, 0.85, 0, 1.65, '#ff8844');
```

| Theme | Distant layer | Near layer |
| --- | --- | --- |
| `aurora` | Northern lights over a mountain lake | Pines and warm hillside lights |
| `grove` | Sunbeams through a forest canopy | Bark, undergrowth, mushrooms and fireflies |
| `reef` | Light shafts and shoals of fish | Jellyfish, coral and bubbles |
| `dunes` | Sunlit mesas and gliding birds | Curved dune ridges and windblown sand |
| `orbit` | Ringed planet, moons and nebulae | Faceted asteroid belt |
| `skyline` | Sunset, antennas and distant towers | Illuminated buildings and elevated transit |

## Compositing rules

- The last background instruction among `sky`, `clear`, `gradient` and `backdrop` wins. Leave `backdrop` out to retain the existing look. A custom Studio sky, background artwork or `streamWorld` takes precedence over this effect.
- A project with a spatial environment keeps its weather, light, fog, vegetation and material choices. Its distant decorative mesh tilts into the panoramic horizon to prevent the underside from appearing above the player on elevated cameras. This adjustment is active only with a panorama. Other projects receive a matching tint on the existing light rig.
- The two illustrated layers sit behind the playfield. They cannot receive hits, obscure the player, affect physics or cast shadows. Azimuth follows the camera around the panorama. Lateral travel offsets the layers by different amounts. Vertical motion and pitch are limited to keep a composed horizon, including for top-down cameras. This is a scenic background. Keep explorable structures in playable geometry.
- Light variation follows the simulation tick and stays still in compact rendering, Low quality at initialization, posters and reduced motion. Top and bottom text add a soft contrast fade on the background only.

## Resource use

Each theme is painted locally once on first use by a renderer. Its two layers share one sRGB atlas, one plane and one draw call in place of the default sky. No network requests, per-frame texture uploads or extra geometry are needed for the panorama. A 1920 × 1280 RGBA8 atlas accounts for 9.38 MiB of texture data. Compact, poster and Low initializations use 1344 × 896 at 4.59 MiB. A renderer retains at most six atlases to avoid repainting during repeated switches. Browser canvas and driver storage are additional. The renderer releases these resources on disposal. Gallery cards share the existing short-lived poster renderer.

## Local verification

```sh
node node_modules/vitest/vitest.mjs run src/creative/free/panorama.test.ts src/creative/free/render.test.ts src/creative/free/scenery.test.ts
node scripts/creative-panorama-check.mjs
node scripts/creative-panorama-check.mjs --hardware --reports
```

The browser check runs a bundled engine with network requests blocked. The default run uses Chromium and SwiftShader with the checked-in Cloud Circuit fixture. It checks all six backdrops, changing cameras, restored lighting, reduced motion, compact layout at 390 CSS pixels, High and Low quality, shared cards, custom sky, background artwork and terrain precedence. The compact layout is desktop emulation.

The optional `--reports` flag requires local `local-report/quality/beacon-r2-game.json` and `local-report/quality/harbor-r2-game.json`. It compares the unmodified captures with a backdrop command and runs a second variant using both `surface` and `backdrop` in private copies of the draw scripts, checking box geometry and triangle counts. The original files are never written.

The `--hardware` flag requires an installed Chrome with a verified native GPU. It records 100 samples after 20 warm-up frames at Medium quality, 960 × 540. The camera test isolates the background. With `--reports` the same benchmark also runs each local game's simulation and rendering with idle controls. CPU timings include command submission. GPU estimates use asynchronous WebGL timer queries when available and omit the browser compositor. These are warm rendering measurements. First-use painting and shader compilation can take longer. The outputs include PNG boards and `results.json` under `.tmp/creative-panorama` or `.tmp/creative-panorama-gpu`.

## Reference run

Chrome with ANGLE D3D11 on an NVIDIA GeForce RTX 3060 Laptop GPU produced the following results using the hardware and reports flags. Each GPU column contains all 100 samples. For this comparison only the backdrop changed. Material substitutions were checked separately.

| Scene | Original CPU p95 | Aurora CPU p95 | Original GPU p95 | Aurora GPU p95 |
| --- | ---: | ---: | ---: | ---: |
| Moving camera | 0.40 ms | 0.40 ms | 0.31 ms | 0.46 ms |
| Twin Beacons | 0.60 ms | 0.60 ms | 0.73 ms | 0.85 ms |
| Aurora Port | 0.70 ms | 0.70 ms | 1.62 ms | 1.68 ms |

The hardware check also plays Northlight Keeper from launch to victory with all four crystals. The game includes its own aurora and scripted surface materials. Its 388-tick route includes 20 warm-up frames and 368 measured frames. The run reached victory with a CPU p95 of 3.20 ms and a GPU p95 of 14.36 ms. See `northlight-start.png` and `northlight-win.png` in the hardware report.

Power state, driver, GPU load and display resolution affect these timings. The measurements do not establish a delivered frame rate or physical phone performance.
