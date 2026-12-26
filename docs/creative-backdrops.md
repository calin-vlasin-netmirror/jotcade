# Creative 2D backdrops

Use one `backdrop` call in the draw script. Keep the player and hazards separate from the scene so they have their own positions and collision logic.

```js
backdrop('reef')
sprite('hero', 480, 270, 54, '#ffdd75')
```

| Theme | Setting | Motion |
| --- | --- | --- |
| `aurora` | Snowbound lake, mountain ridge and cottage | Snow |
| `grove` | Overgrown conservatory and lotus pool | Fireflies |
| `reef` | Sunlit coral arch and schools of fish | Bubbles |
| `dunes` | Sandstone canyon at sunset | Windblown sand |
| `orbit` | Ringed gas giant and nebula | Shooting star |
| `skyline` | Neon rooftops, trams and a broadcast tower | Rain |

The last background command wins across `clear`, `gradient`, `sky` and `backdrop`. Creator background art takes priority. Decorations appear above the background and behind gameplay. Motion follows the game tick and stops when the browser requests reduced motion.

The browser draws each scene locally and caches up to six 960 × 540 illustrations. No image requests or extra game ticks are required. The six cached pixel buffers total about 11.9 MiB before browser overhead.

Run `node src/creative/free/backdrops-browser.mjs` from the repository root for Chromium visual checks, CPU raster timings and screenshots under `local-report/backdrops/`. The benchmark measures the isolated background with one synchronous pixel read per draw. It reports the initial frame separately from 96 warm samples.
