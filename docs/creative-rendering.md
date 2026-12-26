# Creative renderer checks

This covers the programmable 2D and 3D player, including Studio previews and public games. Save data, input coordinates, scene commands and the simulation clock stay unchanged.

## Visual behavior

- Character, vehicle and prop parts share geometry batches. A frame with the same poses and tints keeps its matrices and colors on the GPU. Inserting or dropping a model rebuilds the affected portion of the frame. Changes to textures and batch capacity invalidate the cached layout.
- Actors take priority over scenery for soft ground contacts. A model projects onto the highest horizontal box underneath it. The stamp fades with height and distance, shrinks near ledges and disappears over gaps. One instanced draw covers up to 24 contacts on Low or a gallery card, 48 on Medium and 96 on High or Ultra. Slopes, arbitrary meshes and streamed terrain are outside this approximation. This approach follows the [Three.js guide to shadows](https://threejs.org/manual/pages/shadows.html).
- Untextured gradient skies get slowly moving cloud detail above Low. Custom art, authored environments and flat clears keep their own backgrounds. High and Ultra add a subtle, mipmapped grain to large untextured box faces. A small repeatable pattern and partial instance-buffer updates follow [MDN's WebGL performance guidance](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_best_practices).
- Screen-edge readouts receive contrast outlines and bounded spacing. Paired counters stay aligned. The layout uses CSS width independently of the drawing buffer, following [Three.js responsive sizing](https://threejs.org/manual/pages/responsive.html). It preserves panel anchors, keeps center text in place and leaves larger groups of more than 32 readouts alone. Designers should still keep instructions short and anchor interactive labels to panels.
- Small repeated vector sprites reuse padded raster copies in the destination canvas. Each context retains up to 24 stamps and makes at most four new copies per frame. Custom artwork and large vector decals bypass the cache.

## Repeatable local checks

Run from the repository root with dependencies installed.

```sh
node node_modules/vitest/vitest.mjs run src/creative/free/ --maxWorkers=2
node node_modules/typescript/bin/tsc --noEmit
node scripts/creative-render-check.mjs
node scripts/creative-render-check.mjs --hardware
```

The browser runner bundles the local engine, blocks network requests, checks for exceptions, WebGL errors and empty frames, then records screenshots and `metrics.json` in `.tmp/creative-render`. Its default Chromium run uses SwiftShader. The optional hardware run uses installed Chrome via the existing GPU verifier, rejects a software device and writes separately to `.tmp/creative-render-gpu`. The mobile cases emulate narrow canvas widths on the desktop browser.

For a side-by-side report, run the script with `--baseline` against the reference build first. That writes `.tmp/creative-render-before`. Run `--compare` against the newer build in the same workspace. The two comparison boards use each build's own captures from the same fixtures, camera and simulation tick.

## Local reference run

The 500-model CPU benchmark alternates trees and robots. It samples 200 frames after 20 warm-up frames. In the moving case half of the models change position every frame. The software Chromium runs recorded these median scene preparation times.

| Check | Before | After |
| --- | ---: | ---: |
| Unchanged instance attributes flagged for upload | 8 | 0 |
| Static scene | 1.7 ms | 0.6 ms |
| Half the models moving | 1.3 ms | 1.0 ms |

A separate native Chrome run used an NVIDIA GeForce RTX 3060 Laptop GPU with ANGLE D3D11 at 960 × 540. The racing game ran one simulation step per animation callback for the benchmark. Each preset had 20 warm-up frames and 100 measured frames. GPU times use asynchronous disjoint timer queries. Both runs had zero rejected queries.

| Preset | CPU submission p95 | GPU p95 | Callback interval p95 |
| --- | ---: | ---: | ---: |
| Medium | 2.3 ms | 19.94 ms | 16.8 ms |
| High | 2.6 ms | 21.27 ms | 16.8 ms |

These measure different phases of a pipelined renderer. The callback interval alone cannot establish delivered frame rate. GPU, power state, resolution and competing system load all affect the results. Repeat on target devices before setting a release threshold.
